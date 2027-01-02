// Functional callback ordering only. This does not benchmark a device, a
// compositor or a real decoder. No network, videos or camera are involved.
import assert from 'node:assert/strict';
import {BrowseVideo} from '../web/browse-video.js';
import {CarVideo} from '../web/car-video.js';

let time=100,serial=0,paintMs=1;
const jobs=new Map();
Object.defineProperty(globalThis,'performance',{value:{now:()=>time}});
globalThis.requestAnimationFrame=f=>{jobs.set(++serial,f);return serial};
globalThis.cancelAnimationFrame=i=>jobs.delete(i);
function refresh(){
 const callbacks=[...jobs.values()];jobs.clear();
 for(const cb of callbacks)cb(time)
}
class Chunk{constructor(o){Object.assign(this,o);this.byteLength=o.data.byteLength}}
class Codec{
 constructor({output}){this.output=output;this.decodeQueueSize=0}
 configure(config){this.config=config;this.state='configured'}
 decode(chunk){this.frames??=[];this.frames.push(chunk.timestamp)}
 close(){this.state='closed'}
}
globalThis.VideoDecoder=Codec;
globalThis.EncodedVideoChunk=Chunk;

function viewer(display,ready=true){
 const seen=[],closed=[],reports=[],phone={ready,urgent:false};
 const guest=new BrowseVideo({
  host:false,mode:'browse',active:true,detail:true,phone,bytes:new Uint8Array(16),
  canvas:{getContext:()=>({drawImage:f=>{seen.push(f.timestamp/10000);time+=paintMs}})},
  call(){},data:(op,d)=>{if(op==='report')reports.push(d)},waitNote(){},hint:{hidden:true}
 },display);
 guest.generation(1);
 let seq=0;
 function input(rate=60,key=seq===0,step=1){
  const bytes=new Uint8Array(46),h=new DataView(bytes.buffer);
  bytes[0]=86;h.setUint32(17,guest.epoch);h.setUint32(21,seq+=step);
  bytes[25]=+key;h.setUint16(26,880);h.setUint16(28,1920);bytes[30]=rate;
  bytes.set(key?[0,0,0,1,103,66,192,50,0,0,1,101]:[0,0,1,65],31);
  guest.decode(bytes.buffer);
 }
 function output(d=guest.decoder){
  const timestamp=d.frames.shift();
  d.output({timestamp,displayWidth:880,displayHeight:1920,close(){closed.push(timestamp/10000)}})
 }
 function send(rate,key){input(rate,key);output()}
 return {guest,phone,seen,closed,reports,input,output,send}
}

// K80 ci.219 warm-up observations: [outstanding outputs, age of oldest
// input, time since last output]. Later callback times below are synthetic.
// An empty WebCodecs queue did not mean the driver was empty. The key
// request must still happen immediately. Do not feed the rejected delta.
function recovery([n,age,quiet],mode='fresh'){
 const {guest,phone,seen,closed,reports,input,output,send}=viewer(60);
 time+=400;
 if(mode==='fallback')guest.retryHardwareAt=time+5000;
 const mark=time+Math.max(quiet,age)+100;
 time=mark-quiet-20;input();
 const d=guest.decoder;
 const end=Math.min(78,age-6);
 let first=false;
 for(let i=0;i<n;i++){
  const at=mark-age+i*end/(n-1);
  if(!first&&at>=mark-quiet){time=mark-quiet;output();refresh();first=true}
  time=at;input()
 }
 assert(first&&seen.length===1&&!guest.waitKey);
 time=mark;
 if(mode==='queued')d.decodeQueueSize=5;
 input(60,false,mode==='hole'?2:1);
 assert(guest.waitKey&&d.frames.length===n&&reports.filter(m=>m.key).length===1);
 input();assert.equal(d.frames.length,n);
 if(mode==='pause')guest.pause();
 if(mode==='change')guest.generation(2);
 if(mode==='cut')guest.c.protected=true;
 if(mode==='busy')phone.urgent=true;
 if(mode==='end-call')phone.ready=false;
 if(mode==='new-key')input(60,true);
 time+=mode==='stale'?150:mode==='just-late'?81-(age-end):26;
 for(let i=0;i<n;i++)output(d);
 refresh();
 assert.deepEqual(seen,mode==='fresh'?[1,n+1]:[1],mode);
 assert(!reports.some(r=>!r.key&&r.n>1),'never acknowledge a held output as proof of recovery');
 if(mode==='fresh'){
  assert(guest.waitKey);
  time+=50;send(60,true);refresh();
  assert(!guest.waitKey&&seen.at(-1)===n+4);
 }else if(mode==='new-key'){
  output();refresh();assert.equal(seen.at(-1),n+4)
 }
 guest.close();
 assert.equal(closed.length,n+1+Number(['fresh','new-key'].includes(mode)));
 assert.equal(jobs.size,0)
}
for(const tuple of [[4,94,92],[5,84,74],[6,87,94],[5,97,97],[4,81,104]])recovery(tuple);
for(const mode of ['queued','hole','pause','change','cut','busy','end-call','fallback','stale','just-late','new-key'])
 recovery([4,94,92],mode);
console.log('PASS five driver stalls, strict repair guard, bounded last picture, gaps, privacy and resume');

for(const display of [60,90,120]){
 const {guest,phone,seen,closed,send}=viewer(display);
 // The panel advertised by Android can run faster than the incoming stream.
 // A callback just before refresh can still make the current presentation.
 send();time+=2;send();
 assert.deepEqual(seen,[1,2],'avoid losing a freshly decoded picture behind the next refresh');
 assert.equal(jobs.size,0);
 // A long queue draining in one event turn must still have bounded cost.
 for(let i=0;i<12;i++)send();
 assert(seen.length<=3&&jobs.size===1);
 refresh();assert.equal(seen.at(-1),14);
 assert.deepEqual(closed,Array.from({length:14},(_,i)=>i+1));
 time+=50;phone.urgent=true;
 send();send();assert.equal(jobs.size,1);
 guest.pause();phone.urgent=false;refresh();
 assert.equal(closed.length,16);assert(!seen.includes(16));
 guest.close()
}
{
 const {guest,seen,closed,send}=viewer(60);
 paintMs=15;send();paintMs=1;send();send();
 assert(jobs.size===1,'expensive rendering must coalesce the next burst');
 refresh();assert.deepEqual(seen,[1,3]);
 time+=500;send();send();assert.deepEqual(seen,[1,3,4,5]);
 guest.close();assert.equal(closed.length,5)
}
for(const mode of ['no call','high rate','low rate','decoder retry','urgent','old frame']){
 const {guest,phone,seen,closed,input,output}=viewer(120,mode!=='no call');
 if(mode==='decoder retry')guest.retryHardwareAt=time+5000;
 if(mode==='urgent')phone.urgent=true;
 const rate=mode==='high rate'?120:mode==='low rate'?30:60;
 input(rate);
 if(mode==='old frame')time+=150;
 output();
 assert.deepEqual(seen,[],mode);
 refresh();assert.deepEqual(seen,[1],mode);
 guest.close();assert.deepEqual(closed,[1])
}
{
 // The original car player sends the same AVC headers through its data
 // channel. A pending frame must not revive the canvas after stop().
 const pictures=[],acks=[],closed=[];
 const image={hidden:false},party={phone:{ready:true,urgent:false}};
 const canvas={setAttribute(){},getContext:()=>({drawImage:f=>pictures.push(f.timestamp/10000)})};
 globalThis.document={createElement:()=>canvas};
 const player=new CarVideo({sid:'00'.repeat(16),live:true,party,valid:()=>true,
  image,view:{append(){}},api:(op,d)=>acks.push([op,d.n])});
 function deliver(n){
  const b=new Uint8Array(46),v=new DataView(b.buffer);
  b[0]=86;v.setUint32(17,1);v.setUint32(21,n);b[25]=+(n===1);
  v.setUint16(26,1280);v.setUint16(28,720);b[30]=60;
  b.set(n===1?[0,0,0,1,103,66,192,50,0,0,1,101]:[0,0,1,65],31);
  player.consume(b.buffer);
  const d=player.decoder.decoder;
  d.output({timestamp:d.frames.shift(),displayWidth:1280,displayHeight:720,close(){closed.push(n)}})
 }
 deliver(1);deliver(2);assert.deepEqual(pictures,[1,2]);
 assert.deepEqual(acks,[['motion',1]]);
 assert(!canvas.hidden&&image.hidden);
 party.phone.urgent=true;deliver(3);
 assert(jobs.size===1);player.stop();refresh();
 assert(canvas.hidden&&!image.hidden);
 assert.deepEqual(pictures,[1,2]);assert.deepEqual(closed,[1,2,3])
}
console.log('PASS paired direct paint, bounded catch-up, voice/heat pressure, restart, music handoff and slow/late frame guards');
