// Phone and its real JS bridge, with a deterministic Android endpoint.
// No camera, network, timers, or hardware performance claims.
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';

let now=1000,serial=0;
const timers=new Map(),frames=new Map(),saved=new Map(),input={};
const commands=[],signals=[],active=[],camera=[],budgets=[],notices=[];
const events=new EventTarget();
if(!globalThis.crypto)globalThis.crypto=webcrypto;
Object.defineProperty(globalThis,'performance',{value:{now:()=>now}});
Object.assign(globalThis,{
 window:globalThis,innerWidth:1000,innerHeight:500,
 CanvasRenderingContext2D:class {},
 document:{hidden:false,querySelectorAll:()=>[],addEventListener:(k,f)=>input[k]=f},
 localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)},
 addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),
 getComputedStyle:()=>({borderTopLeftRadius:'12px'}),
 requestAnimationFrame(fn){frames.set(++serial,fn);return serial},
 cancelAnimationFrame(id){frames.delete(id)},
 setTimeout(fn,ms){timers.set(++serial,{fn,ms});return serial},
 clearTimeout(id){timers.delete(id)},
 setInterval(fn,ms){timers.set(++serial,{fn,ms});return serial},
 clearInterval(id){timers.delete(id)},
 Duo:{
  hasRtc:()=>true,
  rtc(id,op,json){commands.push({id,op,data:JSON.parse(json)})},
  cameraActive:on=>camera.push(on),cameraBudget:n=>budgets.push(n),callActive:on=>active.push(on)
 }
});
const {Phone}=await import('../web/calls/phone.js');
const {nativeSupported}=await import('../web/calls/android-rtc.js');
const {listenLevels,volume}=await import('../web/calls/volume.js');
const rect=(left,top,width,height)=>Object.assign(new EventTarget(),{
 getBoundingClientRect:()=>({left,top,width,height,right:left+width,bottom:top+height})});
const room={code:'123456',phase:'lobby',seat:0,players:[{online:true},{online:true,name:'B'}]};
const phone=Object.assign(Object.create(Phone.prototype),{
 room:()=>room,notice:t=>notices.push(t),mix(){},
 link:{iceServers:[{urls:'stun:192.0.2.1:3478'}],send(kind,message){
  assert.equal(kind,'call');signals.push(structuredClone(message));return true
 }},
 view:{draw(){},update(){},move:new EventTarget(),corner:{textContent:'00:05'},
  me:rect(260,90,100,60),stage:rect(100,50,300,200),shell:rect(100,50,300,200)}
});
const last=op=>commands.findLast(c=>c.op===op)?.data;
const count=op=>commands.filter(c=>c.op===op).length;
const emit=(op,data={})=>window.__duoRtc(phone.s.id,op,data);
const receive=(op,data={})=>phone.event({id:phone.s.id,op,data});
function frame(){
 const work=[...frames.values()];frames.clear();for(const fn of work)fn(now)
}
function clean(){
 assert.equal(phone.s,null);
 assert.equal(window.__duoRtc,undefined);
 assert.equal(frames.size,0);assert.equal(timers.size,0)
}
async function start(caller){
 const before=count('start');
 if(caller)phone.open();
 else{
  const prior=count('permit');
  await phone.event({id:'0123456789abcdef',op:'invite',data:{video:true}});
  assert.equal(count('permit'),prior);
  phone.action('video')
 }
 assert.equal(last('permit').arrival,false);
 assert.equal(count('start'),before);
 emit('permitted');await Promise.resolve();
 assert.equal(signals.at(-1).op,caller?'invite':'accept');
 if(caller){
  assert.equal(count('start'),before);
  await receive('accept',{video:true})
 }
 assert.equal(count('start'),before+1);
 assert.equal(last('start').caller,caller);
 assert.deepEqual(last('start').ice,phone.link.iceServers);
 assert.equal(last('start').options.stats,false);
 assert.equal(active.at(-1),true);
 emit('connected');assert.equal(phone.s.connected,true);
 assert.equal(timers.has(phone.s.android.deadline),false)
}

Duo.hasRtc=()=>{throw Error('unavailable')};assert.equal(nativeSupported(),false);
Duo.hasRtc=()=>true;assert.equal(nativeSupported(),true);
// Permission rejection or manual close must not send a delayed invitation.
phone.open();emit('denied');await Promise.resolve();
clean();assert.match(notices.at(-1),/权限/);
phone.open();const pending=window.__duoRtc,pendingId=phone.s.id;
phone.action('end');pending(pendingId,'permitted');await Promise.resolve();
clean();assert.equal(count('start'),0);assert(!signals.some(m=>m.op==='invite'));
room.players[1].online=true;phone.open();room.players[1].online=false;
emit('permitted');await Promise.resolve();clean();room.players[1].online=true;

// A grant belongs to the original room even when both peers are online.
phone.open();room.code='654321';
emit('permitted');await Promise.resolve();clean();
assert(!signals.some(m=>m.op==='invite'));room.code='123456';

phone.perfActive=true;
await start(true);
assert.equal(last('configure').stats,true);
const old=window.__duoRtc,id=phone.s.id;
const ice={candidate:'example'};
emit('offer',{sdp:'example'});assert.equal(signals.at(-1).op,'offer');
await receive('offer',{sdp:'unexpected'});assert.equal(count('offer'),0);
await receive('answer',{sdp:'remote'});assert.deepEqual(last('answer'),{sdp:'remote'});
await receive('ice',ice);assert.deepEqual(last('ice'),ice);
window.__duoRtc('unrelated','failure');
assert.equal(count('transfer'),0);
emit('picture');frame();
assert.equal(last('position').remote,true);assert.equal(last('position').local,true);
assert.equal(last('position').mx,.16);assert.equal(last('position').w,.3);
const positions=count('position');
events.dispatchEvent(new Event('resize'));frame();assert.equal(count('position'),positions);
// The Android renderer reports first picture once, not on every remote unmute.
await receive('mode',{video:false});frame();assert.equal(last('position').remote,false);
emit('picture');frame();assert.equal(phone.s.picture,false);
await receive('mode',{video:true});frame();assert.equal(last('position').remote,true);
phone.action('tier5');assert.equal(last('configure').height,1080);
emit('camera',{height:1080,fps:60});assert.equal(budgets.at(-1),60);
// Only an explicit supported front-camera selection may request the
// extra codec pair. It must never become a saved quality preference.
const originalSettings=[...saved];
phone.action('tier6');assert.equal(last('configure').motion,false);
const frontCamera={video:true,front:true,height:720,motionOffered:true};
emit('camera',frontCamera);
phone.action('tier6');frame();
assert.equal(last('configure').motion,true);assert.equal(last('configure').height,720);
assert.equal(last('position').layer,false);
emit('camera',{...frontCamera,motionRequested:true,motionActive:true});frame();
assert.equal(last('position').layer,true);assert.match(phone.s.android.describe(),/高速前摄/);
emit('camera',{...frontCamera,motionRequested:true,motionActive:false});frame();
assert.equal(last('configure').motion,false);assert.equal(last('position').layer,false);
assert.equal(phone.s.tier,4);assert.equal(phone.s.fastMotion,false);
assert.match(notices.at(-1),/普通前摄/);
phone.action('tier6');assert.equal(last('configure').motion,true);
assert.deepEqual([...saved],originalSettings);
phone.action('flip');assert.equal(last('configure').front,false);
assert.equal(last('configure').motion,false);
emit('camera',{...frontCamera,motionRequested:true,motionActive:true});frame();
assert.equal(phone.s.motionOffered,false);assert.equal(last('position').layer,false);
phone.action('camera');assert.equal(last('configure').video,false);
phone.action('camera');assert.equal(last('configure').video,true);

// Android may deny resume. Invalidate the attempted settings before a fast retry.
emit('blocked');assert.equal(camera.at(-1),false);
assert.equal(last('configure').video,false);assert.equal(signals.at(-1).data.video,false);
const prior=count('configure');
phone.action('camera');assert.equal(count('configure'),prior+1);
assert.equal(last('configure').video,true);assert.equal(camera.at(-1),true);

listenLevels(k=>{if(k==='call')phone.playback()});
const level=(k,n)=>input.input({target:{dataset:{level:k},valueAsNumber:n}});
level('call',47);assert.equal(last('configure').volume,.47*.94*1.06);
const changed=count('configure');
level('video',78);level('game',65);phone.playback();
assert.equal(count('configure'),changed);assert.equal(volume('call'),.47);
phone.action('mic');assert.equal(last('configure').mute,true);
phone.action('listen');assert.equal(last('configure').volume,0);
phone.action('listen');assert.equal(last('configure').volume,.47*.94*1.06);
assert.equal(volume('video'),.78);
emit('stats',{cTxFps:59.8,cRxFps:58,cTxHw:2,cRxHw:2,cRtt:70,cTxW:1920,cTxH:1080,
 cSrcFps:56.8,cViewFps:48,cLimit:2,cCamFps:-1,cIce:2,cUnknown:1,cTxKbps:1e12,host:'private',bAppVol:100});
const metrics=phone.perfSample();
assert.equal(metrics.cTxFps,59.8);assert.equal(metrics.cRxFps,58);
for(const k of ['cUnknown','host','cCamFps','cTxKbps','bAppVol'])assert(!(k in metrics));
phone.action('expand');phone.action('more');
assert.match(phone.s.videoPath,/1080p.*硬件.*60 帧/);
assert.match(phone.s.videoPath,/采集 57 帧.*中继.*往返 70 ms.*带宽受限/);
assert(!phone.s.videoPath.includes('显示') || phone.s.picture);
emit('stats',{cViewMax:432,cViewP95:35,cFreezeN:1,cNackN:2});
now+=1000;
emit('stats',{cViewMax:41,cViewP95:34,cFreezeN:0,cNackN:4});
const gap=phone.perfSample();
assert.equal(gap.cViewMax,432);assert.equal(gap.cViewP95,34);
assert.equal(gap.cFreezeN,1);assert.equal(gap.cNackN,6);
emit('stats',{cViewMax:37,cFreezeN:0});
assert.equal(phone.perfSample().cViewMax,37);
emit('stats',{cViewMax:740});
phone.perfActive=false;assert.equal(last('configure').stats,false);
emit('stats',{cTxFps:27});assert.deepEqual(phone.perfSample(),{});
phone.perfActive=true;assert.equal(phone.perfSample().cTxFps,undefined);
emit('stats',{cTxFps:51,cIce:1});assert.match(phone.s.android.describe(),/直连/);
now+=4001;assert.equal(phone.perfSample().cTxFps,undefined);
assert.equal(phone.s.android.describe(),'正在更新通话数据…');
phone.perfActive=false;
emit('senderRate',{fps:30});assert.equal(budgets.at(-1),30);
emit('senderRate',{fps:90});assert.equal(budgets.at(-1),30);
emit('senderRate',{fps:60});assert.equal(budgets.at(-1),60);
emit('limited');assert(phone.congested);assert(!phone.urgent);
assert.deepEqual(phone.perfSample(),{});
now+=2200;assert(!phone.congested);
phone.perfActive=true;
emit('pressure');assert(phone.urgent);now+=2200;assert(!phone.urgent);
phone.action('end');clean();assert.equal(active.at(-1),false);

// A prior call's callback must not connect, emit a signal, or tear down this one.
await start(false);
assert.equal(last('start').options.height,1080);
assert.equal(last('start').options.motion,false);
const n=signals.length;
old(id,'failure');old(id,'ice',ice);old(id,'denied');
assert.equal(signals.length,n);assert(phone.ready);
await receive('offer',{sdp:'offer'});assert.equal(last('offer').sdp,'offer');
emit('answer',{sdp:'answer'});assert.equal(signals.at(-1).op,'answer');
let transfers=0;
phone.webRelay=s=>{assert.equal(s,phone.s);assert.equal(s.android,null);transfers++};
const fallbackCount=()=>signals.filter(m=>m.op==='fallback').length;
emit('failure');emit('failure');await receive('fallback');
assert.equal(fallbackCount(),1);assert.equal(count('transfer'),1);
assert.equal(transfers,0);assert.deepEqual(phone.perfSample(),{});
const cb=window.__duoRtc,token=phone.s.id;
emit('connected');assert.equal(phone.s.connected,false);
emit('transferred');cb(token,'transferred');assert.equal(transfers,1);
assert.equal(window.__duoRtc,undefined);
phone.s.camera=null; // webRelay stub does not acquire a replacement track
phone.finish();clean();

// Remote fallback must not echo, leak camera access or wait indefinitely.
await start(true);await receive('fallback');
assert.equal(fallbackCount(),1);assert.equal(count('transfer'),2);
const timeout=timers.get(phone.s.android.deadline);
timeout.fn();clean();assert.equal(transfers,1);
assert.match(notices.at(-1),/切换/);
// A hot start must use its final limits in the first Camera2 request.
// A subsequent call must sample afresh even inside the polling interval.
phone.perfActive=false;
let hot=true,reads=0;
Duo.powerLimited=()=>{reads++;return hot};
const configured=count('configure');
await start(false);
assert.equal(last('start').options.hot,true);
assert.equal(count('configure'),configured);
assert.equal(reads,1);
hot=false;now+=2999;phone.tune(phone.s);
assert.equal(reads,1);assert.equal(count('configure'),configured);
now++;phone.tune(phone.s);
assert.equal(reads,2);assert.equal(last('configure').hot,false);
assert.equal(count('configure'),configured+1);
phone.action('end');clean();
hot=true;await start(true);
assert.equal(last('start').options.hot,true);assert.equal(reads,3);
assert.equal(count('configure'),configured+1);
phone.action('end');clean();
console.log('Android RTC bridge: permission, room switch, signalling, placement, camera resume, local volume, opt-out, late events and transfer passed');
