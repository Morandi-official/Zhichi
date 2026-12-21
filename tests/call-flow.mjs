// Deterministic media callbacks. No network, camera, browser or timers.
import assert from 'node:assert/strict';
import {CallRelay,profiles} from '../web/calls/relay.js';

let clock=1000;
Object.defineProperty(globalThis,'performance',{value:{now:()=>clock}});
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
const canvas=()=>({
 width:0,height:0,
 getContext(){return {drawImage(){}}},
 toBlob(cb){this.finish=cb}
});
globalThis.document={createElement:canvas};
const {Phone}=await import('../web/calls/phone.js');
const id='13579bdf02468ace';

// Both spectating seats and a regular multiplayer session reach Phone.sync
// with phase=play. A user-selected tier survives congestion and recovery.
{
 const notices=[],configs=[];
 const link={ws:{bufferedAmount:0},ping:45,send(t,d){notices.push(d);return true}};
 const encodings=[{}];
 const sender={getParameters:()=>({encodings}),async setParameters(p){configs.push({...p.encodings[0]})}};
 const s={id,code:'test',phase:'talk',quality:3,tier:0,peer:{video:true},camera:{getSettings:()=>({width:1280,height:720})},sender};
 let draws=0;
 const phone=Object.assign(Object.create(Phone.prototype),{s,link,view:{draw(){draws++},update(){}}});
 for(const game of ['blade','ice','box','papa','slime','air','drift']){
  s.playing=false;s.quality=3;
  phone.sync({code:s.code,seat:0,players:[{},{online:true}],phase:'play',game});
  assert.equal(s.quality,1,game);
  assert.equal(configs.at(-1).maxBitrate,profiles[1].rate)
 }
 assert.equal(configs.length,1,'same active profile need not be reapplied');
 s.tier=4;phone.tune(s,true);assert.equal(s.quality,3);
 link.pressured=true;
 for(let i=0;i<5;i++){clock+=100;phone.tune(s)}
 assert.equal(s.quality,0);assert.equal(s.tier,4);
 assert.deepEqual(notices,[{id,op:'mode',data:{slow:true}}]);
 link.pressured=false;
 clock+=3000;phone.tune(s);assert.equal(s.quality,0);
 for(const tier of [1,2,3]){clock+=2500;phone.tune(s);assert.equal(s.quality,tier)}
 await phone.event({op:'mode',id:'wrong',data:{slow:true}});
 assert.equal(s.quality,3);
 const before=draws;
 await phone.event({op:'mode',id,data:{slow:true}});
 assert.equal(s.quality,0);assert.equal(notices.length,1,'do not echo peer feedback');
 assert.equal(draws,before,'feedback must keep the current touch target');
 s.tier=1;clock+=12000;phone.tune(s);assert.equal(s.quality,0);
 // Suppress the initial camera-on announcement as an overloaded peer
 // would. Reassert the latest mode after the queue drains and stop.
 s.peer.video=false;s.muted=false;notices.length=0;
 phone.announce(s);notices.length=0;
 link.ws.bufferedAmount=12000;clock+=2000;phone.tune(s);
 assert.equal(notices.length,0);
 link.ws.bufferedAmount=0;clock+=1000;phone.tune(s);
 assert.equal(notices.length,1);assert(notices[0].data.video);
 const lost=draws;
 await phone.event(notices[0]);assert(s.peer.video);assert.equal(draws,lost+1);
 clock+=4000;phone.tune(s);assert.equal(notices.length,2);
 await phone.event(notices[1]);assert.equal(draws,lost+1);
 clock+=4100;phone.tune(s);assert.equal(notices.length,2);
 phone.announce(s);s.camera=null;phone.announce(s);clock+=2000;phone.tune(s);
 assert.equal(notices.at(-1).data.video,false)
}

class Codec{
 constructor(cb){this.cb=cb;this.encodeQueueSize=this.decodeQueueSize=0;this.inputs=[]}
 configure(c){this.config=c}
 encode(frame,p){this.inputs.push([frame.timestamp,p.keyFrame])}
 decode(chunk){this.inputs.push(chunk)}
 emit(i){
  const [timestamp,key]=this.inputs[i];
  this.cb.output({timestamp,type:key?'key':'delta',byteLength:12,copyTo(){}})
 }
 close(){this.closed=true}
}
globalThis.VideoEncoder=globalThis.VideoDecoder=Codec;
globalThis.VideoFrame=class {constructor(canvas,{timestamp}){this.timestamp=timestamp}close(){}};
globalThis.EncodedVideoChunk=class {constructor(opts){Object.assign(this,opts)}};
function setup(){
 const o={id,cap:{vp:true,video:true},mic:{enabled:true},local:{videoWidth:640,videoHeight:360},
  level:1,queue:0,remote:canvas(),playing:()=>true,camera:()=>true,quality:()=>o.level,
  queued:()=>o.queue,packets:[],send(b){o.packets.push(b[1]);return true},
  asked:0,requestKey(){o.asked++},shown:0,painted(){o.shown++},fail(){assert.fail('unexpected fallback')}};
 const relay=new CallRelay(o);
 relay.started=true;
 return {o,relay}
}
{
 const {o,relay:r}=setup();
 const draw=(ms=80)=>r.draw(clock+=ms);
 o.queue=6000;draw();assert(!r.ve);
 r.speech(new Float32Array(320));assert.deepEqual(o.packets,[2]);
 o.queue=0;draw();const ve=r.ve;
 ve.emit(0);draw();draw();draw();
 assert.equal(ve.inputs.length,3,'two hardware jobs max even with encodeQueueSize=0');
 o.queue=9000;ve.emit(1);o.queue=0;draw(120);
 assert(ve.inputs[3][1],'replace a dropped reference');
 ve.emit(2);assert.deepEqual(o.packets,[2,3],'delta before recovery key output');
 ve.emit(3);draw();ve.emit(4);assert.deepEqual(o.packets,[2,3,3,4]);
 r.requestKey();draw();ve.emit(5);assert(ve.inputs[5][1]);
 r.requestKey();draw();assert(!ve.inputs[6][1],'throttle forced keys');
 // Moving to 540p on a 360p camera still changes the bitrate.
 o.level=2;draw();assert(ve.closed);assert.equal(r.ve.config.bitrate,profiles[2].rate);
 const count=o.packets.length;
 ve.emit(6);ve.cb.error();assert(!r.noVP);assert.equal(o.packets.length,count);
 const stale=r.ve;
 draw();draw(950);assert(stale.closed&&r.ve!==stale);
 stale.emit(0);assert.equal(o.packets.length,count);
 r.resetVideo();o.cap.vp=false;draw();
 const finish=r.sheet.finish;
 r.resetVideo();await finish(new Blob(['late-camera']));
 assert.equal(o.packets.length,count);r.close()
}
function packet(kind,seq){
 const b=new ArrayBuffer(30),v=new DataView(b);
 v.setUint8(0,67);v.setUint8(1,kind);new Uint8Array(b,2,8).set(Buffer.from(id,'hex'));
 v.setUint32(10,seq);v.setUint16(14,640);v.setUint16(16,360);
 if(kind===3){v.setUint16(24,640,true);v.setUint16(26,360,true)}
 if(kind===1)v.setUint16(18,0xffd8);
 return b
}
const frame=seq=>({timestamp:seq*40000,width:640,height:360,close(){this.closed=true}});
{
 const {o,relay:r}=setup();
 r.receive(packet(3,1));const vd=r.vd;
 r.receive(packet(4,3));r.receive(packet(4,4));assert.equal(o.asked,1);
 r.receive(packet(3,5));const late=frame(1);
 vd.cb.output(late);assert(late.closed);assert.equal(o.shown,0);
 vd.cb.output(frame(5));assert.equal(o.shown,1);
 clock+=560;vd.decodeQueueSize=3;
 r.receive(packet(4,6));assert.equal(o.asked,2);
 r.receive(packet(3,7));assert(vd.closed&&r.vd!==vd);
 vd.cb.output(frame(6));vd.cb.error();assert.equal(o.shown,1);
 r.vd.cb.output(frame(7));assert.equal(o.shown,2);
 let resolve;
 globalThis.createImageBitmap=()=>new Promise(done=>{resolve=done});
 r.receive(packet(1,8));const pic=frame(8);
 r.receive(packet(3,9));r.vd.cb.output(frame(9));
 resolve(pic);await Promise.resolve();
 assert(pic.closed);assert.equal(o.shown,3);
 const old=r.vd;r.close();old.cb.output(frame(10));assert.equal(o.shown,3)
}
console.log('Calls: adaptive tiers, voice priority, bounded camera work, key repair and late callbacks passed');
