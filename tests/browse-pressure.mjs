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
