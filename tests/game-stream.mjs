// Exact-stage VP8 capability negotiation, automatic downgrade on pressure,
// and bounded hardware queues. No browser or camera is required.
import assert from 'node:assert/strict';
import {Uplink,Downlink} from '../web/games/flash/media.js';
let now=0,decoder,encoder,requests=0;
Object.defineProperty(globalThis,'performance',{value:{now:()=>now},configurable:true});
globalThis.VideoFrame=class{
 constructor(_,init){this.timestamp=init.timestamp}
 close(){}
};
globalThis.EncodedVideoChunk=class{constructor(o){Object.assign(this,o)}};
globalThis.VideoEncoder=class{
 static async isConfigSupported(config){
  assert.equal(config.hardwareAcceleration,'prefer-hardware');
  return {supported:config.width!==550,config}
 }
 constructor(cb){encoder=this;this.cb=cb;this.frames=0;this.encodeQueueSize=0}
 configure(config){this.config=config}
 encode(frame,opts){
  this.frames++;
  if(!this.hold)this.cb.output({
   timestamp:frame.timestamp,type:opts.keyFrame?'key':'delta',byteLength:24,
   copyTo(out){
    const v=new DataView(out.buffer);
    v.setUint16(14,this.config.width,true);
    v.setUint16(16,this.config.height,true)
   },config:this.config
  })
 }
 close(){this.closed=true}
};
globalThis.VideoDecoder=class{
 static async isConfigSupported(config){return {supported:true,config}}
 constructor(cb){decoder=this;this.cb=cb;this.decodeQueueSize=0}
 configure(config){this.config=config}
 reset(){this.decodeQueueSize=0}
 decode(chunk){this.cb.output({timestamp:chunk.timestamp,close(){}})}
 close(){this.closed=true}
};
for(const [game,w,h,ceiling,bitrate] of [
 ['ice',550,550,30,2100000],['blade',550,400,30,1650000],
 ['box',640,480,50,2900000],['slime',640,480,30,2350000],
 ['rabbit',720,450,25,2350000],['papa',700,416,30,2350000],['air',720,1000,60,4650000],
 ['drift',1280,720,60,4650000]
]){
 let delivered=0,slow=false;
 const net={round:2,game,board:['air','drift'].includes(game),pressured:()=>slow,
  write:data=>{d.receive(data.buffer);return true},pending:()=>0,sync:()=>requests++};
 const d=new Downlink(net,{}),up=new Uplink(net,w,h);
 d.present=()=>delivered++;
 up.codec(true);
 await new Promise(resolve=>setImmediate(resolve));
 function run(n){
  for(let i=0;i<n;i++){now+=1000/ceiling;up.video({},now,.04,true)}
 }
 run(ceiling*4);
 assert.equal(encoder.config.hardwareAcceleration,w===550?undefined:'prefer-hardware');
 assert.equal(encoder.config.framerate,ceiling);
 assert.equal(encoder.config.bitrate,bitrate);
 assert.equal(decoder.config.hardwareAcceleration,'prefer-hardware');
 const start=delivered;
 run(ceiling*2);
 assert.equal(delivered-start,ceiling*2);
 slow=true;run(3);
 assert.equal(encoder.config.framerate,game==='rabbit'?25:30);
 assert.equal(encoder.config.bitrate,net.board?880000:620000);
 slow=false;
 run(ceiling*3);
 assert.equal(encoder.config.bitrate,bitrate);
 if(w!==550){
  const old=encoder;old.cb.error();
  assert(old.closed&&!up.failed&&encoder!==old);
  assert.equal(encoder.config.hardwareAcceleration,undefined);
 }
 const old=decoder;old.cb.error();assert(old.closed&&decoder!==old);
 assert.equal(decoder.config.hardwareAcceleration,undefined);
 up.refresh();run(4);assert(!d.need);
 encoder.hold=true;
 run(5);assert(up.pendingFrames.length<=2);
 encoder.hold=false;run(12);
 assert(up.pendingFrames.length===0);
 up.close();d.close();
 console.log(game,ceiling,'fps,',bitrate,'bit/s, pressure and hardware fallback OK')
}
assert.equal(requests,8);
