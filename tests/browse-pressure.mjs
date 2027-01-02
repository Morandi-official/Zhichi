import assert from 'node:assert/strict';
import {BrowsePace,BrowseVideo} from '../web/browse-video.js';

// Stress mixed scrolling and reading pauses. Receipt time includes capture,
// both networks and rendering, so a long healthy route is not backpressure.
function scroll(p,begin,count,receipts,paint=10){
 const hz=[],bits=[];
 for(let n=0;n<count;n++){
  p.observe(begin+n*200,receipts[n%receipts.length],false,false,false,paint);
  hz.push(p.fps);bits.push(p.cut)
 }
 return {hz,bits}
}
const p=new BrowsePace(120,0);
const a=scroll(p,200,100,[135,198,221,195,153,203,208,217,171,192]);
console.log('moderate radio jitter and intermittent scrolling; target distribution',
 Object.fromEntries([...new Set(a.hz)].map(h=>[h,a.hz.filter(x=>x===h).length])));
assert(a.hz.every(h=>h===60),'do not halve motion on ordinary variable radio latency');
assert(Math.max(...a.bits)>0,'ease bitrate first');
const b=scroll(p,21000,24,[315,333,378,324],23);
assert(b.hz.some(h=>h<=30),'sustained high excess must reduce capture');
assert(Math.max(...b.bits)<=3&&b.bits.at(-1)>=1);
const zero=scroll(p,26000,24,[152,138],0);
assert(zero.hz.every(h=>h<60),'do not use a static page as evidence for promotion');
const c=scroll(p,31000,58,[150,158,144],10);
assert.equal(c.hz.at(-1),60,'recover after the congestion passes, even with sparse updates');
assert.equal(c.bits.at(-1),0);
p.observe(43000,144,false,true,true,55);
assert(p.fps<=30&&p.cut>=2,'protect audio immediately');
const d=scroll(p,43500,60,[144,146,152],115);
assert.equal(d.hz.at(-1),120);
const active={host:true,active:true,detail:true,mode:'browse',phone:{},refreshHost(){},changes:[],call(...args){this.changes.push(args)}};
const h=new BrowseVideo(active,120);
h.accept({kind:'ready',avc:1,hz:120});
const start=performance.now();
scroll(h.pace,start+300,27,[100,172,173,175,145],18);
h.setRate();
assert(active.changes.some(([k,v])=>k==='bandwidth'&&Number(v)>0),'send bitrate feedback to MediaCodec');
const changes=active.changes.length;
h.setRate();h.setRate();assert.equal(active.changes.length,changes);
h.close();
console.log('Adaptive AVC bitrate, recovery, speech protection and static content checks passed');

// A network gap is not a driver failure. Hold the last valid picture, bound
// speculative data even when WebSocket.bufferedAmount is zero, and force a
// new reference instead of sticking to JPEG for the rest of the call.
let time=100;
Object.defineProperty(globalThis,'performance',{value:{now:()=>time}});
const output=[],signals=[],ops=[];
const context={active:true,mode:'browse',detail:true,phone:{},refreshHost(){},
 call(...args){ops.push(args)},data(k,o){signals.push([k,o])}};
const sender=new BrowseVideo({...context,host:true,bytes:new Uint8Array(16),
 pipe:{readyState:1,bufferedAmount:0,send:b=>output.push(b)}},120);
sender.accept({kind:'ready',avc:1,hz:120});
const receiver=new BrowseVideo({...context,host:false},120);
receiver.capable=true;receiver.generation(sender.epoch);
const feed=k=>sender.send(['AAAAAWdCwDIAAAABZQA=',k,1280,800,60,5,Date.now()]);
const receipt=()=>sender.accept({v:sender.epoch,n:new DataView(output.at(-1).buffer).getUint32(21),fps:60});
feed(true);time+=80;receipt();receiver.drawReady=true;receiver.lastShown=time;
const avc=sender.epoch;
for(let n=1;n<=360;n++){
 time+=1000/60;
 feed(n%12===0);
 if(n%15===0){receiver.pulse(time);sender.pulse(time)}
}
assert.equal(sender.epoch,avc,'keep established AVC after 6s transport interruption');
assert.equal(receiver.epoch,avc,'no JPEG downgrade from network silence alone');
assert(output.length<=60,'bounded number of speculative frames during a frozen route');
assert(signals.some(([kind,event])=>kind==='report'&&event.key));
const before=output.length;
time+=900;feed(true);assert.equal(output.length,before+1);time+=160;receipt();
time+=20;feed(false);assert.equal(output.length,before+2);
// Nothing else arrives to signal this drop: scrolling has stopped.
const ref=sender.seq;
for(const hint of ['lost/1','lost/'+avc+'/0','lost/'+(avc+1)+'/'+ref,
 'lost/'+avc+'/'+(ref+1),'lost/'+avc+'/'+(ref-2)])sender.lost(hint);
assert(!sender.waitKey);
time+=300;
sender.lost('lost/'+avc+'/'+ref);
assert(sender.waitKey,'repair even when the dropped picture was the last');
time+=18;feed(false);assert.equal(output.length,before+2);
time+=30;feed(true);assert.equal(output.length,before+3);
sender.lost('lost/'+avc+'/'+ref);assert(!sender.waitKey,'ignore duplicates after a new IDR');
time+=130;receipt();sender.lost('lost/'+avc+'/'+sender.seq);
assert(!sender.waitKey,'already presented');
receiver.c.protected=sender.c.protected=true;
receiver.pause();sender.pause();
time+=6500;feed(true);receiver.pulse(time);sender.pulse(time);
assert.equal(output.length,before+3);assert.equal(sender.epoch,0);
sender.close();receiver.close();
console.log('Browse outage, IDR retry, bounded speculative traffic, resumed deltas and privacy passed');

// Queue growth can be invisible to WebSocket.bufferedAmount. A moving
// tablet probes the bitrate first and keeps its frame clock running.
{
 const steps=[];
 const pipe=new BrowseVideo({...active,phone:{ready:true},call:(k,v)=>steps.push([k,v])},60);
 time=0;
 pipe.accept({kind:'ready',avc:1,hz:60});
 assert.equal(pipe.pace.fps,60);
 assert.equal(pipe.pace.cut,3);
 assert(steps.some(([k,v])=>k==='bandwidth'&&v==='3'));
 for(let t=100;t<=3200;t+=100)pipe.pace.observe(t,165,false,false,false,59);
 assert.equal(pipe.pace.cut,0);
 pipe.pace.observe(3380,260,false,false,false,34);
 assert.equal(pipe.pace.cut,3);
 assert.equal(pipe.pace.fps,60);
 for(let t=3500;t<6400;t+=100)pipe.pace.observe(t,165,false,false,false,56);
 assert.equal(pipe.pace.cut,3);
 for(let t=6400;t<=13500;t+=100)pipe.pace.observe(t,165,false,false,false,56);
 assert.equal(pipe.pace.cut,0);
 pipe.close();
 const still=new BrowsePace(60,0);
 still.observe(200,160,false,false,false,50);
 still.observe(2900,250,false,false,false,1);
 assert.equal(still.cut,0);
 assert.equal(still.fps,60);
}
console.log('BT/XT shared-call warmup, queue feedback, idle and detail recovery passed');

// On Android the host sends an idle refresh every 1.1s. A swipe can
// start between idle refreshes. A fully acknowledged still always has
// an old receipt, even on a perfectly healthy connection. The first new
// receipt must have time to return without spawning an IDR storm.
function afterReading(hz,route,blackout=false){
 const requests=[],writes=[],acks=[];
 let idr=false;
 const stream=new BrowseVideo({...context,host:true,phone:{ready:true},bytes:new Uint8Array(16),
  pipe:{readyState:1,bufferedAmount:0,send:buf=>{
   writes.push(time);
   if(!acks.length||time-acks.at(-1).sentAt>=95)acks.push({sentAt:time,n:new DataView(buf.buffer).getUint32(21)})
  }},
  call(op){if(op==='keyFrame'){requests.push(time);idr=true}}
 },hz);
 const send=key=>stream.send(['AAAAAWdCwDIAAAABZQA=',key,1280,800,hz,5,Date.now()]);
 stream.accept({kind:'ready',avc:1,hz});
 const receipt=()=>stream.accept({v:stream.epoch,n:acks.shift().n,fps:hz});
 send(true);time+=route;receipt();
 time+=800;
 const start=time;
 for(let frame=0;frame<hz*2;frame++){
  time=start+frame*1000/hz;
  if(!blackout)while(acks.length&&time-acks[0].sentAt>=route)receipt();
  const key=idr;idr=false;send(key)
 }
 const count=writes.length-1;
 const gap=Math.max(...writes.slice(2).map((t,i)=>t-writes[i+1]));
 stream.close();
 console.log('first swipe after idle',{hz,route,blackout,count,repairs:requests.length,maxGap:Math.round(gap)});
 if(blackout)assert(count<hz,'missing feedback still bounds speculative traffic');
 else {
  assert.equal(requests.length,0,'no repair on a fully acknowledged display');
  assert.equal(count,2*hz);
  assert(gap<=1000/hz+1)
 }
}
for(const hz of [60,90,120]){
 for(const route of [85,140,190])afterReading(hz,route);
 afterReading(hz,120,true)
}

// Receiver reports on paint only. A swipe ending before the next 95 ms
// report can leave a handful of *already painted* frames unacknowledged.
// Exercise the wire state, no wall-clock throughput or device measurement.
function shortTail({missing=false,urgent=false,backlog=false,stale=false}={}){
 let requests=0;
 const phone={ready:true,urgent:false};
 const h=new BrowseVideo({...context,host:true,phone,bytes:new Uint8Array(16),
  pipe:{readyState:1,bufferedAmount:0,send(){}},
  call(k){if(k==='keyFrame')requests++}},60);
 h.accept({kind:'ready',avc:1,hz:60});
 const send=(key=false,age=3)=>h.send(['AAAAAWdCwDIAAAABZQA=',key,880,1920,60,age,Date.now()]);
 const ack=n=>h.accept({v:h.epoch,n,fps:60});
 time+=100;send(true);
 for(let n=0;n<5;n++){time+=16;send()}
 time+=5;ack(1);
 assert.equal(h.seq,6);assert.equal(h.ackSeq,1);
 if(backlog)for(let n=0;n<15;n++){time+=17;send()}
 time+=750;phone.urgent=urgent;
 const start=h.seq;
 send();
 if(urgent||backlog){
  assert.equal(h.seq,start);assert.equal(requests,1);
 }else{
  assert.equal(h.seq,start+1,'one short unreported tail must not force a keyframe on resume');
  time+=140;send();
  assert.equal(requests,0);
  if(!missing){
   ack(h.seq);time+=160;send();
   assert(!h.waitKey&&requests===0);
  }else{
   // A second pause cannot renew the allowance without a receipt.
   time+=310;send();
   assert(h.waitKey&&requests===1);
   if(stale){
    time+=20;
    send(true,195);
    assert.equal(h.probeAt,0,'discarded IDR must not consume a recovery attempt');
    time+=230;
   }
   send(true);
   assert(h.probeAt>time&&!h.waitKey);
   const after=h.seq;
   time+=120;send(true);
   assert.equal(h.seq,after,'no unbounded speculation');
   const prior=requests;
   time+=155;ack(after);
   // During the hold one reference was skipped. Resume with a fresh IDR
   // even if the page is now still. Do not splice a delta onto the probe.
   assert(h.waitKey&&!h.probeAt&&requests===prior+1);
   time+=17;send(true);
   assert.equal(h.seq,after+1);
  }
 }
 h.close()
}
for(const options of [{},{urgent:true},{backlog:true},{missing:true},{missing:true,stale:true}])shortTail(options);
console.log('PASS short swipe tails, single wake window, expired keyframes and real congestion');

// Concurrent 1080p60 can become encoder or network-limited even with a
// healthy screen path. Either endpoint must be able to reserve camera
// bandwidth before it needs an emergency drop in picture rate.
for(const remote of [false,true]){
 const changes=[];
 const c=new BrowseVideo({...context,phone:{ready:true,urgent:false},host:true,
  pipe:{readyState:1,bufferedAmount:0,send(){}},bytes:new Uint8Array(16),
  call(k,v){if(k==='bandwidth')changes.push(+v)}
 },60);
 c.accept({kind:'ready',avc:1,hz:60});
 function drive(camera,call=0){
  c.c.phone.congested=!remote&&camera;
  for(let i=0;i<32;i++){
   time+=100;
   c.send(['AAAAAWdCwDIAAAABZQA=',i===0,1280,800,60,5,Date.now()]);
   c.accept({v:c.epoch,n:c.seq,call,camera:+(remote&&camera),fps:60})
  }
 }
 drive(false);
 assert.equal(c.actualCut,0);
 changes.length=0;
 drive(true);
 assert.equal(c.actual,60);
 assert.deepEqual(changes,[1],'reserve 22% of screen bytes during steady camera pressure');
 drive(false);
 assert.deepEqual(changes,[1,0],'restore detail when the camera clears');
 drive(true,1);assert(c.actual<=30&&c.actualCut>=2,'speech and heat still take priority');
 c.close()
}
