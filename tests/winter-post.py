"""Exercise the real bundled or source scene, standalone, without any servers."""
import mimetypes,os,sys
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright

src=Path(__file__).resolve().parents[1]/'web/christmas'
apk=ZipFile(sys.argv[1]) if len(sys.argv)>1 else None
url='https://appassets.androidplatform.net/assets/christmas/'
def respond(route):
    if not route.request.url.startswith(url):return route.abort()
    name=route.request.url[len(url):]
    if '/' in name or '..' in name:return route.abort()
    body=apk.read('assets/christmas/'+name) if apk else (src/name).read_bytes()
    route.fulfill(body=body,content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream')

with sync_playwright() as w:
    b=w.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),
                        args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
    page=b.new_page(viewport={'width':390,'height':844},has_touch=True)
    page.route('**/*',respond)
    page.set_default_timeout(70000)
    issues=[]
    page.on('pageerror',lambda e:issues.append(e.message))
    # Keep rendering the real scene. Advance the flight in controlled steps so
    # a throttled software GPU cannot skip the handoff/replay assertions.
    page.add_init_script('''window.draws=0;window.requestAnimationFrame=fn=>{if(fn.name==='tick')return 0;return setTimeout(()=>fn(performance.now()),16)}''')
    def load():
        page.goto(url+'index.html')
        page.locator('#ny-history').click()
        page.locator('#ny-xmas').click()
        page.wait_for_function("!starScene.year()")
        page.evaluate('''()=>{const flight=drawSleigh;window.drawSleigh=(c,t,...args)=>{
          if(t>0&&t<1)draws++;flight(c,t,...args)};}''')
    def step(n):
        page.evaluate('n=>{for(let i=0;i<n;i++)post.update(100)}',n)
    def shot(name):
        if os.getenv('WINTER_PROOF'):
            page.wait_for_timeout(900)
            page.screenshot(path=str(Path(os.environ['WINTER_PROOF'])/(name+'.png')))
    def touch(q):
        page.wait_for_timeout(850 if q=='#postmark' else 50)
        bounds=page.locator(q).bounding_box()
        assert bounds,q
        page.touchscreen.tap(bounds['x']+bounds['width']/2,bounds['y']+bounds['height']/2)
    def folded():
        assert page.locator('#post[data-mode=hung] #postmark').is_visible()
        assert not page.locator('#letter').is_visible()
    load()
    for i,(width,height) in enumerate([(390,844),(844,390),(904,638)]):
        if i:
            page.set_viewport_size({'width':width,'height':height})
            page.evaluate('i=>{themeChange(i);tick(performance.now())}',i)
        step(31)
        assert page.locator('#post canvas').is_visible()
        assert not page.locator('#postmark').is_visible()
        shot('flight'+str(i))
        step(33)
        assert not page.locator('#post canvas').is_visible()
        assert not page.locator('#letter').is_visible()
        assert page.locator('#postmark').is_visible()
        if not i:
            load();step(1)
            assert page.evaluate('draws===0&&!letter.open&&postmark.hidden===false')
        touch('#postmark')
        page.locator('#letter[open]').wait_for()
        text=page.locator('#letter blockquote').inner_text()
        assert ['How do I love thee','Shall I compare thee','my dreams'][i] in text
        rows=page.locator('#letter blockquote>div')
        assert rows.count()==[2,2,3][i]
        assert page.locator('#letter cite').inner_text() and page.locator('#verso small').inner_text()
        assert rows.evaluate_all('''lines=>lines.every(line=>{
             const box=line.getBoundingClientRect()
             return ['en','zh-CN'].every(lang=>{
                const t=line.querySelector('span[lang="'+lang+'"]')
                if(!t||!t.innerText.trim())return false
                const range=new Range;range.selectNodeContents(t)
                const r=range.getBoundingClientRect()
                return r.left>=box.left-1&&r.right<=box.right+1&&r.height<=parseFloat(getComputedStyle(t).lineHeight)+2
             })
        })''')
        shot('letter'+str(i))
        assert page.evaluate('letter.scrollWidth<=letter.clientWidth&&keep.getBoundingClientRect().bottom<=innerHeight+1')
        touch('#keep')
        folded();shot('hung'+str(i))
        assert page.evaluate('i=>localStorage.getItem("duo_winter_post_"+i)',i)=='2'
        touch('#postmark')
        assert page.evaluate('letter.open&&starScene.dismissLayer()')
        folded()
    load()
    for i in range(3):
        page.evaluate('i=>{themeChange(i);post.update(1);starScene.role("guest");post.follow(i,600);post.update(10)}',i)
        folded()
        assert page.evaluate('draws===0')
        page.evaluate('()=>{starScene.role("solo");reveal(true);post.update(50)}')
        assert not page.locator('#postmark').is_visible()
        page.evaluate('()=>{reveal(false);post.update(50)}')
        folded()
    assert not issues,issues
    b.close()
print('PASS winter post: 3 deliveries, touch, stow, reload, reread, guest, sky, no replay')
