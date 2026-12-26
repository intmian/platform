"""Library 作品数据（Task.Note 里的 LibraryExtra）的纯逻辑：不联网、不读写文件。

规则跟着 frontend/src/todone/libraryUtil.ts 走，改那边时这里要一起看。
和网页不同的只有两处，都是补录需要的：时间可以指定；给了结束时间的任何状态都写周目结束时间
（网页只有“已完成”会写）。
"""
from __future__ import annotations

import copy
import datetime as dt
import difflib
import json
import re
import uuid


class CliError(Exception):
    pass


STATUS = {0: '等待', 1: '进行中', 2: '已完成', 3: '搁置', 4: '放弃', 5: '归档'}
STATUS_ALIAS = {
    'todo': 0, '等待': 0, '想看': 0, '想玩': 0,
    'doing': 1, '进行中': 1, '在看': 1, '在玩': 1,
    'done': 2, '已完成': 2, '完成': 2,
    'wait': 3, '搁置': 3,
    'give_up': 4, 'giveup': 4, '放弃': 4,
    'archived': 5, '归档': 5,
}
TODO, DOING, DONE, WAIT = 0, 1, 2, 3
LOG_CHANGE_STATUS, LOG_SCORE, LOG_NOTE, LOG_CUTOFF, LOG_ADD = 0, 1, 2, 3, 4
EXTRA_KEYS = {
    'pictureAddress', 'pictureAddressDetail', 'picturePreview', 'author', 'year', 'remark', 'category',
    'isFavorite', 'isSensitive', 'currentRound', 'rounds', 'mainScoreID', 'createdAt', 'updatedAt',
}


# ---------------- 时间 ----------------

def to_iso(t: dt.datetime) -> str:
    """和前端 toISOString() 同样的写法：UTC、毫秒、Z 结尾。"""
    return t.astimezone(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def now_iso() -> str:
    return to_iso(dt.datetime.now(dt.timezone.utc))


def read_iso(s: str) -> dt.datetime:
    """Python 3.9 的 fromisoformat 不认 Z，小数也只认 3 位或 6 位（后端会给纳秒），先整理一下。"""
    s = re.sub(r'[zZ]$', '+00:00', s)
    return dt.datetime.fromisoformat(re.sub(r'\.(\d+)', lambda m: '.' + m.group(1)[:6].ljust(6, '0'), s))


def parse_when(s: str) -> str:
    """用户输入的时间 → 存库格式。不带时区的按本机时区算，只写日期算当天零点。"""
    try:
        return to_iso(read_iso(s.strip()))
    except ValueError:
        raise CliError(f'看不懂的时间 {s!r}，写成 "2026-12-18 23:09" 或 "2026-12-18T23:09+08:00"')


def parse_time(s: str | None) -> float:
    if not isinstance(s, str) or not s:
        return float('-inf')
    try:
        return read_iso(s).timestamp()
    except ValueError:
        return float('-inf')


def local_text(s: str | None) -> str:
    t = parse_time(s)
    return '-' if t == float('-inf') else f'{dt.datetime.fromtimestamp(t):%Y-%m-%d %H:%M}'


# ---------------- 读 ----------------

def parse_status(s: str) -> int:
    if s.isdigit() and int(s) in STATUS:
        return int(s)
    v = STATUS_ALIAS.get(s.strip().lower())
    if v is None:
        raise CliError(f'不认识的状态 {s}，可选：{"/".join(STATUS.values())}')
    return v


def parse_score(s: str) -> dict:
    m = re.fullmatch(r'([1-5])([+-]?)', s.strip().replace('＋', '+').replace('－', '-'))
    if not m:
        raise CliError(f'评分 {s!r} 不对，写成 1 到 5，可带 + 或 -，如 3+')
    return {'score': int(m.group(1)), 'scorePlus': m.group(2) == '+', 'scoreSub': m.group(2) == '-'}


def parse_extra(note: str) -> dict:
    try:
        extra = json.loads(note) if note and note.strip() else None
    except json.JSONDecodeError:
        extra = None
    if not isinstance(extra, dict):
        raise CliError('这条任务的 Note 不是 Library 数据，拒绝按 Library 处理')
    return extra


def dump_extra(extra: dict) -> str:
    return json.dumps(extra, ensure_ascii=False, separators=(',', ':'))


def latest_log(extra: dict, pred, until: float = float('inf')) -> dict | None:
    """时间最晚的一条；同一时刻取写在后面的，和前端一致。"""
    best, best_t = None, float('-inf')
    for rnd in extra.get('rounds') or []:
        for log in rnd.get('logs') or []:
            if not pred(log):
                continue
            t = parse_time(log.get('time'))
            if best_t <= t <= until and t != float('-inf'):
                best, best_t = log, t
    return best


def is_status(log: dict) -> bool:
    return log.get('type') == LOG_CHANGE_STATUS


def is_score(log: dict) -> bool:
    return log.get('type') == LOG_SCORE


def current_status(extra: dict, until: float = float('inf')) -> tuple[int | None, str]:
    """当前状态从最新状态日志推导（与前端 getCurrentStatusSnapshot 一致），返回 (状态, 原因)。"""
    log = latest_log(extra, is_status, until)
    if log and log.get('status') is not None:
        return log['status'], (log.get('comment') or '').strip()
    return None, ''


def status_text(extra: dict) -> str:
    st, reason = current_status(extra)
    if st is None:
        return '无状态'
    name = STATUS.get(st, str(st))
    if st == WAIT and not reason:
        log = latest_log(extra, is_status)
        if dt.datetime.now(dt.timezone.utc).timestamp() - parse_time(log.get('time')) >= 30 * 86400:
            name = '鸽了'
    return f'{name}（{reason}）' if reason else name


def main_score(extra: dict) -> dict | None:
    sid = extra.get('mainScoreID')
    for rnd in extra.get('rounds') or []:
        for log in rnd.get('logs') or []:
            if sid and is_score(log) and log.get('id') == sid:
                return log
    return latest_log(extra, is_score)


def score_text(log: dict | None) -> str:
    if not log or log.get('score') is None:
        return ''
    return f"{log['score']}{'+' if log.get('scorePlus') else ''}{'-' if log.get('scoreSub') else ''}"


def find_round(extra: dict, sel: str | None) -> int:
    """按序号（从 1 起）、名称或 ID（可只写前 8 位以上）找周目，返回下标；不指定就是当前周目。"""
    rounds = extra.get('rounds') or []
    if sel is None:
        idx = extra.get('currentRound') or 0
        if not 0 <= idx < len(rounds):
            raise CliError('当前周目索引无效，用 library round use 指定一个')
        return idx
    sel = sel.strip()
    if sel.isdigit() and 1 <= int(sel) <= len(rounds):
        return int(sel) - 1
    hits = [i for i, r in enumerate(rounds)
            if r.get('name') == sel or (len(sel) >= 8 and str(r.get('id', '')).startswith(sel))]
    if len(hits) != 1:
        names = '、'.join(f'{i + 1} {r.get("name")}' for i, r in enumerate(rounds))
        raise CliError(f'{"有多个" if hits else "没有"}周目 {sel!r}，现有：{names}')
    return hits[0]


def find_score(extra: dict, sid: str) -> tuple[int, int]:
    """按评分 ID（可只写前 8 位以上）找，返回 (周目下标, 日志下标)。"""
    hits = [(i, j) for i, r in enumerate(extra.get('rounds') or []) for j, log in enumerate(r.get('logs') or [])
            if is_score(log) and len(sid) >= 8 and str(log.get('id', '')).startswith(sid)]
    if len(hits) != 1:
        raise CliError(f'没有找到唯一的评分 {sid!r}，用 library score list <作品ID> 查看')
    return hits[0]


# ---------------- 改 ----------------

def default_extra(added: str | None = None) -> dict:
    at = added or now_iso()
    return {
        'pictureAddress': '', 'pictureAddressDetail': '', 'picturePreview': '',
        'author': '', 'remark': '', 'category': '', 'isFavorite': False, 'currentRound': 0,
        'rounds': [{'id': str(uuid.uuid4()), 'name': '首周目', 'logs': [{'type': LOG_ADD, 'time': at}], 'startTime': at}],
        'createdAt': at, 'updatedAt': at,
    }


def sync_updated_at(extra: dict) -> None:
    """updatedAt 跟随最新一条非备注、非时间线截止的日志（与前端 syncLibraryUpdatedAtFromLatestLog 一致）。"""
    log = latest_log(extra, lambda l: l.get('type') not in (LOG_NOTE, LOG_CUTOFF))
    if log:
        extra['updatedAt'] = log['time']
    elif extra.get('createdAt'):
        extra['updatedAt'] = extra['createdAt']


def normalize_main_score(extra: dict) -> None:
    """主评分指向的日志没了，就改指最新一条评分（与前端 normalizeMainScoreSelection 一致）。"""
    log = main_score(extra)
    if log and log.get('id'):
        extra['mainScoreID'] = log['id']
    else:
        extra.pop('mainScoreID', None)


def set_added_time(extra: dict, at: str) -> None:
    old = extra.get('createdAt')
    extra['createdAt'] = at
    for rnd in extra['rounds']:
        for log in rnd.get('logs') or []:
            if log.get('type') == LOG_ADD:
                log['time'] = at
        # 周目没单独设过开始时间时，开始时间就是入库时间，一起挪。
        if rnd.get('startTime') == old:
            rnd['startTime'] = at
    sync_updated_at(extra)


def add_status_log(extra: dict, status: int, comment: str | None = None, at: str | None = None, idx: int | None = None) -> bool:
    """追加状态日志，规则同前端 addStatusLog；返回 False 表示那个时刻本来就是这个状态。"""
    at = at or now_iso()
    comment = (comment or '').strip()
    old_status, old_reason = current_status(extra, parse_time(at))
    # 只有“等待”“搁置”允许状态不变、只换原因。
    if status == old_status and (status not in (TODO, WAIT) or comment == old_reason):
        return False
    rnd = extra['rounds'][find_round(extra, None) if idx is None else idx]
    log = {'type': LOG_CHANGE_STATUS, 'time': at, 'status': status}
    if comment:
        log['comment'] = comment
    rnd.setdefault('logs', []).append(log)
    if status == DONE:
        rnd['endTime'] = at
    sync_updated_at(extra)
    return True


def auto_start_log(rnd: dict) -> dict | None:
    """“开始某周目”那条自动日志：改周目名称、开始时间时它要跟着变。"""
    doing = [l for l in rnd.get('logs') or [] if is_status(l) and l.get('status') == DOING]
    for log in doing:
        if log.get('autoRoundStart'):
            return log
    if doing and (doing[0].get('comment') or '').strip() in (f'开始{rnd.get("name")}', f'开始了{rnd.get("name")}'):
        doing[0]['autoRoundStart'] = True
        return doing[0]
    return None


def rename_round(rnd: dict, name: str) -> None:
    if not name.strip():
        raise CliError('周目名称不能为空')
    log = auto_start_log(rnd)
    rnd['name'] = name.strip()
    if log:
        log['comment'] = f'开始{rnd["name"]}'


def set_round_start(extra: dict, idx: int, at: str) -> None:
    rnd = extra['rounds'][idx]
    log = auto_start_log(rnd)
    rnd['startTime'] = at
    if log:
        log['time'] = at
    sync_updated_at(extra)


def check_round_times(rnd: dict) -> None:
    if rnd.get('endTime') and parse_time(rnd['endTime']) < parse_time(rnd.get('startTime')):
        raise CliError(f'「{rnd.get("name")}」的结束时间 {local_text(rnd["endTime"])} 早于开始时间 {local_text(rnd.get("startTime"))}')


def start_round(extra: dict, name: str, at: str, switch: bool = True) -> int:
    """开新周目（同前端 startNewRound）。switch=False 用来补录更早的周目，不动当前周目。"""
    name = name.strip()
    if not name:
        raise CliError('周目名称不能为空')
    if any(r.get('name') == name for r in extra['rounds']):
        raise CliError(f'已经有叫「{name}」的周目')
    if switch:
        cur = extra['rounds'][find_round(extra, None)]
        if parse_time(at) < parse_time(cur.get('startTime')):
            raise CliError(f'新周目的开始时间早于当前周目「{cur.get("name")}」，补录更早的周目用 library round add --keep-current')
        if not cur.get('endTime'):
            cur['endTime'] = at
    extra['rounds'].append({
        'id': str(uuid.uuid4()), 'name': name, 'startTime': at,
        'logs': [{'type': LOG_CHANGE_STATUS, 'time': at, 'status': DOING, 'autoRoundStart': True, 'comment': f'开始{name}'}],
    })
    idx = len(extra['rounds']) - 1
    if switch:
        extra['currentRound'] = idx
    sync_updated_at(extra)
    return idx


def delete_round(extra: dict, idx: int) -> None:
    if len(extra['rounds']) <= 1:
        raise CliError('至少保留一个周目')
    del extra['rounds'][idx]
    cur = extra.get('currentRound') or 0
    if cur > idx:
        cur -= 1
    extra['currentRound'] = min(cur, len(extra['rounds']) - 1)
    normalize_main_score(extra)
    sync_updated_at(extra)


def add_score(extra: dict, score: dict, at: str, idx: int, main: bool = False) -> str:
    """加一条评分日志，返回评分 ID。同周目同一时刻同分的已经有了就直接用它，重跑命令不会多出一条。"""
    logs = extra['rounds'][idx].setdefault('logs', [])
    log = next((l for l in logs if is_score(l) and parse_time(l.get('time')) == parse_time(at)
                and score_text(l) == score_text(score)), None)
    if log is None:
        log = {'id': str(uuid.uuid4()), 'type': LOG_SCORE, 'time': at, **score}
        logs.append(log)
    if main:
        extra['mainScoreID'] = log['id']
    sync_updated_at(extra)
    return log['id']


def apply_record(extra: dict, *, is_new: bool, added: str | None = None, start: str | None = None, end: str | None = None,
                 status: int | None = None, reason: str | None = None, status_at: str | None = None,
                 score: dict | None = None, score_at: str | None = None, main: bool = False,
                 round_sel: str | None = None, new_round: str | None = None) -> str | None:
    """一次登记：入库 → 开始 → 状态/结束 → 评分。返回评分 ID（没打分为 None）。"""
    if end and status is None:
        raise CliError('给了结束时间，要同时给状态（如 已完成、放弃）')
    if status is None and (reason or status_at):
        raise CliError('给了状态原因或状态时间，要同时给状态')
    if score is None and (score_at or main):
        raise CliError('给了评分时间或主评分，要同时给评分')
    if new_round and round_sel:
        raise CliError('指定已有周目和开新周目只能选一个')
    if added:
        set_added_time(extra, added)
    idx = find_round(extra, round_sel)
    if new_round and not is_new:
        idx = start_round(extra, new_round, start or now_iso())
    else:
        rnd = extra['rounds'][idx]
        if new_round:
            rename_round(rnd, new_round)
        if start:
            set_round_start(extra, idx, start)
            if not any(is_status(l) and l.get('status') == DOING for l in rnd.get('logs') or []):
                rnd.setdefault('logs', []).append({'type': LOG_CHANGE_STATUS, 'time': start, 'status': DOING, 'autoRoundStart': True})
                sync_updated_at(extra)
    rnd = extra['rounds'][idx]
    # “进行中”由开始时间那条日志表示，不用再记一条现在的。
    if status is not None and not (status == DOING and start and not status_at):
        add_status_log(extra, status, reason, status_at or end, idx)
    if end:
        rnd['endTime'] = end
    check_round_times(rnd)
    if score is None:
        return None
    return add_score(extra, score, score_at or end or status_at or now_iso(), idx, main)


def check_edited(extra: dict, old: dict) -> dict:
    """整份编辑提交前的校验，返回整理过的新数据。"""
    def fail(msg):
        raise CliError('改后的数据有问题：' + msg)

    def is_uuid(v):
        try:
            return isinstance(v, str) and bool(uuid.UUID(v))
        except ValueError:
            return False

    if not isinstance(extra, dict):
        fail('应该是一个 JSON 对象')
    extra = copy.deepcopy(extra)
    unknown = set(extra) - EXTRA_KEYS - set(old)
    if unknown:
        fail(f'不认识的字段 {"、".join(sorted(unknown))}')
    if 'isSensitive' in extra and not isinstance(extra['isSensitive'], bool):
        fail('isSensitive 必须是布尔值')
    rounds = extra.get('rounds')
    if not isinstance(rounds, list) or not rounds or not all(isinstance(r, dict) for r in rounds):
        fail('rounds 至少要有一个周目')
    old_scores = {l.get('id'): r.get('id') for r in old.get('rounds') or [] for l in r.get('logs') or [] if is_score(l)}
    ids = []
    for n, rnd in enumerate(rounds, 1):
        rnd.setdefault('id', str(uuid.uuid4()))
        ids.append(rnd['id'])
        if not is_uuid(rnd['id']) or not isinstance(rnd.get('name'), str) or not rnd['name'].strip():
            fail(f'第 {n} 个周目缺少名称或 ID 不对')
        if not isinstance(rnd.setdefault('logs', []), list):
            fail(f'第 {n} 个周目的 logs 应该是列表')
        if not isinstance(rnd.get('startTime'), str):
            fail(f'第 {n} 个周目缺少开始时间')
        rnd['startTime'] = parse_when(rnd['startTime'])
        if rnd.get('endTime'):
            rnd['endTime'] = parse_when(rnd['endTime'])
        for m, log in enumerate(rnd['logs'], 1):
            where = f'第 {n} 个周目第 {m} 条日志'
            if not isinstance(log, dict) or log.get('type') not in (LOG_CHANGE_STATUS, LOG_SCORE, LOG_CUTOFF, LOG_ADD):
                fail(f'{where}的 type 不对')
            if not isinstance(log.get('time'), str):
                fail(f'{where}缺少时间')
            log['time'] = parse_when(log['time'])
            if is_status(log) and log.get('status') is not None and log['status'] not in STATUS:
                fail(f'{where}的状态不对')
            if is_score(log):
                if log.get('score') not in (1, 2, 3, 4, 5):
                    fail(f'{where}的评分不对')
                if log.get('id') not in old_scores:
                    fail(f'{where}是新评分，请用 library score add（评价正文存在另一张表）')
                if old_scores[log['id']] != rnd['id']:
                    fail(f'{where}：评分不能挪到别的周目')
                ids.append(log['id'])
    if len(set(ids)) != len(ids):
        fail('周目或评分 ID 重复')
    cur = extra.get('currentRound')
    if type(cur) is not int or not 0 <= cur < len(rounds):
        fail('currentRound 超出范围（从 0 起）')
    if not isinstance(extra.get('createdAt'), str):
        fail('缺少 createdAt')
    extra['createdAt'] = parse_when(extra['createdAt'])
    scores = {l['id'] for r in rounds for l in r['logs'] if is_score(l)}
    if extra.get('mainScoreID') != old.get('mainScoreID') and extra.get('mainScoreID') not in scores | {None}:
        fail('mainScoreID 指向的评分不存在')
    if extra.get('mainScoreID') and extra['mainScoreID'] not in scores:
        normalize_main_score(extra)
    if extra['rounds'] != old.get('rounds'):
        sync_updated_at(extra)
    return extra


# ---------------- 给人看 ----------------

def log_text(log: dict, main_id: str | None = None, ids: bool = True) -> str:
    kind, comment = log.get('type'), (log.get('comment') or '').strip()
    if is_status(log):
        text = f'状态 {STATUS.get(log.get("status"), "无状态")}' + (f'（{comment}）' if comment else '')
    elif kind == LOG_SCORE:
        text = f'评分 {score_text(log)}' + ('（主评分）' if main_id and log.get('id') == main_id else '') + (f' [{log.get("id")}]' if ids else '')
    else:
        text = {LOG_ADD: '添加到库', LOG_CUTOFF: '时间线断点', LOG_NOTE: '旧备注'}.get(kind, f'类型 {kind}')
    return f'{local_text(log.get("time"))}  {text}'


def history_lines(extra: dict, notes: list[dict] | None = None, ids: bool = True) -> list[str]:
    """按周目分组、组内按时间排的完整历史。notes 为私人备注，单独标出；ids 控制带不带周目和评分 ID。"""
    lines = []
    for i, rnd in enumerate(extra.get('rounds') or []):
        mark = '，当前' if i == (extra.get('currentRound') or 0) else ''
        lines.append(f'周目 {i + 1}「{rnd.get("name")}」{local_text(rnd.get("startTime"))} → {local_text(rnd.get("endTime"))}{mark}' + (f' [{rnd.get("id")}]' if ids else ''))
        rows = [(parse_time(l.get('time')), log_text(l, extra.get('mainScoreID'), ids)) for l in rnd.get('logs') or []]
        rows += [(parse_time(n['EventTime']), f'{local_text(n["EventTime"])}  私人备注 {n["Content"]!r} [{n["ID"]}]')
                 for n in notes or [] if n.get('RoundID') == rnd.get('id')]
        lines += ['  ' + text for _, text in sorted(rows, key=lambda r: r[0])]
    return lines


def describe(title: str, extra: dict) -> list[str]:
    main = extra.get('mainScoreID')
    return [
        f'标题：{title}', f'分类：{extra.get("category") or "-"}', f'作者：{extra.get("author") or "-"}',
        f'年份：{extra.get("year") or "-"}', f'作品备注：{extra.get("remark") or "-"}',
        f'收藏：{"是" if extra.get("isFavorite") else "否"}', f'敏感：{"是" if extra.get("isSensitive") else "否"}',
        f'入库时间：{local_text(extra.get("createdAt"))}',
        f'最近更新：{local_text(extra.get("updatedAt"))}', f'当前状态：{status_text(extra)}',
        f'主评分：{score_text(main_score(extra)) or "-"}{"" if main else "（默认取最新）" if main_score(extra) else ""}',
        f'封面原图：{extra.get("pictureAddress") or "-"}', f'封面详情图：{extra.get("pictureAddressDetail") or "-"}',
        f'封面预览图：{extra.get("picturePreview") or "-"}', *history_lines(extra, ids=False),
    ]


def diff_lines(title: str, old: dict, new_title: str, new: dict) -> list[str]:
    """改动前后的差别，- 是原来的，+ 是改成的。"""
    diff = difflib.unified_diff(describe(title, old), describe(new_title, new), n=0, lineterm='')
    return [ln for ln in diff if not ln.startswith(('---', '+++', '@@'))]


def score_sort_key(score: str) -> int:
    return int(score[0]) * 3 + (1 if '+' in score else -1 if '-' in score else 0) if score else 0


def timeline(summary: dict, extra: dict):
    """同 extractTimeline 的逐条日志。断点作用于整个作品，不把评分正文带进时间线。"""
    cutoff = latest_log(extra, lambda log: log.get('type') == LOG_CUTOFF)
    start = parse_time(cutoff.get('time') if cutoff else None)
    for rnd in extra.get('rounds') or []:
        for log in rnd.get('logs') or []:
            if log.get('type') not in (LOG_ADD, LOG_CHANGE_STATUS, LOG_SCORE):
                continue
            if parse_time(log.get('time')) < start:
                continue
            yield dict(id=summary['id'], groupId=summary['groupId'], title=summary['title'], category=summary['category'],
                       round=rnd.get('name'), roundId=rnd.get('id'), time=log.get('time'), type=log['type'],
                       status=log.get('status'), score=score_text(log), event=log_text(log, ids=False))
