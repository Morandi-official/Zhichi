import assert from 'node:assert/strict';
import {BoardCaster} from '../web/spectate-media.js';
let t=1000,encoder,drivers=0;
const jpeg=[];
Object.defineProperty(globalThis,'performance',{value:{now:()=>t}});
globalThis.VideoFrame=class{
 constructor(_,o){this.timestamp=o.timestamp}
 close(){}
};
globalThis.VideoEncoder=class{
 constructor(cb){encoder=this;this.cb=cb;this.encodeQueueSize=0;drivers++}
 configure(config){this.config=config}
 encode(frame,{keyFrame}){
  const emit=()=>this.cb.output({type:keyFrame?'key':'delta',timestamp:frame.timestamp,byteLength:24,copyTo(){}});
  if(this.stuck)this.emit=emit;
  else emit()
 }
 close(){this.closed=true}
};
const canvas=(width,height)=>({width,height,getContext:()=>({drawImage(){},fillRect(){}}),toBlob(cb){jpeg.push(cb)}});
globalThis.document={createElement:()=>canvas(0,0)};
function board(game='sand'){
 let pending=0;
 const frames=[],session={canvas:canvas(750,1534)};
 const net={game,round:517,vp:1,pending:()=>pending,write:b=>{
  const d=new DataView(b.buffer);assert.equal(d.getUint16(2),517);
  frames.push([b[1],d.getUint32(4)]);return true
 }};
 const cast=new BoardCaster(net,session);
 const tick=(ms=40,lag=0)=>cast.afterDraw((t+=ms)-lag);
 return {cast,session,frames,tick,queue(n){pending=n}}
}
{
 const {cast,session,frames,tick}=board();
 const stats={paint(){},video(){}};
 cast.up.net.perf=stats;tick();assert.deepEqual(frames,[[3,1]]);
 cast.up.sound([.3,.5],24000);assert.deepEqual(frames.at(-1),[2,1]);
 const first=encoder;first.stuck=true;tick();
 t+=3000;
 // The parent sand API object is stable. Its actual render surface changes
 // from world to classic while one final VP8 picture is still outstanding.
 session.canvas=canvas(393,754);cast.refresh();
 for(let i=0;i<8;i++){
  tick(227);
  if(jpeg.length){t+=227;await jpeg.shift()(new Blob(['stale']))}
 }
 const pictures=frames.filter(([kind])=>kind!==2).length-1;
 console.log('pictures after 3s transition with a missing prior callback',pictures);
 assert(pictures>=2);
 assert(first.closed&&encoder!==first);
 assert.equal(cast.up.net.perf,stats);
 assert.deepEqual(frames[2],[3,2]);
 assert.equal(cast.up.width,394);assert.equal(cast.up.height,754);
 const before=frames.length;first.emit();assert.equal(frames.length,before);
 cast.up.sound([.3,.5],24000);assert.deepEqual(frames.at(-1),[2,2]);
 const seq=cast.up.seq;
 const prev=encoder;
 session.canvas=canvas(393,754);tick();
 assert(prev.closed,'same-size renderer changes need a new reference too');
 assert.deepEqual(frames.at(-1),[3,seq+1]);
 session.canvas=canvas(750,1534);cast.refresh();tick();
 assert.deepEqual(frames.at(-1),[3,seq+2]);
 cast.close()
}
{
 const {cast,session,tick,frames}=board();
 tick();cast.refresh(0);tick();assert.equal(jpeg.length,1);
 const old=jpeg.shift();
 session.canvas=canvas(393,754);cast.refresh();tick();
 assert.equal(jpeg.length,1,'a callback from the hidden canvas cannot retain the new capture slot');
 await old(new Blob(['old']));
 assert.deepEqual(frames,[[3,1]]);
 await jpeg.shift()(new Blob(['fresh']));assert.deepEqual(frames.at(-1),[1,2]);
 cast.close()
}
for(const game of ['air','drift','sand']){
 const {cast,tick,queue,frames}=board(game);
 tick();const old=encoder;old.stuck=true;
 tick();tick(800);tick();assert(old.closed&&cast.up.failed);
 const wait=jpeg.shift();assert(wait);
 for(let i=0;i<6;i++)tick(175);
 assert.equal(encoder,old,'avoid immediate retry');
 queue(Infinity);tick(5000);assert.equal(encoder,old,'no probe while the radio is blocked');
 queue(0);tick();assert.notEqual(encoder,old);
 assert.deepEqual(frames.at(-1),[3,2]);await wait(new Blob(['late']));
 const before=frames.length;old.emit();assert.equal(frames.length,before);
 cast.close();tick();assert.equal(frames.length,before);
 console.log(game,'codec recovery and stale JPEG rejection passed')
}

// A viewer must not blame a decoder for time spent waiting for the
// sender's next scene. Only continued input without output proves a stall.
const {GameViewer}=await import('../web/spectate-media.js');
globalThis.EncodedVideoChunk=class{constructor(o){Object.assign(this,o)}};
globalThis.VideoDecoder=class{
 constructor(cb){this.cb=cb;this.decodeQueueSize=0}
 configure(){}
 close(){this.closed=true}
 decode(chunk){this.latest=chunk}
};
for(const avc of [false,true]){
 const feedback=[],presented=[];
 const net={round:48,game:'sand',stall(){},ready(){},sync:vp=>feedback.push(vp)};
 const display={getContext:()=>({drawImage:f=>presented.push(f.timestamp),clearRect(){}})};
 const viewer=new GameViewer(net,display,null);
 function key(n){
  const packet=avc?[70,3,0,48,0,0,0,n,83,65,86,49,1,224,3,192,0,0,0,1,103,66,192,31,0,0,0,1,104,201,0,0,0,1,101,201]:
   [70,3,0,48,0,0,0,n,0,0,0,157,1,42,64,1,128,2];
  viewer.receive(Uint8Array.from(packet).buffer)
 }
 function watch(){clearTimeout(viewer.timer);viewer.watch();clearTimeout(viewer.timer)}
 function show(d){d.cb.output({timestamp:d.latest.timestamp,displayWidth:avc?480:320,displayHeight:avc?960:640,close(){}})}
 key(1);const codec=avc?viewer.avc:viewer.decoder;show(codec);
 t+=5200;key(2);watch();
 assert(!codec.closed,'the first key after a long load must reach the display');
 assert(!feedback.includes(0));
 show(codec);assert.deepEqual(presented,[33333,66666]);
 for(let i=3;i<11&&!codec.closed;i++){t+=720;key(i);watch()}
 assert(codec.closed,'continuous input with silent decoder still triggers recovery');
 viewer.close()
}
console.log('Spectator VP8/AVC: preserve first key after idle, detect silent decoder during playback');
{
 const before=drivers;
 const {cast,frames,tick}=board('air');
 tick();
 for(let n=0;n<5;n++){
  encoder.stuck=true;
  tick();tick(850);tick();
  assert(cast.up.failed);
  tick(40000)
 }
 for(let n=0;n<8;n++)tick(65000);
 assert.equal(drivers-before,5,'only four timed retries after the first session');
 assert.equal(frames.length,5,'no stale or duplicate pictures');
 cast.refresh(0);tick(50000);assert.equal(drivers-before,5);
 cast.close();for(const cb of jpeg.splice(0))await cb(null)
}
console.log('Repeated codec failures stop probing and never override JPEG-only consent');

// Under severe software rendering load even toBlob may get no idle time.
// Preserve the sequence, skip over-age output, and never fall back to a
// synchronous capture for a healthy encoder, an unready canvas or a call.
{
 const {cast,tick,frames,queue,session}=board();
 session.canvas=canvas(393,754);
 tick();
 assert.deepEqual(frames,[[3,1]]);
 cast.up.fallback();tick();
 const stale=jpeg.shift();assert(stale);
 let shots=0,work=2;
 cast.scaled.toDataURL=type=>{
  assert.equal(type,'image/jpeg');assert(cast.scaled.height<=520);
  shots++;t+=work;return 'data:image/jpeg;base64,/9j/2Q=='
 };
 tick(210);assert.equal(shots,0);
 queue(Infinity);tick(200);assert.equal(shots,0);
 queue(0);tick(10);assert.equal(shots,1);
 assert.deepEqual(frames.at(-1),[1,2]);
 cast.refresh();tick(210);assert.equal(shots,1);
 await stale(new Blob(['too late']));
 assert.equal(frames.length,2);
 work=181;tick(150);assert.equal(shots,2);
 assert.equal(frames.length,2,'stale capture must not reach the wire');
 cast.refresh();tick(380);assert.equal(shots,2,'back off if the synchronous step is expensive');
 cast.close();
 while(jpeg.length)await jpeg.shift()(null);
 assert.equal(frames.length,2);
 console.log('WebGL emergency picture: bounded cost, clean sequence and deadline verified')
}
{
 const {cast,frames,tick,queue}=board();
 let calling=true;
 cast.net.pressured=()=>true;
 cast.net.calling=()=>calling;
 tick();const old=encoder;old.stuck=true;
 tick();tick(800);tick();assert(old.closed&&cast.up.failed);
 const wait=jpeg.shift();assert(wait);
 for(let i=0;i<90;i++)tick(25);
 assert.equal(old,encoder,'keep call priority');
 calling=false;queue(15000);
 for(let i=0;i<12;i++)tick(25);
 assert.equal(old,encoder,'require a drained socket');
 queue(0);tick(400);assert.equal(old,encoder,'game has not recovered');
 for(let i=0;i<8;i++)tick(22);
 assert.notEqual(old,encoder,'fast renderer and empty link can escape idle starvation');
 assert.deepEqual(frames.at(-1),[3,2]);
 await wait(new Blob(['old']));
 assert.equal(frames.length,2);
 cast.close();
 console.log('Sand viewer: leave a stale pressure flag only after a sustained draw recovery')
}

// Cover callback starvation on both negotiated JPEG and codec fallback.
// Browser toBlob work can stay queued indefinitely when a game is painting.
for(const game of ['air','drift']){
 const {cast,tick,frames,queue,session}=board(game);
 session.canvas=game==='air'?canvas(720,1000):canvas(1280,720);
 tick();cast.refresh(0);tick();
 const stale=jpeg.shift();assert(stale);
 const before=frames.length;
 let shots=0;
 const still=()=>{shots++;return 'data:image/jpeg;base64,/9j/2Q=='};
 cast.scaled.toDataURL=still;
 tick(200);assert.equal(shots,0);
 queue(21000);tick(200);assert.equal(shots,0);
 queue(0);tick(15);
 assert.equal(shots,1);
 assert(cast.scaled.width*cast.scaled.height<=205000);
 assert.equal(frames.length,before+1);
 assert.equal(frames.at(-1)[0],1);
 tick(45);assert.equal(shots,1);
 await stale(new Blob(['old']));assert.equal(frames.length,before+1);
 cast.close()
}
console.log('Single game fallback: bounded fresh frame without waiting for idle time');
