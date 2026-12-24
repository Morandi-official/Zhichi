// Exercise the real session loop under a simulated delayed JS timer. Input
// and normal display cadence take priority over a spare rendering slot.
import assert from 'node:assert/strict';
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
globalThis.devicePixelRatio=1;
let clock=10000,serial=0;
const queue=new Map();
Object.defineProperty(globalThis,'performance',{value:{now:()=>clock}});
globalThis.requestAnimationFrame=f=>(queue.set(++serial,f),serial);
globalThis.cancelAnimationFrame=n=>queue.delete(n);
const {Session}=await import('../web/runtime.js');
function check(id,hz,eco){
 let draws=0,calling=false,late=true,checks=0;
 const game={id,flash:id==='blade',draw(){draws++}};
 const room={phase:'play',seat:0,wait:0,solo:false};
 const s=new Session(game,room,{prefs:{fps30:eco},sound:{scene(){},play(){}},frozen:()=>false,ping:()=>24,crash:e=>{throw e},
   calling:()=>calling,serviceControl(){checks++;return late}});
 s.start({getContext:()=>({setTransform(){},save(){},restore(){}}),addEventListener(){},removeEventListener(){}});
 s.started=true;s.view={};
 const frame=(dt=1000/hz)=>{
   const batch=[...queue.values()];queue.clear();clock+=dt;
   for(const f of batch)f(clock);
   assert.equal(queue.size,1)
 };
 const expected=eco?Math.ceil(hz/Math.ceil(32*hz/1000)):hz;
 for(let i=0;i<hz;i++)frame();
 assert.equal(draws,expected);assert.equal(checks,0);
 calling=true;late=false;draws=0;s.lastFrame=0;
 for(let i=0;i<hz;i++)frame();
 assert.equal(draws,expected);
 late=true;draws=0;s.lastFrame=0;
 for(let i=0;i<8;i++)frame(170);
 if(id==='blade')assert.equal(draws,8);
 else{
   assert.equal(draws,4);s.freshTouch=true;frame(170);assert.equal(draws,5);
   s.move={};s.flushMove=()=>{};frame(170);assert.equal(draws,6);s.move=null;
   s.pointers.set(1,{});frame(170);assert.equal(draws,7);s.pointers.clear();
   frame(170);assert.equal(draws,7);
   late=false;frame(170);assert.equal(draws,8);
   calling=false;late=true;frame(170);assert.equal(draws,9)
 }
 const before=draws,prior=checks;
 s.solo=true;calling=true;s.opt.count=()=>{};s.room.phase='count';s.startAt=clock+5000;
 for(let i=0;i<6;i++)frame(170);
 assert.equal(draws,before+6);assert.equal(checks,prior);
 s.solo=false;
 s.close();assert(!queue.size)
}
for(const id of ['air','drift','blade'])for(const hz of [30,60,90,120])for(const eco of [true,false])check(id,hz,eco);
// The voice worklet already discards old speech. Only a severe main-thread
// stall can request relief. A packet after mute or close has no effect.
{
 const {CallRelay}=await import('../web/calls/relay.js');
 globalThis.MediaStream=class{};
 globalThis.AudioWorkletNode=class{port={};connect(){}};
 const ctx={sampleRate:48000,currentTime:8,audioWorklet:{async addModule(){}},
   createMediaStreamSource:()=>({connect(){}})};
 let sent=0;
 const relay=Object.assign(Object.create(CallRelay.prototype),{
   o:{ctx,mic:{enabled:true}},speech(){sent++}
 });
 await relay.record();
 const deliver=age=>relay.processor.port.onmessage({data:{at:ctx.currentTime-age,pcm:new Float32Array(960)}});
 for(const age of [.02,.13,.15,.3,.65])deliver(age);
 assert.equal(sent,2);assert(!relay.voiceBusyUntil);
 deliver(.8);assert.equal(sent,2);assert.equal(relay.voiceBusyUntil,clock+240);
 clock+=241;relay.o.mic.enabled=false;deliver(1.8);assert(relay.voiceBusyUntil<clock);
 relay.o.mic.enabled=true;relay.done=true;deliver(1.9);assert(relay.voiceBusyUntil<clock);
}
console.log('Game scheduling: 24 combinations covering normal cadence, non-call, input, unresponsive timers, recovery and teardown OK');
