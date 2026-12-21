// Exercise the release transport with deterministic callback ordering.
import assert from 'node:assert/strict';
import {Uplink,Downlink} from '../web/games/flash/media.js';
import {Link} from '../web/relay.js';
import {assist} from '../web/games/flash/menus.js';
let clock=0;
Object.defineProperty(globalThis,'performance',{value:{now:()=>clock},configurable:true});
const link=Object.assign(Object.create(Link.prototype),{ev:{gameStream:()=>true},match:true,history:[39,38,35,40]});
link.resetMedia();link.observe(140);assert(link.pressured);
clock=8500;assert(!link.pressured);
const packets=[];
let sync=0;
const net={round:4,calling:()=>false,pressured:()=>false,pending:()=>0,write:data=>{packets.push(data);return true},sync:()=>sync++};
let dec,enc;
globalThis.VideoDecoder=class{
 constructor(cb){dec=this;this.cb=cb;this.decodeQueueSize=0}
 configure(){}
 decode(chunk){this.chunk=chunk}
 close(){this.closed=true}
};
globalThis.EncodedVideoChunk=class{constructor(data){Object.assign(this,data)}};
globalThis.VideoFrame=class{close(){}};
globalThis.VideoEncoder=class{
 constructor(cb){enc=this;this.cb=cb;this.encodeQueueSize=0;this.frames=0}
 configure(cfg){this.cfg=cfg}
 encode(frame,p){this.frames++;this.key=p.keyFrame}
 close(){this.closed=true}
};
const uplink=new Uplink(net,550,550);
uplink.codec(true);
for(let i=0;i<100;i++){
 clock=9000+i*1000/30+(i%2?4:-4);
 uplink.video({},clock,.04,true);
}
assert.equal(enc.frames,100);
assert.equal(enc.cfg.bitrate,1660000);
uplink.seq=20;
uplink.refresh(true);clock+=510;uplink.refresh(true);
uplink.video({},clock,.04,true);
assert.equal(enc.cfg.bitrate,620000);
assert(enc.key);
enc.encodeQueueSize=1;uplink.video({},clock+=50,.04,true);
assert.equal(enc.frames,101);
for(let i=0;i<3;i++)enc.cb.output({type:'key',byteLength:99000});
assert(enc.closed&&uplink.failed);
const rounds=[];
for(const fps of [30,60,90,120]){
 const up=new Uplink(net,550,550);
 let count=0;
 const surface={toBlob(f){count++;f(null)}};
 for(let i=0;i<fps*4;i++)up.video(surface,1000*i/fps,.04);
 rounds.push(count);assert(count>=94&&count<=97,count)
}
const make=(kind,seq)=>{
 const buf=new ArrayBuffer(21),v=new DataView(buf);
 v.setUint8(0,70);v.setUint8(1,kind);v.setUint16(2,4);v.setUint32(4,seq);
 v.setUint16(14,550,true);v.setUint16(16,550,true);return buf
};
const pending=[];
globalThis.createImageBitmap=()=>new Promise(resolve=>pending.push(resolve));
function picture(){return {width:550,height:550,close(){this.closed=true}}}
const down=new Downlink(net,{});
down.receive(make(1,1));down.receive(make(1,2));down.receive(make(1,3));
assert.equal(pending.length,1);
const pic=picture();pending.shift()(pic);await Promise.resolve();
assert.equal(down.image,pic);assert.equal(pending.length,1);
down.receive(make(3,4));
assert.equal(dec.chunk.type,'key');
const vp=picture();dec.cb.output(vp);
const old=picture();pending.shift()(old);await Promise.resolve();
assert(old.closed&&pic.closed&&down.image===vp);
down.receive(make(4,6));assert(sync===1&&down.need);
const late=picture();dec.cb.output(late);assert(late.closed&&down.need);
down.receive(make(3,7));assert(!down.need);
dec.cb.error(new Error('test failure'));
assert(dec.closed&&!down.decoder&&down.need);
down.receive(make(1,8));const recovered=picture();
pending.shift()(recovered);await Promise.resolve();
assert.equal(down.image,recovered);down.close();assert(recovered.closed);
const mem={entered:true,menu:'',test:{drawImage(){throw Error('unexpected in-game GPU readback')}}};
assist('ice',mem,{},2900,false);
console.log('Ice: 100/100 jittered frames, JPEG frames in 4 s',rounds,'pressure and decoder recovery OK');
