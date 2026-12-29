// The real MusicRoom with controlled local GETs, virtual time and cancellable
// image decodes. No network, real accounts, player instances or timers.
import assert from 'node:assert/strict';
import {MusicRoom,wrap} from '../web/car-room.js';

let time=10000,serial=0;
const timers=new Map(),urls=new Map(),reads=[],writes=[];
globalThis.performance={now:()=>time};
globalThis.setTimeout=(cb,ms)=>{timers.set(++serial,{at:time+ms,cb});return serial};
globalThis.clearTimeout=id=>timers.delete(id);
function advance(ms){
 const end=time+ms;
 for(let i=0;i<100;i++){
  const [first]=Array.from(timers).sort((a,b)=>a[1].at-b[1].at);
  if(!first||first[1].at>end){time=end;return}
  time=first[1].at;timers.delete(first[0]);first[1].cb()
 }
 assert.fail('runaway timer')
}
const drain=async()=>{for(let i=0;i<5;i++)await Promise.resolve()};
const sid='c3'.repeat(16);
const jpeg=n=>Uint8Array.of(255,216,255,n,0,255,217);
const room=owner=>new MusicRoom({
 sid,linked:true,granted:true,pair:true,owner,musicVisible:owner,
 session:()=>null,cinema:{clock:{at:t=>t}},music:{cmd(){}},
 link:{ws:{readyState:1,bufferedAmount:0,send:b=>writes.push(b[20])},send(){return true}}
},sid);

// Intentionally let aborted promises resolve later as a faulty bridge might.
globalThis.fetch=(path,options)=>new Promise(resolve=>{
 assert.equal(options.mode,'same-origin');assert.equal(options.credentials,'omit');
 reads.push({path,signal:options.signal,resolve})
});
const host=room(true);
const publish=n=>host.publish({sid,key:n.toString(16).padStart(32,'0')});
const reply=n=>({ok:true,arrayBuffer:async()=>jpeg(n).buffer});
publish(1);advance(60);publish(2);advance(26);publish(3);
assert.equal(reads.length,1);
advance(60);
assert(reads[0].signal.aborted);
assert.equal(reads.length,2);assert(reads[1].path.endsWith('03'));
reads[0].resolve(reply(1));await drain();
assert.deepEqual(writes,[]);
reads[1].resolve(reply(3));await drain();
assert.deepEqual(writes,[3]);
let delayedBody;
publish(4);reads[2].resolve({ok:true,arrayBuffer:()=>new Promise(r=>{delayedBody=r})});
await drain();advance(300);assert(reads[2].signal.aborted);
publish(5);delayedBody(jpeg(4).buffer);await drain();
reads[3].resolve(reply(5));await drain();assert.deepEqual(writes,[3,5]);
publish(6);host.reset();assert(reads[4].signal.aborted);
publish(7);reads[4].resolve(reply(6));await drain();
host.party.link.ws.bufferedAmount=8192;
reads[5].resolve(reply(7));await drain();
host.party.link.ws.bufferedAmount=0;
publish(8);time+=180; // Timer callback delayed by a busy UI thread.
reads[6].resolve(reply(8));await drain();
assert.deepEqual(writes,[3,5]);assert.equal(timers.size,0);host.reset();

let current,delay=120,canceled=0;
const painted=[];
URL.createObjectURL=()=>{const url='blob:frame-'+current;urls.set(url,current);return url};
URL.revokeObjectURL=url=>assert(urls.delete(url),'unknown or twice-revoked object URL');
const box=()=>({append(){},remove(){},setAttribute(){}});
globalThis.document={body:box(),createElement:tag=>tag==='img'?{
 removeAttribute(){clearTimeout(this.pending)},
 set src(url){
  if(timers.has(this.pending)){canceled++;clearTimeout(this.pending)}
  if(delay==null)return;
  this.pending=setTimeout(()=>{assert(urls.has(url));painted.push(urls.get(url));this.onload?.()},delay)
 }
}:box()};
// Read the byte in each Blob, not the identity of the last frame received.
globalThis.Blob=class{constructor([bytes]){current=bytes[3]}};
const guest=room(false);
const frame=n=>guest.frame(wrap(sid,jpeg(n)).buffer);
guest.accept({music:1},time);
for(let i=1;i<=12;i++){
 frame(i);advance(86);
 if(i===1)assert.equal(guest.lastFrame,0)
}
assert.equal(canceled,0);assert.equal(painted.length,8);
advance(300);assert.equal(painted.at(-1),12);
assert.equal(urls.size,1);
delay=null;frame(13);const old=guest.image.onload;
advance(400);frame(14);frame(15);delay=18;
advance(90);old();advance(20);assert.equal(painted.at(-1),15);
delay=null;frame(16);frame(17);delay=20;guest.image.onerror();
advance(25);assert.equal(painted.at(-1),17);
frame(18);const late=guest.image.onload;guest.reset();
guest.accept({music:1},time);late();assert.equal(guest.lastFrame,0);
frame(19);advance(40);assert.equal(painted.at(-1),19);
guest.party.granted=false;guest.receive(time);
assert.equal(urls.size,0);assert.equal(timers.size,0);
console.log('PASS one active music frame, newest waiting, late and aborted GET/body, slow/failed decoder, revocation and return');
