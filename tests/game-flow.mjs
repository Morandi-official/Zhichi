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
for(const [game,w,h] of [['blade',550,400],['ice',550,550],['box',640,480],['papa',700,416],['slime',640,480]]){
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
   const c=new Proxy({},{get:()=>{throw stop},set:()=>true});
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
const link=Object.assign(Object.create(Link.prototype),{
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
