// Synthetic camera, hardware plan and timestamp fixtures. Does not certify
// that any particular phone can sustain the tested modes.
import assert from 'node:assert/strict';
import {CallStats} from '../web/calls/stats.js';
import {CallRelay} from '../web/calls/relay.js';
import {startCamera,sourceSample,observeRtc,assessCamera,backoff,wanted,sending,highGame,fastModes} from '../web/calls/rate.js';
import {cameraPlan} from '../web/calls/hardware.js';
// Max frame rate alone cannot promise 1080p60. Require an active FHD
// track, and let actual send cadence decide whether to continue.
{
 const track=(frameRate=60)=>({getSettings:()=>({width:1920,height:1080,frameRate:30}),
  getCapabilities:()=>({frameRate:{max:frameRate}})});
 const s={camera:track(),front:true,captureHeight:1080,captureFps:60};
 startCamera(s,{cameraHighRate:()=>720});assert.equal(wanted(s,1080,1),30);
 startCamera(s,{cameraHighRate:()=>-1});assert.equal(wanted(s,1080,1),30);
 s.camera=track(30);startCamera(s,null);assert.equal(wanted(s,1080,1),30);
 s.camera=track();startCamera(s,null);assert.equal(wanted(s,1080,1),60);
 let t=1000,n=0;
 s.sendFps=sending(s,4,t,{frameRate:60});
 const step=(delta,why='none')=>observeRtc(s,{ssrc:123,encoderImplementation:'libvpx',
  qualityLimitationReason:why,framesSent:n+=delta},t+=2000);
 for(let i=0;i<17;i++)step(120);
 assert.equal(wanted(s,1080,t),60);assert.equal(s.motion.proven,1080);
 step(120,'cpu');step(120,'cpu');assert.equal(wanted(s,1080,t),30);
 assert.equal(wanted(s,1080,t+36000),60);
 startCamera(s,null);s.sendFps=sending(s,4,t,{frameRate:60});
 step(120);step(45);step(60);assert.equal(wanted(s,1080,t),30);
 startCamera(s,null);assert.equal(sending(s,4,t,{frameRate:30}),30);
 assert.equal(sending(s,4,t+2200,{frameRate:30}),30);assert.equal(s.motion.limit,720);
}
// Auto starts at 720. Only an eligible, uncongested direct sender that
// actually delivers the requested cadence may probe the larger mode.
{
 const track={getSettings:()=>({width:1280,height:720,frameRate:30}),getCapabilities:()=>({
  frameRate:{max:60},width:{max:1920},height:{max:1080}})};
 const run=(hw=0,tier=0,rate=60,size=720,reason='none',count=10)=>{
  const s={camera:track,captureHeight:720,captureFps:60,quality:3,tier,peer:{fhd:true}};
  startCamera(s,{cameraHighRate:()=>hw});
  s.sendFps=sending(s,3,1000,{frameRate:60});
  for(let n=0;n<count;n++)observeRtc(s,{ssrc:8,framesSent:n*rate*2,
   frameWidth:1280,frameHeight:size,qualityLimitationReason:reason},1000+n*2000);
  return s
 };
 for(const state of [run(720),run(0,4),run(0,0,50),run(0,0,60,540),run(0,0,60,720,'bandwidth'),run(0,0,60,720,'none',6)])
  assert.equal(wanted(state,1080,22000),30);
 const s=run();assert.equal(wanted(s,1080,22000),60);
 s.captureHeight=1080;
 const smaller={width:1280,height:720,frameRate:60};
 sending(s,3,23000,smaller);sending(s,3,26000,smaller);
 assert.equal(s.motion.limit,720);assert.equal(s.motion.canProbe,false);
 assert.equal(wanted(s,1080,400000),30);
}
let now=1000,thermal=false;
globalThis.performance={now:()=>now};
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
const budgets=[];
globalThis.Duo={cameraHighRate:front=>front?1080:720,cameraBudget:r=>budgets.push(r),powerLimited:()=>thermal};
const {Phone}=await import('../web/calls/phone.js');
{
 let constraints;
 const camera={applyConstraints(c){constraints=c;return Promise.reject(Error('unsupported'))}};
 const s={front:true,camera,peer:{fhd:true},tier:0,warming:false,captureHeight:720,captureFps:60,
  motion:{track:camera,probingFHD:true,limit:1080,hdUntil:0,pauseUntil:0,misses:{720:0,1080:0}}};
 let updated=0;
 Phone.prototype.resizeCamera.call({s,tune(){updated++}},s);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(constraints.height.min,1080);assert.equal(constraints.frameRate.min,58);
 assert.equal(s.motion.limit,720);assert.equal(updated,1);assert.equal(s.camera,camera);
}
const wait=()=>new Promise(resolve=>setImmediate(resolve));
const canvas=()=>({getContext:()=>({drawImage(){}})});
globalThis.document={createElement:canvas};
{
 const settings={width:720,height:1280,facingMode:'environment',frameRate:59.94};
 const s={camera:{getSettings:()=>settings,getCapabilities:()=>({frameRate:{max:30}})},front:true,captureHeight:1080};
 startCamera(s,Duo);
 assert.equal(s.motion.limit,720);
 assert.equal(s.motion.lens,2);
 assert.equal(s.motion.webMax,30);
 settings.frameRate=30;settings.facingMode='user';
 startCamera(s,Duo);
 assert.equal(s.motion.limit,0);
 assert.equal(s.motion.lens,3);
}
const camera=(max=60)=>({
 width:1280,height:720,fps:30,
 getCapabilities:()=>({frameRate:{max}}),
 getSettings(){return {width:this.width,height:this.height,frameRate:this.fps}},
 async applyConstraints(c){
  if(this.reject&&c.frameRate.ideal===60)throw Error('held by another hardware session');
  this.width=c.width.ideal;this.height=c.height.ideal;
  this.fps=Math.min(max,c.frameRate.ideal)
 }
});
{
 // getSettings and the one-second estimate both say 30, but the camera
 // counted only 30 frames in the last 2000 ms. Ignore other video tracks.
 const s={camera:{...camera(30),id:'front'},captureHeight:720,captureFps:30};
 startCamera(s,Duo);
 const v={type:'media-source',kind:'video',frames:0,framesPerSecond:30,timestamp:8000,trackIdentifier:'front'};
 const report=new Map([['other',{...v,framesPerSecond:60}],['main',v]]);
 const out={ssrc:31,mediaSourceId:'main'};
 let t=600;
 const read=(count,dt=2000)=>{
  v.frames=count;v.timestamp+=dt;
  return sourceSample(s,report,out,t+=2000)
 };
 assert.equal(read(10),undefined);
 assert.equal(read(40),15);
 assert.equal(read(85,1500),30,'use source sample timestamps');
 assert.equal(read(85),0,'a verified stalled source is distinct from an unknown rate');
 assert.equal(read(60),undefined,'counter reset');
 assert.equal(read(90,0),undefined,'cached report');
 assert.equal(read(120,5300),undefined,'suspended');
 assert.equal(read(undefined),30,'optional frames counter');
 v.trackIdentifier='other-camera';assert.equal(read(180),undefined);
 v.trackIdentifier='front';assert.equal(read(200),undefined);
 out.ssrc++;assert.equal(read(300),undefined);
 out.mediaSourceId='missing';assert.equal(read(360),undefined);
 out.mediaSourceId='main';assert.equal(read(400),undefined);
 s.camera.muted=true;assert.equal(read(430),undefined);
 s.camera.muted=false;assert.equal(read(460),undefined);
 s.camera={...s.camera};assert.equal(read(500),undefined);
}
{
 // Soft failure doubles the wait for the failing mode only. A stale RTC
 // callback or a reset counter cannot trigger a promotion or rejection.
 const s={camera:camera(),front:true,captureHeight:1080,captureFps:60,gameHD:true};
 let t=1000,n=0;
 startCamera(s,Duo);s.sendFps=sending(s,4,t,{frameRate:60});
 const send=(frames,ms=2000)=>observeRtc(s,{ssrc:3,framesSent:n+=frames},t+=ms);
 send(120);send(120);send(120);send(120);send(120);send(120);
 assert(!highGame(s,t+6500));
 send(60);n=0;send(0);send(60);
 assert.equal(wanted(s,1080,t),60,'failure windows must be consecutive');
 send(60);assert.equal(wanted(s,1080,t+34999),30);
 assert.equal(wanted(s,1080,t+35000),60);
 s.captureHeight=720;
 for(let i=0;i<19;i++)send(120);
 s.captureHeight=1080;
 send(60);send(60);
 assert.equal(wanted(s,720,t),60);
 assert.equal(wanted(s,1080,t+69999),30);
 t+=70000;
 for(let i=0;i<12;i++)send(120);
 send(60);send(60);
 assert.equal(wanted(s,1080,t+35000),60,'healthy FHD cleared FHD failures');
 // Once proven, a single unexpected slot rejection is retried. A thermal
 // event delays the retry and a second rejection latches until track swap.
 backoff(s,t,true);
 t+=211000;s.hot=true;assessCamera(s,t,false);
 assert.equal(s.motion.limit,720);
 s.hot=false;assessCamera(s,t+=16000,false);
 assert.equal(wanted(s,1080,t),60);
 backoff(s,t,true);assessCamera(s,t+=500000,false);
 assert.equal(wanted(s,1080,t),30);
 s.camera=camera();startCamera(s,Duo);backoff(s,t,true);
 assessCamera(s,t+=500000,false);
 assert.equal(wanted(s,1080,t),30,'unproven camera is never forced');
}
{
 const s={camera:null,captureHeight:720,front:true};
 startCamera(s,{cameraHighRate:()=>assert.fail('no permission')});assert.equal(s.motion,null);
 s.camera=camera(30);startCamera(s,Duo);assert.equal(wanted(s,720,now),30);
 s.camera=camera();startCamera(s,{cameraHighRate:()=>-1});assert.equal(wanted(s,720,now),30);
 startCamera(s,null);assert.equal(wanted(s,720,now),60);assert.equal(wanted(s,1080,now),30);
 s.front=false;startCamera(s,Duo);assert.equal(wanted(s,1080,now),30);
 s.front=true;startCamera(s,Duo);assert.equal(wanted(s,1080,now),60);
 s.captureFps=60;s.sendFps=sending(s,3,now,{frameRate:60});s.gameHD=true;
 for(let i=0;i<=8;i++){
  now+=2000;
  observeRtc(s,{ssrc:34,framesEncoded:120*i,qualityLimitationReason:'none'},now);
  assert.equal(highGame(s,now),i>=7)
 }
 s.captureHeight=1080;
 for(let i=9;i<11;i++)observeRtc(s,{ssrc:34,framesEncoded:960+30*(i-8)},now+=2000);
 assert.equal(wanted(s,1080,now),30);assert.equal(wanted(s,720,now),60);
 s.captureHeight=720;
 backoff(s,now,true);assert.equal(wanted(s,720,now+180000),30);
}
{
 let params={encodings:[{}]};
 const sender={getParameters:()=>structuredClone(params),async setParameters(p){params=p}};
 const s={quality:3,tier:5,camera:camera(),front:true,phase:'talk',connected:true,peer:{fhd:true},
   captureHeight:720,playing:true,pc:{},sender};
 const p=Object.assign(Object.create(Phone.prototype),{s,link:{lanes:{G:{live:true}}},view:{update(){}}});
 startCamera(s,Duo);
 const tune=async()=>{now+=3200;p.tune(s);await wait()};
 await tune();
 assert.equal(s.captureHeight,1080);
 assert.equal(params.encodings[0].maxFramerate,60);assert.equal(params.encodings[0].maxBitrate,6200000);
 assert.equal(budgets.at(-1),60);
 thermal=true;await tune();
 assert.equal(s.captureFps,30);assert.equal(s.captureHeight,360);assert.equal(budgets.at(-1),30);
 thermal=false;now+=20000;s.camera.reject=true;
 for(let i=0;i<3;i++)await tune();
 assert.equal(s.captureFps,30);
 assert.equal(s.motion.limit,0);
 assert.equal(params.encodings[0].maxFramerate,30);
}
{
 // Stable sharing earns 1080p60. A slow encoder lowers the resolution
 // before the frame rate. Once the hold expires, re-probe the faster mode.
 let written=0,rate=60,config={encodings:[{}]};
 const sender={getParameters:()=>structuredClone(config),async setParameters(p){config=p}};
 const pc={getStats:async()=>new Map([['video',{type:'outbound-rtp',kind:'video',ssrc:1234,
  framesSent:written,qualityLimitationReason:'none',encoderImplementation:'c2.mtk.avc.encoder'}]])};
 const s={camera:camera(),front:true,peer:{fhd:true},phase:'talk',connected:true,playing:true,
  quality:1,tier:0,captureHeight:360,captureFps:30,sender,pc};
 startCamera(s,Duo);
 const p=Object.assign(Object.create(Phone.prototype),{s,link:{lanes:{G:{live:true}}},view:{update(){}}});
 const step=async count=>{
  for(let i=0;i<count;i++){
   now+=2000;written+=2*rate;p.tune(s);await wait()
  }
 };
 await step(5);
 assert.equal(s.captureHeight,720);assert.equal(s.sendFps,60);
 await step(10);assert.equal(s.captureHeight,1080);assert.equal(s.sendFps,60);
 await step(6);assert.equal(s.captureHeight,1080,'no resize loop');
 rate=26;await step(3);
 assert.equal(s.captureHeight,720);assert.equal(s.sendFps,60);
 rate=60;await step(20);
 assert.equal(s.captureHeight,1080,'retry after headroom and hold');assert.equal(s.sendFps,60);
 s.rtcSpeechUntil=now+3600;await step(1);
 assert.equal(s.sendFps,30,'late speech takes priority');
 await step(18);assert.equal(s.sendFps,60,'stable link restores HFR');
}
{
 const stats=new CallStats(now);
 const s={camera:camera(),front:true,peer:{video:true},quality:3,tier:4,sendFps:60};
 startCamera(s,Duo);s.sendFps=60;
 const report=i=>new Map([
  ['t',{type:'transport',selectedCandidatePairId:'p'}],
  ['p',{localCandidateId:'l',remoteCandidateId:'r',currentRoundTripTime:.023}],
  ['l',{candidateType:'host'}],['r',{candidateType:i===2?'relay':'srflx'}],
  ['in',{type:'inbound-rtp',kind:'video',jitterBufferDelay:1.2*i,jitterBufferEmittedCount:60*i}]
 ]);
 stats.rtc(report(1),now,s);assert.equal(stats.sample(s,now,false).cIce,1);
 for(let i=1;i<=100;i++)stats.display({captureTime:now,receiveTime:now+i-1,expectedDisplayTime:now+i});
 stats.display({captureTime:now+10000,expectedDisplayTime:now});
 stats.display({});
 stats.rtc(report(2),now+=1000,s);
 const v=stats.sample(s,now,false);
 assert.equal(v.cGlass,51);assert.equal(v.cGlass95,95);assert.equal(v.cDispMs,1);
 assert.equal(v.cJbuf,20);assert.equal(v.cRtt,23);assert.equal(v.cIce,2);
 assert.equal(v.cCap60,1080);assert.equal(v.cWantFps,60);
 assert.equal(stats.sample(s,now,false).cGlass,undefined);
 s.relay={};stats.display({captureTime:1,expectedDisplayTime:200});
 assert.equal(stats.sample(s,now,false).cGlass,undefined)
}
{
 const probe=async config=>({config,supported:true});
 assert.equal((await cameraPlan(1920,1080,fastModes[1080],true,probe))[0].codec,'avc1.42e02a');
 assert.equal((await cameraPlan(720,1280,fastModes[720],true,probe))[0].codec,'avc1.42e028');
 const key=Uint8Array.of(0,0,0,1,103,66,224,42,0,0,1,104,1,0,0,1,101,3);
 let supported=true,fast=true,rejected=0;
 globalThis.VideoEncoder=class{
  static async isConfigSupported(config){return {config,supported}}
  constructor(callback){this.callback=callback;this.encodeQueueSize=0}
  configure(config){this.config=config}
  encode(frame,{keyFrame}){
   const data=keyFrame?key:Uint8Array.of(0,0,1,65,2);
   this.callback.output({timestamp:frame.timestamp,type:keyFrame?'key':'delta',byteLength:data.length,copyTo:b=>b.set(data)})
  }
  close(){}
 };
 globalThis.VideoFrame=class{constructor(source,{timestamp}){this.timestamp=timestamp}close(){}};
 const make=()=>new CallRelay({id:'1122334455667788',local:{videoWidth:1920,videoHeight:1080},remote:canvas(),
  cap:{vp:true,camAvc:true,fhd:true},quality:()=>4,camera:()=>true,fast:()=>fast,queued:()=>0,
  rejectFast(){fast=false;rejected++},send(){return true},playing:()=>true});
 const tick=r=>r.draw(now+=1000/60);
 const r=make();tick(r);await wait();
 for(let i=0;i<150;i++)tick(r);
 assert.equal(r.fastSent,150);
 assert.equal(r.ve.config.hardwareAcceleration,'prefer-hardware');
 assert.equal(r.ve.config.framerate,60);assert.match(r.summary(),/60 帧/);
 fast=false;for(let i=0;i<8;i++){tick(r);await wait()}
 assert.equal(r.ve.config.framerate,30);r.close();
 fast=true;supported=false;
 const slow=make();
 for(let i=0;i<8;i++){tick(slow);await wait()}
 assert.equal(rejected,1);assert.equal(slow.ve.config.framerate,30);slow.close()
}
console.log('Call rates: camera gates, 720→1080/60, thermal & API fallback, AVC level, relay pacing and RVFC latency OK');
