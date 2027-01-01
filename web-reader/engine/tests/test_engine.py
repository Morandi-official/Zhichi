"""No network, proxy, real user data or downloaded fiction required."""
from concurrent.futures import ThreadPoolExecutor
import io
import gzip
import socket
import time
import unittest
from unittest.mock import patch, MagicMock
from urllib.parse import urlsplit, parse_qs

import engine
from engine import parser, transport as tr

SITE='https://m.jjwxc.net'
HOST='m.jjwxc.net'
BOOK=SITE+'/book2/42'
FREE=BOOK+'/1'


class TestTransport(unittest.TestCase):
    def test_fixed_sources_only(self):
        src = engine.sources()
        self.assertEqual([s['id']for s in src],list(range(1,74))+list(range(1001,1001+len(src)-73)))
        self.assertEqual(src[55]['host'],HOST)
        for s in src:
            rule,hosts=engine._rule(s['id'])
            url,body,_=tr.search_request(rule,'春风')
            tr.checked(hosts,url)
            self.assertTrue(url.startswith('https://'))
        for value in (-1,0,74,573,574,1000,True,56.0,'56',None):
            self.assertRaises(engine.SourceError,engine.search,value,'春风')

    def test_keyword_is_data(self):
        for key in ('',None,'\t','\x00','..','春'*101):
            self.assertRaises(engine.SourceError,engine.search,56,key)
        url,_,_=tr.search_request(engine._RULES[56],'春风')
        self.assertEqual(url,SITE+'/search?kw=%B4%BA%B7%E7&t=1')
        text='a/b?x=1&z=2%3A#q'
        url,_,_=tr.search_request(engine._RULES[56],text)
        self.assertEqual(parse_qs(urlsplit(url).query),{'kw':[text],'t':['1']})
        url,body,_=tr.search_request(engine._RULES[3],text)
        self.assertEqual(parse_qs(body.decode()),{'s':[text],'type':['articlename']})
        url,_,_=tr.search_request(engine._RULES[57],text)
        self.assertEqual(urlsplit(url).path.count('/'),2)

    def test_only_declared_https_hosts(self):
        for target in ['https://user@'+HOST+'/foo','https://'+HOST+'@127.0.0.1',
                       'https://'+HOST+'.example.com','file:///etc/hosts','data:,abc',
                       'http://'+HOST,'https://127.0.0.1','https://[::1]/',
                       SITE+':22/abc',SITE+'/a\\b',SITE+'/x%0d%0ay',SITE+'/%2e%2e/x',
                       SITE+'/vip/42',SITE+'/account/index',SITE+'/%6cogin',
                       SITE+'/book?token=123',SITE+'/book\r\nX-Test:a',
                       'https://www.ihuaben.com/book/1','https://example.org']:
            with self.subTest(target=target),patch.object(tr,'_request') as call:
                self.assertRaises(engine.SourceError,engine.chapter,56,target)
                call.assert_not_called()
        self.assertEqual(tr.checked({HOST},'/book2/42#x',SITE),BOOK)

    def test_block_redirects_before_following(self):
        for target in ('https://169.254.169.254/','//example.org/','/login/','/vip/42/1'):
            with patch.object(tr,'_request',return_value=(302,{'Location':target},b'')) as call:
                self.assertRaises(engine.SourceError,engine.search,56,'春风')
                self.assertEqual(call.call_count,1)

    def test_reject_any_private_target(self):
        for value in ('0.0.0.0','169.254.169.254','100.64.0.1','10.0.0.1','127.0.0.1',
                      '192.168.1.1','172.16.0.1','255.255.255.255','224.0.0.1','fc00::a',
                      '::1','::ffff:127.0.0.1','2002:7f00:1::','64:ff9b::7f00:1','ff02::1'):
            self.assertFalse(tr._public(value))
        mixed=[(socket.AF_INET,socket.SOCK_STREAM,6,'',(ip,443))for ip in ('8.8.8.8','127.0.0.1')]
        with patch.object(socket,'getaddrinfo',return_value=mixed),patch.object(socket,'socket') as sock:
            self.assertRaises(engine.SourceError,engine.search,56,'春风')
            sock.assert_not_called()

    def test_pinned_connect_tls_and_http_headers(self):
        ip='8.8.8.8'
        addr=[(socket.AF_INET,socket.SOCK_STREAM,6,'',(ip,443))]
        raw,stream=MagicMock(),MagicMock()
        stream.__enter__.return_value=stream
        stream.makefile.return_value=io.BytesIO(b'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 2\r\n\r\nok')
        with patch.object(socket,'getaddrinfo',return_value=addr) as dns, \
             patch.object(socket,'socket') as sock,patch.object(tr._TLS,'wrap_socket',return_value=stream)as tls:
            sock.return_value.__enter__.return_value=raw
            html,base=tr.fetch({HOST},BOOK,time.monotonic()+3)
            self.assertEqual((html,base),('ok',BOOK))
            dns.assert_called_once_with(HOST,443,type=socket.SOCK_STREAM)
            raw.connect.assert_called_once_with((ip,443))
            tls.assert_called_once_with(raw,server_hostname=HOST)
            self.assertIn(b'Host: m.jjwxc.net',stream.sendall.call_args[0][0])
            self.assertNotIn(b'Cookie:',stream.sendall.call_args[0][0])

    def test_compressed_pages_are_bounded_and_checked(self):
        page='<html>在线书目</html>'
        blob=gzip.compress(page.encode())
        def fetch(data,encoding='gzip'):
            reply=(200,{'Content-Type':'text/html','Content-Encoding':encoding},data)
            with patch.object(tr,'_request',return_value=reply):
                return tr.fetch({HOST},BOOK,time.monotonic()+3)[0]
        self.assertEqual(fetch(blob,'GZip'),page)
        self.assertEqual(fetch(gzip.compress(b'A'*tr.MAX_PAGE)),'A'*tr.MAX_PAGE)
        for bad in (blob[:-1],blob+b'!',blob+blob,blob[:-8]+bytes(8),b'damaged',
                    gzip.compress(b'A'*(tr.MAX_PAGE+1)),gzip.compress('<title>请先登录</title>'.encode())):
            self.assertRaises(engine.SourceError,fetch,bad)
        self.assertRaises(engine.SourceError,fetch,blob,'br')

    def test_reject_large_binary_paywall_and_bad_loop(self):
        for reply in [(200,{},b'A'*(tr.MAX_PAGE+1)),(200,{'Content-Type':'image/jpeg'},b'image'),
                      (200,{},'<title>请先登录</title>'.encode()),(429,{},b''),(302,{'Location':BOOK},b'')]:
            with patch.object(tr,'_request',return_value=reply) as call:
                self.assertRaises(engine.SourceError,engine.toc,56,BOOK)
                self.assertLessEqual(call.call_count,4)


class TestParser(unittest.TestCase):
    def test_all_pinned_expressions_parse(self):
        fixture='<html><h2><span>Book</span><a href="/book">Title</a></h2><p>hello</p></html>'
        for rule in engine._RULES.values():
            for action in ('search','toc_url','toc','content'):
                with self.subTest(rule=rule['bookSourceName'],action=action):
                    parser.evaluate(rule,fixture,action,time.monotonic()+4)

    def test_search_to_unlocked_text(self):
        def fake(url,body,deadline):
            data={
             SITE+'/search?kw=%B4%BA%B7%E7&t=1':
               '<li><a href="/book2/42">春风</a><a href="/wapauthor/9">作者</a></li>',
             BOOK:'<a href="?whole=1">全部</a>',
             BOOK+'?whole=1':'''<div id=chapter_list_box>
                 <a href="/book2/42/1">开场</a><a class="lock" href="/book2/42/2">锁</a>
                 <a href="/vip/42/3">付费</a><a href="/book2/42/1">重复</a></div>''',
             FREE:'<ul class=content_ul><li>清风<br>晴空<script>alert(1)</script></li></ul>'}
            return 200,{},data[url].encode()
        with patch.object(tr,'_request',side_effect=fake):
            books=engine.search(56,'春风')
            self.assertEqual(books,[{'url':BOOK,'name':'春风','author':'作者'}])
            chapters=engine.toc(56,books[0]['url'])
            self.assertEqual(chapters,[{'name':'开场','url':FREE}])
            self.assertEqual(engine.chapter(56,chapters[0]['url']),'清风\n晴空')

    def test_page_join_and_next_chapter_boundary(self):
        base='https://www.kanshuw.com'
        pages={base+'/1.html':b'<article>alpha</article><a id=next href="/1_2.html">next</a>',
               base+'/1_2.html':b'<article>beta</article><a id=next href="/2.html">next</a>'}
        with patch.object(tr,'_request',side_effect=lambda u,*_: (200,{},pages[u])) as call:
            self.assertEqual(engine.chapter(67,base+'/1.html'),'alpha\nbeta')
            self.assertEqual(call.call_count,2)

    def test_fallback_ad_is_not_chapter(self):
        markup='<ul class=content_ul><li>网站已经不更新最新章节，请下载客户端</li></ul>'
        with patch.object(tr,'_request',return_value=(200,{},markup.encode())):
            self.assertRaises(engine.SourceError,engine.chapter,56,FREE)

    def test_parallel_requests_and_recover_after_timeout(self):
        rule=engine._RULES[56]
        def read(i):
            text='<ul class=content_ul><li>line-'+str(i)+'</li></ul>'
            return parser.evaluate(rule,text,'content',time.monotonic()+5)['text']
        with ThreadPoolExecutor(4)as executor:
            self.assertEqual(list(executor.map(read,range(16))),['line-'+str(i)for i in range(16)])
        self.assertRaises(engine.SourceError,parser.evaluate,rule,'markup','toc',time.monotonic()-1)
        self.assertEqual(read(42),'line-42')
