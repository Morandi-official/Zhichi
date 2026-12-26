// Deterministic, local-only checks of session gating, server acknowledgments,
// game frame counts and the real VP8/JPEG transport callbacks.
import assert from 'node:assert/strict';
import {GameStats,Uplink,Downlink} from '../web/games/flash/media.js';
import {GameViewer} from '../web/spectate-media.js';
let time=10000;
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
Object.defineProperty(globalThis,'performance',{value:{now:()=>time},configurable:true});
const {Session}=await import('../web/runtime.js');
const {Spectate}=await import('../web/spectate.js');
const make=solo=>new Session({id:'air',draw(){}},
 {phase:'play',round:8,seat:0,solo},
 {prefs:{},sound:{},act:m=>m.q!==2,ping:()=>20,frozen:()=>false});
const solo=make(true);
solo.perfActive=true;
assert(!solo.perfActive);
assert.deepEqual(solo.perfSample(),{});
const run=make(false);
run.canvas={width:720,height:1000};
run.ctx={save(){},restore(){}};
run.resolveQuality=()=>{};
run.started=true;
run.perfActive=true;
run.action({x:888});
time+=13;
run.snap({s:{},q:1,n:1});
run.render(time);
run.action({x:4}); // rejected send
time+=4;
run.snap({s:{},q:2,n:2});
run.action({x:5});
time+=21;
run.snap({s:{},q:3,n:3});
run.snap({s:{},q:3,n:4});
run.render(time);
time+=1962;
assert.deepEqual(run.perfSample(),{gDrawFps:1,gSnapFps:2,gAckMs:17,gAckMax:21,gGapMs:1962,gW:720,gH:1000});
time+=5000;
assert.equal(run.perfSample().gDrawFps,0);
run.perfActive=false;
assert.deepEqual(run.perfSample(),{});
const counters=new GameStats();
counters.input(1);counters.input(129);
time+=7;counters.snapshot(1,time);
time+=11;counters.snapshot(129,time);
assert.equal(counters.sample({play:true}).gAckMs,18);
globalThis.VideoFrame=class{
 constructor(_,o){this.timestamp=o.timestamp}
 close(){}
};
globalThis.VideoEncoder=class{
 constructor({output}){this.output=output;this.encodeQueueSize=0}
 configure(o){this.options=o}
 encode(frame,{keyFrame}){
  time+=9;
  this.output({type:keyFrame?'key':'delta',timestamp:frame.timestamp,
   byteLength:992,copyTo(out){
    const v=new DataView(out.buffer);
    v.setUint16(14,550,true);v.setUint16(16,400,true)
   }})
 }
 close(){}
};
globalThis.EncodedVideoChunk=class{constructor(o){Object.assign(this,o)}};
globalThis.VideoDecoder=class{
 constructor({output}){this.output=output;this.decodeQueueSize=0}
 configure(o){this.options=o}
 decode(chunk){
  time+=5;
  this.output({timestamp:chunk.timestamp,displayWidth:550,displayHeight:400,close(){}})
 }
 close(){}
};
const guest=make(false);
const net={game:'blade',round:8,sync(){},pending:()=>0,write:b=>{down.receive(b.buffer);return true}};
const up=new Uplink(net,550,400),down=new Downlink({...net},{});
run.fx.net=up.net;
run.fx.mem.up=up;
guest.fx.net=down.net;
guest.fx.mem.downlink=down;
up.prefer=down.prefer=true;
up.codec(true);
run.perfActive=guest.perfActive=true;
up.video({},time);
assert.equal(up.vp.options.hardwareAcceleration,'prefer-hardware');
assert.equal(down.decoder.options.hardwareAcceleration,'prefer-hardware');
time+=1986;
assert.deepEqual(run.perfSample(),{gDrawFps:0,gGapMs:2000,gSnapFps:0,gTxFps:.5,gKbps:4,gEncodeMs:9,gCodec:2,gHw:1,gW:550,gH:400});
assert.deepEqual(guest.perfSample(),{gDrawFps:0,gGapMs:2000,gSnapFps:0,gRxFps:.5,gKbps:4,gDecodeMs:5,gCodec:2,gHw:1,gW:550,gH:400});
run.perfActive=guest.perfActive=false;
assert(!up.net.perf&&!down.net.perf);
up.close();down.close();

// The guest may paint controls repeatedly over one network frame.
const {draw}=await import('../web/games/flash/screen.js');
const hud=new GameStats();
const d={lastAt:time,net:{perf:hud},image:{}};
const fx={net:{prefs:{},act(){}},mem:{start:time,repeat:Infinity,downlink:d,
 geom:{W:1280,H:720},layout:{panel:{paint(){},controls(){}}}}};
let paints=0;
const screen={canvas:{width:1280,height:720},drawImage(){paints++}};
for(let i=0;i<10;i++){
 time+=100;
 if(i===5)d.image={};
 // Alternate real control states. A stationary HUD no longer redraws
 // the whole game image every 100 ms.
 fx.mem.pad={mask:i%2?8:0,dx:0,dy:0};
 draw('blade',screen,{host:0},fx)
}
assert.equal(paints,10);
assert.equal(hud.sample({rx:d}).gDrawFps,2);

// Input -> host movie draw -> wire -> decode -> guest canvas. Deliberately
// ACK the game state long before a game picture can be displayed.
{
 const who=make(false),packets=[];
 const network={game:'blade',act(){},round:8,pending:()=>0,sync(){},
  write:b=>{packets.push(b);return true}};
 const tx=new Uplink(network,550,400),rx=new Downlink({...network},{});
 who.fx.net=rx.net;who.fx.mem.downlink=rx;who.perfActive=true;
 const f={...fx,mem:{...fx.mem,downlink:rx}};
 who.opt.act=({a,q})=>{if(a.paint===1)tx.markInput(q);return true};
 tx.codec(true);
 who.action({k:260,paint:1});
 time+=12;who.snap({s:{},q:1,n:1});
 time+=18;tx.video({},time,0,true);
 assert.equal(packets[0].byteLength,1004);
 assert.equal(new DataView(packets[0].buffer).getUint32(4),0x80000001);
 assert.equal(new DataView(packets[0].buffer).getUint32(1000),1);
 const decode=rx.decoder.decode.bind(rx.decoder);
 rx.decoder.decode=chunk=>{assert.equal(chunk.data.length,992);decode(chunk)};
 time+=40;rx.receive(packets[0].buffer);
 assert.equal(rx.seq,1);
 const stats=who.perfSample();
 assert.equal(stats.gAckMs,12);assert.equal(stats.gInputN,undefined);
 time+=2;draw('blade',screen,{host:0},f);
 const result=who.perfSample();
 assert.deepEqual([result.gInputN,result.gInputMs,result.gInputP95,result.gInputMax],[1,86,86,86]);
 time+=35;tx.video({},time,0,true);rx.receive(packets[1].buffer);
 draw('blade',screen,{host:0},f);
 assert.equal(who.perfSample().gInputN,undefined,'do not count a repeated tag twice');
 time+=500;tx.video({},time,0,true);
 assert.equal(packets[2].byteLength,1000,'ordinary packets retain the legacy wire format');
 assert.equal(new DataView(packets[2].buffer).getUint32(4),3);
 who.perfActive=false;tx.close();rx.close()
}
for(const game of ['ice','box']){
 const peer={game,act(){},round:8,sync(){}};
 const rx=new Downlink(peer,{}),tx=new Uplink(peer,550,550);
 assert(tx.retryVp&&rx.interactive&&rx.decodeTickets);
 rx.fallback();assert(rx.retryAt>time);
 time+=40000;rx.serviceInteractive(time,time-40000);assert(rx.decoder);
 rx.close();tx.close()
}

const watch=Object.create(Spectate.prototype);
watch.perfActive=true;assert(!watch.perfActive);
const ctx={drawImage(){},clearRect(){}};
const viewer=watch.viewer=new GameViewer({...net,ready(){}},{getContext:()=>ctx},{});
watch.perfActive=true;
globalThis.createImageBitmap=async()=>{time+=6;return {width:550,height:400,close(){}}};
const packet=new ArrayBuffer(1000);
const v=new DataView(packet);
v.setUint8(0,70);v.setUint8(1,1);v.setUint16(2,8);v.setUint32(4,1);
viewer.receive(packet);
await new Promise(resolve=>setImmediate(resolve));
time+=1994;
assert.deepEqual(watch.perfSample(),{gDrawFps:.5,gGapMs:1994,gRxFps:.5,gKbps:4,gDecodeMs:6,gCodec:3,gHw:0,gW:550,gH:400});
watch.perfActive=false;
assert(!viewer.net.perf);
viewer.close();
console.log('Paired game diagnostics: no solo, bounded ack matching, canvas, VP8, JPEG and spectate actual callbacks OK');
