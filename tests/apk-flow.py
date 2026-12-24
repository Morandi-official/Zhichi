"""Read APK bytes, enforce packaged CSP and asset types, test rendered release-app and both seats.
The WSS route here uses an isolated local QA server. The package is not changed."""
import asyncio,sys,zipfile,os,re,contextlib,json,mimetypes,time
from pathlib import Path
from urllib.parse import unquote
from playwright.async_api import async_playwright
import websockets
out=Path(os.environ.get('QA_OUT','inspections'))
apk=Path(os.getenv('APK','lab/candidate.apk'))
source=Path('android/src/cn/twoplay/arcade/LocalSite.java').read_text()
# Read the same literal concatenations as Android, including separate policies
# for the game lobby and local movie frame. Do not evaluate Java expressions.
constants={}
for key,expression in re.findall(r'static final String (\w+) = ((?:"[^"]*"|\w+)(?:\s*\+\s*(?:"[^"]*"|\w+))*)\s*;',source):
 constants[key]=''.join(token[1:-1] if token.startswith('"') else constants[token] for token in re.findall(r'"[^"]*"|\w+',expression))
csp=constants['CSP']
# Optional local transport benchmark. Leave all bytes in the APK unchanged.
# The test-only CSP substitutes loopback for the release server. No wildcard.
direct='--direct-wss' in sys.argv
if '--blade-outage' in sys.argv:
 assert direct and '--calls' in sys.argv and '--frame-stats' in sys.argv
if '--native-sand' in sys.argv:assert direct,'--native-sand requires --direct-wss'
if direct:
 assert any(f in sys.argv for f in ('--blade-outage','--cinema','--diagnostics','--world','--sand','--native-sand','--spectate'))
 relay='wss://127.0.0.1:'+str(int(os.environ['QA_PORT']))
 assert re.fullmatch(r'[A-Za-z0-9+/]{43}=',os.environ['QA_TLS_SPKI'])
flash_csp=constants['FLASH_CSP']
sand_csp=constants['SAND_CSP']
base='https://appassets.androidplatform.net/ui/'
dest='wss://games.example.invalid/v1/play'
if direct and 'QA_APK_ORIGIN' in os.environ:
 origin=os.environ['QA_APK_ORIGIN']
 assert re.fullmatch(r'wss://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?',origin)
 dest=origin+'/v1/play'
games=['rabbit'] if '--rabbit' in sys.argv else ['sand'] if any(f in sys.argv for f in ('--sand','--world','--native-sand')) else 'blade ice drift air box papa slime sand rabbit'.split()
movies=('blade','ice','papa','slime','box','rabbit')
land=['drift',*movies]
release=zipfile.ZipFile(apk)
asset={f[7:]:f for f in release.namelist() if f.startswith('assets/')}
assert set(asset).issuperset(['app.js','style.css','index.html'])
assert dest.encode() in release.read(asset['app.js'])
if direct:
 csp=csp.replace('wss://games.example.invalid',relay)
 assert relay+'/v1/play' in csp and relay+'/v1/browse' in csp
assert 'wss://' in csp and base in csp
assert 'frame-src '+base+'flash/runtime.html '+base+'sand/runtime.html;' in csp and 'unsafe-eval' not in csp
assert "script-src "+base+"sand/ 'unsafe-eval';" in sand_csp and sand_csp.endswith('connect-src '+base+'sand/')
assert all(x not in sand_csp for x in ('wss://','/flash/'))
assert "frame-src 'none'" in sand_csp and "worker-src 'none'" in sand_csp
assert "script-src "+base+"flash/ 'wasm-unsafe-eval';" in flash_csp
assert "connect-src "+base+"flash/" in flash_csp and 'wss://' not in flash_csp and "'unsafe-eval'" not in flash_csp
assert b'arcadeQA' not in release.read(asset['app.js']) and b'127.0.0.1' not in release.read(asset['app.js'])
verbose=os.getenv('VERBOSE')
faults=[];sockets={};tasks=set();snapshots={};commands={};frames={};call_audio={};call_video={}
def fault(*msg):
 print('ERROR',str(msg)[:350],flush=True);faults.append(msg)
def console(m):
 # This exact legacy advertising request is rejected by Ruffle before
 # a fetch. An actual request to any unbundled resource still fails below.
 if 'Error during movie loading' in m.text and 'BlockedHost("*.mochiads.com")' in m.text:return
 if m.type=='error':fault(m.type,m.text)
 elif verbose:print(m.type,m.text[:90])
mime={'.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm',
      '.swf':'application/x-shockwave-flash','.xml':'application/xml'}
async def load(route):
 url=route.request.url.partition('#')[0]
 name=unquote(url[len(base):].partition('?')[0]) if url.startswith(base) else ''
 runtime={constants['RUNTIME']:flash_csp,constants['SAND_RUNTIME']:sand_csp}.get(url.partition('#')[0])
 if route.request.method!='GET' or name not in asset or (name.endswith('.html') and name!='index.html' and not runtime):
  fault('unexpected request',url[:100]);await route.abort();return
 h={'Content-Security-Policy':runtime or csp,'X-Frame-Options':'SAMEORIGIN' if runtime else 'DENY',
    'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin',
    'Referrer-Policy':'no-referrer','Permissions-Policy':('camera=(self), microphone=(self)' if name=='index.html' else 'camera=(), microphone=()')+', geolocation=(), payment=(), usb=()'}
 content_type=mime.get(Path(name).suffix.lower()) or mimetypes.guess_type(name)[0] or 'application/octet-stream'
 if name.startswith('sand/') and name.endswith(('.txt','.dbbin')):content_type='application/octet-stream'
 await route.fulfill(status=200,body=release.read(asset[name]),content_type=content_type,headers=h)
async def bridge(route,p,queue):
 try:
  extra=route.url.endswith('/browse')
  async with websockets.connect('ws://127.0.0.1:'+str(int(os.getenv('QA_PORT',4316)))+('/v1/browse' if extra else '/v1/play')) as sock:
   if not extra:sockets[p]=sock
   async def forward():
    while True:
     item=await queue.get()
     if item is None:
      await sock.close()
      return
     if isinstance(item,str) and not extra:
      v=json.loads(item)
      if v.get('t')=='i':commands.setdefault(p,[]).append(v['a'])
     await sock.send(item)
   sender=asyncio.create_task(forward())
   try:
    async for msg in sock:
     if isinstance(msg,str) and extra:assert msg=='ready'
     elif isinstance(msg,str):
      frame=json.loads(msg)
      if frame.get('t')=='snap':snapshots[p]=frame['s']
     elif msg[:1]==b'C':
      bucket=call_audio if msg[1] in (2,5) else call_video
      bucket[p]=bucket.get(p,0)+1
     elif msg[:1]==b'F' and msg[1] in (1,3,4):
      frames[p]=frames.get(p,0)+1
     route.send(msg)
   finally:
    sender.cancel()
    with contextlib.suppress(asyncio.CancelledError,websockets.ConnectionClosed):await sender
 except websockets.ConnectionClosed:pass
 except Exception as e:fault('bridge',type(e).__name__,str(e)[:130])
 finally:
  with contextlib.suppress(Exception):await route.close(code=1000,reason='test')
def start_bridge(route,p):
 # Install BEFORE returning from the route hook. Otherwise Chromium can
 # send the first message while the harness is still opening localhost.
 queue=asyncio.Queue()
 route.on_message(queue.put_nowait)
 route.on_close(lambda *args:queue.put_nowait(None))
 t=asyncio.create_task(bridge(route,p,queue));tasks.add(t);t.add_done_callback(tasks.discard)
async def browser(play):
 media=any(flag in sys.argv for flag in ('--calls','--cinema','--spectate','--native-sand'))
 return await play.chromium.launch(executable_path='/usr/bin/chromium',headless=True,
 args=(['--ignore-certificate-errors-spki-list='+os.environ['QA_TLS_SPKI']]+(['--no-proxy-server','--host-resolver-rules=MAP appassets.androidplatform.net 127.0.0.1:4523'] if os.getenv('QA_WORKLET') else []) if direct else [])+(['--use-fake-device-for-media-stream'+('=fps=30' if '--camera30' in sys.argv else ''),'--use-fake-ui-for-media-stream'] if media else [])+['--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding',
       '--disable-gpu-compositing','--disable-accelerated-2d-canvas','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'])
async def create(b,slot,storage=None):
 p=await b.new_page(storage_state=storage,viewport={'width':393,'height':852},is_mobile=True,has_touch=True,device_scale_factor=1)
 p.set_default_timeout(29000)
 if '--call-full' in sys.argv:
  await p.add_init_script("localStorage.setItem('duo_callQuality','5')")
 if '--call-360' in sys.argv:
  await p.add_init_script("localStorage.setItem('duo_callQuality','2')")
 if '--frame-stats' in sys.argv:
  # Observe delivered inset callbacks, not just packets sent. Handle
  # track replacements and the canvas path during rotation/recovery.
  await p.add_init_script("""(()=>{
    window.insetTimes=[];
    window.incomingHeights={};
    let last=-1;
    const log=()=>{
     const t=performance.timeOrigin+performance.now();
     if(t-last>3)insetTimes.push(t);
     last=t
    };
    const proto=HTMLVideoElement.prototype,orig=proto.requestVideoFrameCallback;
    if(orig)proto.requestVideoFrameCallback=function(cb){
     if(!this.classList.contains('cw-inset'))return orig.call(this,cb);
     return orig.call(this,(at,metadata)=>{
      cb(at,metadata);
      if(this.isConnected&&this.style.visibility==='visible')log()
     })
    };
    const ctx=CanvasRenderingContext2D.prototype,draw=ctx.drawImage;
    ctx.drawImage=function(...args){
     const result=draw.apply(this,args);
     if(this.canvas.parentElement?.classList.contains('cw-stage'))log();
     return result
    };
   })()""")
 if '--observe-pipeline' in sys.argv:
  await p.add_init_script("""(()=>{
    const timers=window.timers={open:0,submitted:0,received:0,key:0,stop:0,errors:0,wait:[],depth:[]};
    if(!globalThis.VideoDecoder)return;
    window.VideoDecoder=new Proxy(window.VideoDecoder,{construct(F,[cfg]){
     const starts=new Map();
     let observe=false;
     const decoder=new F({...cfg,output:f=>{
       if(observe){timers.received++;const t=starts.get(f.timestamp);if(t!=null)timers.wait.push(Math.round(performance.now()-t));starts.delete(f.timestamp)}
       cfg.output(f)
     },error:e=>{if(observe)timers.errors++;cfg.error(e)}});
     const close=decoder.close.bind(decoder),decode=decoder.decode.bind(decoder),configure=decoder.configure.bind(decoder);
     decoder.configure=c=>{observe=c.codedWidth===1280&&c.codedHeight===912;if(observe)timers.open++;return configure(c)};
     decoder.decode=x=>{if(observe){timers.submitted++;if(x.type==='key')timers.key++;starts.set(x.timestamp,performance.now());timers.depth.push(starts.size)}return decode(x)};
     decoder.close=()=>{if(observe)timers.stop++;return close()};
     return decoder
    }})
  })()""")
 p.on('console',console)
 p.on('pageerror',lambda e:fault(e.stack))
 await p.route("**/*",load)
 if direct:
  await p.context.grant_permissions(['local-network-access','microphone','camera'],origin='https://appassets.androidplatform.net')
  if "--blade-outage" in sys.argv:
   await p.add_init_script("""window.liveFrames=window.drop=window.skippedPictures=0;window.types={};window.rendered=[];
  const pr=CanvasRenderingContext2D.prototype,drawGame=pr.drawImage;let lastGame=null;
  pr.drawImage=function(f,...rest){
   const out=drawGame.call(this,f,...rest);
   if(this.canvas.id==='board'&&f!==lastGame&&(f instanceof VideoFrame||f instanceof ImageBitmap)){
    rendered.push(performance.timeOrigin+performance.now());lastGame=f
   }
   return out
  };
  """)
  await p.add_init_script("""window.counts=[0,0];window.liveFrames=0;window.WebSocket=class extends WebSocket{
   send(data){
    if(typeof data==='string'&&data.startsWith('{')&&JSON.parse(data).t==='i')window.testMoves=(window.testMoves||0)+1;
    super.send(data)
   }
   constructor(url){
    const path=new URL(url).pathname;
    if(path!='/v1/play'&&path!='/v1/browse')throw Error('test origin');
    super('"""+relay+"""'+path);
    this.addEventListener('message',e=>{
     if(e.data instanceof ArrayBuffer){
      const b=new Uint8Array(e.data);
      if(b[0]===70&&[1,3,4].includes(b[1])){
       if(performance.now()<window.drop){e.stopImmediatePropagation();skippedPictures++;return}
       liveFrames++;if(window.types)types[b[1]]=(types[b[1]]||0)+1
      }
      if(b[0]===67){
       const audio=b[1]===2||b[1]===5;
       counts[audio?0:1]++;
       if(!audio&&window.incomingHeights&&b.length>=18){
        const h=new DataView(b.buffer).getUint16(16);
        incomingHeights[h]=(incomingHeights[h]||0)+1
       }
      }
     }
    })
   }
  }""")
 else:
  await p.route_web_socket(dest,lambda route:start_bridge(route,p))
  await p.route_web_socket(dest.replace('/play','/browse'),lambda route:start_bridge(route,p))
 if '--storage' in sys.argv:
  await p.add_init_script("""window.space={cache:2300000,apk:67000000,blade:5000000,ice:2000000,
    drift:206000,sand:9216648,box:2100000,papa:8500000,air:2000000,slime:1400000,music:13000000,shared:14000000,other:18794000}
   window.Duo={storageStats:()=>JSON.stringify(space),clearGameCache:()=>{const n=space.cache;space.cache=0;return n},
    appStorage:()=>window.sys=true,buzz(){},landscape(){}}
  """)
 if '--cinema' in sys.argv:
  await p.add_init_script("""localStorage.setItem('duo_level-game','7');window.br=[];window.edges=[];window.vols=[];window.prepared=true;window.Duo={mediaLevel:v=>vols.push(v),cinemaReady:()=>window.xtTest||window.prepared,xtReady:()=>!window.xtTest||window.prepared,cinema:(s,k,v)=>{window.sessionID=s;br.push({k,v})},buzz(){},landscape(){},edgeToEdge:v=>edges.push(v),capturePrompt(){return false}};
   window.btOut=[];
   const send=WebSocket.prototype.send;
   WebSocket.prototype.send=function(b){
    if(typeof b==="string"&&b.startsWith("{")){
     const m=JSON.parse(b);
     if(m.t==="keepRoom"||m.t==="cinema")btOut.push(m)
    }else if(typeof b!=="string"&&new Uint8Array(b)[0]===87)btOut.push({t:"picture"});
    return send.call(this,b)
   }""")
 if '--native-sand' in sys.argv and slot==0:
  # Only stub the Android interface. All room, call, encode handoff, receive,
  # rendering, consent and navigation code stays inside the packaged bundle.
  await p.add_init_script("""(()=>{
   if(self!==top)return;
   const a=window.sandTest={token:null,starts:0,stops:0,rect:[],updates:0,held:null,sharing:null,acks:[],faults:[],codecs:[],calls:[],row:[0,0,0,0,0,1],blocked:false,grants:0};
   const check=(t,op)=>{if(!t||t!==a.token)a.faults.push(op+' token')};
   window.Duo={landscape(){},edgeToEdge(){},buzz(){},capturePrompt(){return false},
    sandNativeReady(){return true},sandReport(){a.previews=(a.previews||0)+1},
    sandStart(t){
     if(a.token||!/^[a-f0-9]{32}$/.test(t)||document.getElementById('arena')?.dataset.sandToken!==t)a.faults.push('start');
     a.starts++;a.token=t;a.rect=[];a.held=a.sharing=null;
    },
    sandRect(t,r){
     check(t,'rect');a.rect=JSON.parse(r);a.updates++;
     if(a.rect.length!==8||a.rect.some(x=>!Number.isFinite(x)||x<0||x>1))a.faults.push('bounds');
    },
    sandState(t,held,sharing){
     check(t,'state');a.held=held;a.sharing=sharing;
     if(held&&sharing)a.faults.push('share on hold');
    },
    sandVolume(t,v){check(t,'volume');if(!Number.isInteger(v)||v<0||v>100)a.faults.push('volume')},
    sandDrawRate(){return -1},
    sandCodec(t,active){check(t,'codec');a.codecs.push(active)},
    sandWallet(t,ticket,op,before,magnet,coins,next){
     check(t,'wallet');a.calls.push(op);
     if(!Number.isSafeInteger(ticket)||ticket<1||ticket>1000000)a.faults.push('ticket');
     if(op==='touch'||op==='block'){a.blocked=op==='block';return}
     if(a.held)a.faults.push('read on hold');
     if(op==='init'&&!a.grants){a.row=[520,3,3,3,0,1];a.grants++}
     if(op==='return'){
      if(!a.blocked||a.row[0]!==before||a.row[3]!==magnet)a.faults.push('unmatched balance');
      else {a.row[0]=coins;a.row[3]=next}
     }else if(op!=='init'&&op!=='read')a.faults.push('unknown wallet operation');
     const copy=a.row.slice();
     setTimeout(()=>window.duoSandWallet?.(t,ticket,copy),4);
    },
    sandAck(t,id,busy){check(t,'ack');a.acks.push([id,busy])},
    sandEnd(t){check(t,'end');a.token=null;a.stops++}
   };
   // A synthetic, two-colour JPEG makes stale or blank frame delivery visible.
   window.sandJpeg=(id,flip=false,t=a.token)=>{
    const c=document.createElement('canvas');c.width=360;c.height=720;
    const x=c.getContext('2d');
    x.fillStyle='#21db52';x.fillRect(0,0,360,720);
    x.fillStyle='#e72c26';x.fillRect(flip?180:0,0,180,720);
    window.duoSandFrame(t,id,c.toDataURL('image/jpeg',.85).split(',')[1],360,720,7);
   };
  })()""")
 await p.goto(base+'index.html')
 await p.locator('.spot').wait_for()
 await p.locator('.dot.ok').first.wait_for()
 assert not await p.evaluate("Boolean(window.arcadeQA)")
 return p
async def tap(p,k):
 sel=p.locator('[data-action="'+k+'"]:visible').first
 await sel.tap()
async def shot(p,name):
 await asyncio.sleep(.16)
 await p.screenshot(path=out/('release-'+name+'.png'),animations='disabled')
async def lobby(p,q,k):
 await tap(p,'detail/'+k);await tap(p,'create/'+k)
 code=await p.locator('.copycode strong').inner_text()
 await tap(q,'join')
 await q.locator('#code').fill(code)
 await q.locator('#enter button').tap()
 await q.locator('.room-code').wait_for()
 await asyncio.sleep(.17)
 await tap(p,'ready');await tap(q,'ready')
 await asyncio.gather(*(board(j,k) for j in [p,q]))
async def board(p,k):
 if k=='sand':
  await p.wait_for_function("""()=>{
   const f=document.querySelector('.sand-wrap iframe[data-active]')?.contentWindow
   const canvas=f?.document.getElementById('GameCanvas')
   return f?.sandControl?.ready&&(Number(canvas?.dataset.frames)>0||
     (f.sandDirector?.getScene?.()?.name==='game'&&!!localStorage.duo_sand_save))
  }""",timeout=45000)
  await p.locator('.sand-load').wait_for(state='hidden')
  await asyncio.sleep(2)
  return
 await p.wait_for_selector('#board')
 if k in land:await p.set_viewport_size({'width':844,'height':390})
 await p.locator('#count').wait_for(state='hidden',timeout=37000)
 await asyncio.sleep(.35)
 assert await p.locator('#board').is_visible()
async def movie_ready(p):
 # Only the host owns the child frame. Give WASM time to start before
 # capturing the canvas or exiting the room during a cold load.
 await p.wait_for_function("""() => {
  const frame=document.querySelector('iframe[src="flash/runtime.html"]')
  const canvas=frame?.contentWindow?.duoMovie?.surface()
  return ['550x400','550x550','640x480','700x416','720x450'].includes(canvas?.width+'x'+canvas?.height)
 }""",timeout=35000)
 await asyncio.sleep(.5)
async def quit(p):
 await tap(p,'menu')
 await tap(p,'quit')
 await tap(p,'leave')
 await p.set_viewport_size({'width':393,'height':852})
 await p.locator('.spot').wait_for()
async def point(p,x,y):
 b=await p.locator('#board').bounding_box()
 await p.touchscreen.tap(b['x']+b['width']*x/1280,b['y']+b['height']*y/720)
async def air_duo(p,q):
 # Both seats share one simulation. Verify independent swipes and bombs
 # using only the public touch surface and the server's serialized views.
 for page,delta in [(p,65),(q,-68)]:
  b=await page.locator('#board').bounding_box()
  x=b['x']+b['width']*.5;y=b['y']+b['height']*.79
  await page.mouse.move(x,y);await page.mouse.down()
  await page.mouse.move(x+delta,y-35,steps=6);await page.mouse.up()
  await page.touchscreen.tap(b['x']+b['width']*.1,b['y']+b['height']*.925)
 await asyncio.sleep(.35)
 for page in (p,q):
  assert len(snapshots[page]['p'])==2 and not snapshots[page]['solo']
  assert any('x' in a for a in commands[page]) and any(a.get('bomb')==1 for a in commands[page])
 await shot(q,'air-pair')

async def smoke(p,q,k):
 commands.clear();snapshots.clear()
 before=frames.get(q,0)
 await lobby(p,q,k)
 if k in movies:
  await movie_ready(p)
  for _ in range(160):
   if frames.get(q,0)>before+2:break
   await asyncio.sleep(.1)
  assert frames.get(q,0)>before+2,'missing guest video'
  await shot(q,k+'-guest')
 await shot(p,k+'-net')
 if k=='air':await air_duo(p,q)
 if k=='drift':
  await sockets[q].close()
  await q.locator('#pause').wait_for(state='visible')
  await q.locator('#pause').wait_for(state='hidden')
  await shot(q,k+'-rejoin')
 await quit(p)
 await q.set_viewport_size({'width':393,'height':852})
 await q.locator('.room-code').wait_for()
 await tap(q,'quit');await tap(q,'leave')
 await q.locator('.spot').wait_for()
 print('room',k,'ok',len(faults),flush=True)
async def practice(p,k,i):
 await tap(p,'detail/'+k)
 await tap(p,'practice/'+k)
 if k not in ('sand','rabbit'):await tap(p,'solo'+str(0 if k in movies or k=='air' else i%2)+'/'+k)
 await board(p,k)
 if k=='sand':await sand_hit(p,'continue')
 if k in movies:await movie_ready(p)
 await shot(p,k+'-cpu')
 await quit(p)
 print('practice',k,i,flush=True)
async def talk(p,q):
 game='box' if '--box' in sys.argv else 'ice' if '--ice' in sys.argv else 'blade'
 # Two independent synthetic devices. Test signed assets with the Android
 # frame policies and an actual game + video + audio in the same room.
 async def do(j,k):await j.locator('[data-cmd="'+k+'"]:visible').first.tap()
 await tap(p,'friends')
 await p.locator('[data-action^="create/"]').first.tap()
 code=await p.locator('.copycode strong').inner_text()
 await tap(q,'join');await q.fill('#code',code);await q.locator('#enter button').tap()
 await q.locator('.room-code').wait_for()
 await p.locator('.lineup .absent').wait_for(state='hidden')
 await tap(p,'call');await do(p,'video');await do(q,'video')
 for page in (p,q):
  await page.wait_for_function('() => document.querySelector(".cw-stage canvas").width>100&&document.querySelector(".cw-silhouette").hidden')
  await do(page,'close')
 await tap(p,'chooseNew');await tap(p,'detail/'+game);await tap(p,'choose/'+game)
 await q.locator('.roomcard').filter(has_text={'ice':'坏蛋冰淇淋','box':'僵尸危机','blade':'双刃战士'}[game]).wait_for()
 await tap(p,'ready');await tap(q,'ready')
 await asyncio.gather(board(p,game),board(q,game))
 await movie_ready(p)
 if '--blade-outage' in sys.argv:
  assert game=='blade'
  return await blade_outage(p,q,do,code)
 call_video.clear();call_audio.clear();frames.clear()
 for i in range(120):
  if all(call_video.get(j,0)>2 and call_audio.get(j,0)>3 for j in [p,q]) and frames.get(q,0)>2:break
  await asyncio.sleep(.15)
 else:raise RuntimeError('Missing concurrent media')
 await shot(q,'call-mini')
 await q.locator('.cw-move').tap()
 assert not await q.locator('.cw-settings').is_visible()
 await shot(q,'call-compact')
 await do(q,'more')
 await q.wait_for_function('()=>/帧.秒/.test(document.querySelector(".cw-codec")?.textContent||"")')
 assert await q.locator('.cw-options option').evaluate_all('es=>es.map(e=>e.value)')==['0','2','4','5']
 for tier in ('5','0','4','2'):
  await q.locator('.cw-options select').select_option(tier)
  assert await q.evaluate('localStorage.getItem("duo_callQuality")')==tier
 await shot(q,'call-landscape')
 for kind,n in [('game',19),('call',74)]:
  slider=q.locator('#duocall [data-level="'+kind+'"]')
  await slider.fill(str(n))
  assert await q.evaluate('(k)=>localStorage.getItem("duo_level-"+k)',kind)==str(n)
 await do(q,'end')
 await p.locator('#duocall').wait_for(state='hidden')
 assert not faults,faults[:2]
 print(game,'Signed assets: simultaneous call audio/video, game, orientation, faders and hangup OK',flush=True)
async def blade_outage(p,q,do,code):
 # Track the same release app through peer input, incoming pictures,
 # call overlay, a deliberate transport stall and the room transition.
 async def until(page,condition,timeout,arg=None):
  deadline=time.monotonic()+timeout/1000
  while not await page.evaluate(condition,arg):
   if time.monotonic()>=deadline:raise TimeoutError('Missing observable '+condition)
   await asyncio.sleep(.045)
 f=p.frames[1]
 await until(f,"typeof duoMovie.statue==='function'",timeout=55000)
 await f.evaluate("""window.hit=[];for(const name of ['keydown','keyup'])window.addEventListener(name,e=>{
   if(!e.isTrusted)hit.push([name,e.code,performance.timeOrigin+performance.now()])
 },true)""")
 await q.evaluate("""window.taps=[];window.addEventListener('pointerdown',e=>{taps.push(performance.timeOrigin+performance.now())},true)""")
 await until(q,"liveFrames>=2 && rendered.length>=1",timeout=22000)
 for j in (p,q):await j.evaluate("counts=[0,0];insetTimes=[];types={};liveFrames=0;rendered=[]")
 begin=await q.evaluate('performance.timeOrigin+performance.now()')
 async def attack():
  await f.evaluate('hit=[]')
  await q.touchscreen.tap(772,297)
  await until(f,"""()=>hit.some(x=>x[0]==='keyup'&&x[1]==='KeyG')""",timeout=7000)
  t=await q.evaluate("taps.at(-1)")
  result=await f.evaluate("hit.find(x=>x[0]==='keydown'&&x[1]==='KeyG')?.[2]")
  assert result and t
  return round(result-t,1)
 ret=[]
 for n in range(6):
  ret.append(await attack());await asyncio.sleep(.13)
 await asyncio.sleep(2)
 middle=await q.evaluate("({times:rendered.length,types,liveFrames,seconds:performance.timeOrigin+performance.now()})")
 print('Before injection. Guest taps to movie keydown (ms)',ret,'display',middle['times'],'frames',middle['types'],'span',round(middle['seconds']-begin),flush=True)
 t=await q.evaluate("()=>{drop=performance.now()+5370;return drop+performance.timeOrigin}")
 await asyncio.sleep(1.3)
 a=await attack();print('During picture outage, guest press+release OK, down ms',a,flush=True)
 await asyncio.sleep(4.6)
 await until(q,"t=>rendered.filter(x=>x>t).length>=4",arg=t,timeout=20000)
 await asyncio.sleep(2)
 print('Recovery (ms), browser draws',await q.evaluate("t=>[Math.round(rendered.find(v=>v>t)-t),rendered.filter(v=>v>t).length,types,skippedPictures]",t),flush=True)
 assert await q.evaluate("skippedPictures>0")
 ret=await attack()
 print('After recovery input ms',ret,flush=True)
 for j in (p,q):
  counts=await j.evaluate("({calls:counts,draws:insetTimes.length})")
  print('Peer delivered',counts,flush=True)
  assert min(counts['calls'])>=3 and counts['draws']>=3
  assert await j.locator('#duocall.cw-live').is_visible()
 await tap(q,'menu');await tap(q,'quit');await tap(q,'returnLobby')
 for j in (p,q):
  await j.locator('.room-code').wait_for()
  assert await j.locator('.copycode strong').inner_text()==code
  assert await j.locator('#duocall.cw-live').is_visible()
  await j.evaluate("counts=[0,0];insetTimes=[]")
 for j in (p,q):await until(j,"counts[0]>4&&counts[1]>=2&&insetTimes.length>=2",timeout=16000)
 await q.locator('.cw-move').tap()
 await do(q,'end')
 await p.locator('#duocall').wait_for(state='hidden')
 await q.locator('#duocall').wait_for(state='hidden')
 assert not faults,faults[:1]
 print('Guest exit, both calls uninterrupted, then explicit hangup, OK',flush=True)

async def blade_controls(b,p):
 await tap(p,'detail/blade')
 for n in range(7):
  await tap(p,'myths/'+str(n))
  assert str(n+1)+' / 7' in await p.locator('.myth-page').inner_text()
 await tap(p,'close')
 await tap(p,'arrange')
 await p.locator('.ba-turned').wait_for()
 await p.set_viewport_size({'width':844,'height':390})
 await p.locator('.ba-turned').wait_for(state='hidden')
 async def drag(x,y,x2,y2):
  await p.mouse.move(x,y);await p.mouse.down()
  await p.mouse.move(x2,y2,steps=6);await p.mouse.up()
 async def keys():
  return await p.evaluate("JSON.parse(localStorage.getItem('duo_prefs')||'{}').bladeKeys||null")
 assert await p.locator('.ba-tools output').inner_text()=='50%'
 await shot(p,'blade-editor')
 await drag(106,260,137,223)
 await p.locator('.ba-range').fill('80')
 await p.locator('.ba-less').tap()
 assert await p.locator('.ba-tools output').inner_text()=='75%'
 await drag(774,298,695,294)
 await p.locator('.ba-range').fill('125')
 assert await p.locator('.ba-tools output').inner_text()=='125%'
 await shot(p,'blade-layout')
 await p.locator('.ba-try').tap()
 await p.mouse.move(108,215);await p.mouse.down()
 await p.mouse.move(342,278,steps=5)
 await shot(p,'blade-anchor')
 await p.mouse.up()
 await p.locator('.ba-try').tap()
 await p.locator('[data-control="3"]').tap()
 assert await p.locator('.ba-tools output').inner_text()=='75%'
 await p.locator('.ba-save').tap()
 saved=await keys()
 assert saved and saved['v']==2 and len(saved['keys'])==3 and saved['keys'][0][0]<.45,saved
 assert .35<saved['stick'][0]<.61 and abs(saved['stick'][2]-1.25)<.012,saved
 assert abs(saved['keys'][0][2]-1.25)<.001,saved
 await p.set_viewport_size({'width':393,'height':852})
 # Recreate the client from persistent storage without copying session state.
 state=await p.context.storage_state()
 await p.context.close()
 p=await create(b,0,state)
 await tap(p,'detail/blade');await tap(p,'practice/blade');await tap(p,'solo0/blade')
 await board(p,'blade')
 await movie_ready(p)
 f=p.frames[1]
 await f.wait_for_function("duoMovie.surface()?.width===550")
 await f.evaluate("window.events=[];window.addEventListener('keydown',e=>events.push(e.code),true)")
 # The original radius is ~49px. Only the scaled hit target reaches 58px
 # to the left of the centre, inside the movie where no extra slop applies.
 await p.touchscreen.tap(637,294)
 await asyncio.sleep(.15)
 assert 'Comma' in await f.evaluate('events'), 'saved attack button was inactive'
 await p.mouse.move(92,222);await p.mouse.down()
 await p.mouse.move(337,222,steps=5);await p.mouse.move(123,222,steps=4)
 await asyncio.sleep(.15)
 assert 'ArrowRight' in await f.evaluate('events') and 'ArrowLeft' not in await f.evaluate('events')
 await p.mouse.move(57,222)
 await asyncio.sleep(.1)
 assert 'ArrowLeft' in await f.evaluate('events')
 await p.mouse.up()
 await tap(p,'menu');await tap(p,'arrange')
 assert await p.locator('.ba-tools output').inner_text()=='75%'
 await p.locator('.ba-reset').tap();await tap(p,'close')
 assert await keys()==saved
 await tap(p,'menu');await tap(p,'arrange')
 await p.locator('.ba-reset').tap();await p.locator('.ba-save').tap()
 assert await keys() is None
 await quit(p)
 print('Blade: rotated editor, idle stick, anchored swipe, saved 125% hitbox, cancel and reset OK',flush=True)

async def special_controls(p,q):
 # Independent mobile contexts in a real room. Inspect the key events
 # delivered to the host movie, not just the bits sent by the other user.
 for game in ('blade','ice','box','papa','slime'):
  both=game in ('blade','ice','box')
  if both:
   await lobby(p,q,game)
  else:
   await tap(p,'detail/'+game);await tap(p,'practice/'+game)
   await tap(p,'solo0/'+game);await board(p,game)
  await movie_ready(p)
  f=p.frames[1]
  await f.wait_for_function("typeof duoMovie.statue==='function'")
  await f.evaluate("""window.edges=[];for(const name of ['keydown','keyup'])window.addEventListener(name,e=>{
    if(!e.isTrusted)edges.push((name==='keydown'?'+':'-')+e.code)
  },true)""")
  async def check(page,x,y,expected):
   await f.evaluate("edges.length=0")
   await page.touchscreen.tap(x,y)
   await f.wait_for_function("keys=>keys.every(k=>edges.includes('+'+k)&&edges.includes('-'+k))",arg=expected,timeout=4300)
   data=await f.evaluate('edges.slice()')
   assert not any(v[1:] not in expected for v in data),(game,expected,data)
  if game=='blade':
   await check(q,772,297,['KeyG'])
   await check(q,791,188,['KeyH'])
   await check(q,740,107,['KeyG','KeyH'])
   await check(p,740,107,['Comma','Period'])
  elif game=='box':
   for device,keys in ((p,['Slash','Period','Comma']),(q,['Space','KeyE','KeyQ'])):
    for x,y,key in zip([745,781,745],[308,207,118],keys):await check(device,x,y,[key])
  elif game=='ice':
   await check(q,731,252,['KeyF'])
   await check(p,731,252,['Space'])
  elif game=='papa':
   await check(p,795,308,['Space'])
   await check(p,800,207,['ArrowUp'])
   await check(p,795,118,['ArrowDown'])
  else:
   await check(p,745,308,['ArrowUp'])
   await check(p,781,207,['ArrowDown'])
   await check(p,745,118,['Space'])
   await check(p,763,46,['KeyP'])
  for device in ([p,q] if both else [p]):
   await f.evaluate('edges.length=0')
   await device.mouse.move(100,270);await device.mouse.down()
   await device.mouse.move(203,271,steps=5)
   await device.mouse.up()
   code='ArrowRight' if device==p else 'KeyD'
   await f.wait_for_function("k=>edges.includes('+'+k)&&edges.includes('-'+k)",arg=code,timeout=4400)
   assert not await f.evaluate("edges.includes('+ArrowDown')||edges.includes('+KeyS')")
  if both:
   assert not await q.locator('iframe[src="flash/runtime.html"],.sand-wrap iframe[data-active]').count()
   await shot(q,'special-'+game+'-guest')
  await shot(p,'special-'+game)
  await quit(p)
  if both:
   await q.set_viewport_size({'width':393,'height':852})
   await q.locator('.room-code').wait_for()
   await tap(q,'quit');await tap(q,'leave')
   await q.locator('.spot').wait_for()
  assert not faults,faults[:2]
  print('Verified movie input',game,'both seats' if both else 'single player',flush=True)

async def flash_controls(p):
 # Open the installed editor in every game, keep a separate save per game.
 assert not await p.locator('[data-action="detail/conquest"]').count()
 for idx,k in enumerate(('ice','box','papa','slime')):
  await tap(p,'detail/'+k)
  await tap(p,'arrange')
  await p.locator('#flashArrange canvas').wait_for()
  await p.set_viewport_size({'width':1500,'height':1060} if idx==2 else {'width':844,'height':390})
  assert await p.locator('.fa-tools output').inner_text()=='50%'
  await p.locator('.fa-options [data-control="16"]').tap()
  assert await p.locator('.fa-options button').count()==(4 if k=='ice' else 6)
  await p.locator('.fa-range').fill(str(78+idx))
  await p.locator('.fa-try').tap()
  await p.locator('.fa-try').tap()
  await shot(p,k+'-layout')
  await p.locator('.fa-save').tap()
  await p.set_viewport_size({'width':393,'height':852})
  items=await p.evaluate('k=>JSON.parse(localStorage.duo_prefs)[k+"Keys"].items',k)
  assert abs(items['16'][2]-(78+idx)/100)<.015,items
  await tap(p,'arrange');await p.locator('.fa-reset').tap();await tap(p,'close')
  assert items==await p.evaluate('k=>JSON.parse(localStorage.duo_prefs)[k+"Keys"].items',k)
  await tap(p,'home')
 assert not faults,faults[:2]
 await tap(p,'detail/box');await tap(p,'practice/box');await tap(p,'solo0/box')
 await board(p,'box');await movie_ready(p)
 f=p.frames[1]
 await f.evaluate("""window.traceKeys=[];for(const name of ['keydown','keyup'])window.addEventListener(name,e=>{
 if(!e.isTrusted)traceKeys.push(name+'-'+e.code)
 },true)""")
 await p.keyboard.down('ArrowRight')
 await asyncio.sleep(.13);await p.keyboard.up('ArrowRight')
 await asyncio.sleep(.2)
 await tap(p,'menu');await tap(p,'keyboard')
 await p.locator('#game-keyboard [data-code=Enter]').tap()
 await p.locator('#game-keyboard [data-code=Space]').tap()
 await p.locator('#game-keyboard [data-set=digits]').tap()
 await p.locator('#game-keyboard [data-code=Digit3]').tap()
 await shot(p,'numeric-keys')
 await p.locator('#game-keyboard [data-set=letters]').tap()
 await p.locator('#game-keyboard [data-code=KeyA]').tap()
 await p.locator('[data-kb=fold]').tap()
 await p.locator('[data-kb=fold]').tap()
 await p.locator('[data-kb=close]').tap()
 await asyncio.sleep(.17)
 keys=await f.evaluate('traceKeys')
 assert 'keydown-Space' not in keys,keys
 for code in ['ArrowRight','Enter','Slash','Digit3','ArrowLeft']:
  assert 'keydown-'+code in keys and 'keyup-'+code in keys,(code,keys)
 assert not await p.locator('#game-keyboard').count()
 await quit(p)
 assert not faults,faults[:2]
 print('Flash layouts saved separately, cancel, test pad, physical keyboard, virtual Enter, digit, letter, hide and dismiss OK',flush=True)

async def storage(p):
 # Only disposable browser data. Verify the APK's UI and the delete allowlist
 # without touching the user's web storage or an Android cache.
 prefix='appassets.androidplatform.net/ui/flash/'
 targets={'duo_sand_save':'{}','duo_slot_conquest':'{"label":"第一章 <test>","data":{"test":1}}',
          'duo_slot_sky':'old','duo_seat_drift':'1',
          prefix+'slime.swf/slime_laboratory_005':'slime',prefix+'box.swf/BXHD_2PLAY_6':'box',
          'appassets.androidplatform.net//PapaLouie2_3':'third','appassets.androidplatform.net//PapaLouie2_1':'first',
          prefix+'ice.swf/so_badicecream1':'test',prefix+'blade.swf/so_doubleedged1':'test'}
 keep={prefix+'ice.swf/so_badicecream':'sound',prefix+'blade.swf/so_doubleedged2':'other',
       'appassets.androidplatform.net//PapaLouie2_4':'unknown',prefix+'slime.swf/slime_laboratory_006':'other',
       'duo_sand_save_other':'test','duo_slot_other':'not approved','duo_favorites':'["ice"]'}
 await p.evaluate('(data)=>Object.assign(localStorage,data)',{**targets,**keep})
 keep['duo_self']=await p.evaluate('localStorage.duo_self')
 async def act(k):await p.locator('[data-store="'+k+'"]').tap()
 await tap(p,'me');await tap(p,'storage')
 assert await p.locator('[data-store^=item-]').count()==len(targets)
 assert not await p.locator('test').count()
 assert await p.get_by_role('button',name='删除老爹汉堡店历险记存档位 3',exact=True).count()==1
 await shot(p,'storage')
 await p.set_viewport_size({'width':1500,'height':1060})
 await shot(p,'storage-tablet')
 await act('cache');await act('cancel')
 assert await p.evaluate('space.cache')==2300000
 await act('cache');await act('confirm')
 assert await p.evaluate('space.cache')==0
 await act('item-0');await p.evaluate('duoBack()')
 assert not await p.locator('dialog').is_visible()
 await p.get_by_role('button',name='删除城邦争霸练习存档',exact=True).tap()
 await p.evaluate("localStorage.duo_slot_conquest='changed'")
 await act('confirm')
 assert await p.evaluate('localStorage.duo_slot_conquest')=='changed'
 assert await p.locator('[data-store^=item-]').count()==len(targets)
 for _ in targets:
  await act('item-0');await act('confirm')
 assert not await p.locator('[data-store^=item-]').count()
 for k,v in keep.items():assert await p.evaluate('(k)=>localStorage.getItem(k)',k)==v
 await act('system');assert await p.evaluate('window.sys===true')
 await p.evaluate('duoBack()');await p.locator('.my-profile').wait_for()
 assert not faults,faults[:2]
 print('Storage: 9 local entries, selective removal, change guard, cancel, profile/other data and cache UI OK',flush=True)

async def private_live(p,q):
 # Launch completely locally. Add a room to this round, do not replace it.
 await tap(p,'detail/drift');await tap(p,'practice/drift');await tap(p,'solo0/drift')
 await board(p,'drift')
 source=await p.locator('#board').element_handle()
 async def live(j,k):await j.locator('[data-live="'+k+'"]:visible').first.tap()
 await tap(p,'emotes');await live(p,'create')
 code=await p.locator('[data-live=copy] b').inner_text()
 await tap(q,'join');await q.fill('#code',code);await q.locator('#enter button').tap()
 await live(p,'invite');await live(q,'accept')
 await q.locator('#live-board[data-ready="1"]').wait_for()
 await tap(p,'menu')
 await q.locator('.live-status').filter(has_text='好友已暂停').wait_for()
 await tap(p,'close');await q.locator('.live-status').wait_for(state='hidden')
 await tap(p,'emotes');await live(p,'stop')
 await q.locator('#live-board').wait_for(state='hidden')
 assert await source.evaluate("c=>c.isConnected")
 await tap(p,'menu');await tap(p,'quit');await tap(p,'leave')
 await p.set_viewport_size({'width':393,'height':852})
 await p.locator('.room-code').wait_for()
 # Broadcast from the other seat and terminate consent on background.
 await tap(q,'practice/drift');await tap(q,'solo1/drift');await board(q,'drift')
 await tap(q,'emotes');await live(q,'invite');await live(p,'accept')
 await p.locator('#live-board[data-ready="1"]').wait_for()
 await p.evaluate('duoVisibility(true)')
 await q.locator('.on-air').wait_for(state='hidden')
 assert not await p.locator('#live-board').count()
 assert await q.locator('#board').is_visible()
 assert not faults,faults[:2]
 print('Live: create mid-round, same canvas, pause and resume, switch sides, end on hide OK',flush=True)

async def spectate(p,q):
 # Run all nine solo games in a single two-person lobby. By default retain an
 # audio call; --calls requests video as well and --silent skips the call.
 mode=None if '--silent' in sys.argv else 'video' if '--calls' in sys.argv else 'voice'
 async def live(j,k):
  await j.locator('[data-live="'+k+'"]:visible').first.tap()
 async def call(j,k):
  await j.locator('[data-cmd="'+k+'"]:visible').first.tap()
 async def same_room(j):
  await j.locator('.room-code').wait_for()
  assert await j.locator('.copycode strong').inner_text()==code
  await j.locator('.lineup .absent').wait_for(state='hidden')
 async def check_call():
  if not mode:return
  for j in (p,q):
   assert await j.locator('#duocall.cw-live').is_visible(), 'call ended during solo play'
  for _ in range(80):
   if direct:
    samples=await asyncio.gather(p.evaluate('counts'),q.evaluate('counts'))
    if all(a>0 and (mode!='video' or v>0) for a,v in samples):
     print('Received call audio and video packets during spectating',samples,flush=True)
     return
   elif all(call_audio.get(j,0)>0 and (mode!='video' or call_video.get(j,0)>0) for j in (p,q)):return
   await asyncio.sleep(.1)
  raise AssertionError('missing call media while watching')
 await tap(p,'detail/'+games[0]);await tap(p,'create/'+games[0])
 code=await p.locator('.copycode strong').inner_text()
 await tap(q,'join');await q.fill('#code',code);await q.locator('#enter button').tap()
 await asyncio.gather(same_room(p),same_room(q))
 if mode:
  await tap(p,'call');await call(p,mode);await call(q,mode)
  for j in (p,q):
   await j.locator('#duocall.cw-live').wait_for()
   await call(j,'close')
 for i,k in enumerate(games):
  if i:
   await tap(p,'chooseNew');await tap(p,'detail/'+k);await tap(p,'choose/'+k)
  await tap(p,'practice/'+k)
  if k not in ('sand','rabbit'):await tap(p,'solo0/'+k)
  await board(p,k)
  if k=='sand':await sand_hit(p,'continue')
  if k in movies:await movie_ready(p)
  source=await p.locator('.sand-wrap iframe[data-active]' if k=='sand' else '#board').element_handle()
  await same_room(q)
  if k=='rabbit':
   await p.wait_for_function("()=>document.querySelector('iframe[src=\"flash/runtime.html\"]').contentWindow.duoMovie.riverScene()===16",timeout=70000)
   await asyncio.sleep(2.5)
   await shot(p,'rabbit-menu')
   assert not await p.locator('[data-action=arrange]:visible,[data-action=keyboard]:visible').count()
  assert not await q.locator('#board:visible,#live-board:visible').count()
  await tap(p,'emotes');await live(p,'invite')
  await q.locator('[data-live=accept]:visible').first.wait_for()
  assert not await q.locator('#live-board').is_visible(), 'watch started before acceptance'
  await live(q,'accept')
  if k not in ('air','sand'):await q.set_viewport_size({'width':873,'height':402})
  await q.wait_for_function("""()=>{
    const c=document.querySelector('canvas#live-board');
    if(c?.dataset.ready!=='1'||!c.offsetWidth||c.width<64||c.height<36)return false;
    const sample=document.createElement('canvas');sample.width=16;sample.height=9;
    const ctx=sample.getContext('2d');ctx.drawImage(c,0,0,16,9);
    return new Set(new Uint32Array(ctx.getImageData(0,0,16,9).data.buffer)).size>3
  }""",polling=200,timeout=35000)
  assert not await q.locator('#board').is_visible()
  assert not await q.locator('iframe[src="flash/runtime.html"],.sand-wrap iframe[data-active]').count()
  # Only the source owns the game. A tap on the viewer must not dispatch
  # gameplay input or cause the viewer to enter a second game session.
  commands.clear();call_audio.clear();call_video.clear()
  if direct:
   for j in (p,q):await j.evaluate('()=>{counts.fill(0);window.testMoves=0}')
  rect=await q.locator('#live-board').bounding_box()
  await q.touchscreen.tap(rect['x']+rect['width']*.5,rect['y']+rect['height']*.56)
  await shot(q,k+'-spectator')
  if k=='rabbit':
   # Drive the two original movie buttons through the Android canvas.
   # Full-height 8:5 on phones. On a tablet the spare height becomes a control strip.
   async def river_frame():
    return await p.evaluate("document.querySelector('iframe[src=\"flash/runtime.html\"]').contentWindow.duoMovie.riverScene()")
   for current,target,row in ((16,23,372),(23,29,383)):
    for attempt in range(4):
     if await river_frame()!=current:break
     rect_h=await p.locator('#board').bounding_box()
     w,h=rect_h['width'],rect_h['height'];unit=min(h/720,w/1280)
     scale=min(w/720,h/450)
     y=0 if h-450*scale>=76*unit else (h-450*scale)/2
     await p.touchscreen.tap(rect_h['x']+w*.5,rect_h['y']+y+row*scale)
     for _ in range(18):
      await asyncio.sleep(.2)
      if await river_frame()!=current:break
     if await river_frame()!=current:break
    assert await river_frame()==target,('rabbit scene',current,await river_frame())
    await asyncio.sleep(1.25);await shot(p,'rabbit-'+str(target))
   await point(p,512,656)
   assert not await p.locator('#scrim:visible').count()
   await asyncio.sleep(.6)
   await shot(q,'rabbit-received')
   if '--sustained' in sys.argv:
    await asyncio.sleep(28)
    assert await q.locator('#live-board').is_visible()
   assert await q.evaluate("(c=>c.width===720&&c.height===450||c.width===512&&c.height===320)(document.querySelector('#live-board'))")
   assert not await p.locator('[data-action=keyboard]:visible,[data-action=arrange]:visible').count()
  if k in ('air','sand'):assert await q.evaluate('document.querySelector("#live-board").height>document.querySelector("#live-board").width')
  await check_call()
  assert not commands.get(q),commands.get(q)
  if direct:assert (await q.evaluate('window.testMoves'))==0
  assert await q.locator('#live-board').is_visible()
  if not await q.locator('[data-live=stop]').is_visible():
   await q.touchscreen.tap(rect['x']+rect['width']*.5,rect['y']+rect['height']*.56)
  await live(q,'stop')
  await q.locator('#live-board').wait_for(state='hidden')
  await q.set_viewport_size({'width':393,'height':852})
  await same_room(q)
  await p.locator('#pause').wait_for(state='hidden')
  assert await source.evaluate("c=>c.isConnected && c===document.querySelector('.sand-wrap iframe[data-active], #board:not(.sand-stage #board)') && c.offsetWidth>0")
  await tap(p,'menu');await tap(p,'quit');await tap(p,'leave')
  await p.set_viewport_size({'width':393,'height':852})
  await p.locator('#board').wait_for(state='hidden')
  await asyncio.gather(same_room(p),same_room(q))
  if mode:
   for j in (p,q):assert await j.locator('#duocall.cw-live').is_visible()
  print('spectate',k,mode or 'silent','OK',flush=True)
 if mode:
  await q.locator('.cw-move').tap();await call(q,'end')
  for j in (p,q):await j.locator('#duocall').wait_for(state='hidden')
 assert not faults,faults[:2]

async def cinema(p,q):
 # The bridge reports Android player samples and a synthetic browsing image.
 # WebView UI, signed application assets, calls, protocol and relay are real.
 async def bt(j,name):
  await j.locator('[data-bt="'+name+'"]:visible').first.tap()
 async def inject(j,name,value):
  await j.evaluate('([k,v])=>window.duoBT(sessionID,k,k==="sample"?{...v,stamp:Date.now()}:v)',[name,value])
 async def dock(j,edge,glass):
  # The Android Glass hit area must move and shrink with the status bar.
  await j.wait_for_function("""({edge,glass})=>{
   const d=document.querySelector('.bt-controls');
   if(!d||document.querySelector('.bt-expanded')||(d.dataset.edge||'')!==edge)return false;
   const r=d.getBoundingClientRect();
   if(!r.width||!r.height||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)return false;
   if(edge ? r.width>56 : r.width<75)return false;
   if(!glass)return true;
   const msg=br.filter(m=>m.k==='rects').at(-1);
   if(!msg)return false;
   const boxes=JSON.parse(msg.v),b=boxes[0];
   return b&&[r.left/innerWidth,r.top/innerHeight,r.right/innerWidth,r.bottom/innerHeight]
    .every((v,i)=>Math.abs(v-b[i])<.001)&&boxes.every(([l,t,r,b])=>l>.5||r<.5||t>.5||b<.5)
  }""",arg={'edge':edge,'glass':glass},timeout=6000)
 if '--avc' in sys.argv:
  import subprocess,base64
  raw=subprocess.check_output(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size=1280x912:rate=60','-frames:v','60','-c:v','libx264','-threads','3','-preset','ultrafast','-tune','zerolatency','-b:v','5M','-profile:v','baseline','-x264-params','aud=1:bframes=0:scenecut=0','-f','h264','-'])
  clip=[base64.b64encode(part).decode() for part in re.split(b'(?=\x00\x00\x00\x01\x09)',raw) if part]
  assert len(clip)==60
  for j in (p,q):await j.evaluate("Duo.browseHz=()=>120")
 xt='--xt' in sys.argv
 entry='cinema/xt' if xt else 'cinema'
 prefix='xt:' if xt else ''
 if xt:
  for j in (p,q):await j.evaluate('window.xtTest=true')
  await shot(p,'xt-home')
  await p.set_viewport_size({'width':1500,'height':1060})
  await shot(p,'xt-tablet')
  await p.set_viewport_size({'width':393,'height':852})
 await p.evaluate('window.prepared=false')
 await tap(p,entry);await shot(p,'cinema-first')
 assert ('XT' if xt else 'BT') in await p.locator('.bt-ticket').inner_text()
 assert await p.locator('[data-bt=local]').is_visible()
 assert not await p.locator('[data-bt=create]').count()
 await bt(p,'close')
 await p.evaluate('window.prepared=true')
 await tap(p,entry);await shot(p,'cinema-intro')
 await bt(p,'create')
 code=await p.locator('.copycode strong').inner_text()
 assert '先自己看' in await p.locator('.cinema-entry').inner_text()
 await shot(p,'cinema-alone')
 await tap(p,entry)
 await p.wait_for_function('(v)=>br.some(x=>x.k==="begin"&&x.v===v)',arg=prefix+'local')
 await inject(p,'surface',True)
 assert await p.evaluate('btOut.length===1&&btOut[0].t==="keepRoom"&&Object.keys(btOut[0]).length===1')
 assert not await p.locator('[data-bt=keys],.bt-arrows,[data-bt=share]').count()
 # A full system sheet can stop a private player. Native resumes the
 # same surface, without asking the page to reopen the player or share.
 await p.evaluate('duoVisibility(true)')
 await p.evaluate('duoVisibility(false)')
 await inject(p,'surface',True)
 assert await p.evaluate('br.filter(v=>v.k==="begin").length===1&&!br.some(v=>v.k==="end"||v.k==="share")')
 assert await p.evaluate('vols.length>0&&vols.every(v=>v===65)')
 await dock(p,'',True)
 bar=await p.locator('.bt-badge').bounding_box()
 await p.mouse.move(bar['x']+bar['width']/2,bar['y']+bar['height']/2)
 await p.mouse.down();await p.mouse.move(389,537,steps=8);await p.mouse.up()
 await dock(p,'right',True)
 assert await p.locator('.bt-private .bt-badge').filter(has_text='仅自己可见').is_visible()
 await bt(p,'menu');await dock(p,'',True)
 assert await p.evaluate('btOut.length===1&&btOut[0].t==="keepRoom"')
 await p.evaluate('duoBack()')
 assert await p.evaluate('br.some(v=>v.k==="back") && !br.some(v=>v.k==="key")')
 await inject(p,'returned',None)
 await p.locator('#cinema').wait_for(state='hidden')
 assert code==await p.locator('.copycode strong').inner_text()
 await p.evaluate('br.length=btOut.length=0')
 await tap(p,entry)
 await p.set_viewport_size({'width':1500,'height':1060} if '--tablet-host' in sys.argv else {'width':844,'height':390})
 await inject(p,'surface',True)
 await tap(q,'join');await q.fill('#code',code);await q.locator('#enter button').tap()
 await q.locator('.room-code').wait_for()
 await p.wait_for_function('()=>document.querySelector("[data-bt=share]")!==null')
 await inject(p,'jpeg','/9j/2Q==')
 await inject(p,'sample',dict(id='vod:BV1xx411c79H:13:0',bvid='BV1xx411c79H',aid=2,cid=13,ep=0,room=0,live=False,
                              ready=True,speed=1,ms=12000,duration=450000,play=True,running=True))
 assert await p.evaluate('btOut.length===1&&btOut[0].t==="keepRoom"')
 assert await q.locator('#cinema').is_hidden()
 await bt(p,'menu');await shot(p,'cinema-private');await bt(p,'call')
 for j in (p,q):await j.locator('[data-cmd="video"]:visible').first.tap()
 for j in (p,q):
  await j.wait_for_function('() => document.querySelector(".cw-stage canvas").width>100&&document.querySelector(".cw-silhouette").hidden')
  await j.locator('[data-cmd=close]').tap()
 async def offer():
  await p.wait_for_function('()=>!!document.querySelector("[data-bt=share]")')
  if not await p.locator('[data-bt=share]').is_visible():await bt(p,'menu')
  await bt(p,'share')
 await q.evaluate('window.prepared=false')
 await offer()
 await q.locator('[data-bt=local]').wait_for()
 assert not await q.locator('[data-bt=accept]').count()
 assert await q.evaluate('br.length===0')
 await bt(q,'close')
 await q.evaluate('window.prepared=true')
 await offer()
 await q.locator('[data-bt=accept]').wait_for()
 await bt(p,'menu');await bt(p,'cancel')
 await q.locator('#cinema').wait_for(state='hidden')
 await offer()
 await q.locator('[data-bt=accept]').wait_for()
 assert await p.evaluate('btOut.every(v=>v.t==="keepRoom"||v.op==="invite"||v.op==="end")')
 assert await p.evaluate('br.every(v=>v.k!=="share"&&v.k!=="end")')
 await bt(q,'accept')
 await p.wait_for_function('()=>br.some(v=>v.k==="share")')
 assert await p.evaluate('v=>br.filter(x=>x.k==="begin").length===1&&br.find(x=>x.k==="begin").v===v',prefix+'local')
 await q.wait_for_function('(v)=>br.some(x=>x.k==="begin"&&x.v===v)',arg=prefix+'guest')
 await q.set_viewport_size({'width':844,'height':390})
 await p.wait_for_function('()=>br.some(m=>m.k==="detail"&&m.v==="1")')
 assert await q.evaluate('edges.at(-1)===true')
 assert await q.evaluate('document.querySelector("#duocall [data-level=video]").ariaLabel==="视频音量"')
 await q.evaluate('duoMediaKey(-5)')
 assert await q.evaluate('vols.at(-1)===60')
 assert await p.evaluate('vols.at(-1)===65')
 await q.locator('.cw-move').tap();await q.locator('[data-cmd=more]').tap()
 await q.locator('#duocall [data-level=video]').fill('21')
 await q.locator('#duocall [data-level=call]').fill('74')
 await q.locator('[data-cmd=close]').tap()
 assert await q.evaluate('vols.at(-1)===21&&localStorage["duo_level-call"]==="74"')
 assert await q.evaluate('localStorage["duo_level-video"]==="21"&&localStorage["duo_level-game"]==="7"')
 await q.evaluate('duoMediaKey(0)')
 assert await q.evaluate('vols.at(-1)===0')
 await q.evaluate('duoMediaKey(0)')
 assert await q.evaluate('vols.at(-1)===21')
 assert await p.evaluate('vols.at(-1)===65&&localStorage["duo_level-call"]!=="74"')
 call_audio.clear();call_video.clear()
 await inject(p,'surface',True);await inject(p,'mode','browse')
 await p.wait_for_function('()=>br.some(v=>v.k==="rects" && JSON.parse(v.v).length===2)')
 for j in (p,q):
  assert not await j.locator('[data-bt=keys],.bt-arrows,[data-bt^=k]').count()
  assert await j.evaluate('!br.some(v=>v.k==="key")')
 # Feed real SPS/PPS, IDRs and predictive frames across both actual app
 # endpoints. Only Android's capture source is replaced, no private footage.
 if '--avc' in sys.argv:
  await p.wait_for_function("()=>br.some(m=>m.k==='stream'&&+m.v>=24)",timeout=4000)
  await q.wait_for_function("()=>br.some(m=>m.k==='panel'&&m.v==='1')",timeout=4000)
  await p.evaluate("""()=>{
    const orig=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(f,...args){
      if(this.canvas.parentElement?.classList.contains('cw-stage'))this.canvas.sourceDimensions=f.displayWidth+'x'+f.displayHeight;
      return orig.call(this,f,...args)
    }
  }""")
  await q.evaluate("""()=>{
    window.paints=[];const orig=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(f,...rest){
      if(this.canvas.classList.contains('bt-video'))paints.push([f.timestamp/10000,performance.timeOrigin+performance.now()]);
      return orig.call(this,f,...rest)
    }
  }""")
  await p.evaluate("""chunks=>{
   window.parts=chunks;window.started=[];const orig=WebSocket.prototype.send;
   WebSocket.prototype.send=function(b){
    if(b[0]===86)started[new DataView(b.buffer).getUint32(21)]=performance.timeOrigin+performance.now();
    return orig.call(this,b)
   }
  }""",clip)
  await asyncio.sleep(.12)
  call_audio.clear();call_video.clear()
  if direct:
   for j in (p,q):await j.evaluate("counts=[0,0]; if(window.incomingHeights)incomingHeights={}")
  await p.evaluate("""()=>{window.sendScroll=async(ms=4350)=>{
    const start=performance.now();
    window.resolutions=[];
    let next=start,keyCount=0,i=0;
    while(performance.now()-start<ms){
     const hz=+br.filter(x=>x.k==='stream').at(-1).v;
     if(!hz)throw Error('unexpected fallback');
     const face=document.querySelector('.cw-stage canvas');
     const inset=document.querySelector('.cw-stage .cw-inset');
     const dims=inset?.videoWidth&&inset.style.visibility==='visible'?'video '+inset.videoWidth+'x'+inset.videoHeight:face.sourceDimensions||(inset?'starting':face.width+'x'+face.height);
     if(resolutions.at(-1)!==dims)resolutions.push(dims);
     const requests=br.filter(x=>x.k==='keyFrame').length;
     if(requests>keyCount){i=0;keyCount=requests}
     const index=i++%parts.length;
     duoBT(sessionID,'avc',[parts[index],index===0,1280,912,hz,5,Date.now()]);
     next=Math.max(performance.now()+2,next+1000/hz);
     await new Promise(resolve=>setTimeout(resolve,Math.max(1,next-performance.now())))
    }
  }}""")
  duration=14500 if '--sustained' in sys.argv else 4350
  start_ms=await p.evaluate('performance.timeOrigin+performance.now()')
  await p.evaluate('(ms)=>sendScroll(ms)',duration)
  await asyncio.sleep(.16)
  if direct:
   for j in (p,q):call_audio[j],call_video[j]=await j.evaluate('counts')
  if '--frame-stats' in sys.argv:
   for j in (p,q):
    times=[a for a in await j.evaluate('insetTimes') if start_ms<=a<start_ms+duration]
    assert len(times)>3, 'no remote inset refreshes'
    gaps=sorted(y-x for x,y in zip(times,times[1:]))
    print('inset', 'host' if j==p else 'guest',len(times),'fps',round(len(times)*1000/duration,1),
     'p95 gap ms',round(gaps[len(gaps)*95//100],1),'max ms',round(gaps[-1],1),
     'over 400 ms',sum(x>400 for x in gaps))
    settings=await j.evaluate('''()=>{
     const {width,height,frameRate}=document.querySelector('.cw-me')?.srcObject?.getVideoTracks()[0]?.getSettings()||{};
     return [width,height,frameRate]
    }''')
    print('capture',settings,'received packets by height',await j.evaluate('incomingHeights'))
    if '--camera30' in sys.argv:assert settings[2]==30, settings
  if '--observe-pipeline' in sys.argv:
   ctr=await q.evaluate('timers')
   for key in ('depth','wait'):
    a=sorted(ctr[key])
    ctr[key]=([a[len(a)//2],a[int(len(a)*.95)],max(a)] if a else None)
   print('Decoder',ctr,'requests',await p.evaluate("br.filter(x=>x.k==='keyFrame').length"),flush=True)
  counts=await q.evaluate('paints')
  stamps=await p.evaluate('started')
  rates=await p.evaluate('br.filter(x=>x.k==="stream").map(x=>x.v)')
  latency=sorted(t-stamps[n] for n,t in counts if n<len(stamps) and stamps[n] is not None)
  print('AVC browser, synthetic 1280x912, sent',len(stamps)-1,'drawn',len(counts),'targets',rates,
   'call packets',[ (call_audio.get(j,0),call_video.get(j,0)) for j in (p,q)])
  assert len(counts)>35 and len(latency)>30
  print('camera resolutions',await p.evaluate('resolutions'));print('mean fps',round(len(counts)*1000/duration,1),'last 4s',sum(1 for _,at in counts if at>stamps[-1]-4000)/4)
  print('test harness WS to canvas submit ms p50/p95',round(latency[len(latency)//2],1),round(latency[int(len(latency)*.95)],1))
  assert all(call_audio.get(j,0)>20 and call_video.get(j,0)>3 for j in (p,q))
  screen=q.locator('canvas.bt-video')
  await screen.wait_for(state='visible',timeout=2500)
  assert await screen.evaluate('(e)=>e.width===1280&&e.height===912&&e.clientHeight===innerHeight')
  if '--framing' in sys.argv:
   # A 3000 x 2120 tablet feeding a roughly 20:9 phone. Verify the
   # actual rendered geometry with the camera inset open, not CSS alone.
   assert await screen.evaluate('(e)=>getComputedStyle(e).objectFit==="contain" && e.clientWidth===innerWidth')
   tile=q.locator('#duocall.cw-mini .cw-shell')
   await tile.wait_for(state='visible')
   position=await tile.bounding_box()
   assert position['x']>=(844+390*1280/912)/2-1,position
   await shot(q,'cinema-tablet-fit')
   await q.mouse.dblclick(422,195)
   await q.locator('#cinema.bt-fill').wait_for(timeout=1500)
   assert await screen.evaluate('(e)=>getComputedStyle(e).objectFit==="cover"')
   await q.mouse.move(400,205);await q.mouse.down()
   await q.mouse.move(400,35,steps=7);await q.mouse.up()
   assert await screen.evaluate('(e)=>getComputedStyle(e).objectPosition.endsWith("100%")')
   await shot(q,'cinema-tablet-fill')
   await q.mouse.dblclick(422,195)
   assert not await q.locator('#cinema.bt-fill').count()
   print('Guest tablet fit, call gutter, full-bleed pan and restore OK')
  await bt(q,'menu')
  assert 'H.264' in await q.locator('.bt-meter').inner_text()
  assert '1280 × 912' in await q.locator('.bt-meter').inner_text()
  await bt(q,'shrink')
  await inject(p,'shield',True);await screen.wait_for(state='hidden')
  assert await screen.evaluate('(e)=>e.width===1')
  await inject(p,'shield',False)
  await q.wait_for_function("()=>br.filter(m=>m.k==='panel'&&m.v==='1').length>=2")
  await p.evaluate("duoBT(sessionID,'avc',[parts[0],true,1280,912,60,5,Date.now()])")
  await screen.wait_for(state='visible',timeout=3000)
  await inject(p,'fallback',True)
  await q.wait_for_function("()=>br.filter(m=>m.k==='panel').at(-1).v==='0'")
  print('AVC resumed after privacy, fallback to JPEG requested')
  if '--resume-avc' in sys.argv:
   # A JPEG-only stub silently swallowing later Android stream commands
   # can never test renegotiation. Exercise a fresh generation here. The
   # host stops accepting JPEG by design as soon as it requests AVC.
   await p.wait_for_function("()=>+br.filter(m=>m.k==='stream').at(-1)?.v===0",timeout=3000)
   for i in range(16):
    await asyncio.sleep(1)
    for a in (p,q):
     print('Trace', i, ('p' if a==p else 'q'), await a.evaluate('''()=>[
       br.filter(m=>m.k==='stream').at(-1)?.v,br.filter(m=>m.k==='panel').at(-1)?.v,
       br.filter(m=>m.k==='pressure').at(-1)?.v,
       btOut.filter(m=>m.d?.kind==='ready'&&m.d?.avc===1).length,
       btOut.filter(m=>m.d?.kind==='ready'&&m.d?.avc===0).length,
       btOut.filter(m=>m.d?.kind==='report'&&m.d?.n>0).length]'''),flush=True)
    if await p.evaluate("()=>+br.filter(m=>m.k==='stream').at(-1)?.v>0"):break
    if i%2==0:await inject(p,'jpeg',await p.evaluate("()=>{const c=document.createElement('canvas');c.width=82;c.height=40;return c.toDataURL('image/jpeg').split(',')[1]}"))
   assert await p.evaluate("()=>+br.filter(m=>m.k==='stream').at(-1)?.v>0")
   await q.wait_for_function("()=>br.filter(m=>m.k==='panel').at(-1)?.v==='1'",timeout=3000)
   await p.evaluate('()=>sendScroll(1600)')
   await screen.wait_for(state='visible',timeout=3000)
   assert await screen.evaluate('(e)=>e.width===1280&&e.height===912')
   print('Post-fallback renegotiation displayed live AVC. Testing a second encoder outage.')
   await inject(p,'fallback',True)
   await q.wait_for_function("()=>br.filter(m=>m.k==='panel').at(-1)?.v==='0'",timeout=3000)
 # Shared host and browsing guest both retain their own dock preference.
 for j,edge in ((p,'right'),(q,'left')):
  await bt(j,'menu');await bt(j,'fold');await dock(j,edge,j==p)
  assert not await j.locator('#cinema.bt-private').count()
  await bt(j,'menu');await dock(j,'',j==p)
  await bt(j,'menu');await bt(j,'shrink');await dock(j,'',j==p)
 # This frame cannot fit the shared 116 KiB lane.
 large=await p.evaluate("""()=>{
  const c=document.createElement('canvas');c.width=1728;c.height=1221;
  const g=c.getContext('2d'),a=g.createImageData(1728,160);let seed=37;
  g.fillStyle='#25283d';g.fillRect(0,0,c.width,c.height);
  for(let i=0;i<a.data.length;i+=4){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   a.data[i]=a.data[i+1]=a.data[i+2]=seed>>>24;a.data[i+3]=255
  }
  g.putImageData(a,0,0);return c.toDataURL('image/jpeg',.82).split(',')[1]
 }""")
 assert 116*1024<len(large)*.75<288*1024
 await inject(p,'jpeg',large)
 await q.wait_for_function('()=>document.querySelector("img.bt-screen").naturalWidth===1728')
 img=q.locator('img.bt-screen');note=q.locator('.bt-stall')
 old=await img.get_attribute('src')
 if '--framing' in sys.argv:
  await q.mouse.dblclick(421,195)
  assert await img.evaluate('(e)=>getComputedStyle(e).objectFit==="cover"')
 await inject(p,'stall',True);await note.wait_for(state='visible')
 assert '等待恢复' in await note.inner_text() and await img.get_attribute('src')==old
 await shot(q,'cinema-stall')
 await inject(p,'stall',False);await note.wait_for(state='hidden')
 await inject(p,'shield',True);await img.wait_for(state='hidden')
 if '--framing' in sys.argv:
  assert not await q.locator('#cinema.bt-fill,.cw-browse-side').count()
 assert not await img.get_attribute('src') and '隐私' in await q.locator('.bt-badge').inner_text()
 await inject(p,'shield',False);await asyncio.sleep(.2)
 for color in ('#3a4593','#45bac8','#eab032'):
  frame=await p.evaluate("""color=>{
   const c=document.createElement('canvas');c.width=1024;c.height=480;
   const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,1024,480);
   return c.toDataURL('image/jpeg').split(',')[1]
  }""",color)
  prev=await q.locator('img.bt-screen').get_attribute('src')
  await inject(p,'jpeg',frame)
  await q.wait_for_function('(prev)=>{const e=document.querySelector("img.bt-screen");return e.src!==prev && e.naturalWidth===1024}',arg=prev)
  await asyncio.sleep(.18)
 # Once the guest acknowledges an unchanged frame it needs no retransmit.
 await asyncio.sleep(.6)
 prev=await q.locator('img.bt-screen').get_attribute('src')
 await inject(p,'jpeg',frame);await asyncio.sleep(.35)
 assert prev and await q.locator('img.bt-screen').get_attribute('src')==prev
 await bt(p,'menu');await bt(p,'hide')
 await q.locator('img.bt-screen').wait_for(state='hidden')
 assert '房主已暂停共享' in await q.locator('.bt-badge').inner_text()
 await inject(p,'jpeg',frame);await asyncio.sleep(.25)
 assert not await q.locator('img.bt-screen').get_attribute('src')
 await bt(p,'menu');await bt(p,'hide')
 await inject(p,'mode','player')
 s=dict(id='vod:BV1xx411c79H:13:0',bvid='BV1xx411c79H',aid=2,cid=13,ep=0,room=0,live=False,
        ready=True,speed=1,ms=12000,duration=450000,play=True,running=True)
 if xt:
  await inject(p,'sample',s) # reject cross-app navigation
  await inject(p,'sample',dict(s,id='xhs:bad',aid=0,cid=0,bvid=''))
  s.update(id='xhs:abcdef1234567890abcdef12',aid=0,cid=0,bvid='')
 await inject(p,'sample',dict(s,privateField='dummy') if xt else s)
 await q.wait_for_function('(id)=>br.some(v=>v.k==="open" && JSON.parse(v.v).id===id)',arg=s['id'])
 if xt:
  assert await q.evaluate('br.filter(v=>v.k==="open").length===1')
  assert await p.evaluate('!JSON.stringify(btOut).includes("privateField")')
 await inject(q,'surface',True);await inject(q,'mode','player')
 await inject(q,'sample',dict(s,ms=1800))
 await q.wait_for_function('()=>br.some(v=>v.k==="adjust" && JSON.parse(v.v).ms>=12000)')
 for n in range(14):
  if n%4==0:await inject(p,'sample',dict(s,ms=28000,play=False,running=False))
  await asyncio.sleep(.115)
  await inject(q,'sample',dict(s,ms=12400+115*n))
  if await q.evaluate('br.some(v=>v.k==="adjust" && JSON.parse(v.v).ms===28000 && !JSON.parse(v.v).play)'):break
 else:raise AssertionError('Missing pause/seek command')
 if xt:
  # Switch provider and episode without ending the call. A new public ID
  # is sufficient. Neither device forwards a signed URL or a session key.
  for vid in ('701','702'):
   item=dict(s,id='hg:61935915:1001:'+vid,ms=0)
   await asyncio.sleep(.58)
   await inject(p,'sample',item)
   await q.wait_for_function('(id)=>br.some(v=>v.k==="open"&&JSON.parse(v.v).id===id)',arg=item['id'])
   await inject(q,'sample',item)
  assert await q.evaluate('br.filter(v=>v.k==="open").length===3')
 else:
  # Only two matching local copies enable the tight loop. UI reflects the
  # native samples in both directions, and the open command has no paths.
  cached=dict(s,ms=28000,play=False,running=False,cached=True)
  await inject(p,'sample',cached)
  await p.wait_for_function('()=>btOut.some(v=>v.d?.kind==="media"&&v.d.cached===true)')
  for n in range(16):
   await inject(q,'sample',cached)
   if await p.locator('.bt-badge').filter(has_text='双端缓存').count():break
   await asyncio.sleep(.12)
  else:raise AssertionError('Missing dual cache acknowledgement')
  await q.locator('.bt-badge').filter(has_text='房主已暂停').wait_for()
 assert await q.evaluate('br.filter(v=>v.k==="open").every(v=>Object.keys(JSON.parse(v.v)).every(k=>["id","live","room","bvid","aid","cid","ep","ms"].includes(k)))')
 await inject(p,'mode','browse')
 await q.wait_for_function('()=>br.some(v=>v.k==="browse")')
 await inject(q,'surface',False)
 for j in (p,q):
  if direct:call_audio[j],call_video[j]=await j.evaluate('counts')
  assert call_audio.get(j,0)>0 and call_video.get(j,0)>0
 await bt(q,'menu');await bt(q,'end')
 for j in (p,q):
  await j.locator('#cinema').wait_for(state='hidden')
  assert await j.locator('#duocall').is_visible()
  assert await j.evaluate('br.some(v=>v.k==="end")')
 assert await q.evaluate('edges.at(-1)===false')
 assert await q.locator('#duocall input[data-level=game]').input_value()=='7'
 assert await q.evaluate('localStorage["duo_level-game"]==="7"&&localStorage["duo_level-video"]==="21"')
 await q.locator('.cw-move').tap();await q.locator('[data-cmd=end]').first.tap()
 await p.locator('#duocall').wait_for(state='hidden')
 assert not faults,faults[:2]
 # A fresh invitation from the lobby must still start a normal host session.
 for j in (p,q):
  await j.set_viewport_size({'width':393,'height':852})
  await j.evaluate('br.length=btOut.length=0')
 await tap(p,entry);await shot(p,'cinema-invite')
 await bt(p,'invite');await bt(q,'accept')
 for j,role in ((p,'host'),(q,'guest')):
  await j.wait_for_function('(name)=>br.some(v=>v.k==="begin"&&v.v===name)',arg=prefix+role)
 if '--avc' in sys.argv:
  await p.wait_for_function("()=>br.some(m=>m.k==='stream'&&m.v==='60')",timeout=4500)
  await q.wait_for_function("()=>br.some(m=>m.k==='panel'&&m.v==='1')",timeout=4500)
  await q.set_viewport_size({'width':844,'height':390})
  await q.evaluate('paints.length=0');await p.evaluate('started.length=0')
  await p.evaluate('sendScroll()');await asyncio.sleep(.15)
  framesOnly=await q.evaluate('paints')
  times=await p.evaluate('started')
  lag=sorted(t-times[n] for n,t in framesOnly if n<len(times) and times[n] is not None)
  print('Browse only synthetic sent/drawn',len(times)-1,len(framesOnly),'p50/p95 ms',round(lag[len(lag)//2],1),
        round(lag[int(len(lag)*.95)],1),'targets',await p.evaluate("br.filter(x=>x.k==='stream').map(x=>x.v)"))
  assert len(lag)>65
 await bt(p,'menu');await bt(p,'end')
 for j in (p,q):await j.locator('#cinema').wait_for(state='hidden')
 assert not faults,faults[:2]
 print('Cinema: solo room, private playback, consent, invitation without reopening, draggable dock, touch controls, call, shield, seek/pause and exit OK.')


async def native_sand(p,q):
 # Simulate the Unity bridge only. Two isolated WebViews use APK JS and real TLS
 # sockets. This is not a claim about Android GPU, Unity startup or PixelCopy.
 async def live(j,k):await j.locator('[data-live="'+k+'"]:visible').first.tap()
 async def bounds(panel='none'):
  await p.wait_for_function("""mode=>{
   const a=sandTest.rect;
   function rect(el){
    const b=el.getBoundingClientRect();
    return [b.left/innerWidth,b.top/innerHeight,b.width/innerWidth,b.height/innerHeight]
   }
   const arena=document.querySelector('#arena'),call=document.querySelector('#duocall');
   if(!arena||a.length!==8||a[2]<=0||a[3]<=0)return false;
   const panel=mode==='none'?[0,0,0,0]:rect(mode==='mini'?call.querySelector('.cw-shell'):call);
   if(mode!=='none'&&(!panel[2]||!panel[3]))return false;
   return [...rect(arena),...panel].every((v,i)=>Math.abs(v-a[i])<.0001);
  }""",arg=panel,timeout=5000)
 async def decoded(count):
  await q.wait_for_function("""n=>{
   const c=document.querySelector('#live-board');
   if(liveFrames!==n||c?.dataset.ready!=='1'||c.width!==360||c.height!==720)return false;
   const x=c.getContext('2d'),[r,g]=x.getImageData(50,50,1,1).data,[r2,g2]=x.getImageData(300,50,1,1).data;
   return n!==2?r>180&&g<80&&g2>180&&r2<80:g>180&&r<80&&r2>180&&g2<80
  }""",arg=count,timeout=6500)
 async def stopped(n):
  assert await p.evaluate("""n=>!sandTest.token&&sandTest.stops===n&&sandTest.starts===n&&
    !document.querySelector('#arena[data-sand-token]')&&!document.documentElement.classList.contains('sand-unity')&&
    !window.duoSandEvent&&!window.duoSandFrame&&!window.duoSandWallet&&!localStorage.duo_sand_launch""",n)
  assert not await p.evaluate('sandTest.faults')
 await tap(p,'detail/sand')
 assert not await p.locator('[data-action=sandNative]').count()
 assert not await p.evaluate('sandTest.previews')
 await tap(p,'sandReport')
 assert await p.evaluate('sandTest.previews===1&&!sandTest.starts')
 # Upgrading after a 1.8.3 startup exit must try the isolated player.
 await p.evaluate("localStorage.setItem('duo_sand_launch','activity-5')")
 await tap(p,'practice/sand')
 await p.locator('.sand-unity-load').wait_for()
 token=await p.evaluate("sandTest.token")
 assert token and not await p.locator('.sand-wrap iframe').count()
 assert await p.evaluate("""()=>document.documentElement.classList.contains('sand-unity')&&
   getComputedStyle(document.getElementById('arena')).backgroundColor==='rgba(0, 0, 0, 0)'""")
 await bounds()
 await p.evaluate("duoSandEvent('stale','rendered')")
 assert await p.locator('.sand-unity-load').is_visible()
 await p.evaluate("duoSandEvent(sandTest.token,'rendered')")
 await p.locator('.sand-unity-load').wait_for(state='hidden')
 await p.wait_for_function("""()=>sandTest.grants===1&&sandTest.calls.includes('touch')&&
  sandTest.row[0]===520&&!localStorage.duo_sand_launch&&!!document.querySelector('.sand-options button:enabled')""")
 assert not await p.evaluate("localStorage.duo_sand_world||localStorage.duo_sand_save")
 await p.set_viewport_size({'width':1060,'height':1500})
 await bounds()
 assert await p.evaluate("sandTest.updates>1&&sandTest.held===false&&sandTest.sharing===false")
 await tap(p,'menu')
 await p.wait_for_function("()=>sandTest.held===true")
 await tap(p,'close')
 await p.wait_for_function("()=>sandTest.held===false")
 # Consent and guest participation. No native bridge is present on the guest.
 await tap(p,'emotes');await live(p,'create')
 code=await p.locator('[data-live=copy] b').inner_text()
 await tap(q,'join');await q.fill('#code',code);await q.locator('#enter button').tap()
 await live(p,'invite');await q.locator('[data-live=accept]').wait_for()
 assert not await q.locator('[data-action=sandNative]').count()
 await p.evaluate('sandJpeg(1)')
 assert await p.evaluate("!sandTest.sharing&&sandTest.acks[0][1]") and not await q.evaluate('liveFrames')
 await live(q,'accept')
 await p.wait_for_function('()=>sandTest.sharing')
 await q.locator('#live-board').wait_for()
 await p.evaluate('sandJpeg(2)')
 await decoded(1)
 assert not await q.locator('[data-live=audio]').is_visible()
 assert not await q.locator('.sand-wrap iframe').count()
 await tap(p,'menu')
 await q.locator('.live-status').filter(has_text='好友已暂停').wait_for()
 assert await p.evaluate("sandTest.held&&!sandTest.sharing")
 await p.evaluate('sandJpeg(3,true)')
 await asyncio.sleep(.16)
 assert await q.evaluate('liveFrames')==1
 await tap(p,'close')
 await p.wait_for_function('()=>sandTest.sharing')
 # Real app call with synthetic browser camera/mic. Expanded controls block
 # the game, while the draggable card should claim only its own rectangle.
 await tap(p,'emotes');await live(p,'call')
 await p.locator('#duocall').wait_for()
 await bounds('expanded')
 for j in (p,q):await j.locator('[data-cmd=video]:visible').first.tap()
 for j in (p,q):
  await j.locator('#duocall.cw-live').wait_for()
  await j.wait_for_function("()=>document.querySelector('.cw-silhouette').hidden",timeout=12500)
  if not await j.locator('#duocall.cw-mini').count():await j.locator('[data-cmd=close]:visible').first.tap()
 await p.locator('#duocall.cw-mini').wait_for()
 await bounds('mini')
 before=await p.evaluate('sandTest.rect.slice(4)')
 box=await p.locator('#duocall .cw-move').bounding_box()
 await p.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2)
 await p.mouse.down();await p.mouse.move(510,580,steps=7);await p.mouse.up()
 await bounds('mini')
 assert before!=await p.evaluate('sandTest.rect.slice(4)')
 await p.wait_for_function('()=>sandTest.sharing')
 await p.evaluate('sandJpeg(4,true)')
 await decoded(2)
 for j in (p,q):assert await j.locator('#duocall.cw-live').is_visible()
 await p.locator('#duocall .cw-move').tap()
 await bounds('expanded')
 await p.locator('[data-cmd=end]:visible').first.tap()
 await bounds()
 # Optional GPU/CPU-heavy Cocos load. The accepted spectator and room
 # must survive both renderer switches without another invitation.
 classic=0
 if '--switch-sand' in sys.argv:
  toggle=p.locator('.sand-options button').first
  await toggle.tap()
  await p.locator('.playhead[data-engine=classic]').wait_for(timeout=48000)
  await p.wait_for_function("""()=>{
   const f=document.querySelector('.sand-wrap iframe[data-active]')?.contentWindow;
   return f?.sandControl?.ready&&f.sandDirector?.getScene?.()?.name==='game'&&
    !!localStorage.duo_sand_unity_classic&&!localStorage.duo_sand_save
  }""",timeout=45000)
  assert await p.evaluate('sandTest.blocked&&sandTest.held&&!sandTest.sharing')
  assert await p.evaluate('JSON.parse(JSON.parse(localStorage.duo_sand_unity).album).coins===520')
  await q.wait_for_function("""()=>{
   const c=document.querySelector('#live-board');
   return liveFrames>=4&&c?.dataset.ready==='1'&&c.width>0&&c.height>0&&
    (c.width!==360||c.height!==720)
  }""",timeout=18000)
  await toggle.tap()
  await p.wait_for_function("()=>sandTest.sharing&&!sandTest.held&&!sandTest.blocked")
  assert await p.evaluate("!JSON.parse(JSON.parse(localStorage.duo_sand_unity).album).base")
  await asyncio.sleep(.25)
  classic=await q.evaluate('liveFrames-2')
  await p.evaluate('sandJpeg(40)')
  await decoded(classic+3)
 await tap(p,'emotes');await live(p,'stop')
 await q.locator('#live-board').wait_for(state='hidden')
 assert not await p.evaluate('sandTest.sharing')
 await p.evaluate('sandJpeg(5)')
 await asyncio.sleep(.16)
 assert await q.evaluate('liveFrames')==2+classic+bool(classic)
 acks=await p.evaluate('sandTest.acks')
 ids=[1,2,3,4]+([40] if classic else [])+[5]
 assert [k for k,b in acks]==ids and all(b for k,b in acks if k%2),acks
 assert not await q.evaluate('localStorage.duo_sand_unity||localStorage.duo_sand_unity_classic||localStorage.duo_sand_world||localStorage.duo_sand_save')
 await tap(p,'menu');await tap(p,'quit');await tap(p,'leave')
 await p.locator('.room-code').wait_for()
 await stopped(1)
 # The same single entrance in the shared lobby starts a fresh engine token.
 # Ignore late callbacks from the previous session and fail over on error.
 await tap(p,'practice/sand');await p.locator('.sand-unity-load').wait_for()
 assert await p.evaluate("sandTest.token")!=token
 await p.evaluate("old=>{duoSandEvent(old,'error');sandJpeg(6,false,old)}",token)
 assert await p.locator('.sand-unity-load').is_visible()
 assert await p.evaluate('sandTest.acks')==acks
 await p.evaluate("window.Duo.sandCancel=t=>{if(t===sandTest.token)duoSandEvent(t,'error',42)}")
 await p.locator('.sand-unity-load button').click(timeout=4000)
 await board(p,'sand')
 assert await p.locator('.sand-wrap iframe[data-active]').get_attribute('data-sand-reason')=='S42'
 await stopped(2)
 assert not await p.locator('.sand-options').count()
 assert await p.evaluate("sandTest.grants===1&&sandTest.row[0]===520")
 child=p.frame_locator('.sand-wrap iframe[data-active]').locator('#GameCanvas')
 assert await child.get_attribute('data-stage')=='1'
 assert await child.get_attribute('data-panel')=='home'
 await sand_hit(p,'continue')
 await p.wait_for_function("""()=>document.querySelector('.sand-wrap iframe[data-active]')?.contentWindow.document
    .getElementById('GameCanvas').dataset.panel===''""")
 assert not faults,faults[:2]
 print(json.dumps({'test':'native-sand','bridge':'simulated','transport':'loopback TLS',
   'entries':2,'guestJpegs':2+bool(classic),'classicFrames':classic,'bounds':await p.evaluate('sandTest.updates'),'acks':acks,
   'pause':True,'revoke':True,'call':'synthetic devices','fallback':'compat','wallet':'simulated','originalBalance':520}),flush=True)

async def sand_hit(p,name):
 # The standard canvas owns these hit targets. Keep taps in CSS coordinates
 # even when the underlying canvas is taller than the phone's viewport.
 child=p.frame_locator('.sand-wrap iframe[data-active]').locator('#GameCanvas')
 await p.wait_for_function("""name=>{
  const c=document.querySelector('.sand-wrap iframe[data-active]')?.contentDocument?.getElementById('GameCanvas')
  return !!JSON.parse(c?.dataset.hits||'{}')[name]
 }""",arg=name,timeout=12000)
 x,y,h=await child.evaluate("""(c,name)=>[...JSON.parse(c.dataset.hits)[name],c.height]""",name)
 assert 0<=x<=750 and 0<=y<=h,(name,x,y,h)
 rect=await child.bounding_box()
 await p.touchscreen.tap(rect['x']+x*rect['width']/750,rect['y']+y*rect['height']/h)
 await asyncio.sleep(.22)

async def sand_switch(p,classic):
 previous=await p.locator('.sand-wrap iframe[data-active]').element_handle()
 if classic:await sand_hit(p,'classic')
 else:await p.locator('[data-sand-return]:visible').tap()
 await p.wait_for_function("""classic=>{
  const active=document.querySelector('.sand-wrap iframe[data-active]')?.contentWindow
  const idle=document.querySelector('.sand-wrap iframe:not([data-active])')?.contentWindow
  if(!active?.sandControl?.ready||!idle?.sandGame?.isPaused()||active.sandGame.isPaused())return false
  if(classic)return active.location.hash===''&&active.sandDirector?.getScene?.()?.name==='game'
  return active.location.hash==='#world'&&Number(active.document.querySelector('#GameCanvas')?.dataset.frames)>0
 }""",arg=classic,timeout=65000)
 await p.locator('.sand-load').wait_for(state='hidden')
 assert await previous.evaluate("f=>f.isConnected&&!f.hasAttribute('data-active')&&getComputedStyle(f).visibility==='hidden'")
 assert await p.locator('.sand-wrap iframe[data-active]').count()==1
 assert await p.locator('.sand-wrap iframe:not([data-active])').count()==1
 active=p.frame_locator('.sand-wrap iframe[data-active]').locator('#GameCanvas')
 await active.wait_for()
 assert await active.evaluate("c=>typeof c.ownerDocument.defaultView.sandRedeem")==('undefined' if classic else 'function')
 await p.locator('[data-sand-return]').wait_for(state='visible' if classic else 'hidden')

async def sand_balances(p):
 # Storage is serialized separately for the two engines. Compare wallets only:
 # neither engine's stage progression should be copied into the other save.
 await p.wait_for_function("""()=>{
  const g=JSON.parse(JSON.parse(localStorage.duo_sand_world||'{}').album||'null')
  const c=JSON.parse(JSON.parse(localStorage.duo_sand_save||'{}').ext137||'null')
  return g&&c&&g.coins===c.coin&&g.items[2]===c.PropBucket
 }""",timeout=6000)
 return await p.evaluate("JSON.parse(JSON.parse(localStorage.duo_sand_world).album)")

async def sand_world(p,q):
 # Real touch input in a fresh browser profile. Read layout and frame counters
 # from the two canvases, never mutate progression or replace spectator hooks.
 child=p.frame_locator('.sand-wrap iframe[data-active]').locator('#GameCanvas')
 async def wait_for(state):
  await p.wait_for_function("""state=>{
   const d=document.querySelector('.sand-wrap iframe[data-active]')?.contentDocument?.getElementById('GameCanvas')?.dataset
   return d&&Object.entries(state).every(([key,v])=>d[key]===String(v))
  }""",arg=state,timeout=65000)
 async def hit(name,panel=None):
  await sand_hit(p,name)
  if panel is not None:await wait_for({'panel':panel})
 async def progress():
  return await p.evaluate('JSON.parse(JSON.parse(localStorage.duo_sand_world).album)')
 async def bench(classic):
  # Count completed Cocos draws or the new renderer's completed frames,
  # under the same Chromium flags and viewport, during live sand movement.
  return await child.evaluate("""async (canvas,classic)=>{
   const w=canvas.ownerDocument.defaultView
   const director=w.sandDirector,signal=w.sandAfterDraw
   let n=0
   const count=()=>{n++}
   if(classic)director.on(signal,count)
   const first=Number(canvas.dataset.frames),start=w.performance.now()
   await new Promise(resolve=>w.setTimeout(resolve,3400))
   const ms=w.performance.now()-start
   if(classic)director.off(signal,count)
   else n=Number(canvas.dataset.frames)-first
   return {frames:n,elapsedMs:Math.round(ms),fps:Math.round(10000*n/ms)/10,width:canvas.width,height:canvas.height}
  }""",classic)
 async def play(stage):
  if stage==1:
   card=p.locator('.tile .sand-launcher img').first
   await card.scroll_into_view_if_needed()
   assert await card.evaluate('async el=>{await el.decode();return el.naturalWidth===1024&&el.naturalHeight===1024&&getComputedStyle(el).objectFit==="contain"&&(getComputedStyle(el).maskImage||getComputedStyle(el).webkitMaskImage)==="none"&&getComputedStyle(el.parentElement).backgroundImage.includes("sand-sky.svg")}')
   await shot(p,'sand-red-pail-card')
  await tap(p,'detail/sand')
  if stage==1:
   await p.locator('.wall .sand-launcher img').evaluate("el=>el.decode()")
   await shot(p,'sand-red-pail-details')
  await tap(p,'practice/sand')
  await board(p,'sand')
  await wait_for({'stage':stage,'status':'play','panel':'home'})
  assert await child.evaluate("c=>c.height>c.width&&!c.ownerDocument.defaultView.Duo")
 async def fitted():
  b=await child.bounding_box()
  assert b['x']>=-1 and b['y']>=0 and b['height']>b['width']>200,b
  assert b['x']+b['width']<=p.viewport_size['width']+1 and b['y']+b['height']<=p.viewport_size['height']+1,b
 ready=asyncio.Event()
 p.on('console',lambda m:ready.set() if '_refreshGuide' in m.text else None)
 await play(1)
 initial_home=await progress()
 assert initial_home['coins']==520 and initial_home['energy']==5
 await fitted()
 await shot(p,'sand-world-home')
 await hit('tab0','collection')
 await shot(p,'sand-world-collection')
 await hit('chapter2','collection')
 await hit('chapter1','album')
 await hit('locked1','album')
 await hit('back','collection')
 await hit('tab2','daily')
 await shot(p,'sand-world-daily')
 await hit('regular','shop')
 await hit('back','daily')
 await hit('tab1','home')
 await hit('settings','settings')
 assert initial_home['sound']
 await hit('sound')
 assert not (await progress())['sound']
 await hit('sound')
 await hit('back','home')
 assert await progress()==initial_home
 main=await child.element_handle()
 await sand_switch(p,True)
 await sand_balances(p)
 await asyncio.wait_for(ready.wait(),60)
 rect=await child.bounding_box()
 await p.touchscreen.tap(rect['x']+.28*rect['width'],rect['y']+.635*rect['height'])
 classic=await bench(True)
 await sand_switch(p,False)
 await wait_for({'stage':1,'panel':'home'})
 await hit('continue','')
 assert await main.evaluate("c=>c.isConnected")
 await sand_balances(p)
 await fitted()
 await shot(p,'sand-world-first')
 await hit('pot0')
 world=await bench(False)
 assert classic['frames']>0 and world['frames']>0,(classic,world)
 print(json.dumps({'test':'sand-render','device':'headless Chromium CPU','classic':classic,'world':world}),flush=True)
 for i in (1,2,3):await hit('pot'+str(i))
 await shot(p,'sand-world-action')
 await wait_for({'stage':1,'status':'win','panel':'win'})
 await shot(p,'sand-world-win')
 await hit('next')
 await wait_for({'stage':2,'status':'play','panel':''})
 await hit('shop')
 await wait_for({'panel':'shop'})
 await shot(p,'sand-world-shop')
 def goods(data):return json.loads(json.loads(data)['album'])
 gift=os.environ.get('QA_GIFT')
 if gift:
  # QA_GIFT belongs only to the isolated test service. Never log it or
  # capture a screenshot while the redemption field contains its value.
  assert re.fullmatch(r'[A-Z0-9]{16}',gift)
  dom=p.frame_locator('.sand-wrap iframe[data-active]')
  form=dom.locator('.sand-gifts')
  submit=form.locator('[type=submit]')
  initial=goods(await p.evaluate('localStorage.duo_sand_world'))
  for first in (True,False):
   await hit('gift')
   await dom.locator('#giftInput').fill(gift)
   await submit.tap()
   if first:
    await form.locator('h2').filter(has_text='获得 500 金币').wait_for()
    await submit.filter(has_text='收下').tap()
   else:
    await form.locator('[role=status]').filter(has_text='已被领取').wait_for()
    await form.locator('[type=button]').tap()
   await form.wait_for(state='hidden')
   await wait_for({'panel':'shop'})
   raw=await p.evaluate('localStorage.duo_sand_world')
   assert gift not in raw
   rewarded=goods(raw)
   assert rewarded['coins']==initial['coins']+500 and rewarded['items']==initial['items']
   assert len(rewarded['gifts'])==len(initial.get('gifts',[]))+1
  print('Sand gift: touch, 500 coins, duplicate denied, returned to shop OK',flush=True)
 snapshot=await p.evaluate('localStorage.duo_sand_world')
 assert snapshot
 await hit('buy0')
 await p.wait_for_function('old=>localStorage.duo_sand_world!==old',arg=snapshot,timeout=5000)
 before=goods(snapshot);after=goods(await p.evaluate('localStorage.duo_sand_world'))
 def wallet(g):return g['coins'],g['items'],g['stage'],g['won'],g.get('gifts',[])
 assert after['coins']<950
 assert after['coins']==before['coins']-160 and after['items'][0]==before['items'][0]+1
 await hit('units')
 await asyncio.sleep(.4)
 await hit('buy2')
 assert goods(await p.evaluate('localStorage.duo_sand_world'))==after,'insufficient coins must not buy a triple'
 await hit('back')
 await wait_for({'panel':''})
 await hit('album')
 await wait_for({'panel':'album'})
 await shot(p,'sand-world-album')
 await hit('back');await wait_for({'stage':2,'panel':''})
 await hit('pot0');await hit('retry');await hit('confirm')
 await wait_for({'stage':2,'status':'play','panel':''})
 # Cancelling the confirmation keeps the round alive. Giving up returns
 # to the map via the loss screen, with no extra payment or new unlock.
 await hit('pot0')
 before_exit=await progress()
 await hit('settings','settings')
 await shot(p,'sand-world-settings')
 await hit('concede','concede')
 await shot(p,'sand-world-concede')
 await hit('back','settings')
 await hit('back','')
 assert await progress()==before_exit
 await hit('settings','settings')
 await hit('concede','concede')
 await hit('confirm','lost')
 await shot(p,'sand-world-lost')
 await hit('home','home')
 assert await progress()=={**before_exit,'streak':0}
 await wait_for({'stage':2})
 await hit('tab0','collection')
 await hit('chapter1','album')
 assert await child.evaluate("c=>{const h=JSON.parse(c.dataset.hits);return !!h.level1&&!!h.locked2&&!h.level2}")
 await hit('back','collection')
 await hit('tab1','home')
 await p.set_viewport_size({'width':1060,'height':1500})
 await asyncio.sleep(.8)
 await fitted()
 await shot(p,'sand-world-tablet-home')
 await hit('tab2','daily')
 await shot(p,'sand-world-tablet-daily')
 await hit('tab1','home')
 await hit('continue','')
 await shot(p,'sand-world-tablet')
 await quit(p)
 assert not await p.locator('.sand-wrap iframe[data-active]').count()
 assert not await p.locator('.sand-wrap').count()
 assert wallet(goods(await p.evaluate('localStorage.duo_sand_world')))==wallet(after)
 await p.reload()
 await p.locator('.spot').wait_for();await p.locator('.dot.ok').first.wait_for()
 await play(2)
 await hit('continue','')
 # Invite only after the resumed game is visible. The guest has no
 # simulation or frame-local persistence and receives decoded pixels.
 async def live(j,k):await j.locator('[data-live="'+k+'"]:visible').first.tap()
 await tap(p,'emotes');await live(p,'create')
 code=await p.locator('[data-live=copy] b').inner_text()
 await tap(q,'join');await q.fill('#code',code);await q.locator('#enter button').tap()
 await live(p,'invite');await live(q,'accept')
 await q.wait_for_function("""()=>{
  const c=document.querySelector('#live-board')
  if(c?.dataset.ready!=='1'||c.height<=c.width||c.width<64)return false
  const s=document.createElement('canvas');s.width=9;s.height=16
  const x=s.getContext('2d');x.drawImage(c,0,0,9,16)
  return new Set(new Uint32Array(x.getImageData(0,0,9,16).data.buffer)).size>4
 }""",polling=200,timeout=35000)
 assert not await q.locator('.sand-wrap iframe[data-active]').count()
 assert not await q.evaluate("localStorage.getItem('duo_sand_world')")
 await hit('pot0')
 if direct:
  stats=await q.evaluate('''async()=>{
   const c=document.querySelector('#live-board'),start=performance.now(),n=liveFrames
   await new Promise(resolve=>setTimeout(resolve,4000))
   return {width:c.width,height:c.height,receivedFps:Math.round(10000*(liveFrames-n)/(performance.now()-start))/10}
  }''')
  print(json.dumps({'test':'sand-guest-receive','transport':'loopback TLS',**stats}),flush=True)
  assert stats['receivedFps']>0
 await shot(q,'sand-world-guest')
 # During a broadcast, switch twice without asking the viewer to rejoin.
 # Each source must actually deliver its own image over the same viewer.
 observer=await q.locator('#live-board').element_handle()
 async def thumbnail():
  return await observer.evaluate('''c=>{
   const s=document.createElement('canvas');s.width=16;s.height=24
   const ctx=s.getContext('2d');ctx.drawImage(c,0,0,16,24)
   return Array.from(ctx.getImageData(0,0,16,24).data)
  }''')
 for classic_active in (True,False):
  previous=await thumbnail()
  await sand_switch(p,classic_active)
  assert wallet(await sand_balances(p))==wallet(after)
  assert await observer.evaluate("c=>c.isConnected&&c===document.querySelector('#live-board')")
  if direct:
   baseline=await q.evaluate('liveFrames')
   await q.wait_for_function("n=>liveFrames>=n+2",arg=baseline,timeout=12000)
  await q.locator('#live-board[data-ready="1"]').wait_for()
  await q.locator('.live-status').wait_for(state='hidden')
  # Receiving packets alone does not prove that the decoder changed scenes.
  for _ in range(40):
   current=await thumbnail()
   if len(set(current))>16 and sum(abs(a-b) for a,b in zip(current,previous))>6*len(current):break
   await asyncio.sleep(.15)
  else:raise AssertionError('spectator picture failed to follow the game switch')
  assert not await q.evaluate("localStorage.duo_sand_world||localStorage.duo_sand_save")
 await wait_for({'stage':2,'status':'play','panel':''})
 await tap(p,'menu')
 await q.locator('.live-status').filter(has_text='好友已暂停').wait_for()
 await tap(p,'close');await q.locator('.live-status').wait_for(state='hidden')
 await tap(p,'emotes');await live(p,'stop')
 await q.locator('#live-board').wait_for(state='hidden')
 assert await child.is_visible()
 assert not faults,faults[:2]
 print(json.dumps({'test':'sand-world','stage':2,'homeTabs':True,'concede':True,'sharedWallet':True,'classicRoundtrip':True,'giftChecked':bool(gift),'spectator':True,'resumed':True}),flush=True)


async def sand_solo(p):
 ready=asyncio.Event()
 p.on('console',lambda m:ready.set() if '_refreshGuide' in m.text else None)
 await tap(p,'detail/sand')
 await shot(p,'sand-details')
 await tap(p,'practice/sand')
 await board(p,'sand')
 main=await p.frame_locator('.sand-wrap iframe[data-active]').locator('#GameCanvas').element_handle()
 await sand_switch(p,True)
 await sand_balances(p)
 child=p.frame_locator('.sand-wrap iframe[data-active]').locator('#GameCanvas')
 await asyncio.wait_for(ready.wait(),60)
 await shot(p,'sand-level')
 info=await child.evaluate('c=>[c.width,c.height,!!c.ownerDocument.defaultView.Duo]')
 assert info[1]>info[0] and not info[2],info
 current=await p.evaluate('localStorage.duo_self')
 assert current and await p.evaluate("JSON.parse(localStorage.duo_sand_save).ext137")
 assert not await p.evaluate("localStorage.getItem('ext137')")
 await tap(p,'menu')
 await p.wait_for_function("()=>document.querySelector('.sand-wrap iframe[data-active]').contentWindow.sandGame.isPaused()")
 await tap(p,'close')
 await p.wait_for_function("()=>!document.querySelector('.sand-wrap iframe[data-active]').contentWindow.sandGame.isPaused()")
 await asyncio.sleep(1.5)
 rect=await child.bounding_box()
 for x in (.28,.5,.705):
  await p.touchscreen.tap(rect['x']+x*rect['width'],rect['y']+.635*rect['height'])
  await asyncio.sleep(2.5)
 await shot(p,'sand-action')
 sounds=await child.evaluate("""async c=>{
  const {default:m}=await c.ownerDocument.defaultView.System.import('chunks:///_virtual/SoundManager.ts')
  return [m.bg_music?.clip?.name,...Object.keys(m._musicPool)]
 }""")
 assert {'game_bgm','click','sand_1'}<=set(sounds),sounds
 # Only skip the rest of the level. Use real touch events for the victory
 # screen and shop, with sufficient coins in this isolated test profile.
 await child.evaluate('''async c=>{
  const w=c.ownerDocument.defaultView,{view}=await w.System.import('cc')
  const {default:s}=await w.System.import('chunks:///_virtual/StoragerManager.ts')
  const all=(n=w.sandDirector.getScene())=>[...n.components,...n.children.filter(c=>c.activeInHierarchy).flatMap(all)]
  const find=key=>all().find(x=>x[key])
  const xy=n=>[n.worldPosition.x/view.getVisibleSize().width,1-n.worldPosition.y/view.getVisibleSize().height]
  const items=()=>all().filter(c=>c.btnBuy&&c._data)
  const sto=s.instance
  Object.assign(w,{testShop:{find,items,xy,sto}})
  sto.Coin=5000;sto.syncData()
  const guide=find('_refreshGuide')
  if(guide)guide.node.active=false
  find('gridRenderer').onGameWin()
 }''')
 async def shop_tap(node,delay=2):
  x,y=await child.evaluate('c=>{const {find,items,xy}=c.ownerDocument.defaultView.testShop;return xy('+node+')}')
  await p.touchscreen.tap(rect['x']+rect['width']*x,rect['y']+rect['height']*y)
  await asyncio.sleep(delay)
 await asyncio.sleep(3)
 await shop_tap("find('btnShop').btnShop.node")
 assert await child.evaluate('c=>c.ownerDocument.defaultView.testShop.items().length')==6
 await shot(p,'sand-shop')
 checkout=p.frame_locator('.sand-wrap iframe[data-active]').locator('.sand-gifts.sand-checkout')
 async def stock():
  return await child.evaluate("""c=>{
   const {sto}=c.ownerDocument.defaultView.testShop
   return [sto.Coin,sto.PropWaitingBucket,sto.PropAddSlot,sto.PropBucket]
  }""")
 # The victory bonus varies. Use the actual post-win balance. Cancel must
 # leave it untouched, then test all six prices and both bundle sizes.
 initial=await stock()
 await shop_tap("items()[0].btnBuy.node",.18)
 await checkout.locator('[type=button]').tap()
 await checkout.wait_for(state='hidden')
 assert await stock()==initial
 expected=initial.copy()
 for i,price in enumerate((160,200,380,400,500,950)):
  await shop_tap(f"items()[{i}].btnBuy.node",.18)
  await checkout.filter(has_text=f'需要 {price} 金币').wait_for()
  await checkout.locator('[type=submit]').tap()
  await checkout.wait_for(state='hidden')
  expected[0]-=price;expected[1+i%3]+=1 if i<3 else 3
  assert await stock()==expected,(i,price,expected)
  saved=await p.evaluate('JSON.parse(JSON.parse(localStorage.duo_sand_save).ext137)')
  assert [saved[k] for k in ('coin','PropWaitingBucket','PropAddSlot','PropBucket')]==expected
 await shop_tap("find('itemContainer').closeBtn.node")
 await shop_tap("find('btnShop').btnShop.node")
 assert await stock()==expected
 assert await child.evaluate('c=>c.ownerDocument.defaultView.testShop.items().length')==6
 await shop_tap("find('itemContainer').closeBtn.node")
 print('Sand shop: cancel, 6 offers, balances, persisted on reopen',initial,'->',expected,flush=True)
 await p.set_viewport_size({'width':1060,'height':1500})
 await asyncio.sleep(1)
 await shot(p,'sand-tablet')
 b=await child.bounding_box()
 assert 1.76<b['height']/b['width']<1.80 and b['x']>=0 and b['y']>0,b
 await sand_switch(p,False)
 wallet=await sand_balances(p)
 assert [wallet['coins'],*wallet['items']]==[expected[0],3,3,expected[3]] and wallet['stage']==1
 assert await main.evaluate("c=>c.isConnected&&c.dataset.stage==='1'&&c.dataset.panel==='home'")
 await quit(p)
 assert not await p.locator('.sand-wrap').count()
 saved=await p.evaluate('JSON.parse(JSON.parse(localStorage.duo_sand_save).ext137)')
 assert await p.evaluate('localStorage.duo_self')==current
 print('Sand: first-level touch, portrait phone and tablet, suspend, resume and local save',info,saved.get('levelNum'),saved.get('gameGuided'))
 assert not faults,faults[:2]


async def diagnostics(p,q):
 for j in (p,q):
  await j.evaluate("""() => {
    window.perfSizes=[];
    const send=WebSocket.prototype.send;
    WebSocket.prototype.send=function(data){
      if(typeof data==='string'&&data.startsWith('{')&&JSON.parse(data).t==='perf')
        perfSizes.push(data.length);
      return send.call(this,data)
    }
  }""")
 await tap(p,'me');await tap(p,'settings')
 button=p.locator('[data-action="toggle/perf"]')
 assert await button.get_attribute('aria-checked')=='true'
 await button.scroll_into_view_if_needed()
 await shot(p,'diagnostics')
 await button.tap()
 assert await button.get_attribute('aria-checked')=='false'
 assert await p.evaluate("JSON.parse(localStorage.duo_prefs).perf===false")
 assert await p.evaluate('perfSizes.length===0')
 await p.reload()
 await p.locator('.dot.ok').first.wait_for()
 await tap(p,'me');await tap(p,'settings')
 assert await button.get_attribute('aria-checked')=='false'
 await tap(p,'close');await tap(p,'home')
 await lobby(p,q,'drift')
 await q.wait_for_function('()=>perfSizes.length>=1',timeout=12000)
 await tap(p,'menu');await tap(p,'settings')
 assert await p.locator('#perfCount').inner_text()=='0'
 await button.tap()
 await p.wait_for_function("()=>document.getElementById('perfCount').textContent==='1'",timeout=10000)
 await button.tap()
 assert await button.get_attribute('aria-checked')=='false'
 await asyncio.sleep(6.1)
 assert await p.locator('#perfCount').inner_text()=='1'
 print('Default on, changed preference persisted over reload, host immediate stop, guest still sending',await q.evaluate('perfSizes'))
 assert await q.evaluate('perfSizes.length>=2')
 assert not faults,faults[:1]

async def main():
 async with async_playwright() as play:
  b=await browser(play)
  try:
   p,q=await asyncio.gather(create(b,0),create(b,1))
   if '--diagnostics' in sys.argv:return await diagnostics(p,q)
   if '--special-controls' in sys.argv:return await special_controls(p,q)
   if '--flash-controls' in sys.argv:return await flash_controls(p)
   if '--storage' in sys.argv:return await storage(p)
   if '--cinema' in sys.argv:return await cinema(p,q)
   if '--private-live' in sys.argv:return await private_live(p,q)
   if '--spectate' in sys.argv:return await spectate(p,q)
   if '--native-sand' in sys.argv:return await native_sand(p,q)
   if '--world' in sys.argv:return await sand_world(p,q)
   if '--sand' in sys.argv:return await sand_solo(p)
   if '--calls' in sys.argv:return await talk(p,q)
   if '--blade-controls' in sys.argv:return await blade_controls(b,p)
   await shot(p,'home')
   for k in sys.argv[1:] or games:
    if k not in ('papa','slime','sand','rabbit'):await smoke(p,q,k)
   if not sys.argv[1:]:
    for idx,k in enumerate(games):await practice(p,k,idx)
  except:
   for idx,c in enumerate(b.contexts):
    for j in c.pages:
     print((await j.locator('body').inner_text())[:220])
     await shot(j,'fail'+str(idx))
   raise
  finally:
   await b.close()
 assert not faults,faults[:1]
if __name__=='__main__':asyncio.run(main())
