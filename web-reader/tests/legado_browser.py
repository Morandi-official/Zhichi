"""Cross-client regression for the packaged Legado UI through a real local HTTPS gateway.

Build ../legado-web/dist first or override READER_FRONTEND for a separate build.
From web-reader run python3 -B tests/legado_browser.py with Playwright installed.
Only the book provider and phone are simulated. All API round trips go through
gateway.mjs, reader-proxy.mjs, the Python HTTP service and a fresh Library.
"""
from contextlib import contextmanager
import base64
import hashlib
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('READER_FRONTEND',str(ROOT.parent/'legado-web/dist'))
sys.path[:0] = [str(ROOT), str(ROOT/'tests')]
from browser import browser
from playwright.sync_api import expect, sync_playwright
import cross, engine, reader, serve
from engine.tests.test_custom import example

ORIGIN = cross.BASE[1]
CUSTOM = 'https://books.example.org'
OLD = '雨中来信'
FOUND = '山间书房'
MARK = '这里值得重读'
AUTHOR = '合成作者'
COUNT = 72


class Fiction:
    SourceError = engine.SourceError
    sources = staticmethod(engine.sources)

    @staticmethod
    def search(source, key, **options):
        assert source not in cross.RETIRED
        base = options['custom']['bookSourceUrl'] if 74<=source<=573 else cross.BASE[source]
        return [dict(name=key,author=AUTHOR,url=base+'/mock/found')]

    @staticmethod
    def toc(source, url, **options):
        assert engine.validate_link(source,url,options.get('custom'))==url
        return [dict(name=f'第{i}章 山居',url=f'{url}/{i}')for i in range(1,COUNT+1)]

    @staticmethod
    def chapter(source, url, **options):
        assert engine.validate_link(source,url,options.get('custom'))==url
        label=url.rsplit('/',1)[1]
        return '\n'.join(f'第{label}章，第{n}段。山间有一座小小的书房，窗外有风吹过。'
                         +('<b data-fake="x">合成测试</b>' if n==5 else '')
                         for n in range(1,96))


class Android:
    """Emulate only the native HTTPS protocol, without sharing browser cookies."""
    def __init__(self, origin, ca, code):
        self.origin=origin
        self.ca=ssl.create_default_context(cafile=ca)
        self.token=None
        self.revision=0
        data=self.post('link',dict(code=code))
        self.token=data['token']
        self.user=data['user']
        assert len(self.token)==43

    def post(self,op,payload,status=200):
        c=http.client.HTTPSConnection('127.0.0.1',urlsplit(self.origin).port,timeout=6,context=self.ca)
        headers={'Origin':self.origin,'X-Reader':'1','Content-Type':'application/json'}
        if self.token:
            headers['X-Reader-Native']=self.token
        try:
            c.request('POST','/read/api/'+op,reader.pack(payload),headers)
            r=c.getresponse()
            value=json.loads(r.read())
            assert r.status==status,(op,r.status,value.get('error'))
            assert not r.getheader('Set-Cookie') and r.getheader('Cache-Control')=='no-store'
            return value
        finally:
            c.close()

    def sync(self,books=(),sources=()):
        value=self.post('sync',dict(revision=self.revision,state=dict(books=books,sources=sources)))
        assert value['user']==self.user and value['revision']>=self.revision
        self.revision=value['revision']
        return value

    def seed(self):
        old=int(time.time()*1000)-30000
        self.saved=dict(origin=ORIGIN,url=ORIGIN+'/mock/native',name=OLD,author=AUTHOR,
                        chapter=7,title='第8章 山居',position=675,total=COUNT,updated=old,
                        bookmarks=[dict(chapter=7,title='第8章 山居',position=350,
                                        note=MARK,excerpt='山间有一座小小的书房',updated=old-1000)])
        wrong=[dict(self.saved,url=url)for url in ('https://other.example.org/b',
                                                  ORIGIN+'/login',ORIGIN+'/mock?sign=x')]
        active=example(bookSourceUrl=CUSTOM)
        archived=example(bookSourceName='只存档',bookSourceUrl='https://archive.example.org',
                         ruleContent={'content':'$.books'})
        invalid=example(bookSourceUrl='https://ignored.example.org',jsLib='unused')
        value=self.sync([self.saved,*wrong],[active,archived,invalid])
        assert len(value['books'])==1 and value['books'][0]['position']==675
        assert value['skipped']==4 and len(value['sources'])==1
        assert value['sources'][0]['bookSourceUrl']==CUSTOM
        assert self.post('sync',dict(probe=True,revision=self.revision))['unchanged']
        assert self.sync([self.saved])['skipped']==0

    def disconnect(self):
        self.post('unlink',{})
        self.post('sync',dict(probe=True,revision=self.revision),status=401)


@contextmanager
def stack():
    with tempfile.TemporaryDirectory() as directory:
        root=Path(directory)
        keys=[secrets.token_hex(8).upper()for _ in range(2)]
        config=dict(users=[hashlib.sha256(k.encode()).hexdigest()for k in keys],
                    links=secrets.token_hex(32))
        lib=reader.Library(root,config,Fiction())
        subprocess.run(['openssl','req','-newkey','rsa:2048','-x509','-nodes','-days','1',
                        '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1',
                        '-keyout',str(root/'web.key'),'-out',str(root/'web.pem')],
                       check=True,stderr=subprocess.DEVNULL)
        with socket.socket() as s:
            s.bind(('127.0.0.1',0))
            port=s.getsockname()[1]
        origin=f'https://127.0.0.1:{port}'
        srv=serve.Service(0,origin,lib)
        th=threading.Thread(target=srv.serve_forever,daemon=True)
        th.start()
        env=dict(PATH=os.environ['PATH'],CREDENTIALS_DIRECTORY=directory,READER_ORIGIN=origin,
                 READER_PORT=str(srv.server_port),GATEWAY_BIND='127.0.0.1')
        try:
            with subprocess.Popen(['node','gateway.mjs'],cwd=ROOT,env=env)as gateway:
                try:
                    for _ in range(90):
                        assert gateway.poll() is None,'gateway stopped'
                        try:
                            with socket.create_connection(('127.0.0.1',port),timeout=.3):
                                break
                        except OSError:
                            time.sleep(.1)
                    else:
                        raise AssertionError('gateway did not start')
                    yield origin,str(root/'web.pem'),lib,keys
                finally:
                    gateway.terminate()
        finally:
            srv.shutdown()
            srv.server_close()
            th.join()


def wait_saved(lib,uid,page,check):
    for _ in range(90):
        state=lib.session(uid)['state']
        if check(state):
            return state
        page.wait_for_timeout(100)
    raise AssertionError(('web update missing',state))


def book(state,name=OLD):
    return next((x for x in state['shelf'] if x['name']==name),{})


def tool(page,name):
    x=page.locator('.tool-icon').filter(has_text=name).first
    if not x.is_visible():
        page.touchscreen.tap(195,401)
    expect(x).to_be_visible()
    x.click()


def expect_reading(page,index):
    expect(page.locator('.chapter-wrapper')).to_be_visible()
    expect(page.locator('.chapter .title').filter(has_text=f'第{index}章 山居').first).to_be_visible()
    text=page.locator('.paragraph-text').filter(has_text=f'第{index}章，第5段。').first
    expect(text).to_be_visible()
    expect(page.locator('[data-fake]')).to_have_count(0)
    expect(text).to_contain_text('合成测试')


def verify_shell(ctx,page,origin):
    # The gateway and Python handler must both allow the exact public asset
    # names. Cache invalidation must include the reader build, not user data.
    worker=ctx.request.get(origin+'/read/sw.js')
    assert worker.status==200 and 'javascript' in worker.headers['content-type']
    assert '__READER_REVISION__' not in worker.text() and 'skipWaiting' in worker.text()
    assert 'set-cookie' not in worker.headers and worker.headers['cache-control']=='no-cache'
    response=ctx.request.get(origin+'/read/manifest.webmanifest')
    assert response.status==200 and response.json()['display']=='standalone'
    for name in ('icon-180.png','icon-192.png','icon-512.png'):
        icon=ctx.request.get(origin+'/read/'+name)
        assert icon.status==200 and icon.body().startswith(b'\x89PNG\r\n\x1a\n')
    assert page.evaluate('window.isSecureContext')
    sw=page.evaluate('''async () => {
        if (!navigator.serviceWorker) return 'not exposed'
        const ready = navigator.serviceWorker.ready.then(reg => reg.active?.scriptURL)
        return Promise.race([ready,new Promise(resolve=>setTimeout(()=>resolve('pending'),3000))])
    }''')
    assert sw in ('not exposed',origin+'/read/sw.js'),sw
    print('  HTTPS PWA assets, worker',sw.split('/')[-1],flush=True)


def test(browser_type,uid,origin,ca,lib,keys):
    print('Start',browser_type.name,flush=True)
    native=Android(origin,ca,keys[uid-1])
    native.seed()
    assert len(lib.session(uid)['state']['shelf'])==1
    pem=subprocess.check_output(['openssl','x509','-in',ca,'-pubkey','-noout'])
    der=subprocess.check_output(['openssl','pkey','-pubin','-outform','DER'],input=pem)
    b=browser(browser_type,base64.b64encode(hashlib.sha256(der).digest()).decode('ascii'))
    try:
        ctx=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,
                          ignore_https_errors=True)
        page=ctx.new_page()
        page.set_default_timeout(8000)
        errors=[]
        requests=[]
        def response(r):
            if os.getenv('READER_DEBUG') and r.url.endswith(('/save','/import','/session')):
                print(' ',urlsplit(r.url).path,r.status,lib.session(uid)['revision'],flush=True)
            if r.status>=400 and not (r.status==401 and r.url.endswith('/session')):
                errors.append((r.status,urlsplit(r.url).path))
        def request(r):
            if r.url.endswith('/api/search'):
                data=r.post_data_json
                requests.extend(data['sources'] if 'sources' in data else [data['source']])
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('request',request)
        page.on('response',response)
        page.goto(origin+'/read/')
        verify_shell(ctx,page,origin)
        code=keys[uid-1]
        page.locator('#pass').fill(code[:8].lower()+'-'+code[8:])
        page.locator('#enter').click()
        old=page.locator('.book').filter(has_text=OLD)
        expect(old).to_have_count(1)
        expect(old).to_contain_text('第8章 山居')
        old.click()
        expect_reading(page,8)
        page.wait_for_function('''() => {
            const p=[...document.querySelectorAll('[data-chapterpos]')].reverse()
                .find(el=>Number(el.dataset.chapterpos)<=675)
            const r=p?.getBoundingClientRect()
            // The saved paragraph must be inside the visible leaf, not
            // a fragment of the wrapped chapter in an adjacent column.
            return !!r && r.bottom>0 && r.top<innerHeight && r.left>=0 && r.right<=innerWidth
        }''')
        print('  native link, sync, shelf, read and character offset',flush=True)
        tool(page,'目录')
        chapter=page.locator('.cata-wrapper .cata-text').filter(has_text='第10章 山居')
        expect(chapter.first).to_be_visible()
        chapter.first.click()
        expect_reading(page,10)
        tool(page,'下一章')
        expect_reading(page,11)
        state=wait_saved(lib,uid,page,lambda s:book(s).get('chapter')==10)
        updated=native.sync([native.saved])
        phone=next(x for x in updated['books'] if x['name']==OLD)
        assert phone['chapter']==10 and phone['title']=='第11章 山居'
        assert phone['bookmarks'][0]['note']==MARK
        print('  chapter selection, next, web-to-native sync',flush=True)
        tool(page,'书签')
        dialog=page.locator('.el-dialog:visible')
        expect(dialog).to_contain_text(MARK)
        dialog.locator('input').fill('网页的批注')
        dialog.get_by_text('添加书签',exact=True).click()
        expect(dialog).to_contain_text('网页的批注')
        dialog.locator('.el-dialog__headerbtn').click()
        expect(dialog).to_have_count(0)
        wait_saved(lib,uid,page,lambda s:len(book(s).get('bookmarks',[]))==2)
        updated=native.sync([native.saved])
        assert {m['note']for m in updated['books'][0]['bookmarks']}=={MARK,'网页的批注'}
        tool(page,'设置')
        panel=page.locator('.settings-wrapper:visible')
        expect(panel).to_be_visible()
        size=panel.locator('.font-size .lang')
        initial=size.inner_text()
        panel.locator('.font-size .more').click()
        expect(size).not_to_have_text(initial)
        panel.locator('.settings-title button').click()
        expect(panel).not_to_be_visible()
        tool(page,'书架')
        expect(old).to_have_count(1)
        expect(old).to_contain_text('第11章 山居')
        page.reload()
        expect(old).to_contain_text('第11章 山居')
        remote=dict(native.saved,chapter=13,title='第14章 山居',position=540,
                    updated=int(time.time()*1000))
        update=native.sync([remote])
        assert update['books'][0]['chapter']==13
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(old).to_contain_text('第14章 山居')
        old.click()
        expect_reading(page,14)
        page.set_viewport_size({'width':844,'height':390})
        expect_reading(page,14)
        page.set_viewport_size({'width':390,'height':844})
        expect_reading(page,14)
        tool(page,'书架')
        expect(old).to_contain_text('第14章 山居')
        print('  bookmark roundtrip, rotate and foreground pull',flush=True)
        # A single submission should exhaust the complete enabled catalogue,
        # including web-capable personal providers and newly allocated IDs.
        snapshot=lib.session(uid)
        hidden=set(snapshot['state']['settings'].get('hiddenSources',[]))
        active={s['id'] for s in snapshot['sources'] if not s.get('retired')
                and s.get('enabled',True) and s.get('web',True) and s['id'] not in hidden}
        assert len(active)>18 and any(i>=1001 for i in active)
        assert any(74<=i<=573 for i in active)
        requests.clear()
        field=page.locator('.search-input input').first
        field.fill('浮空之城')
        field.press('Enter')
        expect(page.locator('.book').filter(has_text='浮空之城').first).to_be_visible()
        expect(page.locator('.book').filter(has_text='浮空之城')).to_have_count(len(active),timeout=25000)
        expect(page.get_by_text('搜索更多书源',exact=True)).to_have_count(0)
        assert sorted(requests)==sorted(active) and not active.intersection(cross.RETIRED)
        print('  automatic search through',len(active),'enabled book providers',flush=True)
        field.fill('')
        expect(old).to_have_count(1)
        page.locator('#sources').click()
        dialog=page.locator('.el-dialog:visible')
        expect(dialog).to_contain_text('桥下书屋')
        expect(dialog).not_to_contain_text('m.jjwxc.net')
        expect(dialog.locator('button').filter(has_text='只存档')).to_be_disabled()
        page.locator('#import').click()
        page.locator('#rules').fill('wrong JSON')
        page.locator('#apply').click()
        expect(dialog).to_contain_text('有效的 JSON')
        web_rule=example(bookSourceName='晚风小站',bookSourceUrl='https://read.example.org')
        page.locator('#rules').fill(json.dumps(web_rule,ensure_ascii=False))
        page.locator('#apply').click()
        expect(dialog).to_contain_text('晚风小站')
        dialog.locator('button').filter(has_text='晚风小站').click()
        expect(dialog).to_have_count(0)
        field=page.locator('.search-input input').first
        requests.clear()
        field.fill(FOUND)
        field.press('Enter')
        result=page.locator('.book').filter(has_text=FOUND).first
        expect(result).to_be_visible()
        assert len(requests)==1 and 74<=requests[0]<=573 and requests[0] not in cross.RETIRED
        result.click()
        expect_reading(page,1)
        tool(page,'书架')
        page.locator('.el-message-box .el-button--primary').click()
        wait_saved(lib,uid,page,lambda s:bool(book(s,FOUND)))
        expect(old).to_have_count(1)
        result=native.sync([native.saved])
        assert any(x['name']==FOUND and x['origin']=='https://read.example.org' for x in result['books'])
        assert {s['bookSourceName'] for s in result['sources']}=={'桥下书屋','晚风小站'}
        print('  settings, reload, search, new book synced',flush=True)
        # Logout first clears Vue state, then navigates. Wait for the
        # unauthenticated session of the new document before another reload.
        with page.expect_response(lambda r:r.url.endswith('/api/session') and r.status==401):
            page.locator('#logout').click()
        expect(page.locator('#enter')).to_be_visible()
        page.reload()
        expect(page.locator('#pass')).to_be_visible()
        native.disconnect()
        assert not errors,errors
        print('PASS',browser_type.name,flush=True)
    except Exception:
        print('Unexpected errors',errors,flush=True)
        print('Visible text',page.locator('body').inner_text()[:180],flush=True)
        if os.getenv('READER_DEBUG'):
            page.screenshot(path=os.path.join(os.environ['READER_DEBUG'],browser_type.name+'-failure.png'))
        raise
    finally:
        b.close()


def main():
    with stack() as runtime:
        if os.getenv('READER_API_ONLY'):
            origin,ca,lib,keys=runtime
            for uid,key in enumerate(keys,1):
                phone=Android(origin,ca,key)
                phone.seed()
                assert len(lib.session(uid)['state']['shelf'])==1
                phone.disconnect()
            print('PASS HTTPS native link/sync/unlink filters and isolated shelves')
            return
        with sync_playwright() as p:
            for uid,bt in enumerate([p.webkit,p.chromium],1):
                if os.getenv('READER_BROWSER') in (None,bt.name):
                    test(bt,uid,*runtime)


if __name__=='__main__':
    main()
