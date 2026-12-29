// Deterministic media callbacks. No network, camera, browser or timers.
import assert from 'node:assert/strict';
import {CallRelay,profiles,VoiceConverter} from '../web/calls/relay.js';
import {VoiceCapture,VoiceBuffer} from '../web/calls/audio-worklet.js';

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
 for(const game of ['blade','ice','box','papa','slime','rabbit','air','drift']){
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

// Browsing over a stable long-haul link: high base latency and a
// single queued page must not lock either camera to 180p.
{
 const s={id,quality:0,phase:'talk',tier:0,playing:false,mini:true,relay:{},peer:{video:true},camera:{}};
 const link={ping:219,ws:{bufferedAmount:0},send(){throw Error('false congestion feedback')}};
 const phone=Object.assign(Object.create(Phone.prototype),{s,link,view:{update(){}}});
 for(let i=0;i<12;i++){
  link.ws.bufferedAmount=i===2?116*1024:0;
  clock+=1000;phone.tune(s)
 }
 assert.equal(s.quality,3);
 link.ws.bufferedAmount=90000;clock+=1000;phone.tune(s);assert.equal(s.quality,3);
 clock+=1000;phone.tune(s);assert.equal(s.quality,2);
 link.ws.bufferedAmount=0;
 for(let i=0;i<4;i++){clock+=1000;phone.tune(s)}
 assert.equal(s.quality,3);
 s.tier=2;phone.tune(s,true);assert.equal(s.quality,1);
 for(let i=0;i<8;i++){clock+=1000;phone.tune(s)}
 assert.equal(s.quality,1,'keep user ceiling');
 s.tier=0;s.connected=true;s.relay=null;link.ws.bufferedAmount=96000;
 for(let i=0;i<7;i++){clock+=1000;phone.tune(s)}
 assert.equal(s.quality,3,'direct RTC must not depend on page upload')
}

// Existing settings migrate once. Keep the two internal recovery steps
// out of the picker, without turning an old preference into 1080p.
{
 const settings=new Map();
 globalThis.localStorage={getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)};
 const room=()=>({players:[{},{online:true,call:1}],seat:0,phase:'lobby'});
 const phone=Object.assign(Object.create(Phone.prototype),{room,draw(){},request(){}});
 for(const [stored,current] of [[1,2],[3,4],[0,0],[2,2],[4,4],[5,5]]){
  settings.set('duo_callQuality',String(stored));
  phone.open();assert.equal(phone.s.tier,current);clearTimeout(phone.s.timer);
  assert.equal(settings.get('duo_callQuality'),String(current));
  phone.s=null
 }
 delete globalThis.localStorage
}
{
 let dims={width:1080,height:1920};
 const link={ws:{bufferedAmount:0}},settings=[],limits=[];
 const camera={getSettings:()=>dims,async applyConstraints(c){
  settings.push(c);dims={width:c.width.ideal,height:c.height.ideal}
 }};
 const sender={getParameters:()=>({encodings:[{}]}),async setParameters(p){limits.push(p.encodings[0])},
  async getStats(){return [{type:'outbound-rtp',qualityLimitationReason:'bandwidth'}]}};
 const s={id,quality:2,tier:0,camera,connected:true,sender,peer:{fhd:true},pc:{},phase:'talk',captureHeight:1080};
 const phone=Object.assign(Object.create(Phone.prototype),{s,link,view:{draw(){},update(){}}});
 for(let i=0;i<12;i++){clock+=1000;phone.tune(s);await Promise.resolve()}
 assert(phone.congested,'RTC can signal pressure to screen sharing');
 assert.equal(s.quality,4);assert.equal(limits.at(-1).maxBitrate,3250000);
 assert.equal(limits.at(-1).scaleResolutionDownBy,1);
 assert.equal(limits.at(-1).maxFramerate,30);
 assert.equal(settings.length,0,'stable auto must not restart camera');
 phone.action('tier2');await Promise.resolve();
 assert.equal(s.quality,1);assert.equal(settings.at(-1).height.ideal,360);
 phone.action('tier5');await Promise.resolve();
 assert.equal(s.quality,4);assert.equal(settings.at(-1).width.ideal,1920);
 dims={width:1280,height:720};phone.tune(s);assert.equal(s.quality,3,'never upscale');
 s.peer.fhd=false;dims={width:1920,height:1080};phone.tune(s);await Promise.resolve();
 assert.equal(s.quality,3,'old peer');
 s.camera=null;s.sender=null;s.pc=null;clock+=5000;assert(!phone.congested);
 await phone.event({op:'mode',id,data:{audioLag:true}});assert(phone.congested);
 clock+=4000;assert(!phone.congested)
}

// Do not process 1080p camera frames indefinitely when the relay's own
// local encoder is saturated at 540p. A healthy RTC or a single spike
// should have no effect. Recover the selected tier once 720p stabilises.
{
 let dims={width:1920,height:1080};
 const requests=[];
 const camera={getSettings:()=>dims,async applyConstraints(opts){
  requests.push(opts);dims={width:opts.width.ideal,height:opts.height.ideal}
 }};
 const relay={fullHD:true};
 const s={id,quality:2,tier:5,lastTier:5,camera,connected:true,peer:{fhd:true},relay,phase:'talk',captureHeight:1080};
 const phone=Object.assign(Object.create(Phone.prototype),{s,link:{ws:{bufferedAmount:0}},view:{update(){}}});
 const tick=async(pressure,level)=>{
  clock+=1000;s.quality=level;s.raiseAt=clock+1500;
  relay.easeUntil=pressure?clock+1500:0;
  phone.tune(s);await Promise.resolve()
 };
 for(let i=0;i<4;i++)await tick(true,4);
 await tick(true,2);await tick(false,2);
 assert.equal(requests.length,0);
 for(let i=0;i<3;i++)await tick(true,2);
 assert.equal(requests.length,1);assert.equal(requests[0].height.ideal,720);
 assert.equal(requests[0].frameRate.ideal,30);
 for(let i=0;i<6;i++)await tick(false,3);
 assert.equal(requests.length,2);assert.equal(requests[1].height.ideal,1080);
 assert.equal(s.quality,4);assert.equal(s.tier,5);
 console.log('Camera: transient load, sustained local pressure and 1080p recovery OK')
}
// Continuous sampling and resampling. A simple "take every third sample"
// aliases the 12 kHz tone to audible 4 kHz on a 16 kHz peer.
{
 const packets=[];
 const recorder=new VoiceCapture(48000,packet=>packets.push(packet));
 for(let i=0;i<375;i++)recorder.take(Float32Array.from({length:128},(_,n)=>i*128+n));
 assert.equal(packets.length,50);
 for(const [i,packet] of packets.entries()){
  assert.equal(packet.length,960);
  assert(packet.every((s,n)=>s===i*960+n))
 }
 const tone=(hz,len=960)=>Float32Array.from({length:len},(_,n)=>Math.sin(2*Math.PI*hz*n/48000));
 const rms=pcm=>Math.sqrt(pcm.reduce((v,s)=>v+s*s,0)/pcm.length);
 const resampler=new VoiceConverter();
 const a=tone(12000);resampler.convert(a,48000,16000);
 const alias=rms(resampler.convert(a,48000,16000));
 assert(alias<.002,'stop-band rejection');
 const voice=tone(2500);resampler.convert(voice,48000,16000);
 const pass=resampler.convert(voice,48000,16000);
 assert.equal(pass.length,320);assert(Math.abs(rms(pass)-Math.SQRT1_2)<.01);
 assert.equal(resampler.convert(pass,16000,44100).length,882);
 assert.equal(resampler.convert(voice,48000,48000),voice);
 // Native render blocks arrive every 128 samples. Delay every third
 // network packet by ~10 ms; still get one continuous tone.
 const ring=new VoiceBuffer(48000),block=new Float32Array(128);
 let next=0,prev=0,maxStep=0,minRms=1;
 for(let n=0;n<750;n++){
  if(n*128>=next*960+(next%3===1?480:0))ring.push(tone(500),next++);
  ring.render(block);
  if(n>30)minRms=Math.min(minRms,rms(block));
  for(const v of block){maxStep=Math.max(Math.abs(v-prev),maxStep);prev=v}
 }
 assert(maxStep<.08&&minRms>.55);
 for(let i=0;i<100;i++){
  ring.render(block);
  for(const v of block){assert(Math.abs(v-prev)<.08);prev=v}
 }
 assert.equal(rms(block),0);
 assert(ring.target>50);
 for(let j=0;j<16;j++)ring.push(tone(500),next++);
 assert((ring.end-ring.pos)/48<=160,'bound audio backlog after a burst');
 ring.render(block);assert(Math.abs(block[0])<.01);
 console.log('Audio: 20ms capture, jitter, stall, fade, rate conversion and anti-aliasing OK',Math.round(20*Math.log10(alias/rms(a)))+' dB alias')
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
{
 const {o,relay:r}=setup();
 o.playing=()=>false;o.queue=116*1024;o.cap.wide=true;
 const sent=[];o.send=p=>{sent.push(p);return true};
 r.speech(new Float32Array(960),48000);
 assert.equal(sent[0].length,18+960,'24 kHz mono');
 const c=new DataView(sent[0].buffer);
 assert.equal(c.getUint16(14),24000);assert.equal(c.getUint16(16),480);
 o.cap.wide=false;r.speech(new Float32Array(960),48000);
 assert.equal(sent[1].length,18+640,'legacy PCM');
 o.queue=0;o.level=3;o.cap.vp=false;
 o.local={videoWidth:1280,videoHeight:720};
 r.draw(clock+=100);
 assert.equal(r.sheet.height,720,'JPEG can use full tier when VP8 is unavailable');
 await r.sheet.finish(new Blob([new Uint8Array(48000)]));
 assert.equal(sent[2][1],1);
 r.close()
}
{
 const {o,relay:r}=setup();
 o.playing=()=>false;o.level=3;o.local={videoWidth:1280,videoHeight:720};
 for(let i=0;i<2;i++){
  r.draw(clock+=380);
  r.ve.cb.output({timestamp:r.ve.inputs[i][0],type:'key',byteLength:99840});
  if(!i)assert(!r.slowUntil)
 }
 assert(r.slowUntil>clock,'oversize key retries force a lower tier');
 assert.equal(o.packets.length,0);r.close()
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
{
 const {o,relay:r}=setup();
 o.playing=()=>false;o.level=4;o.local={videoWidth:1920,videoHeight:1080};
 r.draw(clock+=100);assert.equal(r.ve.config.width,1280,'FHD requires peer support');
 o.cap.fhd=true;r.draw(clock+=100);assert.equal(r.ve.config.width,1920);
 r.ve.cb.error();r.draw(clock+=100);assert.equal(r.ve.config.width,1280,'keep VP8 after unsupported FHD');
 const fail=[];o.fail=k=>fail.push(k);
 const key=packet(3,1),v=new DataView(key);
 for(const [w,h] of [[1922,1080],[1920,1082],[1080,1920]]){
  v.setUint16(14,w);v.setUint16(16,h);v.setUint16(24,w,true);v.setUint16(26,h,true);
  r.receive(key);
  assert.equal(!!r.vd,w===1080)
 }
 r.vd.cb.error();assert.deepEqual(fail,['fhd']);
 r.receive(packet(3,2));assert(r.vd&&!r.noVD);
 r.close()
}
{
 const {o,relay:r}=setup(),sent=[];
 o.cap.camAvc=true;o.cap.fhd=true;o.level=3;
 o.local={videoWidth:1280,videoHeight:720,currentTime:.25};
 o.small=()=>true;o.send=p=>{sent.push(p);return true};r.avc=true;
 r.draw(clock+=150);
 assert.equal(r.ve.config.avc.format,'annexb');
 assert.equal(r.ve.config.hardwareAcceleration,'prefer-hardware');
 const seq=Uint8Array.of(0,0,0,1,103,66,0,40,0,0,1,104,1,0,0,1,101,3);
 r.ve.cb.output({timestamp:r.ve.inputs[0][0],type:'key',byteLength:seq.length,copyTo:b=>b.set(seq)});
 assert.equal(sent[0][1],6);
 r.draw(clock+=120);assert.equal(r.ve.inputs.length,1,'no duplicate camera frame');
 r.receive(sent[0].buffer);assert.equal(r.vd.config.codec,'avc1.420028');
 const picture={timestamp:40000,displayWidth:1280,displayHeight:720,close(){}};
 r.vd.cb.output(picture);
 assert.equal(o.remote.width,320);assert.equal(r.sourceWidth,1280);
 o.small=()=>false;r.vd.cb.output(picture);assert.equal(o.remote.width,1280);
 r.ve.cb.error();o.local.currentTime+=.05;r.draw(clock+=100);
 assert.equal(r.ve.config.codec,'vp8','hardware error must fall back');
 r.close()
}
{
 const s={id,quality:1,phase:'talk',tier:0,playing:true,connected:true,mini:true,relay:{fullHD:true},peer:{fhd:true,video:true},camera:{}};
 const link={ping:45,ws:{bufferedAmount:0},send(){return true}};
 const phone=Object.assign(Object.create(Phone.prototype),{s,link,view:{update(){}}});
 for(let i=0;i<8;i++){phone.tune(s);clock+=1000}
 assert(!s.gameHD);assert.equal(s.quality,1);
 for(let i=0;i<8;i++){phone.tune(s);clock+=1000}
 assert.equal(s.gameHD,true);assert.equal(s.quality,3);
 link.pressured=true;phone.tune(s);assert.equal(s.quality,0);assert.equal(s.gameHD,false);
 link.pressured=false;
 for(let i=0;i<20;i++){phone.tune(s);clock+=1000}
 assert.equal(s.gameHD,false,'hold off on another camera resize')
}
// 30 Hz camera + a 25 Hz game. Exercise a burst before and after encode,
// including mic priority, deadline expiry, in-flight references and hangup.
{
 const {o,relay:r}=setup();
 o.local={videoWidth:1280,videoHeight:720};o.level=3;
 const step=(ms=34)=>r.draw(clock+=ms);
 step();const ve=r.ve;ve.emit(0);
 o.queue=7200;step();
 o.queue=0;step();
 assert.equal(ve.inputs.length,2,'short game burst must not block the next camera frame');
 const normal={setTimeout,clearTimeout},timers=new Map();
 let tick=0;
 globalThis.setTimeout=(cb,ms)=>{timers.set(++tick,{cb,ms});return tick};
 globalThis.clearTimeout=id=>timers.delete(id);
 const drain=(delay=5)=>{
  assert.equal(timers.size,1);
  const [serial,{cb,ms}]=timers.entries().next().value;
  assert.equal(ms,5);timers.delete(serial);
  clock+=delay;cb()
 };
 try{
  o.queue=11000;ve.emit(1);r.speech(new Float32Array(320));
  assert.deepEqual(o.packets,[3,2],'speech never waits for camera');
  step(3);assert.equal(ve.inputs.length,2);
  drain();o.queue=0;drain();assert.deepEqual(o.packets,[3,2,4]);
  step(21);assert.equal(ve.inputs[2][1],false,'short overlap avoids replacement IDR');
  o.queue=11000;ve.emit(2);drain(24);
  assert(!timers.size&&r.blockDeltas,'late camera must not queue stale media');
  o.queue=0;step(90);assert(ve.inputs[3][1]);
  ve.emit(3);assert.deepEqual(o.packets,[3,2,4,3]);
  step();o.queue=12000;ve.emit(4);assert.equal(timers.size,1);
  r.close();assert.equal(timers.size,0,'cancel pending write on hangup')
 }finally{Object.assign(globalThis,normal)}
}
{
 const s={id,quality:4,phase:'talk',tier:5,lastTier:5,playing:true,connected:true,mini:true,
    relay:{fullHD:true},peer:{fhd:true,video:true},camera:{}};
 const link={ws:{bufferedAmount:0},send(){return true}};
 const phone=Object.assign(Object.create(Phone.prototype),{s,link,view:{update(){}}});
 await phone.event({op:'mode',id,data:{audioLag:true}});
 assert(phone.urgent,'the game uplink sees remote voice disruption');
 phone.tune(s);assert.equal(s.quality,3,'load feedback eases one tier at a time');
 assert.equal(s.tier,5,'retain selected tier');
 clock+=3300;assert(!phone.urgent);
 phone.tune(s);assert.equal(s.quality,4);
 link.pressured=true;phone.tune(s);assert.equal(s.quality,0,'real link pressure remains an emergency')
}
console.log('Calls: adaptive tiers, voice priority, bounded camera work, key repair and late callbacks passed');

// A front camera track may carry rotation and a mirror flag on Android.
// Simulate a 30 Hz sensor while the WebView preview presents at only 15 Hz.
{
 const {CallStats}=await import('../web/calls/stats.js');
 const {o,relay:r}=setup();
 const old=globalThis.MediaStreamTrackProcessor;
 let controller,normalised=0,released=0;
 const wait=()=>new Promise(done=>setImmediate(done));
 const track={};
 o.level=4;o.cap.fhd=true;o.playing=()=>false;
 o.local={videoWidth:1080,videoHeight:1920,srcObject:{getVideoTracks:()=>[track]},
  requestVideoFrameCallback(callback){this.callback=callback;return 1}};
 globalThis.MediaStreamTrackProcessor=class {
  constructor({track:t,maxBufferSize}){
   assert.equal(t,track);assert.equal(maxBufferSize,1);
   this.readable=new ReadableStream({start(c){controller=c}})
  }
 };
 r.g={drawImage(frame,x,y,w,h){
  assert.equal(frame.rotation,90);assert.equal(frame.flip,true);
  assert.deepEqual([x,y,w,h],[0,0,1080,1920]);normalised++
 }};
 r.perf=new CallStats(clock);
 try{
  r.source(track);
  for(let n=0;n<90;n++){
   clock+=1000/30;
   controller.enqueue({timestamp:Math.round(n*1e6/30),rotation:90,flip:true,displayWidth:1080,
    displayHeight:1920,close(){released++}});
   await wait();
   if(!(n%2))o.local.callback(clock,{mediaTime:n/30});
   assert.equal(r.ve.inputs.length,n+1);
   r.ve.emit(n)
  }
  assert.equal(normalised,90);assert.equal(released,90);
  assert.equal(o.packets.length,90);assert.match(r.summary(),/相机回调 30\.0/);
  r.perf=null;assert.doesNotMatch(r.summary(),/回调/);
  const enc=r.ve;
  r.g.drawImage=()=>{throw Error('no GPU import')};
  controller.enqueue({timestamp:3000000,rotation:90,displayWidth:1080,displayHeight:1920,close(){released++}});
  clock+=34;await wait();assert(!r.capture.active(clock));assert.equal(released,91);
  assert.equal(enc,r.ve);assert(!r.noVP,'unsupported surface is not a codec rejection')
 }finally{r.close();globalThis.MediaStreamTrackProcessor=old}
}
// A short game write that drains during a normal 20 ms hardware encode
// no longer costs an entire camera frame. Never overlap a sustained queue.
{
 const {o,relay:r}=setup();
 Codec.isConfigSupported=async config=>({supported:true,config});
 try{
  o.level=3;o.local={videoWidth:1280,videoHeight:720};
  r.draw(clock+=33);await new Promise(resolve=>setImmediate(resolve));
  for(let i=0;i<60;i++){
   o.queue=i?11200:0;
   const t=clock+=1000/30;
   r.draw(t,null,(i+1)/30);
   assert.equal(r.ve.inputs.length,i+1);
   clock+=20;o.queue=0;r.ve.emit(i);clock=t
  }
  assert.equal(o.packets.length,60);
  o.pressured=()=>true;o.queue=11200;r.draw(clock+=34);
  assert.equal(r.ve.inputs.length,60,'audio and control pressure veto camera overlap');
  o.pressured=()=>false;o.queue=28000;r.draw(clock+=35);
  assert.equal(r.ve.inputs.length,60,'larger queues still defer the camera')
 }finally{r.close();delete Codec.isConfigSupported}
}
// A decoder may accept chunks while decodeQueueSize stays at zero. Do
// not flood its private queue or replay every late image on a single tick.
{
 const {relay:r,o}=setup();
 r.receive(packet(3,1));const d=r.vd;
 for(let n=2;n<=5;n++){clock+=3;r.receive(packet(4,n))}
 assert.equal(d.inputs.length,5);
 clock+=100;
 for(let n=1;n<=5;n++){
  const picture=frame(n);d.cb.output(picture);assert(picture.closed)
 }
 assert.equal(o.shown,2,'the latest image is always rendered');
 assert.equal(r.decodeJobs.length,0);
 for(let n=6;n<=12;n++)r.receive(packet(4,n));
 assert.equal(d.inputs.length,10);assert.equal(o.asked,1);
 r.receive(packet(3,13));assert(d.closed);assert.equal(r.decodeJobs.length,1);
 r.vd.cb.output(frame(13));assert.equal(o.shown,3);
 r.receive(packet(4,14));clock+=10;r.receive(packet(4,15));r.vd.cb.output(frame(14));
 assert.equal(r.decodeAt,clock,'older completion cannot clear the watchdog of an outstanding frame');
 r.close();assert(!r.decodeJobs.length)
}
// TCP bursts and repeated key requests may replace a wedged hardware
// decoder repeatedly. Preserve its watchdog across same-mode retries.
{
 const {relay:r}=setup();
 Codec.isConfigSupported=async config=>({config,supported:true});
 try{
  const start=clock;
  for(let i=0;i<5;i++){
   clock=start+i*180;
   for(let j=0;j<5;j++)r.receive(packet(j?4:3,1+i*5+j));
   r.checkDecode(clock);assert(r.hwDecode&&r.vd)
  }
  clock=start+801;r.checkDecode(clock);assert(!r.vd);
  r.receive(packet(3,26));assert(!r.hwDecode,'stuck mode must reach fallback');
  r.close()
 }finally{delete Codec.isConfigSupported}
}
console.log('Rotated 1080p capture, game overlap, bounded decoder burst and fresh presentation passed');
// Slow camera callbacks while a game is consuming the UI thread must
// not permanently lock a proven codec into full-resolution JPEG.
{
 const {o,relay:r}=setup();
 o.local={videoWidth:1920,videoHeight:1080};o.level=4;o.cap.fhd=true;
 const draw=(ms=100)=>r.draw(clock+=ms);
 draw();r.ve.emit(0);draw();draw(900);draw(900);
 assert.equal(r.ve,null);assert(!r.noVP&&!r.noFHD);
 draw();assert.equal(r.ve.config.height,360);
 draw(900);assert(!r.ve);draw();assert(!r.ve);assert.equal(r.sheet.height,360);
 await r.sheet.finish(new Blob(['thumbnail']));
 assert.equal(o.packets.at(-1),1);
 draw(5100);assert.equal(r.ve.config.height,360);
 r.ve.emit(0);draw(5000);assert.equal(r.ve.config.height,1080);
 r.ve.cb.error();draw();assert.equal(r.ve.config.height,720);
 r.ve.cb.error();assert(r.noVP,'a real codec error must still revoke VP8');
 r.close()
}
{
 const {o,relay:r}=setup(),fail=[];
 o.fail=k=>fail.push(k);
 r.receive(packet(3,1));r.vd.cb.output(frame(1));
 r.receive(packet(4,2));clock+=900;r.checkDecode(clock);
 assert(!r.vd&&o.asked&&fail.length===0);
 r.receive(packet(3,3));clock+=900;r.checkDecode(clock);
 assert.deepEqual(fail,['vpBusy']);assert(!r.noVD);
 r.receive(packet(3,4));assert(!r.vd,'ignore stale keys during the cooldown');
 clock+=5200;r.receive(packet(4,5));assert(!r.vd,'never prime with a delta');
 r.receive(packet(3,6));assert(r.vd);r.vd.cb.output(frame(6));
 assert.equal(o.shown,2);
 r.receive(packet(4,7));clock+=900;r.checkDecode(clock);
 r.receive(packet(3,8));clock+=900;r.checkDecode(clock);
 assert.deepEqual(fail,['vpBusy','vpBusy']);assert(!r.noVD);
 clock+=10500;r.receive(packet(3,9));r.vd.cb.output(frame(9));assert.equal(o.shown,3);r.close()
}
{
 const {o,relay:r}=setup(),fail=[];
 o.fail=k=>fail.push(k);r.receive(packet(3,1));r.vd.cb.error();
 assert.deepEqual(fail,['vp']);assert(r.noVD,'explicit error is terminal');r.close()
}
{
 const {o,relay:r}=setup();
 o.local={videoWidth:1280,videoHeight:720};o.level=3;
 r.draw(clock+=100);r.ve.emit(0);
 const s={id,phase:'talk',relay:r,peer:o.cap};
 const phone=Object.assign(Object.create(Phone.prototype),{s});
 const hint=call=>phone.event({op:'mode',id:call,data:{vpBusy:true}});
 await hint(id+'1');assert(r.ve,'ignore stale calls');
 await hint(id);assert(!r.ve&&s.peer.vp);
 r.draw(clock+=90);assert(!r.ve&&r.sheet.height===360);
 await r.sheet.finish(new Blob(['cooldown']));
 assert.equal(o.packets.at(-1),1);r.speech(new Float32Array(320));
 assert.equal(o.packets.at(-1),2,'voice survives the video retry');
 clock+=4000;await hint(id);
 r.draw(clock+=1100);assert(r.ve&&r.ve.config.height===360);
 assert(r.ve.inputs[0][1],'first resumed picture must be a key');
 r.ve.emit(0);r.draw(clock+=3800);
 assert.equal(r.ve.config.height,720);
 for(const expected of [10000,20000,30000,30000]){
  await hint(id);assert.equal(r.peerWait-clock,expected);assert(!r.ve);
  clock+=expected-100;await hint(id);assert.equal(r.peerWait-clock,100);
  r.draw(clock+=150);assert(r.ve&&r.ve.config.height===360);
  r.ve.emit(0)
 }
 clock+=61000;await hint(id);assert.equal(r.peerWait-clock,5000);
 await phone.event({op:'mode',id,data:{noVP:true}});
 assert(!s.peer.vp);clock+=40000;await hint(id);assert(!s.peer.vp);
 r.close()
}
console.log('Camera codec stalls: bounded retries, true rejection, key-frame recovery passed');
// Simulate Chrome leaving a JPEG in the idle queue behind another activity.
// Exercise old callbacks, active codec handoff and low-power recovery without
// actually scheduling timers or accessing a real camera.
{
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const {o,relay:r}=setup();
 const photo=new Blob(['stale']);
 const sent=[];
 o.send=b=>{sent.push(b);return true};
 o.level=3;o.cap.vp=false;
 o.local={videoWidth:720,videoHeight:1280};
 let reads=0,pending=0,slow=0;
 const data='data:image/jpeg;base64,'+btoa('new-frame');
 r.sheet.toDataURL=()=>{reads++;clock+=slow;return data};
 r.sheet.toBlob=cb=>{pending++;r.sheet.finish=cb};
 r.draw(clock+=100);
 assert.equal(r.sheet.height,1280);
 const late=r.sheet.finish;
 r.draw(clock+=225);
 assert.equal(reads,0);
 o.queue=9000;r.draw(clock+=15);assert.equal(reads,0);
 o.queue=0;r.draw(clock+=100);await tick();
 assert.equal(reads,1);assert.equal(pending,1);
 assert.equal(r.sheet.height,640);assert.equal(r.sheet.width,360);
 assert.equal(sent.length,1);assert.equal(sent[0][1],1);
 assert.equal(Buffer.from(sent[0].slice(18)).toString(),'new-frame');
 r.draw(clock+=4900);await tick();
 assert.equal(reads,2);assert.equal(pending,1,'never pile up idle JPEGs');
 await late(photo);assert.equal(sent.length,2,'old callback cannot send');
 r.draw(clock+=4500);assert.equal(pending,2);assert.equal(r.sheet.height,1280);
 const resumed=r.sheet.finish;
 await late(photo);assert.ok(r.wait,'old callback cannot destroy a new job');
 clock+=290;await resumed(photo);assert.equal(sent.length,2,'expired JPEG');
 slow=12;
 r.draw(clock+=100);await tick();assert.equal(reads,3);
 r.draw(clock+=220);await tick();assert.equal(reads,3,'slow sync readback has a cooldown');
 slow=0;
 r.draw(clock+=190);await tick();assert.equal(reads,4);
 o.cap.vp=true;r.draw(clock+=150);assert(r.ve,'codec can recover despite JPEG delay');r.close()
}
{
 const {o,relay:r}=setup();
 o.cap.vp=false;
 r.sheet.toDataURL=()=>'data:image/jpeg;base64,'+btoa('new-frame');
 r.draw(clock+=100);const late=r.sheet.finish;
 r.draw(clock+=300);r.close();await late(new Blob(['late']));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(o.packets.length,0,'no JPEG after closing the call')
}
{
 const {o,relay:r}=setup();
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const factory=document.createElement;
 const ordinary=r.sheet;
 let draws=0,reads=0;
 document.hidden=true;
 document.createElement=()=>({
  getContext(type,options){
   assert.equal(type,'2d');assert(options.willReadFrequently);
   return {drawImage(){draws++;clock+=26}}
  },
  toDataURL(){reads++;return 'data:image/jpeg;base64,'+btoa('tiny')}
 });
 try{
  o.cap.vp=false;r.draw(clock+=100);const old=ordinary.finish;
  r.draw(clock+=260);await tick();
  assert.equal(reads,1);assert.equal(draws,1);
  assert.equal(r.sheet,ordinary);assert.notEqual(r.rescue.canvas,ordinary);
  r.draw(clock+=180);assert.equal(reads,1);
  r.draw(clock+=220);await tick();assert.equal(reads,2);
  await old(new Blob(['stale']));assert.equal(reads,2);
  o.cap.vp=true;r.draw(clock+=250);assert(r.ve,'hardware recovery unaffected');
  r.close()
 }finally{document.createElement=factory;delete document.hidden}
}
console.log('PASS stalled idle JPEG, delayed completion, packet bounds, codec recovery and call end')
{
 const {o,relay:r}=setup();
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 o.cap.vp=false;
 let available=1;
 r.sheet.toDataURL=()=>available?'data:image/jpeg;base64,'+btoa('x'.repeat(available)):'data:,';
 r.draw(clock+=120);const late=r.sheet.finish;
 available=99000;
 r.draw(clock+=235);await tick();assert.equal(o.packets.length,0,'oversize never goes on wire');
 assert.ok(!r.wait);
 available=0;
 r.draw(clock+=400);await tick();
 assert.equal(o.packets.length,0,'invalid data URL is not a camera packet');
 await late(new Blob(['old']));
 r.draw(clock+=1200);assert.ok(r.wait);
 await r.sheet.finish(new Blob(['recovered']));
 assert.deepEqual(o.packets,[1]);r.close()
}
