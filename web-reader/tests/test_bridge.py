"""Cross-device regression using isolated temporary shelves and synthetic labels."""
import hashlib
from pathlib import Path
import secrets
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import cross, engine, reader
from backup import reader_backup as vault
from engine.tests.test_custom import example

def novel(n=1, **values):
    base = cross.BASE[1]
    b=dict(name='涌潮纪事'+str(n),url=base+'/test/'+str(n),origin=base,author='样本',
           chapter=17,position=627,title='第十八章',updated=1234,bookmarks=[])
    return dict(b,**values)

class Bridge(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.code=secrets.token_hex(8).upper()
        self.lib=reader.Library(temp.name,dict(links=secrets.token_hex(32),users=[
            hashlib.sha256(self.code.encode()).hexdigest(), secrets.token_hex(32)]),engine)
    def upload(self,*books,sources=(),rev=-1):
        return self.lib.mobile(1,dict(revision=rev,state=dict(books=list(books),sources=list(sources))))
    def page(self):
        v=self.lib.session(1)
        return {k:v[k] for k in ('state','revision')}
    def test_empty_never_replaces(self):
        j=self.page()
        self.assertEqual(self.upload()['revision'],0)
        r=self.upload(novel())
        self.assertEqual(r,self.upload())
        with self.assertRaises(reader.Error) as fail:self.lib.save(1,j)
        self.assertEqual(fail.exception.status,409)
        with self.assertRaises(reader.Error):self.lib.save(1,dict(j,revision=r['revision']))
        r=self.upload(novel(2))
        self.assertEqual(len(r['books']),2)
        self.assertEqual(self.lib.session(2)['state']['shelf'],[])
        self.assertTrue(self.lib.mobile(1,dict(revision=r['revision'],probe=True))['unchanged'])
    def test_old_read_position_and_fresh_unread(self):
        empty=novel(chapter=0,title='第一章',position=0,updated=9999)
        self.upload(empty)
        self.assertEqual(self.upload(novel())['books'][0]['position'],627)
        self.assertEqual(self.upload(empty)['books'][0]['position'],627)
        self.assertEqual(self.upload(novel(chapter=4,position=72,updated=3500))['books'][0]['chapter'],4)
        p=self.page()
        p['state']['shelf'][0].update(chapter=5,position=1104,updated=4500)
        self.lib.save(1,p)
        self.assertEqual(self.upload(novel())['books'][0]['position'],1104)
    def test_notes_and_concurrent_edits(self):
        mark=dict(chapter=16,position=19,note='本机',updated=72)
        book=novel(bookmarks=[mark])
        r=self.upload(book)
        p=self.page()
        p['state']['shelf'][0]['bookmarks'][0]['note']='网页'
        self.lib.save(1,p)
        r=self.upload(book,rev=r['revision'])
        self.assertEqual(r['books'][0]['bookmarks'][0]['note'],'网页')
        mark['note']='第二次批注'
        r=self.upload(book,rev=r['revision'])
        self.assertEqual(r['books'][0]['bookmarks'][0]['note'],'第二次批注')
        book['bookmarks'].append(dict(mark,position=250,note='同毫秒'))
        r=self.upload(book,rev=r['revision'])
        self.assertEqual([m['position'] for m in r['books'][0]['bookmarks']],[19,250])
        self.assertEqual(len(self.upload(book)['books'][0]['bookmarks']),2)
    def test_private_rules_and_backup(self):
        bad=example(header='{"Cookie":"sample"}')
        r=self.upload(novel(),sources=[None,example(),bad,example(jsLib='unsafe')])
        self.assertEqual(r['skipped'],3)
        self.assertEqual(len(r['sources']),1)
        self.assertEqual(len(self.lib.session(2)['sources']),73)
        self.assertEqual(len(self.lib.session(1)['sources']),74)
        self.assertEqual(self.lib.add_rules(1,dict(rules=[example()]))['added'],0)
        doc={'1.json':self.lib.load(1)}
        key=vault.cipher(secrets.token_bytes(32))
        name,raw=vault.seal(doc,key,1820000000000000)
        self.assertEqual(vault.unseal(name,raw,key),doc)
    def test_roles(self):
        _,token=self.lib.open_session(self.code,'127.0.0.1',native=True)
        self.assertEqual(self.lib.auth(token,native=True),1)
        with self.assertRaises(reader.Error):self.lib.auth(token)
        self.lib.auth(token,native=True,close=True)
        with self.assertRaises(reader.Error):self.lib.auth(token,native=True)
    def test_paid_discovery_and_old_shelf(self):
        self.assertEqual(len(cross.RETIRED),11)
        for sid in cross.RETIRED:
            with self.assertRaises(reader.Error) as err:self.lib.request(1,'search',dict(source=sid,key='雾色'))
            self.assertEqual(err.exception.status,410)
        base=cross.BASE[64]
        old=self.upload(novel(origin=base,url=base+'/test/1'))
        self.assertEqual(old['books'][0]['origin'],base)

if __name__=='__main__':unittest.main()
