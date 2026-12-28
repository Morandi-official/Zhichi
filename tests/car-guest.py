"""Exercise MusicRoom with the production CallView and local test pixels.
Run from the repository root with the rtc-frame.py prerequisites installed.
All network requests stay in the synthetic browser context.
"""
from pathlib import Path
import io
from PIL import Image
from playwright.sync_api import sync_playwright
import os

# Reuse the offline origin and synthetic camera from the RTC clipping suite.
source = Path('tests/rtc-frame.py').read_text()
fixture = {}
exec(compile(source[:source.index('with sync_playwright()')], 'tests/rtc-frame.py', 'exec'), fixture)

init = """async()=>{
 const {MusicRoom,wrap}=await import('./car-room.js');
 const sid='cb'.repeat(16),image=document.createElement('canvas');
 const mock={sid,linked:true,granted:true,pair:true,owner:false,
   musicVisible:false,session:()=>null,cinema:{clock:{at:t=>t}},music:{cmd:()=>true}};
 for (const id of ['sharedSurface','sharedShield']){
   const e=document.createElement('div');e.id=id;document.body.append(e);
 }
 const room=new MusicRoom(mock,sid);
 window.showMusic=async (w,h)=>{
   image.width=w;image.height=h;
   const ctx=image.getContext('2d');
   ctx.fillStyle='#df4120';ctx.fillRect(0,0,w,h);
   let bytes=new Uint8Array(await (await new Promise(r=>image.toBlob(r,'image/jpeg',.86))).arrayBuffer());
   room.accept({music:1},performance.now());room.frame(wrap(sid,bytes).buffer);
   await room.image.decode();
   room.frame(wrap('fa'.repeat(16),bytes).buffer);
   if(!room.image.complete||room.image.naturalWidth!==w||room.image.naturalHeight!==h)
     throw Error('stale frame or unexpected geometry');
   if(document.elementFromPoint(innerWidth/2,innerHeight/2)?.id!=='sharedShield')
     throw Error('unexpected input passthrough');
 };
 window.stopMusic=()=>{
   mock.granted=false;room.receive(performance.now());
   if(room.url||document.getElementById('musicView'))throw Error('stale overlay');
   mock.granted=true
 };
}"""
with sync_playwright() as pl:
    browser=pl.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),headless=True,
        args=['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND'])
    try:
        page=browser.new_page()
        page.route('**/*',fixture['serve'])
        page.goto(fixture['origin'])
        page.evaluate(fixture['boot'])
        page.evaluate(init)
        count=0
        for w,h in [(360,800),(800,360),(1080,764),(764,1080),(700,700)]:
            page.set_viewport_size({'width':w,'height':h})
            for x,y in [(1152,534),(534,1152),(1152,816)]:
                bounds=page.evaluate('()=>test("mini")')
                page.evaluate('([x,y])=>showMusic(x,y)',[x,y])
                shot=Image.open(io.BytesIO(page.screenshot())).convert('RGB')
                r,g,b=shot.getpixel((w//2,h//2))
                assert r>190 and g<90 and b<65,(w,h,r,g,b)
                box=bounds['r']
                cam=shot.crop((box['left'],box['top'],box['right'],box['bottom']))
                assert sum(1 for r,g,b in getattr(cam,"get_flattened_data",cam.getdata)() if g>180 and r<100 and b<100)>400,'missing camera'
                assert page.evaluate("()=>getComputedStyle(document.querySelector('#musicView img')).objectFit")=='contain'
                count+=1
                page.evaluate("stopMusic()")
        page.evaluate("clean()")
        print('PASS',count,'guest JPEG display, rotation, call above music, shield, stale frame rejection and revocation')
    finally:
        browser.close()
