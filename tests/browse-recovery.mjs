// Paired state machines with independent control and image queues. No
// credentials or traffic are involved. This covers the BT and XT pipe.
import assert from 'node:assert/strict';
import {BrowseVideo} from '../web/browse-video.js';

let t=10,raf;
Object.defineProperty(globalThis,'performance',{value:{now:()=>t}});
globalThis.requestAnimationFrame=fn=>{raf=fn;return 1};
globalThis.cancelAnimationFrame=()=>{raf=null};
globalThis.VideoDecoder=class {
 constructor({output,error}){this.output=output;this.error=error;this.decodeQueueSize=0}
 configure(){this.state='configured'}
 decode(chunk){this.output({timestamp:chunk.timestamp,displayWidth:1280,displayHeight:800,close(){}})}
 close(){this.state='closed'}
};
globalThis.EncodedVideoChunk=class{constructor(o){Object.assign(this,o)}};

function pair(){
 const reports=[],commands=[],epochs=[],pictures=[],paints=[];
 const shared={active:true,mode:'browse',detail:true,bytes:new Uint8Array(16)};
 const host=new BrowseVideo({...shared,host:true,phone:{},call:(...a)=>commands.push(a),
  refreshHost(){epochs.push(host.epoch)},
  pipe:{readyState:1,bufferedAmount:0,send:b=>pictures.push(b.buffer)}},120);
 const guest=new BrowseVideo({...shared,host:false,phone:{},call(){},waitNote(){},spinner:{},
  canvas:{getContext:()=>({drawImage:f=>paints.push(f.timestamp)})},
  data:(kind,d)=>reports.push({kind,...d})},120);
 function step(ms=0){
  t+=ms;
  guest.pulse(t);
  for(const m of reports.splice(0))host.accept(m);
  for(const epoch of epochs.splice(0))guest.generation(epoch)
 }
 function feed(k=true,show=true){
  host.send(['AAAAAWdCwDIAAAABZQA=',k,1280,800,60,2,Date.now()]);
  const p=pictures.shift();
  if(!k){assert(!p);return}
  assert(p);
  if(show){
   guest.decode(p);
   const f=raf;raf=null;f?.();
   step(60)
  }
  return p
 }
 function close(){host.close();guest.close()}
 step();
 assert.equal(host.epoch,1);assert.equal(guest.epoch,1);
 return {host,guest,feed,step,close,commands,epochs,reports,paints}
}

{
 const {host,guest,feed,step,close,commands,reports,paints}=pair();
 const old=feed();
 assert(host.proven&&guest.proven);
 const decoder=guest.decoder;
 host.fail();step();assert(!host.epoch&&!guest.epoch);
 assert.deepEqual(commands.at(-1),['stream','0']);
 step(2000);assert(!host.epoch,'cooldown even for frequent ready messages');
 host.c.phone.urgent=true;step(2000);assert(!host.epoch,'do not compete with voice');
 host.c.phone.urgent=false;
 guest.c.phone.urgent=true;step(2000);assert(!host.epoch);
 guest.c.phone.urgent=false;
 step(2000);assert.equal(host.epoch,2);assert.equal(guest.epoch,2);
 guest.decode(old);decoder.error();assert(!raf);
 assert(!reports.length);
 assert.deepEqual(paints,[10000]);
 feed(false);assert.deepEqual(paints,[10000],'new epoch must start on a key');
 guest.c.url='pending fallback';guest.c.clearJpeg=()=>{guest.c.url=null};
 feed();assert.deepEqual(paints,[10000,10000]);
 assert.equal(guest.c.url,null,'revoke a pending JPEG before its late callback can hide AVC');
 close()
}
{
 const {host,guest,feed,step,close,reports,paints}=pair();
 feed();
 guest.fail();
 const decline=reports.pop();
 assert.deepEqual(decline,{kind:'ready',avc:0,v:1,retry:1});
 guest.generation(1);assert.equal(reports.length,0);
 step(1650);guest.generation(1);assert.deepEqual(reports,[decline]);
 step();assert.equal(host.epoch,0);assert.equal(guest.epoch,0);
 step(3300);assert.equal(host.epoch,2);
 host.accept(decline);guest.generation(1);
 assert.equal(host.epoch,2);assert.equal(guest.epoch,2);
 feed();assert.equal(paints.length,2);
 // A healthy period replenishes the bounded retry budget.
 for(let i=0;i<8;i++){t+=4000;feed()}
 assert.equal(host.retries,0);
 close()
}
{
 const {host,guest,feed,step,close,paints}=pair();
 const lost=feed(true,false);
 t+=5350;host.pulse(t);step();
 assert(!host.epoch&&!guest.epoch);
 step(3200);assert.equal(host.epoch,2);guest.decode(lost);assert(!raf);
 feed();assert.equal(paints.length,1);
 close()
}
{
 const {host,guest,feed,step,close,reports}=pair();
 feed(true,false);step(4350);
 assert(!host.epoch&&!guest.epoch,'a missing first presentation may renegotiate');
 step(3500);assert.equal(host.epoch,2);
 feed();guest.fail();
 const old=reports.pop();
 // Hidden then visible may reach the host before a delayed decline.
 host.c.hide=true;host.pause();guest.pause();host.c.hide=false;host.resume();
 step();host.accept(old);
 assert.equal(guest.epoch,3);assert.equal(host.epoch,3);
 close()
}
{
 const {host,guest,feed,step,close,commands}=pair();
 feed();
 for(const delay of [3000,12000,30000]){
  host.fail();step();
  const since=t;
  for(let n=0;n<delay-1600;n+=1600){step(1600);assert(!host.epoch)}
  step(1800);assert(t-since>=delay);assert(host.epoch&&guest.epoch);feed()
 }
 host.fail();step();
 for(let n=0;n<30;n++)step(6000);
 assert(!host.epoch&&!guest.epoch);
 assert.equal(commands.filter(([k,v])=>k==='stream'&&v!=='0').length,4);
 close()
}
for(const k of ['hide','protected','player','close']){
 const {host,guest,feed,step,close,commands}=pair();
 feed();host.fail();step();
 const count=commands.length;
 if(k==='close')close();
 else{
  if(k==='player')host.c.mode='player';
  else host.c[k]=true;
  host.pause()
 }
 step(50000);
 host.accept({kind:'ready',avc:1,hz:120});
 assert.equal(commands.length,count);
 assert(!host.epoch);
 close()
}
for(const source of ['encoder','decoder']){
 const {host,guest,step,close}=pair();
 if(source==='encoder')host.fail();else guest.fail();
 step();step(35000);step(35000);
 assert(!host.epoch&&!guest.epoch,'unsupported codec must stay on JPEG');
 close()
}
console.log('Paired AVC recovery, delayed controls, loss, pressure, retry limits and privacy passed');

// Exercise each app's actual Cinema routing too. Only Android callbacks,
// transport delivery and WebCodecs are simulated.
globalThis.window={Duo:{}};
globalThis.CanvasRenderingContext2D=class {};
const {Cinema}=await import('../web/cinema.js');
for(const xt of [false,true]){
 const wire=[],images=[];
 const seats=[true,false].map((host,i)=>Object.assign(Object.create(Cinema.prototype),{
  xt,host,active:true,agreed:true,mode:'browse',sid:'test',detail:true,bytes:new Uint8Array(16),
  link:{send(k,{sid,op,d}){
   assert(k==='cinema'&&op==='data'&&sid==='test');
   wire.push([1-i,d]);return true
  }},
  phone:{},call(){},follow:{reset(){}},status(){},waitNote(){},hint:{hidden:true},
  canvas:{hidden:false,getContext:()=>({drawImage(){t+=8}})},spinner:{}
 }));
 const [host,guest]=seats;
 host.pipe={readyState:1,bufferedAmount:0,send:b=>images.push(b.buffer)};
 for(const seat of seats)seat.video=new BrowseVideo(seat,120);
 function drain(){
  while(wire.length){const [i,d]=wire.shift();seats[i].incoming(d)}
 }
 function present(){
  host.receive('avc',['AAAAAWdCwDIAAAABZQA=',true,1280,800,60,2,Date.now()]);
  guest.video.decode(images.shift());t+=30;raf();drain();assert(host.video.acknowledged)
 }
 function restart(ms,epoch){
  drain();assert(!guest.video.epoch&&!host.video.epoch);
  t+=ms;guest.video.pulse(t);drain();
  assert.equal(host.video.epoch,epoch);assert.equal(guest.video.epoch,epoch);present()
 }
 drain();present();
 host.receive('fallback');restart(3500,2);
 guest.video.fail();restart(12500,3);
 for(const seat of seats)seat.video.close()
}
console.log('BT and XT Cinema signaling after sender and receiver failures passed');

// One-use bridge: fake same-origin intercepts only, no network. A later
// in-memory delta must not overtake a slow key or cross stream generations.
{
 const fetch=globalThis.fetch,location=globalThis.location;
 globalThis.location={origin:'https://appassets.androidplatform.net'};
 const jobs=[];
 globalThis.fetch=(url,options)=>new Promise(resolve=>jobs.push({url,options,resolve}));
 const raw=i=>Uint8Array.of(0,0,0,1,i);
 const packet=(s,key=true)=>[s,key,1280,800,60,1,Date.now()];
 const done=()=>new Promise(resolve=>setImmediate(resolve));
 const send=(host,s,k=true)=>host.ingest(packet(s.repeat(32),k),true);
 const fulfill=(i,v)=>jobs[i].resolve({ok:true,arrayBuffer:()=>raw(v).buffer});
 const {host,close,commands}=pair();
 assert.deepEqual(commands.at(-1),['binary','1']);
 const writes=[];
 host.c.pipe.send=b=>writes.push(b.at(-1));
 send(host,'a');send(host,'b',false);
 host.ingest(packet(Buffer.from(raw(3)).toString('base64'),false));
 assert.equal(jobs[0].url,'/ui/_duo_frame/'+'a'.repeat(32));
 assert.equal(jobs[0].options.credentials,'omit');assert.equal(jobs[0].options.redirect,'error');
 assert.equal(jobs[0].options.mode,'same-origin');
 fulfill(1,2);await done();assert.deepEqual(writes,[]);
 fulfill(0,1);await done();assert.deepEqual(writes,[1,2,3]);
 send(host,'f');host.pause();host.resume();assert.equal(jobs[2].options.signal.aborted,true);
 fulfill(2,4);await done();assert.deepEqual(writes,[1,2,3]);
 send(host,'d');jobs[3].resolve({ok:false});await done();
 assert.deepEqual(commands.slice(-2),[['binary','0'],['keyFrame']]);
 const inline=Buffer.from(raw(5)).toString('base64');
 host.ingest(packet(inline,false));assert.deepEqual(writes,[1,2,3]);
 host.ingest(packet(inline));assert.deepEqual(writes,[1,2,3,5]);
 close();
 const late=pair();
 send(late.host,'e');
 await new Promise(resolve=>setTimeout(resolve,100));
 assert.equal(jobs[4].options.signal.aborted,true);
 assert.deepEqual(late.commands.slice(-2),[['binary','0'],['keyFrame']]);
 late.close();
 const invalid=pair();invalid.host.ingest(packet('../private'),true);
 assert.equal(jobs.length,5);assert.equal(invalid.host.binaryBlocked,true);invalid.close();
 globalThis.fetch=fetch;globalThis.location=location;
 console.log('One-use bridge: out-of-order, inline, epoch, timeout, fallback, invalid handle OK')
}

// One delayed 410 (expired single-use local frame) is recoverable. No
// probing while the camera is adapting. A second miss sticks to inline
// data, even across several more minutes of healthy receipts.
{
 const fetch=globalThis.fetch,location=globalThis.location;
 globalThis.location={origin:'https://appassets.androidplatform.net'};
 globalThis.fetch=async()=>({ok:false,status:410});
 const {host,commands,close}=pair();
 const binary=()=>commands.filter(([k])=>k==='binary').map(([,v])=>v).join('');
 let frames=0;
 host.c.pipe.send=()=>frames++;
 const expire=async()=>{
  host.ingest(['a'.repeat(32),true,1920,1080,60,1,Date.now()],true);
  await new Promise(resolve=>setImmediate(resolve))
 };
 const run=seconds=>{
  const last=frames;
  for(let i=0;i<60*seconds;i++){
   t+=1000/60;
   host.ingest(['AAAAAWdCwDIAAAABZQA=',i%60===0,1920,1080,60,2,Date.now()]);
   if(i%10===0)host.accept({v:host.epoch,n:host.seq,fps:60});
   if(i%30===0)host.pulse(t)
  }
  assert.equal(frames-last,seconds*60)
 };
 await expire();
 run(7);assert.equal(binary(),'10');
 host.c.phone.urgent=false;host.c.phone.congested=true;
 run(6);assert.equal(binary(),'10');
 host.c.phone.congested=false;
 run(1);assert.equal(binary(),'10');
 run(4);assert.equal(binary(),'101');
 await expire();run(120);assert.equal(binary(),'1010');
 assert(host.binaryBlocked);close();
 globalThis.fetch=fetch;globalThis.location=location;
 console.log('Binary bridge one-shot recovery, sustained inline fallback and camera priority OK')
}

// The dedicated socket can signal a dropped frame before a guest sees
// its successor. This is one loss with two witnesses, not two losses.
// Neither report should break a replacement IDR already in flight.
for(const beforeIDR of [true,false]){
 const {host,guest,feed,close,reports,commands}=pair();
 feed();
 const packets=[];
 host.c.pipe.send=b=>packets.push(b.buffer);
 const packet=key=>host.send(['AAAAAWdCwDIAAAABZQA=',key,1280,800,60,2,Date.now()]);
 t+=17;packet(false);t+=17;packet(false);
 t+=11;host.lost('lost/'+host.epoch+'/2');
 assert(host.waitKey);
 t+=18;guest.decode(packets[1]);
 assert.equal(reports.length,1);
 const correction=reports.shift();
 if(beforeIDR)host.accept(correction);
 t+=15;packet(true);
 if(!beforeIDR)host.accept(correction);
 assert(!host.waitKey,'do not block the delta after an in-flight IDR');
 assert.equal(host.actual,60,'a single dropped reference does not depress the rate');
 t+=17;packet(false);
 assert.equal(packets.length,4);
 assert.equal(commands.filter(([k])=>k==='keyFrame').length,1);
 guest.decode(packets[2]);guest.decode(packets[3]);
 assert.equal(guest.seq,5);
 // A new break beyond the repair point still needs a real repair.
 t+=300;packet(false);packet(false);guest.decode(packets[5]);
 host.accept(reports.find(m=>m.key));
 assert(host.waitKey);
 assert.equal(commands.filter(([k])=>k==='keyFrame').length,2);
 close()
}
console.log('Relay loss and delayed guest requests share one warm AVC repair');
