"""Synthetic end-to-end backup and restore tests, no external I/O."""
import io
import os
from pathlib import Path
import sys
import unittest
import zipfile
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_state
import zhichi_vault as v


class Drive:
    def __init__(self):
        self.files={}
        self.blocked=False
        self.corrupt=False

    def get(self,name):
        b=self.files[name]
        return b[:-2] if self.corrupt else b

    def put(self,name,data):
        if self.blocked:
            raise OSError()
        if name in self.files:
            raise ValueError()
        self.files[name]=data

    def list(self):
        return set(self.files)

    def retire(self,name):
        del self.files[name]


class Restore(unittest.TestCase):
    setUp=test_state.Snapshot.setUp
    live=test_state.Snapshot.live

    def init(self):
        self.drive=Drive()
        self.key=os.urandom(32)
        self.cache=self.tmp/'receipt'
        self.run_backup()

    def run_backup(self):
        v.backup(self.root,self.tmp,self.key,lambda:self.drive,self.cache,True)

    def test_failure_and_restore(self):
        self.init()
        self.run_backup()
        self.assertEqual(len(self.drive.files),1)
        initial=self.cache.read_bytes()
        self.member.execute("UPDATE accounts SET name='other'")
        self.member.commit()
        self.drive.blocked=True
        with self.assertRaises(OSError):
            self.run_backup()
        self.assertEqual(self.cache.read_bytes(),initial)
        self.drive.blocked=False
        self.run_backup()
        self.assertEqual(len(self.drive.files),2)
        name=max(self.drive.files)
        b=self.drive.files[name]
        target=self.tmp/'restored'
        summary=v.materialize(target,name,b,self.tmp)
        self.assertEqual((target/'day.key').read_bytes(),self.key)
        self.assertEqual(summary['versions'],2)
        self.assertFalse((target/'state/performance').exists())
        with self.assertRaises(FileExistsError):
            v.materialize(target,name,b,self.tmp)
        self.drive.corrupt=True
        with self.assertRaises(ValueError):
            self.run_backup()

    def test_regression(self):
        self.init()
        self.save.execute('DELETE FROM versions')
        self.save.commit()
        with self.assertRaises(ValueError):
            self.run_backup()
        self.assertEqual(len(self.drive.files),1)

    def test_refuse_injected_files(self):
        self.init()
        name=max(self.drive.files)
        b=io.BytesIO(self.drive.files[name])
        with zipfile.ZipFile(b,'a') as z:
            z.writestr('../escape',b'bad')
        data=b.getvalue()
        with self.assertRaises(ValueError):
            v.materialize(self.tmp/'test',name[:-68]+v.digest(data)+'.zip',data,self.tmp)
        self.assertFalse((self.tmp/'escape').exists())

    def test_retention(self):
        ids=['state-%016d-%s.zip'%(i*86400000+j,'a'*64) for i in range(42) for j in range(18)]
        kept=v.retained(ids+['foo'])
        self.assertNotIn('foo',kept)
        self.assertEqual(len(kept),42)
        self.assertTrue(set(ids[-12:])<=kept)


if __name__=='__main__':
    os.umask(0o077)
    unittest.main()
