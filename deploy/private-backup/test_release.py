"""Synthetic local-only release retention tests. No service configuration required."""
from pathlib import Path
import hashlib
import json
import re
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import zhichi_release as apk


class Memory:
    def __init__(self):
        self.objects = {}
        self.gets = self.puts = 0

    def list(self):
        return set(self.objects)

    def get(self, name):
        self.gets += 1
        return self.objects[name]

    def put(self, name, block):
        if name in self.objects or not re.fullmatch('apk-[a-f0-9]{64}-[0-9]{4}.bin', name):
            raise AssertionError('replacement or bad name')
        self.objects[name] = block
        self.puts += 1
        if self.get(name) != block:
            raise ValueError('read-back')


def manifest(sha, size):
    return json.dumps(dict(sha256=sha, size=size, at=1730000000000,
                           name='ZhiChi-Test-1.9.1-ci.166-' + sha[:8] + '.apk')).encode()


class Releases(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.d = self.root / 'admin-release'
        self.d.mkdir()
        self.meta = self.d / 'current.json'
        self.content = b'abcdefgh12345678XYZ'
        self.sha = hashlib.sha256(self.content).hexdigest()
        self.src = self.d / (self.sha + '.apk')
        self.src.write_bytes(self.content)
        self.meta.write_bytes(manifest(self.sha, len(self.content)))
        self.store = Memory()
        self.patch = patch.object(apk, 'CHUNK', 8)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def test_resume_verify_restore(self):
        original = self.store.put

        def lost(name, data):
            original(name, data)
            if self.store.puts == 2:
                raise OSError('upload ack dropped')
        self.store.put = lost
        with self.assertRaises(OSError):
            apk.mirror(self.root, self.store)
        self.assertEqual(self.store.puts, 2)
        self.assertEqual(apk.mirror(self.root, self.store), 3)
        self.assertEqual(apk.mirror(self.root, self.store), 3)
        self.assertEqual(self.store.puts, 3)
        self.assertEqual(self.store.gets, 8)
        self.assertEqual(list(map(len, self.store.objects.values())), [8, 8, 3])
        self.src.unlink()
        self.assertEqual(apk.verify(self.root, self.store), 3)
        self.assertEqual(apk.restore(self.root, self.store.get), 3)
        self.assertEqual(self.src.read_bytes(), self.content)
        self.assertEqual(self.src.stat().st_mode & 0o777, 0o600)
        with self.assertRaises(FileExistsError):
            apk.restore(self.root, self.store.get)

    def test_replacement_keeps_old_objects(self):
        old = self.store.put
        other = b'new-build'
        sha = hashlib.sha256(other).hexdigest()

        def replace(name, data):
            old(name, data)
            (self.d / (sha + '.apk')).write_bytes(other)
            self.meta.write_bytes(manifest(sha, len(other)))
        self.store.put = replace
        with self.assertRaises(ValueError):
            apk.mirror(self.root, self.store)
        self.assertEqual(self.store.puts, 1)
        self.store.put = old
        self.assertEqual(apk.mirror(self.root, self.store), 2)
        self.assertEqual(self.store.puts, 3)
        self.assertIn('apk-' + self.sha + '-0000.bin', self.store.objects)
        self.assertEqual(apk.verify(self.root, self.store), 2)

    def test_corruption_and_truncation(self):
        apk.mirror(self.root, self.store)
        for wrong in [b'12345678', b'', b'abcd', b'123456789']:
            self.store.objects['apk-' + self.sha + '-0000.bin'] = wrong
            with self.assertRaises(ValueError):
                apk.mirror(self.root, self.store)
            with self.assertRaises(ValueError):
                apk.verify(self.root, self.store)
            self.src.unlink()
            with self.assertRaises(ValueError):
                apk.restore(self.root, self.store.get)
            self.assertEqual(list(self.d.iterdir()), [self.meta])
            self.src.write_bytes(self.content)
        self.assertEqual(self.store.puts, 3)

    def test_publish_race(self):
        apk.mirror(self.root, self.store)
        self.src.unlink()

        def race(name):
            if not self.src.exists():
                self.src.write_bytes(b'other')
            return self.store.get(name)
        with self.assertRaises(FileExistsError):
            apk.restore(self.root, race)
        self.assertEqual(self.src.read_bytes(), b'other')
        self.assertEqual(len(list(self.d.iterdir())), 2)
        self.src.unlink()
        self.src.symlink_to('missing')
        with self.assertRaises(FileExistsError):
            apk.restore(self.root, self.store.get)
        self.assertTrue(self.src.is_symlink())

    def test_invalid_input_rejected_before_upload(self):
        self.src.write_bytes(b'x' * len(self.content))
        with self.assertRaises(ValueError):
            apk.mirror(self.root, self.store)
        self.src.unlink()
        self.src.symlink_to(self.meta)
        with self.assertRaises(OSError):
            apk.mirror(self.root, self.store)
        self.meta.write_bytes(manifest('../x', 13))
        with self.assertRaises(ValueError):
            apk.verify(self.root, self.store)
        self.meta.unlink()
        self.meta.symlink_to('other')
        with self.assertRaises(OSError):
            apk.mirror(self.root, self.store)
        self.assertEqual(self.store.puts, 0)

    def test_full_size_sparse_fixture(self):
        self.patch.stop()
        size = 348809353
        self.assertEqual(apk.CHUNK, 8388608)
        digest = hashlib.sha256()
        for _, length in apk._parts('0' * 64, size):
            digest.update(bytes(length))
        sha = digest.hexdigest()
        with (self.d / (sha + '.apk')).open('xb') as f:
            f.truncate(size)
        self.meta.write_bytes(manifest(sha, size))

        class Sparse(Memory):
            def put(self, name, data):
                self.objects[name] = len(data)
                if self.get(name) != data:
                    raise ValueError('invalid block')

            def get(self, name):
                return bytes(self.objects[name])
        remote = Sparse()
        self.assertEqual(apk.mirror(self.root, remote), 42)
        self.assertEqual(sum(remote.objects.values()), size)
        self.assertEqual(max(remote.objects.values()), 8 << 20)
        self.assertEqual(apk.verify(self.root, remote), 42)


if __name__ == '__main__':
    unittest.main()
