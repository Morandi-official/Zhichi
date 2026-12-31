"""Reproduce delayed dispatch without lengthening the actual two-tap window."""
from pathlib import Path
import mimetypes,os,sys,time,zipfile
from playwright.sync_api import sync_playwright

root='https://appassets.androidplatform.net/ui/christmas/'
src=Path(__file__).resolve().parents[1]/'web/christmas'
archive=zipfile.ZipFile(sys.argv[1]) if len(sys.argv)>1 else None
def supply(route):
    file=route.request.url[len(root):]
    if not route.request.url.startswith(root) or file!=Path(file).name:return route.abort()
    data=archive.read('assets/christmas/'+file) if archive else (src/file).read_bytes()
    return route.fulfill(body=data,content_type=mimetypes.guess_type(file)[0])
with sync_playwright() as t:
    b=t.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),
        args=['--no-sandbox','--disable-webgl','--disable-dev-shm-usage'])
    p=b.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
    p.route('**/*',supply)
    p.goto(root+'index.html')
    p.evaluate("""()=>{
     starScene.setClock(()=>1788300000000);window.taps=[];
     document.querySelector('#ny-world').addEventListener('pointerup',
       e=>taps.push([e.timeStamp,performance.now()]),true);
    }""")
    c=p.context.new_cdp_session(p)
    def tap(stamp):
        for ev,at in [('touchStart',stamp-.032),('touchEnd',stamp)]:
            c.send('Input.dispatchTouchEvent',{'type':ev,'timestamp':at,'touchPoints':
                 [{'id':1,'x':160,'y':300}] if ev=='touchStart' else []})
    p.wait_for_timeout(1150)
    start=time.time()-.74
    tap(start)
    p.wait_for_timeout(409)
    tap(start+.264)
    dt,observed=p.evaluate('taps[1].map((v,i)=>v-taps[0][i])')
    print('Two input events %.1fms apart, handlers %.1fms apart'%(dt,observed),flush=True)
    assert 262<dt<266 and observed>380
    assert p.evaluate('starScene.camera()[3]')==2.1
    p.locator('#ny-reset').tap()
    start+=.850
    tap(start);tap(start+.415)
    assert p.evaluate('starScene.camera()[3]')==1
    print('PASS double tap during slow frame, distinct taps delivered together')
    b.close()
