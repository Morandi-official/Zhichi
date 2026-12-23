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
console.log('Native sand: token, touch bounds, JPEG framing, congestion, pause, revoke, fallback and cleanup OK');
