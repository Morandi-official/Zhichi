"""Inspect the three New Year paintings from source or an APK.

Run with --shader to exercise the exact WebGL passes even on SwiftShader
(by withholding the optional renderer-name extension). This mode verifies
pixels and state only. It is not a physical GPU benchmark.
"""
import mimetypes
import os
import sys
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

origin='https://appassets.androidplatform.net/ui/christmas/'
src=Path(__file__).resolve().parents[1]/'web/christmas'
apk=next((zipfile.ZipFile(x) for x in sys.argv[1:] if x.endswith('.apk')),None)
shader='--shader' in sys.argv
errors=[]

def respond(route):
    file=route.request.url[len(origin):]
    if not route.request.url.startswith(origin) or file!=Path(file).name:
        return route.abort()
    data=apk.read('assets/christmas/'+file) if apk else (src/file).read_bytes()
    return route.fulfill(body=data, content_type=mimetypes.guess_type(file)[0])

with sync_playwright() as t:
    browser=t.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),
      args=['--no-sandbox','--disable-background-networking','--disable-dev-shm-usage',
            '--enable-unsafe-swiftshader','--use-angle=swiftshader'] if shader else
           ['--no-sandbox','--disable-background-networking','--disable-webgl'])
    p=browser.new_page(viewport={'width':420,'height':880},has_touch=True,is_mobile=True,device_scale_factor=2)
    p.route('**/*',respond)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(35000)
    if shader:
        p.add_init_script("""const glProto=WebGL2RenderingContext.prototype, ext=glProto.getExtension;
        glProto.getExtension=function(name){
          if(name==='WEBGL_debug_renderer_info')return null;
          return ext.call(this,name)
        }""")
    p.goto(origin+'index.html', wait_until='load')
    p.evaluate("""()=>{
      window.hd=document.querySelector('#ny-hd');window.visitors=document.querySelector('#ny-visitors');
      window.sky=document.querySelector('#ny-sky');starScene.setClock(()=>1788300000000)
    }""")
    def factor(n):
        if shader:
            p.wait_for_function("n=>hd.dataset.factor===String(n)&&Number(getComputedStyle(hd).opacity)>.97",arg=n)
        else:
            assert p.evaluate("getComputedStyle(hd).opacity==='0' && !hd.dataset.factor")
    def people(sc):
        p.wait_for_function('window.visitors && visitors.style.visibility==="visible"')
        painted=p.evaluate("""()=>{
          const a=visitors.getContext('2d').getImageData(0,0,visitors.width,visitors.height).data;
          return a.some((v,i)=>i%4===3&&v>180)
        }""")
        assert painted,sc
    for i in range(3):
        p.locator(f'[data-ny="{i}"]').tap()
        p.wait_for_function('i=>starScene.camera()[0]===i',arg=i)
        people(i)
        factor(2)
        assert p.evaluate("sky.width===840 && sky.height===1760")
        p.evaluate("""()=>{
          const b=visitors.getBoundingClientRect();
          const x=b.x+b.width/2,y=b.y+b.height/2;
          const dx=Math.round(x),dy=Math.round(y);
          window.before={x:dx+4*(x-dx),y:dy+4*(y-dy)};
          document.querySelector('#ny-world').dispatchEvent(new WheelEvent('wheel',{clientX:dx,clientY:dy,deltaY:-2400}))
        }""")
        p.wait_for_function("starScene.camera()[3]===4")
        factor(4)
        people(i)
        assert p.evaluate("""()=>{
          const b=visitors.getBoundingClientRect();
          return Math.hypot(b.x+b.width/2-before.x,b.y+b.height/2-before.y)<.2 &&
           sky.width===840&&sky.height===1760&&sky.getBoundingClientRect().width===420
        }""")
        p.locator('#ny-reset').tap()
        p.wait_for_function("starScene.camera()[3]===1")
        factor(2)
        print("PASS",i,"shader" if shader else "fallback","4x, anchor, reset",flush=True)
    if shader:
        p.evaluate("""()=>{
          window.loss=hd.getContext('webgl2').getExtension('WEBGL_lose_context');
          loss.loseContext()
        }""")
        p.wait_for_function('!hd.dataset.factor')
        p.locator('[data-ny="1"]').tap()
        p.wait_for_function("starScene.camera()[0]===1")
        p.evaluate('loss.restoreContext()')
        factor(2)
        assert p.evaluate("document.querySelector('.ny-current').src.endsWith('moon.webp')")
        print("PASS context restored after switching scenes")
    assert not errors,errors
    browser.close()
