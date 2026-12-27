"""Run with Python Playwright and Chromium. All network requests use fixtures."""
import tempfile
import shutil
from pathlib import Path
from urllib.parse import urlparse
import time
import sys
import json
from playwright.sync_api import sync_playwright, expect

ASSETS = Path(__file__).resolve().parents[1]/'server/admin/public'
ORIGIN = 'https://admin.invalid'
GENERATE = '生成换机码'
REGENERATE = '重新生成换机码'
REVOKE = '作废'
SMOKE = '--login' in sys.argv

def stamp():
    return time.time_ns() // 1000000

class Fake:
    def __init__(self):
        self.signed = False
        self.users = [dict(id=str(n+1)*12, name=name, device=n==0, avatar=None,
                          online=n==1, last=stamp()-60000, synced=stamp()-60000,
                          build=159 if n==0 else None, inviteExpires=0)
                      for n,name in enumerate(['本地绑定号','本地待配对'])]
        self.invites = []
        self.requests = []
        self.codes = []
        self.errors = []
        self.reads = 0
        self.conflict = False
        self.next_ttl = 600000
    def route(self,route):
        req = route.request
        url = urlparse(req.url)
        self.requests.append((req.url,req.post_data))
        if (url.scheme,url.netloc) != ('https','admin.invalid'):
            self.errors.append("Unrecognized host")
            return route.abort()
        files = {'/admin/':'index.html','/admin/console.js':'console.js','/admin/console.css':'console.css'}
        if req.method=='GET' and url.path in files:
            return route.fulfill(path=ASSETS/files[url.path],headers={'cache-control':'no-store'})
        if req.method=='GET' and url.path=='/favicon.ico':
            return route.fulfill(status=204)
        if not (req.method=='POST' and url.path.startswith('/admin/api/') and
                req.headers.get('x-zhichi-admin')=='1' and not url.query):
            self.errors.append(f'Unexpected request {req.method} {url.path}')
            return route.abort()
        action=url.path.removeprefix('/admin/api/')
        data=req.post_data_json
        def ok(**fields):
            route.fulfill(json={'ok':True,'now':stamp(),**fields}, headers={'cache-control':'no-store'})
        if action=='login' and data=={'username':'local-test','password':'mock-only'}:
            self.signed=True
            return ok()
        if not self.signed:
            return route.fulfill(status=401,json={'ok':False})
        if action=='status':
            return ok(peers=0,rooms=[],day=0,previews=0,uptime=123,rss=45,storage=dict(free=1111,total=4444))
        if action=='users':
            for u in self.users:
                if u['inviteExpires']<=stamp(): u['inviteExpires']=0
            self.reads+=1
            return ok(users=self.users)
        if action=='invite':
            self.invites.append(data)
            user=next((u for u in self.users if u['id']==data.get('user')),None)
            if user and (self.conflict or user['inviteExpires']!=data.get('expectedExpires')):
                self.conflict=False
                return route.fulfill(status=400,json={'ok':False,'message':'测试状态已变化，请刷新。'})
            if user and data.get('confirm') is True and data.get('first') is (not user['device']):
                if data.get('revoke') is True:
                    user['inviteExpires']=0
                    return route.fulfill(json={'ok':True,'revoked':True})
                code='ZZZZFAKEXY'+str(42+len(self.codes))
                self.codes.append(code)
                user['inviteExpires']=stamp()+self.next_ttl
                self.next_ttl=600000
                return ok(code=code,expires=user['inviteExpires'])
        if action=='logout':
            self.signed=False
            return ok()
        self.errors.append('Unexpected API: '+action)
        route.fulfill(status=400,json={'ok':False,'message':'Unexpected request'})

def run(browser,width,height):
    ctx=browser.new_context(viewport=dict(width=width,height=height), is_mobile=width<500,
                            has_touch=width<500, service_workers='block',locale='zh-CN')
    fake=Fake()
    ctx.route('**/*',fake.route)
    page=ctx.new_page()
    page.set_default_timeout(4500)
    page.on('pageerror',lambda e: fake.errors.append(str(e)))
    l=page.locator
    users=l('#profiles .member')
    dialog=l('#confirm')
    confirm=l('#approve')
    dismiss=l('#cancel')
    codes=l('#rewards')
    def click(item):
        if width<500: item.tap()
        else: item.click()
    def no_leak(closed=False):
        state=page.evaluate('JSON.stringify([location.href,localStorage,sessionStorage,document.cookie,history.state])')
        if closed:
            expect(codes).to_have_value('')
            expect(codes).to_be_hidden()
            state+=page.evaluate('document.documentElement.outerHTML')
        for code in fake.codes:
            assert code not in state and code not in json.dumps(fake.requests), 'code leaked outside transient result'
        assert not fake.errors,fake.errors
    def fit(item):
        expect(item).to_be_visible()
        box=item.bounding_box()
        assert box and box['width']>0 and box['x']>=-1 and box['x']+box['width']<=width+1,(width,box)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'page overflow'
    def done():
        expect(dialog).to_be_hidden()
        no_leak(True)
    def open_dialog(i,label):
        b=users.nth(i).get_by_role('button',name=label,exact=True)
        fit(b)
        n=len(fake.invites)
        click(b)
        expect(dialog).to_be_visible()
        expect(l('#recipient')).to_contain_text(fake.users[i]['id'])
        expect(codes).to_be_hidden()
        fit(confirm)
        fit(dismiss)
        assert len(fake.invites)==n
    def issue(i,renew=False,conflict=False):
        u=fake.users[i]
        pre=u['inviteExpires']
        open_dialog(i,REGENERATE if renew else GENERATE)
        n=len(fake.invites)
        fake.conflict=conflict
        click(confirm)
        if conflict:
            expect(l('#problem')).to_contain_text('测试状态已变化')
            expect(codes).to_be_hidden()
            click(dismiss)
            done()
            return
        expect(codes).to_be_visible()
        assert len(fake.invites)==n+1 and not fake.invites[n].get('revoke') and all(fake.invites[n].get(k)==v for k,v in dict(user=u['id'],first=not u['device'],confirm=True,expectedExpires=pre).items()),fake.invites[n:]
        expect(codes).to_have_value(fake.codes[-1])
        fit(codes)
        if not i and not renew: page.screenshot(path=TMP/f'code-{width}.png',animations='disabled')
        no_leak()
        assert codes.evaluate('el=>el.scrollWidth<=el.clientWidth+1'), 'code overflow'
        click(dismiss)
        done()
        fit(users.nth(i).get_by_role('button',name=REGENERATE,exact=True))
        fit(users.nth(i).get_by_role('button',name=REVOKE,exact=True))
    def expiry(i):
        open_dialog(i,GENERATE)
        fake.next_ttl=2000
        click(confirm)
        expect(codes).to_be_visible()
        expect(codes).to_have_value(fake.codes[-1])
        expect(codes).to_have_value('',timeout=4500)
        no_leak(True)
        if dialog.is_visible(): click(dismiss)
        done()
    def revoke(i):
        u=fake.users[i]
        pre=u['inviteExpires']
        assert pre>stamp()
        open_dialog(i,REVOKE)
        n=len(fake.invites)
        click(confirm)
        done()
        assert len(fake.invites)==n+1
        post=fake.invites[-1]
        assert all(post.get(k)==v for k,v in dict(user=u['id'],confirm=True,expectedExpires=pre,revoke=True).items()),post
        fit(users.nth(i).get_by_role('button',name=GENERATE,exact=True))
        expect(users.nth(i).get_by_role('button',name=REVOKE,exact=True)).to_have_count(0)
    try:
        page.goto(ORIGIN+'/admin/')
        expect(l('#login button')).to_be_enabled()
        expect(users).to_have_count(0)
        l('[name=username]').fill('local-test')
        l('[name=password]').fill('mock-only')
        click(l('#login button'))
        expect(users).to_have_count(2)
        click(l('nav a[href="#members"]'))
        no_leak(True)
        print(width,'login and mock user list OK',flush=True)
        if SMOKE: return
        expect(users.get_by_role('button',name=GENERATE,exact=True)).to_have_count(2)
        l('#members').screenshot(path=TMP/f'initial-{width}.png',animations='disabled')
        open_dialog(0,GENERATE)
        page.screenshot(path=TMP/f'confirm-{width}.png',animations='disabled')
        click(dismiss)
        done()
        assert not fake.invites
        for i in (0,1):
            issue(i)
        print(width,'both issue contracts and close/clear OK',flush=True)
        l('#members').screenshot(path=TMP/f'members-{width}.png', animations='disabled')
        page.reload()
        expect(users.get_by_role('button',name=REGENERATE,exact=True)).to_have_count(2)
        no_leak(True)
        issue(0,renew=True)
        revoke(1)
        revoke(0)
        issue(1,conflict=True)
        expiry(1)
        click(l('#logout'))
        expect(l('#login')).to_be_visible()
        expect(users).to_have_count(0)
        no_leak(True)
        print(width,'reload/renew/revoke/conflict/expiry/logout OK,',len(fake.invites),'invite requests',flush=True)
    except Exception:
        print('Failure markers',width, fake.errors, fake.invites, l('#problem').text_content(timeout=500))
        page.screenshot(path=TMP/f'failure-{width}.png')
        raise
    finally:
        ctx.close()

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as out, sync_playwright() as p:
        TMP=Path(out)
        browser=p.chromium.launch(headless=True, executable_path=shutil.which('chromium'),args=[
            '--host-resolver-rules=MAP * ~NOTFOUND','--no-proxy-server','--disable-background-networking',
            '--disable-component-update','--disable-gpu','--disable-dev-shm-usage','--no-pings','--disable-sync'])
        try:
            for dims in [(360,800),(1440,990)]:
                run(browser,*dims)
        finally:
            browser.close()
