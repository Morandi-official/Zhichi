// Standalone, virtual-time and offline. Imports the real sender, receiver and
// feedback loop. The camera, MediaCodec, radio, decode output and vsync are
// deterministic fixtures. No phone performance can be inferred from this.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const modulePath=process.argv[2];
if(!modulePath)throw Error('node model.mjs /path/to/web/browse-video.js [scenario] [--json]');
const {BrowseVideo,BrowsePace}=await import(pathToFileURL(resolve(modulePath)));
const {floor,ceil,round,min,max}=Math;
const W=1808,H=1280,capture=24,decode=17;
// BtEncoder.targetBitrate and .adapted, including integer division by 100.
function target(fps,cut){
 let bits=max(2200000,min(12000000,400000+fps*96000));
 if(max(W,H)>1664&&fps>=60)bits+=950000;
 if(fps>=60)bits=max(bits,floor(W*H*fps/16));
 const normal=min(12000000,bits);
 return cut?min(normal,max(1400000,floor(normal/100)*[100,78,59,43][cut])):normal
}
assert.equal(target(60,0),8678400);assert.equal(target(60,3),3731712);
assert.equal(target(30,0),3280000);assert.equal(target(24,3),1400000);
assert.equal(target(120,0),12000000);
const cases={
 clean:{mbps:16},
 medium:{mbps:7},
 distance:{mbps:7,rtt:220},
 narrow:{mbps:4},
 switch:{steps:[[0,12],[8,4],[22,12]],seconds:40},
 promote:{steps:[[0,4],[14,16]],seconds:34},
 fast:{mbps:18,hz:120},
 idle:{mbps:7,idle:true},
 repair:{mbps:12,drop:true},
 outage:{steps:[[0,12],[8,0],[15,12]]},
 voice:{mbps:12,voice:true}
};
if(process.argv.includes('--extended'))Object.assign(cases,{
 radio:{steps:[[0,12],[4,7],[8,3.8],[10,5.3],[14,7],[18,11],[22,4.5],[25,12]],jitter:12},
 thin:{mbps:2.8},jitter:{mbps:12,jitter:35},burst:{mbps:7,idr:7},callIdle:{mbps:5,idle:true,voice:true,jitter:8}
});
const round1=v=>Math.round(v*10)/10;
const percentile=(a,q)=>a.length?round1(a.slice().sort((x,y)=>x-y)[ceil(a.length*q)-1]):null;
function scenario({seconds=30,hz=60,rtt=115,mbps,steps=[[0,mbps]],idle,drop,voice,jitter=0,idr=4}){
 const end=seconds*1000;
 let now=0;
 const events=[];
 let sequence=0;
 function earlier(a,b){return a.at<b.at||a.at===b.at&&a.order<b.order}
 function pop(){
  const e=events[0],last=events.pop();
  if(!events.length)return e;
  let i=0;
  for(;;){
   let child=2*i+1;
   if(child>=events.length)break;
   if(child+1<events.length&&earlier(events[child+1],events[child]))child++;
   if(!earlier(events[child],last))break;
   events[i]=events[child];i=child
  }
  events[i]=last;
  return e
 }
 function schedule(at,doIt){
  assert(Number.isFinite(at)&&at>=now);
  // FIFO tie breaking for timestamps shared by the producer and receiver.
  const ev={at,doIt,order:sequence++};
  let i=events.length;
  while(i){
   const p=(i-1)>>1;
   if(!earlier(ev,events[p]))break;
   events[i]=events[p];i=p
  }
  events[i]=ev;
  return ev
 }
 Object.defineProperty(globalThis,'performance',{value:{now:()=>now},configurable:true});
 Date.now=()=>1700000000000+floor(now);
 globalThis.setTimeout=(fn,d)=>schedule(now+d,fn);
 globalThis.clearTimeout=ev=>{if(ev)ev.cancelled=true};
 globalThis.requestAnimationFrame=fn=>schedule((floor(now*hz/1000+1e-7)+1)*1000/hz,fn);
 globalThis.cancelAnimationFrame=clearTimeout;
 globalThis.EncodedVideoChunk=class{
  constructor({timestamp,data}){this.timestamp=timestamp;this.byteLength=data.byteLength}
 };
 globalThis.VideoDecoder=class{
  constructor({output}){this.callback=output;this.decodeQueueSize=0}
  configure(){this.state='configured'}
  decode({timestamp}){
   schedule(now+decode,()=>{
    if(this.state!=='closed')this.callback({timestamp,displayWidth:W,displayHeight:H,close(){}})
   })
  }
  close(){this.state='closed'}
 };
 const profile=steps.map(([t,v])=>[t*1000,v*125]);
 // One FCFS bottleneck, then propagation of half the RTT. Rates are
 // residual bytes/ms *after* audio/camera traffic. No catch-up after outage.
 const step=t=>profile.findLastIndex(([start])=>t>=start);
 function drain(t,bytes){
  for(let k=step(t);k<profile.length;k++){
   const limit=profile[k+1]?.[0]??Infinity,rate=profile[k][1];
   const budget=rate?(limit-t)*rate:0;
   if(bytes<=budget)return t+bytes/rate;
   bytes-=budget;t=limit
  }
  throw Error('unbounded outage')
 }
 let txUntil=0,serial=0,forced=false,fps=0,cut=0,nextKey=0;
 const stamps=[],frames=[],receipts=[],requests=[],lost=[],changes=[],attempts=[];
 const motion=t=>!idle||t%5000<2400;
 const speech=t=>!!voice&&!process.argv.includes('--no-call')&&t>=8500&&t<12900;
 const call={ready:!process.argv.includes('--no-call'),get urgent(){return speech(now)},get congested(){return speech(now)}};
 const common={active:true,detail:true,mode:'browse',bytes:new Uint8Array(16),phone:call};
 // An intentionally opaque OS/TCP queue. bufferedAmount cannot see bytes
 // that have already reached the kernel or a cellular base station.
 // Smooth, non-overtaking variation for optional radio profiles.
 const hop=(t,phase)=>t+rtt/2+jitter*(.65*Math.sin(t/136+phase)+.35*Math.sin(t/47));
 const pipe={readyState:1,bufferedAmount:0,send(msg){
  const v=new DataView(msg.buffer),n=v.getUint32(21),key=!!msg[25];
  assert.equal(n,++serial);assert.equal(v.getUint16(26),W);assert.equal(v.getUint16(28),H);
  const queued=max(0,txUntil-now);
  txUntil=drain(max(now,txUntil),msg.length);
  stamps[n]={n,at:now,ageStart:now-capture,key,bytes:msg.length,queued,
    fps:msg[30],cut,txUntil,moving:motion(now-capture)};
  // A synthetic reference is lost on the relay in the repair scenario.
  // Allow the receiver and its independent repair report to discover it.
  if(drop&&n===361){lost.push(n);return}
  schedule(hop(txUntil,0),()=>guest.decode(msg.buffer))
 }};
 const sender=new BrowseVideo({...common,host:true,pipe,refreshHost(){},
  call(k,val){
   if(k==='stream')fps=Number(val);
   else if(k==='bandwidth')cut=Number(val);
   else if(k==='keyFrame'){requests.push(now);forced=true;return}
   else return;
   if(fps)changes.push({at:round1(now),fps,cut})
  },perfReceipt(ms){receipts.push({at:now,ms})}
 },hz);
 const guest=new BrowseVideo({...common,host:false,
  canvas:{getContext:()=>({drawImage(){}})},waitNote(){},call(){},
  data(kind,payload){
   if(kind==='ready')return;
   assert.equal(kind,'report');
   schedule(hop(now,1.75),()=>sender.accept({kind,...payload}))
  },
  countScreen(_w,_h,_bytes,_age,n){
   const s=stamps[n];
   assert(s&&n>(frames.at(-1)?.n||0));
   frames.push({n,at:now,age:now-s.ageStart,moving:s.moving})
  }
 },hz);
 sender.accept({kind:'ready',avc:1,hz});assert(sender.pace instanceof BrowsePace);
 guest.generation(sender.epoch);
 assert.equal(fps,60);
 // By default each full-motion second has one IDR at 4 times the frame share.
 // Delta units share the remaining bytes. Redundant requested IDRs cost
 // extra. Still content emits a small heartbeat every 1100 ms.
 const units=new Map();
 function unit(rate,cut,unique,moving){
  const key=[rate,cut,unique,moving].join(':');
  if(units.has(key))return units.get(key);
  const share=target(rate,cut)/(8*rate);
  const size=unique?round(share*idr):moving?round(share*(rate-idr)/(rate-1)):512;
  assert(size<=270*1024);
  const u=new Uint8Array(size);
  u.set(unique?[0,0,0,1,0x67,0x42,0xc0,0x20,0,0,0,1,0x65]:[0,0,0,1,0x41]);
  units.set(key,u);return u
 }
 let last=-Infinity,due=0;
 // Sample the real requested rate at display refreshes. A cadence of 45 on
 // a 60 Hz panel alternates short and long gaps as on an actual display.
 for(let tick=0;tick<seconds*hz;tick++){
  schedule(1000*tick/hz,()=>{
   if(!fps||now<due-1e-6)return;
   const moving=motion(now);
   if(!moving&&!forced&&now-last<1100)return;
   due=max(now-1000/hz,due)+1000/fps;
   if(due<=now+1e-6)due=now+1000/fps;
   last=now;
   const key=forced||now+1e-6>=nextKey;
   if(key)nextKey=now+1000;
   forced=false;
   const payload=unit(fps,cut,key,moving),rate=fps;
   attempts.push({at:now,key,rate,cut});
   schedule(now+capture,()=>sender.send([payload,key,W,H,rate,capture,Date.now()]))
  })
 }
 for(let t=500;t<end;t+=500)schedule(t,()=>{sender.pulse(now);guest.pulse(now)});
 while(events.length){
  const e=pop();now=e.at;
  if(!e.cancelled)e.doIt()
 }
 assert(!sender.failed&&!guest.failed&&sender.epoch===guest.epoch,'AVC path failed');
 assert(stamps[1].key&&frames.length>10&&receipts.length>1);
 assert(frames.every(x=>x.age+1e-6>=capture+decode+rtt/2-jitter));
 assert.equal(sender.pace.fps,fps);assert.equal(sender.pace.cut,cut);
 const all=stamps.slice(1);
 function report(from,to){
  const within=x=>x.at>=from&&x.at<to;
  const tx=all.filter(within),rx=frames.filter(within);
  const ack=receipts.filter(within).map(x=>x.ms),age=rx.map(x=>x.age);
  const gaps=rx.map((x,i)=>i?x.at-rx[i-1].at:x.at-from);
  const bits=tx.reduce((n,s)=>n+s.bytes*8,0);
  const seconds=(to-from)/1000;
  return {
   fps:round1(rx.length/seconds),txFps:round1(tx.length/seconds),
   mbps:round(bits/seconds/10000)/100,
   age50:percentile(age,.5),age95:percentile(age,.95),ageMax:percentile(age,1),
   ack50:percentile(ack,.5),ack95:percentile(ack,.95),
   queue95:percentile(tx.map(s=>s.queued),.95),
   gapMax:round1(max(to-(rx.at(-1)?.at??from),0,...gaps)),
   repairRequests:requests.filter(t=>t>=from&&t<to).length,
   keyFrames:tx.filter(x=>x.key).length,
   rx:rx.length,tx:tx.length
  }
 }
 const totals=report(0,end);
 const motionTime=idle?seconds/5*2.4:seconds;
 const detail={
  ...totals,
  motionFps:round1(frames.filter(f=>f.moving&&f.at<end).length/motionTime),
  lostAtRelay:lost.length,suppressed:attempts.length-all.length,
  last5fps:report(end-5000,end).fps,changes,
  seconds:Array.from({length:seconds},(_,i)=>report(i*1000,i*1000+1000))
 };
 sender.close();guest.close();
 return detail
}
const results={};
for(const [name,settings] of Object.entries(cases)){
 if(process.argv[3]&&!process.argv[3].startsWith('--')&&name!==process.argv[3])continue;
 results[name]=scenario(settings)
}
assert(Object.keys(results).length>0,'unknown scenario');
if(process.argv.includes('--json'))console.log(JSON.stringify(results,null,2));
else console.table(Object.fromEntries(Object.entries(results).map(([key,value])=>[key,
 Object.fromEntries(['fps','motionFps','mbps','age50','age95','ack50','ack95','gapMax','repairRequests','keyFrames','last5fps'].map(k=>[k,value[k]]))
])));
