"""Render synthetic camera pixels through CallView, check clipping and the
actual positions dispatched to the Android overlay. No camera permission or network."""
import io, os
from pathlib import Path
from PIL import Image,ImageChops
from playwright.sync_api import sync_playwright

web=Path("web").resolve()
origin="https://call.invalid/"
def serve(route):
    url=route.request.url
    if not url.startswith(origin): return route.abort()
    path=url[len(origin):]
    if not path:
        return route.fulfill(content_type="text/html",body="""<!doctype html><meta charset=UTF-8>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<link rel=stylesheet href="style.css"><link rel=stylesheet href="calls/phone.css">
<link rel=stylesheet href="cinema.css"><body></body>""")
    f=(web/path).resolve()
    if not f.is_relative_to(web) or not f.is_file() or f.suffix not in ('.js','.css'): return route.abort()
    return route.fulfill(path=f,content_type='text/javascript' if f.suffix=='.js' else 'text/css')

boot=r"""async()=>{
 const messages=[];
 window.Duo={rtc:(id,op,data)=>{if(op==='position')messages.push(JSON.parse(data))}};
 const {CallView}=await import('./calls/view.js');
 const {AndroidRtc}=await import('./calls/android-rtc.js');
 const view=new CallView(()=>{}),s={id:"frame",phase:"talk",since:performance.now(),picture:true,relay:true,
    connected:true,front:true,camera:true,peer:{video:true},tier:0,quality:2,name:"视频测试",videoPath:"发送 · 接收\n采集 · 显示"};
 const phone={view,s,link:{},tune(){}},rtc=s.android=new AndroidRtc(phone,s);
 const paint=(c,color,w,h)=>{
    c.width=w;c.height=h;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,w,h);
 };
 const near=document.createElement('canvas'),far=document.createElement('canvas');
 paint(near,'#ff00ff',320,480);paint(far,'#00ff00',960,540);
 for(const [v,c] of [[view.me,near],[view.remote,far]]){
  v.srcObject=c.captureStream(5);v.muted=true;
  const priming=setInterval(()=>c.getContext('2d').fillRect(0,0,c.width,c.height),50);
  try{await Promise.race([v.play(),new Promise((_,fail)=>setTimeout(()=>fail(Error('video start')),5000))])}
  finally{clearInterval(priming)}
 }
 const frame=()=>new Promise(r=>requestAnimationFrame(r));
 rtc.connect();rtc.event('connected',{});
 window.test=async mode=>{
   s.mini=mode.startsWith('mini');s.playing=mode==='mini-game';s.details=mode==='details';s.relay=mode!=='large-video';
   const wide=mode!=='large';
   paint(view.canvas,'#00ff00',wide?960:320,wide?540:480);
   const root=view.root;
   root.classList.toggle('cw-browse-side',mode==='mini-browse');
   root.style.setProperty('--cw-room','150px');
   view.pos=mode==='mini-drag'?[innerWidth+160,innerHeight+160]:null;
   view.draw(s);rtc.place();
   if(mode==='details')view.shell.scrollTop=view.shell.scrollHeight;
   await frame();await frame();await frame();
   const r=view.stage.getBoundingClientRect(),c=view.shell.getBoundingClientRect(),p=view.me.getBoundingClientRect();
   const b=messages.at(-1),close=(a,d)=>Math.abs(a-d)<.5;
   if(b.vw!==innerWidth||b.vh!==innerHeight||!!b.mini!==!!s.mini||
    !close(b.x*b.vw,r.left)||!close(b.y*b.vh,r.top)||!close(b.w*b.vw,r.width)||
    !close(b.h*b.vh,r.height)||!close((b.x+b.mx)*b.vw,p.left)||!close((b.y+b.my)*b.vh,p.top))
     throw Error("native bridge drift: "+JSON.stringify({b,c,r,p}));
   if(mode==='mini-browse'&&c.width!==150)throw Error("lost browsing dock");
   if(c.left<-.2||c.top<-.2||c.right>innerWidth+.2||c.bottom>innerHeight+.2||
     view.shell.scrollWidth>view.shell.clientWidth+1||r.left<c.left-.2||r.right>c.right+.2)
     throw Error("out of bounds: "+JSON.stringify({c,r,w:view.shell.scrollWidth,cw:view.shell.clientWidth}));
   return {r,c,p,clip:[b.left*b.vw,b.top*b.vh,b.right*b.vw,b.bottom*b.vh]};
 };
 const {Cinema}=await import('./cinema.js');
 const intro=new Cinema({},()=>null,phone);
 window.actions=async()=>{
   s.mini=true;s.playing=false;s.details=false;view.draw(s);
   for(const product of [false,'xt']){
    intro.choose(product);intro.firstVisit();
    const button=intro.el.querySelector('[data-bt=local]');
    const a=button.getBoundingClientRect(),x=a.left+a.width/2,y=a.top+a.height/2;
    const r=view.shell.getBoundingClientRect();
    view.pos=[x-r.width/2,y-r.height/2];view.place();
    if(document.elementFromPoint(x,y)===button)throw Error("fixture missing overlap");
    intro.firstVisit();await frame();await frame();
    if(document.elementFromPoint(x,y)!==intro.el.querySelector('[data-bt=local]'))
      throw Error("call tile covered intro");
    intro.el.hidden=true
   }
 };
 window.clean=()=>{rtc.close();for(const v of [view.me,view.remote])v.srcObject.getTracks()[0].stop()};
}"""

def check(img,limits,layer):
    red,green,blue=img.split()
    opposite=ImageChops.lighter(red,blue) if layer=='far' else green
    source=green if layer=='far' else ImageChops.darker(red,blue)
    bounds=ImageChops.subtract(source,opposite).point(lambda x:255 if x>155 else 0).getbbox()
    assert bounds is not None,layer
    l,t,r,b=bounds
    assert l>=limits[0]-1 and t>=limits[1]-1 and r<=limits[2]+1 and b<=limits[3]+1,(layer,bounds,limits)

with sync_playwright() as pl:
    browser=pl.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),headless=True,
        args=['--disable-background-networking','--autoplay-policy=no-user-gesture-required'])
    page=browser.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
    page.route('**/*',serve)
    errors=[]
    page.on('pageerror',lambda e:errors.append(e.message))
    page.goto(origin)
    page.evaluate(boot)
    count=0
    normal=[(393,852),(852,393),(393,852),(320,568),(512,320),(700,980),(980,700),(1060,1500),(1500,1060),(3000,2120),(2120,3000)]
    inset=[(460,325),(514,263),(584,320),(689,320),(608,360),(720,320),(780,280),(900,360),(920,720),(1000,1000),(700,700),(360,630)]
    for n,(w,h) in enumerate(normal+inset):
        if n==len(normal):
            page.evaluate("""()=>{
               window.duoSafeInsets={top:15,left:34,right:27,bottom:13};
               for(const [key,value] of Object.entries(duoSafeInsets))
                 document.documentElement.style.setProperty('--duo-safe-'+key,value+'px');
               dispatchEvent(new Event("duoInsets"));
            }""")
        page.set_viewport_size({'width':w,'height':h})
        for mode in ('mini','mini-drag','mini-game','large','large-video','details','mini-browse'):
            result=page.evaluate('m=>test(m)',mode)
            count+=1
            if mode=='details' or w>1600:continue
            im=Image.open(io.BytesIO(page.screenshot())).convert("RGB")
            check(im,result['clip'],'far')
            p=result['p']
            check(im,[p[k] for k in ('left','top','right','bottom')],'near')
    for w,h in [(270,600),(360,780),(800,1080),(1200,840)]:
        page.set_viewport_size({'width':w,'height':h})
        page.evaluate('actions()')
    print('PASS BT/XT call tile avoids first-visit actions in 8 overlap scenarios')
    page.evaluate('clean()')
    browser.close()
    assert not errors,errors
    print('PASS',count,'mobile/tablet positions and rotation, synthetic video, canvas and mirrored preview clipped')
