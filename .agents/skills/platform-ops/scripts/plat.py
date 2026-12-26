#!/usr/bin/env python3
"""Platform 命令行：用 API 令牌调用线上（或本地）后端接口，能力不超过网页前端。

用法：plat.py [--env prod|local] [-a 用户名] <命令> ...

  login [--stdin] [--default]           校验并保存一个账号，首次登录自动设为默认，同名只更新令牌
  accounts [--json]                     列出本机保存的账号，标明默认账号（不联网）
  use <用户名>                           更改默认账号，临时使用请用 -a admin whoami 等
  logout [用户名 ...] | logout --all     退出默认、指定或全部账号，只清本机令牌
  whoami                                当前身份和权限
  call <服务> <命令> ['<json>'|@文件|-]   调 /service/<服务>/<命令>，自动补 UserID
  post <路径> ['<json>'|@文件|-]          调任意 POST 接口，如 /misc/money/book/list

  guide [主题] [关键词]                  离线查看业务指南、查接口，如 guide api record/update
  money ...                             家庭记账，见 plat.py money -h
  library ...                           娱乐库，见 plat.py library -h 和技能文档

线上数据写操作默认只预览，确认无误后加 --yes 才执行。执行过的写操作在本机留一份记录
（~/.local/state/platform-cli/writes-YYYYMM.jsonl，通用命令记请求和结果码），不往数据库里写任何额外东西。
通用 call/post 根据命令和路径判断读写，详见 guide。

配置：~/.config/platform-cli/config.json（600 权限）。选用顺序：-a 用户名、PLATFORM_TOKEN、默认账号。
PLATFORM_API 可覆盖线上地址。退出默认账号后不会自动选用其他账号。
--env local 连本地后端（127.0.0.1:8080），用测试 admin 账号自动登录。
"""
from __future__ import annotations

import argparse
import copy
import datetime as dt
import difflib
import getpass
import http.cookiejar
import json
import os
import re
import sys
import tempfile
import urllib.error
import urllib.request
import uuid
from collections import Counter
from pathlib import Path

import money
import library_cover as cover
import library_model as model
from library_model import CliError

SKILL = Path(__file__).resolve().parents[1]
ROOT = SKILL.parent.parent.parent
CONFIG_PATH = Path(os.environ.get('XDG_CONFIG_HOME', Path.home() / '.config')) / 'platform-cli' / 'config.json'
STATE_DIR = Path(os.environ.get('XDG_STATE_HOME', Path.home() / '.local' / 'state')) / 'platform-cli'
PROD_API = 'https://plat.intmian.com/api'
LOCAL_API = 'http://127.0.0.1:8080'
UA = 'platform-cli/1'

READ_CMD = re.compile(r'^(get|list|search|check)', re.I)
READ_PATH = re.compile(r'/(list|get|get_all|search|check|capability|models|usage)$')


# ---------------- 配置 ----------------

def load_config() -> dict:
    try:
        cfg = json.loads(CONFIG_PATH.read_text(encoding='utf-8'))
    except FileNotFoundError:
        cfg = {}
    except ValueError:
        raise CliError(f'无法解析 {CONFIG_PATH}，请检查配置文件')

    # 旧版只有 prod.user/token/base。读时兼容，下次管理账号时再落盘。
    if not isinstance(cfg, dict) or not isinstance(cfg.get('prod', {}), dict):
        raise CliError('账号配置格式错误')
    prod = cfg.setdefault('prod', {})
    if 'token' in prod or 'user' in prod:
        user = prod.get('user')
        if not isinstance(user, str) or not user or 'accounts' in prod:
            raise CliError('旧版账号配置不完整或与多账号配置冲突')
        prod = cfg['prod'] = {'default': user, 'accounts': {
            user: {'token': prod.get('token'), 'base': prod.get('base', PROD_API)}
        }}
    accounts = prod.setdefault('accounts', {})
    default = prod.setdefault('default', None)
    if not isinstance(accounts, dict):
        raise CliError('账号列表配置错误')
    if default is not None and (not isinstance(default, str) or default not in accounts):
        raise CliError('默认账号配置错误')
    for name, entry in accounts.items():
        if not name or not isinstance(entry, dict) or not all(
            isinstance(entry.get(k), str) and entry[k] for k in ('base', 'token')
        ):
            raise CliError('账号配置缺少用户名、地址或令牌')
    return cfg


def save_config(cfg: dict) -> None:
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(CONFIG_PATH.parent, 0o700)
    fd, tmp = tempfile.mkstemp(dir=CONFIG_PATH.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(cfg, f, ensure_ascii=False, indent=2)
        os.replace(tmp, CONFIG_PATH)
    finally:
        Path(tmp).unlink(missing_ok=True)


def select_account(prod: dict, name: str | None) -> str:
    if name is None:
        name = prod['default']
    if name is None:
        if not prod['accounts']:
            raise CliError('还没有保存账号，请先运行 plat.py login')
        raise CliError('没有默认账号，请用 plat.py use 用户名 设置或用 -a 用户名 临时指定')
    if name not in prod['accounts']:
        raise CliError(f'本机未登录账号 {name}，用 plat.py accounts 查看')
    return name


def local_password() -> str:
    if os.environ.get('PLATFORM_PWD'):
        return os.environ['PLATFORM_PWD']
    text = (ROOT / 'backend/test/base_setting.toml').read_text(encoding='utf-8')
    m = re.search(r'^admin_pwd\s*=\s*"([^"]*)"', text, re.M)
    if not m:
        raise CliError('backend/test/base_setting.toml 里没有 admin_pwd')
    return m.group(1)


# ---------------- 客户端 ----------------

class Client:
    """env=prod 用令牌；env=local 用测试 admin 账号登录拿 cookie。"""

    def __init__(self, env: str = 'prod', token: str | None = None, base: str | None = None,
                 *, account: str | None = None):
        self.env = env
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.token = None
        self._user: str | None = None
        if env == 'local':
            if account is not None:
                raise CliError('本地测试环境不使用线上账号，请去掉 -a')
            self.base = (base or os.environ.get('PLATFORM_LOCAL_API') or LOCAL_API).rstrip('/')
            self._user = os.environ.get('PLATFORM_USER', 'admin')
            r = self.post('/login', {'username': self._user, 'password': local_password()})
            if r.get('code') != 0:
                raise CliError(f'本地登录失败：{r}')
        else:
            if account is not None and token is not None:
                raise CliError('不能同时指定账号和令牌')
            # 单独传入的令牌不应随默认账号的切换被发到另一个账号的自定义地址。
            self.token = token
            if account is None and token is None:
                self.token = os.environ.get('PLATFORM_TOKEN')
            saved_base = PROD_API
            if not self.token:
                prod = load_config()['prod']
                self._user = select_account(prod, account)
                entry = prod['accounts'][self._user]
                self.token = entry['token']
                saved_base = entry['base']
            self.base = (base or os.environ.get('PLATFORM_API') or saved_base).rstrip('/')

    def post(self, path: str, body=None) -> dict:
        headers = {'Content-Type': 'application/json', 'User-Agent': UA}
        if self.token:
            headers['Authorization'] = 'Bearer ' + self.token
        data = json.dumps(body if body is not None else {}, ensure_ascii=False).encode()
        req = urllib.request.Request(self.base + path, data, headers)
        try:
            raw = self.opener.open(req, timeout=60).read()
        except urllib.error.HTTPError as e:
            raise CliError(f'HTTP {e.code} {path}：{e.read()[:300].decode(errors="replace")}')
        except urllib.error.URLError as e:
            raise CliError(f'连不上 {self.base}：{e.reason}')
        try:
            return json.loads(raw or b'{}')
        except json.JSONDecodeError:
            raise CliError(f'{path} 返回的不是 JSON：{raw[:200]!r}')

    def check(self) -> dict:
        r = self.post('/check')
        if r.get('code') != 0:
            raise CliError(f'身份无效（令牌错误、过期或已吊销）：{r.get("msg")}')
        info = r.get('data')
        if not isinstance(info, dict) or not isinstance(info.get('User'), str) or not info['User']:
            raise CliError('身份校验未返回用户名')
        if self._user is not None and self._user != info['User']:
            raise CliError('令牌身份和选定账号不一致，请重新登录')
        return info

    @property
    def user(self) -> str:
        if not self._user:
            self._user = self.check()['User']
        return self._user

    def call(self, service: str, cmd: str, body: dict | None = None, check: bool = True):
        """调 RPC 服务，自动补 UserID；check=True 时失败抛错并只返回 data。"""
        payload = {'UserID': self.user, **(body or {})}
        r = self.post(f'/service/{service}/{cmd}', payload)
        if check and r.get('code') != 0:
            raise CliError(f'{service}/{cmd} 失败：{r.get("msg")}（后端只回 svr error 时，多半是参数不对或服务刚重启需要先 getDirTree）')
        return r.get('data') if check else r


# ---------------- 写操作：预览、确认、本机记录 ----------------

def record_write(c: Client, op: str, detail: dict) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    os.chmod(STATE_DIR, 0o700)
    path = STATE_DIR / f'writes-{dt.datetime.now():%Y%m}.jsonl'
    line = json.dumps({'time': dt.datetime.now().isoformat(timespec='seconds'), 'env': c.env, 'user': c.user, 'op': op, **detail}, ensure_ascii=False)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
    with os.fdopen(fd, 'a', encoding='utf-8') as f:
        f.write(line + '\n')


def confirm_or_preview(args, c: Client, title: str, lines: list[str]) -> bool:
    print(f'[{c.env} / {c.user}] {title}')
    for ln in lines:
        print('  ' + ln)
    if not args.yes:
        print('（预览，未执行。确认后加 --yes 再运行一次）')
        return False
    return True


def out(obj) -> None:
    print(json.dumps(obj, ensure_ascii=False, indent=2))


def read_body(arg: str | None) -> dict:
    if not arg:
        return {}
    if arg == '-':
        return json.loads(sys.stdin.read())
    if arg.startswith('@'):
        return json.loads(Path(arg[1:]).read_text(encoding='utf-8'))
    return json.loads(arg)


# ---------------- Library ----------------

LIBRARY_GROUP_TYPE = 1
LIBRARY_SUBGROUP = '_library_items_'
SET_FIELDS = {'title', 'author', 'year', 'category', 'remark', 'favorite', 'sensitive'}


class Library:
    def __init__(self, c: Client):
        self.c = c
        self._groups: list[dict] | None = None

    def groups(self) -> list[dict]:
        """所有 Library 分组：[{DirID, DirPath, GroupID, Title, SubGroupID}]"""
        if self._groups is not None:
            return self._groups
        tree = self.c.call('todone', 'getDirTree')['DirTree']
        found = []

        def walk(node, path):
            d = node['RootDir']
            p = path + ([d['Title']] if d.get('Title') else [])
            for g in node.get('ChildrenGrp') or []:
                if g.get('Type') == LIBRARY_GROUP_TYPE:
                    found.append({'DirID': d['ID'], 'DirPath': '/'.join(p), 'GroupID': g['ID'], 'Title': g['Title']})
            for child in node.get('ChildrenDir') or []:
                walk(child, p)

        walk(tree, [])
        for g in found:
            subs = self.c.call('todone', 'getSubGroup', {'ParentDirID': g['DirID'], 'GroupID': g['GroupID']}).get('SubGroups') or []
            main = next((s for s in subs if s['Title'] == LIBRARY_SUBGROUP), subs[0] if subs else None)
            g['SubGroupID'] = main['ID'] if main else None
        self._groups = found
        return found

    def group(self, gid: int | None) -> dict:
        gs = [g for g in self.groups() if g['SubGroupID']]
        if gid is not None:
            gs = [g for g in gs if g['GroupID'] == gid]
            if not gs:
                raise CliError(f'没有 ID 为 {gid} 的 Library 分组（plat.py library groups 查看）')
        if not gs:
            raise CliError('没有找到 Library 分组')
        if len(gs) > 1:
            raise CliError('有多个 Library 分组，请用 -g 指定：' + '、'.join(f"{g['GroupID']} {g['Title']}" for g in gs))
        return gs[0]

    def tasks(self, g: dict) -> list[dict]:
        req = {'ParentDirID': g['DirID'], 'GroupID': g['GroupID'], 'SubGroupID': g['SubGroupID'], 'ContainDone': True}
        return self.c.call('todone', 'getTasks', req).get('Tasks') or []

    def items(self, gid: int | None = None) -> list[tuple[dict, dict]]:
        """[(分组, 任务)]；不指定分组时遍历所有 Library 分组"""
        groups = [self.group(gid)] if gid is not None else [g for g in self.groups() if g['SubGroupID']]
        return [(g, t) for g in groups for t in self.tasks(g)]

    def find(self, task_id: int) -> tuple[dict, dict]:
        for g, t in self.items():
            if t['ID'] == task_id:
                return g, t
        raise CliError(f'Library 里没有 ID 为 {task_id} 的作品')

    def scope(self, g: dict, task_id: int) -> dict:
        return {'DirID': g['DirID'], 'GroupID': g['GroupID'], 'SubGroupID': g['SubGroupID'], 'TaskID': task_id}

    def save(self, g: dict, task: dict) -> None:
        self.c.call('todone', 'changeTask', {'DirID': g['DirID'], 'GroupID': g['GroupID'], 'SubGroupID': g['SubGroupID'], 'Data': task})

    def notes(self, g: dict, task_id: int) -> list[dict]:
        return self.c.call('todone', 'getLibraryNotes', self.scope(g, task_id)).get('Notes') or []

    def note(self, g: dict, task_id: int, note_id: str) -> dict:
        hits = [n for n in self.notes(g, task_id) if len(note_id) >= 8 and n['ID'].startswith(note_id)]
        if len(hits) != 1:
            raise CliError(f'没有找到唯一的备注 {note_id!r}，用 library history <作品ID> --notes 查看')
        return hits[0]

    def put_score_comment(self, g: dict, task_id: int, round_id: str, score_id: str, comment: str | None) -> None:
        """写评价正文。已有的只换正文，网页上打的多维度评分原样保留；没有就新建。可以放心重试。
        comment=None 表示没提到评价：只保证这条记录存在（网页要靠它打开评分），不动已有正文。"""
        key = {**self.scope(g, task_id), 'ScoreID': score_id}
        r = self.c.call('todone', 'getLibraryScoreDetail', key, check=False)
        if r.get('code') != 0:
            # 后端不区分“没有”和“出错”：真有一条不同的在，下面新建会报冲突，不会覆盖。
            self.c.call('todone', 'createLibraryScoreDetail', {**key, 'RoundID': round_id, 'ClientRequestID': score_id,
                                                              'Detail': {'Mode': 'simple', 'Comment': comment or ''}})
            return
        old = r['data']['Detail']
        if comment is not None and old['Comment'] != comment.strip():
            detail = {k: old.get(k) for k in ('Mode', 'ObjScore', 'SubScore', 'InnovateScore')}
            self.c.call('todone', 'changeLibraryScoreDetail', {**key, 'Revision': old['Revision'], 'Detail': {**detail, 'Comment': comment}})


def summarize(task: dict, extra=None) -> dict:
    if extra is None:
        extra = model.parse_extra(task.get('Note', ''))
    return {
        'id': task['ID'], 'title': task['Title'], 'category': extra.get('category', ''),
        'author': extra.get('author', ''), 'year': extra.get('year'), 'status': model.status_text(extra),
        'score': model.score_text(model.main_score(extra)), 'favorite': bool(extra.get('isFavorite')),
        'sensitive': bool(extra.get('isSensitive')),
        'rounds': len(extra.get('rounds') or []), 'updatedAt': extra.get('updatedAt', ''),
    }


def when(s: str | None) -> str | None:
    return model.parse_when(s) if s else None


class Edit:
    """改一个已有作品：取出 → 在 extra 上改 → confirm() 预览改动 → save()。"""

    def __init__(self, args, lib: Library):
        self.args, self.lib, self.c = args, lib, lib.c
        self.g, self.task = lib.find(args.id)
        self.title = self.task['Title']
        self.old = model.parse_extra(self.task['Note'])
        self.extra = copy.deepcopy(self.old)

    @property
    def changed(self) -> bool:
        return self.extra != self.old or self.title != self.task['Title']

    def confirm(self, what: str, *more: str) -> bool:
        """more 是作品数据以外的改动（评价正文、封面等）。返回 False 就是不用往下执行。"""
        lines = model.diff_lines(self.task['Title'], self.old, self.title, self.extra) + [m for m in more if m]
        if self.changed and not lines:
            # 可读摘要省略了秒、ID 等细节，不能因此丢掉真实变更。
            def raw(obj):
                return json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True).splitlines()
            lines = list(difflib.unified_diff(raw(self.old), raw(self.extra), n=1, lineterm=''))[2:]
        if not lines:
            print('没有变化')
            return False
        return confirm_or_preview(self.args, self.c, f"《{self.task['Title']}》（{self.task['ID']}）{what}", lines)

    def save(self, op: str) -> None:
        if self.changed:
            self.lib.save(self.g, {**self.task, 'Title': self.title, 'Note': model.dump_extra(self.extra)})
            record_write(self.c, op, {'task_id': self.task['ID'], 'before': self.task})


def save_score_comment(lib: Library, g: dict, task_id: int, extra: dict, score_id: str, comment: str | None) -> None:
    """评价正文在另一张表，只能在作品保存之后单独写；这一步失败时说清楚怎么接着做。"""
    i, _ = model.find_score(extra, score_id)
    try:
        lib.put_score_comment(g, task_id, extra['rounds'][i]['id'], score_id, comment)
    except CliError as e:
        raise CliError(f'作品和评分已保存，但评价正文没写进去：{e}\n'
                       f'  不要重跑原命令，单独补这一步：library score set {task_id} {score_id} --comment "评价正文" --yes')
    record_write(lib.c, 'library.score_comment', {'task_id': task_id, 'score_id': score_id, 'comment': comment})


def apply_fields(extra: dict, fields: dict) -> None:
    """作品资料字段；None 表示没提到，空串表示清空。"""
    for k, v in fields.items():
        if v is None:
            continue
        v = str(v).strip()
        if k == 'year':
            if v and not v.isdigit():
                raise CliError(f'年份 {v!r} 不是数字')
            extra.pop('year', None)
            if v:
                extra['year'] = int(v)
        elif k in ('favorite', 'sensitive'):
            if v.lower() not in ('1', 'true', 'yes', 'y', '是', '0', 'false', 'no', 'n', '否', ''):
                raise CliError(f'请写 {k}=1 或 {k}=0')
            key = 'isFavorite' if k == 'favorite' else 'isSensitive'
            extra[key] = v.lower() in ('1', 'true', 'yes', 'y', '是')
        else:
            extra[k] = v


def lib_list(args, lib: Library) -> None:
    rows = []
    want = args.status
    if want and want not in ('鸽了', '无状态'):
        want = model.STATUS[model.parse_status(want)]
    for g, t in lib.items(args.group):
        try:
            extra = model.parse_extra(t.get('Note', ''))
            s = summarize(t, extra)
        except CliError as error:
            print(f"跳过作品 {t['ID']}：{error}", file=sys.stderr)
            continue
        s['groupId'], s['group'] = g['GroupID'], g['Title']
        if not args.include_sensitive and s['sensitive'] != args.only_sensitive:
            continue
        if want and not s['status'].startswith(want):
            continue
        if args.category is not None and s['category'] != args.category:
            continue
        if args.favorite and not s['favorite']:
            continue
        if args.query:
            hay = ' '.join(str(v) for v in (s['title'], s['author'], s['category'], extra.get('remark', '')))
            if args.query.casefold() not in hay.casefold():
                continue
        if args.lib_op == 'timeline':
            rows.extend(model.timeline(s, extra))
        else:
            rows.append(s)
    if args.lib_op == 'timeline':
        since = model.parse_time(when(args.since))
        until = model.parse_time(when(args.until)) if args.until else float('inf')
        rows = [r for r in rows if since <= model.parse_time(r['time']) < until]
        rows.sort(key=lambda r: model.parse_time(r['time']), reverse=True)
        if args.json:
            return out(rows)
        for r in rows:
            print(f"{r['id']:>6}  {r['title']} · {r['round']}  {r['event']}")
        print(f'共 {len(rows)} 条')
        return
    if args.lib_op == 'stats':
        def count(key):
            return dict(Counter(r[key].split('（', 1)[0] if key == 'status' else r[key] for r in rows))
        return out(dict(total=len(rows), favorites=sum(r['favorite'] for r in rows), rounds=sum(r['rounds'] for r in rows),
                        byStatus=count('status'), byCategory=count('category'), byScore=count('score')))
    rows.sort(key=lambda r: model.parse_time(r['updatedAt']), reverse=True)
    if args.sort == 'default':
        order = ['进行中', '搁置', '无状态', '等待', '已完成', '鸽了', '放弃', '归档']
        rank = {status: i for i, status in enumerate(order)}
        rows.sort(key=lambda r: (rank.get(r['status'].split('（')[0], len(rank)), not r['favorite']))
    elif args.sort == 'score':
        rows.sort(key=lambda r: model.score_sort_key(r['score']), reverse=True)
    if args.json:
        out(rows)
        return
    for r in rows:
        extra = ' '.join(x for x in (r['category'], r['author'], str(r['year'] or ''), r['score'] and f"★{r['score']}", '♥' if r['favorite'] else '') if x)
        print(f"{r['id']:>6}  {r['title']}  [{r['status']}]  {extra}")
    print(f'共 {len(rows)} 项')


def lib_show(args, lib: Library) -> None:
    found = {t['ID']: (g, t) for g, t in lib.items() if t['ID'] in args.id}
    missing = [str(i) for i in args.id if i not in found]
    if missing:
        raise CliError(f'Library 里没有 ID 为 {"、".join(missing)} 的作品')
    rows = []
    for i in args.id:
        g, t = found[i]
        res = {'group': g, 'task': {k: v for k, v in t.items() if k != 'Note'}, 'summary': summarize(t), 'extra': model.parse_extra(t['Note'])}
        if args.notes:
            res['notes'] = lib.notes(g, i)
        rows.append(res)
    out(rows[0] if len(rows) == 1 else rows)


def lib_history(args, lib: Library) -> None:
    g, t = lib.find(args.id)
    print(f"《{t['Title']}》（{t['ID']}）")
    print('\n'.join(model.history_lines(model.parse_extra(t['Note']), lib.notes(g, args.id) if args.notes else None)))


def lib_set(args, lib: Library) -> None:
    e = Edit(args, lib)
    fields = {}
    for kv in args.pairs:
        k, eq, v = kv.partition('=')
        if not eq:
            raise CliError(f'参数要写成 字段=值：{kv}')
        if k.strip() not in SET_FIELDS:
            raise CliError(f'不支持改 {k}，可改：{"/".join(sorted(SET_FIELDS))}；其他用 round、score、cover、edit')
        fields[k.strip()] = v
    if 'title' in fields:
        e.title = fields.pop('title').strip()
        if not e.title:
            raise CliError('标题不能为空')
    apply_fields(e.extra, fields)
    if e.confirm('改资料'):
        e.save('library.set')
        print('已修改')


def lib_status(args, lib: Library) -> None:
    e = Edit(args, lib)
    idx = model.find_round(e.extra, args.round)
    if not model.add_status_log(e.extra, model.parse_status(args.status), args.comment, when(args.at), idx):
        print('那个时间的状态本来就是这个，没有变化')
        return
    model.check_round_times(e.extra['rounds'][idx])
    if e.confirm('记一条状态'):
        e.save('library.status')
        print('已记录')


def lib_record(args, lib: Library) -> None:
    is_new = args.id is None
    if is_new == (args.title is None):
        raise CliError('新作品写标题，已有作品用 --id，二选一')
    if args.comment is not None and not args.score:
        raise CliError('评价要和评分一起给；补改已有评分的评价用 library score set')
    if args.crop and not args.cover:
        raise CliError('--crop 要和 --cover 一起给')
    rec = {
        'added': when(args.added), 'start': when(args.start), 'end': when(args.end), 'reason': args.reason,
        'status': model.parse_status(args.status) if args.status else None, 'status_at': when(args.status_at),
        'score': model.parse_score(args.score) if args.score else None, 'score_at': when(args.score_at), 'main': args.main,
        'round_sel': args.round, 'new_round': args.new_round,
    }
    fields = {k: getattr(args, k) for k in ('author', 'year', 'category', 'remark')}
    if args.favorite:
        fields['favorite'] = '1'
    if args.sensitive:
        fields['sensitive'] = '1'
    pic = cover.prepare(*cover.load_source(args.cover), cover.parse_crop(args.crop)) if args.cover else None
    more = [cover.describe(pic) if pic else '', f'评价：{args.comment}' if args.comment else '']

    if is_new:
        g, title = lib.group(args.group), args.title.strip()
        if not title:
            raise CliError('标题不能为空')
        dup = [str(t['ID']) for t in lib.tasks(g) if t['Title'].strip().casefold() == title.casefold()]
        if dup and not args.new:
            raise CliError(f'已有同名作品（ID {"、".join(dup)}）。在它上面继续记用 --id，确实是另一部作品就加 --new')
        extra = model.default_extra(rec.pop('added'))
        apply_fields(extra, fields)
        score_id = model.apply_record(extra, is_new=True, **rec)
        lines = [f'分组：{g["Title"]}（{g["GroupID"]}）', *(ln for ln in model.describe(title, extra) if not ln.endswith('：-')), *(m for m in more if m)]
        if not confirm_or_preview(args, lib.c, f'新增作品《{title}》', lines):
            return
        if pic:
            cover.bind(extra, lib.c, pic)
        req = {'DirID': g['DirID'], 'GroupID': g['GroupID'], 'SubGroupID': g['SubGroupID'], 'ParentTask': 0, 'Title': title,
               'Note': model.dump_extra(extra), 'AfterID': 0, 'Started': False, 'TaskType': 0}
        task_id = (lib.c.call('todone', 'createTask', req).get('Task') or {}).get('ID')
        record_write(lib.c, 'library.record', {'task_id': task_id, 'title': title, 'created': True})
        if not task_id:
            raise CliError('后端没返回作品 ID，用 library list --include-sensitive -q 查一下有没有建成，再决定是否重试')
    else:
        if args.new or args.group is not None:
            raise CliError('--new 和 -g 只用于新作品')
        e = Edit(args, lib)
        g, task_id, extra = e.g, args.id, e.extra
        apply_fields(extra, fields)
        score_id = model.apply_record(extra, is_new=False, **rec)
        if not e.confirm('登记', *more):
            return
        if pic:
            cover.bind(extra, lib.c, pic)
        e.save('library.record')
    if score_id:
        save_score_comment(lib, g, task_id, extra, score_id, args.comment)
    print(f'已登记，作品 ID {task_id}' + (f'，评分 ID {score_id}' if score_id else ''))


def lib_score(args, lib: Library) -> None:
    if args.score_op == 'list':
        g, t = lib.find(args.id)
        extra = model.parse_extra(t['Note'])
        rows, main = [], model.main_score(extra)
        for rnd in extra.get('rounds') or []:
            for log in filter(model.is_score, rnd.get('logs') or []):
                r = lib.c.call('todone', 'getLibraryScoreDetail', {**lib.scope(g, args.id), 'ScoreID': log.get('id')}, check=False)
                rows.append({'id': log.get('id'), 'round': rnd.get('name'), 'time': log.get('time'), 'score': model.score_text(log),
                             'main': log is main, 'detail': r['data']['Detail'] if r.get('code') == 0 else None})
        out(rows)
        return
    e = Edit(args, lib)
    if args.score_op == 'add':
        score_id = model.add_score(e.extra, model.parse_score(args.score), when(args.at) or model.now_iso(),
                                   model.find_round(e.extra, args.round), args.main)
    else:
        i, j = model.find_score(e.extra, args.score_id)
        logs = e.extra['rounds'][i]['logs']
        score_id = logs[j]['id']
        if args.score_op == 'del':
            del logs[j]
            model.normalize_main_score(e.extra)
        else:
            if args.score:
                logs[j].update(model.parse_score(args.score))
            if args.at:
                logs[j]['time'] = when(args.at)
            if args.main:
                e.extra['mainScoreID'] = score_id
        model.sync_updated_at(e.extra)
    what = {'add': '加评分', 'set': '改评分', 'del': '删评分'}[args.score_op]
    comment = None if args.score_op == 'del' else args.comment
    if not e.confirm(what, '' if comment is None else f'评价：{comment or "（清空）"}'):
        return
    e.save(f'library.score.{args.score_op}')
    if args.score_op == 'add' or comment is not None:
        save_score_comment(lib, e.g, args.id, e.extra, score_id, comment)
    print(f'已{what}，评分 ID {score_id}')


def lib_round(args, lib: Library) -> None:
    e = Edit(args, lib)
    more = ''
    if args.round_op == 'add':
        idx = model.start_round(e.extra, args.name, when(args.at) or model.now_iso(), switch=not args.keep_current)
        what = '开新周目'
        if args.end:
            e.extra['rounds'][idx]['endTime'] = when(args.end)
    else:
        idx = model.find_round(e.extra, args.round)
        rnd = e.extra['rounds'][idx]
        if args.round_op == 'use':
            e.extra['currentRound'], what = idx, '切换当前周目'
        elif args.round_op == 'del':
            count = sum(n['RoundID'] == rnd.get('id') for n in lib.notes(e.g, args.id))
            more = f'连同这个周目的 {count} 条私人备注都会看不到' if count else ''
            model.delete_round(e.extra, idx)
            what = '删周目'
        else:
            what = '改周目'
            if args.name is not None:
                model.rename_round(rnd, args.name)
            if args.start:
                model.set_round_start(e.extra, idx, when(args.start))
            if args.end is not None:
                if args.end:
                    rnd['endTime'] = when(args.end)
                else:
                    rnd.pop('endTime', None)
    if args.round_op in ('add', 'set'):
        model.check_round_times(e.extra['rounds'][idx])
    if e.confirm(what, more):
        e.save(f'library.round.{args.round_op}')
        print(f'已{what}')


def lib_note(args, lib: Library) -> None:
    g, t = lib.find(args.id)
    scope, title = lib.scope(g, args.id), f"《{t['Title']}》（{args.id}）"
    if args.lib_op == 'note':
        extra = model.parse_extra(t['Note'])
        rnd, at = extra['rounds'][model.find_round(extra, args.round)], when(args.at) or model.now_iso()
        if not confirm_or_preview(args, lib.c, f"{title}的「{rnd.get('name')}」加私人备注", [f'{model.local_text(at)}  {args.content}']):
            return
        cmd, before = 'createLibraryNote', None
        req = {'RoundID': rnd['id'], 'EventTime': at, 'Content': args.content, 'ClientRequestID': str(uuid.uuid4())}
    else:
        before = lib.note(g, args.id, args.note_id)
        req = {'NoteID': before['ID'], 'Revision': before['Revision']}
        lines = [f"- {model.local_text(before['EventTime'])}  {before['Content']}"]
        cmd, what = 'delLibraryNote', '删私人备注（删了不能在网页恢复）'
        if args.lib_op == 'note-set':
            if args.content is None and not args.at:
                raise CliError('要改什么？用 --content 改内容，用 --at 改时间')
            cmd, what = 'changeLibraryNote', '改私人备注'
            req.update({'EventTime': when(args.at) or before['EventTime'],
                        'Content': before['Content'] if args.content is None else args.content})
            lines.append(f"+ {model.local_text(req['EventTime'])}  {req['Content']}")
        if not confirm_or_preview(args, lib.c, f'{title}{what}', lines):
            return
    r = lib.c.call('todone', cmd, {**scope, **req}) or {}
    note_id = (r.get('Note') or before or {}).get('ID')
    record_write(lib.c, f'library.{args.lib_op}', {'task_id': args.id, 'note_id': note_id, 'before': before})
    print(f'已完成，备注 ID {note_id}')


def lib_cover(args, lib: Library) -> None:
    if bool(args.source) == args.from_original:
        raise CliError('给一张图片（文件或网址），或者用 --from-original 从现有原图重新生成，二选一')
    e = Edit(args, lib)
    source = args.source or e.old.get('pictureAddress')
    if not source:
        raise CliError('这个作品没有原图，请直接给一张图片')
    pic = cover.prepare(*cover.load_source(source), cover.parse_crop(args.crop))
    if not e.confirm('换封面' if args.source else '从原图重新生成封面', cover.describe(pic)):
        return
    cover.bind(e.extra, lib.c, pic, keep_original=args.from_original)
    e.save('library.cover')
    print('封面已更新\n  ' + '\n  '.join(e.extra[k] for k in ('pictureAddress', 'pictureAddressDetail', 'picturePreview')))


def lib_edit(args, lib: Library) -> None:
    if not args.body:
        out(model.parse_extra(lib.find(args.id)[1]['Note']))
        return
    e = Edit(args, lib)
    e.extra = model.check_edited(read_body(args.body), e.old)
    if e.confirm('整份修改'):
        e.save('library.edit')
        print('已修改')


LIB_COMMANDS = {
    'groups': lambda args, lib: out(lib.groups()), 'list': lib_list, 'stats': lib_list, 'timeline': lib_list, 'show': lib_show, 'history': lib_history,
    'record': lib_record, 'set': lib_set, 'status': lib_status, 'score': lib_score, 'round': lib_round,
    'note': lib_note, 'note-set': lib_note, 'note-del': lib_note, 'cover': lib_cover, 'edit': lib_edit,
}


def add_library_parser(lib, with_yes) -> None:
    def cmd(parent, name, help_text, write=True):
        sp = parent.add_parser(name, help=help_text, description=help_text, allow_abbrev=False)
        return with_yes(sp) if write else sp

    def item(parent, name, help_text, write=True):
        sp = cmd(parent, name, help_text, write)
        sp.add_argument('id', type=int, help='作品 ID')
        return sp

    at_help = '发生时间，不带时区按本机时区，默认现在'
    round_help = '周目序号（从 1 起）、名称或 ID，默认当前周目'

    cmd(lib, 'groups', '列出 Library 分组', write=False)
    for name, help_text in [('list', '作品列表'), ('stats', '按状态、分类、主评分统计作品（JSON）'),
                            ('timeline', '全库时间线，不含私人备注及断点前的日志')]:
        sp = cmd(lib, name, help_text, write=False)
        sp.add_argument('-g', '--group', type=int, help='限定 Library 分组 ID')
        sp.add_argument('-q', '--query', help='搜标题、作者、分类、作品备注')
        sp.add_argument('--category', help='精确匹配分类')
        sp.add_argument('--favorite', action='store_true', help='仅收藏')
        scope = sp.add_mutually_exclusive_group()
        scope.add_argument('--include-sensitive', action='store_true', help='包含敏感作品（默认排除，搜索也一样）')
        scope.add_argument('--only-sensitive', action='store_true', help='仅敏感作品')
        if name != 'stats':
            sp.add_argument('--json', action='store_true')
        if name == 'timeline':
            sp.set_defaults(status=None)
            sp.add_argument('--since', help='起始时间（含）')
            sp.add_argument('--until', help='截止时间（不含）')
        else:
            sp.add_argument('-s', '--status', help='当前状态，也支持鸽了、无状态')
        if name == 'list':
            sp.add_argument('--sort', choices=['updated', 'default', 'score'], default='updated',
                            help='最近更新（默认）、网页默认顺序、主评分从高到低')
    sp = cmd(lib, 'show', '作品完整数据（JSON），可一次查多个', write=False)
    sp.add_argument('id', type=int, nargs='+')
    sp.add_argument('--notes', action='store_true', help='带上私人备注')
    sp = item(lib, 'history', '按周目看状态、评分历史', write=False)
    sp.add_argument('--notes', action='store_true', help='带上私人备注')

    sp = cmd(lib, 'record', '一次登记完：新作品写标题，已有作品用 --id')
    sp.add_argument('title', nargs='?')
    sp.add_argument('--id', type=int, help='在已有作品上继续记')
    sp.add_argument('--new', action='store_true', help='有同名作品也照样新建')
    sp.add_argument('-g', '--group', type=int, help='有多个 Library 分组时指定')
    for name, text in (('category', '分类'), ('author', '作者'), ('year', '年份'), ('remark', '作品备注（公开资料，可写别名）')):
        sp.add_argument(f'--{name}', help=text)
    sp.add_argument('--favorite', action='store_true', help='收藏')
    sp.add_argument('--sensitive', action='store_true', help='标为敏感，取消用 set 作品ID sensitive=0')
    sp.add_argument('--cover', help='封面图片，本地文件或网址')
    sp.add_argument('--crop', help='封面裁剪区域 左,上,宽,高，默认居中')
    which = sp.add_mutually_exclusive_group()
    which.add_argument('-r', '--round', help=round_help)
    which.add_argument('--new-round', help='开一个新周目；新作品则是首个周目的名称')
    sp.add_argument('--added', help='入库时间')
    sp.add_argument('--start', help='周目开始时间，同时记一条“进行中”')
    sp.add_argument('--end', help='周目结束时间，要同时给状态')
    sp.add_argument('-s', '--status', help='/'.join(model.STATUS.values()))
    sp.add_argument('--reason', help='状态原因')
    sp.add_argument('--status-at', help='状态变更时间，默认同结束时间，再默认现在')
    sp.add_argument('--score', help='1 到 5，可带 + 或 -')
    sp.add_argument('--comment', help='正式评价')
    sp.add_argument('--score-at', help='评分时间，默认同结束时间，再默认现在')
    sp.add_argument('--main', action='store_true', help='设为主评分')

    sp = item(lib, 'set', f'改资料：{"/".join(sorted(SET_FIELDS))}')
    sp.add_argument('pairs', nargs='+', metavar='字段=值')
    sp = item(lib, 'status', '记一条状态变更')
    sp.add_argument('status', help='/'.join(model.STATUS.values()))
    sp.add_argument('-c', '--comment', help='原因')
    sp.add_argument('--at', help=at_help)
    sp.add_argument('-r', '--round', help=round_help)

    score = lib.add_parser('score', help='评分和正式评价').add_subparsers(dest='score_op', required=True)
    item(score, 'list', '列出评分和评价（JSON）', write=False)
    sp = item(score, 'add', '加评分')
    sp.add_argument('score', help='1 到 5，可带 + 或 -')
    sp.add_argument('-r', '--round', help=round_help)
    edit = item(score, 'set', '改评分')
    edit.add_argument('score_id', help='评分 ID，可只写前 8 位')
    edit.add_argument('score', nargs='?', help='新分数，不改就不写')
    for s in (sp, edit):
        s.add_argument('--comment', help='正式评价')
        s.add_argument('--at', help='评分时间')
        s.add_argument('--main', action='store_true', help='设为主评分')
    item(score, 'del', '删评分').add_argument('score_id')

    rounds = lib.add_parser('round', help='周目管理，查看用 history').add_subparsers(dest='round_op', required=True)
    sp = item(rounds, 'add', '开新周目并切过去')
    sp.add_argument('name')
    sp.add_argument('--at', '--start', dest='at', help='开始时间，默认现在')
    sp.add_argument('--end', help='结束时间')
    sp.add_argument('--keep-current', action='store_true', help='补录用：不切换当前周目，也不结束它')
    sp = item(rounds, 'set', '改名称和时间')
    sp.add_argument('round', help=round_help)
    sp.add_argument('--name')
    sp.add_argument('--start')
    sp.add_argument('--end', help="结束时间，传空串 '' 清掉")
    item(rounds, 'use', '切换当前周目').add_argument('round', help=round_help)
    item(rounds, 'del', '删周目').add_argument('round', help=round_help)

    sp = item(lib, 'note', '加私人备注')
    sp.add_argument('content')
    sp.add_argument('--at', help=at_help)
    sp.add_argument('-r', '--round', help=round_help)
    sp = item(lib, 'note-set', '改私人备注')
    sp.add_argument('note_id', help='备注 ID，可只写前 8 位')
    sp.add_argument('--content')
    sp.add_argument('--at', help='备注时间')
    item(lib, 'note-del', '删私人备注').add_argument('note_id')

    sp = item(lib, 'cover', '换封面：一张原图自动生成三张')
    sp.add_argument('source', nargs='?', help='本地文件或网址')
    sp.add_argument('--crop', help='裁剪区域 左,上,宽,高（原图像素），默认居中')
    sp.add_argument('--from-original', action='store_true', help='用现有原图重新裁剪')
    sp = item(lib, 'edit', '整份编辑：不给文件就导出 JSON，给了就校验并提交')
    sp.add_argument('body', nargs='?', metavar='@文件|-')


def cmd_library(args, c: Client) -> None:
    LIB_COMMANDS[args.lib_op](args, Library(c))


# ---------------- 线上账号 ----------------

def show_default(prod: dict) -> None:
    if prod['default'] is not None:
        print(f"默认账号：{prod['default']}")
    elif prod['accounts']:
        print('当前没有默认账号，请用 plat.py use 用户名 设置')
    else:
        print('本机没有保存账号')
    if os.environ.get('PLATFORM_TOKEN'):
        print('注意：当前设置了 PLATFORM_TOKEN，未指定 -a 时仍使用环境变量中的令牌')


def cmd_login(args) -> None:
    raw = sys.stdin.readline().strip() if args.stdin else getpass.getpass('粘贴令牌（不回显）：').strip()
    if not raw.startswith('plt_'):
        raise CliError('令牌应以 plt_ 开头')
    c = Client('prod', token=raw, base=args.base)
    info = c.check()
    user = info['User']
    if args.account is not None and user != args.account:
        raise CliError(f'令牌属于 {user}，与指定账号 {args.account} 不符，未保存')
    cfg = load_config()
    prod = cfg['prod']
    accounts = prod['accounts']
    if not accounts or args.default:
        prod['default'] = user
    action = '已更新' if user in accounts else '已登录'
    accounts[user] = {'base': c.base, 'token': raw}
    save_config(cfg)
    print(f'{action} {user}（权限：{", ".join(info.get("Permission") or []) or "无"}）')
    show_default(prod)


def cmd_accounts(args) -> None:
    if args.env != 'prod':
        raise CliError('账号管理只适用于线上环境，本地测试账号自动登录')
    if args.op == 'login':
        cmd_login(args)
        return
    if args.account is not None and args.op != 'logout':
        raise CliError('此命令不使用 -a，请直接运行 plat.py accounts 或 plat.py use 用户名')
    cfg = load_config()
    prod = cfg['prod']
    accounts = prod['accounts']
    if args.op == 'accounts':
        if args.json:
            out({'default': prod['default'], 'accounts': [
                {'user': name, 'base': entry['base']} for name, entry in accounts.items()
            ], 'env_token': bool(os.environ.get('PLATFORM_TOKEN'))})
            return
        for name, entry in accounts.items():
            marker = '*' if name == prod['default'] else ' '
            print(f"{marker} {name}  {entry['base']}")
        show_default(prod)
        return
    if args.op == 'use':
        prod['default'] = select_account(prod, args.name)
        save_config(cfg)
    elif args.op == 'logout':
        if sum([args.all, bool(args.names), args.account is not None]) > 1:
            raise CliError('请只用一种方式指定退出账号：用户名列表、-a 或 --all')
        if args.all:
            names = list(accounts)
        elif args.names:
            names = list(dict.fromkeys(args.names))
        else:
            if args.account is None and os.environ.get('PLATFORM_TOKEN'):
                raise CliError('当前使用 PLATFORM_TOKEN，请取消该环境变量或明确指定要退出的本机账号')
            names = [select_account(prod, args.account)]
        # 先检查全部名字，避免其中一个拼错却退出了其余账号。
        for name in names:
            select_account(prod, name)
        for name in names:
            del accounts[name]
        if prod['default'] in names:
            prod['default'] = None
        if names:
            save_config(cfg)
            print(f'本机已退出 {"、".join(names)}，线上令牌仍有效')
    show_default(prod)


# ---------------- 通用命令 ----------------


def is_read(service_cmd: str | None, path: str) -> bool:
    if service_cmd is not None:
        return bool(READ_CMD.match(service_cmd))
    path = '/' + path.lstrip('/')
    if path == '/misc/subscription/check':
        return False  # 巡检会刷新状态和缓存
    return path in ('/admin/services', '/misc/money/book/export-json') or bool(READ_PATH.search(path))


def cmd_generic(args, c: Client) -> None:
    body = read_body(args.body)
    if args.op == 'call' and not isinstance(body, dict):
        raise CliError('call 的请求体需要 JSON 对象')
    if args.op == 'call':
        path, read = f'/service/{args.service}/{args.cmd}', is_read(args.cmd, '')
    else:
        path, read = args.path if args.path.startswith('/') else '/' + args.path, is_read(None, args.path)
    if not read:
        preview = json.dumps(body, ensure_ascii=False)
        if not confirm_or_preview(args, c, f'写操作 {path}', [preview if len(preview) < 2000 else preview[:2000] + ' …']):
            return
    if args.op == 'call':
        r = c.call(args.service, args.cmd, body, check=False)
    else:
        r = c.post(path, body)
    if not read:
        record_write(c, path, {'request': body, 'code': r.get('code') if isinstance(r, dict) else None})
    out(r)
    if isinstance(r, dict) and r.get('code', 0) != 0:
        raise CliError(f"{path} 请求失败：{r.get('msg') or r['code']}")


def guide(args):
    path = SKILL / 'reference' / (args.topic + '.md') if args.topic else SKILL / 'SKILL.md'
    body = path.read_text(encoding='utf-8')
    if args.query:
        # 接口按命令、路由或类型分段，保留命中的完整结构。
        sections = re.split(r'(?=^#{2,3} |^- `(?:POST|GET) )', body, flags=re.M)
        body = '\n'.join(part for part in sections if args.query.casefold() in part.casefold())
        if not body:
            raise CliError('没有匹配内容，去掉关键词查看全文')
    print(body.rstrip())


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog='plat.py', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter,
                                allow_abbrev=False)
    p.add_argument('--env', choices=['prod', 'local'], default='prod')
    p.add_argument('-a', '--account', help='仅本次使用的线上用户名，放在子命令前')
    sub = p.add_subparsers(dest='op', required=True)

    doc = sub.add_parser('guide', help='离线查看业务指南和接口')
    doc.add_argument('topic', nargs='?', choices=sorted(f.stem for f in (SKILL / 'reference').glob('*.md')))
    doc.add_argument('query', nargs='?', help='按关键词筛选段落')
    lg = sub.add_parser('login')
    lg.add_argument('--stdin', action='store_true', help='从标准输入读令牌')
    lg.add_argument('--base', help=f'线上 API 地址，默认 {PROD_API}')
    lg.add_argument('--default', action='store_true', help='登录成功后设为默认账号')
    sub.add_parser('accounts').add_argument('--json', action='store_true', help='输出 JSON')
    sub.add_parser('use').add_argument('name', help='新的默认用户名')
    logout = sub.add_parser('logout', allow_abbrev=False, description='只移除本机保存的令牌，不吊销线上令牌')
    logout.add_argument('names', nargs='*', help='一个或多个用户名，省略时退出默认账号')
    logout.add_argument('--all', action='store_true', help='退出本机所有账号')
    sub.add_parser('whoami')

    def with_yes(sp):
        sp.add_argument('--yes', action='store_true', help='确认执行写操作')
        return sp

    money.add_parser(sub, with_yes)
    cl = with_yes(sub.add_parser('call'))
    cl.add_argument('service')
    cl.add_argument('cmd')
    cl.add_argument('body', nargs='?')
    po = with_yes(sub.add_parser('post'))
    po.add_argument('path')
    po.add_argument('body', nargs='?')

    add_library_parser(sub.add_parser('library').add_subparsers(dest='lib_op', required=True), with_yes)
    return p


def main(argv: list[str]) -> int:
    args = build_parser().parse_args(argv)
    try:
        if args.op == 'guide':
            guide(args)
            return 0
        if args.op in ('login', 'accounts', 'use', 'logout'):
            cmd_accounts(args)
            return 0
        c = Client(args.env, account=args.account)
        if args.op == 'whoami':
            info = c.check()
            out({'env': args.env, 'base': c.base, **info})
        elif args.op in ('call', 'post'):
            cmd_generic(args, c)
        elif args.op == 'money':
            money.run(args, c, confirm_or_preview, record_write)
        elif args.op == 'library':
            cmd_library(args, c)
        return 0
    except (CliError, OSError, json.JSONDecodeError) as e:
        print(f'错误：{e}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
