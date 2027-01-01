"""Cross-device regression using isolated temporary shelves and synthetic labels."""
import hashlib
import os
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
        self.config=dict(links=secrets.token_hex(32),users=[
            hashlib.sha256(self.code.encode()).hexdigest(), secrets.token_hex(32)])
        self.lib=reader.Library(temp.name,self.config,engine)
    def upload(self,*books,sources=(),rev=-1):
        return self.lib.mobile(1,dict(revision=rev,state=dict(books=list(books),sources=list(sources))))
    def page(self):
        v=self.lib.session(1)
        return {k:v[k] for k in ('state','revision')}
    def switches(self,flags,prior=None,rev=-1,uid=1,rules=()):
        return self.lib.mobile(uid,dict(revision=rev,state=dict(books=[],sources=list(rules),
            sourceFlags=flags,priorFlags=prior or {})))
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
        self.assertEqual(len(self.lib.session(2)['sources']),len(engine.sources()))
        self.assertEqual(len(self.lib.session(1)['sources']),len(engine.sources())+1)
        self.assertEqual(self.lib.add_rules(1,dict(rules=[example()]))['added'],0)
        doc={'1.json':self.lib.load(1)}
        key=vault.cipher(secrets.token_bytes(32))
        name,raw=vault.seal(doc,key,1820000000000000)
        self.assertEqual(vault.unseal(name,raw,key),doc)
    def test_mixed_source_ids_survive_backup_and_empty_phone(self):
        rule=example()
        origins={1:cross.BASE[1],64:cross.BASE[64],74:engine.import_rule(rule)['url'],1001:cross.BASE[1001]}
        books=[novel(sid,origin=url+'/',url=url+'/test/'+str(sid),position=sid,
                     bookmarks=[dict(chapter=1,position=sid,note='书签'+str(sid),updated=sid)])
               for sid,url in origins.items()]
        first=self.upload(*books,sources=[rule])
        self.assertEqual(first['skipped'],0)
        self.assertEqual(self.upload(*books,sources=[rule]),first)
        self.switches({origins[1001]:False,origins[74]:False},rules=[rule])
        state=self.page()['state']
        self.assertEqual({b['source']:b['position'] for b in state['shelf']},{sid:sid for sid in origins})
        self.assertCountEqual(state['settings']['hiddenSources'],[74,1001])
        doc={'1.json':self.lib.load(1)}
        key=vault.cipher(secrets.token_bytes(32))
        name,raw=vault.seal(doc,key,1820000000000000)
        decoded=vault.unseal(name,raw,key)
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder).resolve()
            self.assertEqual(vault.restore(decoded,root,os.getuid(),os.getgid()),1)
            restored=reader.Library(root,self.config,engine)
            self.assertEqual(restored.session(1),self.lib.session(1))
            reply=restored.mobile(1,dict(revision=-1,state=dict(books=[],sources=[])))
            self.assertEqual(reply['books'],first['books'])
            self.assertEqual({b['position']:b['origin'] for b in reply['books']},origins)
            for b in reply['books']:
                self.assertEqual(b['bookmarks'][0]['note'],'书签'+str(b['position']))
            self.assertFalse(reply['sources'][0]['enabled'])
            self.assertEqual(restored.session(2)['state']['shelf'],[])
            # Restoring an older backup must not roll back a later web edit.
            state['settings']['hiddenSources']=[]
            restored.save(1,dict(revision=reply['revision'],state=state))
            self.assertEqual(vault.restore(decoded,root,os.getuid(),os.getgid()),0)
            self.assertEqual(restored.session(1)['state'],state)
        for unknown in (75,1000):
            decoded['1.json']['state']['shelf'][0]['source']=unknown
            with self.assertRaises(vault.Invalid):
                vault.validate(decoded)
    def test_stale_switches_merge_per_source_and_reject_old_web_save(self):
        rule=example()
        preset,new,personal=cross.BASE[1],cross.BASE[1001],engine.import_rule(rule)['url']
        initial={preset:True,new:False,personal:False}
        phone=self.switches(initial,rules=[rule])
        self.assertEqual(phone['sourceFlags'],initial)
        browser=self.page()
        browser['state']['settings']['hiddenSources']=[]
        rev=self.lib.save(1,browser)['revision']
        stale=self.switches(initial,initial,phone['revision'],rules=[rule])
        self.assertEqual(stale['revision'],rev)
        self.assertEqual(stale['sourceFlags'],{preset:True,new:True,personal:True})
        self.assertTrue(stale['sources'][0]['enabled'])
        old=self.page()
        updated=self.switches({**initial,preset:False},initial,phone['revision'],rules=[rule])
        self.assertEqual(updated['sourceFlags'],{preset:False,new:True,personal:True})
        self.assertEqual(self.page()['state']['settings']['hiddenSources'],[1])
        with self.assertRaises(reader.Error) as fail:
            self.lib.save(1,old)
        self.assertEqual(fail.exception.status,409)
        # An old app without the field and a fresh install with default-on
        # settings must both respect an explicit opt-out from the web.
        self.assertNotIn('sourceFlags',self.upload())
        fresh=self.switches({preset:True})
        self.assertEqual(fresh['sourceFlags'],{preset:False})
        self.assertEqual(fresh['revision'],updated['revision'])
        self.assertEqual(self.switches({preset:True},fresh['sourceFlags'],fresh['revision'])['sourceFlags'],
                         {preset:True})
    def test_switches_require_approved_rules_and_stay_account_local(self):
        rule=example()
        personal=engine.import_rule(rule)['url']
        flags={cross.BASE[1001]:False,personal:False}
        self.assertEqual(self.switches(flags,rules=[rule])['sourceFlags'],flags)
        self.assertEqual(self.lib.session(2)['state']['settings'],{})
        other=self.switches({url:True for url in flags},uid=2,rules=[rule])
        self.assertTrue(other['sources'][0]['enabled'])
        self.assertEqual(other['sourceFlags'],{url:True for url in flags})
        for mismatch in ([],[example(ruleContent=dict(content='#other@text'))],
                         [example(header='{"Cookie":"sample"}')]):
            bad=self.switches({personal:True,cross.BASE[64]:False,cross.BASE[1]:0,
                               'https://unrecognized.example.org':False},flags,rules=mismatch)
            self.assertEqual(bad['sourceFlags'],{})
            self.assertFalse(bad['sources'][0]['enabled'])
        self.assertCountEqual(self.page()['state']['settings']['hiddenSources'],[74,1001])
        self.assertEqual(self.lib.session(2)['state']['settings'],{})
        # Even when both users have the very same rule and numeric id, shelf
        # links issued to one reader must not be reusable on the other shelf.
        self.upload(novel(origin=personal,url=personal+'/test/1'))
        with self.assertRaises(reader.Error) as fail:
            self.lib.save(2,dict(revision=other['revision'],state=self.page()['state']))
        self.assertEqual(fail.exception.status,403)
        self.assertEqual(self.lib.session(2)['state']['shelf'],[])
    def test_roles(self):
        _,token=self.lib.open_session(self.code,'127.0.0.1',native=True)
        self.assertEqual(self.lib.auth(token,native=True),1)
        with self.assertRaises(reader.Error):self.lib.auth(token)
        self.lib.auth(token,native=True,close=True)
        with self.assertRaises(reader.Error):self.lib.auth(token,native=True)
    def test_paid_discovery_and_old_shelf(self):
        self.assertTrue({4,26,46,55,56,65,66,70,73}.issubset(cross.RETIRED))
        for sid in cross.RETIRED:
            with self.assertRaises(reader.Error) as err:self.lib.request(1,'search',dict(source=sid,key='雾色'))
            self.assertEqual(err.exception.status,410)
        base=cross.BASE[64]
        old=self.upload(novel(origin=base,url=base+'/test/1'))
        self.assertEqual(old['books'][0]['origin'],base)

if __name__=='__main__':unittest.main()
