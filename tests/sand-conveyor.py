"""Real touch and canvas regression for the compatibility game's conveyor.

Run with python3 -I tests/sand-conveyor.py lab/assets/sand after packing the
game. Requires Playwright for Python and Chromium. All requests are served
in memory from this source tree and a local asset directory. No device,
signing materials, external server, media playback, or user data are needed.
The capture clock is manually stepped for deterministic geometry checks.
"""
import argparse
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
parser=argparse.ArgumentParser()
parser.add_argument('assets',type=Path)
parser.add_argument('--chromium',default=shutil.which('chromium'))
parser.add_argument('--built',action='store_true',help='Use packaged scripts instead of current working tree')
args=parser.parse_args()
assets=args.assets.resolve(strict=True)
public=assets if args.built else Path(__file__).resolve().parents[1]/'web'/'sand'
def response(route):
 p=urlparse(route.request.url)
 assert p.hostname=='sandbox.test'
 child=Path(p.path.lstrip('/'))
 assert '..' not in child.parts
 source=public/child
 if not source.is_file(): source=assets/child
 if source.is_file() and source.suffix not in ('.wav','.ogg'):route.fulfill(path=str(source))
 else:route.fulfill(status=404,body='')
init='''
 window.AudioContext=undefined;let q=[],now=0;
 window.requestAnimationFrame=f=>{q.push(f);return q.length}
 window.advance=(n=1,hz=60)=>{while(n-->0){
  now+=1000/hz;const fs=q;q=[];
  for(const f of fs)f(now)
 }}
 const album=JSON.stringify({won:Array.from({length:STAGE-1},(_,i)=>i+1),music:false,sound:false})
 if(!localStorage.getItem('duo_sand_world'))
  localStorage.setItem('duo_sand_world',JSON.stringify({album}))
 const p=CanvasRenderingContext2D.prototype,draw=p.drawImage;
 const records=window.metrics={checks:0,failures:0,frames:0,pts:0,pots:0};
 let track=0;
 p.drawImage=function(o,...args){
  if(this.canvas.id==='GameCanvas'){
   if(o.width===750&&o.height===230){
    track=args[1]+108;records.frames++;
   }
   if(o.width===208&&o.height===232){
    ++records.pots
    const x=args[0]+args[2]/2;
    const y=args[1]+args[3]/2;
    const edge=x<180?0:x>570?660:-1;
    // Read actual pixels at the instant a moving sprite is painted. Comparing
    // adjacent frames would include the scrolling arrows and changing UI.
    if(window.watch&&edge>=0&&Math.abs(y-track)<40){
     const capture=()=>new Uint32Array(this.getImageData(edge,track-108,90,152).data.buffer);
     const before=capture();const result=draw.call(this,o,...args);
     const after=capture();records.checks++;
     if(before.some((v,i)=>after[i]!==v))records.failures++;
     return result;
    }
   }
  }
  return draw.call(this,o,...args)
 }
 const fill=p.fillText;
 p.fillText=function(s,x,y,...args){
  if(this.canvas.id==='GameCanvas'&&x===386)records.pts=Number(s);
  return fill.call(this,s,x,y,...args)
 };
'''
def scene(browser,w,h,stage,hz):
 p=browser.new_page(viewport={'width':w,'height':h},is_mobile=True,has_touch=True)
 p.route('**/*',response)
 errors=[]
 p.on('pageerror',lambda msg:errors.append(msg))
 p.add_init_script(script=init.replace('STAGE',str(stage)))
 p.goto('https://sandbox.test/runtime.html#world')
 p.wait_for_function('window.sandControl?.ready',polling=100,timeout=30000)
 def tick(n=1):p.evaluate('([n,hz])=>advance(n,hz)',[n,hz])
 def tap(key):
  where=p.evaluate('''key=>{const q=document.querySelector("canvas");const r=q.getBoundingClientRect(),h=JSON.parse(q.dataset.hits),a=h[key];return !a?null:[r.left+a[0]*r.width/q.width,r.top+a[1]*r.height/q.height]}''',key)
  assert where,key
  p.touchscreen.tap(*where); tick()
 tick(4);tap('continue')
 p.wait_for_function("hz=>{advance(1,hz);return GameCanvas.dataset.panel===''}",arg=hz,polling=50)
 tick(4)
 start=p.evaluate('GameCanvas.dataset.stage')
 assert start==str(stage)
 tap('pot0')
 tick(round(.6*hz))
 p.evaluate('window.watch=true')
 tick(round(2.3*hz))
 # Reuse the browser pause API; the gate should not animate while held.
 p.evaluate('sandControl.hold(true)')
 metrics=p.evaluate('metrics')
 tick(15)
 assert p.evaluate('metrics')==metrics
 p.evaluate('sandControl.hold(false)')
 tick(round(4.8*hz))
 m=p.evaluate('metrics');m.update(width=w,height=h,stage=stage,hz=hz)
 assert m['checks']>16 and m['frames']>140 and m['pts']>0 and not errors,(m,errors)
 print(m,flush=True)
 if hz==60 and stage==1:
  # Continue the same game through a real win. Reopen the isolated page
  # and verify the saved chapter and reward, without bypassing the UI.
  p.evaluate('window.watch=false')
  for col in [1,2,3]:
   tap('pot'+str(col))
  p.evaluate("advance(960,30)")
  assert p.evaluate("GameCanvas.dataset.status")== 'win'
  p.reload()
  p.wait_for_function('window.sandControl?.ready',polling=100,timeout=30000)
  tick(4)
  saved=p.evaluate("JSON.parse(localStorage.getItem('album'))")
  assert saved['won']==[1] and saved['stage']==2 and saved['coins']==5300
  assert p.evaluate("GameCanvas.dataset.stage")=='2' and not errors,errors
  print('Web compatibility: tutorial cleared through touch, chapter 2 and 5300 coins after reload',flush=True)
 p.close();return m
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=args.chromium,args=['--disable-gpu','--mute-audio','--disable-dev-shm-usage'])
 data=[]
 try:
  for profile in [(390,844,1,60),(432,956,1,120),(848,1200,2003,30)]:
   data.append(scene(browser,*profile))
 finally:
  browser.close()
 assert all(m['failures']==0 for m in data),data
 # 7.7 seconds of running game plus a few UI and touch frames. At 120 Hz
 # the game must not paint stale states between the 60 Hz simulation steps.
 assert all(abs(m['frames']-min(60,m['hz'])*7.7)<18 for m in data),data
