"""Import, native mirror, DNS and link boundaries. No network or user data."""
from copy import deepcopy
import json
import socket
import unittest
from unittest.mock import patch
from urllib.parse import quote

import engine
from engine import transport as tr

SID=74
HOST='https://books.example.org'
BOOK=HOST+'/b/42'
CHAPTER=BOOK+'/1'


def example(**changes):
    return dict({
        'bookSourceName':'桥下书屋',
        'bookSourceUrl':HOST.upper()+':443/',
        'enabledCookieJar':True, 'enabledExplore':True,
        'searchUrl':'/search?q={{key}}&page={{page}}',
        'ruleSearch':{'bookList':'.book','name':'a@text','bookUrl':'a@href','author':'.author@text'},
        'ruleBookInfo':{'name':'h1@text','tocUrl':'a.contents@href'},
        'ruleToc':{'chapterList':'.toc a','chapterName':'text','chapterUrl':'href'},
        'ruleContent':{'content':'#body@html'},
    },**changes)


class ImportTests(unittest.TestCase):
    def test_projection_and_digest_are_stable(self):
        raw=example(bookSourceComment='discard',header='{}',enabled=False,customOrder=55)
        original=deepcopy(raw)
        with patch.object(socket,'getaddrinfo') as dns:
            item=engine.import_rule(raw)
            dns.assert_not_called()
        self.assertEqual(raw,original)
        self.assertTrue(item['web'] and item['android'])
        self.assertEqual(item['url'],HOST)
        self.assertEqual(item['host'],'books.example.org')
        self.assertEqual(item['name'],'桥下书屋')
        self.assertEqual(len(item['digest']),64)
        self.assertEqual(item['rule']['searchUrl'],HOST+'/search?q={{key}}&page={{page}}')
        self.assertNotIn('discard',json.dumps(item))
        for k in ('enabled','customOrder','header'):
            self.assertNotIn(k,item['rule'])
        self.assertFalse(item['rule']['enabledCookieJar'])
        self.assertFalse(item['rule']['enabledExplore'])
        self.assertEqual(engine.import_rule(item['rule']),item)
        raw['bookSourceComment']='other'
        self.assertEqual(engine.import_rule(raw),item)
        raw['ruleContent']['content']='#story@html'
        self.assertNotEqual(engine.import_rule(raw)['digest'],item['digest'])

    def test_import_does_not_extend_builtins_or_override_another_source(self):
        raw=example()
        with patch.object(tr,'_request') as req:
            for sid in [1,73,574,1000,1001,True,'74',74.0,-1,0]:
                self.assertRaises(engine.SourceError,engine.search,sid,'春',custom=raw)
            self.assertRaises(engine.SourceError,engine.search,SID,'春')
            self.assertRaises(engine.SourceError,engine.validate_link,SID,BOOK)
            self.assertRaises(engine.SourceError,engine.validate_link,SID,BOOK,example(bookSourceUrl='https://other.example.org'))
            req.assert_not_called()
        for sid in (74,573):
            self.assertEqual(engine.validate_link(sid,BOOK,raw),BOOK)
        self.assertTrue(all(not (74<=s['id']<=573) for s in engine.sources()))
        self.assertGreaterEqual(len(engine.sources()),73)

    def test_unsupported_safe_selectors_are_never_executed_or_mirrored(self):
        for selector in ('//div[@id="content"]/text()','$.items[0].text','#body@html##删掉',
                         'article:matches(x+)@text','.row[data-a="##x"]@html',
                         'article:has(p):has(p):has(p)@html', 'x@x@x@x@x@x@x@html'):
            with self.subTest(selector=selector),patch.object(tr,'_request') as req:
                item=engine.import_rule(example(ruleContent={'content':selector}))
                self.assertFalse(item['android'] or item['web'])
                self.assertEqual(engine.import_rule(item['rule']),item)
                self.assertTrue(item['reason'])
                self.assertRaises(engine.SourceError,engine.chapter,SID,CHAPTER,custom=item['rule'])
                req.assert_not_called()
        item=engine.import_rule(example(ruleToc={}))
        self.assertFalse(item['web'])

    def test_constrained_post_or_extended_css_stays_web_only(self):
        for raw in [
            example(ruleBookInfo={'init':'tag.main','name':'h1@text'}),
            example(ruleToc={'chapterList':'a:not(.lock)','chapterName':'text','chapterUrl':'href'}),
            example(ruleContent={'content':'@css:article@html'}),
            example(ruleContent={'content':'.text@text||.content@html'}),
            example(searchUrl='/search, {"method":"POST", "body":"s={{key}}&type=book","charset":"GBK"}'),
        ]:
            with self.subTest(raw=raw):
                item=engine.import_rule(raw)
                self.assertTrue(item['web'])
                self.assertFalse(item['android'])
                self.assertEqual(engine.import_rule(item['rule']),item)
        url,body,charset=tr.search_request(item['rule'],'春')
        self.assertEqual((url,body,charset),(HOST+'/search',b's=%B4%BA&type=book','gbk'))

    def test_reject_unsafe_or_oversized_inputs(self):
        for field,value in [('bookSourceName','月\u202e'),('bookSourceType',1),('bookSourceType',False),
                            ('jsLib','anything'),('header','{"cookie":"x"}'),('headers',{'X-Key':'hi'}),
                            ('loginUrl','https://other.example.org'),('webView',True),('authorization','x'),
                            ('other',[None]*400),('x',{'a':{'b':{'c':{'d':{'e':{}}}}}}),
                            ('x','a'*8193),('ruleSearch','oops'),('ruleToc',{'nextTocUrl':True}),
                            ('ruleBookInfo',{'extra':{'password':'pass'}})]:
            with self.subTest(field=field):
                self.assertRaises(engine.SourceError,engine.import_rule,example(**{field:value}))
        for raw in (None,'x',[],{},42):
            self.assertRaises(engine.SourceError,engine.import_rule,raw)

    def test_scripts_or_credentials_never_stored_even_in_discarded_fields(self):
        for unsafe in ['@js:1','＜js＞1＜/js＞','{{java.get()}}','<script>0</script>',
                       'javascript:alert(1)','%40%6As%3A123','&#64;js:1','@ put:foo','data:text/plain;Hi',
                       'file:///private','blob:abc','intent:foo','Cookie: xyz','Bearer:hi','\\u003cjs>',
                       '@get:{k}', 'x@text<js>1</js>']:
            with self.subTest(unsafe=unsafe):
                self.assertRaises(engine.SourceError,engine.import_rule,example(ignored=unsafe))
                self.assertRaises(engine.SourceError,engine.import_rule,example(ruleContent={'content':unsafe}))
        item=engine.import_rule(example())
        item['rule']['ruleContent']['content']='@js:foo'
        with patch.object(tr,'_request') as req:
            self.assertRaises(engine.SourceError,engine.chapter,SID,CHAPTER,custom=item['rule'])
            req.assert_not_called()

    def test_https_exact_public_host_only(self):
        for bad in ['https://[','https://127.0.0.1','https://127.1','https://[::1]','https://[::ffff:127.1]',
                    'https://host.local','https://metadata.google.internal','https://169.254.169.254.nip.io',
                    'http://books.example.org','https://user@books.example.org','https://example.org:9000',
                    'https://example.org/admin','https://example.org?x=y','https://x.example.org#ok',
                    'https://localtest.me','https://local.abc.com','file:///tmp','/','https:/bad']:
            with self.subTest(bad=bad):
                self.assertRaises(engine.SourceError,engine.import_rule,example(bookSourceUrl=bad))

    def test_only_text_search_on_same_host(self):
        for bad in ['http://books.example.org?q={{key}}','https://other.example.org?q={{key}}',
                    'https://user@books.example.org/?q={{key}}','https:/search?q={{key}}',
                    '//books.example.org?q={{key}}','/admin?q={{key}}','/search?token=1&q={{key}}',
                    '/search?q={{key}}&page={{key}}','/search?page=1','/search?limit={{key}}',
                    '/search?q={{key}}&limit=1000','/search?q={{key}}&limit=²',
                    '/search?redirect={{key}}','/search?q={{key}}&action=delete',
                    '/search?q={{key}},{"method":"GET","method":"DELETE"}',
                    '/search?q={{key}},{"webView":true}', '/search?q={{key}},{"headers":{}}',
                    '/delete,{"method":"POST","body":"q={{key}}"}',
                    '/search,{"method":"POST","body":"url={{key}}"}',
                    '/search,{"method":"POST","body":"q={{key}}&secret=x"}',
                    '/search?q={{key}},{"charset":"utf7"}','/search?q={{key}},{"method":"PUT"}']:
            with self.subTest(bad=bad):
                self.assertRaises(engine.SourceError,engine.import_rule,example(searchUrl=bad))


class CustomRuntimeTests(unittest.TestCase):
    def test_book_url_validation(self):
        self.assertEqual(engine.validate_link(SID,HOST.upper()+':443/b/42',example()),BOOK)
        self.assertEqual(engine.validate_link(56,'https://m.jjwxc.net/book2/888'),'https://m.jjwxc.net/book2/888')
        for suffix in ['/../book','/login','/book?token=a','/book?api_key=x','/book?Signature=x',
                       '/book?url=http%3A%2F%2Fhost','/%2561dmin','/book?sid=x','/upload','/%40js%3Ahello',
                       '/%257B%257Bkey%257D%257D','/book#abc', '/book,{"body":"hi"}', '/book?redirect_uri=x']:
            with self.subTest(suffix=suffix):
                self.assertRaises(engine.SourceError,engine.validate_link,SID,HOST+suffix,example())
                self.assertRaises(engine.SourceError,engine.validate_link,56,'https://m.jjwxc.net'+suffix)

    def test_saved_host_must_still_resolve_to_public_ip_and_redirects_stay_scoped(self):
        item=engine.import_rule(example())
        addresses=[(socket.AF_INET,socket.SOCK_STREAM,6,'',(ip,443))for ip in ('8.8.8.8','10.0.0.1')]
        with patch.object(socket,'getaddrinfo',return_value=addresses),patch.object(socket,'socket') as sock:
            self.assertRaises(engine.SourceError,engine.search,SID,'桥',custom=item['rule'])
            sock.assert_not_called()
        for location in ['https://other.example.org/','https://169.254.169.254','/login','/account',
                         '/%2561dmin','/b?redirect_uri=x','/b?sign=xyz','/b?next=https://other.example.org']:
            with self.subTest(location=location),patch.object(tr,'_request',return_value=(302,{'Location':location},b'')) as req:
                self.assertRaises(engine.SourceError,engine.search,SID,'桥',custom=item['rule'])
                self.assertEqual(req.call_count,1)

    def test_end_to_end_public_chapter(self):
        pages={
          HOST+'/search?q='+quote('石桥')+'&page=1':
            '<div class=book><a href="/b/42">石桥</a><span class=author>春</span></div>'
            '<div class=book><a href="//bad.example.org/">忽略站外</a></div>',
          BOOK:'<a class=contents href="/index/42">目录</a>',
          HOST+'/index/42':'<div class=toc><a href="/b/42/1">第一章</a><a class=locked href="/b/42/2">第二章</a>'
                           '<a href="/b/42/3?sign=abc">签名页</a><a href="/vip/4">收费</a></div>',
          CHAPTER:'<article id=body>风过<br>桥下。<script>hidden</script></article>',
        }
        rule=engine.import_rule(example())['rule']
        with patch.object(tr,'_request',side_effect=lambda u,*_: (200,{},pages[u].encode())) as req:
            books=engine.search(SID,'石桥',custom=rule)
            self.assertEqual(books,[{'name':'石桥','author':'春','url':BOOK}])
            chapters=engine.toc(SID,books[0]['url'],custom=rule)
            self.assertEqual(chapters,[{'name':'第一章','url':CHAPTER}])
            self.assertEqual(engine.chapter(SID,chapters[0]['url'],custom=rule),'风过\n桥下。')
            self.assertEqual(req.call_count,4)


if __name__=='__main__':
    unittest.main()
