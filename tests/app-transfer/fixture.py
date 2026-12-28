"""Run from the checkout root with local Chromium. Only synthetic accounts."""
import base64,hashlib,os,subprocess,json,sys,time
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
web=Path.cwd()/'web'
origin='https://appassets.androidplatform.net/ui/'
proc=subprocess.Popen(['node',str(root/'server.mjs'),str(Path.cwd())],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
port=json.loads(proc.stdout.readline())['port']
def invite(name):
 proc.stdin.write(name+'\n');proc.stdin.flush();return json.loads(proc.stdout.readline())['code']
def fixture():
 b=json.dumps(dict(sand=dict(gold=5500,props=dict(remove=3,refresh=1,magnet=5),curLevelId=4,playedLevelIds=[1,2,3],ownCollects=[],guideRecord=dict(zhichiWalletV2=1)),sandSavedAtUnixMilliseconds=int(time.time()*1000))).encode()
 return dict(data=base64.b64encode(b).decode(),sha256=hashlib.sha256(b).hexdigest())
def route(r):
 url=r.request.url
 if url.startswith(origin):
  path=web/url[len(origin):].split('?')[0]
  assert path.is_relative_to(web)
  if path.name=='index.html':
   body=path.read_text().replace('</head>','<meta name="duo-profile" content="token'+str(r.request.frame.page.load_index)+'"></head>')
   r.request.frame.page.load_index+=1
   return r.fulfill(status=200,content_type='text/html;charset=utf-8',headers={'Cache-Control':'no-store'},body=body)
  if path.suffix in ['.js','.css','.json'] and path.exists():
   return r.fulfill(path=path,content_type='text/javascript' if path.suffix=='.js' else 'application/json' if path.suffix=='.json' else 'text/css')
  if path.suffix=='.js': print('MISSING',path)
  return r.fulfill(status=404,body='')
 if url.startswith('https://127.0.0.1:'+str(port)+'/'):return r.continue_()
 return r.abort()
def device(b):
 c=b.new_context(ignore_https_errors=True,viewport={'width':390,'height':840},has_touch=True,is_mobile=True)
 p=c.new_page()
 p.load_index=1
 p.set_default_timeout(30000)
 p.add_init_script(script=(root/'boot.js').read_text().replace(':PORT/',':'+str(port)+'/')+";"+(root/'mock.js').read_text())
 p.on('pageerror',lambda e:print('PAGE ERROR',e.message,e.stack[:500]))
 p.on('console',lambda m:print('CONSOLE ERROR',m.text[:160]) if m.type=='error' and not '404' in m.text else None)
 p.route('**/*',route)
 p.goto(origin+'index.html',wait_until="domcontentloaded")
 p.wait_for_function("sessionStorage.got_denied==='1'&&document.querySelector('dialog[open]')")
 p.wait_for_selector('dialog details[open] input')
 return p
def bind(p,code,flags={}):
 p.locator('dialog input').fill(code)
 x=p.evaluate("""f=>{Object.assign(sessionStorage,f);let form=document.querySelector('dialog form'),i=form.querySelector('input'),b=form.querySelector('button');let text=i.value;form.requestSubmit();form.requestSubmit();return [i.value===text,i.readOnly,b.disabled,b.innerText]}""",flags)
 assert x[:3]==[True,True,True],x
def accepted(p,name,invites=1,reopen=1):
 p.wait_for_function("sessionStorage.got_member>=1&&sessionStorage.sent_inventory>=1&&!document.querySelector('dialog[open]')&&sessionStorage.boot>=2")
 p.wait_for_timeout(200)
 x=p.evaluate("""()=>({name:JSON.parse(localStorage.duo_self)?.name,invites:+sessionStorage.invites,open:+sessionStorage.reopen,owner:JSON.parse(localStorage['fixture-profile']).offline,pending:JSON.parse(localStorage['fixture-profile']).restorePending,boot:+sessionStorage.boot,ready:!sessionStorage['profile-reopening']})""")
 assert x==dict(name=name,invites=invites,open=reopen,owner=True,pending=False,boot=1+reopen,ready=True),x
 assert p.locator('#pages').inner_text().strip()
def report(p):
 try:print('STATE',p.evaluate("""()=>({body:document.querySelector('dialog')?.innerText?.slice(0,200),...Object.fromEntries(Object.entries(sessionStorage).filter(([k,v])=>+v<20))})"""))
 except:pass
