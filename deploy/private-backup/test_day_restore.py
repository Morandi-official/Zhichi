import gzip
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag
sys.path.insert(0,str(Path(__file__).resolve().parent))
import restore_day as r


class OfflineDay(unittest.TestCase):
    def setUp(self):
        d=tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.base=Path(d.name).resolve()
        self.restored=self.base/'restored'
        self.restored.mkdir()
        self.key=os.urandom(32)
        (self.restored/'day.key').write_bytes(self.key)
        self.uid='1'*32
        self.body=os.urandom(512)
        (self.base/'media').mkdir()
        self.media='media/'+self.uid+'.bin'
        self.write(self.media,self.body)
        c=sqlite3.connect(self.base/'journal.sqlite')
        for table in ['links','days','moment_posts','moment_comments','voucher_awards']:
            c.execute('create table '+table+'(uid integer)')
        c.execute('create table moment_media(id text,size int,ready int)')
        c.execute('insert into moment_media values(?,?,1)',(self.uid,len(self.body)))
        c.commit()
        c.close()
        self.write('journal-0000000000000001-abcdef0123456789.bin',gzip.compress((self.base/'journal.sqlite').read_bytes()))

    def write(self,name,body):
        iv=os.urandom(12)
        b=AESGCM(self.key).encrypt(iv,body,('zhichi-days/1/'+name).encode())
        (self.base/name).write_bytes(b'ZCD1'+iv+b[-16:]+b[:-16])

    def test_recovery(self):
        self.assertEqual(r.export(self.base,self.restored)['exported'],1)
        self.assertEqual((self.restored/'daily-export/media'/self.uid).read_bytes(),self.body)
        with self.assertRaises(ValueError):
            r.export(self.base,self.restored)

    def test_damage(self):
        file=self.base/self.media
        b=file.read_bytes()
        file.write_bytes(b[:-1]+bytes([1^b[-1]]))
        with self.assertRaises(InvalidTag):
            r.export(self.base,self.restored)
        self.assertFalse((self.restored/'daily-export').exists())

    def test_latest_only(self):
        (self.base/'journal-0000000000000002-abcdef0123456789.bin').write_bytes(b'x')
        with self.assertRaises(ValueError):
            r.export(self.base,self.restored)
        self.assertFalse((self.restored/'daily-export').exists())


if __name__=='__main__':
    unittest.main()
