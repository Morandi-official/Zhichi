"""Touch to decoded-canvas test. Use a 30 Hz colour stage in place of a SWF.
Run from a source tree, or pass paths to two source roots to compare builds.
This deliberately excludes a real radio, server, display and game simulation.
"""
from pathlib import Path
from os import environ
import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

# Real child renderer boundary, keyboard dispatch, local controls, VP8 encoder,
# decoder, desynchronized canvas and MessageChannel delivery, with an
# unambiguous black/white pixel for the visible guest action.
movie = """<body><script src="bridge.js"></script><script>
const c=document.createElement('canvas');
c.width=550;c.height=400;c.tabIndex=0;c.ruffle=()=>api;
const container=document.createElement('div');
const shadow=container.attachShadow({mode:'open'});
shadow.append(c);c.id='container';container.ruffle=()=>api;
let attack=false;
for(const event of ['keydown','keyup'])c.addEventListener(event,e=>{
 if(e.code==='KeyG')attack=e.type==='keydown'
});
const api={suspend(){},async load(){
 const ctx=c.getContext('2d');
 let next=performance.now();
 function tick(t){
  requestAnimationFrame(tick);
  if(t+2<next)return;
  next=Math.max(next+1000/30,t+16);
  ctx.fillStyle=attack?'#fff':'#000';ctx.fillRect(0,0,c.width,c.height);
 }
 requestAnimationFrame(tick)
}};
RufflePlayer.newest=()=>({createPlayer:()=>container})
</script></body>"""
run = """async count=>{
 const {draw,touch,dispose}=await import('/games/flash/screen.js');
 const state={keys:[0,0],host:0};
 const {port1:a,port2:b}=new MessageChannel();
 function seat(i){
  const c=document.createElement('canvas');c.width=1280;c.height=720;
  document.body.appendChild(c);
  const ctx=c.getContext('2d',{alpha:false,desynchronized:true});
  const fx={seat:i,running:true,mem:{},rtt:.034,buzz(){},
    net:{game:'blade',round:1,prefs:{},pending:()=>0,canInput:()=>true,
      write(buf){a.postMessage(buf.buffer,[buf.buffer]);return true},
      act(m){if(i&&m)b.postMessage(m)},sync(){b.postMessage({t:'refresh'})}
    }};
  return {ctx,fx,m:fx.mem}
 }
 const host=seat(0),guest=seat(1);
 a.onmessage=e=>host.m.netInput(e.data);
 b.onmessage=e=>guest.m.downlink.receive(e.data);
 let pending=null,visible=false,frames=0;
 const samples=[],ctx=guest.ctx,paint=ctx.drawImage;
 ctx.drawImage=function(img,...args){
  paint.call(this,img,...args);
  if(!(img instanceof VideoFrame))return;
  frames++;
  if(!pending)return;
  const now=performance.now(),bright=this.getImageData(640,360,1,1).data[0]>128;
  if(bright===pending.next){
   visible=bright;samples.push(now-pending.at);pending=null
  }
 };
 let id;
 function loop(){
  id=requestAnimationFrame(loop);
  for(const side of [host,guest]){
   side.ctx.save();draw('blade',side.ctx,state,side.fx);side.ctx.restore()
  }
 }
 loop();
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 for(let n=0;frames<9&&n<120;n++)await wait(25);
 if(frames<9)throw Error('VP8 stream failed to open');
 const {x,y}=guest.m.layout.action[0];
 for(let i=0;i<count;i++){
  await wait(124+(i*37)%77);
  for(let retry=0;pending&&retry<60;retry++)await wait(20);
  if(pending)throw Error('No response to input '+i);
  pending={at:performance.now(),next:!visible};
  guest.fx.net.act(touch('blade',state,{x,y,id:9,type:visible?'up':'down'},guest.fx))
 }
 await wait(250);
 cancelAnimationFrame(id);
 const rate=host.m.up.bitrate;
 for(const side of [host,guest])dispose(side.fx);
 samples.sort((a,b)=>a-b);
 return [samples.length,Math.round(samples[samples.length>>1]*10)/10,
         Math.round(samples[Math.ceil(.95*samples.length)-1]*10)/10,frames,rate]
}"""
def benchmark(browser,root,count):
    page=browser.new_page()
    def resolve(route):
        name=urlsplit(route.request.url).path.lstrip('/')
        if name=='flash/runtime.html':
            route.fulfill(content_type='text/html',body=movie)
        elif not name:
            route.fulfill(content_type='text/html',body='<body></body>')
        elif name.endswith('.js') and '..' not in name:
            route.fulfill(content_type='text/javascript',path=root/'web'/name)
        else:
            route.abort()
    page.route('**/*',resolve)
    page.on('pageerror',lambda error:print(error))
    page.goto('https://appassets.androidplatform.net/')
    n,p50,p95,frames,rate=page.evaluate(run,count)
    page.close()
    assert n==count,(n,count)
    print(root,'touches',n,'P50/P95 (ms)',p50,p95,'video draws',frames,'final target bit/s',rate,flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=environ.get('CHROMIUM','/usr/bin/chromium'),
        headless=True,args=['--disable-gpu-compositing','--disable-accelerated-2d-canvas','--disable-dev-shm-usage'])
    for root in sys.argv[1:] or ['.']:
        benchmark(browser,Path(root),int(environ.get('SAMPLES','40')))
    browser.close()
