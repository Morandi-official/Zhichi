// Android/WebView transceiver ordering and read-only, per-call telemetry.
import assert from 'node:assert/strict';

let now=100;
Object.defineProperty(globalThis,'performance',{value:{now:()=>now}});
globalThis.window=globalThis;
globalThis.Duo={};
globalThis.CanvasRenderingContext2D=class {};
globalThis.MediaStream=class {};
const {Phone}=await import('../web/calls/phone.js');
const vp={mimeType:'video/VP8'},rtx={mimeType:'video/rtx'},fec={mimeType:'video/ulpfec'};
const avc=(id,mode=1)=>({mimeType:'video/H264',sdpFmtpLine:'level-asymmetry-allowed=1; packetization-mode='+mode+';profile-level-id='+id});
const compatible=avc('42E01F'),other=avc('64001f'),single=avc('42E01F',0);
const receive=Object.freeze([vp,rtx,other,single,compatible,fec]);
const send=Object.freeze([vp,rtx,avc('42e02a'),single,fec]);
let available=send,unsupported=false;
globalThis.RTCRtpSender={getCapabilities:()=>({codecs:available})};
globalThis.RTCRtpReceiver={getCapabilities:()=>({codecs:receive})};
globalThis.RTCPeerConnection=class {
 constructor(){this.tr=[]}
 addTransceiver(track){
  const kind=track.kind||track;
  const t={receiver:{track:{kind}},sender:{async replaceTrack(){}},
   setCodecPreferences(list){
    if(unsupported)throw Error('WebView refuses overridden preferences');
    this.list=list
   }};
  this.tr.push(t);return t
 }
 getTransceivers(){return this.tr}
 async setRemoteDescription(d){this.remoteDescription=d;this.addTransceiver('audio');this.addTransceiver('video')}
 async setLocalDescription(d){this.localDescription={toJSON:()=>d}}
 async createOffer(){return this.make('offer')}
 async createAnswer(){return this.make('answer')}
 make(type){this.atCreation=this.tr[1].list;return {type,sdp:'owned by RTC'}}
};
async function session(caller){
 const s={id:'test',phase:'talk',caller,peer:{video:true},mic:{kind:'audio'},camera:{kind:'video'},candidates:[]};
 const sent=[];
 const p=Object.assign(Object.create(Phone.prototype),{s,view:{remote:{}},tune(){},send(s,op,d){sent.push([op,d])}});
 await p.rtc(s);
 clearTimeout(s.deadline);
 if(!caller)await p.event({op:'offer',id:s.id,data:{sdp:'remote SDP'}});
 assert.equal(s.pc.tr[0].list,undefined);
 const type=caller?'offer':'answer';
 assert.deepEqual(sent,[[type,{type,sdp:'owned by RTC'}]]);
 s.connected=true;
 return p
}
for(const caller of [true,false]){
 const p=await session(caller);
 assert.deepEqual(p.s.pc.atCreation,[compatible,vp,rtx,other,single,fec]);
 assert.equal(p.s.pc.atCreation[0],compatible);
}
available=[vp,rtx];
assert.equal((await session(true)).s.pc.atCreation,undefined);
available=send;
unsupported=true;
assert.equal((await session(false)).s.pc.atCreation,undefined);
unsupported=false;

const p=await session(true),s=p.s;
const samples=new Map([
 ['v',{type:'codec',mimeType:'video/H264'}],
 ['w',{type:'codec',mimeType:'video/VP8'}],
 ['out',{type:'outbound-rtp',kind:'video',framesPerSecond:29.6,encoderImplementation:'MediaCodec',powerEfficientEncoder:true,codecId:'v'}],
 ['in',{type:'inbound-rtp',kind:'video',framesPerSecond:24,decoderImplementation:'libvpx',powerEfficientDecoder:false,codecId:'w'}],
 ['a',{type:'outbound-rtp',kind:'audio',qualityLimitationReason:'cpu'}],
 ['stopped',{type:'outbound-rtp',kind:'video',active:false,qualityLimitationReason:'bandwidth'}]
]);
s.pc.getStats=async()=>samples;
await p.inspectRTC(s,now);
assert.equal(p.rtcSummary,'发送 H.264 · MediaCodec · 高能效 · 30 帧/秒，接收 VP8 · libvpx · 非高能效 · 24 帧/秒');
assert.equal(s.rtcLimited,false);
s.camera=null;
assert.match(p.rtcSummary,/^接收/);
samples.set('in',{type:'inbound-rtp',kind:'video',codecId:'v'});
await p.inspectRTC(s,now+=2000);
assert.equal(p.rtcSummary,'接收 H.264');
s.peer.video=false;assert.equal(p.rtcSummary,'');
s.peer.video=true;
now+=5500;assert.equal(p.rtcSummary,'');
let done;
s.pc.getStats=()=>new Promise(resolve=>{done=resolve});
const pending=p.inspectRTC(s,now);
s.pc=null;
done(samples);await pending;
assert.equal(p.rtcSummary,'');
assert.equal(s.rtcSample.at,2100);
console.log('WebRTC AVC offer/answer, fallbacks and observed bidirectional stats OK');
