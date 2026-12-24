// Use the real guest watchdog, pad capability bit, encoder and decoder
// callbacks. Advance a synthetic clock without making a camera or server.
import assert from 'node:assert/strict';
import {Uplink,Downlink} from '../web/games/flash/media.js';
import {draw} from '../web/games/flash/screen.js';
import {assist} from '../web/games/flash/menus.js';

let clock=200,encodeCount=0,decodeCount=0;
Object.defineProperty(globalThis,'performance',{value:{now:()=>clock},configurable:true});
globalThis.VideoFrame=class{
 constructor(_,o){this.timestamp=o.timestamp}
 close(){}
};
globalThis.EncodedVideoChunk=class{constructor(o){Object.assign(this,o)}};
globalThis.VideoEncoder=class{
 constructor(cb){this.cb=cb;this.encodeQueueSize=0;encodeCount++}
 configure(cfg){this.cfg=cfg;assert.equal(cfg.framerate,30)}
 encode(frame,{keyFrame}){
  if(this.hold)return;
  this.cb.output({timestamp:frame.timestamp,type:keyFrame?'key':'delta',byteLength:20,copyTo(data){
   const v=new DataView(data.buffer,data.byteOffset);
   v.setUint16(6,550,true);v.setUint16(8,400,true)
  }})
 }
 close(){this.closed=true}
};
globalThis.VideoDecoder=class{
 constructor(cb){this.cb=cb;this.decodeQueueSize=0;decodeCount++}
 configure(cfg){this.cfg=cfg}
 reset(){this.decodeQueueSize=0}
 decode({timestamp}){
  if(this.hold)return;
  this.cb.output({timestamp,displayWidth:550,displayHeight:400,close(){}})
 }
 close(){this.closed=true}
};
globalThis.createImageBitmap=async()=>({width:550,height:400,close(){}});
const screen={canvas:{width:1280,height:720},drawImage(){},save(){},restore(){},measureText(){return {width:70}},fillText(){},fillRect(){}};
const source={toBlob(callback){callback(null)}};

function pair(){
 const sent=[],keys=[],ads=[],pics=[];
 const base={game:'blade',round:20,calling:()=>true,prefs:{},pending:()=>0};
 const host=new Uplink({...base,write(data){
  sent.push(data[1]);
  if(!state.drop)guest.receive(data.buffer);
  return true
 }},550,400);
 const net={...base,act:({k})=>{ads.push(k);host.codec(!!(k&256))},sync:()=>{
   keys.push(clock);host.refresh(true)
 }};
 const guest=new Downlink(net,{});
 const mem={start:clock,downlink:guest,repeat:0,geom:{W:1280,H:720},layout:{panel:{paint(){},controls(){}}}};
 const state={host,guest,ads,keys,sent,pics,mem,tick(n=1){
   for(let i=0;i<n;i++){
    clock+=1000/30;
    draw('blade',screen,{host:0,keys:[0,0]},{net,seat:1,mem});
    host.video(source,clock,.081,true)
   }
  },close(){host.close();guest.close()}};
 guest.present=()=>pics.push(clock);
 state.tick(40);
 assert.equal(pics.length,40);
 return state
}

// An interrupted link must not be diagnosed as a codec failure. Test
// interruptions longer than 4.4 s, then a complete pause with no RAFs.
{
 const p=pair(),enc=p.host.vp,dec=p.guest.decoder;
 p.drop=true;p.tick(161);
 assert.equal(p.guest.decoder,dec,'5.37 s without packets must not switch to JPEG');
 assert.equal(p.host.vp,enc);
 assert(p.ads.every(k=>k&256));assert(p.keys.length<=16);
 p.drop=false;p.tick(12);
 assert(p.pics.length>40,'no fresh picture after reconnection');
 p.tick(45);
 const before=p.pics.length;
 clock+=6500;p.host.refresh();p.guest.refresh();p.tick(35);
 assert.equal(p.guest.decoder,dec);
 assert.equal(p.host.vp,enc);
 assert.equal(p.pics.length,before+35);
 p.close()
}
// A missing picture must not keep redrawing the entire screen at
// display frequency during a call. The HUD still updates on a touch.
{
 const p=pair();let paints=0;
 p.mem.layout.panel.paint=()=>paints++;
 p.drop=true;
 p.tick(60);
 assert(paints<6);
 p.guest.image.close();p.guest.image=null;paints=0;
 p.tick(60);
 assert(paints>0&&paints<6);
 const before=paints;
 p.mem.pad.mask=8;p.tick();
 assert.equal(paints,before+1);
 p.close()
}
// The dedicated game lane reports Infinity under backpressure. A long
// blackout prevents new encodes and must not consume the decoder budget.
{
 const p=pair(),{host,guest}=p,enc=host.vp,dec=guest.decoder;
 let backlog=true;
 host.net.pending=()=>backlog?Infinity:0;
 p.tick(164);
 assert.equal(p.sent.length,40);
 assert.equal(guest.decoder,dec);
 assert.equal(host.vp,enc);
 backlog=false;p.tick(30);
 assert.equal(p.sent[40],3);
 assert.equal(p.pics.length,70);
 p.close()
}
// Missing one reference triggers a key request without ignoring all
// subsequent frames, even when the game remains in the same round.
{
 const p=pair();
 p.drop=true;p.tick();p.drop=false;p.tick(10);
 assert.equal(p.keys.length,1);
 assert.equal(p.sent[42],3);
 assert.equal(p.pics.length,49);
 p.close()
}
// A jitter burst can exceed the API queue before a single decoder
// callback runs. Preserve the freshest valid predecessor of a missing
// reference, but never display an old tail after a fresh key or a stall.
for(const mode of ['four','periodic','overflow','late','new-key','driver']){
 const p=pair(),d=p.guest.decoder;
 const submit=d.decode.bind(d),queue=[];
 d.decode=chunk=>{
  queue.push(chunk);
  if(mode!=='driver')d.decodeQueueSize=queue.length
 };
 // Simulate a burst of delayed VP8 deltas in one event loop turn.
 const send=p.host.net.write,burst=[];
 p.host.sinceKey=clock;
 p.host.net.write=data=>{burst.push(data.buffer);return true};
 const short=mode==='four'||mode==='periodic';
 if(mode==='periodic'){
  p.tick(3);p.host.refresh();p.tick()
 }else p.tick(short?4:8);
 for(const data of burst)p.guest.receive(data);
 assert(queue.length<=5,'the decoder must bound opaque driver work too');
 if(short){
  assert(!p.guest.slowUntil,'small bursts must not keep the camera under artificial pressure');
  assert.equal(queue.length,4);
  assert.equal(p.keys.length,0)
 }else assert.equal(p.keys.length,1);
 if(mode==='late')clock+=250;
 if(mode==='new-key'){
  d.decodeQueueSize=0;
  d.decode=submit;p.host.net.write=send;p.tick();
  assert.equal(p.sent.at(-1),3);
  assert.equal(p.pics.length,41)
 }
 for(const chunk of queue)submit(chunk);
 if(short)assert.equal(p.guest.image.timestamp,44*33333);
 else if(mode==='late')assert.equal(p.guest.image.timestamp,40*33333);
 else if(mode==='new-key')assert.equal(p.guest.image.timestamp,49*33333);
 else assert.equal(p.guest.image.timestamp,45*33333);
 p.close()
}
// A decoder that accepts frames but returns none must be distinguishable
// from a link outage. A new decoder has to advertise VP8 and wait for a key.
{
 const p=pair(),old=p.guest.decoder;
 old.hold=true;p.tick(80);
 assert(old.closed);
 assert(p.ads.includes(0));
 assert(!p.host.vp);
 p.tick(85);
 assert(p.host.vp&&p.guest.decoder&&p.guest.decoder!==old);
 assert(p.ads.at(-1)&256);
 assert(p.pics.length>70);
 let closed=false;
 old.cb.output({timestamp:999999,close(){closed=true}});
 assert(closed);
 p.close()
}
// Do not retry at input frequency when a platform cannot provide VP8.
{
 const p=pair(),start=decodeCount;
 for(let i=0;i<1200;i++){
  p.guest.decoder?.cb.error();
  p.tick()
 }
 assert(decodeCount-start<=5);
 p.tick(2000);
 assert(p.host.vp&&p.guest.decoder&&p.pics.length>100);
 p.close()
}
// Silent encoder, including driver-side work with an empty public queue.
// Stop submitting for the negotiated JPEG-only interval. Resume with a
// key, preserving the guest's seat and stream sequence.
{
 const p=pair(),old=p.host.vp;
 old.hold=true;p.tick(24);
 assert(old.closed&&!p.host.vp);
 const seq=p.host.seq;
 p.host.codec(false);
 for(let i=0;i<180;i++){clock+=1000/30;p.host.video(source,clock,.035,true)}
 assert(!p.host.vp);
 // Button keepalives must not warm a second encoder over a blocked lane.
 p.host.net.pending=()=>Infinity;
 p.host.codec(true);p.tick(15);
 assert(!p.host.vp);
 p.host.net.pending=()=>0;
 p.tick(80);
 assert(p.host.vp&&p.host.vp!==old);
 assert.equal(p.sent[seq],3);
 assert(p.host.seq>seq+40);
 const last=encodeCount;
 p.close();
 clock+=70000;p.host.codec(true);
 assert.equal(encodeCount,last)
}
// Under contention the parent RAF may run 150 ms after the last
// Ruffle callback, just before the next one. Do not replay the stale
// picture and submit a second encoding in every single display turn.
{
 let paints=0,submits=0;
 const up={net:{perf:{paint(){paints++}}},video(){submits++}};
 const mem={start:clock,host:true,loaded:true,up,testAt:Infinity,pad:{mask:0},
  movie:{statue(){return 0},surface(){return source}},
  geom:{W:1280,H:720},layout:{panel:{paint(){},controls(){}}}};
 const fx={net:{game:'blade',prefs:{}},seat:0,mem,solo:true};
 for(let i=0;i<40;i++){
  mem.presented=++clock;
  draw('blade',screen,{host:0,keys:[0,0]},fx);
  clock+=150;
  draw('blade',screen,{host:0,keys:[0,0]},fx)
 }
 assert.equal(submits,0);
 assert.equal(paints,40);
 clock+=1100;
 draw('blade',screen,{host:0,keys:[0,0]},fx);
 assert.equal(submits,1,'timed capture must remain available if notifications stop');
}
// Legacy WebViews with no movie present notification still draw only
// 30 unique movie pictures, while touch feedback can bypass that cadence.
for(const hz of [60,90,120]){
 let paints=0,hud=0;
 const up={net:{perf:{paint(){paints++}}},video(){}};
 const mem={start:clock,host:true,loaded:true,up,testAt:Infinity,pad:{mask:0},
  movie:{statue(){return 0},surface(){return source}},
  geom:{W:1280,H:720},layout:{panel:{paint(){hud++},controls(){}}}};
 const fx={net:{game:'blade',prefs:{}},seat:0,mem,solo:true};
 const start=clock;
 for(let step=0;step<hz;step++){
  clock=start+step*1000/hz;
  draw('blade',screen,{host:0,keys:[0,0]},fx)
 }
 assert(paints>=29&&paints<=31,'timed presentation must respect the movie clock');
 const prior=hud;
 mem.pad.mask=16;
 draw('blade',screen,{host:0,keys:[0,0]},fx);
 assert.equal(hud,prior+1,'immediate button feedback on the same movie picture');
}
// A busy movie thread can deliver three stale callbacks in a short
// clump. Drop them, then resume with a key without reallocating VP8.
{
 const p=pair(),vp=p.host.vp,real=vp.encode.bind(vp);
 vp.encode=(frame,opts)=>{clock+=190;real(frame,opts)};
 p.tick(3);
 assert.equal(p.sent.length,40);
 assert.equal(p.host.vp,vp);
 vp.encode=real;p.tick();
 assert.equal(p.sent[40],3);
 p.close()
}
// Separate WSS connections can deliver a prior JPEG or VP8 key after
// the new lane. A host replacement, however, starts its sequence over.
for(const mode of ['continuity','jpeg','key','replace']){
 const p=pair(),d=p.guest,dec=d.decoder;
 function receive(seq,kind){
  const v=new DataView(new ArrayBuffer(18));
  v.setUint8(0,70);v.setUint8(1,kind);v.setUint16(2,20);v.setUint32(4,seq);
  v.setUint16(14,550,true);v.setUint16(16,400,true);
  d.receive(v.buffer)
 }
 const before=d.image;
 clock+=55;
 receive(38,1);receive(37,3);receive(39,4);receive(40,3);
 await Promise.resolve();
 assert.equal(d.image,before);assert(!d.need&&!d.still);
 if(mode==='continuity'){
  p.tick();assert.equal(d.image.timestamp,41*33333);
  receive(40,1);receive(41,1);await Promise.resolve();
  assert.equal(d.image.timestamp,41*33333)
 }else if(mode==='jpeg'){
  receive(41,1);await Promise.resolve();
  const image=d.image;
  assert.notEqual(image,before);assert(d.still);
  receive(40,3);await Promise.resolve();assert.equal(d.image,image);
  receive(42,3);assert.equal(d.image.timestamp,42*33333)
 }else{
  clock+=410;
  receive(15,4);assert.equal(d.image,before);
  if(mode==='replace'){receive(1,1);await Promise.resolve()}
  receive(2,3);assert.equal(d.image.timestamp,2*33333);
  let released=false;
  dec.cb.output({timestamp:40*33333,close(){released=true}});
  assert(released);assert.equal(d.image.timestamp,2*33333);
  receive(3,4);assert.equal(d.image.timestamp,3*33333)
 }
 p.close()
}
// A responsive VP8 encoder had been replaced with an unproven idle
// JPEG path after >600 ms of late outputs. Probe once, guard both async
// boundaries and switch only after an on-time packet actually leaves.
for(const mode of ['slow','recovered','copy','accepted','dropped','closed','throw','stuck']){
 const p=pair(),vp=p.host.vp,real=vp.encode.bind(vp),capture=source.toBlob;
 let finish,resolve,probes=0;
 source.toBlob=cb=>{
  probes++;
  if(mode==='throw')throw new Error('unavailable');
  finish=cb
 };
 vp.encode=(frame,opts)=>{clock+=200;real(frame,opts)};
 try{
  p.tick(5);
  assert.equal(probes,1);
  assert.equal(p.host.vp,vp);
  assert.equal(p.sent.length,40);
  const blob={size:20,arrayBuffer:()=>new ArrayBuffer(20)};
  if(mode==='copy')finish({...blob,arrayBuffer:()=>new Promise(done=>{resolve=done})});
  if(mode==='recovered'||mode==='copy'){
   vp.encode=real;p.tick();
   assert.equal(p.sent[40],3)
  }
  if(mode==='closed')p.close();
  if(mode==='slow')clock+=181;
  if(mode==='stuck'){
   vp.hold=true;p.tick(22);assert(vp.closed,'do not skip the real 640 ms watchdog')
  }
  if(mode==='dropped')p.host.net.write=()=>false;
  if(mode==='copy')resolve(new ArrayBuffer(20));
  else if(mode!=='throw')finish(blob);
  await Promise.resolve();
  assert(!p.host.capturing);
  if(mode==='accepted'){
   assert.equal(p.sent.at(-1),1);
   assert(vp.closed);assert(!p.host.vp)
  }else{
   assert(!p.sent.includes(1));
   if(!['closed','stuck'].includes(mode))assert.equal(p.host.vp,vp)
  }
  if(mode==='slow'||mode==='dropped'||mode==='throw'){
   p.tick(14);assert.equal(probes,1,'no expensive probe loop during pressure');
   vp.encode=real;p.tick();assert.equal(p.host.vp,vp)
  }
 }finally{source.toBlob=capture;p.close()}
}
// A normal JPEG begun before two rapid capability changes must not
// replace a newer picture, even if VP8 has already been released again.
{
 const p=pair(),capture=source.toBlob;
 let finish;source.toBlob=cb=>{finish=cb};
 try{
  p.host.codec(false);p.tick();assert(finish);
  p.host.codec(true);p.tick(2);assert(p.sent.length>40);
  p.host.codec(false);
  await finish({size:20,arrayBuffer:()=>new ArrayBuffer(20)});
  assert(!p.sent.includes(1));assert(!p.host.capturing)
 }finally{source.toBlob=capture;p.close()}
}
// Keep probing bounded even when an unavailable encoder emits only
// expired output and an unavailable JPEG encoder reports null.
{
 const p=pair(),vp=p.host.vp,real=vp.encode.bind(vp),capture=source.toBlob;
 const probes=[];
 source.toBlob=cb=>{probes.push(clock);cb(null)};
 vp.encode=(frame,opts)=>{clock+=200;real(frame,opts)};
 try{
  p.tick(97);assert(probes.length>=3);
  for(let i=1;i<probes.length;i++)assert(probes[i]-probes[i-1]>=4000);
  assert.equal(p.host.vp,vp);
  vp.encode=real;p.tick(5);assert(p.sent.length>40)
 }finally{source.toBlob=capture;p.close()}
}
// Several short successful VP8 intervals, each interrupted before 60
// pictures. An idle-task JPEG path can starve completely under load.
// Both ends must still try the last working codec, without waiting a
// 30 or 60 second backoff. Hardware without usable VP8 backs off normally.
for(const side of ['host','guest']){
 const p=pair();
 for(let i=0;i<5;i++){
  const old=side==='host'?p.host.vp:p.guest.decoder,before=p.pics.length;
  if(side==='host')old.hold=true;
  else old.cb.error();
  p.tick(side==='host'?108:84);
  assert(old.closed);
  assert(p.pics.length>=before+4,side+' did not recover from a blank JPEG fallback');
  assert(p.host.vp&&p.guest.decoder)
 }
 p.close()
}
// A permanent encoder failure must not get the fast recovery allowance
// again without producing useful frames.
{
 const p=pair(),start=encodeCount;
 const encode=VideoEncoder.prototype.encode;
 VideoEncoder.prototype.encode=()=>{};
 try{p.tick(1200)}finally{VideoEncoder.prototype.encode=encode}
 assert(encodeCount-start<=5);
 p.tick(2000);
 assert(p.host.vp&&p.pics.length>100);
 p.close()
}
// With two software browsers, idle JPEG callbacks can trail the
// deadline by a whole second. Even several failed starts in a row
// must not leave a once-working codec idle for half a minute.
{
 const p=pair(),capture=source.toBlob;
 let finish;
 source.toBlob=cb=>{finish=cb};
 const encode=VideoEncoder.prototype.encode;
 VideoEncoder.prototype.encode=()=>{};
 const start=encodeCount;
 try{
  for(let i=0;i<590;i++){
   p.tick();
   if(i%32===31&&finish){finish(null);finish=null}
  }
  assert(encodeCount-start<=6);
  VideoEncoder.prototype.encode=encode;
  for(let i=0;i<150;i++){
   p.tick();
   if(i%32===31&&finish){finish(null);finish=null}
  }
  assert(p.pics.length>40,'JPEG deadline misses must not lock out a proven encoder')
 }finally{source.toBlob=capture;VideoEncoder.prototype.encode=encode;p.close()}
}
// Keep exponential backoff when JPEG is delivering pictures normally.
{
 const p=pair(),capture=source.toBlob;
 p.host.vp.hold=true;p.tick(85);
 assert(p.host.vp);
 p.host.vp.hold=true;
 try{
  source.toBlob=cb=>cb({size:16,arrayBuffer:()=>new ArrayBuffer(16)});
  for(let i=0;i<111;i++){p.tick();await Promise.resolve()}
 }finally{source.toBlob=capture}
 assert.equal(p.sent.at(-1),1);
 assert(!p.host.vp,'JPEG was working; respect the full 4 s backoff');
 p.tick(50);assert(p.host.vp);
 p.close()
}
// Keep the fast startup scanner while limiting CPU reads in combat.
{
 let reads=0;
 const m={test:{drawImage(){reads++},getImageData(){return {data:new Uint8Array(576)}}},refs:[]};
 for(let t=0;t<12000;t+=10)assist('blade',m,{},t,false);
 assert(reads>=60);
 m.entered=true;reads=0;
 for(let t=12000;t<24000;t+=10)assist('blade',m,{},t,false);
 assert(reads<=10);
 m.testAt=0;m.menu='map';reads=0;
 for(let t=12000;t<24000;t+=10){
  m.menu='map';assist('blade',m,{},t,false)
 }
 assert(reads<=10);
 m.testAt=0;m.scanUntil=25800;reads=0;
 for(let t=24000;t<25800;t+=10)assist('blade',m,{},t,false);
 assert.equal(reads,10)
}
console.log('Blade: native 30 Hz, 5.37 s packet loss, pause, missing key, stalled WebCodecs and bounded recovery passed');
