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

// A mobile WebCodecs driver can stop producing output after accepting
// the input, leaving encodeQueueSize at zero. A silent encoder must not
// keep accepting frames indefinitely or hold the camera's codec slot.
for(const queued of [0,1]){
 const up=new Uplink({round:5,game:'ice',pending:()=>0,write:()=>true},550,550);
 up.codec(true);
 const stuck=encoder;
 stuck.hold=true;up.video({},now+=40,.04,true);
 stuck.encodeQueueSize=queued;
 let jpeg=0;
 for(let i=0;i<30;i++){
  up.video({toBlob(cb){jpeg++;cb(null)}},now+=1000/30,.04,true);
  assert(up.pendingFrames.length<=2)
 }
 assert(stuck.closed&&up.failed&&jpeg>0);
 assert.equal(stuck.frames,queued?1:3);
 up.close()
}
{
 // A transient 90 ms stall should reduce the rate, not repeatedly
 // discard each delta and force a large key frame on the next tick.
 const packets=[],net={round:6,game:'blade',pending:()=>0,write:p=>packets.push(p[1])};
 const up=new Uplink(net,550,400);
 up.codec(true);
 let lag=90;
 encoder.encode=function(frame,opts){
  now+=lag;
  this.cb.output({type:opts.keyFrame?'key':'delta',timestamp:frame.timestamp,byteLength:30,copyTo(){}})
 };
 for(let i=0;i<12;i++)up.video({},now+=10,.04,true);
 assert.equal(packets.length,12);
 assert(packets.filter(k=>k===4).length>=10);
 up.refresh();lag=220;up.video({},now+=10,.04,true);
 assert.equal(packets.length,12,'late key must not enter the socket');
 lag=5;up.video({},now+=10,.04,true);
 assert.equal(packets.at(-1),3,'resume on a fresh key');
 up.close()
}
{
 let queued=0,writes=0,callback;
 const up=new Uplink({round:7,game:'ice',pending:()=>queued,write:()=>++writes},550,550);
 const capture=()=>{callback=null;up.video({toBlob(cb){callback=cb}},now+=45);assert(callback)};
 capture();await callback({size:200000});
 capture();await callback({size:8000,async arrayBuffer(){queued=32000;return new ArrayBuffer(8000)}});
 queued=0;capture();await callback({size:8000,async arrayBuffer(){now+=210;return new ArrayBuffer(8000)}});
 assert.equal(writes,0,'stale or oversized JPEG has no wire budget');
 capture();await callback(new Blob(['fresh']));
 assert.equal(writes,1);up.close()
}
{
 const {BoardCaster,GameViewer}=await import('../web/spectate-media.js');
 let copies=0,sent=0;
 const ctx={drawImage(){copies++},clearRect(){}};
 globalThis.document={createElement:()=>({getContext:()=>ctx})};
 const cast=new BoardCaster({round:9,vp:1,game:'drift',pending:()=>0,write:()=>++sent},
  {canvas:{width:2400,height:1350}});
 for(let i=0;i<480;i++)cast.afterDraw(now+=1000/120);
 const frames=sent,before=copies;
 for(let i=0;i<240;i++)cast.afterDraw(now+=1000/120);
 assert.equal(sent-frames,120);
 assert.equal(copies-before,120,'only scale the 60 fps stream on a 120 Hz display');
 cast.close();
 const viewer=new GameViewer({round:9,game:'ice',ready(){},sync(){},stall(){}},
  {getContext:()=>ctx},null);
 viewer.seq=7;
 let released=0;
 const start=copies;
 for(let i=1;i<=7;i++)viewer.put({displayWidth:550,displayHeight:550,timestamp:i*33333,close(){released++}});
 assert.equal(released,7);
 assert.equal(copies-start,2,'paint immediately, skip redundant uploads, then paint the latest');
 viewer.close()
}
console.log('Silent encoder, delayed key/delta, late JPEG, high-refresh board and burst recovery OK');

// Late software callbacks followed by idle-starved JPEG used to leave
// the spectator permanently without a picture, even after full recovery.
{
 const sent=[];
 let q=0;
 const up=new Uplink({game:'ice',round:7,spectator:true,pending:()=>q,write:b=>{
  sent.push([b[1],new DataView(b.buffer).getUint32(4)]);return true
 }},550,550);
 let jpeg;
 const surface={toBlob(cb){jpeg=cb}};
 up.codec(true);
 const first=encoder;
 for(let i=0;i<5;i++)up.video(surface,now+=50,.05,true);
 first.hold=true;up.video(surface,now+=50,.05,true);
 up.video(surface,now+=760,.05,true);up.video(surface,now+=50,.05,true);
 assert(first.closed&&up.failed&&jpeg);
 q=Infinity;up.video(surface,now+=3000,.05,true);
 assert.equal(first,encoder);
 q=0;up.video(surface,now+=50,.05,true);
 assert.notEqual(first,encoder);
 assert.deepEqual(sent.at(-1),[3,6]);
 await jpeg(new Blob(['late']));
 assert.equal(sent.length,6);
 up.codec(false);
 up.video(surface,now+=5000,.05,true);
 assert(!up.vp,'do not restart a codec unadvertised by the viewer');
 up.close();
 console.log('Movie spectator: recover with fresh key, no old callback or unwanted VP8 restart')
}
