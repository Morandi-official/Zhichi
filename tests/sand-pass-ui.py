"""Exercise the Sand entry and the WebView voucher bridge without real user data.
python3 -IB tests/sand-pass-ui.py [signed.apk] [--src path/to/src]
All requests are fulfilled by Playwright, no server or open port is needed.
A simulated native receiver records the actual requests from the app's JS.
No Unity code runs in this harness.
"""
import argparse,datetime,json,mimetypes,os,re,secrets,time,zipfile
from pathlib import Path
from urllib.parse import unquote
from playwright.sync_api import sync_playwright,expect

here=Path(__file__).resolve().parent

parser=argparse.ArgumentParser()
parser.add_argument('apk',nargs='?',type=Path)
parser.add_argument('--src',type=Path,default=Path.cwd())
args=parser.parse_args()
apk=zipfile.ZipFile(args.apk) if args.apk else None
kind=args.apk.name if apk else 'source'
origin='https://appassets.androidplatform.net'
prefix=origin+'/ui/'
start=prefix+'index.html'
service='http://127.0.0.1:4316'
if apk:
 match=re.search(rb'wss://([A-Za-z0-9.:-]+)/v1/play',apk.read('assets/app.js'))
 assert match
 service='https://'+match[1].decode()
token=secrets.token_hex(20)
def report(stage,**facts):
 row={'utc':datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),'build':kind,'stage':stage,**facts}
 text=json.dumps(row,ensure_ascii=False)
 print(text,flush=True)

def read(name):
 if apk:return apk.read('assets/'+name)
 return (args.src/'web'/name).read_bytes()
def policy():
 text=(args.src/'android/src/cn/twoplay/arcade/LocalSite.java').read_text()
 vals={}
 for k,v in re.findall(r'static final String (\w+) = ((?:"[^"]*"|\w+)(?:\s*\+\s*(?:"[^"]*"|\w+))*)\s*;',text):
  vals[k]=''.join(t[1:-1] if t.startswith('"') else vals[t] for t in re.findall(r'"[^"]*"|\w+',v))
 assert vals['START']==start and '/v1/day/feed' in vals['CSP']
 if apk:
  assert ('wss://'+match[1].decode()+'/v1/play').encode() in read('app.js')
  assert any(b'/v1/day/feed' in apk.read(n) for n in apk.namelist() if re.fullmatch(r'classes\d*\.dex',n))
 return vals['CSP'].replace('https://games.example.invalid',service)

# Renderer readiness, wallet RPC responses, and lifecycle events follow the
# real WebView bridge. Nothing here sends a voucher or calls the JS grant path.
bridge=r"""
(({key,profile,positive})=>{
 if(location.origin!=='https://appassets.androidplatform.net'||top!==self)return;
 if(!localStorage.duo_self)localStorage.duo_self=JSON.stringify({key,name:'桥接测试',avatar:3});
 const t=window.vtest={opened:false,starts:0,stops:0,active:null,events:[],passes:[],faults:[],held:false,
    dropInit:positive&&sessionStorage.reopen==='yes',dropped:false,accepted:[]};
 const check=(ok,name)=>{if(!ok)t.faults.push(name)};
 const active=(id,op)=>check(id===t.active&&!!id,'invalid token '+op);
 window.WebSocket=class{constructor(){throw Error('No real transport in voucher test')}};
 window.DuoProfile={open(id){check(id===profile&&!t.opened,'profile');t.opened=true;return '{}'},
   save(id){check(id===profile&&t.opened,'save');return true}};
 window.Duo={
   appOrientation(){},landscape(){},edgeToEdge(){},buzz(){},mediaLevel(){},capturePrompt(){return false},
   dayAction(id,op){check(id===profile,'day');return op==='take'?'""':op==='pending'?'[]':'true'},
   sandNativeReady(){return true},
   sandWindowVisible(){return true},
   sandStart(id){
     check(!t.active&&/^[0-9a-f]{32}$/.test(id)&&document.getElementById('arena')?.dataset.sandToken===id,'start');
     t.starts++;t.active=id;t.events.push('start');
     setTimeout(()=>{if(t.active===id){t.events.push('rendered');window.duoSandEvent(id,'rendered')}},70)
   },
   sandState(id,held,sharing){active(id,'state');t.held=held;check(!sharing,'solo sharing')},
   sandRect(id,r){active(id,'rect');check(JSON.parse(r).length===12,'bounds')},
   sandVolume(id,v){active(id,'volume')},
   sandEnd(id){active(id,'end');t.active=null;t.stops++;t.events.push('end')},
   sandWallet(id,n,op,a,b,c,d){
     active(id,op);t.events.push(op);
     if(op==='touch'||op==='block')return;
     check(!t.held,'held '+op);
     if(op==='passes'){
       check(n===0&&a===5&&b===0&&c===0&&d===0,'wrong pass payload');
       t.passes.push(a);
       // Drop the first native notification. The real request is one-way.
       if(!t.dropInit&&!t.dropped){t.dropped=true;return}
       t.accepted.push(a);return
     }
     check(Number.isSafeInteger(n)&&n>0&&(op==='init'||op==='read'),'wallet rpc');
     if(op==='init'&&t.dropInit){t.dropped=true;return}
     setTimeout(()=>window.duoSandWallet?.(id,n,[5300,3,2,4,4,1]),12)
   }
 };
})(__PARAMS__);
"""
def run(browser,positive,csp):
 key=secrets.token_hex(16)
 requests=[]
 errors=[]
 app=browser.new_context(viewport={'width':393,'height':852},is_mobile=True,has_touch=True,
     device_scale_factor=1,locale='zh-CN',timezone_id='Asia/Shanghai',service_workers='block',reduced_motion='reduce')
 def serve(route):
  req=route.request
  url=req.url.split('?')[0].split('#')[0]
  if req.url==service+'/v1/day/feed' and req.method=='POST':
   if (req.post_data_json!={'key':key,'op':'vouchers'} or req.headers.get('origin')!=origin or
       not req.headers.get('content-type','').lower().startswith('text/plain')):
    errors.append('wrong request details');return route.abort()
   requests.append(time.monotonic())
   headers={'Access-Control-Allow-Origin':origin,'Cache-Control':'no-store'}
   if positive and len(requests)==1:
    # The HTTP request reached the service but a successful response did not.
    return route.abort('timedout')
   return route.fulfill(status=200,json={'tickets':5 if positive else 0},headers=headers)
  name=unquote(url[len(prefix):]) if url.startswith(prefix) else ''
  if req.method!='GET' or not name or '..' in name or name.startswith('/') or (name.endswith('.html') and url!=start):
   errors.append('blocked request');return route.abort()
  try:data=read(name)
  except (FileNotFoundError,KeyError):
   if apk or name.endswith(('.js','.css','.html')):errors.append('missing asset '+name)
   return route.fulfill(status=404)
  if name=='index.html':
   data=data.replace(b'</head>',f'<meta name="duo-profile" content="{token}"></head>'.encode(),1)
  type_='text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream'
  return route.fulfill(status=200,content_type=type_,body=data,headers={'Content-Security-Policy':csp,
    'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'})
 app.route('**/*',serve)
 p=app.new_page();p.set_default_timeout(8500)
 p.on('pageerror',lambda e:errors.append('script '+e.name))
 p.add_init_script(bridge.replace('__PARAMS__',json.dumps({'key':key,'profile':token,'positive':positive})))
 def wait(condition):
  for _ in range(100):
   if p.evaluate('()=>('+condition+')'):return
   p.wait_for_timeout(65)
  raise AssertionError(condition)
 def tap(op):
  p.locator('[data-action="'+op+'"]:visible').first.tap()
 def enter():
  tap('detail/sand')
  assert p.evaluate('vtest.opened&&vtest.starts===0')
  tap('practice/sand')
  wait("vtest.events.includes('touch')&&vtest.active&&!localStorage.duo_sand_launch")
  assert p.evaluate("document.documentElement.classList.contains('sand-unity')&&document.querySelector('.sand-options button:enabled')!=null")
  assert not p.locator('.sand-wrap iframe').count()
  events=p.evaluate("vtest.events")
  assert events[:4]==['start','rendered','read','init'],events
 def leave():
  tap('menu');tap('quit');tap('leave')
  wait("!vtest.active&&vtest.stops===1&&!window.duoSandWallet&&!window.duoSandEvent")
  assert not p.evaluate('vtest.faults')
  assert not errors,errors
 def check_cache():
  data=p.evaluate("JSON.parse(localStorage.getItem('duo_sand-cloud-passes-v1'))")
  assert data=={'owner':key,'count':5},'Unexpected cached pass ceiling'
  assert p.evaluate('vtest.passes.every(n=>n===5)&&!vtest.faults.length')
 try:
  p.goto(start,wait_until='domcontentloaded')
  enter()
  if not positive:
   p.wait_for_timeout(550)
   assert len(requests)==1 and p.evaluate("!vtest.passes.length&&!localStorage.getItem('duo_sand-cloud-passes-v1')")
   leave()
   report('same display name, independent fixture',tickets=0,passCalls=0)
   return
  wait('vtest.passes.length===1')
  assert len(requests)==2 and requests[1]-requests[0]>=1.75
  check_cache()
  assert p.evaluate('vtest.dropped&&!vtest.accepted.length')
  report('cold launch, first HTTP reply missing',retryMs=round(1000*(requests[1]-requests[0])),passes=p.evaluate('vtest.passes'))
  tap('menu');wait('vtest.held');tap('close')
  wait('vtest.accepted.length>=1')
  p.wait_for_timeout(160)
  check_cache()
  assert len(requests)>=3
  report('first one-way bridge delivery ignored, resume reasserts ceiling',passes=p.evaluate('vtest.passes'))
  leave()
  count=len(requests)
  p.evaluate("sessionStorage.reopen='yes'")
  p.reload(wait_until='domcontentloaded')
  enter()
  wait('vtest.dropped&&vtest.accepted.length>=1')
  p.wait_for_timeout(220)
  assert len(requests)>count
  check_cache()
  report('reload, init callback missing',passes=p.evaluate('vtest.passes'),requests=len(requests))
  leave()
 except Exception:
  facts={}
  try:facts=p.evaluate("()=>({events:vtest.events,passes:vtest.passes,faults:vtest.faults})")
  except Exception:pass
  report('FAIL',requests=len(requests),errors=errors[:4],**facts)
  raise
 finally:app.close()

if __name__=='__main__':
 report('start',transport='intercepted',android='simulated',unity=False)
 csp=policy()
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,
    args=['--no-sandbox','--disable-background-networking','--disable-dev-shm-usage','--no-proxy-server',
          '--host-resolver-rules=MAP * ~NOTFOUND','--disable-webgl','--disable-gpu-compositing',
          '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessSendPreflights'])
  try:
   run(browser,True,csp)
   run(browser,False,csp)
  finally:browser.close()
 report('PASS',ceiling=5,identityControl=0)
