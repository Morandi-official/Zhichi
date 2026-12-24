import assert from 'node:assert/strict';
let time=25000;
globalThis.performance={now:()=>time};
globalThis.window=globalThis;globalThis.CanvasRenderingContext2D=class {};
globalThis.document={};
const {Phone}=await import('../web/calls/phone.js');
let config={encodings:[{}]},attempts=0,lag=false,failFirst=false;
const track={contentHint:'',getSettings:()=>({width:1280,height:720,frameRate:30})};
const sender={
 getParameters:()=>structuredClone(config),
 async setParameters(p){attempts++;if(failFirst){failFirst=false;throw Error('unsupported preference')}config=p}
};
const pc={getStats:async()=>new Map([
 ['camera',{type:'outbound-rtp',kind:'video',framesPerSecond:24,qualityLimitationReason:'bandwidth'}],
 ['speech',{type:'inbound-rtp',kind:'audio',jitter:lag ? .124:.009}],
 ['link',{type:'transport',selectedCandidatePairId:'pair'}],
 ['pair',{currentRoundTripTime:lag ? .43:.068}]
])};
const feedback=[];
const link={lanes:{G:{live:true}},ws:{bufferedAmount:0},send(k,d){feedback.push(d);return true},pressured:false};
const s={id:'0000000000000001',quality:3,phase:'talk',tier:4,playing:true,connected:true,mini:true,
 pc,sender,peer:{fhd:true,video:true},camera:track};
const phone=Object.assign(Object.create(Phone.prototype),{s,link,view:{update(){}}});
const tune=async(flag=false)=>{time+=1250;phone.tune(s,flag);await new Promise(r=>setImmediate(r))};
await tune(true);await tune();
assert.equal(config.degradationPreference,'maintain-framerate');
assert(phone.congested,'do not probe high refresh during congestion');
assert(!phone.urgent,'camera bitrate adjustment alone is not a speech outage');
link.pressured=true;
for(let i=0;i<7;i++)await tune();
assert(s.quality>=1&&s.quality<3);
assert.equal(feedback.length,0,'do not amplify separate game socket jitter onto peer RTC');
assert(config.encodings[0].maxFramerate>=24);
lag=true;
await tune();await tune();
assert(phone.urgent);
assert.equal(s.quality,0,'genuine audio delay plus game pressure');
assert(feedback.length>0);
lag=link.pressured=false;
for(let i=0;i<14;i++)await tune();
assert.equal(s.quality,3);
assert.equal(config.encodings[0].maxFramerate,30);
assert.equal(s.tier,4);
s.tier=5;s.camera={getSettings:()=>({width:1920,height:1080})};s.playing=false;
config={encodings:[{}]};failFirst=true;
const before=attempts;
await tune(true);
assert.equal(attempts-before,2,'old WebView retry must still apply limits');
assert.equal(config.encodings[0].maxBitrate,3250000);
console.log('RTC: isolated game backlog, speech distress, motion preference, manual 1080p recovery and WebView fallback passed');
