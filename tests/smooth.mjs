import assert from 'node:assert/strict';
import {SmoothMeter} from '../web/calls/smooth.js';

const meter=new SmoothMeter();
const close=(x,y)=>assert(Math.abs(x-y)<1e-6,x+' != '+y);
assert.equal(meter.stats(0),null);
for(const t of [NaN,-1,Infinity,0,0,1,3])meter.add(t);
assert.equal(meter.read(1000),'');
assert.equal(meter.stats(500),null);

for(const hz of [30,60,120]){
 meter.reset();
 for(let i=0;i<=hz*160;i++){
  const t=i*1000/hz;
  meter.add(t);
  meter.add(t+1);
  meter.add(t-2)
 }
 const s=meter.stats(160000);
 assert.equal(s.count,hz*30);
 close(s.fps,hz);close(s.p95,1000/hz);close(s.max,s.p95);
 assert.equal(s.idle,0);
 assert.match(meter.read(160000),new RegExp('小窗 '+hz+'\\.0 帧/秒'));
 assert.equal(meter.read(159990),'');
 assert.equal(meter.read(190001),'')
}
meter.reset();
for(let i=0;i<20;i++)meter.add(i*100);
assert.equal(meter.read(1910),'');
meter.add(2000);
assert.equal(meter.read(2000),'小窗 10.0 帧/秒 · P95 100 ms · 最长 100 ms');
const stall=meter.stats(2500);
assert.equal(stall.max,500);assert.equal(stall.idle,500);
assert.equal(stall.fps,8);assert.equal(stall.p95,100);
meter.add(2500);
assert.equal(meter.stats(2500).p95,100);
meter.add(3000);
assert.equal(meter.stats(3000).p95,500);
for(let t=3100;t<=33000;t+=100)meter.add(t);
assert.equal(meter.stats(32600),null); // Past query, newer frame already in ring.
assert.equal(meter.stats(33000).max,100);
meter.reset();
assert.equal(meter.read(33005),'');
meter.add(33100);
for(let t=33200;t<=35000;t+=20)meter.add(t);
meter.add(35100);
assert.equal(meter.stats(35100).max,100);
meter.reset();
for(const t of [0,20000,20100,20200])meter.add(t);
const clipped=meter.stats(30100);
assert.equal(clipped.max,19900);assert.equal(clipped.p95,100);
assert.equal(clipped.span,30000);assert.equal(clipped.idle,9900);
console.log('Inset cadence, P95, stalls, idle, de-duplication, reset and 30s rolling window passed');

// Snapshot only on exit. Keep it while reading settings. Never count an
// intentionally paused camera, a former peer's callback, or the local preview.
let now=45000;
Object.defineProperty(globalThis,'performance',{value:{now:()=>now}});
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class{};
globalThis.document={createElement:()=>({getContext:()=>({})})};
const {Phone}=await import('../web/calls/phone.js');
const {CallRelay}=await import('../web/calls/relay.js');
let n=0;
const callbacks=new Map();
const remote={
 requestVideoFrameCallback(f){callbacks.set(++n,f);return n},
 cancelVideoFrameCallback(i){callbacks.delete(i)}
};
function tick(){
 assert.equal(callbacks.size,1);
 const cb=callbacks.get(n);
 callbacks.delete(n);now+=40;cb()
}
const s={phase:'talk',id:'1234567890abcdef',peer:{video:true},pc:{close(){}},mini:true};
const phone=Object.assign(Object.create(Phone.prototype),{
 s,view:{draw(){},remote,canvas:document.createElement()},mix(){},tune(){}
});
phone.draw();phone.draw();
for(let i=0;i<=30;i++)tick();
const late=callbacks.get(n);
phone.action('expand');assert(!callbacks.size);
assert.equal(s.videoPath,'');
now+=12000;
phone.action('more');
assert.equal(s.videoPath,'小窗 25.0 帧/秒 · P95 40 ms · 最长 40 ms');
phone.action('close');late();assert(!s.insetMeter.size);
for(let i=0;i<30;i++)tick();
const mode=video=>phone.event({op:'mode',id:s.id,data:{video}});
await mode(false);
assert(!callbacks.size&&!s.insetMeter&&!s.insetSnapshot);
now+=9000;
await mode(true);
tick();
const prior=callbacks.get(n);
const start=CallRelay.prototype.start;
CallRelay.prototype.start=()=>{};
try{phone.fallback(s,false)}finally{CallRelay.prototype.start=start}
assert(!callbacks.size);prior();assert.equal(s.insetMeter.size,1);
const paint=s.relay.o.paintInset;
for(let j=0;j<40;j++){now+=40;paint()}
phone.action('expand');phone.action('more');
assert.match(s.videoPath,/小窗 25.0 帧/);
phone.action('close');
phone.finish();
paint();prior();
assert(!s.insetSnapshot&&!s.insetMeter&&!callbacks.size);
console.log('Direct video, relay transfer, pause, snapshots and late callback cleanup passed');
