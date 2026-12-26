"""Library 命令的离线测试：内存里的假后端加本机临时 HTTP 服务当图床，不碰真实账号和数据。"""
import copy
import io
import json
import tempfile
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import patch

import library_cover as cover
import library_model as model
import plat

try:
    from PIL import Image
except ImportError:
    Image = None

T = model.parse_when
GROUP = {'DirID': 1, 'GroupID': 2, 'SubGroupID': 3, 'Title': '娱乐'}


class FakeClient:
    env, user = 'local', 'tester'

    def __init__(self, *_, **__):
        self.tasks, self.details, self.note_rows, self.fail, self.files, self.base = {}, {}, {}, set(), {}, ''

    def call(self, service, cmd, body=None, check=True):
        body = copy.deepcopy(body or {})
        if cmd in self.fail:
            r = {'code': 1, 'msg': 'svr error'}
        else:
            r = getattr(self, cmd)(body)
        if not check:
            return r
        if r['code'] != 0:
            raise model.CliError(f'{cmd} 失败')
        return r['data']

    def ok(self, **data):
        return {'code': 0, 'data': data}

    def getTasks(self, b):
        return self.ok(Tasks=copy.deepcopy(list(self.tasks.values())))

    def createTask(self, b):
        t = {'ID': len(self.tasks) + 1, 'Title': b['Title'], 'Note': b['Note'], 'Tags': ['保留']}
        self.tasks[t['ID']] = t
        return self.ok(Task=t)

    def changeTask(self, b):
        self.tasks[b['Data']['ID']] = b['Data']
        return self.ok()

    def getLibraryScoreDetail(self, b):
        d = self.details.get(b['ScoreID'])
        return self.ok(Detail=copy.deepcopy(d)) if d else {'code': 1, 'msg': 'svr error'}

    def createLibraryScoreDetail(self, b):
        assert b['RoundID'] in self.tasks[b['TaskID']]['Note']
        if b['ScoreID'] in self.details:
            return {'code': 1, 'msg': 'conflict'}
        self.details[b['ScoreID']] = {**b['Detail'], 'Revision': 1}
        return self.ok()

    def changeLibraryScoreDetail(self, b):
        assert b['Revision'] == self.details[b['ScoreID']]['Revision']
        self.details[b['ScoreID']] = {**b['Detail'], 'Revision': b['Revision'] + 1}
        return self.ok()

    def getLibraryNotes(self, b):
        return self.ok(Notes=list(self.note_rows.values()))

    def createLibraryNote(self, b):
        n = {'ID': f'note0000-{len(self.note_rows)}', 'Revision': 1, **{k: b[k] for k in ('RoundID', 'EventTime', 'Content')}}
        self.note_rows[n['ID']] = n
        return self.ok(Note=n)

    def changeLibraryNote(self, b):
        self.note_rows[b['NoteID']].update(Content=b['Content'], EventTime=b['EventTime'])
        return self.ok(Note=self.note_rows[b['NoteID']])

    def delLibraryNote(self, b):
        del self.note_rows[b['NoteID']]
        return self.ok()

    def post(self, path, body=None):
        url = f'{self.base}/{len(self.files)}/{body["fileName"]}'
        return {'code': 0, 'data': {'UploadURL': url, 'PublicURL': url}}


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.c = FakeClient()
        for mock in (patch.object(plat, 'Client', lambda *a, **k: self.c), patch.object(plat, 'STATE_DIR', self.tmp / 'state'),
                     patch.object(plat.Library, 'groups', return_value=[GROUP])):
            mock.start()
            self.addCleanup(mock.stop)

    def cli(self, *args, code=0):
        buf = io.StringIO()
        with redirect_stdout(buf), redirect_stderr(buf):
            result = plat.main(['library', *map(str, args)])
        self.assertEqual(result, code, buf.getvalue())
        return buf.getvalue()

    def extra(self, tid=1):
        return json.loads(self.c.tasks[tid]['Note'])


class LibraryTest(Base):
    EXAMPLE = ['穹顶守护者', '--category', '游戏', '--added', '2026-12-18 23:09+08:00', '--start', '2026-12-18 23:09+08:00',
               '--end', '2026-12-19 00:09+08:00', '-s', '放弃', '--score', '3+', '--comment', '内容空泛']

    def test_whole_library(self):
        self.cli('record', '图书', '--category', '书', '--score', '4-', '--favorite', '--yes')
        self.cli('record', '影片', '--category', '电影', '--score', '4+', '-s', '搁置', '--reason', '太长', '--yes')
        self.cli('record', '未评', '--yes')
        self.assertEqual(json.loads(self.cli('stats'))['byStatus'], {'无状态': 2, '搁置': 1})
        self.assertEqual(json.loads(self.cli('stats', '--category', '书', '--favorite'))['total'], 1)
        self.assertEqual(json.loads(self.cli('stats', '-s', '无状态'))['total'], 2)
        rows = json.loads(self.cli('list', '--sort', 'score', '--json'))
        self.assertEqual([r['title'] for r in rows], ['影片', '图书', '未评'])
        self.assertEqual(rows[0]['groupId'], GROUP['GroupID'])

    def test_sensitive_queries(self):
        self.cli('record', '普通作品', '--yes')
        self.cli('record', '敏感作品', '--sensitive', '--yes')
        for flags, ids in [((), {1}), (('--include-sensitive',), {1, 2}), (('--only-sensitive',), {2})]:
            for cmd in ('list', 'timeline'):
                rows = json.loads(self.cli(cmd, '-q', '作品', '--json', *flags))
                self.assertEqual({r['id'] for r in rows}, ids)
            self.assertEqual(json.loads(self.cli('stats', *flags))['total'], len(ids))
        self.assertEqual(json.loads(self.cli('list', '-q', '敏感', '--json')), [])
        self.assertTrue(json.loads(self.cli('show', 2))['summary']['sensitive'])
        self.assertIn('已有同名作品', self.cli('record', '敏感作品', code=1))

    def test_sensitive_edits(self):
        self.assertIn('敏感：是', self.cli('record', '作品', '--sensitive'))
        self.cli('record', '作品', '--yes')
        before = self.extra()
        self.assertIn('+敏感：是', self.cli('set', 1, 'sensitive=1'))
        self.assertEqual(self.extra(), before)
        self.cli('set', 1, 'sensitive=1', '--yes')
        self.assertEqual(self.extra(), {**before, 'isSensitive': True})
        self.cli('record', '--id', 1, '--author', '作者', '--yes')
        self.assertTrue(self.extra()['isSensitive'])
        self.cli('set', 1, 'sensitive=0', '--yes')
        self.assertFalse(self.extra()['isSensitive'])
        self.assertEqual(self.extra()['updatedAt'], before['updatedAt'])
        self.cli('set', 1, 'sensitive=invalid', '--yes', code=1)
        self.assertFalse(self.extra()['isSensitive'])

    def test_timeline_cutoff_and_privacy(self):
        self.cli('record', *self.EXAMPLE, '--yes')
        e = self.extra()
        e['rounds'][0]['logs'].extend([dict(type=2, time=e['updatedAt'], comment='私人'),
                                       dict(type=3, time=e['updatedAt'])])
        self.c.tasks[1]['Note'] = model.dump_extra(e)
        self.c.fail.update(['getLibraryNotes', 'getLibraryScoreDetail'])
        rows = self.cli('timeline', '--json', '--since', e['updatedAt'])
        self.assertNotIn('私人', rows)
        self.assertNotIn('内容空泛', rows)
        self.assertEqual([r['type'] for r in json.loads(rows)], [0, 1])
        self.assertEqual(json.loads(self.cli('timeline', '--json', '--until', e['updatedAt'])), [])

    def test_change_seconds_within_minute(self):
        self.cli('record', '作品', '--added', '2026-01-01', '--yes')
        self.cli('round', 'set', 1, 1, '--start', '2026-01-01 00:00:30', '--yes')
        self.assertEqual(self.extra()['rounds'][0]['startTime'], T('2026-01-01 00:00:30'))

    def test_record_new(self):
        self.assertIn('预览，未执行', self.cli('record', *self.EXAMPLE))
        self.assertEqual(self.c.tasks, {})
        self.cli('record', *self.EXAMPLE, '--yes')
        e = self.extra()
        t0, t1 = '2026-12-18T15:09:00.000Z', '2026-12-18T16:09:00.000Z'
        rnd = e['rounds'][0]
        self.assertEqual((e['createdAt'], rnd['startTime'], rnd['endTime'], e['updatedAt']), (t0, t0, t1, t1))
        self.assertEqual([(l['type'], l['time'], l.get('status')) for l in rnd['logs']],
                         [(4, t0, None), (0, t0, 1), (0, t1, 4), (1, t1, None)])
        self.assertEqual(model.status_text(e), '放弃')
        self.assertEqual(model.score_text(model.main_score(e)), '3+')
        self.assertEqual(self.c.details[rnd['logs'][3]['id']]['Comment'], '内容空泛')
        self.assertEqual(self.c.note_rows, {})
        self.assertIn('已有同名作品', self.cli('record', *self.EXAMPLE, '--yes', code=1))
        self.assertEqual(len(self.c.tasks), 1)

    def test_comment_failure_is_resumable(self):
        self.c.fail = {'createLibraryScoreDetail'}
        text = self.cli('record', *self.EXAMPLE, '--yes', code=1)
        sid = self.extra()['rounds'][0]['logs'][3]['id']
        self.assertIn(f'library score set 1 {sid}', text)
        self.c.fail = set()
        self.cli('score', 'set', 1, sid, '--comment', '内容空泛', '--yes')
        self.assertEqual(self.c.details[sid]['Comment'], '内容空泛')
        # 在同一部作品上重跑，不会多出日志、评分，没带评价也不会清掉评价
        before = self.extra()
        args = ['--id', 1, '--start', '2026-12-18 23:09+08:00', '--end', '2026-12-19 00:09+08:00', '-s', '放弃', '--score', '3+', '--yes']
        self.cli('record', *args)
        self.cli('record', *args, '--category', '独立游戏')
        self.assertEqual(self.extra(), {**before, 'category': '独立游戏'})
        self.assertEqual(self.c.details[sid]['Comment'], '内容空泛')
        self.assertEqual(self.c.tasks[1]['Tags'], ['保留'])

    def test_record_new_round_on_existing(self):
        self.cli('record', *self.EXAMPLE, '--yes')
        self.cli('record', '--id', 1, '--new-round', '二周目', '--start', '2026-12-20', '-s', '进行中', '--yes')
        e = self.extra()
        self.assertEqual((e['currentRound'], e['rounds'][1]['name'], len(e['rounds'][1]['logs'])), (1, '二周目', 1))
        self.assertEqual(model.current_status(e), (1, '开始二周目'))
        self.assertIn('--keep-current', self.cli('record', '--id', 1, '--new-round', '更早', '--start', '2020-01-01', code=1))

    def test_bad_input(self):
        for args in (['x', '--end', '2026-01-01'], ['x', '--start', '2026-01-02', '--end', '2026-01-01', '-s', '放弃'],
                     ['x', '--score', '6'], ['x', '--score', '3*'], ['x', '--comment', '评价'], ['x', '--start', '昨天'],
                     ['x', '--main'], ['x', '--reason', '没空'], [], ['x', '--id', '1']):
            self.assertIn('错误', self.cli('record', *args, '--yes', code=1))
        self.assertEqual(self.c.tasks, {})

    def test_backfill_keeps_current_status(self):
        self.cli('record', 'x', '--added', '2026-01-01', '-s', '搁置', '--status-at', '2026-03-01', '--yes')
        self.cli('status', 1, '进行中', '--at', '2026-02-01', '--yes')
        self.assertEqual(model.current_status(self.extra())[0], 3)
        self.assertEqual(self.extra()['updatedAt'], T('2026-03-01'))
        self.assertIn('没有变化', self.cli('status', 1, '进行中', '--at', '2026-02-05', '--yes'))
        text = self.cli('history', 1)
        self.assertLess(text.index('进行中'), text.index('搁置'))

    def test_score_commands(self):
        self.cli('record', 'x', '--added', '2026-01-01', '--score', '4-', '--score-at', '2026-01-02', '--yes')
        self.cli('score', 'add', 1, '2', '--at', '2026-01-03', '--comment', '重玩变差', '--yes')
        a, b = [l['id'] for l in self.extra()['rounds'][0]['logs'] if l['type'] == 1]
        self.assertEqual(model.main_score(self.extra())['id'], b)
        self.cli('score', 'set', 1, a[:8], '5', '--main', '--yes')
        rows = json.loads(self.cli('score', 'list', 1))
        self.assertEqual([(r['score'], r['main']) for r in rows], [('5', True), ('2', False)])
        # 网页打的多维度评分，只改正文时其余保留
        dim = {'Value': 4, 'Adjustment': 1, 'Comment': '好'}
        self.c.details[a] = {'Mode': 'complex', 'Comment': '旧', 'ObjScore': dim, 'SubScore': None, 'InnovateScore': None, 'Revision': 7}
        self.cli('score', 'set', 1, a, '--comment', '新', '--yes')
        self.assertEqual((self.c.details[a]['Comment'], self.c.details[a]['Mode'], self.c.details[a]['ObjScore']), ('新', 'complex', dim))
        self.cli('score', 'del', 1, a, '--yes')
        self.assertEqual(self.extra()['mainScoreID'], b)
        self.cli('score', 'del', 1, b, '--yes')
        self.assertNotIn('mainScoreID', self.extra())

    def test_round_commands(self):
        self.cli('record', 'x', '--added', '2026-01-01', '--yes')
        self.cli('round', 'add', 1, '二周目', '--at', '2026-02-01', '--yes')
        self.assertEqual(self.extra()['rounds'][0]['endTime'], T('2026-02-01'))
        self.cli('round', 'add', 1, '很早以前', '--at', '2020-01-01', '--end', '2020-02-01', '--keep-current', '--yes')
        self.assertEqual(self.extra()['currentRound'], 1)
        self.cli('round', 'set', 1, '二周目', '--name', 'DLC', '--start', '2026-02-03', '--end', '2026-02-09', '--yes')
        rnd = self.extra()['rounds'][1]
        self.assertEqual((rnd['logs'][0]['comment'], rnd['logs'][0]['time'], rnd['endTime']), ('开始DLC', T('2026-02-03'), T('2026-02-09')))
        self.cli('round', 'set', 1, 2, '--end', '', '--yes')
        self.assertNotIn('endTime', self.extra()['rounds'][1])
        self.cli('round', 'set', 1, 2, '--end', '2026-01-01', '--yes', code=1)
        self.cli('note', 1, '旧事', '-r', '很早以前', '--at', '2020-01-05', '--yes')
        self.assertIn('1 条私人备注', self.cli('round', 'del', 1, 3))
        self.cli('round', 'use', 1, 3, '--yes')
        self.cli('round', 'del', 1, 1, '--yes')
        self.assertEqual((self.extra()['currentRound'], len(self.extra()['rounds'])), (1, 2))
        self.cli('round', 'del', 1, '没有这个', '--yes', code=1)

    def test_note_commands(self):
        self.cli('record', 'x', '--yes')
        before = self.extra()
        self.cli('note', 1, '第一条', '--at', '2026-01-05T10:00+08:00', '--yes')
        self.cli('note-set', 1, 'note0000', '--content', '改过', '--yes')
        row = self.c.note_rows['note0000-0']
        self.assertEqual((row['Content'], row['EventTime']), ('改过', '2026-01-05T02:00:00.000Z'))
        self.assertIn('私人备注', self.cli('history', 1, '--notes'))
        self.assertNotIn('改过', self.cli('history', 1))
        self.cli('note-del', 1, 'note0000', '--yes')
        self.assertEqual((self.c.note_rows, self.extra()), ({}, before))

    def test_edit(self):
        self.cli('record', *self.EXAMPLE, '--yes')
        f = self.tmp / 'e.json'

        def submit(change, code=0):
            data = json.loads(self.cli('edit', 1))
            change(data)
            f.write_text(json.dumps(data))
            return self.cli('edit', 1, f'@{f}', '--yes', code=code)

        self.assertIn('没有变化', submit(lambda d: None))
        submit(lambda d: d['rounds'][0]['logs'].append({'type': 3, 'time': '2026-12-20 08:00'}))
        self.assertEqual(self.extra()['rounds'][0]['logs'][-1]['time'], T('2026-12-20 08:00'))
        self.assertEqual(self.extra()['updatedAt'], '2026-12-18T16:09:00.000Z')
        good = self.extra()
        for bad in (lambda d: d.update(rounds=[]), lambda d: d.update(currentRound=5), lambda d: d.update(catgory='游戏'),
                    lambda d: d.update(mainScoreID='x'), lambda d: d['rounds'][0].pop('startTime'),
                    lambda d: d['rounds'][0]['logs'].append({'type': 1, 'time': '2026-12-20', 'score': 3, 'id': 'new'}),
                    lambda d: d['rounds'][0]['logs'][0].update(time='坏的')):
            submit(bad, code=1)
        self.assertEqual(self.extra(), good)

    def test_set_and_batch_show(self):
        self.cli('record', 'x', '--year', '2020', '--yes')
        self.cli('record', 'y', '--yes')
        self.cli('set', 1, 'title=新名', 'remark=别名 Dome Keeper', 'year=', 'favorite=1', '--yes')
        self.assertNotIn('year', self.extra())
        self.assertEqual([r['summary']['title'] for r in json.loads(self.cli('show', 1, 2))], ['新名', 'y'])
        self.assertIn('新名', self.cli('list', '-q', 'dome keeper'))
        self.cli('show', 1, 99, code=1)

    def test_time_input(self):
        self.assertEqual(T('2026-12-18T15:09:00Z'), T('2026-12-18 23:09+08:00'))
        self.assertEqual(model.parse_time('2026-12-18T15:09:00.123456789Z'), model.parse_time('2026-12-18T15:09:00.123456Z'))

    def test_crop_rect(self):
        self.assertEqual(cover.crop_rect(1200, 900), (300, 0, 600, 900))
        self.assertEqual(cover.crop_rect(600, 1200), (0, 150, 600, 900))
        self.assertEqual(cover.crop_rect(1000, 1000, (100, 50, 400, 300)), (200, 50, 200, 300))
        with self.assertRaises(model.CliError):
            cover.crop_rect(100, 100, (50, 0, 60, 90))
        self.assertEqual(cover.safe_stem('封面 图.png'), 'cover')


@unittest.skipUnless(Image, '没装 Pillow')
class CoverTest(Base):
    def setUp(self):
        super().setUp()
        files = self.c.files

        class Handler(BaseHTTPRequestHandler):
            def do_PUT(self):
                files[self.path] = self.rfile.read(int(self.headers['Content-Length']))
                self.send_response(200)
                self.end_headers()

            def do_GET(self):
                self.send_response(200 if self.path in files else 404)
                self.end_headers()
                self.wfile.write(files.get(self.path, b''))

            def log_message(self, *_):
                pass

        server = HTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=server.serve_forever, kwargs={'poll_interval': 0.01}, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.c.base = f'http://127.0.0.1:{server.server_port}'
        self.src = self.tmp / 'a.png'
        Image.new('RGB', (1500, 1200), 'red').save(self.src)

    def image(self, url):
        return Image.open(io.BytesIO(self.c.files[url[len(self.c.base):]]))

    def test_cover(self):
        self.cli('record', 'x', '--cover', self.src)
        self.assertEqual(self.c.files, {})
        self.cli('record', 'x', '--cover', self.src, '--yes')
        e = self.extra()
        self.assertEqual(self.c.files[e['pictureAddress'][len(self.c.base):]], self.src.read_bytes())
        self.assertEqual([(self.image(e[k]).format, self.image(e[k]).size) for k in ('pictureAddressDetail', 'picturePreview')],
                         [('JPEG', (800, 1200)), ('JPEG', (480, 720))])
        self.cli('cover', 1, '--from-original', '--crop', '0,0,300,450', '--yes')
        again = self.extra()
        self.assertEqual(again['pictureAddress'], e['pictureAddress'])
        self.assertEqual([self.image(again[k]).size for k in ('pictureAddressDetail', 'picturePreview')], [(300, 450), (300, 450)])
        self.cli('cover', 1, e['pictureAddressDetail'], '--yes')
        self.assertNotEqual(self.extra()['pictureAddress'], e['pictureAddress'])

    def test_failed_upload_leaves_item_alone(self):
        self.cli('record', 'x', '--yes')
        before = self.extra()
        with patch.object(self.c, 'post', return_value={'code': 1, 'msg': 'no permission'}):
            self.assertIn('原图', self.cli('cover', 1, self.src, '--yes', code=1))
        (self.tmp / 'bad.png').write_text('not image')
        self.cli('cover', 1, self.tmp / 'bad.png', '--yes', code=1)
        self.assertEqual(self.extra(), before)


if __name__ == '__main__':
    unittest.main()
