"""Two interactive clients. Optional argument: signed APK path. Uses local 4316 only.
Without an APK, use the source dev server on 4317. No Android bridge or debug UI."""
import asyncio,sys,zipfile,re,time,mimetypes,contextlib,os,json
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.async_api import async_playwright
import websockets
D=Path(__file__).resolve().parent
SRC=D.parent
APK=zipfile.ZipFile(sys.argv[1]) if len(sys.argv)>1 else None
ORIGIN='https://appassets.androidplatform.net/ui/'
LOOP='ws://127.0.0.1:4316'
stage='boot'
errors=[]
tasks=set()
def log(*v):print(time.strftime('%T'),*v,flush=True)
def step(label):
 global stage
 stage=label
 log('stage',label)

def constants():
 text=(SRC/'android/src/cn/twoplay/arcade/LocalSite.java').read_text()
 table={}
 for key,expr in re.findall(r'static final String (\w+) = ((?:"[^"]*"|\w+)(?:\s*\+\s*(?:"[^"]*"|\w+))*)\s*;',text):
  table[key]=''.join(t[1:-1] if t.startswith('"') else table[t] for t in re.findall(r'"[^"]*"|\w+',expr))
 return table

async def main():
 table=constants()
 if APK:
  code=APK.read('assets/app.js')
  assert b'arcadeQA' not in code
  endpoint=re.search(rb'wss://[A-Za-z0-9.:-]+/v1/play',code).group().decode()
  table['CSP']=table['CSP'].replace('wss://games.example.invalid',endpoint[:-8])
  assert endpoint in table['CSP']
  frames={table[k+'_RUNTIME']:table[k+'_CSP'] for k in ('CHRISTMAS','SAND')}
  frames[table['RUNTIME']]=table['FLASH_CSP']
  start=table['START']
 else:
  start='http://127.0.0.1:4317/'
  endpoint=LOOP+'/v1/play'
 async def load(route):
  url=route.request.url.split('#')[0]
  if not APK and url.startswith(start):return await route.continue_()
  name=unquote(url[len(ORIGIN):].split('?')[0]) if url.startswith(ORIGIN) else ''
  if not APK or route.request.method!='GET' or not name or 'assets/'+name not in APK.NameToInfo or (name.endswith('.html') and url!=start and url not in frames):
   errors.append('unexpected resource')
   return await route.abort()
  headers={'Content-Security-Policy':frames.get(url,table['CSP']),
   'X-Frame-Options':'SAMEORIGIN' if url in frames else 'DENY','X-Content-Type-Options':'nosniff',
   'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer',
   'Permissions-Policy':('camera=(self), microphone=(self)' if url==start else 'camera=(), microphone=()')+', geolocation=(), payment=(), usb=()'}
  mime='text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream'
  await route.fulfill(status=200,content_type=mime,headers=headers,body=APK.read('assets/'+name))
 async def pump(route,q,state):
  async with websockets.connect(LOOP+urlsplit(route.url).path,compression=None,proxy=None) as ws:
   async def out():
    while True:
     frame=await q.get()
     if frame is None:
      await ws.close();return
     await ws.send(frame)
   writer=asyncio.create_task(out())
   try:
    async for m in ws:
     if isinstance(m,str) and m.startswith(('{"t":"room"', '{"t":"call"')):
      data=json.loads(m)
      if data.get('t')=='room':
       state['phase']=data.get('phase');state['game']=data.get('game')
       if state['phase']=='play' and state['game']=='air':state['flew']=True
      if data.get('t')=='call' and data.get('op')=='invite' and data.get('data',{}).get('arrival')==1:
       state['automatic']=True
     route.send(m)
   finally:
    writer.cancel()
    with contextlib.suppress(asyncio.CancelledError,websockets.ConnectionClosed):await writer
    with contextlib.suppress(Exception):await route.close(code=1000,reason='qa')
 def wire(route,state):
  if route.url not in (endpoint,endpoint[:-4]+'browse'):
   errors.append('unexpected socket')
   return
  q=asyncio.Queue()
  route.on_message(q.put_nowait)
  t=asyncio.create_task(pump(route,q,state));tasks.add(t)
  def ended(task):
   tasks.discard(task)
   if not task.cancelled() and task.exception() and not isinstance(task.exception(),websockets.ConnectionClosed):errors.append('socket '+type(task.exception()).__name__)
  t.add_done_callback(ended)
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),headless=True,args=([] if os.getenv('GPU') else ['--disable-webgl','--disable-accelerated-2d-canvas','--disable-gpu-compositing'])+['--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding','--enable-unsafe-swiftshader','--use-fake-device-for-media-stream=fps=30','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'])
  pages=[];states=[]
  async def client(w,h):
   c=await b.new_context(viewport={'width':w,'height':h},permissions=['camera','microphone'],has_touch=True,device_scale_factor=1,reduced_motion='no-preference' if os.getenv('FULL_MOTION') else 'reduce',service_workers='block')
   p=await c.new_page();pages.append(p);state={};states.append(state)
   p.set_default_timeout(70000)
   p.on('pageerror',lambda e:errors.append('script '+e.name))
   p.on('console',lambda m:errors.append('console error') if m.type=='error' and (APK or '404' not in m.text) else None)
   await p.route('**/*',load)
   await p.route_web_socket('**/*',lambda route:wire(route,state))
   await p.goto(start,wait_until='domcontentloaded')
   await p.locator('[data-net] .ok').first.wait_for(state='attached')
   return p
  async def active():
   for p in pages:
    await p.locator('#duocall.cw-live.cw-mini:visible').wait_for()
    await p.wait_for_function("()=>document.querySelector('#duocall .cw-me').srcObject?.getVideoTracks()?.some(t=>t.readyState==='live')")
  async def click(p,key):
   await p.locator('[data-action="'+key+'"]:visible').first.click(timeout=19000)
  async def pair():
   step('source UI' if not APK else 'signed APK UI')
   a=await client(900,636);g=await client(375,812)
   step('create and join')
   await click(a,'friends')
   assert await a.locator('#pages .friend-page [data-arrival]').first.is_checked()
   await a.locator('#pages button[data-action^="create/"]').first.click()
   code=await a.locator('.room-code strong').inner_text()
   assert re.fullmatch(r'[0-9]{6}',code)
   await click(g,'join')
   assert await g.locator('#enter [data-arrival]').is_checked()
   await g.fill('#code',code);await g.locator('#enter button').click()
   step('automatic video and inset')
   await active()
   assert states[1].get('automatic')
   for p in pages:await p.wait_for_function("()=>document.querySelector('#duocall .cw-silhouette').hidden")
   step('automatic lobby following')
   for p in pages:assert not await p.locator('[data-action=follow], [data-cmd=voice]').count()
   await g.locator('#sharedSurface .library').wait_for()
   step('tree host and guest')
   # ci.109 puts the tree both in the first spotlight slide and the app strip.
   # Older test builds used a separate banner.
   hero='#pages .spot .winter[data-action="tree"]'
   await g.locator('#sharedSurface .spot .winter').first.wait_for()
   assert await a.locator('#pages .cinema-home button').first.get_attribute('data-action')=='tree'
   await a.locator(hero).first.click()
   h=a.frame_locator('#christmas-scene');v=g.frame_locator('#christmas-scene')
   await h.locator('body[data-role=host]').wait_for()
   await v.locator('body[data-role=guest]').wait_for()
   assert await v.locator('#theme').is_disabled()
   # The compositor is occasionally very slow in the software renderer.
   # The controls have fixed positions. Use an ordinary pointer click at
   # their centre, followed by independent guest DOM checks.
   async def touch(selector,n=0):
    item=h.locator(selector).nth(n)
    await item.wait_for()
    box=await item.bounding_box()
    assert box and box['width'] and box['height']
    await a.mouse.click(box['x']+box['width']/2,box['y']+box['height']/2)
   async def theme(i):
    await touch('#theme')
    await touch('#themePanel button',i)
    await v.locator('body[data-v="'+str(i)+'"]').wait_for()
   step('galaxy')
   await theme(1);log('second theme applied')
   await touch('#act');log('unfold')
   for p in pages:
    await p.wait_for_function("()=>document.querySelector('#christmas-scene')?.contentWindow.starScene?.camera()[2]===1");log('galaxy presented')
   step('zoom via wheel')
   await a.mouse.move(423,322);await a.mouse.wheel(0,-430)
   for p in pages:await p.wait_for_function("()=>document.querySelector('#christmas-scene')?.contentWindow.starScene?.camera()[3]>2.9")
   await touch('#resetZoom')
   await g.wait_for_function("()=>document.querySelector('#christmas-scene')?.contentWindow.starScene?.camera()[3]<1.02")
   step('two local photo previews')
   await touch('#album')
   async with a.expect_file_chooser() as chooser:await touch('#pick')
   picker=await chooser.value;assert picker.is_multiple()
   def photo(key):
    name='christmas/'+key+'.webp'
    return {'name':key+'.webp','mimeType':'image/webp','buffer':APK.read('assets/'+name) if APK else (SRC/'web'/name).read_bytes()}
   await picker.set_files([photo('p0'),photo('p1')]);log('two photos selected')
   await h.locator('#slots .remove').nth(1).wait_for()
   await touch('#done')
   await v.locator('#frames .photo img').nth(1).wait_for()
   await g.wait_for_function("()=>Array.from(document.querySelector('#christmas-scene').contentDocument.querySelectorAll('#frames img')).filter(i=>i.naturalWidth>0&&i.src.startsWith('data:image/jpeg')).length===2")
   step('synchronized viewer')
   box=await h.locator('#frames .photo').first.bounding_box()
   await a.mouse.click(box['x']+box['width']/2,box['y']+box['height']/2)
   await h.locator('#view[open]').wait_for();await v.locator('#view[open]').wait_for()
   await touch('#view .close')
   await v.locator('#view[open]').wait_for(state='detached')
   await touch('#album')
   for _ in range(2):await touch('#slots .remove')
   await v.locator('#frames .photo').first.wait_for(state='detached')
   await touch('#done')
   step('third theme then leave')
   await theme(2)
   await touch('#leave')
   await g.locator('#christmas-scene').wait_for(state='detached')
   await g.locator('#sharedSurface .library').wait_for()
   await active()
   step('paired flight')
   await click(a,'detail/air')
   for p in pages:
    await p.locator('#arena #board').wait_for()
    await p.locator('#arena #count').wait_for(state='hidden')
   for _ in range(120):
    if all(s.get('flew') for s in states):break
    await asyncio.sleep(.1)
   assert all(s.get('flew') for s in states)
   await active()
   step('return to room')
   if await a.locator('[data-action="table"]:visible').count():
    await click(a,'table')
   else:
    if not await a.locator('[data-action="returnLobby"]:visible').count():
     await click(a,'menu');await click(a,'quit')
    await click(a,'returnLobby')
   await g.locator('#sharedSurface .duo-room').wait_for()
   await active()
   step('automatic solo spectator, same call')
   await click(a,'practice/air')
   await click(a,'solo0/air')
   await g.locator('#spectate.view').wait_for()
   await active()
   await click(a,'menu');await click(a,'quit');await click(a,'leave')
   await g.locator('#spectate').wait_for(state='hidden')
   await g.locator('#sharedSurface .duo-room').wait_for()
   await active()
   step('guest stop, independent call')
   await g.locator('#stopFollow').click()
   await g.locator('#sharedSurface').wait_for(state='hidden')
   await active()
   await a.locator('#duocall .cw-move').click()
   await a.locator('#duocall button[data-cmd=end]').click()
   for p in pages:await p.locator('#duocall').wait_for(state='hidden')
   step('one tap manual call by guest, explicit host answer')
   await click(g,'call')
   await a.locator('#duocall [data-cmd=video]').wait_for()
   for p in pages:assert not await p.locator('[data-action=follow], [data-cmd=voice]').count()
   assert not await g.locator('#duocall [data-cmd=video]').count()
   await a.locator('#duocall [data-cmd=video]').click()
   await active()
   await g.locator('#sharedSurface .library').wait_for()
   step('guest hangs up and stops follow')
   await g.locator('#duocall .cw-move').click()
   await g.locator('#duocall button[data-cmd=end]').click()
   for p in pages:await p.locator('#duocall').wait_for(state='hidden')
   await g.locator('#sharedSurface').wait_for(state='hidden')
   if errors:raise AssertionError()
   log('PASS', 'APK' if APK else 'source','automatic call, tree, three themes, transition, synchronized zoom/photos, paired game, solo spectator, room, independent exit, manual call and hangup')
  try:await pair()
  finally:
   await b.close()
   for task in list(tasks):task.cancel()
   if tasks:await asyncio.gather(*tasks,return_exceptions=True)
if __name__=='__main__':
 try:asyncio.run(main())
 except Exception as e:
  import traceback
  log('FAIL',stage,'line',traceback.extract_tb(e.__traceback__)[-1].lineno,'script lines',[f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename==__file__],type(e).__name__,errors[:5]);sys.exit(1)
