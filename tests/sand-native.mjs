// No Android runtime needed. Exercise the production mount and room packet
// paths with a mock native bridge, viewport and draggable video-call tile.
import assert from 'node:assert/strict';
import {validate} from '../server/diagnostics.mjs';

globalThis.window=globalThis;
globalThis.innerWidth=400;
globalThis.innerHeight=800;
globalThis.CanvasRenderingContext2D=class {};
const events=[],queue=[],observed=new Set();
window.addEventListener=window.removeEventListener=()=>{};
window.requestAnimationFrame=fn=>queue.push(fn);
window.cancelAnimationFrame=id=>{if(id)queue[id-1]=null};
window.MutationObserver=window.ResizeObserver=class {
 constructor(fn){this.fn=fn}
 observe(){observed.add(this)}
 disconnect(){observed.delete(this)}
};
function relayout(){
 for(const observer of observed)observer.fn();
 for(const fn of queue.splice(0))fn?.()
}
const rect=(left,top,right,bottom)=>({left,top,right,bottom});
const shell={getBoundingClientRect:()=>rect(20,170,100,240)};
const call={
 hidden:true,mini:true,classList:{contains:k=>k==='cw-mini'&&call.mini},
 querySelector:()=>shell,getBoundingClientRect:()=>rect(0,0,400,800)
};
let status,rootClass='',onVisibility;
globalThis.document={
 getElementById:s=>s==='duocall'?call:null,querySelector:()=>null,hidden:false,
 addEventListener(name,fn){if(name==='visibilitychange')onVisibility=fn},
 removeEventListener(name,fn){if(name==='visibilitychange'&&fn===onVisibility)onVisibility=null},
 documentElement:{classList:{add(k){rootClass=k},remove(){rootClass=''}}},
 createElement:()=>({dataset:{},setAttribute(){},remove(){},append(c){this.child=c}})
};
const arena={dataset:{},getBoundingClientRect:()=>rect(0,48,400,800)};
const board={parentElement:arena,after(n){status=n}};
const fx={mem:{}},session={g:{id:'sand'},solo:true,fx};
const sent=[],sync=[],acks=[],bounds=[],samples=[],volumes=[];
let counter=-1;
const {mountNativeSand,nativeSandReady}=await import('../web/games/sand-native.js');
const {Spectate}=await import('../web/spectate.js');
assert.equal(nativeSandReady(),false);
window.Duo={
 sandNativeReady:()=>true,
 sandStart(id){assert.equal(arena.dataset.sandToken,id);events.push('start')},
 sandEnd(){events.push('end')},
 sandRect(t,json){bounds.push(JSON.parse(json))},
 sandState(t,held,live,stats){sync.push([held,live]);samples.push(!!(stats&&live))},
 sandDrawRate(t){assert.equal(t,arena.dataset.sandToken);return counter},
 sandVolume(t,pct){assert.equal(t,arena.dataset.sandToken);volumes.push(pct)},
 sandAck(t,id,slow){acks.push([id,slow])}
};
assert.equal(nativeSandReady(),true);
const live=Object.assign(Object.create(Spectate.prototype),{
 link:{hello:true,ws:{bufferedAmount:0},send:()=>true,media:b=>{sent.push(b);return true}},
 ui:{session:()=>session,room:()=>({}),phoneRoom:()=>({}),notice(){},blocked:()=>false},
 phone:{sync(){}},el:{className:'',hidden:true},sid:47,game:'sand',own:true
});
mountNativeSand(board,fx,{endSandShare(){live.end(true)}});
const token=arena.dataset.sandToken;
assert.match(token,/^[a-z0-9]{32}$/);
assert.equal(rootClass,'sand-unity');
assert.equal(samples.at(-1),false);
assert.equal(volumes.at(-1),100);
fx.sand.volume(.42);fx.sand.volume(NaN);
assert.equal(volumes.at(-1),42);
assert.equal(fx.sand.drawRate(),-1);
assert.deepEqual(bounds[0],[0,.06,1,.94,0,0,0,0]);
assert.deepEqual(sync.at(-1),[false,false]);
window.duoSandEvent('stale','rendered');
assert.equal(fx.sand.ready,false);
window.duoSandEvent(token,'rendered');
assert.equal(status.hidden,true);
// A small JPEG-signature fixture only verifies framing. No decode is attempted.
const jpg=btoa('\xff\xd8\x01\x02\xff\xd9');
const frame=(id,t=token)=>window.duoSandFrame(t,id,jpg,360,720,7);
frame(1);
assert.equal(sent.length,0,'must have a willing spectator');
live.event({op:'start',sid:47,game:'sand',vp:1});
assert.deepEqual(sync.at(-1),[false,true]);
assert.equal(samples.at(-1),false);
live.perfActive=true;
assert.equal(samples.at(-1),true);
counter=119;
assert.equal(live.perfSample().gDrawFps,119);
live.perfActive=false;
assert.equal(samples.at(-1),false);
assert.equal(fx.sand.drawRate(),-1);
counter=-1;
live.perfActive=true;
live.perf.start=performance.now()-1000;
frame(2);
assert.deepEqual([...sent[0]],[70,1,0,47,0,0,0,1,255,216,1,2,255,217]);
assert.deepEqual(acks.at(-1),[2,false]);
const data={span:1000,...live.perfSample()};
assert(!('gDrawFps' in data)&&!('gGapMs' in data));
assert(data.gTxFps>0&&data.gW===360&&data.gH===720&&data.gEncodeMs===7);
const room={phase:'lobby',spectate:{sid:47,active:true,game:'sand',seat:0}};
room.p=[0,1].map(seat=>({room,seat,hello:true,ws:{readyState:1}}));
assert.equal(validate(room.p[0],{kind:'watch',ref:47,v:1,build:30,call:null,data},Date.now())?.side,'host');
const sample=Spectate.prototype.perfSample;
for(const other of [{cast:{up:{}}},{viewer:{}}]){
 const measured=sample.call({...other,perf:{sample:()=>({gDrawFps:0,gGapMs:50})}});
 assert.deepEqual(measured,{gDrawFps:0,gGapMs:50});
}
frame(3,'stale');
assert.deepEqual(acks.at(-1),[2,false]);
live.link.ws.bufferedAmount=40000;
frame(4);
assert.deepEqual(acks.at(-1),[4,true]);
assert.equal(sent.length,1);
live.link.ws.bufferedAmount=0;
fx.mem.freeze(true);
frame(5);
assert.deepEqual(sync.at(-1),[true,false]);
assert.equal(sent.length,1);
fx.mem.freeze(false);
frame(6);
assert.equal(sent.length,2);
document.hidden=true;
onVisibility();
frame(7);
assert.equal(sent.length,2,'no background frames');
document.hidden=false;
onVisibility();
window.duoSandFrame(token,8,jpg,360,1002,7);
window.duoSandFrame(token,9,'A'.repeat(140000),360,720,7);
assert.equal(sent.length,2,'reject unsupported geometry or oversized packets');
assert.deepEqual(acks.at(-1),[9,true]);

// The expanded controls occupy the whole WebView. The floating call card is
// a smaller exclusion area which can move without changing its dimensions.
call.hidden=false;
relayout();
assert.equal(bounds.at(-1)[4],.05);
shell.getBoundingClientRect=()=>rect(120,250,200,320);
relayout();
assert.equal(bounds.at(-1)[4],.3);
call.mini=false;
relayout();
assert.deepEqual(bounds.at(-1).slice(4),[0,0,1,1]);
call.hidden=true;
relayout();
assert.deepEqual(bounds.at(-1).slice(4),[0,0,0,0]);
live.end(true);
assert.equal(samples.at(-1),false);
frame(10);
assert.equal(sent.length,2,'consent revoked');
assert.deepEqual(sync.at(-1),[false,false]);
window.duoSandEvent(token,'error');
assert.equal(status.child.dataset.action,'practice/sand');
assert.equal(window.duoSandFrame,undefined);
assert.equal(window.duoSandEvent,undefined);
assert.equal(rootClass,'');
assert.equal(onVisibility,null);
assert.equal(observed.size,0);
assert.equal(arena.dataset.sandToken,undefined);
fx.sand.close();
assert.deepEqual(events,['start','end']);
let fallbackCount=0;
mountNativeSand(board,fx,{sandFallback:(id,reason)=>{assert.equal(reason,31);fallbackCount++}});
document.hidden=true;
window.Duo.sandWindowVisible=()=>true;onVisibility();
assert.equal(sync.at(-1)[0],false);
window.Duo.sandWindowVisible=()=>false;onVisibility();
assert.equal(sync.at(-1)[0],true);
delete window.Duo.sandWindowVisible;document.hidden=false;onVisibility();
assert.equal(status.child.textContent,'进入兼容模式');
status.child.onclick();status.child.onclick();assert.equal(fallbackCount,1);
assert.equal(window.duoSandEvent,undefined);
console.log('Native sand: token, touch bounds, JPEG framing, congestion, pause, revoke, fallback and cleanup OK');

// Hardware surface capture uses the same room, round and frame limits as
// canvas spectating. No JNI, camera or simulated hardware counters here.
const {GameViewer}=await import('../web/spectate-media.js');
const codecs=[],requested=[];
let rendered,dismissed,heard=0;
window.Duo.sandCodec=(t,on)=>{assert.equal(t,arena.dataset.sandToken);codecs.push(on)};
mountNativeSand(board,fx,{sandRendered:t=>rendered=t,sandFallback:t=>dismissed=t});
const unity=fx.sand,key=unity.token;
assert.equal(key,arena.dataset.sandToken);
assert.notEqual(key,token);
unity.suspend(true);fx.mem.freeze(true);
unity.suspend(false);
assert.deepEqual(sync.at(-1),[true,false],'pause states do not cancel one another');
fx.mem.freeze(false);
window.duoSandEvent(key,'rendered');
assert.equal(rendered,key);
assert.equal(codecs.length,0,'no codec before accepting');
live.sid=48;live.own=true;live.game='sand';
live.event({op:'start',sid:48,game:'sand',vp:1});
assert.deepEqual(codecs,[true]);
live.perfActive=true;
const encoded=(id,k=true)=>{
 const prefix=k?'K:':'D:';
 const data=k?[0,0,0,1,103,66,192,31,0,0,0,1,104,201,0,0,0,1,101,201]:[0,0,0,1,65,37];
 window.duoSandFrame(key,id,prefix+btoa(String.fromCharCode(...data)),480,960,9)
};
sent.length=0;
encoded(1);encoded(2,false);
assert.deepEqual([...sent[0].slice(0,16)],[70,3,0,48,0,0,0,1,83,65,86,49,1,224,3,192]);
assert.equal(sent[1][1],4);
const report=live.perfSample();
assert.equal(report.gCodec,1);assert.equal(report.gHw,1);
assert.equal(report.gW,480);assert.equal(report.gH,960);
live.link.ws.bufferedAmount=62000;encoded(3,false);
live.link.ws.bufferedAmount=0;encoded(4,false);
assert.equal(sent.length,2,'a skipped AVC delta must break the reference chain');
assert.deepEqual(codecs,[true,true],'one sync requested');
encoded(5);assert.equal(sent.length,3);
unity.suspend(true);encoded(6);assert.equal(sent.length,3);unity.suspend(false);
fx.sand={native:false,ready:true,share(){},canvas:{width:0,height:0}};
live.sandSwitched();
assert.equal(live.cast.up.seq,3);
encoded(7);assert.equal(sent.length,3,'detached Unity cannot send a frame');
fx.sand=unity;
live.sandSwitched();
assert.equal(live.cast.seq,3);
encoded(8);assert.equal(sent.at(-1)[7],4);
encoded(9,false);assert.equal(sent.at(-1)[7],5);

const decoders=[],painted=[],closed=[];
globalThis.VideoDecoder=class{
 constructor(callbacks){this.callbacks=callbacks;this.decodeQueueSize=0;decoders.push(this)}
 configure(options){this.options=options}
 close(){this.closed=true}
 decode(packet){
  const d=packet.type==='key'&&this.options.codec==='vp8'?320:480;
  this.callbacks.output({timestamp:packet.timestamp,displayWidth:d,displayHeight:2*d,
   close:()=>closed.push(packet.timestamp)})
 }
};
globalThis.EncodedVideoChunk=class{constructor(o){Object.assign(this,o)}};
globalThis.createImageBitmap=async()=>({width:360,height:720,close:()=>closed.push('jpeg')});
const ctx={drawImage:f=>painted.push(f.displayWidth||f.width),clearRect(){}};
const watch=new GameViewer({game:'sand',round:48,ready(){},stall(){},
 sync:n=>requested.push(n),hear:()=>heard++},{getContext:()=>ctx});
watch.receive(sent[0].buffer);
assert.equal(decoders[1].options.codec,'avc1.42c01f');
assert.equal(decoders[1].options.hardwareAcceleration,'prefer-hardware');
assert(decoders[0].closed,'release VP8 while decoding native AVC');
watch.receive(sent[1].buffer);
watch.receive(sent[4].buffer);
assert.deepEqual(painted,[480,480],'reject a delta after a sequence gap');
assert.deepEqual(requested,[1]);
watch.receive(sent[2].buffer);
assert.equal(painted.length,3);
const vp=new Uint8Array(18);
vp.set([70,3,0,48,0,0,0,6,0,0,0,157,1,42,64,1,128,2]);
watch.receive(vp.buffer);
assert.equal(painted.at(-1),320,'classic VP8 after an AVC source');
assert(decoders[1].closed);
assert.equal(decoders[2].options.codec,'vp8');
watch.receive(Uint8Array.from([70,2,0,48,0,0,0,1,86,34,0,0]).buffer);
assert.equal(heard,1);
encoded(10);watch.receive(sent.at(-1).buffer);
assert.equal(painted.at(-1),480);
assert.equal(decoders.at(-1).options.codec,'avc1.42c01f');
decoders.at(-1).callbacks.error();assert.equal(requested.at(-1),1);
encoded(11);watch.receive(sent.at(-1).buffer);
assert.equal(decoders.at(-1).options.hardwareAcceleration,undefined);
decoders.at(-1).callbacks.error();assert.equal(requested.at(-1),0);
// The Android one-shot frame endpoint is local to this WebView. A failed
// fetch must be eligible for one inline retry of the very same frame.
{
 const previous=globalThis.fetch;
 const ticket='a'.repeat(32),nal=Uint8Array.of(0,0,0,1,65,37);
 let calls=0;
 globalThis.fetch=async(path,opt)=>{
  calls++;
  assert.equal(path,'/ui/_duo_frame/'+ticket);
  assert.equal(opt.cache,'no-store');assert.equal(opt.credentials,'omit');
  return {ok:true,arrayBuffer:async()=>nal.buffer}
 };
 assert.equal(window.duoSandFrame.binary,true);
 const binary=(id,t=ticket)=>window.duoSandFrame(key,id,t,480,960,9,'D');
 const before=sent.length;
 await binary(101);
 assert.equal(sent.length,before+1);assert.equal(sent.at(-1)[1],4);
 assert.deepEqual(sent.at(-1).slice(16),nal);
 assert.deepEqual(acks.at(-1),[101,false]);
 await binary(102,'../');assert.equal(calls,1);assert.deepEqual(acks.at(-1),[-102,true]);
 globalThis.fetch=async()=>({ok:false});
 await binary(103);assert.deepEqual(acks.at(-1),[-103,true]);
 assert.equal(sent.length,before+1);
 encoded(103,false);assert.equal(sent.length,before+2);
 assert.deepEqual(acks.at(-1),[103,false]);
 globalThis.fetch=async()=>{unity.suspend(true);unity.suspend(false);return {ok:true,arrayBuffer:async()=>nal.buffer}};
 await binary(104);assert.equal(sent.length,before+2);
 assert.deepEqual(acks.at(-1),[104,true]);
 unity.suspend(false);globalThis.fetch=previous
}
live.event({op:'refresh',sid:48,vp:0});
assert.equal(codecs.at(-1),false,'unsupported decoder switches sender to JPEG');
const n=sent.length;encoded(12);assert.equal(sent.length,n);
frame(13,key);watch.receive(sent.at(-1).buffer);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(painted.at(-1),360);
assert.equal(painted.length,closed.length);
watch.close();live.end(true);
window.duoSandEvent(key,'error');
assert.equal(dismissed,key);
assert.equal(window.duoSandFrame,undefined);
console.log('Sand media: H.264 framing, pressure, suspend, consent, VP8 switch, key requests, JPEG fallback and cleanup OK');

// An interrupted old build must not skip a real Unity attempt on upgrade.
const {beginSandLaunch}=await import('../web/games/sand-session.js');
const kv=new Map([['duo_sand_launch','activity-6'],['save','keep']]);
const marker={getItem:k=>kv.get(k),setItem:(k,v)=>kv.set(k,v),removeItem:k=>kv.delete(k)};
assert.equal(beginSandLaunch(marker,62),true);
assert.equal(beginSandLaunch(marker,63),true);
assert.equal(beginSandLaunch(marker,63),false);
assert.equal(kv.has('duo_sand_launch'),false);
assert.equal(beginSandLaunch(marker,63),true);
assert.equal(kv.get('save'),'keep');
console.log('Sand interrupted startup marker is isolated per build and consumed once');
