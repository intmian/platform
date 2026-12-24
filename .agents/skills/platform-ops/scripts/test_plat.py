"""只用临时配置和模拟接口，不接触本机账号或真实后端。"""
import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import plat


class AccountTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.config = Path(tmp.name) / 'config.json'
        self.state = Path(tmp.name) / 'state'
        self.requests = []
        for mock in (
            patch.object(plat, 'CONFIG_PATH', self.config),
            patch.object(plat, 'STATE_DIR', self.state),
            patch.dict(os.environ, {}, clear=True),
            patch.object(plat.Client, 'post', autospec=True, side_effect=self.post),
        ):
            mock.start()
            self.addCleanup(mock.stop)

    def post(self, client, path, body=None):
        self.requests.append((client.token, path, body))
        if path == '/check':
            users = {'plt_one': 'main', 'plt_new': 'main', 'plt_two': 'admin', 'plt_three': 'third'}
            if client.token not in users:
                return {'code': 1, 'msg': 'invalid'}
            return {'code': 0, 'data': {'User': users[client.token]}}
        return {'code': 0, 'data': {'Task': {'ID': 9}} if path.endswith('/createTask') else {}}

    def cli(self, *args, stdin='', code=0):
        output = io.StringIO()
        with patch('sys.stdin', io.StringIO(stdin)), redirect_stdout(output), redirect_stderr(output):
            result = plat.main(list(args))
        text = output.getvalue()
        self.assertEqual(result, code, text)
        self.assertNotIn('plt_', text)
        return text

    def test_offline_guide(self):
        self.assertIn('Platform', self.cli('guide'))
        for topic in ('money', 'library', 'todone', 'routine', 'subscription', 'platform'):
            self.assertIn('# ', self.cli('guide', topic))
        self.assertIn('moneyRecordResp', self.cli('guide', 'api', 'record/update'))
        self.assertIn('investmentPrincipalChangeCents', self.cli('guide', 'api', 'ReconciliationEntry'))
        self.assertIn('OverviewTask', self.cli('guide', 'api', 'getOverview'))
        self.assertFalse(self.requests)

    def test_read_and_write_paths(self):
        self.login_pair()
        self.requests.clear()
        for path in ('/misc/money/record/compute', 'misc/subscription/check', '/misc/money/import/excel/preview'):
            self.assertIn('预览', self.cli('post', path))
        self.assertFalse(self.requests)
        for path in ('/misc/money/book/export-json', '/admin/services', '/misc/subscription/list'):
            self.cli('post', path)
            self.assertEqual(self.requests[-1][1], path)
        self.assertFalse(self.state.exists())

    def test_generic_failure_is_nonzero(self):
        self.login_pair()
        with patch.object(plat.Client, 'post', return_value={'code': 1, 'msg': 'failed'}):
            self.assertIn('failed', self.cli('post', '/misc/money/book/list', code=1))

    def test_existing_login(self):
        old = {'prod': {'user': 'main', 'token': 'plt_one', 'base': 'https://example.test'}}
        self.config.write_text(json.dumps(old))
        who = json.loads(self.cli('whoami'))
        self.assertEqual((who['User'], who['base']), ('main', old['prod']['base']))
        self.assertEqual(json.loads(self.config.read_text()), old)
        self.cli('login', '--stdin', stdin='plt_two')
        self.assertEqual(plat.Client().base, old['prod']['base'])
        self.assertEqual(plat.Client().token, 'plt_one')
        self.assertEqual(plat.Client(account='admin').base, plat.PROD_API)
        with patch.dict(os.environ, PLATFORM_TOKEN='plt_two'):
            self.assertEqual(plat.Client().base, plat.PROD_API)
        self.cli('logout', 'main')
        self.assertNotIn('plt_one', self.config.read_text())

    def test_invalid_login_preserves_config(self):
        self.cli('login', '--stdin', stdin='plt_one')
        before = self.config.read_bytes()
        self.cli('login', '--stdin', stdin='plt_invalid', code=1)
        self.assertEqual(self.config.read_bytes(), before)
        self.assertEqual(self.config.stat().st_mode & 0o777, 0o600)

    def login_pair(self):
        self.cli('login', '--stdin', stdin='plt_one')
        self.cli('login', '--stdin', stdin='plt_two')

    def test_select_and_refresh(self):
        self.login_pair()
        self.requests.clear()
        self.assertIn('* main', self.cli('accounts'))
        listing = json.loads(self.cli('accounts', '--json'))
        self.assertEqual([a['user'] for a in listing['accounts']], ['main', 'admin'])
        self.assertEqual(listing['default'], 'main')
        self.assertEqual(self.requests, [])
        self.assertEqual(json.loads(self.cli('-a', 'admin', 'whoami'))['User'], 'admin')
        self.assertEqual(json.loads(self.cli('whoami'))['User'], 'main')
        self.cli('use', 'admin')
        self.cli('login', '--stdin', stdin='plt_new')
        self.assertEqual(plat.Client().user, 'admin')
        self.assertEqual(plat.Client(account='main').token, 'plt_new')
        self.cli('login', '--stdin', '--default', stdin='plt_one')
        self.assertEqual(plat.Client().user, 'main')
        self.assertEqual(len(json.loads(self.cli('accounts', '--json'))['accounts']), 2)

    def test_bad_selection_never_falls_back(self):
        self.login_pair()
        before = self.config.read_bytes()
        self.requests.clear()
        self.cli('-a', 'typo', 'whoami', code=1)
        self.cli('use', 'typo', code=1)
        self.cli('logout', 'admin', 'typo', code=1)
        self.cli('logout', 'admin', '--all', code=1)
        self.cli('--env', 'local', '-a', 'admin', 'whoami', code=1)
        self.cli('--env', 'local', 'logout', '--all', code=1)
        self.assertEqual(self.requests, [])
        self.cli('-a', 'main', 'login', '--stdin', stdin='plt_two', code=1)
        self.assertEqual(self.config.read_bytes(), before)

    def test_logout_default_does_not_promote_admin(self):
        self.login_pair()
        self.cli('logout')
        self.cli('whoami', code=1)
        self.cli('login', '--stdin', stdin='plt_two')
        self.cli('whoami', code=1)
        self.assertEqual(plat.Client(account='admin').user, 'admin')
        self.cli('use', 'admin')
        self.cli('-a', 'admin', 'logout')
        self.assertEqual(json.loads(self.cli('accounts', '--json'))['accounts'], [])

    def test_batch_logout(self):
        self.login_pair()
        self.cli('login', '--stdin', stdin='plt_three')
        self.requests.clear()
        self.cli('logout', 'admin', 'third', 'admin')
        self.assertEqual(plat.Client().user, 'main')
        self.assertNotIn('plt_two', self.config.read_text())
        self.assertNotIn('plt_three', self.config.read_text())
        self.cli('logout', '--all')
        self.cli('logout', '--all')
        self.assertNotIn('plt_', self.config.read_text())
        self.assertEqual(self.requests, [])

    def test_explicit_account_beats_env_token(self):
        self.login_pair()
        os.environ['PLATFORM_TOKEN'] = 'plt_two'
        self.assertEqual(json.loads(self.cli('whoami'))['User'], 'admin')
        self.assertEqual(json.loads(self.cli('--account', 'main', 'whoami'))['User'], 'main')
        self.cli('-a', 'missing', 'whoami', code=1)
        self.cli('logout', code=1)
        self.assertTrue(json.loads(self.cli('accounts', '--json'))['env_token'])
        self.cli('logout', 'admin')
        self.assertEqual(plat.Client(account='main').token, 'plt_one')

    def test_write_uses_selected_identity(self):
        self.login_pair()
        self.requests.clear()
        args = ['-a', 'admin', 'call', 'todone', 'changeTask']
        self.assertIn('[prod / admin]', self.cli(*args))
        self.assertFalse(self.state.exists())
        self.cli(*args, '--yes')
        self.assertEqual(self.requests, [('plt_two', '/service/todone/changeTask', {'UserID': 'admin'})])
        log = next(self.state.glob('*.jsonl')).read_text()
        self.assertEqual(json.loads(log)['user'], 'admin')
        self.assertNotIn('plt_', log)

    def test_library_uses_selected_identity(self):
        self.login_pair()
        self.requests.clear()
        group = {'DirID': 1, 'GroupID': 2, 'SubGroupID': 3, 'Title': '测试'}
        args = ['-a', 'admin', 'library', 'record', '测试作品']
        with patch.object(plat.Library, 'groups', return_value=[group]):
            self.assertIn('[prod / admin]', self.cli(*args))
            self.assertFalse(self.state.exists())
            self.cli(*args, '--yes')
        self.assertEqual([path for _, path, _ in self.requests], [
            '/service/todone/getTasks', '/service/todone/getTasks', '/service/todone/createTask'
        ])
        for token, _, body in self.requests:
            self.assertEqual((token, body['UserID']), ('plt_two', 'admin'))
        log = json.loads(next(self.state.glob('*.jsonl')).read_text())
        self.assertEqual((log['user'], log['op']), ('admin', 'library.record'))
        self.assertEqual(plat.Client().user, 'main')

    def test_bad_config_is_not_overwritten(self):
        self.config.write_text('{invalid')
        self.cli('login', '--stdin', stdin='plt_one', code=1)
        self.assertEqual(self.config.read_text(), '{invalid')


if __name__ == '__main__':
    unittest.main()
