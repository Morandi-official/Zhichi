// No Android or network required. Simulate both clocks on one monotonic axis.
import assert from 'node:assert/strict';
let t=1000,codec='',reads=0;
globalThis.performance={now:()=>t};
globalThis.requestAnimationFrame=f=>{f();return 0};
globalThis.window={Duo:{browseCodec(){reads++;return codec}}};
globalThis.CanvasRenderingContext2D=class {};
globalThis.VideoDecoder=class {
 constructor({output}){this.output=output;this.decodeQueueSize=0}
 configure(v){this.state='configured';this.config=v}
 decode({timestamp}){this.output({timestamp,displayWidth:1280,displayHeight:912,close(){}})}
 close(){this.state='closed'}
};
globalThis.EncodedVideoChunk=class{constructor(o){Object.assign(this,o)}};
const {Cinema}=await import('../web/cinema.js');
const {BrowseVideo}=await import('../web/browse-video.js');
const seat=host=>Object.assign(Object.create(Cinema.prototype),{
 active:true,agreed:true,mode:'browse',detail:true,host,bytes:new Uint8Array(16),
 call(){},refreshHost(){},spinner:{},hint:{hidden:true},canvas:{hidden:false,getContext:()=>({drawImage(){t+=8}})}
});
const a=seat(true),b=seat(false);
for(const flag of ['active','agreed','local','hide','protected']){
 const off=flag==='active'||flag==='agreed'?false:true;
 b[flag]=off;b.perfActive=true;b.countScreen(200,100,300);
 assert.deepEqual(b.perfSample(),{});assert.equal(b.perfWindow,null);
 b[flag]=!off
}
b.perfActive=false;
b.countScreen(200,100,300);assert.deepEqual(b.perfSample(),{});assert.equal(reads,0);
let frame,report;
a.video=new BrowseVideo(a,120);
a.pipe={readyState:1,bufferedAmount:0,send:p=>frame=p.buffer};
b.data=(kind,d)=>report={kind,...d};
b.video=new BrowseVideo(b,120);
a.video.accept(report);
b.video.generation(a.video.epoch);
a.perfActive=b.perfActive=true;
const picture=Buffer.from('000000016742c032000000016500','hex').toString('base64');
const wall=Date.now;Date.now=()=>12345;
a.video.send([picture,true,1280,912,60,5,Date.now()]);
Date.now=wall;
t+=32;
b.video.decode(frame); // + 8 ms submission
t+=25;
a.video.accept(report);
codec='private native codec label';
t=1500;
assert.deepEqual(a.perfSample(),{bMode:2,bCodec:1,bHw:2,bStall:0,bTarget:60,bW:1280,bH:912,bFps:2,bKbps:0,bAge:5,bAck:70,bCap:60,bBridge:0,bBinary:0});
assert.deepEqual(b.perfSample(),{bMode:2,bCodec:1,bHw:1,bStall:0,bW:1280,bH:912,bFps:2.1,bKbps:0,bDraw:8});
t+=5000;codec='';b.video.hardware=false;
const idle=a.perfSample();
assert.equal(idle.bHw,0);assert.equal(idle.bFps,0);assert(!('bAck' in idle));assert(!('bAge' in idle));
assert.equal(b.perfSample().bHw,0);
a.perfActive=b.perfActive=false;
assert.equal(b.perfWindow,null);assert.equal(a.perfWindow,null);
a.video.pause();
a.perfActive=true;
for(let i=0;i<30;i++){a.countScreen(0,0,10000);t+=20}
a.perfReceipt(63);a.perfReceipt(67);
assert.deepEqual(a.perfSample(),{bMode:1,bCodec:3,bHw:0,bStall:0,bFps:50,bKbps:4000,bAck:65,bMotionFps:50});
assert.equal(reads,2);
a.video.epoch=7;
for(let i=0;i<100;i++){
 t+=(i===50?500:1000/60);
 a.countScreen(1440,1080,12000,i+10);
 a.perfReceipt(i+60);a.perfCapture(60,5,i===1)
}
const motion=a.perfSample();
assert.equal(motion.bAgeP95,104);assert.equal(motion.bAckP95,154);
assert.equal(motion.bMotionFps,60);assert(motion.bFps<50);
assert.equal(motion.bCap,60);assert.equal(motion.bBridge,5);assert.equal(motion.bBinary,1);
assert(!('bAgeP95' in a.perfSample()));
a.perfActive=false;
b.mode='player';b.perfActive=true;
b.recent={id:'private-id',ready:true,at:t,ms:133300};
b.follow={ref:{id:'private-id',ready:true,received:t},drift:-58.9};
assert.deepEqual(b.perfSample(),{bMode:3,bStall:0,bDrift:59});
b.follow.ref.ready=false;
assert.deepEqual(b.perfSample(),{bMode:3,bStall:1});
b.follow.ref.ready=true;t+=2600;
assert.deepEqual(b.perfSample(),{bMode:3,bStall:1});
b.mode='hidden';assert.deepEqual(b.perfSample(),{});
b.mode='player';b.local=true;assert.deepEqual(b.perfSample(),{});
console.log('Cinema stats: paired gating, sender/guest timing, hardware evidence, bitrate, stale sync and privacy OK');
