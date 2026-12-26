// Deterministic radio bursts and negative delivery receipts. No sockets,
// timed sleeps or camera/game assets are needed for this decoder contract.
import assert from 'node:assert/strict';
import {VideoLane} from '../web/video-lane.js';
import {GameViewer,NativeSandCaster} from '../web/spectate-media.js';
import {Uplink} from '../web/games/flash/media.js';
let now=5000;
Object.defineProperty(globalThis,'performance',{value:{now:()=>now},configurable:true});
globalThis.EncodedVideoChunk=class{constructor(fields){Object.assign(this,fields)}};
globalThis.VideoDecoder=class{
 constructor(cb){this.cb=cb;this.reset()}
 configure(){}
 reset(){this.decodeQueueSize=0;this.jobs=[]}
 decode(chunk){this.jobs.push(chunk)}
 close(){this.closed=true}
};
for(const game of ['papa','sand']){
 const avc=game==='sand',width=avc?672:700,height=avc?960:416;
 function packet(seq,key=false){
  const b=new Uint8Array(32),v=new DataView(b.buffer);
  b.set([70,key?3:4,0,8]);v.setUint32(4,seq);
  if(avc){
   v.setUint32(8,0x53415631);v.setUint16(12,width);v.setUint16(14,height);
   b.set([0,0,0,1,key?0x67:0x41,0x42,0xe0,0x1f],16)
  }else{
   v.setUint16(14,width,true);v.setUint16(16,height,true)
  }
  return b.buffer
 }
 for(const mode of ['four','gap','overflow','late','driver','newKey']){
  now+=1000;
  let requests=0,closed=0;
  const painted=[];
  const viewer=new GameViewer({round:8,game,ready(){},stall(){},sync(){requests++}},
   {getContext:()=>({clearRect(){},drawImage:f=>painted.push(f.timestamp/33333)})},null);
  const driver=()=>viewer.avc||viewer.decoder;
  function flush(){
   const d=driver();d.decodeQueueSize=0;
   for(const {timestamp} of d.jobs.splice(0))d.cb.output({
    timestamp,displayWidth:width,displayHeight:height,close(){closed++}
   })
  }
  viewer.receive(packet(1,true));flush();
  now+=135;
  const end=mode==='four'?5:mode==='gap'?4:10;
  for(let i=2;i<=end;i++){
   if(mode!=='driver')driver().decodeQueueSize=driver().jobs.length;
   if(i!==3||mode!=='gap')viewer.receive(packet(i))
  }
  assert(driver().jobs.length<=5);
  if(mode==='newKey')viewer.receive(packet(11,true));
  if(mode==='late')now+=100;
  flush();
  if(mode==='four'){
   assert.equal(requests,0);
   assert.equal(closed,5);
   assert.deepEqual(painted,[1,2,5]) // rapid middle frames release without uploading
  }else{
   assert.equal(requests,1);
   assert.equal(painted.at(-1),mode==='newKey'?11:mode==='late'?1:mode==='gap'?2:6)
  }
  assert.equal(viewer.decodeTickets.length,0);
  viewer.close()
 }
}
function lane(){
 const socket={readyState:1,bufferedAmount:0,send(){},close(){}};
 const owner={ws:{readyState:1},openBrowse:()=>socket,lanes:{}};
 const g=owner.lanes.G=new VideoLane(owner,'G');
 socket.onmessage({data:'ready'});
 return {g,reply:n=>socket.onmessage({data:Uint8Array.of(n).buffer})}
}
{
 const {g,reply}=lane(),asks=[];
 const host=new NativeSandCaster({vp:1,round:12,pending:()=>g.pending,write:b=>g.send(b)},
  {codec:on=>asks.push(on),shareVideo(){}},()=>true);
 const frame=key=>host.frame((key?'K:':'D:')+'AAAAAWdC4B8=',672,960,18);
 frame(true);frame(false);frame(true);reply(1);reply(2);
 assert.equal(asks.length,1,'later key already repairs the rejected delta');
 reply(1);frame(false);frame(false);reply(2);reply(2);
 assert.deepEqual(asks,[true,true],'one local key request per broken chain');
 frame(false);assert.equal(g.flight.length,0);
 frame(true);host.close();reply(2);
 assert.equal(asks.length,2,'late receipt must not touch a detached game');
 g.close()
}
{
 const {g,reply}=lane();
 globalThis.VideoEncoder=class{
  constructor(cb){this.cb=cb;this.encodeQueueSize=0}
  configure(){}
  close(){}
  encode(f,o){
   this.cb.output({type:o.keyFrame?'key':'delta',timestamp:f.timestamp,byteLength:24,copyTo(){}})
  }
 };
 globalThis.VideoFrame=class{constructor(_,o){this.timestamp=o.timestamp}close(){}};
 const host=new Uplink({game:'papa',round:14,spectator:true,pending:()=>g.pending,write:b=>g.send(b)},700,416);
 host.codec(true);
 host.video({},now+=40);reply(1);assert(!host.waitKey);
 host.video({},now+=40);reply(2);assert(host.waitKey&&host.wantKey);
 host.video({},now+=40);reply(1);assert(!host.waitKey);
 host.close();g.close()
}
console.log('Spectators: AVC/VP8 four-frame bursts, bounded driver work, tail expiry and scoped NACK repair OK');
