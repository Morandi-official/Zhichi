import assert from 'node:assert/strict';
import {paceCamera,reduced} from '../web/calls/rtc-pace.js';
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
const p=new BrowsePace(120,0);p.pressure(1,true);p.pressure(850);
assert.equal(p.fps,24);
for(let i=0;i<40;i++)p.observe(900+i*260,239+(i%4)*5,false,false,true,14);
assert.equal(p.fps,60);assert.equal(p.cut,1);
p.observe(12100,240,false,true,true,28);assert(p.fps<=30);
console.log('RTC measured cadence, recovery hold, camera replacement, browse and speech priority passed');
