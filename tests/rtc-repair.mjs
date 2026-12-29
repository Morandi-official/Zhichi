import assert from 'node:assert/strict';
import {alignPlayout,negotiatedRepair} from '../web/calls/repair.js';

function link(a,b){
 const localDescription=Object.freeze({sdp:a}),remoteDescription=Object.freeze({sdp:b});
 return negotiatedRepair(Object.freeze({localDescription,remoteDescription}))
}
for(const nl of ['\r\n','\n']){
 const s=['v=0','m=audio 9 UDP/TLS/RTP/SAVPF 111','a=rtcp-fb:111 nack',
  'm=video 9 UDP/TLS/RTP/SAVPF 96 97','a=rtpmap:96 H264/90000','a=rtcp-fb:96 nack',
  'a=rtcp-fb:96 nack pli','a=rtcp-fb:96 ccm fir','a=rtpmap:97 rtx/90000','a=fmtp:97 apt=96',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel','a=sctp-port:5000',''].join(nl);
 assert.equal(link(s,s),true);
 assert.equal(link(s,s.replace('96 nack','* nack')),true);
 assert.equal(link(s,s.replace('96 nack','97 nack')),false);
 assert.equal(link(s,s.replace('a=rtcp-fb:96 nack'+nl,'')),false);
 assert.equal(link(s,s.replace('video 9','video 0')),undefined);
 assert.equal(link(s,undefined),undefined);
 assert.equal(link(s,s+s),undefined);
}
console.log('Native repair negotiation observed without SDP changes');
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

const fast={videoReceiver:{jitterBufferTarget:0},peer:{video:true}};
function tick(i,fps,trip,lost=i*5,ssrc=2){
 alignPlayout(fast,{jitterBufferDelay:.1*i,jitterBufferEmittedCount:i*100,ssrc:1},i*1000,
  {framesPerSecond:fps,ssrc},trip,{getVideoPlaybackQuality:()=>({totalVideoFrames:i*60,droppedVideoFrames:lost})})
 return fast.videoReceiver.jitterBufferTarget
}
tick(1,60,.01);tick(2,30,.01);tick(3,60,.09);
assert.equal(tick(4,60,.01),0);assert.equal(tick(5,60,.01),0);
assert.equal(tick(6,60,.01),30);assert.equal(tick(7,60,.01),60);
assert.equal(tick(8,60,.01,35),60);assert.equal(tick(9,60,.1),40);
assert.equal(tick(10,60,.01),20);assert.equal(tick(11,60,.01,0),1);
assert.equal(tick(12,60,.01,5),1);assert.equal(tick(13,60,.01,10,3),1);
