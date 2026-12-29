import assert from 'node:assert/strict';
import {RoomTime,Follower,media,project,publish} from '../web/cinema-sync.js';

// Deterministic model of the two independent players. Checks actual simulated
// playhead distances, not the follower's own estimate of the distance.
const epoch=1_800_000_000_000;
const vod={
 id:'vod:BV123456789A:22:0',live:false,room:0,bvid:'BV123456789A',aid:21,cid:22,ep:0,
 play:true,running:true,ready:true,speed:1,duration:300000,ms:10000
};
const live={...vod,id:'live:99',live:true,room:99,bvid:'',aid:0,cid:0,ms:0,duration:-1};
const percentile=(a,p)=>Math.round([...a].sort((x,y)=>x-y)[Math.ceil(a.length*p/100)-1]);

function units(){
 const clip={...vod,id:'xhs:abcdef1234567890abcdef12',bvid:'',aid:0,cid:0};
 assert(media(clip)&&media({...clip,id:'hg:123456:1004:453945'}));
 for(const bad of [{id:'xhs:short'},{id:clip.id+'?token=invalid'},{id:'hg:6:0:4'},{id:'hg:6:1001:xyz'},
                  {cached:true},{live:true},{aid:3},{bvid:vod.bvid},{ep:4},{room:2}])assert(!media({...clip,...bad}));
 const c=new RoomTime();
 assert.equal(c.at(1),null);
 for(const [s,e,v] of [[0,2600,epoch],[12,7,epoch],[0,15,undefined],[0,14,0]])c.probe(s,e,v);
 assert.equal(c.at(50),null);
 for(const t of [0,3000,6000])c.probe(t,t+20,epoch+t+10);
 c.probe(9000,10100,epoch+10000); // one heavily asymmetric delayed probe
 assert.equal(c.at(12000),epoch+12000);
 c.probe(60000,60040,epoch+60023);
 assert.equal(c.at(60041),epoch+60044);
 c.reset();assert.equal(c.at(120000),null);

 assert(media(vod));assert(media(live));
 for(const bad of [{id:'https://example.org'},{ms:-1},{ms:1.1},{play:1},{speed:0},{speed:NaN},{speed:6}])
  assert(!media({...vod,...bad}));
 const initial={...vod,at:100,speed:1.5};
 assert.equal(project(initial,50),vod.ms);
 assert.equal(project(initial,300),vod.ms+300);
 assert.equal(project({...initial,duration:10200},300),10200);
 assert.equal(project({...initial,running:false},300),vod.ms);
 assert.equal(project({...live,at:100},300),0);
 assert(!publish(initial,{...initial,ms:10300},300));
 for(const x of [{speed:1},{play:false},{running:false},{ready:false},{ms:60000}])
  assert(publish(initial,{...initial,ms:10300,...x},300));
 assert(publish(initial,{...initial,ms:11500},1100));

 // In a live session the player reports no relative position. A real
 // program-clock jump should cross the wire on the next native sample.
 const program={...live,epoch,at:0};
 assert(!publish(program,{...program,epoch:epoch+115},115));
 assert(publish(program,{...program,epoch:epoch+650},115));
 assert(publish(program,live,115));
 assert(!publish({...live,at:0},live,115));
 const paused={...vod,running:false,play:false};
 assert(publish({...paused,at:0},{...paused,ms:paused.ms+150},115));
 assert(!publish({...paused,at:0},{...paused,ms:paused.ms+50},115));
 const scrub=new Follower();
 for(const [time,position] of [[100,22000],[215,22150]]){
  scrub.receive({...paused,ms:position},time,null,0);
  assert.equal(scrub.adjust({...paused,ms:position-150},time).ms,position)
 }
 const trim=new Follower();
 trim.receive(vod,0,null,0);
 assert.equal(trim.adjust({...vod,ms:9600},0).ms,10000);
 assert.equal(trim.adjust({...vod,ms:10320},400),null,'let the seek complete');
 assert.deepEqual(trim.adjust({...vod,ms:10620},700),{id:vod.id,ms:-1,play:true,speed:1.032});
 assert.equal(trim.adjust({...vod,ms:10980,speed:1.032},1000).speed,1);
 trim.receive({...vod,ms:14000},4000,null,0);
 assert.equal(trim.adjust({...vod,ms:13920},4000),null,'normal thresholds after settling');
 const cached={...vod,cached:true};
 assert(publish({...vod,at:0},{...cached,ms:10340},340));
 assert(!publish({...vod,at:0},{...vod,ms:10340},340));
 for(const [host,peer,both] of [[cached,cached,true],[vod,cached,false],[cached,vod,false]]){
  const pair=new Follower();
  assert(pair.receive(host,200,null,0));
  assert.equal(pair.adjust(peer,200),null);
  const fix=pair.adjust({...peer,ms:10020},310);
  assert.equal(!!fix,both);
  if(both)assert(fix.speed>1&&fix.ms===-1);
  const jump=pair.adjust(peer,600);
  assert.equal(jump?.ms>=0,both)
 }
 const f=new Follower();
 assert(!f.receive({...vod,when:epoch-4300},200,epoch,0));
 assert(!f.receive({...vod,when:epoch+4300},200,epoch,0));
 assert(f.receive(vod,200,null,68)); // both clocks still probing
 assert.equal(project(f.ref,200),10068);
 assert.equal(f.adjust({...vod,ready:false},200),null);
 assert.equal(f.adjust(live,200),null);
 assert.equal(f.adjust(vod,3300),null); // expired
 f.reset();assert.equal(f.adjust(vod,3301),null);
 // A VOD player can still want to play despite losing audio focus. If
 // the host has stopped advancing, the guest should wait for playback.
 assert(f.receive({...vod,running:false},3500,epoch,0));
 assert.equal(f.adjust(vod,3500)?.play,false);
 // Without timestamps, live relays only the desired play/pause state.
 assert(f.receive(live,4000,epoch,60));
 assert.deepEqual(f.adjust({...live,play:false,running:false},4000),{id:live.id,ms:-1,speed:1,play:true});
 assert.equal(f.drift,null);
 assert(f.receive({...live,play:false,running:false},4200,epoch,60));
 assert.deepEqual(f.adjust(live,4200),{id:live.id,ms:-1,speed:1,play:false});
 assert.equal(f.drift,null);
 const stream={...live,epoch,when:epoch+1000,at:5000,reserve:4000};
 assert(f.receive(stream,5000,epoch+1060,0));
 const scene=(delta,extra={})=>({...stream,epoch:epoch+60-delta,...extra});
 assert.equal(f.adjust(scene(3),5100),null);
 assert.equal(f.drift,3);
 assert.deepEqual(f.adjust(scene(700),5100),{id:live.id,play:true,ms:-1,speed:1.04});
 assert.equal(f.adjust(scene(600,{reserve:1300}),5400),null);
 assert.deepEqual(f.adjust(scene(-500),5500),{id:live.id,play:true,ms:-1,speed:.97});
 assert.equal(f.adjust(scene(-500,{epoch:0,speed:.97}),5900)?.speed,1);
 assert.equal(f.drift,null);
 assert.equal(f.adjust(scene(40000),6200),null);
 assert.equal(f.drift,null);
 assert.equal(f.adjust(scene(15,{speed:1.04}),6300)?.speed,1);
 assert.equal(f.adjust(scene(500,{id:"live:98",room:98}),6700),null);
}

// Do not snap to a nearby GOP because one progress report arrived late.
// Persistent 300 ms slips used to require several seconds of speed trim.
for(const cached of [true,false]){
 const f=new Follower(),v={...vod,cached};
 assert(f.receive(v,0,null,0));assert.equal(f.adjust(v,0),null);
 const tick=(t,lag)=>{
  assert(f.receive({...v,ms:v.ms+t},t,null,0));
  return f.adjust({...v,ms:v.ms+t-lag},t)
 };
 assert.equal(tick(100,300)?.ms,-1);
 assert.ok(!(tick(215,300)?.ms>=0));
 const fix=tick(cached?330:445,300);
 assert.equal(fix?.ms,v.ms+(cached?330:445));
 for(let t=600;t<3200;t+=115)assert.ok(!(tick(t,300)?.ms>=0));
}
// [uplink base, downlink base, jitter] in milliseconds. Probe responses and
// playback controls use distinct samples. Keep arrival order as in WebSocket.
const wifi=[10,9,5],cell=[47,30,18];
const profiles=[
 ['Wi-Fi / Wi-Fi',wifi,[13,12,6],0],
 ['Wi-Fi / mobile',wifi,cell,0],
 ['mobile / Wi-Fi',cell,wifi,0],
 ['jitter + stalls',[22,20,24],[86,46,53],390]
];
function simulate([label,h,g,spike],wallSkew=50*60000,events=true,cached=false){
 const f=new Follower(),clock=[new RoomTime(),new RoomTime()];
 const source={...vod,cached},guest={...vod,cached},queue=new Map(),rtt=[[],[]];
 const steady=[],all=[],transit=[],bias=[],actions=[];
 let seed=0x8d01ef27;
 const draw=n=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)>>>8)%(n+1);
 const timer=[t=>18123+t*1.000020,t=>324569+t*.999970];
 const wall=[t=>epoch+t+wallSkew,t=>epoch+t-wallSkew];
 const stamp=(side,t,ms)=>timer[side](t+ms)-(wall[side](t+ms)-wall[side](t));
 let first=0,last=null,sample=null,release=0,order=0,packet=0,open=true;
 const schedule=(at,fn)=>{if(!queue.has(at))queue.set(at,[]);queue.get(at).push(fn)};
 const probe=(side,t,[up,down,jitter])=>{
  const to=up+draw(jitter),back=down+draw(jitter)+(spike&&draw(7)===0?spike:0);
  rtt[side].push(to+back);
  schedule(t+to+back,()=>clock[side].probe(timer[side](t),timer[side](t+to+back),epoch+t+to))
 };
 // Model 7 and 9 ms native-to-WebView sample delivery, 6 ms for the return
 // command and 82 ms of decoding before a seek becomes visible. The player
 // polls every 115 ms. These are explicit inputs, not real device timings.
 const adjust=t=>{
  const now=timer[1](t);
  if(!open||!sample||now-sample.at>=250)return;
  const fix=f.adjust({...sample,ms:project(sample,now)},now);
  if(!fix)return;
  schedule(t+6,()=>{
   if(!open)return;
   guest.play=fix.play;guest.speed=fix.speed;
   if(fix.ms>=0){guest.ms=fix.ms;release=Math.max(release,t+6+82)}
   actions.push({time:t+6,...fix})
  })
 };
 const send=t=>{
  const ms=7,at=stamp(0,t,ms);
  const state={...source,ms:Math.round(source.ms)};
  if(!publish(last,state,at))return;
  last={...state,at};
  const delay=ms+h[0]+draw(h[2])+g[1]+draw(g[2])+(++packet%11===0?spike:0);
  const arrive=Math.max(t+delay,order+1);
  const msg={...state,when:clock[0].at(at)};
  order=arrive;
  schedule(arrive,()=>{
   if(!open||t<first)return;
   const now=timer[1](arrive),serverNow=clock[1].at(now);
   const fallback=(percentile(rtt[0],50)+percentile(rtt[1],50))/2;
   if(!f.receive(msg,now,serverNow,fallback))return;
   transit.push(arrive-t);
   if(serverNow!==null&&msg.when!==null)bias.push(Math.abs(serverNow-msg.when-(arrive-t)));
   if(first){
    guest.ms=project(f.ref,now);release=arrive+420;first=0
   }
   adjust(arrive)
  })
 };
 // One UI-thread turn after a playback, seek or buffer transition.
 // Coalesce only within 40 ms of the previous sample, as on Android.
 const edges=new Set([5050,7080,10130,15500,18830,20100,21500,45500,46200,47000]);
 let lastSample=-115,next=0;
 let shortGap,joinGap,longGap,shown=guest.ms;
 for(let t=-7500;t<=60000;t++){
  if(t===47500){ // A fresh invitation is required after dropping the socket.
   open=false;sample=null;last=null;f.reset();clock.forEach(x=>x.reset());
   assert.equal(f.ref,null);
   guest.ms=0
  }
  if(t===51000){open=true;first=t;release=60001;guest.play=true;guest.speed=1}
  if(open&&(t%3000===0||t===-7500)){
   probe(0,t,h);probe(1,t,g)
  }
  if(t>=0){
   if(t===5050)source.play=false;
   if(t===7080)source.play=true;
   if(t===10130)source.ms+=27000;
   if(t===15500)source.speed=1.5;
   if(t===18830)source.speed=1;
   if(t===20100)source.ready=false;
   if(t===21500)source.ready=true;
   if(t===26000)release=t+950;
   if(t===32100)release=t+470;
   if(t===45500)source.play=false;
   if(t===46200)source.ms=22000;
   if(t===47000)source.play=true;
   source.running=source.play&&source.ready;
   guest.ready=t>=release;guest.running=guest.ready&&guest.play;
   if(events&&edges.has(t))next=Math.min(next,Math.max(t+1,lastSample+40));
   if(t===next){
    if(open)send(t);
    lastSample=t;next=t+115
   }
   if(open&&!first&&t%115===39){
    const local={...guest,ms:Math.round(guest.ms),at:stamp(1,t,9)};
    schedule(t+9,()=>{if(open){sample=local;adjust(t+9)}})
   }
  }
  for(const fn of queue.get(t)||[])fn();queue.delete(t);
  if(t<0)continue;
  guest.ready=t>=release;
  if(guest.ready)shown=guest.ms;
  const gap=Math.abs(source.ms-shown);
  if(t%10===0&&open){
   all.push(gap);
   if(t<5000||t>=12000&&t<15000||t>=23400&&t<25700||t>=54000)steady.push(gap)
  }
  if(t>=26950&&longGap==null&&guest.ready&&gap<=150)longGap=t-26950;
  if(t>=32570&&t<45500&&shortGap==null&&guest.ready&&gap<=150)shortGap=t-32570;
  if(t>=51000&&joinGap==null&&guest.ready&&gap<=150)joinGap=t-51000;
  if(source.running)source.ms+=source.speed;
  if(open&&t>=release&&guest.play)guest.ms+=guest.speed
 }
 const elapsed=(start,match)=>actions.find(a=>a.time>=start&&match(a)).time-start;
 // ControlP95 is the sample-to-arrival delay. Pause/resume and scrubs are
 // measured to command execution (not decoder completion). Steady intervals
 // omit changes. AllP95 includes buffering, scrubs and startup, excluding the
 // disconnected interval. Gaps measure time back to <=150 ms of the host
 // after the 950 / 470 ms stalls and the new session start, respectively.
 const result={
  label,rttP50:rtt.map(v=>percentile(v,50)).join('/'),
  controlP95:percentile(transit,95),clockP95:percentile(bias,95),
  steadyP95:percentile(steady,95),allP95:percentile(all,95),
  pause:elapsed(5050,x=>!x.play),resume:elapsed(7080,x=>x.play),
  scrub:elapsed(10130,x=>x.ms>=0),pausedScrub:elapsed(46200,x=>!x.play&&x.ms===22000),
  longGap,shortGap,joinGap,seeks:actions.filter(a=>a.ms>=0).length
 };
 assert(result.steadyP95<=175,label+' failed to converge');
 assert(result.allP95<370,label+' drift persisted across state changes');
 assert(result.pause<900&&result.resume<900&&result.scrub<900&&result.pausedScrub<900);
 assert(longGap<1500&&shortGap<1500&&joinGap<2600);
 assert(result.seeks<18,label+' excessive seeking');
 return result
}
units();
const results=profiles.map(p=>simulate(p));
for(const [i,p] of profiles.entries())assert.deepEqual(simulate(p,0),results[i]);
console.log('Simulated milliseconds. Guest gap measured against actual modeled host playhead. Clock skew ±50 min.');
console.table(results);
const timerOnly=profiles.map(p=>simulate(p,50*60000,false));
console.log('Simulated command latency in ms, scheduled sampling vs event-assisted');
console.table(results.map((result,i)=>({
 profile:result.label,
 pause:[timerOnly[i].pause,result.pause].join(' / '),
 scrub:[timerOnly[i].scrub,result.scrub].join(' / '),
 resume:[timerOnly[i].resume,result.resume].join(' / ')
})));
// A/B: hold decode delays, network distribution and artificial stalls equal.
// This measures controller response, not the speed of a particular device.
const cached=profiles.map(p=>simulate(p,50*60000,true,true));
console.log('Simulated two cached copies with the same forced stalls and decoder timings');
console.table(cached);
for(const [i,trial] of cached.entries()){
 // Both runs include the exact same forced 82 ms decoder recovery and
 // 950/470 ms stalls. Enforce tight absolute bounds on both controllers.
 assert(results[i].steadyP95<=65 && results[i].allP95<=150);
 assert(trial.steadyP95<=45 && trial.steadyP95<results[i].steadyP95);
 assert(trial.allP95<=results[i].allP95 && trial.allP95<=140);
 assert.equal(trial.controlP95,results[i].controlP95);
}

// Exercise both ends of the actual protocol without Android or a network.
// Simulate the DOM, native callbacks, clock and packet delivery.
async function sessionRecovery(){
 let t=1000,frames=0,requests=0;
 globalThis.window={};
 globalThis.CanvasRenderingContext2D=class {};
 globalThis.performance={now:()=>t};
 const {Cinema}=await import('../web/cinema.js');
 const seat=host=>Object.assign(Object.create(Cinema.prototype),{
  host,xt:false,active:true,mode:'browse',link:{ping:70,probe(){},pingAt:0},clock:{offset:0,at:()=>null},
  status(s){this.caption=s},hint:{hidden:true,lastElementChild:{}},ack:'',uploaded:'',shown:'',bytes:new Uint8Array(16),flying:new Map(),
  nextPictureRequest:0,image:{removeAttribute(){}},spinner:{},follow:new Follower(),
  room:()=>null,expand(){},openAfter:0
 });
 const host=seat(true),guest=seat(false);
 host.link.ws={readyState:1,bufferedAmount:0,send(b){
  frames++;guest.frame(b.buffer);guest.image.onload()
 }};
 host.data=(kind,v)=>{guest.incoming({kind,...v});return true};
 guest.data=(kind,v)=>{
  if(kind==='sync'&&++requests===1)return false; // still congested
  host.incoming({kind,...v});return true
 };
 const page=Buffer.from('ffd8ffe000ffd9','hex').toString('base64');
 host.upload(page);
 const picture=guest.shown;
 assert(picture&&picture===host.ack);
 t+=5500;guest.heartbeat();
 assert(!guest.image.hidden&&!guest.hint.hidden);assert.equal(requests,1);
 assert.match(guest.hint.lastElementChild.textContent,/传输延迟/);
 guest.heartbeat();guest.heartbeat();
 assert.equal(requests,1,'do not flood the relay with retries');
 t+=1900;guest.heartbeat();host.upload(page);
 assert(guest.hint.hidden);assert.equal(requests,2);assert.equal(frames,2);
 assert(!guest.image.hidden);assert.equal(guest.shown,picture);
 for(let i=0;i<10;i++){
  t+=1900;host.refreshHost();host.upload(page);guest.heartbeat()
 }
 assert.equal(frames,2,'resume deduplication after the new receipt');
 assert(!guest.image.hidden&&guest.hint.hidden);
 host.stalled=true;host.refreshHost();
 t+=1200;guest.heartbeat();
 assert(!guest.image.hidden&&!guest.hint.hidden);
 assert.match(guest.hint.lastElementChild.textContent,/暂不可用/);
 host.stalled=false;host.refreshHost();assert(guest.hint.hidden);
 // A pending image cannot bring a private screen back after revocation.
 const extra=new Uint8Array(24);extra.set([255,216,0,0,0,255,217],17);
 guest.frame(extra.buffer);const decoded=guest.image.onload;
 guest.frame(extra.slice().buffer);guest.frame(extra.buffer);
 assert.equal(guest.nextFrame.buf,extra.buffer);
 host.protected=true;host.refreshHost();decoded();
 assert(guest.image.hidden&&guest.hint.hidden&&!guest.nextFrame&&!guest.shown);
 assert.match(guest.caption,/隐私/);
 guest.incoming({kind:'hidden'});assert.doesNotMatch(guest.caption,/房主已暂停/);
 host.protected=false;host.hide=true;host.refreshHost();
 assert.equal(guest.caption,'房主已暂停共享');
 t+=6000;guest.heartbeat();host.upload(page);
 assert(guest.image.hidden);assert.equal(requests,2);assert.equal(frames,2);

 // The native player must stay visible during retry. Its replacement
 // arrives while an unnecessary close would still be in progress.
 const calls=[];
 guest.call=op=>{calls.push(op);guest.surface=op==='open'};
 host.hide=false;host.mode='player';host.sample({...vod});
 assert.deepEqual(calls,['open']);
 t+=2000;host.sample({...vod});guest.command('retry');
 t+=35;host.sample({...vod});
 assert.deepEqual(calls,['open','open']);
 assert.equal(requests,3);

 // A voluntarily closed video must not reopen after a missing sample.
 guest.surface=false;guest.receive('returned');
 t+=2500;guest.heartbeat();host.data('loading');host.sample({...vod});
 assert.equal(requests,3);assert.equal(guest.skipped,vod.id);
 assert.deepEqual(calls,['open','open']);
 host.sample({...live});assert.equal(guest.opened,live.id);
 host.hide=true;host.refreshHost();
 assert.deepEqual(calls,['open','open','open','browse']);
 const xt=seat(true),other=seat(false),received=[];
 xt.xt=other.xt=true;
 xt.mode='player';xt.data=(kind,d)=>other.incoming({kind,...d});
 other.data=(kind,d)=>xt.incoming({kind,...d});
 other.call=(op,args)=>received.push([op,args]);
 const note={...vod,id:'xhs:abcdef1234567890abcdef12',bvid:'',cid:0,aid:0};
 other.incoming({kind:'media',...vod});
 assert.equal(received.length,0);
 xt.sample({...note});assert.equal(received[0][1].id,note.id);
 t+=2000;
 xt.sample({...note,id:'hg:123456:1001:1029'});
 assert.equal(received[1][1].id,'hg:123456:1001:1029');
 assert.equal(other.follow.ref.id,'hg:123456:1001:1029');
 other.receive('defer',note.id);assert.equal(other.opened,'hg:123456:1001:1029');
 other.receive('defer',other.opened);assert.equal(other.opened,null);
 const episode={...note,id:'hg:123456:1001:1029'};
 t+=200;xt.sample(episode);assert.equal(received.length,2);
 t+=1700;xt.sample(episode);assert.equal(received.length,3);assert.equal(other.opened,episode.id);
 other.sample({...episode,ready:true});
 t+=180;xt.sample({...episode,id:'hg:123456:1001:1030'});
 assert.equal(other.opened,episode.id,'do not launch on an immediate duplicate navigation burst');
 t+=270;xt.sample({...episode,id:'hg:123456:1001:1031'});
 assert.equal(other.opened,'hg:123456:1001:1031','ready XT guest can follow a new episode inside 1.55 s');
 const blocked={...episode,id:other.opened};
 for(let j=0;j<3;j++){
  assert.equal(other.opened,blocked.id);
  other.receive('defer',blocked.id);other.incoming({kind:'loading'});
  t+=1700;xt.sample({...blocked})
 }
 assert.equal(other.skipped,blocked.id);
 const total=received.length;
 t+=2200;xt.sample({...blocked});assert.equal(received.length,total);
 other.command('menu');t+=200;xt.sample({...blocked});
 assert.equal(received.length,total+1);assert.equal(other.opened,blocked.id);
 other.receive('returned');assert.equal(other.skipped,blocked.id);
 t+=2500;xt.sample({...blocked});assert.equal(received.length,total+1);
 other.command('menu');t+=200;xt.sample({...blocked});
 assert.equal(received.length,total+2);assert.equal(other.opened,blocked.id)

}
const realClock=globalThis.performance;
try{await sessionRecovery()}
finally{
 globalThis.performance=realClock;
 delete globalThis.window;
 delete globalThis.CanvasRenderingContext2D
}
