import assert from 'node:assert/strict';
import {CallRelay} from '../web/calls/relay.js';
import {SmoothMeter} from '../web/calls/smooth.js';
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
let t=0;
Object.defineProperty(globalThis,'performance',{value:{now:()=>t}});
const {Phone}=await import('../web/calls/phone.js');

const peer={online:true,name:'secret'},room={code:'private',players:[{},peer],seat:0};
const camera={getSettings:()=>({frameRate:30,width:1920,height:1080,label:'redact'})};
let report;
const s={phase:'talk',code:room.code,id:'1122334455667788',camera,connected:true,peer:{video:true},
 tier:5,mini:true,pc:{getStats:async()=>report},insetMeter:new SmoothMeter()};
const p=Object.assign(Object.create(Phone.prototype),{s,room:()=>room});
assert.deepEqual(p.perfSample(),{});
room.solo=true;p.perfActive=true;
assert.deepEqual(p.perfSample(),{});
room.solo=false;peer.online=false;
assert.deepEqual(p.perfSample(),{});
peer.online=true;
p.perfActive=true;
assert(s.perf);
const read=async(n,hw='MediaCodec',speech=.020)=>{
 report=new Map([
  ['transport',{type:'transport',selectedCandidatePairId:'private'}],
  ['private',{currentRoundTripTime:.034,address:'private'}],
  ['h',{type:'codec',mimeType:'video/H264'}],['v',{type:'codec',mimeType:'video/VP8'}],
  ['out',{type:'outbound-rtp',kind:'video',codecId:'h',encoderImplementation:hw,powerEfficientEncoder:true,
   frameWidth:1920,frameHeight:1080,framesEncoded:60*n,bytesSent:500000*n,totalEncodeTime:.3*n}],
  ['in',{type:'inbound-rtp',kind:'video',codecId:'v',decoderImplementation:'libvpx',
   framesPerSecond:29.96,jitter:.012,packetsReceived:99*n,packetsLost:n,frameWidth:720,frameHeight:1280,
   framesDecoded:60*n,bytesReceived:250000*n,totalDecodeTime:.12*n}],
  ['audio',{type:'inbound-rtp',kind:'audio',codecId:'private',jitter:speech}],
  ['inactive',{type:'outbound-rtp',kind:'video',active:false,frameWidth:10000}]
 ]);
 await p.inspectRTC(s,t)
};
await read(1);
for(let i=0;i<=40;i++)s.insetMeter.add(50*i);
t=2000;await read(2);
assert.deepEqual(p.perfSample(),{cPath:1,cHot:0,cLoad:0,cCamW:1920,cCamH:1080,cCamFps:30,cTier:5,
 cTxFps:30,cTxW:1920,cTxH:1080,cTxCodec:1,cTxHw:0,cTxKbps:2000,cTxMs:5,
 cRxFps:30,cRxW:720,cRxH:1280,cRxCodec:2,cRxHw:3,cRxKbps:1000,cRxMs:2,
 cRtt:34,cJitter:12,cLost:10,cViewFps:20,cViewP95:50,cViewMax:50});
t+=2000;await read(3,'HardwareVideoEncoder',.120);
const stalled=p.perfSample();
assert.equal(stalled.cJitter,12,'video jitter stays separate from microphone jitter');
assert.equal(stalled.cLoad,1,'120 ms speech jitter sets the load flag');
assert.equal(stalled.cTxHw,2);assert.equal(stalled.cViewFps,0);
assert.equal(stalled.cViewMax,2000);assert.equal(stalled.cViewP95,undefined);
p.perfActive=false;assert(!s.perf);
t+=3200;assert(!p.urgent,"speech hold expires after the quiet interval");const pending=read(4);p.perfActive=true;
await pending;assert.equal(p.perfSample().cTxKbps,undefined,'ignore pre-opt-in report');
const avc=Uint8Array.of(0,0,0,1,103,66,224,31,0,0,1,104,1,0,0,1,101,3);
let chunk;
globalThis.VideoEncoder=globalThis.VideoDecoder=class {
 static async isConfigSupported(config){return {config,supported:true}}
 constructor(cb){this.cb=cb;this.encodeQueueSize=this.decodeQueueSize=0}
 configure(){}
 encode(f){
  t+=5;
  this.cb.output({timestamp:f.timestamp,type:'key',byteLength:2000,copyTo:b=>b.set(avc)})
 }
 decode(c){
  t+=4;
  this.cb.output({timestamp:c.timestamp,displayWidth:1280,displayHeight:720,close(){}})
 }
 close(){}
};
globalThis.VideoFrame=class{
 constructor(_,opts){Object.assign(this,opts);this.displayWidth=1280;this.displayHeight=720}
 close(){}
};
globalThis.EncodedVideoChunk=class {constructor(o){Object.assign(this,o)}};
const canvas=()=>({getContext:()=>({drawImage(){}})});
globalThis.document={createElement:canvas};
const relay=s.relay=new CallRelay({id:s.id,remote:canvas(),local:{videoWidth:1280,videoHeight:720},
 cap:{vp:true,camAvc:true,fhd:true,video:true},camera:()=>true,quality:()=>3,queued:()=>0,
 send(bytes){chunk=bytes;return true},painted(){},fail(err){assert.fail(err)}});
s.pc=null;s.mini=false;relay.started=true;p.perfActive=true;
const begin=t;
relay.draw(t);await new Promise(resolve=>setImmediate(resolve));
for(let i=0;i<20;i++){
 t=begin+20+i*50;chunk=null;relay.draw(t);assert(chunk);
 relay.receive(chunk.buffer)
}
t=begin+1000;
assert.deepEqual(p.perfSample(),{cPath:2,cHot:0,cLoad:0,cCamW:1920,cCamH:1080,cCamFps:30,cTier:5,
 cTxFps:20,cTxW:1280,cTxH:720,cTxCodec:1,cTxHw:1,cTxKbps:320,cTxMs:5,
 cRxFps:20,cRxW:1280,cRxH:720,cRxCodec:1,cRxHw:1,cRxKbps:320,cRxMs:4});
t+=2000;assert.equal(p.perfSample().cRxFps,0);
room.solo=true;assert.deepEqual(p.perfSample(),{});assert(!relay.perf);
room.solo=false;p.perfActive=true;room.code='different';assert.deepEqual(p.perfSample(),{});
relay.close();
console.log('Paired-call telemetry: RTC field allowlist, codec evidence, relay encode/decode timing, session boundaries OK');
