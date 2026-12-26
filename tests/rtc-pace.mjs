import assert from 'node:assert/strict';
import {paceCamera,reduced} from '../web/calls/rtc-pace.js';
import {startCamera,sourceSample} from '../web/calls/rate.js';
import {BrowsePace} from '../web/browse-video.js';
const s={tier:0,camera:{},quality:4};
let t=0,frames=0;
function send(n,fps,risk=false,limit='none'){
 for(let i=0;i<n;i++)paceCamera(s,{ssrc:1,framesSent:frames+=2*fps,frameWidth:1920,frameHeight:1080,
   framesPerSecond:30,qualityLimitationReason:limit},t+=2000,risk)
}
send(3,15);assert(!reduced(s));
send(2,30);assert(!reduced(s));
send(3,16);assert(reduced(s));
s.quality=3;send(10,30);assert(reduced(s));
send(8,30,true);assert(reduced(s));
send(9,29);assert(!reduced(s));
s.tier=5;s.quality=4;send(8,15,false,'cpu');assert(!reduced(s));
s.tier=0;send(6,15);assert(reduced(s));
s.camera={};assert(!reduced(s));
{
 const test=(sourceFps,limit='none',risk=false,requestedFps=30)=>{
  const s={camera:{id:'cam'},tier:0,quality:4,requestedFps};
  startCamera(s);
  const src={type:'media-source',kind:'video',trackIdentifier:'cam',frames:0};
  const report=new Map([['src',src]]);
  const out={ssrc:12,mediaSourceId:'src',frameWidth:1080,frameHeight:1920,
    framesSent:0,qualityLimitationReason:limit};
  for(let i=0;i<12;i++){
   // The wall clock drifts slightly as the app is busy. The actual
   // one-camera stats samples each cover the same two-second interval.
   const now=i*2000+(i%2?400:0);
   src.timestamp=out.timestamp=i*2000;
   out.framesSent+=30;src.frames+=2*sourceFps;
   paceCamera(s,out,now,risk,sourceSample(s,report,out,now))
  }
  return reduced(s)
 };
 assert(!test(15),'15 sent of 15 is source-limited');
 assert(!test(15.5),'small measurement jitter');
 assert(test(20),'a persistent output deficit still lowers resolution');
 assert(test(30),'15 sent of 30 is not source-limited');
 assert(test(15,'bandwidth'));
 assert(test(15,'cpu'));
 assert(test(15,'none',true),'late speech overrides source evidence');
 assert(test(15,'none',false,15),'a lower sender cap can itself slow the source');
 assert(test(0),'stale or missing source does not inhibit a reduction');
}
const p=new BrowsePace(120,0);p.pressure(1,true);p.pressure(850);
assert.equal(p.fps,24);
for(let i=0;i<40;i++)p.observe(900+i*260,239+(i%4)*5,false,false,true,14);
assert.equal(p.fps,60);assert.equal(p.cut,1);
p.observe(12100,240,false,true,true,28);assert(p.fps<=30);
console.log('RTC measured cadence, recovery hold, camera replacement, browse and speech priority passed');
