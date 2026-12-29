// Deterministic pressure and packet-loss tests. Actual decoding is exercised
// by tests/apk-flow.py --cinema --avc with an FFmpeg-generated AVC input.
import assert from 'node:assert/strict';
import {BrowseVideo,BrowsePace} from '../web/browse-video.js';
for(const cap of [60,90,120]){
 const pace=new BrowsePace(cap,0);
 for(let t=200;t<=5800;t+=200)pace.observe(t,175+(t%7),false,false,false,pace.fps);
 assert.equal(pace.fps,cap,'stable long route should step up');
 assert.equal(pace.observe(6000,345,false,true),30);
 for(let t=6200;t<=7400;t+=200)pace.observe(t,165,false,false,false,pace.fps);
 assert.equal(pace.fps,30,'no immediate rebound during call');
 for(let t=7600;t<=20500;t+=200)pace.observe(t,165,false,false,false,pace.fps);
 assert.equal(pace.fps,cap);
 for(let t=20600;t<=21400;t+=200)pace.observe(t,165,true);
 assert(pace.fps<cap,'slow display');
}
{
 const pace=new BrowsePace(120,0);
 for(let t=200;t<=4000;t+=200)pace.observe(t,20,false);
 assert.equal(pace.fps,60,'no promotion without paint samples');
 for(let t=4200;t<=6200;t+=200)pace.observe(t,20,false,false,false,30);
 assert.equal(pace.fps,60,'a display delivering half the target cannot support a higher target');
 assert.equal(pace.observe(6400,150,false),60,'an isolated RTT outlier is not sustained congestion');
 for(let t=6600;t<=9000;t+=200)pace.observe(t,20,false,false,true,60);
 assert.equal(pace.fps,60,'mild camera adaptation alone should not cause a plunge to 30');
 for(let t=9200;t<=10600;t+=200)pace.observe(t,20,false,false,false,60);
 assert.equal(pace.fps,90,'resume probing after actual healthy receipts');
 pace.repair(10800,false);assert.equal(pace.fps,90,'one IDR request is not persistent loss');
 pace.repair(11100,false);assert.equal(pace.fps,60,'repeated loss is congestion');
 assert.equal(pace.observe(11900,270,false),45,'severe delay is urgent');
 assert.equal(pace.observe(12000,25,false,true),30,'prioritize voice even during rate cooldown');
}
const sent=[],phone={congested:false},commands=[],reports=[],drawn=[],closed=[];
let decoder,paint;
let now=100;
globalThis.performance={now:()=>now};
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
paint();assert.deepEqual(drawn,[2]);assert.deepEqual(closed,[1,2]);assert.equal(reports[0].fps,0);host.accept(reports.shift());
const warm=decoder;
warm.output({timestamp:20000,close(){closed.push(100)}});
submit(false);submit(false);guest.decode(sent[3]);
assert.equal(decoder.state,'configured');assert.equal(reports[0].key,1);
assert(!paint&&closed.includes(100),'drop a queued draw on reference loss');
warm.output({timestamp:20000,close(){closed.push(101)}});
assert(!paint&&closed.includes(101),'fence callbacks while waiting for an IDR');
host.accept(reports.shift());assert(commands.some(([op])=>op==='keyFrame'));
assert.equal(host.actual,60,'isolated loss does not force a rate change');
submit(false);assert.equal(sent.length,4);
submit(true);guest.decode(sent[4]);const old=decoder;
assert.equal(old,warm,'recover same-format stream without a cold MediaCodec session');
warm.output({timestamp:20000,close(){closed.push(102)}});
assert(closed.includes(102),'late callback after IDR must not replace the new frame');
const generation=host.epoch;
host.pause();guest.pause();assert(!paint&&closed.includes(5));
host.resume();assert.notEqual(host.epoch,generation);guest.generation(host.epoch);
guest.decode(sent[4]);assert(!paint);
old.output({close(){closed.push(999)}});assert(closed.includes(999));
submit(true);guest.decode(sent.at(-1));paint();
assert.equal(drawn.length,2);
host.accept(reports.shift());
phone.urgent=false;phone.congested=true;
for(let i=0;i<12;i++){
 now+=1000/60;submit(false);guest.decode(sent.at(-1));
}
assert.equal(reports[0].fps,60);assert.equal(reports[0].camera,1);assert.equal(reports[0].call,0);
host.accept(reports.shift());assert.equal(host.actual,60);
phone.urgent=true;
phone.congested=true;host.pulse(performance.now());assert(host.actual<=30);
host.c.pipe.bufferedAmount=56000;submit(false);assert(host.waitKey);
guest.fail();host.accept(reports.at(-1));assert.equal(host.epoch,0);
assert(commands.some(([op,v])=>op==='stream'&&v==='0'));
console.log('Browse adaptation, call priority, bounded decoding, loss, privacy generations and fallback OK');
// A 96 KiB IDR takes several frames to leave an uplink. A small delta
// should not break its reference chain when the socket is draining fast.
function idrTail(pressure=false){
 const keys=[],writes=[];
 const ws={readyState:1,bufferedAmount:0,send:b=>writes.push(b.byteLength)};
 const endpoint={...common,host:true,phone:{urgent:false},refreshHost(){},pipe:ws,
  call(op){if(op==='keyFrame')keys.push(now)}};
 const h=new BrowseVideo(endpoint,120);
 h.accept({kind:'ready',avc:1,hz:120});
 function frame(bytes,key,backlog,delta=0){
  now+=delta;ws.bufferedAmount=backlog;
  h.send([Buffer.alloc(bytes).toString('base64'),key,1280,912,60,5,Date.now()])
 }
 frame(96*1024,true,0);
 endpoint.phone.urgent=pressure;
 return {h,keys,writes,frame}
}
{
 const {h,keys,writes,frame}=idrTail();
 frame(8192,false,64*1024,16);
 frame(8192,false,52*1024,15);
 frame(8192,false,22*1024,16);
 assert.equal(writes.length,4);
 assert.equal(keys.length,0);
 assert.equal(h.actual,60);
 h.close()
}
for(const [voice,size,queued,ms] of [[true,8192,64,16],[false,8192,94,16],[false,8192,64,55],[false,26*1024,52,12],[false,8192,78,24]]){
 const {h,keys,writes,frame}=idrTail(voice);
 frame(size,false,queued*1024,ms);
 assert.equal(writes.length,1);
 assert.equal(keys.length,1);
 assert(h.waitKey);
 h.close()
}
console.log('BT/XT bounded IDR drain, voice priority and slow-link pressure passed');

// Drawing a full size frame takes part of its display interval. Never
// charge the conversion again when deciding if the next frame is due.
{
 const draws=[],closed=[],canvas={width:1920,height:1080,getContext:()=>({drawImage(f){draws.push(f.timestamp);now+=5}})};
 const remote=new BrowseVideo({...common,host:false,canvas,hint:{hidden:true},data(){}},60)
 remote.generation(41);remote.waitKey=false;
 const frame=n=>({timestamp:n*10000,displayWidth:1920,displayHeight:1080,close(){closed.push(n)}})
 now=100000;remote.output(frame(1));paint();paint=null
 for(let n=2;n<=61;n++){now=100000+(n-1)*1000/60;remote.output(frame(n))}
 assert.equal(draws.length,61);assert.equal(closed.length,61)
 remote.output(frame(62));remote.output(frame(63));assert.equal(draws.length,61)
 assert.equal(closed.at(-1),62)
 remote.pause();assert.equal(closed.at(-1),63)
}
