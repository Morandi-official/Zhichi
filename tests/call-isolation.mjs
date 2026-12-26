// Run locally with node. Synthetic transport, clocks and codec counters
// verify adaptation decisions, not a device's sustainable frame rate.
import assert from 'node:assert/strict';
import {VideoLane} from '../web/video-lane.js';
import {CallRelay} from '../web/calls/relay.js';
import {CallStats} from '../web/calls/stats.js';
import {startCamera,wanted} from '../web/calls/rate.js';
let t=20000;
globalThis.window=globalThis;
globalThis.performance={now:()=>t};
globalThis.CanvasRenderingContext2D=class {};
globalThis.document={createElement:()=>({getContext:()=>({})})};
globalThis.VideoFrame=class {};
globalThis.VideoEncoder={isConfigSupported:async config=>({config,supported:true})};
const {Phone}=await import('../web/calls/phone.js');
const id='1122334455667788',remote=document.createElement();
function pair(rtc=false){
 const notices=[];
 const camera={getSettings:()=>({width:1280,height:720,frameRate:60})};
 const s={id,quality:3,phase:'talk',tier:0,playing:true,connected:true,camera,
  gameHD:true,clearSince:t-15000,captureHeight:720,captureFps:60,
  peer:{video:true,fhd:true,vp:true,camAvc:true,cam60:1},mini:true};
 if(rtc)s.pc={};
 else s.relay=new CallRelay({id,remote,camera:()=>true,cap:s.peer});
 const link={
  lanes:{G:{live:true,busy:false},C:{live:!rtc,busy:false}},
  get pressured(){return this.lanes.G.busy},ws:{bufferedAmount:0},mediaPending:()=>0,
  send(k,data){notices.push(data.data);return true}
 };
 const p=Object.assign(Object.create(Phone.prototype),{s,link,view:{update(){}}});
 const step=(count=1)=>{
  for(let n=0;n<count;n++){
   t+=1000;
   if(s.relay)s.relay.fastSent=(s.relay.fastSent||0)+60;
   p.tune(s)
  }
 };
 startCamera(s,null);
 return {s,link,notices,step,p}
}
for(const rtc of [true,false]){
 const {s,link,step,notices}=pair(rtc);
 step();
 assert.equal(s.sendFps,60);
 link.lanes.G.busy=true;
 step();link.lanes.G.busy=false;
 step();
 assert.equal(s.quality,3);assert.equal(s.gameHD,true);
 assert.equal(s.sendFps,60);assert.deepEqual(notices,[]);
 // A real sustained burst eases the encoder first. It does not invalidate
 // a healthy 720p capture and leave it at 360p for 24 more seconds.
 link.lanes.G.busy=true;step(4);
 assert.equal(s.quality,2);assert.equal(s.gameHD,true);
 assert.deepEqual(notices,[]);
 link.lanes.G.busy=false;step(2);
 assert.equal(s.quality,3);assert.equal(s.sendFps,60);
 // Active speech risk remains a first-poll emergency.
 link.lanes.G.busy=true;s.peerLagUntil=t+2400;step();
 assert.equal(s.quality,0);assert.equal(s.gameHD,false);
 assert.deepEqual(notices,[{slow:true}]);
 const other=pair(rtc);
 other.link.lanes.G.busy=true;other.link.ws.bufferedAmount=40000;
 other.step();assert.equal(other.s.quality,0);
 assert.deepEqual(other.notices,[{slow:true}])
}
{
 const {s,link,step}=pair();
 link.lanes.C.live=false;link.lanes.G.busy=true;
 step();assert.equal(s.quality,0,'shared socket needs immediate protection');
 const blocked=pair();blocked.link.mediaPending=()=>Infinity;
 blocked.step();assert.equal(blocked.s.quality,0,'blocked camera still cuts resolution');
}
{
 const {s,step,p}=pair();
 step();assert.equal(s.sendFps,60);
 await p.event({op:'mode',id,data:{noFHD:true}});
 assert(!s.relay.fullHD&&s.relay.videoHD);
 step(180);assert.equal(s.quality,3);assert.equal(s.sendFps,60);
 assert.equal(wanted(s,1080,t),30);
 s.peer.cam60=undefined;assert.equal(wanted(s,720,t),30);
 s.peer.cam60=1;s.relay.noVP=true;step();
 assert(!s.relay.videoHD);assert.equal(wanted(s,720,t),30);
 assert.equal(s.quality,1)
}
{
 const {p,s}=pair(true);
 s.perf=new CallStats(t);
 // Main video appears before repair streams on both send and receive.
 // A protective layer reporting low throughput or CPU must not downgrade
 // the main stream, falsify its rates or mask its actual hardware codec.
 let n=1,ssrc=10;
 s.pc.getStats=async()=>{
  const report=new Map([['h',{mimeType:'video/H264'}],['x',{mimeType:'video/rtx'}],
   ['y',{mimeType:'video/red'}],['z',{mimeType:'video/flexfec-03'}]]);
  for(const type of ['inbound-rtp','outbound-rtp']){
   const cam={type,kind:'video',codecId:'h',ssrc,framesEncoded:120*n,framesDecoded:120*n,
    frameWidth:1280,frameHeight:720,encoderImplementation:'c2.mtk.avc.encoder',
    decoderImplementation:'c2.mtk.avc.decoder',bytesSent:700000*n,bytesReceived:600000*n};
   report.set(type,cam);
   for(const codecId of ['x','y','z'])report.set(type+codecId,{...cam,ssrc:900,codecId,
    framesEncoded:0,framesDecoded:0,framesPerSecond:0,qualityLimitationReason:'cpu',
    bytesSent:900000*n,bytesReceived:900000*n})
  }
  return report
 };
 await p.inspectRTC(s,t);n++;await p.inspectRTC(s,t+=2000);
 const v=s.perf.sample(s,t,false);
 assert.equal(v.cTxFps,60);assert.equal(v.cRxFps,60);
 assert.equal(v.cTxKbps,2800);assert.equal(v.cRxKbps,2400);
 assert.equal(v.cTxHw,2);assert.equal(v.cRxHw,2);
 assert.equal(v.cTxCodec,1);assert.equal(v.cRxCodec,1);
 assert(!s.rtcLimited&&!s.cpuUntil);
 ssrc++;n+=200;
 await p.inspectRTC(s,t+=2000);
 const reset=s.perf.sample(s,t,false);
 assert.equal(reset.cTxKbps,undefined);assert.equal(reset.cRxFps,undefined);
 assert(!('ssrc' in reset))
}
{
 const sock={readyState:1,bufferedAmount:0,send(){}};
 const owner={openBrowse:()=>sock,ws:{readyState:1},lanes:{}};
 const lane=owner.lanes.C=new VideoLane(owner,'C');
 lane.live=true;
 const relay=new CallRelay({id,remote,send:b=>lane.send(b),camera:()=>true,cap:{vp:true}});
 const send=key=>{
  if(key)relay.nextKey=t+1300;
  relay.writePicture(relay.out(key?6:7,80,1280,720),key,{width:1280,height:720,codec:'avc1.42e028'},t)
 };
 const receipt=code=>sock.onmessage({data:new Uint8Array([code]).buffer});
 send(true);t+=60;receipt(2);
 assert(relay.blockDeltas&&relay.nextKey===0);
 send(false);assert.equal(lane.flight.length,0,'discard waiting delta after rejection');
 send(true);receipt(1);
 assert(!relay.blockDeltas);assert(relay.nextKey>t);
 send(false);send(false);send(true);
 receipt(2);receipt(2);receipt(1);
 assert(!relay.blockDeltas&&relay.nextKey>t,'ignore late NACKs for older chain');
 send(false);send(false);receipt(2);
 assert(relay.blockDeltas&&relay.nextKey===0);
 const due=relay.due;receipt(2);assert.equal(relay.due,due,'coalesce burst losses');
 send(true);relay.close();receipt(2);assert(relay.done)
}
console.log('Call isolation: RTC and relay load, real congestion, HD fallback, RTP repair stats and camera NACK recovery OK');
