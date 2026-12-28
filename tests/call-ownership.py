"""Two isolated browsers, local room service and synthetic camera/microphone.

Run from the source root with Playwright, Chromium and project node_modules.
The Android view transfer is explicitly simulated. No system camera, account,
signed application, shared server, downloaded media or remote ICE is used.
"""
import argparse
import asyncio
import contextlib
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import shutil
import subprocess
import threading
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]


class Page(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT/'web', **kwargs)

    def log_message(self, *_):
        pass


@contextlib.contextmanager
def services():
    with ThreadingHTTPServer(('127.0.0.1', 0), Page) as http:
        threading.Thread(target=http.serve_forever, daemon=True).start()
        hub = subprocess.Popen(['node', 'tests/rematch-hub.mjs','--trace-calls'], cwd=ROOT,
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        try:
            yield f'http://127.0.0.1:{http.server_port}/', int(hub.stdout.readline()), hub
        finally:
            http.shutdown()
            hub.stdin.close()
            try:
                hub.wait(timeout=5)
            except subprocess.TimeoutExpired:
                # A frozen renderer may not complete the WebSocket closing
                # handshake. Don't hide the test failure behind a second one.
                hub.terminate()
                hub.wait(timeout=5)


MOCK = r"""
window.events=[];
window.gaps={timer:0,ping:0,recv:0,task:0,blocked:0,queue:0};
if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
  new PerformanceObserver(batch=>{
    for(const task of batch.getEntries())gaps.task=Math.max(gaps.task,Math.round(task.duration))
  }).observe({entryTypes:['longtask']})
}
if(window.RTCPeerConnection){
  window.RTCPeerConnection=class extends RTCPeerConnection{
    constructor(...args){
      super(...args);
      this.addEventListener('connectionstatechange',()=>events.push(this.connectionState));
      this.addEventListener('icecandidate',e=>events.push(e.candidate?.type||'gathered'));
    }
  }
  for(const method of ['createOffer','createAnswer','setLocalDescription','setRemoteDescription','addIceCandidate']){
    const raw=RTCPeerConnection.prototype[method];
    RTCPeerConnection.prototype[method]=async function(...args){
      try{const result=await raw.apply(this,args);events.push(method);return result}
      catch(err){events.push(method+' '+err.name);throw err}
    }
  }
}
window.WebSocket=class extends WebSocket {
 constructor(url,...args){
   super(String(url).replace('127.0.0.1:4316','127.0.0.1:PORT'),...args);
   const main=String(url).endsWith('/play');
   if(main)this.addEventListener('close',e=>events.push('closed:'+e.code+' '+e.reason));
   this.addEventListener('message',e=>{
     if(e.data instanceof ArrayBuffer){
       const bytes=new Uint8Array(e.data);
       if(bytes[0]===67&&[2,5].includes(bytes[1]))voice++;
     }else if(main){
       const m=JSON.parse(e.data);
       if(m.t==='room')events.push(m.phase+' '+m.players.map(p=>+!!p?.online).join(''));
       if(m.t==='call'&&m.op==='end')events.push('end:'+m.data.reason);
     }
   })
 }
 send(data){
   if(typeof data==='string'&&data.startsWith('{')){
     const m=JSON.parse(data);
     if(m.t==='call'&&m.op!=='mode')events.push(m.op);
     if(m.t==='call'&&m.op==='end'||m.t==='leave'||m.t==='hide'&&m.on)stops.push(m.t);
   }
   return super.send(data)
 }
};
window.voice=0; window.paints=0; window.stops=[]; window.captured=[]; window.routes=[];
// This is a call ownership test, not a throughput benchmark. Cap the camera
// and app workload on shared software-rendering runners.
localStorage.setItem('duo_prefs',JSON.stringify({music:false,sfx:false,perf:false,fps30:true,quality:'low',reduce:true}));
localStorage.setItem('duo_callQuality','2');
const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
navigator.mediaDevices.getUserMedia=async v=>{
  const s=await real(v);
  captured.push(...s.getTracks());return s
};
window.Duo={
  landscape(){},edgeToEdge(){},buzz(){},gameRefresh(){},prepareCapture(){},
  capturePrompt:()=>false,callActive:v=>routes.push(v),
  cinemaReady:()=>true,xtReady:()=>true,cinema(id,k,v){
    if(k==='begin'&&!v.endsWith('guest'))setTimeout(()=>duoBT(id,'surface',true),1);
    if(k==='end')setTimeout(()=>{
      // During a TV -> lobby handoff the top-level document is transiently
      // hidden *after* the owner's JS session is closed, then visible again.
      for (const hidden of [true,false]) {
        Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
      }
      delete document.hidden;duoVisibility(false);window.detached=(window.detached||0)+1
    },1)
  }
};
window.sample=async()=>{
  const s=arcadeQA.phone.s;
  if(!s)return [-1,-1];
  if(s.relay)return [voice,paints];
  const rt=await s.pc.getStats();
  let count=0,frames=0;
  for(const st of rt.values())if(st.type==='inbound-rtp'){
    if(st.kind==='audio')count+=st.packetsReceived||0;
    if(st.kind==='video')frames+=st.framesDecoded||0;
  }
  return [count,frames]
};
"""


async def tap(page, action, attr='action'):
    try:
        await page.locator(f'[data-{attr}="{action}"]:visible').first.tap()
    except Exception:
        print('Tap failed',action,await page.evaluate("""()=>({
          phase:arcadeQA.room?.phase, page:arcadeQA.page,
          buttons:[...document.querySelectorAll('button')].filter(b=>b.offsetWidth)
            .map(b=>b.dataset.action||b.dataset.cmd||b.dataset.live||b.dataset.bt).slice(0,26),
          note:document.querySelector('#toast')?.innerText
        })"""),flush=True)
        raise


async def wait(page, test):
    try:
        # The renderer's requestAnimationFrame and interval queues are
        # themselves under test. Observe state from the independent runner.
        deadline = asyncio.get_running_loop().time()+18
        while not await page.evaluate(test):
            if asyncio.get_running_loop().time()>=deadline:
                raise TimeoutError(test)
            await asyncio.sleep(.1)
    except Exception:
        summary = await page.evaluate("""()=>{
           const a=window.arcadeQA;
           return !a?'loading':{page:a.page,phase:a.room?.phase,ready:a.room?.players.map(p=>p?.ready),
             game:a.room?.game,network:a.link?.life,cinema:a.cinema?.active,call:a.phone?.s?.phase,
             prompts:document.querySelector('#toast')?.innerText,stops,voice,paints,gaps,events}
        }""")
        print('Waiting for', test, summary,flush=True)
        raise


async def start_call(host, guest, in_cinema=False):
    if in_cinema:
        # The call overlay is separate from the media activity's toolbar.
        await host.evaluate('arcadeQA.phone.open()')
    else:
        if await host.evaluate("arcadeQA.page==='home'"):await tap(host,'friends')
        await tap(host, 'call')
    await tap(guest, 'video', 'cmd')
    for page in (host, guest):
        await wait(page, 'arcadeQA.phone.s?.connected&&arcadeQA.phone.s.picture')
        await page.evaluate("""()=>{
          const s=window.original=arcadeQA.phone.s;
          window.transport=s.pc||s.relay;
          if(s.relay){
            const old=s.relay.o.painted;
            s.relay.o.painted=()=>{paints++;old()}
          }
          window.originalTracks=[s.mic,s.camera].filter(Boolean); window.startCount=captured.length;
          stops=[];routes=[];
        }""")
        if not await page.evaluate('arcadeQA.phone.s.mini'):
            await tap(page, 'close', 'cmd')


async def intact(pages, reason):
    for p in pages:
        status = await p.evaluate("""()=>{
          const s=arcadeQA.phone.s;
          return [s===original&&s.phase==='talk'&&s.connected&&(s.pc||s.relay)===transport,
             originalTracks.every(t=>t.readyState==='live'),
             captured.length===startCount,stops.join(','),routes.join(',')]
        }""")
        if status != [True, True, True, '', '']:
            raise AssertionError((reason,status,[await k.evaluate('({events,gaps})') for k in pages]))
        await p.evaluate("async()=>window.before=await sample()")
    for p in pages:
        await wait(p, """async()=>{
           const [a,v]=await sample();return a>before[0]&&(!original.camera||v>before[1])
        }""")
    print('OK', reason, flush=True)


async def stopped(pages):
    for p in pages:
        await wait(p, '!arcadeQA.phone.s&&captured.every(t=>t.readyState==="ended")')


async def scenario(browser, base, port, hub, mode, repeat):
    errors = []
    pages = []
    for _ in range(2):
        p = await browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        p.set_default_timeout(22000)
        p.on('pageerror', lambda e:(errors.append(str(e)),print('Page error',str(e)[:160],flush=True)))
        await p.add_init_script(MOCK.replace('PORT',str(port)) +
                                ("window.RTCPeerConnection=undefined;" if mode=='relay' else ""))
        await p.goto(base)
        await wait(p, 'window.arcadeQA?.link.hello')
        await p.evaluate('duoVisibility(false)')
        await p.evaluate("""()=>{
          const phone=arcadeQA.phone, finish=phone.finish.bind(phone);
          phone.finish=(...a)=>{events.push('finish:'+a[0]);return finish(...a)}
          const link=arcadeQA.link,beat=link.heartbeat.bind(link),send=link.send.bind(link);
          link.heartbeat=()=>{
            const now=performance.now(),late=now-link.beat;
            gaps.timer=Math.max(gaps.timer,Math.round(late));
            gaps.recv=Math.max(gaps.recv,Math.round(now-link.last));
            gaps.ping=Math.max(gaps.ping,Math.round(now-link.pingAt));
            gaps.queue=Math.max(gaps.queue,link.ws?.bufferedAmount||0);
            if(late>1300)events.push('beat:'+Math.round(late)+' recv:'+Math.round(now-link.last)+
              ' ping:'+Math.round(now-link.pingAt)+' hidden:'+link.hidden);
            return beat()
          };
          link.send=(t,d)=>{
            const ok=send(t,d);
            if(!ok&&t==='ping'){events.push('dropped:'+link.ws?.bufferedAmount);gaps.blocked++}
            return ok
          };
        }""")
        pages.append(p)
    p,q = pages
    await tap(p,'detail/drift');await tap(p,'create/drift')
    code = await p.locator('.copycode strong').inner_text()
    await tap(q,'join');await q.fill('#code',code);await q.locator('#enter button').tap()
    await wait(p, 'arcadeQA.room.players[1]?.online')
    if mode=='relay':
        # A call starts while the host is already browsing privately.
        await tap(p,'cinema/xt')
        await wait(p,'arcadeQA.cinema.local&&arcadeQA.cinema.surface')
        await start_call(p,q,in_cinema=True)
        assert await p.evaluate('arcadeQA.cinema.local&&!arcadeQA.party.active')
        await p.evaluate("arcadeQA.cinema.command('share')")
        await tap(q,'accept','bt')
        for j in pages:
            await wait(j,'arcadeQA.cinema.active&&!arcadeQA.cinema.local')
        await intact(pages,'already open XT remains private until explicit sharing')
        await tap(q,'menu','bt');await tap(q,'end','bt')
        for j in pages:await wait(j,'!arcadeQA.cinema.active')
        await tap(p,'chooseNew')
    else:
        await start_call(p,q)
    expected=None if mode=='auto' else mode
    for j in pages:
        path = await j.evaluate('arcadeQA.phone.s.relay?"relay":"direct"')
        if expected and path!=expected:
            raise AssertionError((path,[await k.evaluate('events') for k in pages]))
        expected=path
        if mode=='auto' and path=='relay':
            # Require evidence of actual SDP exchange, even on managed
            # browsers where no host ICE candidates are made available.
            assert await j.evaluate("events.includes('setRemoteDescription')&&events.includes('setLocalDescription')")
    await intact(pages,path+' connected')
    assert await q.evaluate('!arcadeQA.party.active')
    for turn in range(repeat):
        for label,end in [('BT',p),('XT',q)]:
            if label=='XT':
                await p.locator('.cw-move').tap();await tap(p,'mic','cmd')
                await tap(p,'close','cmd')
                await wait(q,'arcadeQA.phone.s.peer.mute')
            await tap(p,'cinema' if label=='BT' else 'cinema/xt')
            await wait(p,'arcadeQA.cinema.local&&arcadeQA.cinema.surface')
            await p.evaluate("arcadeQA.cinema.command('share')")
            await tap(q,'accept','bt')
            for j in pages:
                await wait(j,'arcadeQA.cinema.active')
                await j.evaluate('window.detached=0')
            await tap(end,'menu','bt');await tap(end,'end','bt')
            for j in pages:
                await wait(j,'!arcadeQA.cinema.active&&window.detached===1')
            assert await q.evaluate('!arcadeQA.party.active')
            if label=='XT':
                assert await p.evaluate('original.muted&&!original.mic.enabled')
                await p.locator('.cw-move').tap();await tap(p,'mic','cmd')
                await tap(p,'close','cmd')
                await wait(q,'!arcadeQA.phone.s.peer.mute')
            await intact(pages,label+' ended, same call after WebView handoff')
        if await p.evaluate("arcadeQA.page==='home'"):await tap(p,'friends')
        await asyncio.gather(tap(p,'ready'),tap(q,'ready'))
        for j in pages:
            await wait(j,"arcadeQA.room.phase==='play'")
        await tap(q,'menu');await tap(q,'quit')
        await tap(q,'returnLobby')
        for j in pages:
            await wait(j,"arcadeQA.room.phase==='lobby'&&!arcadeQA.session")
            assert await j.evaluate("document.querySelector('#pages .copycode strong').innerText")==code
        await intact(pages,'guest leaves game, both seats back in same room')
        if await p.evaluate("arcadeQA.page==='home'"):await tap(p,'friends')
        await asyncio.gather(tap(p,'ready'),tap(q,'ready'))
        await wait(q,"arcadeQA.room.phase==='play'")
        hub.stdin.write('end\n');hub.stdin.flush();assert hub.stdout.readline().strip()=='ok'
        # Non-following players keep their own result until explicitly dismissed.
        await tap(p,'returnLobby')
        await wait(p,"arcadeQA.room.phase==='lobby'&&!arcadeQA.session")
        await wait(q,"arcadeQA.room.phase==='end'&&!!arcadeQA.session")
        await tap(q,'table')
        await wait(q,"arcadeQA.room.phase==='lobby'&&!arcadeQA.session")
        await intact(pages,'result dismissal')
        await tap(p,'practice/drift');await tap(p,'solo0/drift')
        await wait(p,"arcadeQA.room.solo")
        assert await q.evaluate('!arcadeQA.live.viewer')
        await tap(p,'emotes');await tap(p,'invite','live');await tap(q,'accept','live')
        await wait(q,'!!arcadeQA.live.viewer')
        await tap(q,'stop','live')
        await wait(p,'!arcadeQA.live.active')
        await tap(p,'menu');await tap(p,'quit');await tap(p,'leave')
        for j in pages:
            await wait(j,"arcadeQA.room.phase==='lobby'&&!arcadeQA.session")
        await intact(pages,'spectator stop and solo exit')
        await tap(p,'chooseNew')
        assert await q.locator('#sharedSurface').is_hidden()
        await intact(pages,'application list restored')
        print('Peak intervals (ms), blocked probes and control queue (bytes)',
              [await k.evaluate('gaps') for k in pages],flush=True)
    await q.locator('.cw-move').tap();await tap(q,'end','cmd')
    await stopped(pages)
    for j in pages:
        assert await j.evaluate('arcadeQA.room.players.every(p=>p.online)')
    print('OK explicit hangup retains room',flush=True)
    for reason,script in [('real background','duoVisibility(true)'),('socket drop','arcadeQA.link.ws.close()')]:
        if reason=='real background':
            # Reverse order: establish sharing first and let the viewer
            # initiate a video call from the sharing controls.
            await tap(p,'cinema');await wait(p,'arcadeQA.cinema.local&&arcadeQA.cinema.surface')
            await p.evaluate("arcadeQA.cinema.command('share')")
            await tap(q,'accept','bt')
            for j in pages:
                await wait(j,'arcadeQA.cinema.active')
                await j.evaluate('window.detached=0')
            await start_call(q,p,in_cinema=True)
            await tap(p,'menu','bt');await tap(p,'end','bt')
            for j in pages:
                await wait(j,'!arcadeQA.cinema.active&&window.detached===1')
            await intact(pages,'video started inside BT survives end of sharing')
        else:
            await start_call(p,q)
        await p.evaluate(script);await stopped(pages)
        await p.evaluate('duoVisibility(false)')
        for j in pages:
            await wait(j,"arcadeQA.link.hello&&arcadeQA.room?.players.every(p=>p?.online)")
            assert await j.evaluate('!arcadeQA.phone.s&&captured.every(t=>t.readyState==="ended")')
        print('OK', reason,'does not reopen capture',flush=True)
    await start_call(p,q)
    if await p.evaluate("arcadeQA.page==='home'"):await tap(p,'friends')
    await tap(p,'quit');await tap(p,'leaveCall')
    await stopped(pages)
    await wait(q,'arcadeQA.room.players.filter(Boolean).length===1')
    for j in pages:
        await j.close()
    assert not errors,errors
    print('OK deliberate room departure ends capture',flush=True)


async def main(options):
    async with async_playwright() as driver:
        browser = await driver.chromium.launch(executable_path=shutil.which('chromium'),
            args=['--disable-background-timer-throttling','--disable-renderer-backgrounding',
                  '--no-sandbox','--disable-dev-shm-usage','--mute-audio','--disable-gpu-compositing',
                  '--disable-accelerated-2d-canvas','--use-fake-ui-for-media-stream',
                  '--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required'])
        try:
            for mode in (['auto','relay'] if options.mode=='both' else [options.mode]):
                with services() as (base,port,hub):
                    await scenario(browser,base,port,hub,mode,options.repeat)
        finally:
            await browser.close()


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mode',choices=['direct','relay','auto','both'],default='both',
                        help='both tests automatic negotiation and forced relay, direct requires host ICE')
    parser.add_argument('--repeat',type=int,default=1)
    asyncio.run(main(parser.parse_args()))
