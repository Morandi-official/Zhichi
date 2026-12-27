# Load a real nested frame with production-equivalent allowlist and clocks.
import sys,mimetypes
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
apk=ZipFile(sys.argv[1]);seen=set()
home='https://appassets.androidplatform.net/ui/'
tree=home+'christmas/'
def serve(route):
    u=route.request.url
    if u==home:
        return route.fulfill(status=200,content_type='text/html',body='<!DOCTYPE html><meta name="viewport" content="width=device-width"><style>*{margin:0;border:0}</style><iframe width="100%" height="100%" style="position:absolute" src="christmas/index.html"></iframe>')
    if not u.startswith(tree):return route.abort()
    path=u[len(tree):]
    if '/' in path:return route.abort()
    h={}
    if path=='index.html':
        h['X-Frame-Options']='SAMEORIGIN'
        h['Content-Security-Policy']=f"default-src 'none'; base-uri 'none'; frame-ancestors 'self'; object-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; script-src {tree}; style-src {tree} 'unsafe-inline'; font-src {tree} data:; img-src {tree} data: blob:; connect-src blob:"
    seen.add(path)
    route.fulfill(body=apk.read('assets/christmas/'+path),content_type=mimetypes.guess_type(path)[0],headers=h)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
    c=b.new_context(viewport={'width':412,'height':915},is_mobile=True,has_touch=True)
    page=c.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(e.message[:80]))
    page.set_default_timeout(125000)
    page.route('**/*',serve)
    def load():
        page.goto(home)
        return page.frame(url=tree+'index.html')
    f=load()
    assert f and {'post.js','sleigh.js','stationery.js'}.issubset(seen)
    f.wait_for_selector('#postmark:visible')
    assert f.evaluate('!post.open()&&localStorage.duo_winter_post_0==="1"')
    f.locator('#postmark').tap()
    f.wait_for_selector('#letter[open]')
    f.locator('#keep').tap()
    f.wait_for_selector('#post[data-mode=hung] #postmark:visible')
    assert f.evaluate('localStorage.duo_winter_post_0==="2"&&!post.open()')
    print('PASS real clock and touch with Android in-frame policies',flush=True)
    saved=c.storage_state()
    c.close()
    c=b.new_context(viewport={'width':1010,'height':714},has_touch=True,storage_state=saved)
    page=c.new_page()
    page.on('pageerror',lambda e:errors.append(e.message[:80]))
    page.set_default_timeout(125000);page.route('**/*',serve)
    f=load()
    f.wait_for_selector('#post[data-mode=hung] #postmark:visible')
    assert f.evaluate('post.clock()===-1&&!post.open()&&document.querySelector("#post canvas").hidden')
    f.locator('#postmark').tap()
    assert f.evaluate('post.open()&&starScene.dismissLayer()&&!post.open()')
    assert not errors, errors
    print('PASS restored tablet, stored envelope only, tap to read, back to stow')
    b.close()
