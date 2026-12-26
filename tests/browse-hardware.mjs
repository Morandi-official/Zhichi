// Simulate WebViews that reject hardware during configure, after enqueue
// or during the call. tests/apk-flow.py --cinema --avc covers real decoding.
import assert from 'node:assert/strict';
import {BrowseVideo} from '../web/browse-video.js';

let now=100,raf,throwHardware=false;
globalThis.performance={now:()=>now};
globalThis.requestAnimationFrame=cb=>{raf=cb;return 1};
globalThis.cancelAnimationFrame=()=>{raf=null};
globalThis.VideoDecoder=class{
 constructor({error,output}){
  this.error=error;this.output=output;this.input=[];this.decodeQueueSize=0;
 }
 configure(config){
  this.config=config;
  if(throwHardware&&config.hardwareAcceleration==='prefer-hardware')throw new Error('unavailable');
  this.state='configured'
 }
 decode(chunk){this.input.push(chunk)}
 show(){
  const last=this.input.at(-1);
  this.output({timestamp:last.timestamp,displayWidth:1280,displayHeight:912,close(){}})
 }
 close(){this.state='closed'}
};
globalThis.EncodedVideoChunk=class{
 constructor({timestamp,type,data,transfer}){
  this.data=structuredClone(data,{transfer});this.byteLength=this.data.length;
  this.timestamp=timestamp;this.type=type
 }
};
function makeGuest(){
 const reports=[],images=[];
 const guest=new BrowseVideo({host:false,mode:'browse',bytes:new Uint8Array(16),active:true,detail:true,
  canvas:{getContext:()=>({drawImage:f=>images.push(f.timestamp/10000)})},
  data:(kind,d)=>reports.push({kind,...d}),call(){},waitNote(){}},120);
 guest.generation(1);
 function send(n,key=false,level=50){
  const b=new Uint8Array(46),v=new DataView(b.buffer);
  b[0]=86;v.setUint32(17,guest.epoch);v.setUint32(21,n);b[25]=+key;
  v.setUint16(26,1280);v.setUint16(28,912);b[30]=120;
  b.set(key?[0,0,0,1,103,66,192,level,0,0,1,101]:[0,0,1,65],31);
  guest.decode(b.buffer);
  return b.byteLength
 }
 return {guest,send,reports,images}
}
{
 const {guest,send,reports,images}=makeGuest();
 assert.equal(guest.decoderStatus(),'H.264 等待关键帧');
 assert.equal(send(1,true),0);
 const initial=guest.decoder;
 assert.deepEqual(initial.config,{codec:'avc1.42c032',codedWidth:1280,codedHeight:912,
  hardwareAcceleration:'prefer-hardware',optimizeForLatency:true});
 assert.equal(guest.decoderStatus(),'H.264 优先硬解');
 initial.decodeQueueSize=5;
 for(let n=2;n<=6;n++)send(n);
 assert.equal(initial.input.length,6);
 initial.error();
 const auto=guest.decoder;
 assert.equal(initial.state,'closed');
 assert.equal(auto.config.hardwareAcceleration,'no-preference');
 assert.equal(guest.decoderStatus(),'H.264 自动解码');
 assert.deepEqual(auto.input,initial.input);
 assert.equal(auto.input[0].data[4],103);
 initial.error();assert.equal(guest.decoder,auto);
 auto.show();raf();
 assert.deepEqual(images,[6]);
 now+=35000;
 send(7,true);
 assert.equal(guest.decoder,auto,'do not interrupt working automatic decoder');
 send(8,true,40);
 assert.equal(guest.decoder.config.codec,'avc1.42c028');
 assert.equal(guest.decoder.config.hardwareAcceleration,'prefer-hardware');
 const old=guest.decoder;
 guest.pause();old.error();old.show();
 assert.equal(guest.decoderStatus(),'');
 assert.equal(guest.decoder,null);assert.deepEqual(images,[6]);
 assert.deepEqual(reports.filter(x=>x.avc===0),[])
}
{
 const {guest,send,reports}=makeGuest();
 throwHardware=true;send(1,true);throwHardware=false;
 assert.equal(guest.decoder.config.hardwareAcceleration,'no-preference');
 assert.equal(guest.decoder.input.length,1);
 const old=guest.decoder;
 old.error();old.error();
 assert.equal(guest.failed,true);
 assert.equal(reports.filter(x=>x.avc===0).length,1,'only fall back to JPEG when both policies failed')
}
{
 const {guest,send,reports}=makeGuest();
 send(1,true);
 const initial=guest.decoder;
 for(let n=2;n<=20;n++)send(n);
 assert.equal(initial.input.length,12);
 assert.equal(guest.decoder,initial);
 assert.equal(reports.filter(x=>x.key).length,1);
 now+=900;guest.pulse(now);
 assert.equal(initial.state,'closed');
 assert(!guest.failed);
 send(21,true);
 assert.equal(guest.decoder.config.hardwareAcceleration,'no-preference');
 guest.decoder.show();raf();
 assert.equal(guest.startup,null);
 guest.close()
}
{
 const {guest,send,reports}=makeGuest();
 send(1,true);
 const active=guest.decoder;
 active.show();raf();
 now+=1000;guest.pulse(now);
 assert.equal(guest.decoder,active,'idle page had no queued data');
 active.decodeQueueSize=5;
 send(2);send(3,true);
 assert.equal(guest.decoder,active);
 assert.equal(active.input.length,1);
 assert.equal(reports.filter(x=>x.key).length,1);
 active.decodeQueueSize=0;send(4,true);
 assert.equal(guest.decoder,active,'resume on IDR without restarting a warm decoder');
 assert.equal(active.input.length,2);
 active.show();now+=300;
 active.error();
 assert.equal(guest.decoder,null,'do not replay old frames');
 assert.equal(reports.at(-1).key,1);
 send(5);send(6,true);
 assert.equal(guest.decoder.config.hardwareAcceleration,'no-preference');
 assert.equal(guest.decoder.input[0].timestamp,60000);
 guest.close()
}
console.log('BT hardware preference, bounded IDR replay, stalled decoder, call contention and privacy OK');
{
 const {guest,send,images,reports}=makeGuest();
 send(1,true);
 const active=guest.decoder;
 active.show();raf();
 active.decodeQueueSize=4;
 send(2);send(3);
 assert.equal(active.input.length,3,'short 120 Hz burst should preserve the AVC reference chain');
 assert(!reports.some(x=>x.key));
 now+=52;send(4);
 assert.equal(reports.filter(x=>x.key).length,1);
 send(5,true);
 assert.notEqual(guest.decoder,active,'a fresh IDR replaces a blocked decoder');
 active.show();
 guest.decoder.show();
 if(guest.pending)raf();
 assert.deepEqual(images,[1,5]);
 guest.close();
}
{
 const {guest,send,reports}=makeGuest();
 send(1,true);guest.decoder.show();raf();
 send(3);send(4,true);send(6);
 assert(guest.repairTimer!=null,'schedule repair if the final delta is lost inside the cooldown');
 send(7,true);
 assert.equal(guest.repairTimer,null);
 send(9);guest.pause();
 assert.equal(guest.repairTimer,null,'clear all pending repairs on privacy transition');
 assert.equal(reports.filter(x=>x.key).length,1)
}
// The WebCodecs input queue is empty while the hardware driver is still
// holding several access units. A single output must not hide that backlog.
{
 const {guest,send,reports,images}=makeGuest();
 send(1,true);
 const active=guest.decoder;
 active.show();raf();
 now+=8;send(2);
 now+=8;send(3);
 now+=8;send(4);
 now+=8;send(5);
 now+=65;
 active.output({timestamp:20000,displayWidth:1280,displayHeight:912,close(){}});
 assert.equal(active.decodeQueueSize,0);
 assert.equal(guest.decoding.size,3);
 send(6);
 assert.equal(active.input.length,5,'stop adding deltas behind a stalled hardware decoder');
 assert.equal(reports.filter(x=>x.key).length,1);
 send(7,true);
 assert.notEqual(guest.decoder,active);
 assert.equal(active.state,'closed');
 active.show();guest.decoder.show();if(guest.pending)raf();
 assert.equal(guest.decoding.size,0);assert.equal(guest.decodeSince,null);
 assert.deepEqual(images,[1,2,7]);
 send(8);guest.pause();
 assert.equal(guest.decoding.size,0,'forget in-flight timestamps when consent ends')
}
{
 const {guest,send,reports}=makeGuest();
 send(1,true);guest.decoder.show();raf();
 for(let n=2;n<=8;n++){now+=8;send(n)}
 guest.decoder.show();
 assert.equal(guest.decoding.size,0,'normal 120 Hz burst drained');
 assert(!reports.some(x=>x.key));
 guest.close()
}
console.log('BT/XT driver-internal queue stall and short 120 Hz burst checks passed');
// The browser can queue two complete deltas while delivering a previous
// picture. Exercise that ordering separately from driver-internal stalls.
for(const end of ['drain','gap','stop','too-old','overflow','reset']){
 const {guest,send,reports,images}=makeGuest();
 send(1,true);
 const d=guest.decoder;
 d.show();raf();
 now+=10;send(2);
 now+=6;send(3);
 now+=37;send(4);
 now+=2;send(5);
 d.decodeQueueSize=2;
 now+=15;
 d.output({timestamp:20000,displayWidth:1280,displayHeight:912,close(){}});
 now+=end==='stop'?103:end==='too-old'?90:39;
 send(end==='gap'?7:6);
 const keys=()=>reports.filter(x=>x.key).length;
 if(['stop','too-old','gap'].includes(end)){
  assert.equal(keys(),1,end);assert.equal(d.input.length,5,end)
 }else{
  assert.equal(keys(),0,end);
  if(end==='drain'){
   d.decodeQueueSize=0;d.show();if(guest.pending)raf();
   assert.equal(images.at(-1),6);assert.equal(guest.decoding.size,0);
  }else if(end==='reset'){
   guest.pause();guest.generation(2);
   const before=images.length;d.show();
   assert.equal(images.length,before);assert.equal(guest.decoding.size,0);
  }else{
   for(let i=7;i<=10;i++){d.decodeQueueSize=i-4;send(i)}
   assert.equal(d.input.length,9);
   assert.equal(keys(),1,'queue cannot grow without bound')
  }
 }
 guest.close()
}
console.log('BT/XT WebCodecs delivery jitter, backlog and discontinuity checks passed');
