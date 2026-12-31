"""Loopback only. Exercise actual SCTP, WebCodecs, MusicRoom and CarVideo.
Run at the app root with the rtc-frame.py prerequisites and ffmpeg/libx264.
Android's single-use WebView resource and feedback callbacks are simulated.
Both peers use generated pixels. No camera, stored material or server needed.
"""
import base64
import os
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright


def encode(w, h, color, count=8, gop=4):
    pattern = f'color=c={color}:s={w}x{h}:r=60'
    if count > 8:
        pattern += '[bg];testsrc2=s=240x120:r=60[art];[bg][art]overlay=10:10'
    aud = b'\0\0\0\1\x09'
    raw = subprocess.check_output([
        'ffmpeg', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
        pattern, '-frames:v', str(count), '-pix_fmt', 'yuv420p',
        '-c:v', 'libx264', '-threads', '1', '-tune', 'zerolatency',
        '-x264-params', f'aud=1:bframes=0:keyint={gop}:scenecut=0:repeat-headers=1',
        '-f', 'h264', 'pipe:1'])
    parts = raw.split(aud)
    assert len(parts) == count + 1 and not parts[0]
    return dict(w=w, h=h, gop=gop, chunks=[base64.b64encode(aud + b).decode() for b in parts[1:]])


# Reuse the local-only origin and production floating call view.
source = Path('tests/rtc-frame.py').read_text()
fixture = {}
exec(compile(source[:source.index('with sync_playwright()')], 'rtc-frame.py', 'exec'), fixture)
start = r"""async ([portrait,landscape,clip,requireRTC])=>{
 const {MusicRoom}=await import('./car-room.js');
 const fail=msg=>{throw Error(msg)};
 const check=(ok,msg)=>{if(!ok)fail(msg)};
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const until=async (test,label)=>{
  for(const due=performance.now()+5000;!await test();){
   if(performance.now()>due)fail('timeout: '+label);
   await sleep(10)
  }
 };
 const pcs=[0,1].map(()=>new RTCPeerConnection({iceServers:[]}));
 const channels=pcs.map(pc=>pc.createDataChannel('zhichi.music.avc.1',
   {negotiated:true,id:12,ordered:true,maxRetransmits:1}));
 for(const channel of channels)channel.binaryType='arraybuffer';
 const [a,b]=pcs;
 let [tx,rx]=channels;
 // Keep a simultaneous synthetic call live while rotating and leaving music.
 const media=pcs.map((pc,i)=>{
  const c=document.createElement('canvas'),g=c.getContext('2d');
  c.width=320;c.height=180;
  const track=c.captureStream(30).getVideoTracks()[0];
  pc.addTrack(track);
  const timer=setInterval(()=>{
   g.fillStyle='hsl('+Math.round(performance.now()/10+i*90)+' 100% 50%)';
   g.fillRect(0,0,c.width,c.height)
  },33);
  return {timer,track}
 });
 const describe=async (from,to,sdp)=>{
  await from.setLocalDescription(sdp);
  await until(()=>from.iceGatheringState==='complete','local ICE gathering');
  await to.setRemoteDescription(from.localDescription)
 };
 await describe(a,b,await a.createOffer());
 await describe(b,a,await b.createAnswer());
 // A managed browser may finish gathering without any candidates.
 // Keep that limitation visible. Never substitute for a failed connection
 // when candidates are available. Set MUSIC_REQUIRE_RTC=1 to require SCTP.
 const rtc=pcs.every(pc=>/^a=candidate:/m.test(pc.localDescription.sdp));
 if(!rtc){
  check(!requireRTC,'no local ICE candidates');
  for(const pc of pcs)pc.close();
  const bus=new MessageChannel();
  const endpoint=p=>({
   send:bytes=>p.postMessage(bytes.slice().buffer),
   set onmessage(handler){p.onmessage=handler}
  });
  tx=endpoint(bus.port1);rx=endpoint(bus.port2)
 }else await until(()=>channels.every(c=>c.readyState==='open'),'SCTP open');
 const decoded=async pc=>Array.from((await pc.getStats()).values())
  .filter(x=>x.type==='inbound-rtp'&&x.kind==='video').reduce((n,x)=>n+(x.framesDecoded||0),0);
 const counts=()=>rtc?Promise.all(pcs.map(decoded)):Promise.resolve([]);
 if(rtc)await until(async ()=>(await counts()).every(n=>n>0),'duplex call');
 const sid='cb'.repeat(16),acks=[],errors=[],handles=new Map(),epoch=101;
 let key=0,delay=0,arrivals=0,aborts=0;
 function header(type,len,n,gen){
  const arr=new Uint8Array(len),v=new DataView(arr.buffer);
  arr[0]=type;arr.fill(0xcb,1,17);v.setUint32(17,gen);v.setInt32(21,n);
  return {arr,v}
 }
 const party={sid,granted:true,linked:true,pair:true,owner:false,musicVisible:false,
  session:()=>null,cinema:{clock:{at:t=>t}},phone:{urgent:false},
  music:{cmd:(op,data)=>{
   if(op!=='motion')return;
   check(data.sid===sid,'feedback for wrong lease');
   const {arr}=header(65,26,data.n,1);arr[25]=+data.slow;rx.send(arr)
  }}};
 tx.onmessage=({data})=>{
  const v=new DataView(data);
  if(data.byteLength!==26||v.getUint8(0)!==65||v.getUint32(17)!==1)errors.push('bad ACK');
  else acks.push(v.getInt32(21))
 };
 const room=new MusicRoom(party,sid);
 const renew=()=>room.accept({music:1},performance.now());
 renew();
 check(room.motion,'WebCodecs required');
 await until(()=>acks.includes(0),'initial lease');
 // The native wrapper intercepts handles at this origin, never remote URLs.
 const realFetch=window.fetch;
 window.fetch=async (url,init)=>{
  check(/^\/ui\/_duo_frame\/[0-9a-f]{32}$/.test(url)&&init.credentials==='omit','bad frame URL');
  const item=handles.get(url);handles.delete(url);
  if(!item)return new Response(null,{status:410});
  init.signal.addEventListener('abort',()=>aborts++,{once:true});
  if(item.ms)await sleep(item.ms); // complete late, even after cancellation
  return new Response(item.data)
 };
 rx.onmessage=({data})=>{
  const token=(++key).toString(16).padStart(32,'0');
  handles.set('/ui/_duo_frame/'+token,{data,ms:delay});
  room.motion.read({key:token,sid});arrivals++
 };
 function frame(f,i,n,gen=epoch){
  const raw=Uint8Array.from(atob(f.chunks[i]),c=>c.charCodeAt(0));
  const {arr,v}=header(86,31+raw.length,n,gen);
  check(arr.length<=96*1024,'native frame budget');
  arr[25]=+(i%f.gop===0);v.setUint16(26,f.w);v.setUint16(28,f.h);arr[30]=60;arr.set(raw,31);
  return arr
 }
 const send=async (data,ms=0)=>{
  delay=ms;const expected=arrivals+1;tx.send(data);
  await until(()=>arrivals===expected,'data channel delivery');delay=0
 };
 const show=async (f,i,n,gen=epoch)=>{
  const old=room.lastFrame;
  await send(frame(f,i,n,gen));
  await until(()=>room.lastFrame>old&&room.motion.decoder.seq===n,'decoded frame '+n);
  const c=room.motion.canvas;
  check(!c.hidden&&room.image.hidden&&c.width===f.w&&c.height===f.h,'display geometry');
  const [r,g,b]=c.getContext('2d').getImageData(c.width>>1,c.height>>1,1,1).data;
  check(f===portrait?r>195&&b<45:b>195&&r<45,'wrong orientation or stale pixels');
  check(getComputedStyle(c).objectFit==='contain','distorted aspect ratio')
 };
 await show(portrait,0,1);
 await until(()=>acks.includes(1),'presented frame receipt');
 await show(portrait,1,2);
 // Deliberately omit reference #3. #4 must not be painted.
 const held=room.lastFrame;
 await send(frame(portrait,3,4));
 await until(()=>acks.includes(-1),'key request');
 check(room.lastFrame===held&&room.motion.decoder.waitKey,'broken chain presented');
 await show(portrait,4,5);
 window.checkLandscape=async()=>{
  renew();
  await show(landscape,0,6);
  const before=room.lastFrame;
  await send(frame(landscape,1,7),170);
  await sleep(200);
  check(aborts===1&&room.lastFrame===before,'expired handle rendered');
  await show(landscape,4,8);
  const stale=room.motion,old=stale.canvas;
  await send(frame(landscape,5,9),160);
  room.receive(room.last+5101);
  check(!room.live&&!old.isConnected&&!stale.queued.length,'expired share not released');
  renew();
  check(room.motion!==stale,'stale renderer reused');
  stale.consume(frame(landscape,0,10).buffer);
  const wrong=frame(landscape,0,11);wrong[1]^=1;
  await send(wrong);await sleep(200);
  check(!room.lastFrame&&aborts===2,'old lease or wrong sid painted')
 };
 window.checkReturn=async()=>{
  await show(portrait,0,1,epoch+1);
  // Real Annex B, dynamic test pixels, a two-second 60Hz send schedule.
  // Canvas submission timings are not glass-to-glass measurements.
  const count=room.motion.adapter.countScreen,paints=[],lag=[],stamps=[];
  room.motion.adapter.countScreen=(...args)=>{
   count(...args);
   const now=performance.now(),seq=args[4];
   if(stamps[seq]!=null){paints.push(seq);lag.push(now-stamps[seq])}
  };
  const start=performance.now();
  for(let i=0;i<clip.chunks.length;i++){
   const packet=frame(clip,i,i+2,epoch+1);
   await sleep(Math.max(0,start+i*1000/60-performance.now()));
   if(i%20===0)renew();
   stamps[i+2]=performance.now();tx.send(packet)
  }
  await until(()=>paints.at(-1)===clip.chunks.length+1,'end of 60Hz clip');
  check(paints.length>=90&&paints.every((seq,i)=>!i||seq>paints[i-1]),'stale or missing frames');
  const stream={sent:clip.chunks.length,canvas:paints.length,
   p95ms:Math.round(lag.sort((a,b)=>a-b)[Math.ceil(lag.length*.95)-1])};
  const before=await counts();
  party.granted=false;room.receive(performance.now());
  check(!room.motion&&!document.querySelector('#musicView'),'revoked share still visible');
  if(rtc)await until(async ()=>(await counts()).every((n,i)=>n>before[i]+2),'call after exit');
  check((!rtc||channels.every(c=>c.readyState==='open'))&&!errors.length&&!handles.size,'media isolation');
  const result={transport:rtc?'SCTP':'MessageChannel (no ICE candidates)',arrivals,acks,aborts,stream,duplexDecoded:await counts()};
  window.fetch=realFetch;
  for(const {timer,track} of media){clearInterval(timer);track.stop()}
  for(const pc of pcs)pc.close();
  return result
 }
}"""

with sync_playwright() as pl:
    browser = pl.chromium.launch(executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'),
        headless=True, args=['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'])
    try:
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.route('**/*', fixture['serve'])
        page.goto(fixture['origin'])
        page.evaluate(fixture['boot'])
        page.evaluate('()=>test("mini")')
        page.evaluate(start, [encode(480, 960, 'red'), encode(960, 480, 'blue'),
                              encode(720, 1280, 'red', 120, 30), os.getenv('MUSIC_REQUIRE_RTC') == '1'])
        for w, h, fn in [(844, 390, 'checkLandscape'), (390, 844, 'checkReturn')]:
            page.set_viewport_size({'width': w, 'height': h})
            page.evaluate('()=>test("mini")')
            result = page.evaluate(f'()=>{fn}()')
        page.evaluate('clean()')
        assert not errors, errors
        print('PASS WebCodecs, IDR recovery, rotation, expiry and re-entry', result)
    finally:
        browser.close()
