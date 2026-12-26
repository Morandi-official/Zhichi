"""Exercise the Day tab as 3 independent clients, with isolated local service state.
python3 -IB tests/day-ui.py [path/to/test.apk] [--bundle]
All HTTP assets come from the source tree or APK. No requests reach a live host.
"""
import argparse,asyncio,contextlib,datetime,json,mimetypes,os,pathlib,re,subprocess,tempfile,time,zipfile
from urllib.parse import unquote
from playwright.async_api import async_playwright,expect
Path=pathlib.Path
D=Path(__file__).resolve().parent
LAB=D.parent
parser=argparse.ArgumentParser()
parser.add_argument('apk',nargs='?',type=Path)
parser.add_argument('--bundle',action='store_true',help='Use local bundled service. Keep port 4316 free.')
parser.add_argument('--src',type=Path,default=LAB)
parser.add_argument('--server',type=Path,default=LAB)
parser.add_argument('--out',type=Path)
args=parser.parse_args()
apk=zipfile.ZipFile(args.apk) if args.apk else None
kind='signed' if apk else 'source'
out=args.out or LAB/'lab'/'day-ui'/kind
out.mkdir(exist_ok=True,parents=True)
stage='start'
def step(label):
 global stage
 stage=label
 print(time.strftime('%H:%M:%S'),kind,stage,flush=True)
ORIGIN='https://appassets.androidplatform.net/ui/'
START=ORIGIN+'index.html'
LOOP='ws://127.0.0.1:4316'
APP=args.src/'web'
ERRORS=[]
def read(name):
 if apk:return apk.read('assets/'+name)
 return (APP/name).read_bytes()
def local_csp():
 text=(args.src/'android/src/cn/twoplay/arcade/LocalSite.java').read_text()
 table={}
 for key,expr in re.findall(r'static final String (\w+) = ((?:"[^"]*"|\w+)(?:\s*\+\s*(?:"[^"]*"|\w+))*)\s*;',text):
  table[key]=''.join(t[1:-1] if t.startswith('"') else table[t] for t in re.findall(r'"[^"]*"|\w+',expr))
 assert table['START']==START
 assert '/v1/day' in table['CSP'],'Missing day socket in Android CSP'
 if apk:
  script=read('app.js')
  assert b'arcadeQA' not in script
  assert re.search(rb'wss://[A-Za-z0-9.:-]+/v1/play',script)
  assert b'/v1/day' in apk.read('classes.dex') or any(b'/v1/day' in apk.read(n) for n in apk.namelist() if re.fullmatch(r'classes\d+\.dex',n)),'Packaged CSP missing the day path'
 return table['CSP'].replace('wss://games.example.invalid',LOOP)
@contextlib.contextmanager
def host():
 with tempfile.TemporaryDirectory(dir=out,prefix='.local-') as td:
  env={'PATH':os.getenv('PATH','/usr/bin'),'STATE_DIRECTORY':td}
  command=['node','lab/host/main.cjs'] if args.bundle else ['node','server/main.mjs']
  with subprocess.Popen(command,env=env,cwd=args.server,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True) as proc:
   try:
    line=proc.stdout.readline().strip()
    assert line.startswith('DUO 4316 '),('Local host failed (is 4316 already in use?)',line,proc.stderr.readline()[:120])
    yield
    assert proc.poll() is None,'Local host exited during test'
   finally:
    if proc.poll() is None:proc.terminate()
    with contextlib.suppress(subprocess.TimeoutExpired):proc.wait(timeout=3)
    if proc.poll() is None:proc.kill()
async def main():
 csp=local_csp()
 step('boot against temporary local state')
 async def serve(route):
  url=route.request.url.split('#')[0].split('?')[0]
  name=unquote(url[len(ORIGIN):]) if url.startswith(ORIGIN) else ''
  if route.request.method!='GET' or not name or '..' in name or name.startswith('/') or (name.endswith('.html') and url!=START):
   ERRORS.append('unexpected resource route')
   return await route.abort()
  try:body=read(name)
  except (FileNotFoundError,KeyError):
   if apk or name.endswith(('.html','.js','.css')):ERRORS.append('missing '+name)
   return await route.fulfill(status=404)
  headers={'Content-Security-Policy':csp,'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff',
   'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'}
  mime='text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream'
  await route.fulfill(status=200,content_type=mime,headers=headers,body=body)
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),headless=True,
   args=['--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebRTC,LocalNetworkAccessSendPreflights',
   '--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding',
   '--disable-webgl','--disable-accelerated-2d-canvas','--disable-gpu-compositing'])
  pages=[]
  async def client(name,avatar,w,h):
   c=await browser.new_context(viewport={'width':w,'height':h},has_touch=True,is_mobile=True,locale='zh-CN',
      timezone_id='Asia/Shanghai',device_scale_factor=1,reduced_motion='reduce',service_workers='block')
   p=await c.new_page()
   pages.append(p)
   p.set_default_timeout(6500)
   p.on('pageerror',lambda e:ERRORS.append('script '+e.name+str(e)[:120]))
   p.on('console',lambda m:ERRORS.append('console '+m.text[:125]) if m.type=='error' and ('404' not in m.text or apk) and 'WebSocket connection to' not in m.text else None)
   await p.route('**/*',serve)
   await p.add_init_script('''(()=>{
     if(!localStorage.duo_self)localStorage.duo_self=JSON.stringify({name:NAME,avatar:AVATAR,key:crypto.randomUUID().replaceAll('-','')});
     let day,offline=false;
     window.transcript=[]; window.proof=false;
     window.simulateOffline=flag=>{
       offline=flag;
       if(flag)day?.close();
       dispatchEvent(new Event(flag?'offline':'online'));
     };
     Object.defineProperty(navigator,'onLine',{get:()=>!offline});
     window.WebSocket=class extends WebSocket{
      constructor(url,...args){
       let path=new URL(url).pathname;
       if(!['/v1/play','/v1/day','/v1/browse'].includes(path))throw Error('Unexpected transport path');
       if(path==='/v1/day'&&offline)throw Error('No connection');
       super('ws://127.0.0.1:4316'+path,...args);
       if(path==='/v1/day'){
        day=this;window.dayConn=this;
        this.addEventListener('message',e=>{let m=JSON.parse(e.data);window.transcript.push([m.op,!!m.error,m.op==='state'&&!!m.pair]);});
       }
      }
      send(data){
       if(this===day && typeof data==='string')window.transcript.push(['>'+JSON.parse(data).op,data.includes('未分享的私密记录')]);
       return super.send(data)
      }
     };
   })()'''.replace('NAME',json.dumps(name)).replace('AVATAR',str(avatar)))
   await p.goto(START,wait_until='domcontentloaded')
   await ready(p)
   return p
  async def ready(p):
   await p.locator('[data-net] .ok').first.wait_for(state='attached')
   await expect(p.locator('nav button')).to_have_count(4)
  def btn(p,action):
   return p.locator('[data-day="'+action+'"]:visible').first
  async def click(p,action):
   await btn(p,action).click()
  async def tab(p,action):
   await p.locator('nav [data-action="'+action+'"]:visible').first.click()
   await expect(p.locator('nav [data-action="'+action+'"]')).to_have_attribute('aria-current','page')
  async def enter(p,initial=True):
   before=await p.evaluate("transcript.filter(x=>x[0]==='state').length")
   await tab(p,'day')
   await expect(p.locator('#day')).to_be_visible()
   if initial:await p.wait_for_function("n=>transcript.filter(x=>x[0]==='state').length>n",arg=before)
  async def snap(p,name):
   await p.wait_for_timeout(130)
   await p.screenshot(path=out/(name+'.jpg'),type='jpeg',quality=91)
   dims=await p.evaluate('''()=>{
     let main=document.querySelector('#day');
     return [window.innerWidth,window.innerHeight,main.clientWidth,main.scrollWidth,
       [...document.querySelectorAll("nav button")].every(el=>el.getBoundingClientRect().bottom<=window.innerHeight+1)]
   }''')
   assert dims[3]<=dims[2]+1 and dims[-1],(name,dims)
  def row(p,mine=True):return p.locator('[data-owner=' + ('mine' if mine else 'peer') +']').first
  async def editor(p):
   await click(p,'compose');await p.locator('#day-item').wait_for()
  async def save(p):
   await click(p,'save')
   await expect(p.locator('#day-item')).to_be_hidden()
  async def add(p,text):
   await p.fill('#day-item',text);await click(p,'add')
  async def invite(p):
   await click(p,'pair');await click(p,'invite')
   await expect(p.locator('#day-code')).to_be_visible()
   code=re.sub(r'\D','',await p.locator('#day-code').inner_text())
   assert len(code)==8
   return code
  async def join(p,code,valid):
   await click(p,'pair');await p.fill('#day-join',code)
   before=await p.evaluate('transcript.length')
   await click(p,'join')
   await p.wait_for_function("n=>transcript.slice(n).some(x=>x[0]==='ack')",arg=before)
   if valid:await expect(p.locator('#day-join')).to_be_hidden()
   else:
    await p.wait_for_function("n=>transcript.slice(n).some(x=>x[0]==='ack'&&x[1])",arg=before)
    await click(p,'close')
  async def run():
   a=await client('测试旅人一',0,393,852)
   b=await client('测试旅人二',7,1200,848)
   c=await client('未绑定的用户',3,375,812)
   step('navigation, start offline-private journal, save and reload')
   for key in ('friends','me','home'):await tab(a,key)
   await enter(a);await snap(a,'first-phone')
   await enter(b);await snap(b,'first-tablet')
   await enter(c)
   await editor(a);await click(a,'sky0')
   await add(a,'给花浇水')
   await a.fill('#day-note','未分享的私密记录')
   await expect(a.locator('#day-share')).not_to_be_checked()
   await expect(a.locator('#day-share')).to_be_disabled()
   await snap(a,'compose')
   await save(a)
   await expect(row(a)).to_contain_text('未分享的私密记录')
   await a.reload(wait_until='domcontentloaded');await ready(a);await enter(a)
   await expect(row(a)).to_contain_text('未分享的私密记录')
   step('bind two clients and reject third using the same code')
   code=await invite(a)
   await join(b,code,True)
   await expect(btn(a,'pair')).to_contain_text('测试旅人二')
   await expect(btn(b,'pair')).to_contain_text('测试旅人一')
   await join(c,code,False)
   await expect(row(b,False)).to_have_count(0)
   assert not await a.evaluate("transcript.some(x=>x[0].startsWith('>')&&x[1])")
   step('publish both, update partner while editor open, no HTML injection')
   await editor(a)
   await expect(a.locator('#day-share')).not_to_be_checked()
   await a.fill('#day-note','今天的第一束阳光')
   await a.locator('#day-share').check(force=True)
   await editor(b);await click(b,'sky1')
   await expect(b.locator('#day-share')).to_be_checked()
   await add(b,'去河边散步')
   await b.fill('#day-note','晚风穿过小巷')
   await save(a)
   await b.wait_for_function("()=>transcript.some(x=>x[0]==='change')")
   await expect(b.locator('#day-note')).to_have_value('晚风穿过小巷')
   await save(b)
   await expect(row(a,False)).to_contain_text('去河边散步')
   await expect(row(b,False)).to_contain_text('给花浇水')
   await expect(row(c,False)).to_have_count(0)
   await expect(row(b,False).locator('[data-day=done0]:enabled')).to_have_count(0)
   await click(a,'done0')
   await expect(row(a).locator('[data-day=done0]')).to_have_class(re.compile(r'is-done'))
   await expect(row(b,False).locator('.is-done').first).to_be_visible()
   await snap(a,'feed-phone');await snap(b,'feed-tablet')
   for p,w,h,label in [(a,852,393,'phone-landscape'),(b,848,1200,'tablet-portrait')]:
    await p.set_viewport_size({'width':w,'height':h});await snap(p,label)
   await a.set_viewport_size({'width':393,'height':852})
   await editor(a)
   payload='<img src=x onerror="window.proof=true">'
   await a.fill('#day-note',payload);await save(a)
   await expect(row(b,False)).to_contain_text(payload)
   for p in (a,b):
    assert not await p.evaluate("window.proof||!!document.querySelector('#day img[src=x]')")
   step('reopen, calendar, offline queued change and recovery')
   await b.reload(wait_until='domcontentloaded');await ready(b);await enter(b)
   await expect(row(b,False)).to_contain_text(payload)
   await click(b,'calendar')
   today=await b.evaluate("new Date().toLocaleDateString('sv-SE')")
   tile=b.locator('[data-date="'+today+'"]:visible').first
   await expect(tile).to_be_visible();await snap(b,'calendar')
   await tile.click()
   await expect(row(b,False)).to_contain_text(payload)
   await a.evaluate("simulateOffline(true)");await a.wait_for_timeout(250)
   await editor(a)
   await a.fill('#day-note','离线写下的星光')
   await save(a);await expect(row(a)).to_contain_text('离线写下的星光')
   await expect(row(b,False)).to_contain_text(payload)
   await a.evaluate('simulateOffline(false)')
   await expect(row(b,False)).to_contain_text('离线写下的星光',timeout=12000)
   step('revoke individual sharing, unlink, local retention and navigation')
   await editor(a);await a.locator('#day-share').uncheck(force=True);await save(a)
   await expect(row(b,False)).to_have_count(0)
   await expect(row(a)).to_contain_text('离线写下的星光')
   await click(a,'pair');await click(a,'unlink');await click(a,'unlinkYes')
   await expect(row(a,False)).to_have_count(0)
   await expect(btn(a,'pair')).not_to_contain_text('测试旅人二')
   await expect(btn(b,'pair')).not_to_contain_text('测试旅人一')
   await expect(row(b)).to_contain_text('去河边散步')
   await a.reload(wait_until='domcontentloaded');await ready(a);await enter(a)
   await expect(row(a)).to_contain_text('离线写下的星光')
   for key in ('me','friends','home'):await tab(a,key)
   await a.wait_for_function('()=>window.dayConn.readyState===3')
   step('cross year and midnight, split sky, review and private unfinished items')
   await a.set_viewport_size({'width':320,'height':690})
   # The clock only affects this local WebView. The server still checks its own invitation expiry.
   await a.clock.set_fixed_time(datetime.datetime(2030,12,31,15,55,tzinfo=datetime.timezone.utc))
   await enter(a)
   await editor(a)
   await click(a,'sky3')
   await add(a,'散步 下午3点')
   await a.locator('#day-keep').check()
   await add(a,'寄贺卡 19:30')
   await add(a,'再见旧年')
   await a.locator('#day-end summary').click()
   await click(a,'end4')
   await a.fill('#day-note','岁末')
   await save(a)
   winter=a.locator('article[data-key="2030-12-31"]')
   for bit in ['雾天','雪天','散步','15:00','19:30','别忘了','再见旧年','仅自己']:
    await expect(winter).to_contain_text(bit)
   await snap(a,'winter')
   await a.clock.set_fixed_time(datetime.datetime(2030,12,31,16,1,tzinfo=datetime.timezone.utc))
   await a.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
   await expect(winter).to_contain_text('昨天')
   await click(a,'yesterday')
   await click(a,'finish1')
   await click(a,'drop2')
   await click(a,'move0')
   await expect(winter).to_contain_text('寄贺卡')
   await expect(winter).not_to_contain_text('再见旧年')
   await expect(winter).not_to_contain_text('散步')
   await expect(winter.locator('.is-done')).to_contain_text('寄贺卡')
   await expect(a.locator('article[data-key="2031-01-01"]')).to_contain_text('散步')
   await snap(a,'carry')
   await a.clock.set_fixed_time(datetime.datetime(2031,1,2,2,0,tzinfo=datetime.timezone.utc))
   await a.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
   await click(a,'calendar');await click(a,'prev')
   await a.locator('[data-date="2030-12-31"]').click()
   await click(a,'edit')
   await expect(a.locator('#day-note')).to_have_count(0)
   await a.fill('#day-after','回头看，完成得不错。')
   await save(a)
   await expect(winter).to_contain_text('回头看，完成得不错。')
   await click(a,'edit');await click(a,'erase');await click(a,'eraseYes')
   await expect(winter).to_have_count(0)
   await tab(a,'home')
   step('new partner, no inherited posts, private item needs consent to move to a shared page')
   await enter(a)
   token=await invite(a)
   await join(c,token,True)
   await expect(row(c,False)).to_have_count(0)
   await expect(row(a,False)).to_have_count(0)
   await editor(a)
   await a.fill('#day-note','新年')
   await save(a)
   await expect(row(c,False)).to_contain_text('新年')
   await click(a,'yesterday');await click(a,'move0')
   await expect(btn(a,'confirm0')).to_be_visible()
   await expect(row(c,False)).not_to_contain_text('散步')
   await click(a,'confirm0')
   await expect(row(c,False)).to_contain_text('散步')
   await expect(row(b,False)).to_have_count(0)
   await editor(a)
   await a.fill('#day-note','留在本地的草稿')
   await click(c,'pair');await click(c,'unlink');await click(c,'unlinkYes')
   await expect(a.locator('#day-share')).to_be_disabled()
   await expect(a.locator('#day-share')).not_to_be_checked()
   await save(a)
   saved=a.locator('article[data-owner="mine"][data-key="2031-01-02"]')
   await expect(saved).to_contain_text('留在本地的草稿')
   await expect(saved).to_contain_text('仅自己')
   await expect(row(c,False)).to_have_count(0)
   await snap(a,'local-final')
   assert not ERRORS,ERRORS[:3]
   step('PASS')
  try:await run()
  except Exception:
   print('FAIL',stage,ERRORS[:3],flush=True)
   for i,p in enumerate(pages):
    with contextlib.suppress(Exception):
     await p.screenshot(path=out/('failed-%d.jpg'%i),quality=84,type='jpeg')
     print(i,await p.evaluate("""()=>[window.transcript.slice(-6),[...document.querySelectorAll('[data-day]')].map(el=>el.dataset.day).slice(0,40)]"""))
   raise
  finally:await browser.close()
if __name__=='__main__':
 with host():asyncio.run(main())
