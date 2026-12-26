// Numeric-only, windowed, opt-in RTC data with rollback-safe capability gating.
import assert from 'node:assert/strict';
import {CallStats} from '../web/calls/stats.js';
import {PairedPerformance} from '../web/performance.js';
import {rtcFields} from '../web/performance-fields.js';

const base=performance.now(),perf=new CallStats();
const s={camera:{},peer:{video:true},repair:false};
function read(i,ssrc=1){
 const stats=new Map([
  ['audio',{kind:'audio',type:'inbound-rtp',ssrc:9,jitterBufferDelay:i*1.6,jitterBufferEmittedCount:i*40}],
  ['send',{kind:'video',type:'outbound-rtp',ssrc:2,totalPacketSendDelay:.1*i,packetsSent:100*i,
    qualityLimitationReason:'bandwidth',framesSent:60*i,mediaSourceId:'confidential'}],
  ['recv',{kind:'video',type:'inbound-rtp',ssrc,framesDecoded:i*30,jitterBufferDelay:i*2,
    jitterBufferTargetDelay:i*2.5,jitterBufferMinimumDelay:i*1,jitterBufferEmittedCount:i*50,
    nackCount:i*2,pliCount:i,freezeCount:0,trackIdentifier:'confidential'}]
 ]);
 perf.rtc(stats,base+1200*i,s,undefined,29.84)
}
s.motion={track:s.camera,lens:2,webMax:59.94};
read(1);read(2);read(3);
const sample=perf.sample(s,base+3900,false);
const expected={cLens60:2,cWebMax:59.9,cAJbuf:40,cSrcFps:29.8,cQMs:1,cLimit:2,cRepair:0,cNackN:4,cPliN:2,cFreezeN:0,cJgoal:50,cJmin:20};
assert.deepEqual(Object.fromEntries(rtcFields.map(k=>[k,sample[k]])),expected);
assert.equal(sample.cJbuf,40);
assert(!JSON.stringify(sample).includes('confidential'));
read(4,3);
assert.equal(perf.sample(s,base+5000,false).cNackN,undefined);
read(5,3);
assert.equal(perf.sample(s,base+6100,false).cNackN,2);
for(const flag of [true,false]){
 const sent=[],room={phase:'lobby',players:[{online:true},{online:true}]};
 const phone={ready:true,s:{id:'a'.repeat(16),connected:true},perfSample:()=>({...sample})};
 const x=new PairedPerformance({room:()=>room,phone,session:()=>null,live:{},cinema:{},enabled:()=>true,
  link:{hello:true,ws:{readyState:1,bufferedAmount:0},send(op,msg){sent.push(msg);return true}}});
 x.ready=true;x.rtc=flag;
 x.check(0);x.check(3000);assert.equal(sent.length,1);
 assert.equal(sent[0].data.cJbuf,40);
 for(const k of rtcFields)assert.equal(sent[0].data[k],flag?expected[k]:undefined);
 assert(JSON.stringify(sent[0]).length<=1220)
}
console.log('RTC sampling, audio/video separation, counters, SSRC switch and downgrade passed');
