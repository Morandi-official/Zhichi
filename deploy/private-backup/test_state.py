"""Run python3 -IB test_state.py. Uses synthetic records only."""
import hashlib
import json
import os
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import zhichi_state as state
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def encoded(value):
    return json.dumps(value).encode()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def sealed(key, aad, b):
    iv = os.urandom(12)
    c = AESGCM(key).encrypt(iv, b, aad.encode('ascii'))
    return iv + c[-16:] + c[:-16]


class Snapshot(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.root = r = Path(t.name).resolve()
        self.tmp = r / 'scratch'
        for path in [self.tmp, r/'sand-used', r/'admin-release']:
            path.mkdir(mode=0o700)
        self.member = m = self.live('members.sqlite')
        self.save = s = self.live('saves.sqlite')
        m.executescript("""
          CREATE TABLE accounts(id TEXT PRIMARY KEY, owner TEXT, name TEXT, avatar INTEGER, device TEXT, sealed BLOB, saves TEXT, native TEXT, recovery TEXT);
          CREATE TABLE bindings(device TEXT PRIMARY KEY,user TEXT REFERENCES accounts(id));
          CREATE TABLE restored_logins(user TEXT PRIMARY KEY, credential TEXT);
          CREATE TABLE awards(user TEXT REFERENCES accounts(id));
        """)
        k = os.urandom(32)
        (r/'members.key').write_bytes(k)
        seed = []
        for i in (1, 2):
            raw = os.urandom(16)
            login = sha(('zhichi-day-v1/' + raw.hex()).encode('ascii'))
            owner = login if i == 1 else sha(b'fixed')
            device = sha(bytes([i]))
            uid = str(i)*12
            seed.append(dict(name='test', avatar=i, owner=owner))
            value = sealed(k, uid + '/' + owner, raw)
            m.execute("INSERT INTO accounts VALUES(?,?,'test',?,?,?,'[]',NULL,NULL)",
                      (uid, owner, i, device, value))
            m.execute('INSERT INTO bindings VALUES(?,?)', (device, uid))
            if login != owner:
                m.execute('INSERT INTO restored_logins VALUES(?,?)', (uid,login))
        m.commit()
        (r/'members-seed.json').write_bytes(encoded(seed))
        s.executescript("""
          CREATE TABLE guard(id INTEGER PRIMARY KEY, token BLOB);
          CREATE TABLE versions(user TEXT, rev INTEGER, at INTEGER, body BLOB, PRIMARY KEY(user,rev)) WITHOUT ROWID;
        """)
        k = os.urandom(32)
        (r/'saves.key').write_bytes(k)
        s.execute('INSERT INTO guard VALUES (1,?)',
                  (sealed(k, 'zhichi/saves/key/v1', b'cloud-saves-v1'),))
        for n in [1, 2]:
            body = sealed(k, f'zhichi/saves/v1/{uid}/{n}/{n}', encoded({'blade2':'fixture'}))
            s.execute('INSERT INTO versions VALUES(?,?,?,?)', (uid,n,n,body))
        s.commit()
        self.gift = row = {'id':'001','sha256':sha(b'fixture'),'coins':500}
        (r/'sand-gifts.json').write_bytes(encoded([row]))
        (r/'sand-used'/'0001.json').write_bytes(encoded(dict(row, token=sha(b't'), v=1)))
        mounts = [dict(tag=sha(i.encode())[:12],id=i,folder='/'+i)
                  for i in ['mobile','quark','local']]
        (r/'station.json').write_bytes(encoded(dict(owner=1,mounts=mounts)))
        (r/'admin-release'/'current.json').write_bytes(encoded(
            dict(sha256='1'*64,size=1,at=2,name='ZhiChi-Test-1.8.4-ci.1-11111111.apk')))
        (r/'admin-release'/'friends.webp').write_bytes(b'RIFF1234WEBP')
        (r/'admin-release'/('1'*64+'.apk')).write_bytes(b'ignored')
        (r/'admin-audit.json').write_bytes(b'[]')
        (r/('1'*64+'.json')).write_bytes(encoded(dict(v=1,id='old',data=None)))
        (r/'performance').mkdir()
        (r/'performance'/'log').write_bytes(b'not included')
        for f in r.rglob('*'):
            if f.is_file():
                f.chmod(0o600)

    def live(self, name):
        db = sqlite3.connect(self.root/name)
        self.addCleanup(db.close)
        db.execute('PRAGMA journal_mode=WAL')
        db.execute('PRAGMA wal_autocheckpoint=0')
        return db

    def export(self):
        return state.export(self.root, self.tmp)

    def test_live_wal_unchanged(self):
        def contents():
            return {f.name: (f.read_bytes(), f.stat().st_ctime_ns)
                    for f in self.root.glob('*.sqlite*')}
        before = contents()
        self.assertTrue(before['members.sqlite-wal'][0])
        result = self.export()
        self.assertEqual(state.validate(result, self.tmp),
                         dict(versions=2, used=1, gifts=1, slots=1, accounts=2, bindings=2,
                              awards=0,vault=1, files=12,bytes=sum(map(len,result.values()))))
        self.assertEqual(result,self.export())
        self.assertEqual(contents(),before)
        self.assertEqual(list(self.tmp.iterdir()),[])
        self.assertFalse(any(n.endswith(('.apk','-wal','-shm')) or 'performance' in n for n in result))

    def test_closed_wal_and_empty_receipts(self):
        self.save.close()
        self.member.close()
        (self.root/'sand-used'/'0001.json').unlink()
        self.assertEqual(state.validate(self.export(), self.tmp)['used'],0)
        self.assertFalse(list(self.root.glob('*-wal')))

    def test_bad_input_not_disclosed(self):
        good = self.export()
        for key, value in [('members.key',os.urandom(32)),('saves.key',os.urandom(32)),
                           ('../private.json',b'private'),('sand-used/0003.json',b'{}'),
                           ('saves.sqlite-wal',b'private'), ('members.sqlite',b'x'*8192),
                           ('sand-used/0001.json',b'{}'),('station.json',b'private')]:
            with self.assertRaises(ValueError) as err:
                state.validate({**good,key:value}, self.tmp)
            self.assertNotIn('private',str(err.exception))
            self.assertEqual(list(self.tmp.iterdir()),[])

    def test_old_version_corruption(self):
        self.save.execute('UPDATE versions SET body=zeroblob(88) WHERE rev=1')
        self.save.commit()
        with self.assertRaises(ValueError):
            self.export()

    def test_refuse_links(self):
        f = self.root/'station.json'
        os.link(f,self.root/'extra')
        with self.assertRaises(ValueError):
            self.export()
        f.unlink()
        f.symlink_to(self.root/'extra')
        with self.assertRaises(ValueError):
            self.export()

    def test_concurrent_write(self):
        original = state._copy_one
        def write(*args):
            result = original(*args)
            if args[0].name == 'members.sqlite-wal':
                self.member.execute('INSERT INTO awards VALUES(?)', ('1'*12,))
                self.member.commit()
            return result
        with patch.object(state, '_copy_one', write), self.assertRaises(ValueError):
            self.export()
        self.assertEqual(list(self.tmp.iterdir()),[])
        self.assertEqual(state.validate(self.export(), self.tmp)['awards'],1)


if __name__ == '__main__':
    unittest.main()
