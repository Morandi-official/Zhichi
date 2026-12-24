import assert from 'node:assert/strict';
import {BrowseVideo} from '../web/browse-video.js';
let now,driver,wait;
globalThis.performance={now:()=>now};
globalThis.requestAnimationFrame=fn=>{fn();return 0};
globalThis.cancelAnimationFrame=()=>{};
globalThis.VideoDecoder=class{
 constructor({output}){this.output=output;this.decodeQueueSize=0}
 configure(){this.state='configured'}
 decode(chunk){driver.push({codec:this,ts:chunk.timestamp,due:Math.max(now+wait,driver.at(-1)?.due||0)})}
 close(){this.state='closed'}
};
globalThis.EncodedVideoChunk=class{constructor({timestamp,data}){this.timestamp=timestamp;this.byteLength=data.byteLength}};
function pump(hz,delay,frames=300,action=''){
 now=1;driver=[];wait=delay;
 const shown=[];
 let keys=0,request=false,maxDepth=0,stoppedAt=0,old;
 const guest=new BrowseVideo({host:false,mode:'browse',bytes:new Uint8Array(16),active:true,detail:true,
  canvas:{getContext:()=>({drawImage:f=>shown.push(f.timestamp/10000)})},
  data:(kind,d)=>{if(d.key){keys++;request=true}},call(){},waitNote(){}},120);
 guest.generation(1);
 function flush(t){
  while(driver.length&&driver[0].due<=t){
   const {codec,ts,due}=driver.shift();now=due;
   if(codec.state!=='closed')codec.output({timestamp:ts,displayWidth:1280,displayHeight:912,close(){}});
  }
  now=t;
 }
 for(let i=1;i<=frames;i++){
  flush(action==='burst'&&i>100?100*1000/hz+i-100:i*1000/hz);
  if(action==='phase')wait=delay+5*Math.sin(3.37*i);
  if(action==='growth')wait=Math.min(500,delay+i*3);
  if(i===101&&action==='stall')wait=500;
  if(i===101&&action==='pause'){
   old=guest.decoder;guest.pause();stoppedAt=shown.length;
   assert.equal(guest.outAt,null);assert.equal(guest.decoding.size,0);
   guest.generation(2);
   old.output({timestamp:1000000,displayWidth:1280,displayHeight:912,close(){}});
   assert.equal(shown.length,stoppedAt);
  }
  const key=request||i%60===1||i===101&&action==='pause';
  request=false;
  const b=new Uint8Array(46),v=new DataView(b.buffer);
  b[0]=86;v.setUint32(17,guest.epoch);v.setUint32(21,i);b[25]=+key;
  v.setUint16(26,1280);v.setUint16(28,912);b[30]=hz;
  b.set(key?[0,0,0,1,103,66,192,50,0,0,1,101]:[0,0,1,65],31);
  guest.decode(b.buffer);maxDepth=Math.max(guest.decoding.size,maxDepth);
 }
 flush(now+1000);
 guest.close();
 assert(shown.every((v,i)=>!i||v>shown[i-1]),'no repeated or stale frames');
 if(action==='pause'){
  assert.equal(shown[stoppedAt],101);
  assert.equal(shown.at(-1),frames);
 }
 return {hz,delay,shown:shown.length,keys,maxDepth}
}
// Fixed, bounded codec pipeline latency with stable one-frame cadence.
// None of these streams has packet loss or a growing input queue.
for(const [hz,delay] of [[24,105],[30,105],[45,100],[60,85],[60,105],[90,95],[120,95]]){
 const sample=pump(hz,delay);
 console.log(sample);
 assert.equal(sample.keys,0);
 assert.equal(sample.shown,300);
 assert(sample.maxDepth<=12);
}
assert.equal(pump(30,105,300,'pause').keys,0);
for(const hz of [24,30,45,60,90,120]){
 // Arrival and output cross over one another during small fluctuations.
 // Cap the 120 Hz case below the 12-unit ceiling.
 const phase=pump(hz,hz===120?90:100,120,'phase');
 assert.equal(phase.shown,120);assert.equal(phase.keys,0);
 const growth=pump(hz,45,120,'growth');
 assert(growth.keys>0&&growth.maxDepth<=12,'sustained queue growth');
}
for(const hz of [30,60,120]){
 const stalled=pump(hz,85,135,'stall');
 console.log('stall',stalled);
 assert(stalled.keys>0,'sustained stall must request a keyframe');
 assert.equal(stalled.shown,100,'outputs after a stall must remain fenced');
 assert(stalled.maxDepth<=12);
}
const burst=pump(120,30,118,'burst');
assert.equal(burst.maxDepth,12,'an under-80 ms burst must also respect the driver limit');
assert(burst.keys>0);
assert(pump(30,125).keys>0,'late outputs cannot keep an overloaded pipeline alive');
// Multiple completed frames before one refresh: submit only the latest.
{
 let raf;
 const seen=[],closed=[];
 globalThis.requestAnimationFrame=fn=>{raf=fn;return 1};
 const guest=new BrowseVideo({host:false,mode:'browse',bytes:new Uint8Array(16),active:true,detail:true,
  canvas:{getContext:()=>({drawImage:f=>seen.push(f.timestamp)})},data(){},call(){},waitNote(){}},120);
 guest.generation(1);guest.waitKey=false;
 const deliver=timestamp=>guest.output({timestamp,displayWidth:1280,displayHeight:912,close(){closed.push(timestamp)}});
 deliver(1);deliver(2);deliver(3);raf();
 assert.deepEqual(seen,[3]);assert.deepEqual(closed,[1,2,3]);
 deliver(4);guest.pause();raf();
 assert.deepEqual(seen,[3]);assert.deepEqual(closed,[1,2,3,4]);
 guest.close()
}
console.log('BT/XT steady pipeline cadence, stall guard and privacy resume passed');
