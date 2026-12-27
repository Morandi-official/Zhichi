"""Offline gallery playback pressure check against a signed APK.
From project root: python3 -IB tests/day-playback.py file.apk sha256 --pressure
Requires Playwright, Chromium, Python 3.11 or later and ffmpeg.
Synthetic image bytes and locally generated silence only.
"""
from pathlib import Path
import os,sys,base64,mimetypes,re,hashlib,zipfile,json,shutil
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
logs=Path(__file__).resolve().parent
import subprocess,tempfile
with tempfile.TemporaryDirectory() as scratch:
 tmp=Path(scratch)/'silent.m4a'
 subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','anullsrc=channel_layout=mono:sample_rate=16000','-t','60','-c:a','aac','-b:a','24k','-movflags','+faststart','-n',tmp],check=True)
 clip=tmp.read_bytes()
apk=Path(sys.argv[1])
expected=sys.argv[2]
with apk.open('rb') as stream:
 assert hashlib.file_digest(stream,'sha256').hexdigest()==expected
z=zipfile.ZipFile(apk)
print('Verified APK digest. assets/app.js',hashlib.sha256(z.read('assets/app.js')).hexdigest(),flush=True)
url='https://appassets.androidplatform.net/ui/'
source=Path('android/src/cn/twoplay/arcade/LocalSite.java').read_text()
constants={}
for key,expression in re.findall(r'static final String (\w+) = ((?:"[^"]*"|\w+)(?:\s*\+\s*(?:"[^"]*"|\w+))*)\s*;',source):
 constants[key]=''.join(token[1:-1] if token.startswith('"') else constants[token] for token in re.findall(r'"[^"]*"|\w+',expression))
csp=constants['CSP']
init=(logs/'day-media.py').read_text().split('init = r"""',1)[1].split('"""',1)[0]
init=init.replace('window.WebSocket=class {','''localStorage.duo_prefs=JSON.stringify({music:false,sfx:false,haptic:false,reduce:true,perf:false})
window.WebSocket=class {''').replace('constructor(){window.daySocket=this;','constructor(uri){this.readyState=0;if(!String(uri).endsWith("/day"))return;window.daySocket=this;').replace("window.urls=new Set()",'''window.urls=new Set()
window.visited=new Set()
window.nativeVoice=null
window.voiceBlob=''
window.audioEvents=[]''').replace('urls.add(u);return u','''if(['image/jpeg','audio/mp4'].includes(obj.type)){
  urls.add(u);visited.add(u)
  if(obj.type==='audio/mp4')window.voiceBlob=u;
}return u''')
init=init[:init.index('window.Audio=class')] + '''const AudioClass=window.Audio;
window.Audio=function(...args){const node=new AudioClass(...args);for(const name of ['playing','pause','ended','error','emptied']){
   node.addEventListener(name,()=>{
    if(node!==window.nativeVoice && node.src!==voiceBlob)return
    window.nativeVoice=node;window.audioEvents.push(name)
   })
 }return node;
}
''' +init[init.index('window.waits=new Map()'):]
init=init.replace("audio?'AAAA'","audio?'"+base64.b64encode(clip).decode()+"'").replace("window.fetch=async(url,{body,signal})=>{","window.fetch=async(url,{body,signal}={})=>{if(!String(url).endsWith('/day/feed'))return new Response('',{status:404});")
if '--pressure' in sys.argv:
 init=init.replace('window.visited=new Set()', 'window.visited=new Set();window.sizes=new Map()').replace('visited.add(u)','visited.add(u);sizes.set(u,obj.size)')
 init=init.replace("const jpg=()=>document.createElement('canvas').toDataURL('image/jpeg').split(',')[1]",r"""
let cachedImage=''
const jpg=()=>{
 if(cachedImage)return cachedImage
 const raw=atob(document.createElement('canvas').toDataURL('image/jpeg').split(',')[1])
 // Deterministic, synthetic JPEG metadata keeps the fixture tiny on disk.
 const part=String.fromCharCode(255,239,255,242)+'x'.repeat(65520)
 cachedImage=btoa(raw.slice(0,2)+part.repeat(16)+raw.slice(2))
 return cachedImage
}
""")
init='(()=>{'+init+'})();'
used=set()
def serve(route):
 req=route.request.url
 if not req.startswith(url):return route.abort()
 name='assets/'+urlsplit(req).path[4:]
 if '..' in name or name not in z.namelist():return route.abort()
 info=z.getinfo(name)
 if info.file_size>1200000 or name.endswith(('.mp3','.ogg','.mp4','.m4a','.aac','.wav','.swf','.wasm')):return route.abort()
 used.add(name)
 return route.fulfill(status=200,headers={'content-security-policy':csp,'cache-control':'no-store'},content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream',body=z.read(name))
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox','--no-proxy-server','--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND','--disable-dev-shm-usage','--disable-gpu-compositing'])
 c=b.new_context(is_mobile=True,has_touch=True,locale='zh-CN',viewport={'width':393,'height':852},service_workers='block')
 c.route('**/*',serve)
 p=c.new_page();p.set_default_timeout(25000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(type(e).__name__))
 p.add_init_script(init)
 def wait(condition,arg=None):
  import time
  end=time.monotonic()+25
  while time.monotonic()<end:
   ok=p.evaluate(condition,arg)
   if ok:return
   p.wait_for_timeout(90)
  raise AssertionError("timeout "+condition)
 def say(s):print(s,flush=True)
 def tab(a):p.locator(f'nav [data-action={a}]').tap()
 def act(a,i):p.locator(f'[data-day={a}]').nth(i).tap()
 def state():
  return p.evaluate('''()=>({n:urls.size,all:visited.size,voice:urls.has(voiceBlob),paused:nativeVoice?.paused,t:Math.floor(nativeVoice?.currentTime*1000),s:audioEvents.slice(-5),pending:records.running,peak:records.peak,buttons:document.querySelectorAll('article.mo-card').length})''')
 try:
  p.goto(url+'index.html')
  say(('loaded', sorted(set(['assets/index.html','assets/style.css','assets/app.js'])&used), p.evaluate("document.createElement('audio').canPlayType('audio/mp4; codecs=\"mp4a.40.2\"')")))
  assert not p.evaluate('!!window.arcadeQA')
  tab('day');wait('waits.size===2')
  p.evaluate('jump(5)')
  p.wait_for_timeout(260)
  act('listen',5)
  wait('nativeVoice?.currentTime>0.08 && !nativeVoice.paused')
  assert p.evaluate('nativeVoice instanceof HTMLAudioElement && nativeVoice.src===voiceBlob && holdPhotos')
  say(('PASS real audio element playing silent AAC before photo release',state()))
  p.evaluate('releaseAll()')
  act('comment',5)
  p.locator('#mo-reply').fill('留给第六条')
  act('comment',5)
  act('comment',6)
  assert p.locator('#mo-reply').input_value()==''
  p.locator('#mo-reply').fill('留给第七条')
  p.evaluate("duoBack()")
  act('comment',5)
  assert p.locator('#mo-reply').input_value()=='留给第六条'
  act('comment',5)
  act('comment',6)
  assert p.locator('#mo-reply').input_value()=='留给第七条'
  act('comment',6)
  say(('PASS separate reply drafts, back and toggle',state()))
  for i in ([11,16,23] if '--pressure' in sys.argv else [0,4,8,11,16,22,23]):
   if i==16:
    p.locator('[data-day=more]').tap()
    wait("document.querySelectorAll('.mo-card').length===24")
    p.set_viewport_size({'width':1024,'height':740})
   p.evaluate('jump(%d)'%i)
   wait('''i=>Array.from(document.querySelectorAll('.mo-card')[i].querySelectorAll('img[data-asset]')).every(im=>im.naturalWidth>0)''',arg=i)
   assert p.evaluate('nativeVoice.src===voiceBlob&&urls.has(voiceBlob)&&!nativeVoice.paused')
  wait('records.running===0')
  g=state()
  if '--pressure' in sys.argv:
   live=p.evaluate('Array.from(urls).reduce((n,u)=>n+sizes.get(u),0)')
   total=p.evaluate('Array.from(visited).reduce((n,u)=>n+sizes.get(u),0)')
   assert live<=24*1024*1024 and total>48*1024*1024 and g['n']<30
   say(('PASS under 24 MiB for oversized synthetic photos',live,total))
  assert g['all']>48 and g['n']<=32 and g['s']==['playing'] and g['peak']<=3
  say(('PASS after cache eviction and rotation',g))
  act('zoom',207)
  wait("document.querySelector('#mo-view img')?.naturalWidth>0")
  p.locator('[data-day=nextImg]').tap()
  wait("document.querySelector('#mo-view img')?.naturalWidth>0")
  p.evaluate('duoBack()')
  assert p.evaluate('nativeVoice.src===voiceBlob&&urls.has(voiceBlob)&&!nativeVoice.paused')
  p.evaluate('holdPhotos=true;jump(5)')
  wait('waits.size>=1')
  tab('me')
  wait('nativeVoice.paused&&!nativeVoice.hasAttribute("src")&&records.running===0&&!urls.size')
  say(('PASS leave daily via app navigation during playback and pending photos',state()))
  p.evaluate('releaseAll()');tab('day')
  wait("document.querySelector('img[data-asset]')?.naturalWidth>0")
  act('listen',0)
  wait('nativeVoice?.currentTime>0.08 && !nativeVoice.paused')
  assert p.evaluate('audioEvents.filter(x=>x==="playing").length===2')
  act('listen',0)
  wait('nativeVoice.paused&&!nativeVoice.hasAttribute("src")')
  tab('me')
  wait('!urls.size')
  assert not errors,errors
  say(('PASS reentry, new voice, stop and release',state()))
 except BaseException:
  print('Test state',state(),errors,'nav',p.evaluate("Array.from(document.querySelectorAll('nav [data-action]')).map(e=>e.dataset.action)"),flush=True)
  raise
 finally:b.close()
