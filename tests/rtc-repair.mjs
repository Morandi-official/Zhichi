import assert from 'node:assert/strict';
import {alignPlayout,RepairWatch,repairDescription,feedback} from '../web/calls/repair.js';

for(const nl of ['\r\n','\n']){
 const sdp=['v=0','a=group:BUNDLE 0 1','m=audio 9 UDP/TLS/RTP/SAVPF 111','a=rtcp-fb:111 nack',
  'm=video 9 UDP/TLS/RTP/SAVPF 96 97','a=rtpmap:96 H264/90000','a=rtcp-fb:96 nack',
  'a=rtcp-fb:96 nack pli','a=rtcp-fb:96 ccm fir','a=rtpmap:97 rtx/90000','a=fmtp:97 apt=96',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel','a=sctp-port:5000',''].join(nl);
 const offer={type:'offer',sdp};
 assert.deepEqual(feedback(sdp),['96']);
 const low=repairDescription(offer,false);
 assert.equal(low.sdp,sdp.replace('a=rtcp-fb:96 nack'+nl,''));
 assert.deepEqual(feedback(low.sdp),[]);
 assert.deepEqual(repairDescription(low,true,sdp),offer);
 assert.deepEqual(repairDescription(low,true,sdp,low.sdp),low);
 assert.equal(repairDescription(low,true,sdp.replace('H264','VP8')),low);
 assert.equal(repairDescription(offer,true,sdp),offer);
 const multi={...offer,sdp:sdp+sdp};
 assert.equal(repairDescription(multi,false),multi);
 assert.equal(repairDescription({},false).sdp,undefined)
}
const w=new RepairWatch();
function score(i,{lost=0,pli=0,rtt=.145,v=205,a=90,nack=2,risk=false,id=1}={}){
 return w.sample({ssrc:id,packetsLost:lost,packetsReceived:i*100,nackCount:i*nack,
  pliCount:pli,freezeCount:0,jitter:.013,jitterBufferDelay:i*v*.03,jitterBufferEmittedCount:i*30},
  {jitterBufferDelay:i*a*.05,jitterBufferEmittedCount:i*50},i*1200,rtt,risk)
}
for(let i=1;i<=7;i++)assert.equal(score(i),0);
assert.equal(score(8),2);
assert.equal(score(9,{lost:1,pli:1}),-1);
assert.equal(score(10,{lost:4,pli:1}),-1);
assert.equal(score(11,{id:2}),0);
for(const inputs of [{v:75},{a:230},{nack:0},{rtt:.4},{risk:true},{lost:2}]){
 w.reset();
 for(let i=1;i<=12;i++)assert.notEqual(score(i,inputs),2);
}
console.log('Video-only feedback, codec and stream boundaries, loss and voice guards passed');
// A link that recovered naturally never needs to drop protection.
w.reset();
for(let i=1;i<=5;i++)score(i);
for(let i=6;i<19;i++)assert.notEqual(score(i,{v:15,nack:0}),2);

globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
const {Phone}=await import('../web/calls/phone.js');
const full=['v=0','m=video 9 UDP/TLS/RTP/SAVPF 96','a=rtpmap:96 H264/90000','a=rtcp-fb:96 nack','a=rtcp-fb:96 nack pli',''].join('\r\n');
function endpoint(caller){
 const tick=performance.now();
 const q=[],pc={localDescription:null,remoteDescription:{sdp:full},signalingState:'stable',
  async createOffer(){return {type:'offer',sdp:this.localDescription?.sdp||full}},
  async createAnswer(){return {type:'answer',sdp:this.remoteDescription.sdp}},
  async setLocalDescription(d){
   this.signalingState=d.type==='offer'?'have-local-offer':'stable';
   if(d.type!=='rollback')this.localDescription={...d,toJSON(){return {...d}}}
  },
  async setRemoteDescription(d){this.remoteDescription=d;this.signalingState=d.type==='offer'?'have-remote-offer':'stable'}
 };
 const s={id:'demo',connected:true,phase:'talk',pc,caller,candidates:[],watch:new RepairWatch(),
   partnerAt:tick,localAt:tick,partnerLink:2,localLink:1,camera:{},peer:{video:true},repair:true,initial:full};
 const p=Object.assign(Object.create(Phone.prototype),{s,q,send(s,op,data){q.push({op,id:s.id,data});return true}});
 return p
}
const a=endpoint(true),b=endpoint(false);
await a.balance(a.s);
assert.equal(a.s.pending.rev,1);
const offer=a.q.shift();
await b.event(offer);
assert.equal(b.s.repair,false);
const stale=b.q.shift(); // dropped answer
a.retryLink(a.s,a.s.pending.due);
await b.event(a.q.shift());
await a.event(b.q.shift());
assert.equal(a.s.repair,false);
a.s.partnerLink=-1;
await a.balance(a.s);
assert.equal(a.s.pending.rev,2);
await a.event(stale);
assert.equal(a.s.pending.rev,2);
await b.event(a.q.shift());await a.event(b.q.shift());
assert(a.s.repair&&b.s.repair&&a.s.locked&&b.s.locked);
await b.event(offer);
assert.equal(b.q.length,0);
const d=endpoint(true);
await d.balance(d.s);
for(let i=0;i<3;i++)d.retryLink(d.s,d.s.pending.due);
assert.equal(d.q.length,3);
assert.equal(d.s.pc.signalingState,'stable');assert(d.s.locked&&d.s.repair);
const g=endpoint(true);
g.s.partnerAt-=10500;
await g.balance(g.s);assert(!g.s.pending);
g.resetLink(g.s);g.s.partnerAt=performance.now();await g.balance(g.s);assert(!g.s.pending);
const h=endpoint(true);
h.s.pc.setLocalDescription=async()=>{throw Error('unsupported')};
await h.balance(h.s);assert(h.s.locked&&h.s.pc&&h.s.repair);
console.log('Same-call renegotiation, stale and dropped answers, rollback, flip and unsupported WebView passed');
const videoReceiver={jitterBufferTarget:0},playout={videoReceiver,peer:{video:true}};
function audio(i,delay,id=1){alignPlayout(playout,{jitterBufferDelay:delay,jitterBufferEmittedCount:i*100,ssrc:id},i*1200)}
audio(1,12);assert.equal(videoReceiver.jitterBufferTarget,0);
audio(2,24);assert.equal(videoReceiver.jitterBufferTarget,30);
for(let i=3;i<=10;i++)audio(i,35*i);
assert.equal(videoReceiver.jitterBufferTarget,115);
audio(11,350.5);assert.equal(videoReceiver.jitterBufferTarget,95);
audio(12,2,4);audio(17,4,4);assert.equal(videoReceiver.jitterBufferTarget,95);
audio(18,6,4);assert.equal(videoReceiver.jitterBufferTarget,75);
const legacy={playoutDelayHint:0};
playout.videoReceiver=legacy;audio(19,8,4);assert.equal(legacy.playoutDelayHint,.055);
console.log('Voice timing hint: bounded, rate limited and sample-safe');
