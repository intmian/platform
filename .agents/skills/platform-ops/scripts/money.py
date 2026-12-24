"""家庭账本。金额输入用元，计算与接口都用整数分。对照 summary.ts 和 ReconcilePage.tsx。"""
from __future__ import annotations

import copy
import datetime as dt
import json
import re
from decimal import Decimal, ROUND_HALF_UP

from library_model import CliError


def cents(value: str) -> int:
    if not re.fullmatch(r'[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?', value.strip()):
        raise CliError(f'金额 {value!r} 请用元，最多两位小数')
    amount = int(Decimal(value.replace(',', '')) * 100)
    if abs(amount) >= 2**63:
        raise CliError('金额超过接口范围')
    return amount


def yuan(value: int) -> str:
    return f'{Decimal(value) / 100:,.2f}'


def choose(rows, key, label, name='name', identifier='id'):
    matches = [r for r in rows if r[identifier] == key]
    if not matches and key is not None:
        matches = [r for r in rows if r.get(name) == key]
    if len(matches) != 1:
        raise CliError(f'{label} {key!r} 没有唯一匹配，请指定 ID。可选：' +
                       '、'.join(f"{r.get(name)} ({r[identifier]})" for r in matches or rows))
    return matches[0]


def review(book, items, record, has_previous):
    """每一项仅按开关计算。主账户承担其他账户的转账和投资本金差额。"""
    by_id = {i['id']: i for i in items}
    entries = record.get('entries') or []
    primary = next((e for e in entries if e['itemId'] == book.get('primaryBalanceAccountId')), None)
    cash = assets = debt = previous_net = profit = transfers = balance = 0
    suggestions, gains, unchanged, warnings = [], [], [], []

    def transfer(entry, amount):
        if not amount:
            return
        source, target = primary['itemNameSnapshot'], entry['itemNameSnapshot']
        if amount < 0:
            source, target = target, source
        suggestions.append(f'{source} → {target}  {yuan(abs(amount))}')

    for e in entries:
        item = by_id.get(e['itemId'], {})
        name = e['itemNameSnapshot']
        if not item:
            warnings.append(f'{name} 缺少项目配置，汇总可能不完整')
        liability = item.get('includeInLiability') or e.get('includeInLiabilitySnapshot')
        current, previous = e['currentValueCents'], e['previousValueCents']
        actual, ledger = e['actualValueCents'], e['bookValueCents']
        if liability:
            current, previous, actual, ledger = [-abs(v) for v in (current, previous, actual, ledger)]
        principal = e.get('investmentPrincipalChangeCents', 0)
        investment = item.get('includeInInvestmentProfit')
        reconcile = item.get('includeInReconcile', e.get('includeInReconcileSnapshot'))
        if current == previous and not principal and (not reconcile or ledger == previous):
            unchanged.append(name)
        if item.get('includeInCash'):
            cash += current
        if liability:
            debt += abs(current)
            previous_net += previous
        elif item.get('includeInNetAsset'):
            assets += current
            previous_net += previous
        gain = current - previous - principal
        if investment:
            if not liability:
                profit += gain
                if not principal and not current:
                    warnings.append(f'{name} 当期值为 0，年化变化率按 0 处理')
            if has_previous and gain:
                gains.append(f'投资盈利 → {name}  {yuan(gain)}' if gain > 0 else f'{name} → 投资亏损  {yuan(-gain)}')
        if primary and e is not primary:
            if investment and has_previous:
                transfer(e, principal)
                transfers += principal
            if reconcile:
                transfer(e, actual - ledger)
                transfers += actual - ledger
        elif e is primary:
            balance = actual - ledger

    if primary:
        delta = balance + transfers
        name = primary['itemNameSnapshot']
        if delta:
            suggestions.append(f'平账收入 → {name}  {yuan(delta)}' if delta > 0 else f'{name} → 平账支出  {yuan(-delta)}')
    elif any(i.get('includeInReconcile') for i in items):
        warnings.append('本期没有主平账账户，无法生成转账和平账建议')
    net = assets - debt

    def rate(base):
        return float((Decimal(debt) / base).quantize(Decimal('0.0001'), rounding=ROUND_HALF_UP)) if base else 0

    return dict(cashCents=cash, totalAssetCents=assets, liabilityCents=debt, netAssetCents=net,
                netAssetChangeCents=net - previous_net if has_previous else 0, investmentProfitCents=profit,
                netAssetLiabilityRate=rate(abs(net)),
                assetLiabilityRate=rate(assets),
                suggestions=suggestions + gains, unchanged=unchanged, warnings=warnings)


def summary_lines(result):
    fields = [('现金', 'cash'), ('总资产', 'totalAsset'), ('负债', 'liability'), ('净资产', 'netAsset'),
              ('净资产变动', 'netAssetChange'), ('投资收益', 'investmentProfit')]
    return ['  '.join(f'{title} {yuan(result[key + "Cents"])}' for title, key in fields),
            f"资产负债率 {result['assetLiabilityRate']:.2%}  净资产负债率 {result['netAssetLiabilityRate']:.2%}",
            *result['warnings']]


def review_lines(result):
    lines = summary_lines(result)
    if result['unchanged']:
        lines.append('与上期值相同（可能已核对）：' + '、'.join(result['unchanged']))
    return [*lines, '记账建议（不会自动入账）', *(result['suggestions'] or ['无'])]


def update_entry(record, items, args):
    entry = choose(record.get('entries') or [], args.item, '本期项目', 'itemNameSnapshot', 'itemId')
    item = next((i for i in items if i['id'] == entry['itemId']), {})
    reconcile = item.get('includeInReconcile', entry.get('includeInReconcileSnapshot'))
    liability = item.get('includeInLiability') or entry.get('includeInLiabilitySnapshot')
    changes = []
    if args.ledger is not None and not reconcile:
        raise CliError('该项目不参与平账，填 --actual 即可')
    if args.principal is not None and not item.get('includeInInvestmentProfit'):
        raise CliError('该项目未开启投资收益计算，不能填本金变动')
    if all(v is None for v in (args.actual, args.ledger, args.principal, args.note)):
        raise CliError('请给出 --actual、--ledger、--principal 或 --note')
    for key, title, value in [('bookValueCents', '账面值', args.ledger), ('currentValueCents', '实际值', args.actual),
                              ('investmentPrincipalChangeCents', '本金变动', args.principal), ('note', '备注', args.note)]:
        if value is None:
            continue
        display = repr if key == 'note' else yuan
        if liability and key in ('bookValueCents', 'currentValueCents'):
            value = -abs(value)
            display = lambda v: yuan(abs(v))
        if key == 'currentValueCents' and reconcile:
            entry['actualValueCents'] = value
        old = entry.get(key, '' if key == 'note' else 0)
        if old != value:
            changes.append(f"{entry['itemNameSnapshot']} {title} {display(old)} → {display(value)}")
            entry[key] = value
    return changes


def add_parser(sub, with_yes):
    ops = sub.add_parser('money', help='家庭记账和对账').add_subparsers(dest='action', required=True)
    for name, help_text in [('books', '可见账本'), ('items', '项目及计算开关'), ('history', '草稿和已确认记录'),
                            ('dashboard', '已确认记录的资产概况'), ('start', '继续或新建当天草稿'),
                            ('show', '查看本期明细'), ('set', '按名称或 ID 修改项目，金额用元'),
                            ('event', '追加本期事件'), ('review', '复核汇总与记账建议'), ('confirm', '确认草稿')]:
        p = ops.add_parser(name, help=help_text, description=help_text, allow_abbrev=False)
        if name != 'books':
            p.add_argument('-b', '--book', help='账本名称或 ID，只有一个时可省略')
        if name in ('start', 'set', 'event', 'confirm'):
            with_yes(p)
        else:
            p.add_argument('--json', action='store_true')
        if name in ('start', 'show', 'set', 'event', 'review', 'confirm'):
            which = p.add_mutually_exclusive_group()
            which.add_argument('--date', help='YYYY-MM-DD，默认今天的草稿')
            if name != 'start':
                which.add_argument('-r', '--record', help='记录 ID，改已确认记录时显式指定')
        if name == 'start':
            p.add_argument('--from-record', help='复制指定记录作为起点')
            p.add_argument('--new', action='store_true', help='当天已有草稿也另建')
        if name == 'set':
            p.add_argument('item')
            for flag, title in [('actual', '实际值'), ('ledger', '账面值'), ('principal', '本期本金变动，转出为负')]:
                p.add_argument('--' + flag, type=cents, help=title)
            p.add_argument('--note', help='项目备注，空串清空')
        if name == 'event':
            p.add_argument('content')


def show(data, lines, as_json):
    print(json.dumps(data, ensure_ascii=False, indent=2) if as_json else '\n'.join(lines) or '暂无数据')


def detail_lines(record):
    lines = []
    for e in record.get('entries') or []:
        def amount(value):
            return yuan(abs(value) if e['includeInLiabilitySnapshot'] else value)
        text = f"{e['itemNameSnapshot']}  上期 {amount(e['previousValueCents'])}"
        if e['includeInReconcileSnapshot']:
            text += f"  账面 {amount(e['bookValueCents'])}"
        text += f"  实际 {amount(e['currentValueCents'])}"
        if e['investmentPrincipalChangeCents']:
            text += f"  本金变动 {yuan(e['investmentPrincipalChangeCents'])}"
        lines.append(text + '  ' + e['note'])
    lines.extend(f"{e['date']}  {e['content']}" for e in record.get('events') or [])
    return lines


def run(args, client, preview, log):
    action = args.action

    def api(path, **payload):
        response = client.post('/misc/money/' + path, payload)
        if response.get('code') != 0:
            raise CliError(f"{path} 失败：{response.get('msg')}")
        return response['data']

    books = api('book/list')['books'] or []
    if action == 'books':
        return show(books, [f"{b['id']}  {b['name']}" + ('' if b['enabled'] else '（停用）') for b in books], args.json)
    if not books:
        raise CliError('当前账号没有可见账本')
    if not args.book:
        if len(books) > 1:
            raise CliError('有多个账本，请用 -b 指定：' + '、'.join(f"{b['name']} ({b['id']})" for b in books))
        book = books[0]
    else:
        book = choose(books, args.book, '账本（-b）')
    bid = book['id']
    title = f"{book['name']} ({bid})"
    if action == 'dashboard':
        data = api('dashboard/get', bookId=bid)
        records = sorted(data['records'] or [], key=lambda r: (r['date'], r['createdAt']))
        if not records:
            return show(None, ['暂无已确认记录'], args.json)
        latest = records[-1]
        result = review(book, data['items'] or [], latest, len(records) > 1)
        return show(dict(book=book, date=latest['date'], id=latest['id'], **result),
                    [title, latest['date'], *summary_lines(result)], args.json)
    if action == 'items':
        items = api('item/list', bookId=bid)['items'] or []
        lines = []
        for item in items:
            flags = [label for key, label in [('Reconcile', '平账'), ('Cash', '现金'), ('NetAsset', '资产'),
                                             ('InvestmentProfit', '投资收益'), ('Liability', '负债')] if item['includeIn' + key]]
            if item['id'] == book.get('primaryBalanceAccountId'):
                flags.append('主平账')
            if not item['enabled']:
                flags.append('停用')
            lines.append(f"{item['id']}  {item['name']} [{item['type']}]  {' '.join(flags)}")
        return show(items, lines, args.json)

    history = api('record/list', bookId=bid)['items'] or []
    if action == 'history':
        return show(history, [f"{r['date']}  {r['status']}  {r['id']}" for r in history], args.json)
    date = args.date or dt.date.today().isoformat()
    try:
        if dt.date.fromisoformat(date).isoformat() != date:
            raise ValueError
    except ValueError:
        raise CliError('日期请写 YYYY-MM-DD')
    drafts = [r for r in history if r['date'] == date and r['status'] == 'draft']
    confirmed = [r for r in history if r['status'] == 'confirmed']
    if action == 'start':
        if drafts and not args.new:
            draft = max(drafts, key=lambda r: r['createdAt'])
            print(f"{title} 继续 {date} 草稿 -r {draft['id']}（未新建，需要另建用 --new）")
            return
        earlier = [r for r in confirmed if r['date'] < date]
        source = (choose(history, args.from_record, '来源记录', 'id') if args.from_record else
                  max(earlier or confirmed, key=lambda r: (r['date'], r['createdAt']), default=None))
        payload = dict(bookId=bid, date=date)
        lines = ['所有启用项目从零开始']
        if source:
            payload['copyFromRecordId'] = source['id']
            lines = [f"沿用 {source['date']} {source['status']} {source['id']} 的余额"]
            if source['date'] >= date:
                lines.append('注意，来源日期不早于目标日期')
        if preview(args, client, f'{title} 新建 {date} 草稿', lines):
            created = api('record/create', **payload)['record']
            log(client, 'money.start', dict(book_id=bid, record_id=created['id'], request=payload))
            print(f"已创建草稿 -r {created['id']}")
        return
    if args.record:
        target = choose(history, args.record, '记录', 'id')
    else:
        if not drafts and action in ('show', 'review') and args.date:
            drafts = [r for r in confirmed if r['date'] == date]
        if not drafts:
            raise CliError(f'{date} 没有匹配记录，用 money start 新建或用 money history 查 ID 后指定 -r')
        target = max(drafts, key=lambda r: r['createdAt'])
    rid = target['id']
    before = api('record/get', bookId=bid, recordId=rid)['record']
    title += f" {before['date']} {before['status']} ({rid})"
    if action == 'show':
        return show(before, [title, *detail_lines(before)], args.json)
    if not args.record and before['status'] != target['status']:
        raise CliError('记录状态已变，请重新查看')
    items = []
    if action != 'event':
        items = api('item/list', bookId=bid)['items'] or []
    if action in ('review', 'confirm'):
        previous = any(r['date'] < before['date'] for r in confirmed)
        result = review(book, items, before, previous)
        if action == 'review':
            return show(result, [title, *review_lines(result)], args.json)
        if before['status'] == 'confirmed':
            print(title + ' 已确认，无需重复操作')
            return
        path, payload = 'record/confirm', dict(bookId=bid, recordId=rid)
        changes = detail_lines(before) + review_lines(result)
    else:
        record = copy.deepcopy(before)
        record.pop('intervalDays', None)
        if action == 'set':
            changes = update_entry(record, items, args)
        else:
            content = args.content.strip()
            if not content:
                raise CliError('事件内容不能为空')
            record['events'] = [*(record.get('events') or []), dict(date=record['date'], content=content)]
            changes = ['追加事件 ' + content]
        path, payload = 'record/update', dict(bookId=bid, record=record)
    if not changes:
        print(title + ' 没有变化')
        return
    if preview(args, client, title + (' 确认记录' if action == 'confirm' else ' 保存修改'), changes):
        saved = api(path, **payload)['record']
        log(client, 'money.' + action, dict(book_id=bid, record_id=rid, before=before))
        print(f"已保存 {saved['date']} {saved['status']} -r {rid}")
