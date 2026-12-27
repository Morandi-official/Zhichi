from playwright.sync_api import sync_playwright
from pathlib import Path
import json
from urllib.parse import urlsplit
import mimetypes
import shutil
source=Path(__file__).resolve().parents[1]/'web' if (Path(__file__).resolve().parents[1]/'web').is_dir() else Path.cwd()/'web'
fixture=Path(__file__).resolve().with_name('day-glass.html')
A='a'*32
B='b'*32
profiles={A:dict(key=A,name='测试一',avatar=1),B:dict(key=B,name='测试二',avatar=2)}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
 c=b.new_context(is_mobile=True,has_touch=True,locale='zh-CN',viewport={'width':360,'height':800},service_workers='block')
 import http.server,threading
 class Handler(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
  def translate_path(self,request):
   key=urlsplit(request).path.removeprefix('/ui/')
   if key=='index.html':return str(fixture)
   if '..' in key or key.startswith('/'):return '/dev/null'
   for folder in (source,):
    if (folder/key).is_file():return str(folder/key)
   return '/dev/null'
 http.server.ThreadingHTTPServer.request_queue_size=96
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
 threading.Thread(target=server.serve_forever,daemon=True).start()

 page=c.new_page()
 page.set_default_timeout(20000)
 failures=[]
 page.on('pageerror',lambda e:failures.append(e))
 page.add_init_script("""(() => {
   window.WebSocket=class {
    constructor(url){this.url=url; if(String(url).endsWith('/day'))setTimeout(()=>{this.readyState=1;this.onopen?.()},15)}
    addEventListener(){}
    close(){this.readyState=3}
    send(raw){let m=JSON.parse(raw);if(m.op==='hello')setTimeout(()=>this.onmessage?.({data:JSON.stringify({op:'ack',q:m.q})}),5)}
   };
   const baseFetch=window.fetch;
   window.fetch=async(url,opt={})=>{
    if(opt.method==='POST') {
     const req=JSON.parse(opt.body);
     if(req.op==='calendar')return Response.json({pair:'',days:[]});
     if(req.op==='list')return Response.json({pair:'',posts:Array.from({length:5},(_,i)=>({mine:true,id:String(i+1),mood:i,media:[],text:'晴天里晒太阳，记下今天\\n最想和你分享的时刻。',shared:false,comments:[],at:Date.now()})),more:false});
    }
    return baseFetch(url,opt)
   }
  })()""")
 page.set_default_navigation_timeout(35000)
 page.goto('http://127.0.0.1:%s/ui/index.html'%server.server_port)
 def profile(k):
  page.evaluate("p=>localStorage.setItem('duo_self',JSON.stringify(p))",profiles[k]);page.reload()
  page.locator('nav [data-action=day]').click()
  assert page.evaluate("JSON.parse(localStorage.getItem('duo_self')).key")==k
 def stored(k):
  return page.evaluate("""k=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('zhichi_day_art',1);req.onupgradeneeded=()=>req.result.createObjectStore('walls');req.onsuccess=()=>{
   const db=req.result;
   const tx=db.transaction('walls');const table=tx.objectStore('walls');
   const q=table.get(k);tx.oncomplete=()=>{resolve(q.result||null);db.close()};tx.onabort=reject
  }})""",k)
 def seed(k):
  page.evaluate("""k=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('zhichi_day_art',1);req.onupgradeneeded=()=>req.result.createObjectStore('walls');req.onsuccess=()=>{
   const db=req.result;
   const tx=db.transaction('walls','readwrite');const table=tx.objectStore('walls');
   const canvas=document.createElement('canvas');canvas.width=240;canvas.height=360;let ctx=canvas.getContext('2d');ctx.fillStyle='#cce6d8';ctx.fillRect(0,0,240,360);ctx.fillStyle='#f7dc92';ctx.fillRect(0,0,120,360);
   table.put({image:canvas.toDataURL(),color:'#dee4e9',veil:.2,stickers:[{id:0,x:22,y:33,size:24,front:false},{id:1,x:81,y:67,size:22,front:true}]},k);
   tx.oncomplete=()=>{resolve();db.close()};tx.onabort=reject
  }})""",k)
 def css(selector,field='backgroundColor'):
  return page.locator(selector).first.evaluate('(e,field)=>getComputedStyle(e)[field]',field)
 def edit():
  page.locator('[data-day=settings]').last.click()
  page.locator('[data-day=glass]').click()
  page.locator('.mo-glass').wait_for()
 def change(s,v):
  page.locator('[data-surface='+s+']').click()
  page.locator('.mo-level input').fill(str(v))
 def save():
  page.locator('[data-save]').click()
  page.locator('.mo-glass').wait_for(state='detached')
 def close():
  page.locator('#day-layer [data-day=close]').click();page.locator('#day-layer').wait_for(state='hidden')
 def month():
  page.locator('[data-day=calendar]').click();page.locator('#mo-month .dm-cal').wait_for();page.wait_for_timeout(220)
 def picture(name):
  assert page.screenshot()[:4]==b'\x89PNG'
 def vals():
  return page.evaluate("()=>['top','start','feed','month'].map(name=>document.querySelector('#day').style.getPropertyValue('--mo-'+name+'-a'))")
 def check(label,s):
  result={sel:css(sel) for sel in s.split()}
  print(label,result,flush=True)
 seed(A)
 profile(A)
 page.locator('.mo-card').first.wait_for()
 page.locator('.mo-wall .dm-art').wait_for()
 def log(label,values):
  print(label,values,flush=True)
 key='glass/v1/'
 for v in (0,80,100):
  edit();change('all',v);save()
  assert stored(key+A)==dict(top=v,start=v,feed=v,month=v)
  page.wait_for_timeout(260)
  style=page.evaluate("""()=>['#mo-head','.mo-hero','.mo-quick','.mo-card'].map(sel=>getComputedStyle(document.querySelector(sel)).backgroundColor)""")
  def alpha(s):
   nums=s.strip(')').split(',')
   return float(nums[3]) if len(nums)>3 else 1
  assert all(alpha(s)==(100-v)/100 for s in style),style
  log('m'+str(v)+' alpha',style)
  page.evaluate("document.querySelector('#mo-scroll').scrollTop=143")
  before=page.evaluate("document.querySelector('#mo-scroll').scrollTop")
  assert before>50
  assert page.evaluate("document.querySelector('#mo-head').getBoundingClientRect().bottom<=document.querySelector('#mo-scroll').getBoundingClientRect().top")
  picture('scroll%d'%v)
  month()
  assert css('#mo-scroll','visibility')=='hidden' and css('#mo-head','visibility')=='hidden'
  assert css('nav','visibility')=='hidden'
  assert alpha(css('.mo-calendar'))==(100-v)/100
  assert alpha(css('#day-layer'))==0 and alpha(css('#mo-month .dm-cal'))==0
  assert page.evaluate("document.querySelector('.mo-wall').getBoundingClientRect().height===innerHeight")
  assert page.evaluate("document.querySelector('.mo-front').getBoundingClientRect().height===innerHeight")
  picture('verified%d'%v);close()
  assert css('#mo-scroll','visibility')=='visible' and css('nav','visibility')=='visible'
  assert before==page.evaluate("document.querySelector('#mo-scroll').scrollTop")
  log('verified',str(v)+'% calendar, no bleed, whole wallpaper, exact scroll restore')
 edit()
 peek=page.locator('[data-peek]');peek.hover();page.mouse.down();page.wait_for_timeout(200)
 assert css('#mo-scroll','opacity')=='0' and css('#mo-head','opacity')=='0'
 assert css('nav','visibility')=='hidden'
 assert page.evaluate("document.querySelector('.mo-wall').getBoundingClientRect().height===innerHeight")
 picture('verifiedPeek');page.mouse.up();close()
 for w,h in [(1500,1060),(1024,730),(844,390),(1060,1500)]:
  page.set_viewport_size({'width':w,'height':h})
  page.wait_for_timeout(250)
  if w>h and w>=950:
   page.locator('#mo-side-month .dm-cal').wait_for()
   assert css('#mo-side-month','display')=='block'
   assert alpha(css('#mo-side-month .dm-cal'))==0
   rects=page.evaluate("""()=>['#mo-head','.mo-side','#mo-side-month .dm-cal','#mo-feed','nav'].map(sel=>{const el=document.querySelector(sel),r=el.getBoundingClientRect();return [r.top,r.bottom,r.left,r.right,el.clientHeight,el.scrollHeight]})""")
   log('wide '+str(w),rects)
   assert rects[1][0]>=rects[0][1] and rects[1][1]<=rects[4][0] and rects[2][3]<rects[3][2]
   page.locator('.mo-side').evaluate('e=>e.scrollTop=e.scrollHeight')
   assert page.evaluate("document.querySelector('#mo-side-month .dm-cal').getBoundingClientRect().bottom<=document.querySelector('nav').getBoundingClientRect().top+1")
   picture('side%d'%w)
  else: assert css('#mo-side-month','display')=='none'
  month();picture('cal%d'%w)
  assert page.evaluate("document.querySelector('.mo-calendar .dy-title').getBoundingClientRect().bottom < document.querySelector('#mo-month').getBoundingClientRect().top+1")
  close()
  log('orientation pass',(w,h))
 profile(B);page.wait_for_timeout(120)
 assert vals()==['0.74','0.93','0.91','1']
 edit();change('all',84);save()
 profile(A);page.wait_for_timeout(120)
 assert vals()==['0','0','0','0']
 c.set_offline(True)
 edit();change('all',36);save()
 page.evaluate('go()');page.wait_for_timeout(100)
 assert vals()==['0.64']*4
 edit();change('all',61);close()
 assert vals()==['0.64']*4
 log('PASS','separate synthetic profiles and offline cancel, reopen')
 assert not failures, failures
 b.close()
 server.shutdown()
