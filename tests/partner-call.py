"""Run two isolated Chromium contexts against a temporary authenticated pair.
From the project root run python3 -IB tests/partner-call.py /path/to/signed.apk
Append --drift to interrupt each race connection without throttling the link.
Append --festival to exercise the New Year and Christmas scenes during the call.
Use PORTRAIT_HOST=1 with --festival to swap the screen sizes.
Append --journal to test mixed posts instead of calls. Requires ffmpeg.
Synthetic profiles, camera and microphone. The APK supplies the original page,
styles and bundled JS. Only the ephemeral loopback service handles traffic.
"""
import subprocess,tempfile,uuid
import asyncio,sys,zipfile,re,time,mimetypes,contextlib,os,json
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.async_api import async_playwright
import websockets
D=Path(__file__).resolve().parent
SRC=D.parent
APK=zipfile.ZipFile(sys.argv[1])
ORIGIN='https://appassets.androidplatform.net/ui/'
LOOP=None
drift=sys.argv[2:]==['--drift']
journal=sys.argv[2:]==['--journal']
festival=sys.argv[2:]==['--festival']
# Keep the historical one-shot fixture for packages without room schedules.
scheduled=festival and 'assets/christmas/midnight.js' in APK.NameToInfo and b'schedule(event)' in APK.read('assets/christmas/midnight.js')
chime_target=int(time.time()*1000)+3600000 if scheduled else 1798732800000
assert drift or journal or festival or not sys.argv[2:]
def journal_source():
 # Only the attachment bridge is simulated. Both pages use the signed
 # application code and its real API with a disposable loopback database.
 import base64
 def generate(*args):
  body=subprocess.check_output(['ffmpeg','-loglevel','error','-f','lavfi','-i',*args,'pipe:1'])
  return base64.b64encode(body).decode()
 image=generate('color=c=blue:s=32x32','-frames:v','1','-c:v','mjpeg','-threads','1','-f','image2pipe')
 # A seekable file includes the same finalized duration that the
 # Android recorder writes. Fragmented MP4 has no usable movie duration.
 with tempfile.TemporaryDirectory() as temp:
  f=Path(temp)/'silence.m4a'
  subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','anullsrc=r=24000:cl=mono',
                  '-t','4','-c:a','aac','-movflags','+faststart',f],check=True)
  voice=base64.b64encode(f.read_bytes()).decode()
 return """(()=>{
  if(top!==self)return;
  const media=MEDIA;
  const original=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   if(this.tagName==='AUDIO')window.testAudio=this;
   return original.apply(this,arguments);
  };
  const send=(id,state,extra={})=>dispatchEvent(new CustomEvent('duoDay',{detail:{id,state,type:'dayMedia',...extra}}));
  window.Duo={landscape(){},appOrientation(){},dayAction(token,k,args){
   if(k==='take')return 'null';
   if(k==='pending')return '[]';
   if(k==='media'){
    const {id,op}=JSON.parse(args);
    setTimeout(()=>{
     if(op==='record')return send(id,'recording');
     if(op==='cancel')return send(id,'cancel');
     if(op!=='stop'&&op!=='photo')throw Error('unexpected attachment');
     const audio=op==='stop';
     send(id,'processing');
     send(id,'chunk',{data:audio?media.audio:media.image});
     send(id,'result',{mime:audio?'audio/mp4':'image/jpeg',duration:audio?4:0});
    },25);
   }
   return 'true';
  }};
 })()""".replace('MEDIA',json.dumps(dict(image=image,audio=voice)))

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

 code=APK.read('assets/app.js')
 assert b'arcadeQA' not in code
 endpoint=re.search(rb'wss://[A-Za-z0-9.:-]+/v1/play',code).group().decode()
 host=urlsplit(endpoint).netloc
 table['CSP']=table['CSP'].replace('games.example.invalid',host)
 # Production rewrites HTTPS as well as WSS. Match the compiled policy.
 assert table['CSP'].encode() in APK.read('classes.dex')
 feed='https://'+host+'/v1/day/feed'
 seen=[]
 assert endpoint in table['CSP']
 frames={table[k+'_RUNTIME']:table[k+'_CSP'] for k in ('CHRISTMAS','SAND')}
 frames[table['RUNTIME']]=table['FLASH_CSP']
 start=table['START']
 async def load(route,token):
  url=route.request.url.split('#')[0]
  if url==feed and route.request.method=='POST':
   assert re.fullmatch(r'ws://127[.]0[.]0[.]1:[0-9]+',LOOP)
   op=json.loads(route.request.post_data)['op']
   assert op in ('list','calendar') or journal and op in ('upload','publish','media')
   reply=await route.fetch(url='http'+LOOP[2:]+'/v1/day/feed',max_redirects=0,headers={'Origin':ORIGIN.removesuffix('/ui/'),'Content-Type':'text/plain;charset=UTF-8'})
   if reply.status==200:seen.append((op,token))
   else:errors.append('synthetic feed error '+str(reply.status))
   return await route.fulfill(response=reply)
  name=unquote(url[len(ORIGIN):].split('?')[0]) if url.startswith(ORIGIN) else ''
  if route.request.method!='GET' or not name or 'assets/'+name not in APK.NameToInfo or (name.endswith('.html') and url!=start and url not in frames):
   errors.append('unexpected resource '+urlsplit(url).path[:65])
   return await route.abort()
  headers={'Content-Security-Policy':frames.get(url,table['CSP']),
   'X-Frame-Options':'SAMEORIGIN' if url in frames else 'DENY','X-Content-Type-Options':'nosniff',
   'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer',
   'Permissions-Policy':('camera=(self), microphone=(self)' if url==start else 'camera=(), microphone=()')+', geolocation=(), payment=(), usb=()'}
  mime='text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream'
  body=APK.read('assets/'+name)
  if url==start:
   # Same one-time capability as ProfileStore.java, in the top-level HTML only.
   assert b'</head>' in body and len(body)<16384
   body=body.replace(b'</head>',f'<meta name="duo-profile" content="{token}"></head>'.encode(),1)
  await route.fulfill(status=200,content_type=mime,headers=headers,body=body)
 async def pump(route,q,state):
  async with websockets.connect(LOOP+urlsplit(route.url).path,compression=None,proxy=None) as ws:
   if route.url==endpoint:state['ws']=ws
   async def out():
    while True:
     frame=await q.get()
     if frame is None:
      await ws.close();return
     if drift and route.url==endpoint and state.get('hold'):
      state['upBlocked']=True
      await state['unhold'].wait()
     if drift and route.url.endswith('browse') and state.get('hold') and isinstance(frame,str) and frame.startswith('{'):
      c=json.loads(frame)
      if c.get('t')=='i':
       state['copy'].append((c['q'],c['a']['k'],c['a'].get('v')))
     await ws.send(frame)
   writer=asyncio.create_task(out())
   try:
    async for m in ws:
     if isinstance(m,str) and m.startswith('{'):
      data=json.loads(m)
      op=data.get('op','')
      kind=data.get('t','')
      if kind=='call' and op=='mode':
       state['mode_count']=state.get('mode_count',0)+1
       if state['mode_count'] in (1,10,20,40,80,160,320,640):
        log('mode events',state['mode_count'],list(data.get('data',{}).keys())[:6])
      if kind in ('cinema','bond','hello','denied','follow','error','call') and op not in ('view','candidate','stats'):
       state['events']=(state.get('events',[])+[kind+'/'+op])[-18:]
      if kind=='follow' and op=='start':state['leases'].append(data['sid'])
      if data.get('t')=='room':
       state['phase']=data.get('phase');state['game']=data.get('game')
       if state['phase']=='play' and state['game']=='air':state['flew']=True
      if data.get('t')=='call' and data.get('op')=='invite' and data.get('data',{}).get('arrival')==1:
       state['automatic']=True
     if drift and isinstance(m,bytes) and m.startswith(b'DR\x01\x04'):
      assert 140<=len(m)<=196
      state['packed']=state.get('packed',0)+1
      side=route.url.endswith('browse')
      k='alt' if side else 'main'
      state[k]=state.get(k,0)+1
      if side and state.get('hold'):
       state['backup'].append((int.from_bytes(m[12:16],'big'),int.from_bytes(m[16:20],'big')))
     if drift and (route.url==endpoint and state.get('hold') or state.get('both')):
      state['downBlocked']=True
      await state['unhold'].wait()
     route.send(m)
   finally:
    writer.cancel()
    with contextlib.suppress(asyncio.CancelledError,websockets.ConnectionClosed):await writer
    with contextlib.suppress(Exception):await route.close(code=1000,reason='qa')
 def wire(route,state):
  if route.url not in (endpoint,endpoint[:-4]+'browse',endpoint[:-4]+'day'):
   errors.append('unexpected socket')
   return
  q=asyncio.Queue()
  route.on_message(q.put_nowait)
  t=asyncio.create_task(pump(route,q,state));tasks.add(t)
  def ended(task):
   tasks.discard(task)
   if not task.cancelled() and task.exception() and not isinstance(task.exception(),websockets.ConnectionClosed):errors.append('socket '+type(task.exception()).__name__)
  t.add_done_callback(ended)
 stub=journal_source() if journal else None
 async with async_playwright() as pw:
  capture=os.environ.get("TEST_CAMERA_Y4M")
  source=["--use-file-for-fake-video-capture="+str(Path(capture).resolve(strict=True))] if capture else []
  b=await pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),headless=True,args=source+([] if os.getenv('GPU') else ['--disable-gpu','--disable-webgl','--disable-accelerated-2d-canvas','--disable-gpu-compositing'])+['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-proxy-server','--mute-audio','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding','--enable-unsafe-swiftshader','--use-fake-device-for-media-stream=fps=30','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'])
  pages=[];states=[]
  async def client(w,h):
   c=await b.new_context(viewport={'width':w,'height':h},permissions=['camera','microphone'],has_touch=True,device_scale_factor=.7,reduced_motion='no-preference' if os.getenv('FULL_MOTION') else 'reduce',service_workers='block')
   p=await c.new_page();pages.append(p);state={"leases":[]};states.append(state)
   p.set_default_timeout(23000)
   p.on('pageerror',lambda e:errors.append('script '+e.name))
   p.on('console',lambda m:errors.append('console error') if m.type=='error' and (APK or '404' not in m.text) else None)
   i=len(states)-1
   token=str(uuid.uuid4())
   await p.add_init_script("""(() => {
    if(self!==top)return;
    let paints=0;
    const proto=CanvasRenderingContext2D.prototype, draw=proto.drawImage;
    proto.drawImage=function(...args) {
     const result=draw.apply(this,args);
     if(this.canvas.matches('#duocall .cw-stage canvas'))paints++;
     return result;
    };
    // The mini view prefers a decoded YUV inset. Counting only the old
    // canvas would falsely report a stall while this video keeps playing.
    let composites=0;
    const observed=new WeakSet();
    const watchV=()=>{
     for(const video of document.querySelectorAll('#duocall .cw-stage .cw-inset,#duocall .cw-stage .cw-remote')){
      if(observed.has(video)||!video.requestVideoFrameCallback)continue;
      observed.add(video);
      const next=()=>{
       if(!video.isConnected)return;
       const r=video.getBoundingClientRect();
       if(r.width>1&&r.height>1&&!video.hidden&&getComputedStyle(video).visibility==='visible'&&!video.paused&&video.videoWidth>0)composites++;
       video.requestVideoFrameCallback(next)
      };
      video.requestVideoFrameCallback(next)
     }
    };
    new MutationObserver(watchV).observe(document,{subtree:true,childList:true});
    window.callPictureCount=()=>{
     const root=document.querySelector('#duocall .cw-stage');
     if(!root||root.hidden||!root.querySelector('.cw-silhouette').hidden)return 0;
     return composites+paints
    };
    const i=INDEX, token="TOKEN", selfRow=JSON.stringify({key:(i?'b':'a').repeat(32),name:i?'远星':'萤火',avatar:i});
    const records={self:'0'+selfRow};
    let opened=false;
    window.DuoProfile={
     open(t){if(t!==token||opened)throw Error('capability');opened=true;return JSON.stringify(records)},
     save(t,k,v){if(!opened||t!==token)return false;records[k]=v;return true},
     installation(t,op,row){
      if(!opened||t!==token)throw Error('capability');
      if(op==='open')return JSON.stringify({device:(i?'2':'1').repeat(64),offline:false});
      if(op==='allow'&&JSON.parse(row.slice(1)).key===JSON.parse(selfRow).key)return 'ok';
      throw Error('unexpected membership action')
     }
    };
   })()""".replace('INDEX',str(i)).replace('TOKEN',token))
   if drift:await p.add_init_script("""(() => {
    if(self!==top)return;
    window.signs={};window.receivedLag=[];
    const fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(...args){
     if(this.canvas.id==='board'){
       const t=String(args[0]);if(t==='网络波动，正在同步')window.receivedLag.push(performance.now())
       if(['追风','星芒','/4'].includes(t)||t.includes('6.22 km'))window.signs[t]='ok';
     }
     return fill.apply(this,args)
    };
   })()""")
   if journal:await p.add_init_script(stub)
   await p.route('**/*',lambda route:load(route,token))
   await p.route_web_socket('**/*',lambda route:wire(route,state))
   await p.goto(start,wait_until='domcontentloaded')
   await p.locator('#bondToggle:visible').wait_for()
   if b'zhichi.notice.2027.191' in APK.read('assets/app.js'):
    await p.locator('#ny-update[open]').get_by_text('知道了').click(timeout=9500)
   return p
  async def wait(p,check):
   end=time.monotonic()+18
   while not await p.evaluate(check):
    if time.monotonic()>end:raise TimeoutError()
    await asyncio.sleep(.12)
  async def active():
   for p in pages:
    await p.locator('#duocall.cw-live.cw-mini:visible').wait_for()
    await wait(p,"()=>document.querySelector('#duocall .cw-me').srcObject?.getVideoTracks()?.some(t=>t.readyState==='live')")
  async def pictures(label):
   async def visible(p):
    n=await p.evaluate("callPictureCount()")
    await wait(p,'()=>callPictureCount()>='+str(n+3))
    return await p.evaluate("callPictureCount()")
   counts=await asyncio.gather(*(visible(p) for p in pages))
   log(label,counts)
  async def click(p,key):
   await p.locator('[data-action="'+key+'"]:visible').first.click(timeout=19000)
  async def exchange(a,g):
   for p in [a,g]:
    await click(p,"day")
    await p.locator('[data-day="compose"]:visible').first.wait_for()
   for x in range(80):
    if len({token for op,token in seen if op=='list'})==2:break
    await asyncio.sleep(.15)
   assert len({token for op,token in seen if op=='list'})==2
   step('pair journals connected to isolated server')
   for i,(p,q) in enumerate([(a,g),(g,a)]):
    def btn(key):return p.locator('[data-day="'+key+'"]:visible').first
    await btn('compose').tap()
    name="isolated message "+str(i)
    await p.locator('#mo-write').fill(name)
    await btn('photo').tap()
    await p.locator('.mo-thumbs img').wait_for()
    await btn('mood').first.tap()
    hold=btn('record')
    await hold.scroll_into_view_if_needed()
    box=await hold.bounding_box()
    cdp=await p.context.new_cdp_session(p)
    await cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[dict(x=int(box['x']+box['width']/2),y=int(box['y']+box['height']/2),id=1)]})
    await p.wait_for_function("document.querySelector('[data-day=record]')?.textContent.includes('松开结束')")
    await asyncio.sleep(.92)
    await cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    await btn('hear').wait_for()
    step('synthetic image, audio and text ready in signed UI '+str(i))
    await btn('publish').tap()
    await p.locator('#mo-feed').get_by_text(name,exact=True).first.wait_for()
    step('published, looking for peer update '+str(i))
    post=q.locator('article[data-post]').filter(has_text=name)
    await post.wait_for()
    await q.wait_for_function("s=>Array.from(document.querySelectorAll('article[data-post]')).some(p=>p.textContent.includes(s)&&p.querySelector('img[data-asset]')?.naturalWidth>0)",arg=name)
    await post.locator('[data-day=listen]').tap()
    await post.locator('[data-day=listen][aria-label^=停止]').wait_for()
    await q.wait_for_function("()=>window.testAudio && testAudio.currentTime > 0.1 && !testAudio.paused")
    await post.locator('[data-day=listen]').tap()
    step('peer decoded image and started playback '+str(i))
   assert [k for k,t in seen].count('upload')==4 and [k for k,t in seen].count('publish')==2
   if errors:raise AssertionError()
  async def drive(a,g):
   step('dual signed drift')
   await click(a,'detail/drift')
   for p in pages:
    await p.locator('#board:visible').wait_for()
    await wait(p,'()=>Object.keys(window.signs).some(v=>v.includes("6.22 km"))')
   for p in pages:
    b=await p.locator('#board').bounding_box()
    await p.touchscreen.tap(b['x']+b['width']*.22,b['y']+b['height']*.29)
   assert all(st.get('game')=='drift' and st.get('phase')=='play' for st in states)
   for p in pages:
    await wait(p,"()=>signs['追风']&&signs['星芒']&&signs['/4']")
   step('both clients draw the extended course with four cars')
   for p in pages:await wait(p,"()=>document.querySelector('#board').classList.contains('drift-field')")
   until=time.monotonic()+16
   while not all(st.get('alt',0)>6 and st.get('main',0)>18 for st in states) and time.monotonic()<until:
    await asyncio.sleep(.14)
   assert all(st.get('alt',0)>6 and st.get('main',0)>18 for st in states),[(st.get('main',0),st.get('alt',0)) for st in states]
   step('both seats receive independently encoded motion streams')
   for i,(p,st) in enumerate(zip(pages,states)):
    await p.evaluate('()=>receivedLag.length=0')
    st.update(hold=True,unhold=asyncio.Event(),backup=[],copy=[])
    try:
     rect=await p.locator('#board').bounding_box()
     await asyncio.sleep(.11)
     for x in [.085,.22]:
      await p.touchscreen.tap(rect['x']+rect['width']*x,rect['y']+rect['height']*.85)
      await asyncio.sleep(.17)
     await asyncio.sleep(.88)
     assert st.get('upBlocked') and st.get('downBlocked')
     assert len(st['backup'])>=5 and all(a[0]<b[0] for a,b in zip(st['backup'],st['backup'][1:]))
     assert len(st['copy'])>=4 and st['copy'][-1][2]==0,st['copy']
     assert st['backup'][-1][1]>=st['copy'][-1][0]
     assert not await p.evaluate('()=>receivedLag.length')
     log('reserve during bidirectional pause, seat',i,'actions',len(st['copy']),'updates',len(st['backup']),'release acknowledged, no stall HUD')
    finally:
     st.update(hold=False)
     st['unhold'].set()
    await asyncio.sleep(.75)
    assert not await p.evaluate('()=>receivedLag.length')
   # Blocking both ordered connections must show the buffering notice.
   # Wait for it on the affected seat only. Neither client should be
   # permanently stuck when the original messages drain in order.
   st=states[1]
   st.update(both=True,unhold=asyncio.Event())
   try:
    await g.wait_for_function('()=>receivedLag.length>0',timeout=2500)
   finally:
    st['both']=False
    st['unhold'].set()
   await asyncio.sleep(.85)
   await g.evaluate('()=>receivedLag.length=0')
   for turn in range(6):
    for i,p in enumerate(pages):
     rect=await p.locator('#board').bounding_box()
     await p.touchscreen.tap(rect['x']+rect['width']*(.22 if (i+turn)%2==0 else .085),rect['y']+rect['height']*.85)
    await asyncio.sleep(.46)
   assert not await g.evaluate('()=>receivedLag.length')
   step('delivery resumed, driver HUD clear, finishing without checkpoint shortcuts')
   await asyncio.gather(*[p.locator('.race-places:visible').wait_for(timeout=195000) for p in pages])
   tables=[]
   for i,p in enumerate(pages):
    assert await p.locator('[data-action=again]').is_visible()
    table=await p.locator('.race-place').evaluate_all("rows=>rows.map(el=>[el.querySelector('i').textContent,el.querySelector('small').textContent,el.querySelector('strong').textContent,el.querySelector('span').textContent.replace(/^我$/,"+("'萤火'" if i==0 else "'远星'")+")])")
    assert len(table)==4
    tables.append(table)
   assert tables[0]==tables[1], tables
   assert all(st.get('packed',0)>520 for st in states)
   step('both finished with identical four-seat rankings, distances and times')
   if errors:raise AssertionError()
  async def pair():
   step('signed APK, two authorized synthetic members')
   if drift:
    a=await client(990,542);g=await client(812,375)
   elif festival and os.getenv('PORTRAIT_HOST')=='1':
    a=await client(375,812);g=await client(900,636)
   else:
    a=await client(900,636);g=await client(375,812)
   if journal:return await exchange(a,g)
   async def mirrored():
    await a.locator('#bondToggle[aria-label="正在共享"]:disabled').wait_for()
    await g.locator('#bondToggle[aria-label="跟随中 · 停止"]').wait_for()
    await g.locator('#sharedSurface .library').wait_for()
    assert len(states[0]['leases']) and states[0]['leases'][-1]==states[1]['leases'][-1]
   step('request, explicit consent and read-only host indicator')
   await g.locator('#bondToggle').click()
   await a.locator('#bondPrompt button:last-child').click()
   await mirrored()
   for p in pages:
    assert not await p.locator('#duocall.cw-live').count()
    assert not await p.locator('[data-action=follow], [data-cmd=voice]').count()
   step('drop follower transport, reauthorize and renew mirror')
   old=states[1]['leases'][-1]
   await states[1]['ws'].close(code=1000,reason='synthetic drop')
   for _ in range(140):
    if all(s['leases'][-1]!=old for s in states):break
    await asyncio.sleep(.1)
   assert all(s['leases'][-1]!=old for s in states)
   await mirrored()
   if drift:return await drive(a,g)
   step('mirror profile and music studio, update favorites on host')
   await click(a,'me')
   await g.locator('#sharedSurface .profile').wait_for()
   await click(a,'studio')
   await g.locator('#sharedSurface .studio #tune').wait_for()
   await a.locator('#pages #likeTrack').click()
   await g.locator('#sharedSurface #likeTrack.like').wait_for()
   await a.locator('#pages #likeTrack').click()
   await g.locator('#sharedSurface #likeTrack.like').wait_for(state='detached')
   await a.locator('#pages .studio [data-action=me]').click()
   await click(a,'home')
   await mirrored()
   step('independent video invitation, explicit answer')
   await g.locator('#bondCall').click()
   await a.locator('#duocall [data-cmd=video]').click()
   await active()
   await pictures('both remote pictures active')
   if festival:
    step('enter new year from signed lobby during call')
    await click(a,'tree')
    owner=a.frame_locator('#christmas-scene')
    guest=g.frame_locator('#christmas-scene')
    await guest.locator('#ny-open').wait_for(state='attached')
    await wait(g,"()=>document.querySelector('#christmas-scene').contentWindow.document.querySelector('#ny').classList.contains('ny-guest')")
    await active()
    for scene in (1,2,0):
     step('mirror scene and wish '+str(scene))
     await owner.locator('[data-ny="'+str(scene)+'"]').click()
     await guest.locator('[data-ny="'+str(scene)+'"][aria-pressed=true]').wait_for()
     await owner.locator('#ny-open').click()
     await guest.locator('#ny-note').wait_for()
     assert await owner.locator('#ny-message').inner_text()==await guest.locator('#ny-message').inner_text()
     await owner.locator('#ny-note-close').click()
     await guest.locator('#ny-note').wait_for(state='hidden')
     await owner.locator('#ny-world').click(position={'x':a.viewport_size['width']//2,'y':a.viewport_size['height']//3})
     await wait(g,"()=>document.querySelector('#christmas-scene').contentWindow.starScene.camera()[6]>0")
     await pictures('in scene '+str(scene))
    if 'assets/christmas/midnight.js' in APK.NameToInfo:
     # Replace only the outer room-clock reading on two isolated clients.
     # Keep the real scene, paint, call, touches and transport running.
     step('paired countdown on current scene')
     async def seek(offset):
      for page in (a,g):
       await page.evaluate("""stamp=>{
        const f=document.querySelector('#christmas-scene').contentWindow;
        f.starScene.setClock(()=>stamp)
       }""",chime_target+offset)
     await seek(-9540)
     for view in (owner,guest):
      await view.locator('#chime-number').get_by_text('10',exact=True).wait_for()
     await seek(-90)
     for view in (owner,guest):
      await view.locator('#chime-number').get_by_text('1',exact=True).wait_for()
     await seek(2700)
     for view in (owner,guest):
      await view.locator('.chime-wish').wait_for()
      assert '新年快乐' in await view.locator('.chime-wish').inner_text()
      await view.locator('#ny-midnight').click()
      assert not await view.locator('.chime-tap').is_visible()
     await pictures('both remote pictures during the midnight burst')
     await seek(8350)
     for view in (owner,guest):
      await view.locator('.chime-tap').wait_for()
      await view.locator('#ny-midnight').click()
      await view.locator('#ny-midnight').wait_for(state='detached')
     await active()
     await pictures('both pictures after the fade')
    await owner.locator('#ny-history').click()
    await guest.locator('#ny-memory').wait_for()
    await owner.locator('#ny-xmas').click()
    await guest.locator('#leave').wait_for()
    await active()
    await pictures('both viewing archived Christmas')
    await owner.locator('#leave').click()
    await guest.locator('#ny').wait_for()
    await active()
    await pictures('back in New Year')
    await owner.locator('#ny-exit').click()
    await g.locator('#christmas-scene').wait_for(state='detached')
    await mirrored()
    await pictures('both returned to lobby, call continues')
   else:
    for key,selector in [('day','#day'),('priorShelf','#reader'),('station','.z-station'),('storage','.device-store'),('studio','.studio')]:
     step('paired and in call '+key)
     if key!='day':await click(a,'me')
     await click(a,key)
     await a.locator('#pages '+selector).wait_for(timeout=12000)
     await active()
     await pictures(key)
     if key not in ('priorShelf','day'):await click(a,'me')
     await click(a,'home')
     await mirrored()
     await pictures('return to lobby '+key)
   step('guest stop, independent call')
   assert await g.locator('#bondToggle').get_attribute('aria-checked')=='true'
   await g.locator('#bondToggle').click()
   await g.locator('#sharedSurface').wait_for(state='hidden')
   await active()
   await pictures('both remote pictures after stop')
   await a.locator('#duocall .cw-move').click()
   await a.locator('#duocall button[data-cmd=end]').click()
   for p in pages:await p.locator('#duocall').wait_for(state='hidden')
   for p in pages:await p.locator('#bondToggle[aria-checked=false]').wait_for()
   if not festival:assert len({key for op,key in seen if op=='list'})==2,'both clients must load the feed'
   if errors:raise AssertionError()
  try:await pair()
  except Exception:
   log('error detail',str(sys.exc_info()[1])[:750])
   for p,s in zip(pages,states):
    log('events',s.get('events'))
    with contextlib.suppress(Exception),asyncio.timeout(3):
     log("state",s.get('events'),len(s['leases']),await p.evaluate("""()=>[document.querySelector('#bondToggle')?.ariaLabel,document.querySelector('#duocall')?.className,Array.from(document.querySelectorAll('button[data-action]')).filter(e=>e.offsetWidth).map(e=>e.dataset.action.split('/')[0]).slice(-14),document.querySelector('#christmas-scene')?.contentDocument?.body?.dataset?.role]"""))
   raise
  finally:
   await b.close()
   for task in list(tasks):task.cancel()
   if tasks:await asyncio.gather(*tasks,return_exceptions=True)
if __name__=='__main__':
 try:
  with tempfile.TemporaryDirectory() as temp:
   env=dict(PATH=os.environ['PATH'],HOME=temp,TMPDIR=temp,LANG='C.UTF-8')
   if scheduled:env['TEST_PAIR_CHIME_MS']=str(chime_target)
   with subprocess.Popen(['node','--no-warnings','tests/bond-room.mjs','--serve'],cwd=SRC,stdout=subprocess.PIPE,text=True,env=env) as node:
    try:
     line=node.stdout.readline().strip()
     match=re.fullmatch(r'LISTEN (ws://127\.0\.0\.1:[0-9]+)/v1/',line)
     assert match
     LOOP=match[1]
     asyncio.run(main())
    finally:node.terminate()
  if drift:log('PASS APK two independent control holds, both-path warning, recovery and complete race')
  elif journal:log('PASS APK two-way mixed posts with audio playback and image decode')
  elif festival:log('PASS APK New Year, three greetings, bursts, Christmas archive, return to lobby and independent call')
  else:log('PASS APK','bonded consent, reconnect, profile/studio/favorites, journal, shelf, storage and drive, two-way remote pictures and independent exits')
 except Exception as e:
  import traceback
  log('FAIL',stage,'line',traceback.extract_tb(e.__traceback__)[-1].lineno,'script lines',[f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename==__file__],type(e).__name__,errors[:5]);sys.exit(1)
