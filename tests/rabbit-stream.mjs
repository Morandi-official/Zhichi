// Deterministic WebCodecs callbacks around the actual relay packets.
// A fast camera keeps running while Rabbit encodes degrade or stop.
import assert from 'node:assert/strict';
import {Uplink,RABBIT_AVC} from '../web/games/flash/media.js';
import {GameViewer} from '../web/spectate-media.js';
let now=5000,enc,dec,lag=0,drop=false,queue=0,frames=0;
Object.defineProperty(globalThis,'performance',{value:{now:()=>now},configurable:true});
globalThis.VideoFrame=class{
 constructor(_,opt){this.timestamp=opt.timestamp}
 close(){}
};
globalThis.VideoEncoder=class{
 constructor(cb){enc=this;this.cb=cb;this.encodeQueueSize=0;this.calls=0}
 configure(config){this.cfg=config}
 encode(frame,{keyFrame}){
  this.calls++;
  if(drop)return;
  const {width:w,height:h}=this.cfg,bytes=new Uint8Array(24);
  if(this.cfg.avc)bytes.set([0,0,0,1,keyFrame?0x67:0x41,0x42,0xe0,0x1f]);
  else{
   const v=new DataView(bytes.buffer);
   v.setUint16(6,w,true);v.setUint16(8,h,true)
  }
  now+=lag;
  this.cb.output({timestamp:frame.timestamp,type:keyFrame?'key':'delta',byteLength:bytes.length,
   copyTo:out=>out.set(bytes)})
 }
 close(){this.closed=true}
};
globalThis.EncodedVideoChunk=class{constructor(opt){Object.assign(this,opt)}};
globalThis.VideoDecoder=class{
 constructor(cb){dec=this;this.cb=cb;this.decodeQueueSize=0}
 configure(config){this.cfg=config}
 decode(chunk){
  if(chunk.type==='key'){
   const v=new DataView(chunk.data.buffer,chunk.data.byteOffset);
   this.w=this.cfg.codedWidth||v.getUint16(6,true);
   this.h=this.cfg.codedHeight||v.getUint16(8,true)
  }
  this.cb.output({timestamp:chunk.timestamp,displayWidth:this.w,displayHeight:this.h,close(){}})
 }
 close(){this.closed=true}
};
const packets=[],sync=[];
const net={round:19,game:'rabbit',vp:1,avc:true,calling:()=>true,pending:()=>queue,
 sync:(...args)=>sync.push(args),ready(){},stall(){},write:data=>{
  packets.push(data);viewer.receive(data.buffer);return true
 }};
const canvas={getContext:()=>({drawImage(){frames++},clearRect(){}})};
const viewer=new GameViewer(net,canvas,null);
assert.equal(viewer.supported(),1);
assert.equal(dec,undefined,'preserve the decoder slot for AVC');
const stream=new Uplink(net,720,450);
stream.codec(true);
assert.equal(enc.cfg.hardwareAcceleration,'prefer-hardware');
assert.equal(enc.cfg.avc.format,'annexb');
assert.equal(enc.cfg.framerate,25);
const step=(n=1)=>{for(let i=0;i<n;i++){now+=40;stream.video({},now,.04,true)}};
step(50);
assert.equal(frames,50);
assert.equal(new DataView(packets[0].buffer).getUint32(8),RABBIT_AVC);
assert.equal(dec.cfg.codec,'avc1.42e01f');
assert.equal(canvas.width,720);
assert.equal(canvas.height,450);
queue=20000;step(3);queue=0;
assert.equal(frames,50,'do not enqueue behind the call');
const stale=enc;
dec.cb.error();
assert.deepEqual(sync.pop(),[1,0]);
viewer.refresh();
assert.deepEqual(sync.pop(),[1,0],'retry a downgrade muted by a simultaneous pause');
stream.disableAvc();
assert(stale.closed);
assert.equal(enc.cfg.codec,'vp8');
lag=145;step(10);
assert.equal(frames,60,'slow VP8 deltas must survive or every frame becomes a key frame');
assert(packets.slice(-10).filter(p=>p[1]===4).length>=7);
assert.deepEqual([canvas.width,canvas.height],[512,320]);
assert(!sync.length);
lag=301;step(1);assert.equal(frames,60,'suppress a stale frame');
lag=8;step(165);
assert.deepEqual([canvas.width,canvas.height],[720,450]);
assert.equal(frames,225);
assert(!sync.length);
viewer.close();stream.close();
const stuck=new Uplink(net,720,450);
stuck.codec(true);drop=true;
const first=enc;
for(let i=0;i<40;i++){
 now+=40;stuck.video({toBlob:cb=>cb(null)},now,.04,true);
 assert(stuck.pendingFrames.length<=2)
}
assert(first.closed&&enc.closed&&first.calls<=3&&enc.calls<=3);
assert.equal(stuck.vp,null);
assert(stuck.failed);
stuck.close();
console.log('Rabbit stream: AVC 50/50, delayed VP8 10/10, adaptive size, queue and stale-frame guards, silent driver fallback OK');
