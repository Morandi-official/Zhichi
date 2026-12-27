import {validate} from '../server/diagnostics.mjs';
import {rtcFields} from '../web/performance-fields.js';
import assert from 'node:assert/strict';
const t=Date.now(),p={hello:true,seat:0,ws:{readyState:1}};
const r=p.room={phase:'lobby',p:[p,{hello:true,ws:{readyState:1}}],host:0,call:{active:true,id:'d'}};
const submit=(data,call='d')=>validate(p,{build:135,v:1,kind:'call',call,ref:0,data:{span:5000,...data}},t);
const fields={cLens60:3,cWebMax:59.94,cSrcFps:59.7,cAJbuf:44,cJgoal:60,cJmin:30,cRepair:0,cLimit:3,cQMs:1.2,cPliN:0,cNackN:7,cFreezeN:1};
assert.deepEqual(Object.keys(fields).sort(),[...rtcFields].sort());
assert.deepEqual(submit(fields).metrics,{span:5000,...fields,cWebMax:59.9});
for(const k of rtcFields){
 for(const v of [-1,Infinity,NaN,'2',{},false])assert(!submit({[k]:v}));
}
for(const m of [{cWebMax:481},{cLens60:4},{cRepair:2},{cLimit:1.5},{cSrcFps:481},{cDevice:'abc'},{cAJbuf:60001}])assert(!submit(m));
assert(!submit(fields,null));assert(!submit(fields,'x'));
r.p.pop();assert(!submit(fields));
console.log('Paired RTC counters validated');
