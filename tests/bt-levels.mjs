import assert from 'node:assert/strict';
import {btLevels,btLimitHint} from '../web/bt-levels.js';
import {PairedPerformance} from '../web/performance.js';
const bridge=raw=>({btAudioLevels:()=>raw});
for(const raw of ['',0,null,'100,20,42','100,10,1,5','100,101,1','100,-2,1','100%,19,0','-1,0,0'])assert.deepEqual(btLevels(bridge(raw)),{});
assert.deepEqual(btLevels({btAudioLevels(){throw Error()}}),{});
assert.deepEqual(btLevels(bridge('100,-1,-1')),{bAppVol:100});
assert.equal(btLimitHint(bridge('100,100,1')),'');
assert.match(btLimitHint(bridge('99,43,0')),/43%/);
const rec={bAppVol:100,bSysVol:19,bLift:1};
assert.deepEqual(btLevels(bridge('100,19,1')),rec);
for(const scenario of ['ok','legacy','disabled','browse','silent','xt','solo','local','blocked']){
 const sent=[];let count=0;
 const ws={bufferedAmount:0,readyState:1};
 const room={players:[{online:true},{online:scenario!=='solo'}],phase:'lobby'};
 const phone={ready:scenario!=='silent',s:{id:'a'.repeat(16),connected:true},perfSample:()=>({cPath:1})};
 const cinema={active:true,local:scenario==='local',xt:scenario==='xt',agreed:true,sid:'b'.repeat(32),
  perfSample:()=>({bMode:scenario==='browse'?1:3,bFps:30})};
 const diag=new PairedPerformance({room:()=>room,phone,cinema,session:()=>null,live:{active:false},
  enabled:()=>scenario!=='disabled',audio(){count++;return {...rec,key:'excluded'}},
  link:{ws,hello:true,send(op,v){assert.equal(op,'perf');sent.push(v);return true}}});
 diag.ready=true;diag.playback=true;diag.levels=scenario!=='legacy';
 diag.check(0);if(scenario==='blocked')ws.bufferedAmount=9000;
 diag.check(3000);
 assert.equal(count,scenario==='ok'?1:0,scenario);
 if(scenario==='ok'){
  for(const key in rec)assert.equal(sent[0].data[key],rec[key]);
  assert(!('key' in sent[0].data))
 }else assert(!sent.some(s=>'bSysVol' in s.data))
}
console.log('BT levels: local prompt and bounded optional samples in shared BT playback with a call only');
