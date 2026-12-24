"""用模拟后端验证对账流程，不读取本机配置。"""
import copy
import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import money
import plat


def entry(name, prev, current, ledger, principal=0):
    return dict(itemId=name, itemNameSnapshot=name, previousValueCents=prev, bookValueCents=ledger,
                currentValueCents=current, actualValueCents=current, investmentPrincipalChangeCents=principal,
                includeInReconcileSnapshot=name != '投资', includeInLiabilitySnapshot=name == '负债', note='')


class MoneyTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.state = Path(tmp.name)
        self.books = [dict(id='b', name='家', primaryBalanceAccountId='现金', enabled=True)]
        self.items = [dict(id='现金', includeInCash=True, includeInNetAsset=True, includeInReconcile=True),
                      dict(id='负债', includeInLiability=True, includeInReconcile=True),
                      dict(id='投资', includeInNetAsset=True, includeInInvestmentProfit=True)]
        self.record = dict(id='r', date='2026-02-01', status='draft', createdAt='2026-02-01T01:00:00Z',
                           entries=[entry('现金', 10000, 4500, 10000), entry('负债', -100, -200, -100),
                                    entry('投资', 1000, 6200, 1000, 5000)],
                           events=[dict(id='e', content='原内容', date='2026-02-01')], intervalDays=31, unknown='保留')
        self.history = [self.record, dict(id='old', date='2026-01-01', status='confirmed', createdAt='2026-01-01')]
        self.writes = []
        self.paths = []
        self.client = type('Local', (), dict(env='local', user='测试'))()
        self.client.post = self.post
        for mock in (patch.object(plat, 'Client', return_value=self.client), patch.object(plat, 'STATE_DIR', self.state)):
            mock.start()
            self.addCleanup(mock.stop)

    def post(self, path, payload):
        path = path.split('/misc/money/')[1]
        self.paths.append(path)
        if path in ('record/create', 'record/update', 'record/confirm'):
            self.writes.append((path, payload))
            data = dict(record=payload.get('record', self.record))
        else:
            data = {'book/list': dict(books=self.books), 'record/list': dict(items=self.history),
                    'record/get': dict(record=self.record), 'item/list': dict(items=self.items),
                    'dashboard/get': dict(items=self.items, records=[self.record])}[path]
        return dict(code=0, data=copy.deepcopy(data))

    def cli(self, action, *args, code=0):
        output = io.StringIO()
        with redirect_stdout(output), redirect_stderr(output):
            rc = plat.main(['money', action, *args])
        self.assertEqual(rc, code, output.getvalue())
        return output.getvalue()

    def test_amount(self):
        self.assertEqual(money.cents('1,023.09'), 102309)
        self.assertEqual(money.cents('-0.01'), -1)
        for value in ('1.005', '1,2', '', 'nan', '1e7'):
            with self.assertRaises(plat.CliError):
                money.cents(value)

    def test_review_read_only(self):
        result = json.loads(self.cli('review', '-r', 'r', '--json'))
        self.assertEqual(result['netAssetCents'], 10500)
        self.assertEqual(result['investmentProfitCents'], 200)
        self.assertEqual(result['netAssetChangeCents'], -400)
        self.assertEqual(result['suggestions'], ['负债 → 现金  1.00', '现金 → 投资  50.00',
                                                 '现金 → 平账支出  6.00', '投资盈利 → 投资  2.00'])
        self.assertNotIn('record/compute', self.paths)
        self.assertFalse(self.writes)

    def test_no_primary_and_negative_net(self):
        self.record['entries'] = [entry('负债', 0, 5000, 100), entry('投资', 2000, 1500, 0, -200)]
        result = money.review(self.books[0], self.items, self.record, True)
        self.assertEqual(result['netAssetCents'], -3500)
        self.assertEqual(result['netAssetLiabilityRate'], 1.4286)
        self.assertEqual(result['suggestions'], ['投资 → 投资亏损  3.00'])
        self.assertTrue(result['warnings'])

    def test_start(self):
        self.assertIn('继续', self.cli('start', '--date', '2026-02-01', '--yes'))
        self.assertIn('预览', self.cli('start', '--date', '2026-01-10'))
        self.assertFalse(self.writes)
        self.history.append(dict(id='newer', date='2026-06-01', status='confirmed', createdAt='2026-06-01'))
        self.cli('start', '--date', '2026-01-10', '--yes')
        self.assertEqual(self.writes[0][1]['copyFromRecordId'], 'old')
        self.cli('start', '--date', '2026-02-01', '--new', '--from-record', 'r', '--yes')
        self.assertEqual(self.writes[1][1]['copyFromRecordId'], 'r')

    def test_update(self):
        args = ['负债', '-r', 'r', '--actual', '12.34', '--ledger', '-9.80']
        self.assertIn('12.34', self.cli('set', *args))
        self.assertFalse(self.writes)
        self.cli('set', *args, '--yes')
        saved = self.writes[0][1]['record']
        self.assertNotIn('intervalDays', saved)
        self.assertEqual(saved['unknown'], '保留')
        self.assertEqual(saved['events'], self.record['events'])
        self.assertEqual(saved['entries'][0], self.record['entries'][0])
        self.assertEqual(saved['entries'][1], entry('负债', -100, -1234, -980))
        before = json.loads(next(self.state.glob('*.jsonl')).read_text())['before']
        self.assertEqual(before, self.record)

    def test_investment_and_no_change(self):
        self.cli('set', '投资', '--actual', '62', '-r', 'r', '--yes')
        self.cli('set', '投资', '--ledger', '1', '-r', 'r', '--yes', code=1)
        self.cli('set', '现金', '--principal', '9', '-r', 'r', '--yes', code=1)
        self.assertFalse(self.writes)
        self.cli('set', '投资', '--principal', '-10', '--actual', '0', '-r', 'r', '--yes')
        updated = self.writes[0][1]['record']['entries'][2]
        self.assertEqual((updated['currentValueCents'], updated['investmentPrincipalChangeCents']), (0, -1000))
        self.assertEqual(updated['actualValueCents'], 6200)

    def test_event_and_confirm(self):
        self.cli('event', '追加', '-r', 'r')
        self.cli('confirm', '-r', 'r')
        self.assertFalse(self.writes)
        self.cli('event', '追加', '-r', 'r', '--yes')
        self.assertEqual(len(self.writes[0][1]['record']['events']), 2)
        self.cli('confirm', '-r', 'r', '--yes')
        self.assertEqual(self.writes[1], ('record/confirm', dict(bookId='b', recordId='r')))
        self.record['status'] = 'confirmed'
        self.cli('confirm', '-r', 'r', '--yes')
        self.cli('set', '现金', '--actual', '20', '--date', '2026-02-01', '--yes', code=1)
        self.assertEqual(len(self.writes), 2)
        self.cli('set', '现金', '--actual', '20', '-r', 'r', '--yes')
        self.assertEqual(len(self.writes), 3)

    def test_viewer_and_ambiguity(self):
        self.cli('dashboard')
        self.assertEqual(self.paths, ['book/list', 'dashboard/get'])
        self.books.append(dict(self.books[0], id='other'))
        self.cli('dashboard', code=1)
        self.cli('dashboard', '-b', '家', code=1)
        self.cli('dashboard', '-b', 'b')
        self.record['entries'][0]['itemId'] = 'first'
        self.record['entries'].append(dict(self.record['entries'][0], itemId='other'))
        self.cli('set', '现金', '-b', 'b', '-r', 'r', '--actual', '5', '--yes', code=1)
        self.assertFalse(self.writes)


if __name__ == '__main__':
    unittest.main()
