"""In-memory only. Never opens a live configuration or a socket."""
import io
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch
from urllib.parse import unquote

sys.path.insert(0, str(Path(__file__).resolve().parent))
import zhichi_layout as layout
import zhichi_store as vault
from zhichi_store import ACCOUNTS, READING, CODES, CARD, PACKAGES, digest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'web-reader/deploy'))
import enroll


class MockDrive(vault.Store):
    def __init__(self):
        self.base = layout.BASE
        self.folder = ''
        self.data = {'': {'unrelated': b'private', 'state-orphan.zip': b'test',
                          PACKAGES[1:]: None, 'notes.txt': b'my notes'},
                     PACKAGES: {'previous': b'never change'}}
        self.log = []
        self.corrupt = False
        self.timeout = False
        self.duplicate = False

    def request(self, verb, path, headers, body, cap):
        assert verb == 'GET' and headers == {'Accept-Encoding': 'identity'}
        path, _, query = unquote(path).partition('?')
        assert 'sign=ticket' in query and path.startswith('/p' + layout.BASE + '/')
        folder, name = path[len('/p' + layout.BASE):].rsplit('/', 1)
        value = self.data[folder][name]
        assert len(value) <= cap
        return value

    def api(self, op, data=None, upload=None):
        assert self.folder in ('', ACCOUNTS, READING, CODES)
        store = self.data[self.folder]
        if op == 'fs/list':
            assert data['path'] == self.folder + '/'
            items = [self.info(k) for k in store]
            if self.duplicate:
                items.append(items[0])
            offset = (data['page']-1) * data['per_page']
            return dict(write=True, total=len(items), content=items[offset:offset+data['per_page']])
        if op == 'fs/get':
            path, name = data['path'].rsplit('/', 1)
            assert path == self.folder
            return self.info(name)
        if op == 'fs/mkdir':
            assert self.folder == ''
            path = data['path']
            assert path in (ACCOUNTS, READING, CODES)
            self.data[path] = {}
            store[path[1:]] = None
            return
        if op == 'fs/put':
            assert upload not in store
            store[upload] = b'x' * len(data) if self.corrupt else data
            self.log.append(('write', self.folder, upload))
            if self.timeout:
                raise TimeoutError()
            return
        if op == 'fs/remove':
            assert data['dir'] == (self.folder or '/') and len(data['names']) == 1
            name = data['names'][0]
            self.log.append(('remove', self.folder, name))
            del store[name]
            return
        raise AssertionError(op)

    def info(self, name):
        value = self.data[self.folder][name]
        return dict(name=name, size=len(value or b''), is_dir=value is None, sign='ticket')


def state(raw, ts=1):
    return f'state-{ts:016d}-{digest(raw)}.zip'


def reader(raw):
    return f'reader-v1-0000000000000001-{digest(raw)}.bin'


class TestLayout(unittest.TestCase):
    def setUp(self):
        self.d = MockDrive()
        p = patch.object(vault, 'request', self.d.request)
        p.start()
        self.addCleanup(p.stop)
        p = patch.object(layout.time, 'sleep', lambda delay: None)
        p.start()
        self.addCleanup(p.stop)
        self.users = [digest(x*16) for x in (b'A', b'B')]
        self.card = '读者一  AAAA-AAAA-AAAA-AAAA\n读者二  BBBB-BBBB-BBBB-BBBB\n'.encode('utf-8-sig')
        self.root = self.d.data['']
        self.original = {state(b'first'): b'first', reader(b'example'): b'example', CARD: self.card}
        self.root.update(self.original)
        self.idle = True

    def guard(self):
        if not self.idle:
            raise RuntimeError('active')

    def go(self, action):
        out = io.StringIO()
        with redirect_stdout(out):
            layout.run(action, self.d, self.users, self.guard)
        self.assertNotIn('AAAA', out.getvalue())
        self.assertNotIn('ticket', out.getvalue())
        self.assertNotIn(digest(b'first'), out.getvalue())

    def test_incremental_migrate_read_cleanup_and_rollback(self):
        self.root.update({str(k): b'other' for k in range(101)})
        self.go('inventory')
        self.assertFalse(self.d.log)
        self.assertEqual(enroll.read_card(self.d), self.card)
        self.d.timeout = True
        self.go('prepare')
        self.go('prepare')
        self.assertEqual(len(self.d.log), 3)
        self.assertEqual(enroll.read_card(self.d), self.card)
        self.root[state(b'second', 2)] = b'second'
        with self.assertRaises(ValueError):
            self.go('verify')
        self.go('refresh')
        self.go('verify')
        for name in self.original:
            self.assertIn(name, self.root)
        self.go('cleanup')
        self.go('cleanup')
        self.go('verify')
        self.assertTrue(self.original.keys().isdisjoint(self.root))
        self.assertEqual(enroll.read_card(self.d), self.card)
        self.assertEqual(self.root['state-orphan.zip'], b'test')
        self.assertEqual(self.root['notes.txt'], b'my notes')
        self.assertEqual(self.d.data[PACKAGES], {'previous': b'never change'})
        self.d.data[ACCOUNTS][state(b'latest',3)] = b'latest'
        self.go('rollback')
        self.go('rollback')
        self.assertEqual(self.root[state(b'latest',3)], b'latest')
        self.assertTrue(self.original.items() <= self.root.items())
        self.assertEqual(self.d.data[ACCOUNTS][state(b'latest',3)], b'latest')

    def test_corrupted_copy_stops_before_deletion(self):
        self.d.corrupt = True
        with self.assertRaises(ValueError):
            self.go('prepare')
        self.d.corrupt = False
        with self.assertRaises(ValueError):
            self.go('prepare')
        with self.assertRaises(ValueError):
            self.go('cleanup')
        self.assertTrue(self.original.items() <= self.root.items())
        self.assertFalse(any(row[0] == 'remove' for row in self.d.log))

    def test_protect_conflicts(self):
        self.go('prepare')
        self.d.data[CODES][CARD] = self.card.replace(b'B', b'C')
        with self.assertRaises(ValueError):
            self.go('cleanup')
        with self.assertRaises(ValueError):
            enroll.read_card(self.d)
        self.assertTrue(self.original.items() <= self.root.items())

    def test_refuse_wrong_identity_or_folder(self):
        self.users.reverse()
        with self.assertRaises(ValueError):
            self.go('prepare')
        self.assertNotIn(CARD, self.d.data[CODES])
        self.users.reverse()
        self.d.base = '/quark2/another'
        with self.assertRaises(ValueError):
            self.go('prepare')
        self.assertTrue(self.original.items() <= self.root.items())

    def test_wrong_type_duplicate_and_in_use(self):
        self.root[READING[1:]] = b'file'
        with self.assertRaises(ValueError):
            self.go('prepare')
        del self.root[READING[1:]]
        self.d.duplicate = True
        with self.assertRaises(ValueError):
            self.go('prepare')
        self.d.duplicate = False
        self.idle = False
        self.go('prepare')
        for mode in ('rollback', 'cleanup', 'refresh'):
            with self.assertRaises(RuntimeError):
                self.go(mode)
        self.assertTrue(self.original.items() <= self.root.items())

    def test_retention_never_leaves_scope(self):
        self.go('prepare')
        self.d.view(ACCOUNTS).retire(state(b'first'))
        self.assertIn(state(b'first'), self.root)
        for store in (self.d, self.d.view(READING), self.d.view(CODES), self.d.view(PACKAGES)):
            with self.assertRaises(ValueError):
                store.retire(state(b'first'))
        with self.assertRaises(ValueError):
            self.d.view('/../other')


if __name__ == '__main__':
    unittest.main()
