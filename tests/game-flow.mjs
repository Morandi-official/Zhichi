// Deterministic delayed WebCodecs callbacks with the production receiver,
// sender, game stall watchdog and connection timer. No server or GPU.
import assert from 'node:assert/strict';
import {Uplink,Downlink} from '../web/games/flash/media.js';
import {draw} from '../web/games/flash/screen.js';
import {Link} from '../web/relay.js';
let now=10000;
Object.defineProperty(globalThis,'performance',{value:{now:()=>now},configurable:true});
globalThis.EncodedVideoChunk=class{constructor(opts){Object.assign(this,opts)}};
globalThis.VideoDecoder=class{
 constructor({output}){this.output=output;this.decodeQueueSize=0}
 configure(){}
 decode(chunk){this.stamp=chunk.timestamp}
 reset(){this.resets=(this.resets||0)+1;this.decodeQueueSize=0}
 close(){}
};
globalThis.VideoFrame=class{close(){this.closed=true}};
globalThis.VideoEncoder=class{
 constructor({output}){this.output=output;this.encodeQueueSize=0}
 configure(c){this.rate=c.bitrate}
 encode(f,o){this.key=o.keyFrame}
 close(){}
};
function frame(seq,type,w,h){
 const b=new ArrayBuffer(18),v=new DataView(b);
 v.setUint8(0,70);v.setUint8(1,type);v.setUint16(2,4);v.setUint32(4,seq);
 v.setUint16(14,w,true);v.setUint16(16,h,true);return b
}
function picture(timestamp){return {timestamp,close(){this.closed=true}}}
let recovered=0;
for(const [game,w,h] of [['blade',550,400],['ice',550,550],['box',640,480],['papa',700,416],['slime',640,480],['rabbit',720,450]]){
 const packets=[],actions=[];
 let q=0,requests=0,slow=true;
 const net={round:4,game,prefs:{},pending:()=>q,pressured:()=>slow,
   write:p=>{packets.push(p[1]);return true},act:m=>actions.push(m),sync:()=>requests++};
 const up=new Uplink(net,w,h);up.codec(true);
 const submit=type=>up.vp.output({type,byteLength:38,copyTo(){}});
 up.video({},now,.04,true);submit('key');
 q=43000;submit('delta');q=0;
 up.video({},now+=40,.04,true);assert(up.vp.key);
 submit('delta');submit('key');submit('delta');
 assert.deepEqual(packets,[3,3,4]);
 slow=false;up.peerUntil=now+2200;
 up.video({},now+=45,.04,true);assert.equal(up.vp.rate,620000);
 now+=4300;up.video({},now,.04,true);assert(up.vp.rate>620000);
 up.seq=21;up.refresh(true);now+=380;up.refresh(true);
 up.video({},now+=2300,.04,true);assert.equal(up.vp.rate,620000);
 up.close();
 for(const hz of [60,120]){
  for(let trial=0;trial<10;trial++){
   const fx={net,mem:{start:now-3000,repeat:0},seat:1,rtt:.041};
   const d=fx.mem.downlink=new Downlink(net,fx),v=d.decoder;
   d.receive(frame(1,3,w,h));
   const old=picture(v.stamp);
   d.receive(frame(3,4,w,h));assert(d.need);
   v.decodeQueueSize=4;
   d.receive(frame(4,3,w,h));assert(!d.need);assert.equal(v.resets,1);
   const at=requests;
   slow=true;
   // Stop at the real paint boundary, after the watchdog ran, to avoid
   // needing an HTML canvas in the unit test.
   const stop=Error('paint');
   // Reading the canvas to place the app buttons isn't a paint call.
   const c=new Proxy({canvas:{parentElement:null}},{
    get:(o,k)=>{if(k==='canvas')return o.canvas;throw stop},set:()=>true
   });
   for(let t=0;t<15+trial;t+=1000/hz){
    try{draw(game,c,{host:0},fx)}catch(e){if(e!==stop)throw e}
    now+=1000/hz
   }
   assert.equal(requests,at);assert(!d.need);
   assert.deepEqual(actions.at(-1),{k:256,slow:1});
   v.output(old);assert(old.closed);
   const fresh=picture(v.stamp);v.output(fresh);
   assert.equal(d.image,fresh);
   assert.equal(d.lastAt,now);d.close();assert(fresh.closed);recovered++;
  }
 }
}
// Embedded portrait games must be sampled during the engine's after-draw
// callback, before WebGL discards the framebuffer. A viewer never runs it.
{
 globalThis.window=globalThis;
 globalThis.CanvasRenderingContext2D=class {};
 const {Spectate}=await import('../web/spectate.js');
 const {GameViewer}=await import('../web/spectate-media.js');
 const samples=[],sent=[],messages=[];
 const ctx={drawImage(c){samples.push(c)},clearRect(){}};
 const canvas=()=>({width:0,height:0,getContext:()=>ctx,toBlob(cb){this.jpg=cb}});
 globalThis.document={createElement:canvas,querySelector:()=>null};
 const sand={canvas:null,ready:false,share(listener){this.sound=listener}};
 const session={g:{id:'sand'},solo:true,fx:{sand},canvas:canvas()};
 const watch=Object.assign(Object.create(Spectate.prototype),{
   link:{hello:true,ws:{bufferedAmount:0},send:(t,m)=>{messages.push(m);return true},media:b=>{sent.push(b);return true}},
   ui:{session:()=>session,room:()=>({}),phoneRoom:()=>({}),notice(){},blocked:()=>false},
   phone:{sync(){}},el:{},sid:4,game:'sand',own:true
 });
 watch.event({op:'start',sid:4,game:'sand',vp:1});
 assert(watch.active);
 const up=watch.cast.up;
 sand.onFrame();assert(!up.vp);
 sand.canvas={width:1080,height:2340};
 sand.onFrame();assert(!samples.length,'do not capture during startup');
 sand.ready=true;sand.onFrame();
 assert.deepEqual([up.width,up.height],[462,1000]);assert(up.vp.key);
 assert.equal(samples.length,1);assert.equal(samples[0],sand.canvas);
 assert(!session.caster,'the app canvas must not be captured');
 const sound=()=>sand.sound(new Float32Array([.1,.1,.2,.2]),48000);
 sound();assert.equal(sent[0][1],2);
 watch.paused(true);now+=200;sand.onFrame();sound();
 assert.equal(samples.length,1);assert.equal(sent.length,1);
 watch.paused(false);sand.onFrame();assert.equal(samples.length,2);
 watch.event({op:'refresh',sid:4,vp:0});now+=200;sand.onFrame();
 assert.deepEqual([up.width,up.height],[296,640]);assert(!up.vp);
 const pending=watch.cast.scaled.jpg,stale=sand.onFrame;
 watch.end();stale();await pending(new Blob(['late']));
 assert.equal(sent.length,1);assert.equal(samples.length,3);
 assert.deepEqual(messages.map(m=>m.on),[true,false]);assert(!sand.onFrame&&!sand.sound);
 const display=canvas();let ready=0;
 const view=new GameViewer({round:4,game:'sand',ready(){ready++},sync(){},stall(){}},display,{});
 try{
   view.receive(frame(1,3,462,1000));assert(!view.need);
   const remote={...picture(view.decoder.stamp),displayWidth:462,displayHeight:1000};
   view.decoder.output(remote);assert(remote.closed);assert.equal(ready,1);
   assert.deepEqual([display.width,display.height],[462,1000]);
   assert(!view.validSize(722,1000)&&!view.validSize(462,1002)&&!view.validSize(463,1000));
   assert(view.validSize(296,640)&&view.validSize(720,1000));
 }finally{view.close()}
 console.log('Sand: portrait WebGL source, audio, pause, VP8, JPEG and late frame cleanup OK')
}
const link=Object.assign(Object.create(Link.prototype),{
 lanes:{},
 ev:{gameStream:()=>true},history:[39,38,35,40],match:true,hello:true,
 beat:now,last:now,probe(){this.probes=(this.probes||0)+1},retry(){this.retried=true},
 ws:{readyState:1,close(){this.closed=true}}
});
link.resetMedia();
for(let i=0;i<24;i++){
 now+=500;link.observe(137);link.history.push(137);link.history.shift()
}
assert(link.pressured);
link.last=link.beat=now;
now+=4300;link.heartbeat();assert.equal(link.probes,1);assert(!link.retried);
now+=1000;link.heartbeat();assert(link.retried);
console.log('Flash: '+recovered+' delayed recoveries at 60/120 Hz, input feedback, stale VP8 suppression and bounded timeout OK');
