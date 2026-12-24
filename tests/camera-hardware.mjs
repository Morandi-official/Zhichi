// Deterministic capability and lifecycle tests. Hardware routing on an
// OEM device still needs a real Android WebView and two active cameras.
import assert from 'node:assert/strict';
import {CallRelay,profiles} from '../web/calls/relay.js';
import {CameraFrames,cameraPlan,codecFromSps} from '../web/calls/hardware.js';

let supported=true,clock=1000,requests=[],outputs=[],releases=0;
const wait=()=>new Promise(ok=>setImmediate(ok));
const probe=async config=>{
 requests.push(config);
 return {supported,config}
};
const avc=await cameraPlan(1280,720,profiles[3],true,probe);
assert.deepEqual(avc.map(p=>p.codec),['avc1.42e01f','vp8','vp8']);
assert.equal(avc[0].framerate,30);
assert.equal(avc[1].hardwareAcceleration,'prefer-hardware');
assert(!avc[2].hardwareAcceleration);
const portrait=await cameraPlan(1080,1920,profiles[4],true,probe);
assert.equal(portrait[0].width,1080);assert.equal(portrait[0].height,1920);
assert.equal(portrait[0].codec,'avc1.42e028');
const ignored=await cameraPlan(1920,1080,profiles[4],true,async()=>({supported:true,config:{}}));
assert.equal(ignored.length,1);assert(!ignored[0].hardwareAcceleration);
assert.equal((await cameraPlan(720,1280,profiles[3],false,probe))[0].codec,'vp8');
const alternate=await cameraPlan(1280,720,profiles[3],true,async c=>{
 if(c.codec==='avc1.42e01f')throw Error('unavailable');
 return {config:c,supported:true}
});
assert.equal(alternate[0].codec,'avc1.420028');

Object.defineProperty(globalThis,'performance',{value:{now:()=>clock}});
let streams=[];
globalThis.MediaStreamTrackProcessor=class {
 constructor({track,maxBufferSize}){
  assert.equal(maxBufferSize,1);
  this.readable=new ReadableStream({start:c=>streams.push({track,c})})
 }
};
const raw=(index,rotation=0)=>({displayWidth:1920,displayHeight:1080,rotation,index,close(){releases++}});
const feed=new CameraFrames((t,f)=>outputs.push(f.index));
feed.attach('front');streams[0].c.enqueue(raw(1));
feed.attach('back');streams[1].c.enqueue(raw(2));await wait();
assert.deepEqual(outputs,[2]);assert.equal(releases,2);
streams[1].c.enqueue(raw(3,90));await wait();
assert.equal(releases,3);assert(!feed.active(clock));
feed.attach('front');assert(feed.active(clock+349));assert(!feed.active(clock+351));
clock+=400;
streams[2].c.enqueue(raw(4));await wait();
assert(feed.active(clock),'restore direct capture when the JS thread resumes');
assert(feed.active(clock+115)&&!feed.active(clock+116),'fill a missed primary read from preview');
assert.deepEqual(outputs,[2,4]);assert.equal(releases,4);
streams[2].c.enqueue(raw(5));feed.close();await wait();
assert(!feed.active(clock),'closing the feed must end preview ownership');
assert.deepEqual(outputs,[2,4]);assert.equal(releases,5);

const id='1122334455667788';
let pending=0;
const key=Uint8Array.of(0,0,0,1,103,66,224,31,0,0,1,104,1,0,0,1,101,3);
assert.equal(codecFromSps(key),'avc1.42e01f');
class Codec{
 static isConfigSupported=probe;
 constructor(cb){this.cb=cb;this.encodeQueueSize=this.decodeQueueSize=0;this.n=0}
 configure(config){this.config=config}
 encode(f,{keyFrame}){
  ++this.n;
  const data=keyFrame?key:Uint8Array.of(0,0,1,65,2);
  this.cb.output({timestamp:f.timestamp,type:keyFrame?'key':'delta',byteLength:data.length,copyTo:b=>b.set(data)})
 }
 decode(c){this.n++;this.packet=c}
 close(){this.closed=true}
}
globalThis.VideoEncoder=globalThis.VideoDecoder=Codec;
globalThis.VideoFrame=class{
 constructor(source,{timestamp}){this.timestamp=timestamp;this.displayWidth=source.videoWidth;this.displayHeight=source.videoHeight}
 close(){}
};
globalThis.EncodedVideoChunk=class{constructor(init){Object.assign(this,init)}};
const canvas=()=>({width:0,height:0,getContext:()=>({drawImage(){}})});
globalThis.document={createElement:canvas};
function make(){
 let packets=[];
 const o={id,remote:canvas(),local:{videoWidth:1280,videoHeight:720},quality:()=>3,
  camera:()=>true,small:()=>true,sharing:()=>true,playing:()=>false,queued:()=>pending,
  cap:{vp:true,camAvc:true,fhd:true,video:true},send(b){packets.push(b);return true},
  fail(e){assert.fail(e)},painted(){}};
 const r=new CallRelay(o);
 r.started=true;
 return {r,o,packets}
}
const tick=r=>r.draw(clock+=1000/30);
{
 const {r,packets}=make();
 tick(r);await wait();
 for(let i=0;i<60;i++)tick(r);
 assert.equal(packets.length,60);
 assert.equal(packets[0][1],6);assert.equal(packets[1][1],7);
 assert.match(r.summary(),/优先硬编.*30 帧/);
 r.receive(packets[0].buffer);
 let d=r.vd;
 assert.equal(d.config.hardwareAcceleration,'prefer-hardware');
 assert.equal(d.config.codec,'avc1.42e01f');
 d.cb.error();assert(d.closed);
 assert.equal(r.vd.n,1,'replay retained IDR once when a hardware slot is unavailable');
 assert(!r.vd.config.hardwareAcceleration);
 r.receive(packets[1].buffer);assert.equal(r.vd.n,2);
 const first=r.ve;
 first.cb.error();tick(r);
 assert(first.closed);
 assert.equal(r.ve.config.codec,'vp8');assert.equal(r.ve.config.hardwareAcceleration,'prefer-hardware');
 first.cb.error();assert(r.ve);
 r.ve.cb.error();tick(r);
 assert.equal(r.ve.config.codec,'vp8');assert(!r.ve.config.hardwareAcceleration);
 clock+=24500;tick(r);
 assert.equal(r.ve.config.codec,'avc1.42e01f');
 r.close();d.cb.error();assert(!r.vd);
}
{
 supported=false;
 const {r,packets}=make();
 tick(r);await wait();
 for(let i=0;i<60;i++)tick(r);
 assert.equal(packets.length,60,'no permanent software inset limit while scrolling');
 assert(!r.ve.config.hardwareAcceleration);
 pending=99000;tick(r);assert.equal(packets.length,60,'preserve voice under backlog');
 r.close()
}
{
 pending=0;supported=true;
 const {r,o}=make();tick(r);o.local.videoWidth=1920;o.local.videoHeight=1080;
 o.quality=()=>4;tick(r);await wait();tick(r);
 assert.equal(r.ve.config.width,1920);assert.equal(r.ve.config.codec,'avc1.42e028');
 o.local.videoWidth=1080;o.local.videoHeight=1920;tick(r);r.close();await wait();
 assert(!r.ve&&!r.path,'late probe after hangup')
}
{
 const {r,packets,o}=make();const failures=[];o.fail=k=>failures.push(k);
 tick(r);await wait();tick(r);
 const buf=packets[0].buffer,v=new DataView(buf);
 v.setUint16(14,1920);v.setUint16(16,1080);
 r.receive(buf);assert(r.hwDecode);
 clock+=801;r.checkDecode(clock);assert(!r.vd);
 r.receive(buf);assert(!r.hwDecode);
 clock+=801;r.checkDecode(clock);assert.deepEqual(failures,['fhd']);
 v.setUint16(14,1280);v.setUint16(16,720);
 r.receive(buf);assert(r.hwDecode&&r.vd);
 r.resetPicture();clock+=801;r.checkDecode(clock);
 assert.deepEqual(failures,['fhd']);r.close()
}
{
 const {r}=make();tick(r);await wait();tick(r);
 const hw=r.ve;
 hw.encode=()=>{};
 for(let i=0;i<4;i++)tick(r);
 assert.equal(r.jobs.length,3,'allow hardware priming but bound input');
 clock+=850;tick(r);assert(hw.closed);
 tick(r);assert.equal(r.ve.config.codec,'vp8');r.close()
}
// A busy WebView can still report one queued submission at a 30 Hz
// camera callback. Admit only one fresh overlap on a healthy hardware path.
{
 const {r,o}=make();o.playing=()=>true;
 tick(r);await wait();tick(r);
 const hw=r.ve;
 hw.encode=()=>{};tick(r);hw.encodeQueueSize=1;
 tick(r);assert.equal(r.jobs.length,2);
 tick(r);assert.equal(r.jobs.length,2,'no further capture behind two outstanding jobs');
 r.close()
}
// A late third priming input still starts the codec. Keep the inset
// track across a resize, but release it as soon as video is turned off.
{
 const {r,packets,o}=make();
 tick(r);await wait();tick(r);
 r.receive(packets[0].buffer);
 const previous=r.vd;
 previous.cb.error();assert(!r.hwDecode);
 const feed=r.feed={};
 const full=packets[0].slice(),v=new DataView(full.buffer);
 v.setUint16(14,1920);v.setUint16(16,1080);r.receive(full.buffer);
 assert.equal(r.feed,feed);assert(r.hwDecode);
 r.vd.cb.error();assert(!r.hwDecode);
 r.receive(packets[0].buffer);assert(!r.hwDecode,'keep both failed modes in the cooldown');
 r.feed=null;r.resetPicture();r.close()
}
{
 const {r,o,packets}=make();
 tick(r);await wait();tick(r);
 const hw=r.ve;hw.encode=()=>{};r.blockDeltas=true;
 tick(r);tick(r);clock+=110;tick(r);
 assert.equal(r.jobs.length,3,'jitter must not deadlock three-buffer startup');
 clock+=215;tick(r);assert(hw.closed,'bound hardware first-frame wait');
 r.close()
}
{
 const {r,o,packets}=make();
 o.stagger=true;tick(r);await wait();tick(r);
 const prior=requests.length;
 o.local.videoWidth=1920;o.local.videoHeight=1080;o.quality=()=>4;
 for(let i=0;i<9;i++)tick(r);
 assert.equal(packets.length,10,'still send live 720p during offset');
 assert.equal(requests.length,prior);
 clock+=90;tick(r);await wait();tick(r);
 assert.equal(r.ve.config.height,1080);
 const checks=requests.length;o.quality=()=>3;tick(r);
 assert.equal(r.ve.config.height,720,'immediate backoff');
 assert.equal(requests.length,checks,'no probe on return to 720p');r.close()
}
// Simulate a real 30 Hz camera. XT drawing delays some JS deliveries
// by one refresh while the sensor and hardware encoder keep up.
{
 const {r,o,packets}=make();
 o.local.videoWidth=1920;o.local.videoHeight=1080;o.quality=()=>4;
 tick(r);await wait();
 const start=clock+60;
 for(let i=0;i<180;i++){
  clock=start+i*1000/30+[17,0,4,0,20,0][i%6];
  r.draw(clock,{...raw(i),timestamp:1000000+Math.round(i*1000000/30)})
 }
 assert.equal(packets.length,180,'preserve 30 Hz through browser callback jitter');
 assert.equal(r.ve.config.height,1080);
 const before=packets.length;
 pending=50000;r.draw(clock+=33,{...raw(181),timestamp:7000000});
 pending=0;r.draw(clock+=31,{...raw(182),timestamp:7033333});
 assert.equal(packets.length,before,'capture timing must not override network backoff');
 r.draw(clock+=38,{...raw(183),timestamp:7066667});
 assert.equal(packets.length,before+1);
 r.close()
}
// On rotated Android tracks the preview callback supplies mediaTime
// when the direct frame API cannot be used. Bound overspeed capture,
// reject duplicates and avoid a burst if presentation time jumps.
{
 const {r,o,packets}=make();
 o.local.currentTime=1;
 tick(r);await wait();
 const start=clock+60;
 for(let i=0;i<120;i++){
  clock=start+i*1000/60;
  r.draw(clock,null,1+i/60)
 }
 assert.equal(packets.length,60,'60 Hz preview capped at 30');
 r.draw(clock+=40,null,1+118/60);
 assert.equal(packets.length,60,'last transmitted picture must not repeat');
 r.draw(clock+=35,null,12);
 assert.equal(packets.length,61);
 for(let i=1;i<=5;i++)r.draw(clock+=1,null,12+i/30);
 assert.equal(packets.length,61,'no catching up several old frames at once');
 r.close()
}
// Delayed capability probes must not create blank video during promotion.
// Canceling a promotion keeps the old encoder, and its completed probe is
// reusable the next time the higher resolution is requested.
{
 const {r,o,packets}=make();
 tick(r);await wait();tick(r);
 const hd=r.ve,original=Codec.isConfigSupported;
 let release;
 Codec.isConfigSupported=c=>c.width===1920&&c.codec.startsWith('avc1.')?
  new Promise(done=>release=()=>done({supported:true,config:c})):probe(c);
 o.local.videoWidth=1920;o.local.videoHeight=1080;o.quality=()=>4;
 for(let i=0;i<8;i++)tick(r);
 assert.equal(packets.length,9,'live frames while probing FHD');
 assert.equal(r.ve,hd);
 o.quality=()=>3;tick(r);release();await wait();
 assert.equal(r.ve,hd);
 o.quality=()=>4;tick(r);
 assert.equal(r.ve.config.height,1080);
 assert(hd.closed);r.close();Codec.isConfigSupported=original
}
// A frame waiting for a track write is closed even if the native writer
// never settles, or rejects synchronously while the peer turns video off.
{
 globalThis.MediaStreamTrackGenerator=class {};
 const {r}=make();
 let writes=0,closed=0,failed=false;
 const Frame=globalThis.VideoFrame;
 globalThis.VideoFrame=class extends Frame{close(){closed++}};
 for(const throws of [false,true]){
  let late;
  const writer={desiredSize:1,write(){
   writes++;
   if(throws)throw Error('track ended');
   return new Promise(r=>late=r)
  },async abort(){}};
  const overlay={video:{remove(){}},track:{stop(){}},writer,ready:true,last:clock};
  r.feed=overlay;r.insetFailed=false;
  const result=r.inset({displayWidth:640});
  if(throws)failed=r.insetFailed;
  assert.equal(result,!throws);
  r.closeInset();
  assert(!overlay.pending);
  late?.();await wait();
  assert.equal(closed,writes)
 }
 assert(failed);r.close();globalThis.VideoFrame=Frame
}
console.log('Camera mode probes, direct frames, 30 fps cadence, hardware rejection, recovery and teardown OK');
// A permanently-ready reader can otherwise monopolize every microtask.
// Stop immediately on hangup, including a hangup during a scheduled yield.
{
 const previous=globalThis.scheduler,source=globalThis.MediaStreamTrackProcessor;
 for(const [waitMs,cost,limit] of [[0,6,2],[0,0,6],[31,.2,0]]){
  let opened=0,closed=0,reads=0,unlocked=0,yields=0;
  let resume;
  const guard=new CameraFrames(()=>{clock+=cost;opened++});
  globalThis.scheduler={yield(){
   assert.equal(opened,closed,'release the frame before yielding');
   yields++;
   return new Promise(r=>{resume=r})
  }};
  globalThis.MediaStreamTrackProcessor=class {
   constructor(){
    this.readable={getReader:()=>({
     read(){clock+=waitMs;return Promise.resolve(++reads===13?{done:true}:
      {value:{displayWidth:1920,displayHeight:1080,close(){closed++}}})},
     async cancel(){},releaseLock(){unlocked++}
    })}
   }
  };
  guard.attach('capture');await wait();
  assert.equal(yields,limit?1:0);assert.equal(opened,limit||12);
  guard.close();resume?.();await wait();
  assert.equal(unlocked,1);assert.equal(opened,closed);assert.equal(opened,limit||12)
 }
 if(previous===undefined)delete globalThis.scheduler;
 else globalThis.scheduler=previous;
 globalThis.MediaStreamTrackProcessor=source
}
console.log('Fair camera scheduling under load, no delay on 30 Hz capture, and hangup passed');
