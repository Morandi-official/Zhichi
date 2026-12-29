// Offline player event harness. No actual catalogue, credentials or media.
import {strict as assert} from 'node:assert';
import {MusicRoom,wrap,unwrap} from '../web/car-room.js';
const sid='ab'.repeat(16),id='9123456789012345678',jpeg=Uint8Array.of(255,216,255,0,0,255,217);
const frame=wrap(sid,jpeg);
assert.deepEqual(unwrap(sid,frame.buffer),jpeg);
assert.equal(unwrap('ba'.repeat(16),frame.buffer),null);
assert.equal(unwrap(sid,frame.buffer.slice(0,-1)),null);
assert.equal(wrap(sid,new Uint8Array(100000)),null);
const box=()=>({append(){},remove(){},setAttribute(){},textContent:''});
globalThis.document={body:box(),createElement:box};
let time=20000;
const events=[],commands=[];
const state={id,playing:true,pos:7500,duration:300000};
let local={...state,id:'99'};
function room(host){
 return {sid,linked:true,granted:true,pair:true,owner:host,musicVisible:host,session:()=>null,
    link:{send(kind,m){assert.equal(kind,'follow');events.push(m.d);return true},ws:{bufferedAmount:0}},
    cinema:{clock:{at:t=>t}},music:{hold(){},cmd(op,data){
     commands.push({op,data,host});
     if(op==='status')return host?state:local;
     if(op==='match')return data.id===local?.id;
     return true
    }}}
}
const p=room(true),q=room(false),host=new MusicRoom(p,sid),guest=new MusicRoom(q,sid);
const step=()=>{
 host.host(time);const m=events.at(-1);
 assert.deepEqual(Object.keys(m).sort(),['music','track']);
 assert.equal(m.track.id,id);
 guest.accept(m,time+1);time+=400
};
const actions=key=>commands.filter(c=>!c.host&&c.op===key);
step();step();assert.equal(actions('load').length,1);
assert.deepEqual(actions('load')[0].data,{id,sid});assert.equal(actions('control').length,0);
local={...state,duration:20000,pos:0};step();step();assert.equal(actions('control').length,0);
local={...state,pos:1000};step();step();
assert.equal(actions('control').at(-1).data.type,'seek');
local.pos=state.pos;state.playing=false;step();step();
assert.equal(actions('control').at(-1).data.type,'pause');
guest.frame(frame.buffer);assert(guest.url);
const count=events.length;
p.granted=false;host.host(time);assert.equal(events.length,count);
q.granted=false;guest.receive(time);assert.equal(guest.url,'');assert(!guest.live);
const n=actions('load').length;guest.accept(events.at(-1),time);assert.equal(actions('load').length,n);
q.granted=true;guest.accept({music:1,track:{...state,id:'https://invalid.invalid',stamp:time}},time);
assert.equal(actions('load').length,n);
guest.receive(time+5200);assert(!guest.live);
// Lost service before first reported playback. No repeated re-queue while
// the local player is already playing another track.
local=null;q.granted=true;p.granted=true;state.playing=true;
const missed=actions('load').length;
for(let i=0;i<80;i++)step();
assert.equal(actions('load').length,missed+2);
guest.reset();local={...state,id:'7'};time+=400;
for(let i=0;i<70;i++)step();
assert.equal(actions('load').length,missed+3);
guest.reset();
console.log('PASS bonded music screen, peer ID, blocked stale JPEG, single load, same version seek, pause, expiry and revoke');
// Controller not yet attached. Back off and recover on the same track.
let refused=0;
const native=guest.api;
guest.api=(op,data)=>{if(op==='load'&&++refused<4)return false;return native(op,data)};
for(let i=0;i<8;i++)step();
assert.equal(refused,3);
for(let i=0;i<12;i++)step();
assert.equal(refused,4);assert.equal(guest.owned,id);
guest.reset()
