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

  library groups                        列出 Library 分组
  library list [-g 分组ID] [-s 状态] [-q 关键字] [--json]
  library show <作品ID> [--notes]        作品完整数据（--notes 连私人备注一起）
  library set <作品ID> 字段=值 ...       改 title/author/year/category/remark/favorite
  library status <作品ID> <状态> [-c 原因]  记一条状态变更（等待/进行中/已完成/搁置/放弃/归档）
  library add <标题> [-g 分组ID] [--author ..] [--year ..] [--category ..] [--remark ..] [--todo 原因]
  library note <作品ID> <内容>           在当前周目加一条私人备注

线上数据写操作默认只预览，确认无误后加 --yes 才执行。执行过的写操作在本机留一份记录
（~/.local/state/platform-cli/writes-YYYYMM.jsonl，含改前数据），不往数据库里写任何额外东西。
通用 call/post 按命令名判断读写：get/list/search/check 开头（或路径以 /list、/get 等结尾）视为只读。

配置：~/.config/platform-cli/config.json（600 权限）。选用顺序：-a 用户名、PLATFORM_TOKEN、默认账号。
PLATFORM_API 可覆盖线上地址。退出默认账号后不会自动选用其他账号。
--env local 连本地后端（127.0.0.1:8080），用测试 admin 账号自动登录。
"""
from __future__ import annotations

import argparse
import copy
import datetime as dt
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
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
CONFIG_PATH = Path(os.environ.get('XDG_CONFIG_HOME', Path.home() / '.config')) / 'platform-cli' / 'config.json'
STATE_DIR = Path(os.environ.get('XDG_STATE_HOME', Path.home() / '.local' / 'state')) / 'platform-cli'
PROD_API = 'https://plat.intmian.com/api'
LOCAL_API = 'http://127.0.0.1:8080'
UA = 'platform-cli/1'

READ_CMD = re.compile(r'^(get|list|search|check)', re.I)
READ_PATH = re.compile(r'/(list|get|get_all|search|check|compute|capability|models|usage)$')


class CliError(Exception):
    pass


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

STATUS = {0: '等待', 1: '进行中', 2: '已完成', 3: '搁置', 4: '放弃', 5: '归档'}
STATUS_ALIAS = {
    'todo': 0, '等待': 0, '想看': 0, '想玩': 0,
    'doing': 1, '进行中': 1, '在看': 1, '在玩': 1,
    'done': 2, '已完成': 2, '完成': 2,
    'wait': 3, '搁置': 3,
    'give_up': 4, 'giveup': 4, '放弃': 4,
    'archived': 5, '归档': 5,
}
LOG_CHANGE_STATUS, LOG_SCORE, LOG_NOTE, LOG_CUTOFF, LOG_ADD = 0, 1, 2, 3, 4
LIBRARY_GROUP_TYPE = 1
LIBRARY_SUBGROUP = '_library_items_'
SET_FIELDS = {'title', 'author', 'year', 'category', 'remark', 'favorite'}


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def parse_time(s: str | None) -> float:
    if not s:
        return float('-inf')
    try:
        return dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
    except ValueError:
        return float('-inf')


def parse_status(s: str) -> int:
    if s.isdigit() and int(s) in STATUS:
        return int(s)
    v = STATUS_ALIAS.get(s.strip().lower())
    if v is None:
        raise CliError(f'不认识的状态 {s}，可选：{"/".join(STATUS.values())}')
    return v


def latest_log(extra: dict, pred) -> dict | None:
    best, best_t = None, float('-inf')
    for rnd in extra.get('rounds') or []:
        for log in rnd.get('logs') or []:
            if not pred(log):
                continue
            t = parse_time(log.get('time'))
            if t != float('-inf') and t >= best_t:
                best, best_t = log, t
    return best


def current_status(extra: dict) -> tuple[int | None, str]:
    """当前状态从最新状态日志推导（与前端 getCurrentStatusSnapshot 一致），返回 (状态, 原因)。"""
    log = latest_log(extra, lambda l: l.get('type') == LOG_CHANGE_STATUS)
    if log and log.get('status') is not None:
        return log['status'], (log.get('comment') or '').strip()
    return extra.get('status'), ''


def main_score(extra: dict) -> dict | None:
    sid = extra.get('mainScoreID')
    if sid:
        for rnd in extra.get('rounds') or []:
            for log in rnd.get('logs') or []:
                if log.get('type') == LOG_SCORE and log.get('id') == sid:
                    return log
    return latest_log(extra, lambda l: l.get('type') == LOG_SCORE)


def score_text(log: dict | None) -> str:
    if not log or log.get('score') is None:
        return ''
    return f"{log['score']}{'+' if log.get('scorePlus') else ''}{'-' if log.get('scoreSub') else ''}"


def status_text(extra: dict) -> str:
    st, reason = current_status(extra)
    if st is None:
        return '无状态'
    name = STATUS.get(st, str(st))
    if st == 3 and not reason:
        log = latest_log(extra, lambda l: l.get('type') == LOG_CHANGE_STATUS)
        if log and dt.datetime.now(dt.timezone.utc).timestamp() - parse_time(log.get('time')) >= 30 * 86400:
            name = '鸽了'
    return f'{name}（{reason}）' if reason else name


def parse_extra(note: str) -> dict:
    try:
        extra = json.loads(note) if note and note.strip() else None
    except json.JSONDecodeError:
        extra = None
    if not isinstance(extra, dict):
        raise CliError('这条任务的 Note 不是 Library 数据，拒绝按 Library 处理')
    return extra


def default_extra() -> dict:
    now = now_iso()
    return {
        'pictureAddress': '', 'pictureAddressDetail': '', 'picturePreview': '', 'pictureAddressPreview': '',
        'author': '', 'remark': '', 'category': '', 'isFavorite': False, 'currentRound': 0,
        'rounds': [{'id': str(uuid.uuid4()), 'name': '首周目', 'logs': [{'type': LOG_ADD, 'time': now}], 'startTime': now}],
        'createdAt': now, 'updatedAt': now,
    }


def sync_updated_at(extra: dict) -> None:
    """updatedAt 跟随最新一条非备注、非时间线截止的日志（与前端 syncLibraryUpdatedAtFromLatestLog 一致）。"""
    log = latest_log(extra, lambda l: l.get('type') not in (LOG_NOTE, LOG_CUTOFF))
    if log:
        extra['updatedAt'] = log['time']
    elif extra.get('createdAt'):
        extra['updatedAt'] = extra['createdAt']


def add_status_log(extra: dict, status: int, comment: str | None) -> bool:
    """追加状态日志，规则同前端 addStatusLog。返回 False 表示无变化。"""
    cur, reason = current_status(extra)
    reason_status = status in (0, 3)
    comment = (comment or '').strip() if reason_status else comment
    if status == cur:
        if not reason_status:
            return False
        if status == 3:
            w = latest_log(extra, lambda l: l.get('type') == LOG_CHANGE_STATUS and l.get('status') == 3)
            reason = (w.get('comment') or '').strip() if w else ''
        if reason == comment:
            return False
    now = now_iso()
    rounds = extra.get('rounds') or []
    idx = extra.get('currentRound') or 0
    if not (0 <= idx < len(rounds)):
        raise CliError('当前周目索引无效，请在网页上处理')
    log = {'type': LOG_CHANGE_STATUS, 'time': now, 'status': status}
    if comment:
        log['comment'] = comment
    rounds[idx].setdefault('logs', []).append(log)
    if status == 2:
        rounds[idx]['endTime'] = now
    sync_updated_at(extra)
    return True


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


def summarize(task: dict) -> dict:
    extra = parse_extra(task.get('Note', ''))
    return {
        'id': task['ID'], 'title': task['Title'], 'category': extra.get('category', ''),
        'author': extra.get('author', ''), 'year': extra.get('year'), 'status': status_text(extra),
        'score': score_text(main_score(extra)), 'favorite': bool(extra.get('isFavorite')),
        'rounds': len(extra.get('rounds') or []), 'updatedAt': extra.get('updatedAt', ''),
    }


def cmd_library(args, c: Client) -> None:
    lib = Library(c)
    op = args.lib_op
    if op == 'groups':
        out(lib.groups())
    elif op == 'list':
        rows = []
        for _, t in lib.items(args.group):
            try:
                s = summarize(t)
            except CliError:
                continue
            if args.status:
                want = '鸽了' if args.status == '鸽了' else STATUS[parse_status(args.status)]
                if not s['status'].startswith(want):
                    continue
            if args.query:
                hay = ' '.join(str(v) for v in (s['title'], s['author'], s['category'], parse_extra(t['Note']).get('remark', '')))
                if args.query.lower() not in hay.lower():
                    continue
            rows.append(s)
        rows.sort(key=lambda r: r['updatedAt'], reverse=True)
        if args.json:
            out(rows)
            return
        for r in rows:
            extra = ' '.join(x for x in (r['category'], r['author'], str(r['year'] or ''), r['score'] and f"★{r['score']}", '♥' if r['favorite'] else '') if x)
            print(f"{r['id']:>6}  {r['title']}  [{r['status']}]  {extra}")
        print(f'共 {len(rows)} 项')
    elif op == 'show':
        g, t = lib.find(args.id)
        res = {'group': g, 'task': {k: v for k, v in t.items() if k != 'Note'}, 'summary': summarize(t), 'extra': parse_extra(t['Note'])}
        if args.notes:
            res['notes'] = c.call('todone', 'getLibraryNotes', lib.scope(g, t['ID'])).get('Notes') or []
        out(res)
    elif op == 'set':
        g, t = lib.find(args.id)
        extra = parse_extra(t['Note'])
        new_t, new_extra = copy.deepcopy(t), copy.deepcopy(extra)
        changes = []
        for kv in args.pairs:
            if '=' not in kv:
                raise CliError(f'参数要写成 字段=值：{kv}')
            k, v = kv.split('=', 1)
            k = k.strip()
            if k not in SET_FIELDS:
                raise CliError(f'不支持改 {k}，可改：{"/".join(sorted(SET_FIELDS))}；其他字段用 call todone changeTask')
            if k == 'title':
                old, new_t['Title'] = t['Title'], v.strip()
                changes.append(f'标题：{old} → {new_t["Title"]}')
            elif k == 'year':
                old = extra.get('year')
                if v.strip():
                    new_extra['year'] = int(v)
                else:
                    new_extra.pop('year', None)
                changes.append(f'年份：{old} → {new_extra.get("year")}')
            elif k == 'favorite':
                old = bool(extra.get('isFavorite'))
                new_extra['isFavorite'] = v.strip().lower() in ('1', 'true', 'yes', 'y', '是')
                changes.append(f'收藏：{old} → {new_extra["isFavorite"]}')
            else:
                old = extra.get(k, '')
                new_extra[k] = v.strip()
                changes.append(f'{k}：{old!r} → {new_extra[k]!r}')
        if new_extra == extra and new_t['Title'] == t['Title']:
            print('没有变化')
            return
        if not confirm_or_preview(args, c, f"修改《{t['Title']}》（{t['ID']}）", changes):
            return
        new_t['Note'] = json.dumps(new_extra, ensure_ascii=False, separators=(',', ':'))
        lib.save(g, new_t)
        record_write(c, 'library.set', {'task_id': t['ID'], 'changes': changes, 'before': t})
        print('已修改')
    elif op == 'status':
        g, t = lib.find(args.id)
        extra = parse_extra(t['Note'])
        new_extra = copy.deepcopy(extra)
        st = parse_status(args.status)
        if not add_status_log(new_extra, st, args.comment):
            print(f'状态已经是 {status_text(extra)}，没有变化')
            return
        lines = [f'状态：{status_text(extra)} → {status_text(new_extra)}']
        if st == 2:
            lines.append('同时把当前周目标为结束')
        if not confirm_or_preview(args, c, f"《{t['Title']}》（{t['ID']}）记一条状态变更", lines):
            return
        new_t = {**t, 'Note': json.dumps(new_extra, ensure_ascii=False, separators=(',', ':'))}
        lib.save(g, new_t)
        record_write(c, 'library.status', {'task_id': t['ID'], 'changes': lines, 'before': t})
        print('已记录')
    elif op == 'add':
        g = lib.group(args.group)
        title = args.title.strip()
        dup = [t for t in lib.tasks(g) if t['Title'].strip() == title]
        extra = default_extra()
        extra.update({'author': args.author or '', 'category': args.category or '', 'remark': args.remark or ''})
        if args.year:
            extra['year'] = args.year
        if args.todo:
            add_status_log(extra, 0, args.todo)
        lines = [f'分组：{g["Title"]}（{g["GroupID"]}）', f'分类：{extra["category"] or "-"}  作者：{extra["author"] or "-"}  年份：{extra.get("year") or "-"}']
        if args.todo:
            lines.append(f'状态：等待（{args.todo}）')
        if dup:
            lines.append('注意：已有同名作品 ' + '、'.join(str(t['ID']) for t in dup))
        if not confirm_or_preview(args, c, f'新增作品《{title}》', lines):
            return
        req = {'DirID': g['DirID'], 'GroupID': g['GroupID'], 'SubGroupID': g['SubGroupID'], 'ParentTask': 0, 'Title': title,
               'Note': json.dumps(extra, ensure_ascii=False, separators=(',', ':')), 'AfterID': 0, 'Started': False, 'TaskType': 0}
        task = c.call('todone', 'createTask', req).get('Task') or {}
        record_write(c, 'library.add', {'task_id': task.get('ID'), 'title': title})
        print(f'已新增，ID {task.get("ID")}')
    elif op == 'note':
        g, t = lib.find(args.id)
        extra = parse_extra(t['Note'])
        rounds = extra.get('rounds') or []
        rnd = rounds[extra.get('currentRound') or 0] if rounds else None
        if not rnd or not rnd.get('id'):
            raise CliError('当前周目没有稳定 ID（旧数据），请先在网页上打开这个作品让它补齐')
        if not confirm_or_preview(args, c, f"给《{t['Title']}》（{t['ID']}）的「{rnd.get('name')}」加备注", [args.content]):
            return
        note = c.call('todone', 'createLibraryNote', {**lib.scope(g, t['ID']), 'RoundID': rnd['id'], 'EventTime': now_iso(),
                                                      'Content': args.content, 'ClientRequestID': str(uuid.uuid4())}).get('Note')
        record_write(c, 'library.note', {'task_id': t['ID'], 'note_id': (note or {}).get('ID')})
        print('已添加')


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
    return bool(READ_PATH.search(path))


def cmd_generic(args, c: Client) -> None:
    body = read_body(args.body)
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
        record_write(c, path, {'request': body, 'code': r.get('code')})
    out(r)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog='plat.py', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter,
                                allow_abbrev=False)
    p.add_argument('--env', choices=['prod', 'local'], default='prod')
    p.add_argument('-a', '--account', help='仅本次使用的线上用户名，放在子命令前')
    sub = p.add_subparsers(dest='op', required=True)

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

    cl = with_yes(sub.add_parser('call'))
    cl.add_argument('service')
    cl.add_argument('cmd')
    cl.add_argument('body', nargs='?')
    po = with_yes(sub.add_parser('post'))
    po.add_argument('path')
    po.add_argument('body', nargs='?')

    lib = sub.add_parser('library').add_subparsers(dest='lib_op', required=True)
    lib.add_parser('groups')
    ls = lib.add_parser('list')
    ls.add_argument('-g', '--group', type=int)
    ls.add_argument('-s', '--status')
    ls.add_argument('-q', '--query')
    ls.add_argument('--json', action='store_true')
    sh = lib.add_parser('show')
    sh.add_argument('id', type=int)
    sh.add_argument('--notes', action='store_true')
    st = with_yes(lib.add_parser('set'))
    st.add_argument('id', type=int)
    st.add_argument('pairs', nargs='+')
    ss = with_yes(lib.add_parser('status'))
    ss.add_argument('id', type=int)
    ss.add_argument('status')
    ss.add_argument('-c', '--comment')
    ad = with_yes(lib.add_parser('add'))
    ad.add_argument('title')
    ad.add_argument('-g', '--group', type=int)
    ad.add_argument('--author')
    ad.add_argument('--year', type=int)
    ad.add_argument('--category')
    ad.add_argument('--remark')
    ad.add_argument('--todo', help='直接设为“等待”并写原因')
    nt = with_yes(lib.add_parser('note'))
    nt.add_argument('id', type=int)
    nt.add_argument('content')
    return p


def main(argv: list[str]) -> int:
    args = build_parser().parse_args(argv)
    try:
        if args.op in ('login', 'accounts', 'use', 'logout'):
            cmd_accounts(args)
            return 0
        c = Client(args.env, account=args.account)
        if args.op == 'whoami':
            info = c.check()
            out({'env': args.env, 'base': c.base, **info})
        elif args.op in ('call', 'post'):
            cmd_generic(args, c)
        elif args.op == 'library':
            cmd_library(args, c)
        return 0
    except (CliError, OSError) as e:
        print(f'错误：{e}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
