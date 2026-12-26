"""Three isolated WebView sessions on a private loopback server.

python3 -IB day-feed.py [signed.apk] --src path/to/src --server path/to/service --bundle --out shots
Uses production WebView CSP with just the service names mapped to local testing.
Simulates Android callbacks, not the Android photo picker, mic or speech service.
No credentials, real journal data, accounts, or live hosts are accessed.
"""
import tempfile,argparse,asyncio,base64,contextlib,http.client,json,mimetypes,os,re,subprocess,time,zipfile
from pathlib import Path
from urllib.parse import unquote
from playwright.async_api import async_playwright, expect

HERE=Path(__file__).resolve().parent
parser=argparse.ArgumentParser()
parser.add_argument('apk',nargs='?',type=Path)
parser.add_argument('--src',default=Path.cwd(),type=Path)
parser.add_argument('--server',default=Path.cwd(),type=Path)
parser.add_argument('--bundle',action='store_true')
parser.add_argument('--out',type=Path)
args=parser.parse_args()
archive=zipfile.ZipFile(args.apk) if args.apk else None
kind='apk' if archive else 'src'
out=args.out or Path(tempfile.mkdtemp(prefix='feed-'+kind+'-'))
out.mkdir(exist_ok=True,parents=True)
origin='https://appassets.androidplatform.net'
prefix=origin+'/ui/'
start=prefix+'index.html'
loop='127.0.0.1:4316'
def service(z):
 if not z:return 'https://games.example.invalid'
 match=re.search(rb'wss://([A-Za-z0-9.:-]+)/v1/play',z.read('assets/app.js'))
 assert match
 return "https://"+match[1].decode()
remote=service(archive)
token='eeeeeeee-aaaa-4444-8888-eeeeeeeeeeee'
errors=[]
events=[]
stage='startup'
def step(name):
 global stage
 stage=name
 print(time.strftime('%H:%M:%S'),kind,stage,flush=True)
def read(name):
 return archive.read('assets/'+name) if archive else (args.src/'web'/name).read_bytes()
def policy():
 text=(args.src/'android/src/cn/twoplay/arcade/LocalSite.java').read_text()
 vals={}
 for key,expr in re.findall(r'static final String (\w+) = ((?:"[^"]*"|\w+)(?:\s*\+\s*(?:"[^"]*"|\w+))*)\s*;',text):
  vals[key]=''.join(t[1:-1] if t.startswith('"') else vals[t] for t in re.findall(r'"[^"]*"|\w+',expr))
 assert vals['START']==start and '/v1/day/feed' in vals['CSP']
 if archive:
  target=re.search(rb'wss://([A-Za-z0-9.:-]+)/v1/play',read('app.js'))
  assert target and 'https://'+target[1].decode()==remote
  assert any(b'/v1/day/feed' in archive.read(name) for name in archive.namelist() if re.fullmatch(r'classes\d*\.dex',name)),'Missing Android feed CSP'
 return vals['CSP'].replace('wss://games.example.invalid','ws://'+loop).replace('https://games.example.invalid',remote if archive else 'http://'+loop)
@contextlib.contextmanager
def host():
 # The service defaults to in-memory SQLite and objects without STATE_DIRECTORY.
 # No inherited credentials or service state, even on a production build host.
 cmd=['node','--input-type=module','-e',"import net from 'node:net';const l=net.Server.prototype.listen;net.Server.prototype.listen=function(port,addr,...rest){return l.call(this,port,'127.0.0.1',...rest)};await import('./"+('lab/host/main.cjs' if args.bundle else 'server/main.mjs')+"')"]
 env={'PATH':os.environ.get('PATH','/usr/bin')}
 with subprocess.Popen(cmd,cwd=args.server,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True) as p:
  try:
   line=p.stdout.readline().strip()
   assert line.startswith('DUO 4316 '),('Startup failed',line,p.stderr.readline()[:180])
   yield
   assert p.poll() is None
  finally:
   if p.poll() is None:p.terminate()
   with contextlib.suppress(subprocess.TimeoutExpired):p.wait(timeout=4)
   if p.poll() is None:p.kill()
def post(raw,ctype,source):
 # Hard-wired IP + path, no proxies or redirects. Relay the actual CORS headers.
 conn=http.client.HTTPConnection('127.0.0.1',4316,timeout=6)
 try:
  conn.request('POST','/v1/day/feed',raw,headers={'Content-Type':ctype,'Origin':source})
  r=conn.getresponse()
  result=r.read()
  headers={k:r.getheader(k) for k in ('Access-Control-Allow-Origin','Content-Type','Cache-Control','Vary') if r.getheader(k)}
  assert headers.get('Access-Control-Allow-Origin')==origin
  return r.status,headers,result
 finally:conn.close()
def fixtures():
 # The service tests carry a real blue JPEG and a silent AAC/MPEG-4 sample.
 text=(args.server/'tests/moments.mjs').read_text()
 enc=lambda k:re.search(r"const "+k+r"=\{[^\n]+data:'([^']+)'",text)[1]
 files=[enc('image')]
 try:
  cover=read('christmas/cover.jpg')
  if cover[:2]==b'\xff\xd8' and len(cover)<1572864:files.insert(0,base64.b64encode(cover).decode())
 except (FileNotFoundError,KeyError):pass
 return {'pics':files,'voice':enc('sound')}

bridge=r"""
(({profile,token,pics,voice})=>{
 if(location.origin!=='https://appassets.androidplatform.net')return;
 if(!localStorage.duo_self)localStorage.duo_self=JSON.stringify({...profile,key:crypto.randomUUID().replaceAll('-','')});
 const t=window.fixture={abc:[],states:[],ws:[],ops:[],player:[],opened:false,pics:0,posts:[],errors:[]};
 const check=v=>{if(!v){t.errors.push('Unexpected bridge invocation');throw Error(t.errors.at(-1))}};
 window.WebSocket=class extends WebSocket{
  constructor(url,...args){
   const path=new URL(url).pathname;
   check(['/v1/play','/v1/day','/v1/browse'].includes(path));
   super('ws://127.0.0.1:4316'+path,...args);
   if(path==='/v1/day')this.addEventListener('message',e=>{
     const m=JSON.parse(e.data);t.ws.push(m.op);if(m.op==='state')t.states.push(!!m.pair)
   })
  }
 };
 // Observe unmodified browser playback, do not stub play() or decoding.
 window.Audio=class extends Audio{
  constructor(...args){super(...args);
   for(const event of ['playing','ended','error'])this.addEventListener(event,()=>t.player.push(event))
  }
 };
 window.DuoProfile={open(k){check(k===token&&!t.opened);t.opened=true;return '{}'},
   save(k){check(k===token&&t.opened);return true}};
 let mic=null;
 const defaults={morning:'',evening:'',lead:-1,granted:true,exact:true,pin:true};
 window.Duo={
   appOrientation(){},landscape(){},buzz(){},mediaLevel(){},
   dayAction(k,op,raw){
    check(k===token&&t.opened);
    const data=JSON.parse(raw||'{}');
    t.ops.push(op);
    if(op==='pending')return '[]';
    if(op==='take')return '""';
    if(op==='settings')return JSON.stringify(defaults);
    if(op==='posts')t.posts=data.posts;
    if(op==='media'||op==='voice'){
     const emit=(state,d={})=>window.dispatchEvent(new CustomEvent('duoDay',
      {detail:{id:data.id,type:op==='voice'?'voice':'dayMedia',state,...d}}));
     const deliver=(b,mime,duration)=>{
       emit('processing');
       for(let i=0;i<b.length;i+=96000)emit('chunk',{data:b.slice(i,i+96000)});
       emit('result',{mime,duration});
     };
     check(/^[0-9a-f]{32}$/.test(data.id));
     if(data.op==='photo')setTimeout(()=>deliver(pics[t.pics++%pics.length],'image/jpeg',0),35);
     else if(data.op==='record'){mic=data.id;setTimeout(()=>emit('recording'),25)}
     else if(data.op==='stop'){check(mic===data.id);mic=null;setTimeout(()=>deliver(voice,'audio/mp4',1),25)}
     else if(data.op==='start'){setTimeout(()=>emit('listening'),10);setTimeout(()=>emit('result',{text:'一起看星星'}),95)}
     else if(data.op==='cancel'){mic=null;emit('cancel')}
     else check(false);
    }
    return 'true';
   }
 };
})(__INIT__);
"""

async def main():
 csp=policy()
 media=fixtures()
 async def serve(route):
  req=route.request
  url=req.url.split('#')[0].split('?')[0]
  if url in {remote+'/v1/day/feed','http://'+loop+'/v1/day/feed'} and req.method=='POST':
   try:
    raw=req.post_data_buffer
    assert req.headers.get('origin')==origin
    ctype=req.headers.get('content-type','')
    assert ctype.lower().startswith('text/plain')
    op=json.loads(raw)['op']
    status,headers,data=await asyncio.to_thread(post,raw,ctype,req.headers['origin'])
    events.append((op,status))
    if status!=200:errors.append('HTTP '+op+' '+str(status)+' '+json.loads(data)['error'])
    await route.fulfill(status=status,body=data,headers=headers)
   except Exception as e:
    errors.append('feed proxy '+str(e)[:130])
    await route.abort()
   return
  name=unquote(url[len(prefix):]) if url.startswith(prefix) else ''
  if not name or '..' in name or name.startswith('/') or req.method!='GET' or name.endswith('.html') and url!=start:
   errors.append('Blocked '+req.method+' '+url[:75]);return await route.abort()
  try:data=read(name)
  except (KeyError,FileNotFoundError):
   if archive or name.endswith(('.html','.css','.js')):errors.append('Missing asset '+name)
   return await route.fulfill(status=404)
  if name=='index.html':
   assert b'</head>' in data
   data=data.replace(b'</head>',f'<meta name="duo-profile" content="{token}"></head>'.encode(),1)
  headers={'Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
   'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}
  mime='text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream'
  await route.fulfill(status=200,content_type=mime,headers=headers,body=data)
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),headless=True,
    args=['--no-sandbox','--no-proxy-server','--disable-background-networking','--disable-dev-shm-usage',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebRTC,LocalNetworkAccessSendPreflights',
    '--disable-webgl','--disable-gpu-compositing','--disable-background-timer-throttling','--disable-renderer-backgrounding'])
  pages=[]
  async def wait(p,expr,arg=None):
   # CDP evaluation stays outside the document's blocked string-eval path.
   for i in range(100):
    if await p.evaluate(expr if arg is not None else '()=>('+expr+')',arg):return
    await p.wait_for_timeout(75)
   raise AssertionError(expr)
  async def enter(p):
   await p.locator('nav [data-action=day]').first.tap()
   await expect(p.locator('#day')).to_be_visible()
   await wait(p,'fixture.states.length>0')
   assert await p.evaluate("fixture.opened&&!document.querySelector('meta[name=duo-profile]')")
  async def client(name,avatar,width,height):
   c=await browser.new_context(viewport={'width':width,'height':height},has_touch=True,is_mobile=True,
    locale='zh-CN',timezone_id='Asia/Shanghai',device_scale_factor=1,reduced_motion='reduce',service_workers='block')
   await c.route('**/*',serve)
   p=await c.new_page()
   pages.append(p);p.set_default_timeout(7500)
   p.on('pageerror',lambda e:errors.append('Script '+str(e)[:180]))
   p.on('console',lambda m:errors.append(m.text[:180]) if m.type=='error' and '404' not in m.text and 'WebSocket connection to' not in m.text else None)
   await p.add_init_script(bridge.replace('__INIT__',json.dumps({**media,'profile':{'name':name,'avatar':avatar},'token':token})))
   await p.goto(start,wait_until='domcontentloaded')
   await enter(p)
   await expect(p.locator('.mo-empty')).to_be_visible()
   return p
  def btn(p,action):return p.locator('[data-day="'+action+'"]:visible').first
  async def tap(p,action):await btn(p,action).tap()
  async def shot(p,name):
   await p.wait_for_timeout(140)
   await p.screenshot(path=out/(name+'.jpg'),type='jpeg',quality=90)
   widths=await p.evaluate("""()=>[...document.querySelectorAll('#day,.dy-panel,#mo-scroll')].map(x=>x.scrollWidth-x.clientWidth)""")
   assert max(widths)<=2,(name,'overflow',widths)
  def card(p,label):return p.locator('article[data-post]').filter(has=p.locator('.mo-text',has_text=label))
  async def bind(a,b):
   await tap(a,'pair');await tap(a,'invite')
   code=re.sub(r'\D','',await a.locator('#day-code').inner_text())
   assert len(code)==8
   await tap(b,'pair');await b.fill('#day-join',code);await tap(b,'join')
   for p in [a,b]:
    await wait(p,"fixture.states.at(-1)===true")
    await expect(p.locator('#day-layer')).to_be_hidden()
  async def compose(p,label,mood=None):
   await tap(p,'compose');await p.fill('#mo-write',label)
   if mood is not None:await p.locator('[data-day=mood][data-i="'+str(mood)+'"]').tap()
  async def publish(p,label,mood=None):
   await compose(p,label,mood);await tap(p,'publish')
   await expect(card(p,label)).to_be_visible()
  async def check_img(p,selector):
   await wait(p,'s=>document.querySelector(s)?.naturalWidth>0',arg=selector)
  async def extra():
   a=await client('林夏',0,393,852)
   b=await client('山雀',7,1200,848)
   c=await client('访客',3,375,812)
   step('binding and private sticker background')
   await bind(a,b)
   await tap(a,'settings');await tap(a,'decorate')
   for t in ['add="0"','add="1"','tool="big"','tool="turn"','tool="choose"']:
    await a.locator('[data-dm-'+t+']').tap()
   await expect(a.locator('[data-dm-tool=clear]')).to_be_visible()
   await a.locator('[data-dm-tool=save]').tap()
   await expect(a.locator('.mo-wall .dm-sticker')).to_have_count(2)
   await check_img(a,'.mo-wall img')
   await a.reload(wait_until='domcontentloaded');await enter(a)
   await expect(a.locator('.mo-wall .dm-sticker')).to_have_count(2)
   await check_img(a,'.mo-wall img')
   await expect(b.locator('.mo-wall .dm-sticker')).to_have_count(0)
   await a.wait_for_timeout(2500)
   await shot(a,'decorated')
   step('mood zero only, no text, photo or recording')
   await compose(a,'',0);await tap(a,'publish')
   await expect(b.locator('article[data-owner=peer]')).to_have_count(1)
   await tap(b,'calendar')
   await expect(b.locator('[data-dm-date].dy-now')).to_have_attribute('aria-label',re.compile('特别开心'))
   await tap(b,'close')
   step('nine photos and one voice note')
   await compose(a,'九张照片',1)
   for n in range(9):
    await tap(a,'photo')
    await expect(a.locator('#mo-picks img')).to_have_count(n+1)
   await tap(a,'record')
   await expect(a.locator('#mo-record')).to_be_visible()
   await a.wait_for_timeout(400)
   await tap(a,'record')
   await expect(btn(a,'hear')).to_be_visible()
   await tap(a,'publish')
   await expect(card(b,'九张照片')).to_be_visible()
   await wait(b,"document.querySelectorAll('.mo-photos img').length===9&&[...document.querySelectorAll('.mo-photos img')].every(i=>i.naturalWidth>0)")
   await tap(b,'listen')
   await wait(b,"fixture.player.includes('ended')")
   step('paging, partner deletion beyond first page')
   for n in range(12): await publish(a,'月份测试 '+str(n).zfill(2))
   await b.reload(wait_until='domcontentloaded');await enter(b)
   await expect(b.locator('#mo-feed article')).to_have_count(12)
   await tap(b,'more')
   await expect(b.locator('#mo-feed article')).to_have_count(14)
   await tap(a,'more')
   await card(a,'九张照片').locator('[data-day=erase]').tap();await tap(a,'remove')
   await expect(b.locator('#mo-feed article')).to_have_count(13)
   await expect(card(b,'九张照片')).to_have_count(0)
   await expect(c.locator('#mo-feed article')).to_have_count(0)
   assert not errors,errors[:5]
   step('PASS decoration, mood, attachments and pagination')
  async def run():
   step('boot three isolated profiles')
   a=await client('林夏',0,393,852)
   b=await client('山雀',7,1200,848)
   c=await client('访客',3,375,812)
   step('unbound post remains private after binding')
   await publish(a,'给自己的小纸条',3)
   await expect(card(a,'给自己')).to_contain_text('仅自己')
   await bind(a,b)
   await expect(b.locator('.mo-empty')).to_be_visible()
   await expect(card(a,'给自己')).to_be_visible()
   step('compose text + dictation + two JPEGs + M4A + mood')
   await compose(a,'今晚的树很亮',8)
   await tap(a,'dictate')
   await expect(a.locator('#mo-write')).to_have_value('今晚的树很亮 一起看星星')
   for count in [1,2]:
    await tap(a,'photo')
    await expect(a.locator('#mo-picks img')).to_have_count(count)
   await tap(a,'record')
   await expect(a.locator('#mo-record')).to_contain_text('正在录音')
   await tap(a,'record')
   await expect(btn(a,'hear')).to_be_visible()
   await shot(a,'compose-phone')
   await tap(a,'publish')
   await expect(card(b,'一起看星星')).to_be_visible()
   await expect(b.locator('article[data-owner=peer]')).to_have_count(1)
   await expect(card(b,'一起看星星').locator('[data-day=erase]')).to_have_count(0)
   await expect(card(b,'给自己')).to_have_count(0)
   await check_img(b,'.mo-photos img')
   await wait(b,"fixture.posts.some(p=>!p.mine&&p.media.length===3&&p.mood===8)")
   await shot(b,'received-tablet')
   step('open and switch photos, decode and play M4A on second profile')
   await tap(b,'zoom');await check_img(b,'#mo-view img')
   first=await b.locator('#mo-view img').get_attribute('src')
   await tap(b,'nextImg');await check_img(b,'#mo-view img')
   assert first!=await b.locator('#mo-view img').get_attribute('src')
   await tap(b,'prevImg');await check_img(b,'#mo-view img')
   assert first==await b.locator('#mo-view img').get_attribute('src')
   await tap(b,'close')
   await tap(b,'listen')
   await wait(b,"fixture.player.includes('ended')||fixture.player.includes('error')")
   assert await b.evaluate("fixture.player.includes('playing')&&!fixture.player.includes('error')")
   step('comment, withdraw, new reply synchronized without refresh')
   await tap(b,'comment');await b.fill('#mo-reply','周末一起去看吧');await tap(b,'send')
   await expect(card(a,'一起看星星')).to_contain_text('周末一起去看吧')
   await expect(btn(a,'uncomment')).to_have_count(0)
   await tap(b,'uncomment');await tap(b,'remove')
   await expect(a.locator('.mo-reply')).to_have_count(0)
   await tap(a,'comment');await a.fill('#mo-reply','那就约好啦');await tap(a,'send')
   await expect(card(b,'一起看星星')).to_contain_text('那就约好啦')
   step('multiple posts, chronology and both moods')
   await publish(b,'刚刚路过了花店',0);await expect(card(a,'花店')).to_be_visible()
   await publish(a,'记得买一束向日葵')
   await expect(b.locator('article').first).to_contain_text('向日葵')
   await expect(b.locator('#mo-feed article')).to_have_count(3)
   await expect(a.locator('#mo-feed article')).to_have_count(4)
   await shot(a,'timeline-phone')
   await tap(b,'calendar')
   today=b.locator('[data-dm-date][aria-current=date]')
   await expect(today).to_have_attribute('aria-label',re.compile('甜蜜'))
   await expect(today).to_have_attribute('aria-label',re.compile('特别开心'))
   await shot(b,'calendar-tablet')
   await b.locator('[data-dm-stats]').tap();await expect(b.locator('.dm-stats')).to_be_visible()
   await b.locator('[data-dm-stats]').tap();await today.tap()
   await expect(b.locator('#mo-feed article')).to_have_count(3)
   await tap(b,'all')
   await expect(b.locator('#mo-feed article')).to_have_count(3)
   step('delete, reload and rehydrate')
   await card(a,'向日葵').locator('[data-day=erase]').tap();await tap(a,'remove')
   await expect(card(b,'向日葵')).to_have_count(0)
   await b.reload(wait_until='domcontentloaded');await enter(b)
   await expect(card(b,'一起看星星')).to_contain_text('那就约好啦')
   await expect(card(b,'给自己')).to_have_count(0)
   await check_img(b,'.mo-photos img')
   await expect(c.locator('#mo-feed article')).to_have_count(0)
   assert not await c.evaluate("fixture.ws.includes('moments')")
   step('unlink while partner drafts, then rebind to a third person')
   await compose(a,'不会给新伙伴的草稿')
   await tap(b,'pair');await tap(b,'unlink');await tap(b,'unlinkYes')
   for p in [a,b]:
    await wait(p,"fixture.states.at(-1)===false")
    await expect(p.locator('#day-layer')).to_be_hidden()
    await expect(p.locator('article[data-owner=peer]')).to_have_count(0)
   await expect(a.locator('#mo-feed article')).to_have_count(2)
   await expect(a.locator('.mo-reply')).to_have_count(0)
   await bind(a,c);await expect(c.locator('.mo-empty')).to_be_visible()
   await tap(a,'compose');await expect(a.locator('#mo-write')).to_have_value('')
   await a.fill('#mo-write','新的小旅行');await tap(a,'publish')
   await expect(card(c,'新的小旅行')).to_be_visible()
   await expect(c.locator('#mo-feed article')).to_have_count(1)
   await expect(b.locator('#mo-feed article')).to_have_count(1)
   await expect(card(b,'新的小旅行')).to_have_count(0)
   await expect(card(c,'一起看星星')).to_have_count(0)
   await expect(card(a,'一起看星星')).to_contain_text('仅自己')
   await shot(c,'rebound-phone')
   for p in [a,b,c]:assert await p.evaluate('!fixture.errors.length')
   assert all((x,200) in events for x in ['publish','upload','list','calendar','comment','delete','uncomment','media'])
   assert not errors,errors[:5]
   step('PASS three-profile Day integration')
  try:
   await run()
   for old in list(pages):await old.context.close()
   pages.clear()
   await extra()
  except Exception:
   print('FAIL',stage,errors[:4],events[-5:])
   for i,p in enumerate(pages):
    with contextlib.suppress(Exception):
     await p.screenshot(path=out/('failed-%d.jpg'%i),quality=80,type='jpeg')
     print(i,await p.evaluate("""()=>[fixture.ws.slice(-5),fixture.ops.slice(-6),fixture.player,document.querySelector('#toast')?.textContent,[...document.querySelectorAll('[data-day]')].map(e=>e.dataset.day).slice(0,25)]"""))
   raise
  finally:await browser.close()
if __name__=='__main__':
 with host():asyncio.run(main())
