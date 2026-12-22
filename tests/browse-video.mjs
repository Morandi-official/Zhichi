// Deterministic pressure and packet-loss tests. Actual decoding is exercised
// by tests/apk-flow.py --cinema --avc with an FFmpeg-generated AVC input.
import assert from 'node:assert/strict';
import {BrowseVideo,BrowsePace} from '../web/browse-video.js';
for(const cap of [60,90,120]){
 const pace=new BrowsePace(cap,0);
 for(let t=200;t<=5800;t+=200)pace.observe(t,175+(t%7),false);
 assert.equal(pace.fps,cap,'stable long route should step up');
 assert.equal(pace.observe(6000,345,false,true),30);
 for(let t=6200;t<=7400;t+=200)pace.observe(t,165,false);
 assert.equal(pace.fps,30,'no immediate rebound during call');
 for(let t=7600;t<=20500;t+=200)pace.observe(t,165,false);
 assert.equal(pace.fps,cap);
 for(let t=20600;t<=21400;t+=200)pace.observe(t,165,true);
 assert(pace.fps<cap,'slow display');
}
const sent=[],phone={congested:false},commands=[],reports=[],drawn=[],closed=[];
let decoder,paint;
globalThis.requestAnimationFrame=fn=>{paint=fn;return 1};
globalThis.cancelAnimationFrame=()=>{paint=null};
globalThis.VideoDecoder=class {
 constructor({output}){decoder=this;this.output=output;this.decodeQueueSize=0}
 configure(config){assert.equal(config.codec,'avc1.42c032');this.state='configured'}
 decode({timestamp}){const seq=timestamp/10000;this.output({timestamp,displayWidth:1280,displayHeight:912,close(){closed.push(seq)}})}
 close(){this.state='closed'}
};
globalThis.EncodedVideoChunk=class{constructor(o){Object.assign(this,o)}};
const common={active:true,mode:'browse',detail:true,phone,bytes:new Uint8Array(16),call:(...a)=>commands.push(a)};
const host=new BrowseVideo({...common,host:true,refreshHost(){},pipe:{readyState:1,bufferedAmount:0,send:b=>sent.push(b.buffer)}},120);
const canvas={hidden:true,getContext:()=>({drawImage:f=>drawn.push(f.timestamp/10000)})};
const guest=new BrowseVideo({...common,host:false,canvas,spinner:{},waitNote(){},clearJpeg(){},data:(kind,d)=>reports.push({kind,...d})},120);
host.accept(reports.shift());assert.equal(host.actual,60);
guest.generation(host.epoch);
const submit=key=>host.send([Buffer.from('000000016742c032000000016500','hex').toString('base64'),key,1280,912,60,5,Date.now()]);
submit(false);assert.equal(sent.length,0);
submit(true);submit(false);guest.decode(sent[0]);guest.decode(sent[1]);
paint();assert.deepEqual(drawn,[2]);assert.deepEqual(closed,[1,2]);host.accept(reports.shift());
submit(false);submit(false);guest.decode(sent[3]);
assert.equal(decoder.state,'closed');assert.equal(reports[0].key,1);
host.accept(reports.shift());assert(commands.some(([op])=>op==='keyFrame'));
submit(false);assert.equal(sent.length,4);
submit(true);guest.decode(sent[4]);const old=decoder;
const generation=host.epoch;
host.pause();guest.pause();assert(!paint&&closed.includes(5));
host.resume();assert.notEqual(host.epoch,generation);guest.generation(host.epoch);
guest.decode(sent[4]);assert(!paint);
old.output({close(){closed.push(999)}});assert(closed.includes(999));
submit(true);guest.decode(sent.at(-1));paint();
assert.equal(drawn.length,2);
phone.congested=true;host.pulse(performance.now());assert(host.actual<=30);
host.c.pipe.bufferedAmount=56000;submit(false);assert(host.waitKey);
guest.fail();host.accept(reports.at(-1));assert.equal(host.epoch,0);
assert(commands.some(([op,v])=>op==='stream'&&v==='0'));
console.log('Browse adaptation, call priority, bounded decoding, loss, privacy generations and fallback OK');
