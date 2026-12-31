"""Synthetic records only. No network, mounted drives or deployment credentials."""
import os
import hmac
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import quote
from unittest.mock import patch
from cryptography.exceptions import InvalidTag

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reader_backup as r


def slot(rev=1, book='story'):
    books = [] if not book else [{'id': 'test', 'name': book, 'source': 56, 'url': 'opaque.value',
                                 'chapter': 3, 'progress': 0.5, 'bookmarks': [{'chapter': 3}]}]
    return {'revision': rev, 'updated': 1760000000+rev,
            'state': {'shelf': books, 'settings': {'font': 18, 'night': True}}}


class Drive:
    def __init__(self):
        self.files = {}
        self.offline = self.damage = False

    def list(self):
        if self.offline:
            raise OSError('offline')
        return sorted(self.files, reverse=True)

    def get(self, name):
        return self.files[name]

    def put(self, name, data):
        if name in self.files:
            raise ValueError('existing file')
        self.files[name] = data[:-1] if self.damage else data

    def retire(self, name):
        del self.files[name]


class BackupTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.master = os.urandom(32)
        self.cipher = r.cipher(self.master)
        self.online = Drive()
        self.cache = self.root / 'cache'
        self.one = {'1.json': slot(book='合成测试')}
        self.two = {'2.json': slot(book='另一本')}

    def sync(self, states):
        return r.sync(states, lambda: self.online, self.cipher, self.cache)

    def latest(self):
        name = self.online.list()[0]
        return r.unseal(name, self.online.get(name), self.cipher)

    def test_empty_never_upload_and_retention(self):
        self.assertFalse(r.read_slots(self.root, os.getuid()))
        self.assertIn('empty', self.sync({}))
        self.assertEqual(len(self.online.files), 0)
        with patch.object(r, 'NOW', side_effect=(1700000000000 + n*86400000 for n in range(45))):
            for i in range(45):
                self.sync({'1.json': slot(i+1)})
        self.assertEqual(len(self.online.files), 30)
        self.assertEqual(self.latest()['1.json']['revision'], 45)
        self.sync({})
        self.assertEqual(self.latest()['1.json']['revision'], 45)
        self.assertEqual(r.retained(['state-0000000000000000-123.zip', 'other.bin']), set())

    def test_two_members_tombstones_and_regression(self):
        self.sync(self.one)
        self.sync(self.two)
        self.assertEqual(self.latest(), self.one | self.two)
        self.sync({'2.json': slot(2, '')})
        self.assertEqual(self.latest()['2.json']['state']['shelf'], [])
        self.assertEqual(self.latest()['1.json'], self.one['1.json'])
        with self.assertRaises(r.Invalid):
            self.sync({'2.json': slot(2, 'conflict')})
        with self.assertRaises(r.Invalid):
            self.sync(self.two)
        self.assertEqual(len(self.online.files), 3)

    def test_unchanged_receipt_and_outage(self):
        self.sync(self.one)
        check = self.cache.read_bytes()
        self.online.offline = True
        self.assertEqual(self.sync(self.one), 'unchanged')
        with self.assertRaises(OSError):
            self.sync(self.two)
        self.assertEqual(check, self.cache.read_bytes())
        self.online.offline = False
        self.online.damage = True
        with self.assertRaises(r.Invalid):
            self.sync(self.two)
        self.assertEqual(check, self.cache.read_bytes())
        self.online.files.clear()
        with self.assertRaises(r.Invalid):
            self.sync(self.two)

    def test_encryption_authentication_and_restore(self):
        self.sync(self.one | self.two)
        name = self.online.list()[0]
        raw = self.online.get(name)
        self.assertNotIn('合成测试'.encode(), raw)
        self.assertNotIn(self.master, raw)
        with self.assertRaises(InvalidTag):
            r.unseal(name, raw, r.cipher(os.urandom(32)))
        with self.assertRaises(InvalidTag):
            r.unseal('reader-v1-0000000000000001-' + r.digest(raw) + '.bin', raw, self.cipher)
        with self.assertRaises(r.Invalid):
            r.unseal(name, raw[:-1], self.cipher)
        archive = self.root / name
        archive.write_bytes(raw)
        key = self.root / 'day.key'
        key.write_bytes(self.master)
        dest = self.root / 'restore'
        args = ['offline', str(archive), str(key), str(dest)]
        r.main(args)
        self.assertEqual(r.read_slots(dest, os.getuid()), self.one | self.two)
        with self.assertRaises(FileExistsError):
            r.main(args)

    def test_restore_never_clobbers(self):
        uid, gid = os.getuid(), os.getgid()
        self.assertEqual(r.restore(self.one, self.root, uid, gid), 1)
        original = (self.root / '1.json').read_bytes()
        self.assertEqual(r.restore({'1.json': slot(8)} | self.two, self.root, uid, gid), 1)
        self.assertEqual(original, (self.root / '1.json').read_bytes())
        self.assertEqual(r.read_slots(self.root, uid), self.one | self.two)
        self.assertEqual(r.restore(self.one, self.root, uid, gid), 0)
        self.assertEqual((self.root / '1.json').stat().st_mode & 0o777, 0o600)

    def test_bridge_metadata_roundtrip_timeout_and_foreign_folders(self):
        files = {'state-prior.zip': b'older', 'foreign': b'do not change'}
        cfg = {'base': '/quark2/private'}

        def request(verb, path, headers, body, cap):
            self.assertEqual(verb, 'GET')
            self.assertTrue(path.startswith('/p/quark2/private/' + quote('阅读存档') + '/'))
            self.assertIn('sign=' + quote('tiny+test'), path)
            self.assertEqual(headers, {'Accept-Encoding': 'identity'})
            name = path.split('?')[0].rsplit('/', 1)[1]
            self.assertEqual(cap, len(files[name]))
            return files[name]

        def api(op, data, name=None):
            if op == 'fs/get':
                self.assertTrue(data['path'].startswith('/阅读存档/'))
                target = data['path'].split('/')[-1]
                return dict(name=target, size=len(files[target]), sign='tiny+test', is_dir=False)
            if op == 'fs/put':
                self.assertNotIn(name, files)
                files[name] = data
                # The remote accepted the upload but the caller timed out.
                raise TimeoutError()
            if op == 'fs/remove':
                self.assertEqual(data['dir'], '/阅读存档')
                self.assertEqual(len(data['names']), 1)
                del files[data['names'][0]]
                return
            self.fail(op)

        stub = SimpleNamespace(READING='/阅读存档', Store=lambda settings: SimpleNamespace(
                view=lambda folder: SimpleNamespace(folder=folder, list=lambda: set(files),
                api=api, base=settings['base'])), request=request)
        with self.assertRaises(r.Invalid):
            r.Cloud(stub, {'base': '/other/private'})
        cloud = r.Cloud(stub, cfg)
        self.assertFalse(cloud.list())
        r.sync(self.one, lambda: cloud, self.cipher, self.cache)
        [name] = cloud.list()
        self.assertEqual(self.one, r.unseal(name, cloud.get(name), self.cipher))
        with self.assertRaises(r.Invalid):
            cloud.retire('state-prior.zip')
        with self.assertRaises(r.Invalid):
            cloud.get('../x')
        cloud.retire(name)
        self.assertEqual(files, {'state-prior.zip': b'older', 'foreign': b'do not change'})

    def test_six_hour_check_detects_disappearing_cloud_generation(self):
        with patch.object(r, 'NOW', return_value=1700000000000):
            self.sync(self.one)
        self.online.files.clear()
        with patch.object(r, 'NOW', return_value=1700000000000 + 6 * 3600 * 1000):
            with self.assertRaises(r.Invalid):
                self.sync(self.one)
        self.assertFalse(self.online.files)

    def test_real_reader_state_and_same_link_signatures_after_restore(self):
        # No network calls. Open both slots using the live Library implementation.
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        import reader
        link_key = hmac.digest(self.master, b'zhichi-browser-link-v1', 'sha256').hex()
        cfg = dict(links=link_key, users=[os.urandom(32).hex() for _ in range(2)])
        engine = SimpleNamespace(sources=lambda: [dict(id=i) for i in range(1, 74)])
        live = reader.Library(self.root, cfg, engine)
        for uid in (1, 2):
            info = slot(book='sample' + str(uid))
            book = info['state']['shelf'][0]
            book['url'] = live.stamp(uid, 56, 'book', 'https://example.invalid/test')
            live.save(uid, dict(state=info['state'], revision=0))
        (self.root / 'sessions.json').write_bytes(b'{}')
        self.sync(r.read_slots(self.root, os.getuid()))
        snapshot = self.latest()
        self.assertEqual(set(snapshot), set(r.NAMES))
        dest = self.root / 'restored'
        dest.mkdir(mode=0o700)
        r.restore(snapshot, dest, os.getuid(), os.getgid())
        cfg['users'] = [os.urandom(32).hex() for _ in range(2)]
        rebuilt = reader.Library(dest, cfg, engine)
        for uid in (1, 2):
            self.assertEqual(live.load(uid), rebuilt.load(uid))
        first = rebuilt.load(1)['state']['shelf'][0]['url']
        with self.assertRaises(reader.Error):
            rebuilt.unpack(2, 56, 'book', first)
        self.assertEqual(rebuilt.unpack(1, 56, 'book', first), 'https://example.invalid/test')

    def test_rejects_foreign_paths_and_bad_state(self):
        uid = os.getuid()
        path = self.root / '1.json'
        path.symlink_to(self.root / 'missing')
        with self.assertRaises(OSError):
            r.read_slots(self.root, uid)
        path.unlink()
        path.write_bytes(r.encode(slot()))
        path.chmod(0o644)
        with self.assertRaises(r.Invalid):
            r.read_slots(self.root, uid)
        for bad in ({'3.json': slot()}, {'1.json': slot(0)}, {'1.json': slot(True)},
                    {'1.json': slot(1, 'a' * (r.LIMIT+1))}, {'1.json': slot() | {'auth': 'no'}}):
            with self.assertRaises(r.Invalid):
                self.sync(bad)
        self.assertFalse(self.online.files)


if __name__ == '__main__':
    unittest.main()
