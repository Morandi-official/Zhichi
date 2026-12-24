import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import WebSocket from 'ws';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';

// Run locally, optionally with DUO_TEST_TLS pointing to a directory with a
// test.key / test.crt pair valid for 127.0.0.1. Keep peer verification on.
const dir=process.env.DUO_TEST_TLS;
const tls=dir?{key:readFileSync(dir+'/test.key'),cert:readFileSync(dir+'/test.crt')}:null;
const options=tls?{ca:tls.cert,origin:'https://appassets.androidplatform.net'}:{};
const main=listen(catalog,{countdown:60,tls});
await once(main.srv,'listening');
const server=(tls?'wss':'ws')+'://127.0.0.1:'+main.srv.address().port+'/v1/play';
const clients=[];
const id=randomBytes(8).toString('hex');
const audio=Buffer.concat([Buffer.from([67,5]),Buffer.from(id,'hex'),Buffer.from([248,255,254])]);
function frame(sid,size=1600){
 const b=Buffer.alloc(size+17);
 b[0]=0x57;b.write(sid,1,16,'hex');
 b.write('ffd8ffe0',17,4,'hex');b.write('ffd9',b.length-2,2,'hex');
 return b
}
async function client(cinema=1,key=randomBytes(16).toString('hex'),call=1,browse=0,avc=0,xt=0){
 const ws=new WebSocket(server,options),p={key,ws,msg:[],frames:[]};clients.push(p);
 ws.on('message',(data,binary)=>binary?p.frames.push(data):p.msg.push(JSON.parse(data)));
 p.send=(t,m={})=>ws.send(JSON.stringify({t,...m}));
 p.film=(op,sid,d)=>p.send('cinema',{op,sid,d});
 p.take=async(t,match=()=>true)=>{
   for(let i=0;i<300;i++){
     const index=p.msg.findIndex(x=>x.t===t&&match(x));
     if(index>=0)return p.msg.splice(index,1)[0];
     await sleep(5)
   }
   throw Error('Missing '+t+' among '+p.msg.map(x=>x.t+'/'+x.op).slice(-6))
 };
 p.event=(op,sid)=>p.take('cinema',m=>m.op===op&&(!sid||m.sid===sid));
 p.flush=async()=>{
   const sent=Date.now();
   p.send('ping',{time:5.5});
   const pong=await p.take('pong');
   assert.equal(pong.time,5.5);
   assert(pong.server>=sent&&pong.server<=Date.now())
 };
 await once(ws,'open');
 p.send('hello',{key,v:2,cinema,call,xt,flash:1,...(browse?{browse}:{}),...(avc?{avc}:{})});await p.take('hello');
 return p
}
async function quiet(sender,...others){
 await sender.flush();
 for(const p of [sender,...others]){
   if(p!==sender)await p.flush();
   assert.equal(p.msg.filter(x=>x.t==='cinema').length,0)
 }
}
async function room(a,b){
 a.send('create',{game:'drift'});
 const {code}=await a.take('room');
 a.film('invite');assert((await a.event('error')).text);
 b.send('join',{code});await a.take('room',m=>m.players[1]);
 return b.take('room')
}
async function invite(a,b){
 a.film('invite');
 const {sid}=await a.event('invite');
 assert.match(sid,/^[0-9a-f]{32}$/);
 assert.deepEqual(await b.event('invite'),{t:'cinema',op:'invite',sid});
 return sid
}
async function accept(a,b,sid){
 b.film('accept',sid);
 for(const p of [a,b]){
   const m=await p.take('room',r=>r.players.every(x=>x&&!x.ready));
   assert(!JSON.stringify(m).includes(sid));
   assert.deepEqual(await p.event('start'),{t:'cinema',op:'start',sid})
 }
}
async function verifyEnd(a,b,sid){
 for(const p of [a,b])assert.deepEqual(await p.event('end'),{t:'cinema',op:'end',sid})
}
// Private browse sockets never take part in the room or the game.
const wait=(socket,event)=>once(socket,event,{signal:AbortSignal.timeout(3500)});
async function browse(ticket){
 const ws=new WebSocket(server.replace(/play$/,'browse'),options);
 const peer={ws,frames:[],control:[]};
 clients.push(peer);
 ws.on('message',(data,binary)=>binary?peer.frames.push(data):peer.control.push(data.toString()));
 await wait(ws,'open');
 peer.closed=new Promise(resolve=>ws.once('close',resolve));
 ws.send(ticket);
 return peer
}
async function drain(...peers){
 for(const {ws} of peers){
  const pong=wait(ws,'pong');ws.ping();await pong
 }
}
async function connectBrowse(a,b,sid,replay=false,both=false){
 const [one,two]=await Promise.all([a.event('pipe',sid),b.event('pipe',sid)]);
 for(const m of [one,two])assert.equal(m.avc,both?1:undefined,'both peers must advertise AVC');
 assert.match(one.ticket,/^[0-9a-f]{48}$/);
 assert.match(two.ticket,/^[0-9a-f]{48}$/);
 assert.notEqual(one.ticket,two.ticket);
 const x=await browse(one.ticket);
 await drain(x);
 assert.deepEqual(x.control,[],'no screen transport before both sockets are bound');
 x.ws.send(frame(sid));
 await drain(x);
 if(replay){
  const duplicate=await browse(one.ticket);
  assert.equal(await duplicate.closed,1008);
 }
 const y=await browse(two.ticket);
 await drain(y,x);
 assert.deepEqual(x.control,['ready']);assert.deepEqual(y.control,['ready']);
 assert.equal(y.frames.length,0);
 return [x,y]
}
// Transport envelopes, not decodable video. No camera, decoder or public network.
function avcUnit(sid,seq,hz,bytes=1000){
 const b=Buffer.alloc(bytes);
 b[0]=86;b.write(sid,1,16,'hex');
 b.writeUInt32BE(1,17);b.writeUInt32BE(seq,21);
 b[25]=seq%hz===1?1:0;
 b.writeUInt16BE(1664,26);b.writeUInt16BE(1184,28);b[30]=hz;
 b[34]=1;b[35]=b[25]?0x65:0x41;
 return b
}
function callUnit(voice,seq,seat){
 const key=seq%30===1;
 // 40 kbit/s mono Opus or 3.25 Mbit/s VP8 at 30 fps, one key per second.
 const b=Buffer.alloc(18+(voice?100:key?46000:12422));
 b[0]=67;b[1]=voice?5:key?3:4;b.write(id,2,8,'hex');b.writeUInt32BE(seq,10);
 b.writeUInt16BE(voice?48000:1920,14);b.writeUInt16BE(voice?960:1080,16);
 b[18]=seat;
 return b
}
async function simultaneous(a,b,x,y,sid,hz){
 const schedule=[],tracks=[],seconds=2;
 function track(name,from,to,type,fps,make){
  const sent=[],delay=[];
  let bytes=0;
  const arrived=(data,binary)=>{
   if(!binary||(type==='screen'?data[0]!==86:data[0]!==67||(data[1]===5)!==(type==='voice')))return;
   const n=data.readUInt32BE(type==='screen'?21:10);
   assert.equal(n,delay.length+1,'missing or reordered '+name);
   if(type!=='screen')assert.equal(data[18],from===a?0:1);
   delay.push(performance.now()-sent[n]);
   bytes+=data.length
  };
  to.ws.on('message',arrived);
  for(let seq=1;seq<=fps*seconds;seq++)schedule.push({
   at:(seq-1)*1000/fps,send(){
    const packet=make(seq);
    sent[seq]=performance.now();from.ws.send(packet)
   }
  });
  tracks.push(elapsed=>{
   to.ws.off('message',arrived);
   assert.equal(delay.length,seconds*fps,name+' delivered');
   const rate=(delay.length-1)*1000/(sent[delay.length]-sent[1]);
   delay.sort((a,b)=>a-b);
   return {name,delivered:delay.length,perSecond:+rate.toFixed(1),
    mbps:+(bytes*.008/elapsed).toFixed(3),
    p95ms:+delay[Math.ceil(delay.length*.95)-1].toFixed(2),maxMs:+delay.at(-1).toFixed(2)}
  })
 }
 track('AVC '+hz,x,y,'screen',hz,i=>avcUnit(sid,i,hz,i%hz===1?78000:hz===120?13200:19100));
 for(const [seat,p,q] of [[0,a,b],[1,b,a]]){
  track('mic '+seat,p,q,'voice',50,i=>callUnit(true,i,seat));
  track('camera '+seat,p,q,'camera',30,i=>callUnit(false,i,seat))
 }
 // Absolute deadlines avoid 8/9 ms rounding drift. If the runner stalls,
 // shift the epoch instead of injecting a synthetic multi-frame burst.
 schedule.sort((a,b)=>a.at-b.at);
 const start=performance.now();let shift=0;
 for(const event of schedule){
  const due=start+shift+event.at;
  const left=due-performance.now();
  if(left>0)await sleep(left);
  const late=performance.now()-due;
  if(late>16)shift+=late;
  event.send()
 }
 await drain(x,a,b,y,a);
 const elapsed=Math.max(seconds*1000+shift,performance.now()-start);
 console.log('Simultaneous synthetic traffic,',tls?'WSS':'WS','loopback, delivery delay from send to peer callback');
 console.table(tracks.map(f=>f(elapsed)));
 a.frames=[];b.frames=[];y.frames=[]
}
async function fastLane(){
 const [a,b]=await Promise.all([client(1,undefined,1,1,1),client(1,undefined,1,1,1)]);
 await room(a,b);
 a.send('call',{op:'invite',id,data:{fhd:true,video:true}});assert((await b.take('call')).data.fhd);
 b.send('call',{op:'accept',id,data:{fhd:true,video:true}});assert((await a.take('call')).data.fhd);
 const sid=await invite(a,b);await accept(a,b,sid);
 const [x,y]=await connectBrowse(a,b,sid,false,true);
 x.ws.send(avcUnit('00'.repeat(16),1,120));x.ws.send(avcUnit(sid,1,121));
 x.ws.send(avcUnit(sid,1,120,270*1024+32));
 for(const [at,value] of [[20,0],[25,2],[26,9],[28,7],[30,0],[31,1],[34,0]]){
  const bad=avcUnit(sid,1,120);bad[at]=value;x.ws.send(bad)
 }
 await drain(x,y);assert.equal(y.frames.length,0);
 for(const hz of [60,120])await simultaneous(a,b,x,y,sid,hz);
 const t=Date.now();
 for(let n=0;n<48;n++)x.ws.send(avcUnit(sid,n,120));
 await drain(x,y);
 assert(y.frames.length>0&&y.frames.length<=5+Math.ceil((Date.now()-t)*.124));
 await drain(x);
 assert.equal(x.frames.length,0,'no screen data returned to the publisher');
 const hints=x.control.slice(1);
 assert(hints.length>=1&&hints.length<=1+Math.floor((Date.now()-t)/240));
 for(const hint of hints)assert.match(hint,/^lost\/1\/\d{1,2}$/);
 assert.deepEqual(y.control,['ready'],'only the publisher handles repair hints');
 // A negotiated receiver may not inject pictures.
 y.ws.send(avcUnit(sid,1,120));assert.equal(await y.closed,1008);await x.closed;
 a.film('end',sid);await verifyEnd(a,b,sid)
}
async function dedicated(){
 const modern=(avc=0)=>client(1,undefined,1,1,avc);
 // One old endpoint keeps the original path. New peers never put the
 // single-use tickets in room snapshots or the path of the socket.
 const [old,fresh,a,b,c,d]=await Promise.all([client(),modern(1),modern(1),modern(),modern(),modern(1)]);
 await room(fresh,old);
 const legacy=await invite(fresh,old);await accept(fresh,old,legacy);
 fresh.film('pipe',legacy);await quiet(fresh,old);
 fresh.ws.send(frame(legacy));await quiet(fresh,old);
 assert.deepEqual(old.frames,[frame(legacy)]);
 fresh.film('end',legacy);await verifyEnd(fresh,old,legacy);
 const lobby=await room(a,b),r=main.hub.rooms.get(lobby.code);
 await room(c,d);
 const other=await invite(c,d);await accept(c,d,other);
 const [x2,y2]=await connectBrowse(c,d,other);
 a.send('call',{op:'invite',id,data:{video:true}});await b.take('call',m=>m.id===id);
 b.send('call',{op:'accept',id});await a.take('call',m=>m.op==='accept');
 const sid=await invite(a,b);
 a.film('pipe',sid);await quiet(a,b);
 await accept(a,b,sid);
 assert(!JSON.stringify(r.cinema).includes('ticket'));
 const [x,y]=await connectBrowse(a,b,sid,true);
 const invalid=await browse('0'.repeat(48));
 assert.equal(await invalid.closed,1008);
 const full=frame(sid,288*1024);
 const malformed=frame(sid);malformed[17]=0;
 x2.ws.send(avcUnit(other,1,120));
 for(const bad of [frame(other),full.subarray(0,-1),audio,malformed,avcUnit(sid,1,60)])x.ws.send(bad);
 x.ws.send(full);
 await drain(x,y,x2,y2);
 assert.deepEqual(y.frames,[full]);assert(!b.frames.length&&!x.frames.length&&!y2.frames.length);
 y.frames=[];
 await sleep(165);

 // A real one-second train of 96 KiB synthetic image envelopes at the
 // encoder's nominal scroll interval, with microphone and VP8 data on
 // the main connections in both directions. No decoder or WAN involved.
 const count=18,scroll=frame(sid,96*1024);
 const camera=Buffer.concat([Buffer.from([67,3]),Buffer.from(id,'hex'),Buffer.alloc(10000)]);
 const started=performance.now();
 for(let i=0;i<count;i++){
  scroll.writeUInt16BE(i,22);x.ws.send(Buffer.from(scroll));
  for(const p of [a,b]){
   p.ws.send(audio);p.ws.send(camera);p.ws.send(audio);p.ws.send(audio)
  }
  await sleep(55);
 }
 await drain(x,y,a,b);
 const elapsed=(performance.now()-started)/1000;
 const numbers=y.frames.map(f=>f.readUInt16BE(22));
 assert.deepEqual(numbers,Array.from({length:count},(_,i)=>i));
 for(const p of [a,b]){
  assert.equal(p.frames.length,count*4);
  assert.equal(p.frames.filter(f=>f.equals(audio)).length,count*3);
  assert.equal(p.frames.filter(f=>f.equals(camera)).length,count)
 }
 console.log('Dedicated browse',tls?'WSS':'WS','loopback',numbers.length,'frames',
   (numbers.length/elapsed).toFixed(1),'fps,',(numbers.length*scroll.length*8e-6/elapsed).toFixed(2),
   'Mbit/s, bidirectional voice and camera delivered');
 y.frames=[];
 // Burst limits on picture count and total bytes are independent. Bound
 // the assertions by elapsed time to tolerate a slow CI host.
 await sleep(170);
 const at=Date.now();
 for(let i=0;i<48;i++)x.ws.send(frame(sid));
 await drain(x,y);
 assert(y.frames.length>=1&&y.frames.length<=2+Math.ceil((Date.now()-at)*.024));
 y.frames=[];
 await sleep(170);
 const then=Date.now();
 for(let i=0;i<7;i++)x.ws.send(full);
 await drain(x,y);
 assert(y.frames.length>=1&&y.frames.length*full.length<=384*1024+(Date.now()-then)*2500);
 assert.equal(y2.frames.length,0);
 // The guest cannot inject pictures. Losing this lane retains the
 // underlying consented session, playback control and call.
 y.ws.send(frame(sid));assert.equal(await y.closed,1008);await x.closed;
 assert.equal(x.frames.length,0);
 assert(r.cinema.active&&r.call.active);
 a.film('data',sid,{kind:'pause'});assert.equal((await b.event('data',sid)).d.kind,'pause');
 a.film('pipe',sid);await quiet(a,b); // backoff
 r.cinema.offeredAt=Date.now()-9000;
 a.film('pipe',sid);
 const [x3,y3]=await connectBrowse(a,b,sid);
 x3.ws.send(full);await drain(x3,y3);assert.deepEqual(y3.frames,[full]);
 b.film('end',sid);await verifyEnd(a,b,sid);
 await Promise.all([x3.closed,y3.closed]);assert(r.call.active&&!r.cinema);
 // A second room remains unaffected until its own consent is revoked.
 x2.ws.send(frame(other));await drain(x2,y2);assert.deepEqual(y2.frames,[frame(other)]);
 d.send('hide',{on:true});await d.flush();main.hub.reap();
 await Promise.all([x2.closed,y2.closed]);
 c.film('end',other);await verifyEnd(c,d,other);
 // Unused credentials are invalid after explicit cancellation or timeout.
 const pending=await invite(a,b);await accept(a,b,pending);
 const first=await a.event('pipe',pending);await b.event('pipe',pending);
 a.film('end',pending);await verifyEnd(a,b,pending);
 assert.equal(await (await browse(first.ticket)).closed,1008);
 const expired=await invite(a,b);await accept(a,b,expired);
 const unused=await b.event('pipe',expired);await a.event('pipe',expired);
 main.hub.reap(Date.now()+9000);
 assert.equal(await (await browse(unused.ticket)).closed,1008);
 a.film('end',expired);await verifyEnd(a,b,expired);
 const maximum=await invite(a,b);await accept(a,b,maximum);
 const [publisher,viewer]=await connectBrowse(a,b,maximum);
 publisher.ws.send(frame(maximum,288*1024+1));
 assert.equal(await publisher.closed,1009);await viewer.closed;
 assert(!viewer.frames.length&&r.cinema.active&&r.call.active);
 b.film('end',maximum);await verifyEnd(a,b,maximum)
}
try{
 {
  const actor=()=>client(1,undefined,1,0,0,1);
  const a=await actor(),b=await actor();
  await room(a,b);
  a.send('cinema',{op:'invite',app:'xt'});
  const {sid,app}=await b.event('invite');
  assert.equal(app,'xt');assert.equal((await a.event('invite')).app,app);
  b.film('accept',sid);await quiet(a,b);
  b.send('cinema',{op:'accept',sid,app});
  for(const p of [a,b])assert.equal((await p.event('start')).app,app);
  const clip={kind:'media',id:'xhs:abcdef1234567890abcdef12',live:false,room:0,bvid:'',aid:0,cid:0,ep:0,
   ms:111,duration:60000,play:true,running:true,speed:1,ready:true};
  a.film('data',sid,{...clip,extra:'test'});
  a.film('data',sid,{...clip,id:'vod:BV123456789A:22:0'});
  await quiet(a,b);
  a.film('data',sid,clip);
  assert.deepEqual((await b.event('data')).d,clip);
  a.film('end',sid);await verifyEnd(a,b,sid);
  const old=await client(),cur=await actor();
  await room(cur,old);
  cur.send('cinema',{op:'invite',app:'xt'});
  assert.match((await cur.event('error')).text,/更新/);
  await quiet(cur,old)
 }
 // Watching privately while waiting must not expire the room. Only a
 // visible host can refresh it. No other seat learns of a private visit.
 const owner=await client(),peer=await client();
 owner.send('create',{game:'blade'});
 const solo=main.hub.rooms.get((await owner.take('room')).code);
 const stale=Date.now()-46*60*1000;
 solo.created=stale;owner.send('keepRoom');await owner.flush();
 main.hub.reap();assert(solo.created>stale&&solo.p[0]&&!solo.cinema);
 peer.send('join',{code:solo.code});await peer.take('room');await owner.take('room');
 solo.created=stale;peer.send('keepRoom');await peer.flush();assert.equal(solo.created,stale);
 owner.send('hide',{on:true});owner.send('keepRoom');await owner.flush();assert.equal(solo.created,stale);
 owner.send('hide',{on:false});owner.send('keepRoom');await owner.flush();
 assert(solo.created>stale&&!solo.cinema);await quiet(owner,peer);
 peer.send('leave');await peer.take('left');await owner.take('room');
 solo.created=stale;main.hub.reap();await owner.take('left');assert(!main.hub.rooms.has(solo.code));
 const [a,b,c,legacy]=await Promise.all([client(),client(),client(),client(0)]);
 const lobby=await room(a,b),other=await room(c,legacy);
 const r=main.hub.rooms.get(lobby.code);
 assert.deepEqual(lobby.players.map(p=>p.cinema),[1,1]);
 assert.deepEqual(other.players.map(p=>p.cinema),[1,0]);
 c.film('invite');assert.match((await c.event('error')).text,/更新/);
 b.film('invite');assert.match((await b.event('error')).text,/房主/);
 await quiet(b,a,c,legacy);

 a.send('ready',{on:true});
 await a.take('room',m=>m.players[0].ready);
 a.send('call',{op:'invite',id,data:{video:true}});await b.take('call',m=>m.id===id);
 b.send('call',{op:'accept',id});await a.take('call',m=>m.op==='accept');
 const sid=await invite(a,b);
 const book={kind:'select',clips:[{name:'公开示例',url:'https://example.org/test.webm'}]};
 const small=frame(sid),big=frame(sid,116*1024);
 a.ws.send(small);
 a.film('accept',sid);a.film('data',sid,book);b.film('accept','stale');
 await quiet(a,b);assert.equal(b.frames.length,0);assert.equal(r.cinema.active,false);
 b.send('ready',{on:true});assert.equal((await b.take('err')).code,'cinema');
 await accept(a,b,sid);
 assert.equal(r.cinema.active,true);
 assert(r.p.every(x=>!x.ready));
 a.send('choose',{game:'ice'});b.send('again');
 for(const p of [a,b])assert.equal((await p.take('err')).code,'cinema');
 assert.equal(r.game,'drift');assert.equal(r.phase,'lobby');
 a.send('cinema',{op:'data',sid,d:book,code:other.code,seat:1});
 assert.deepEqual(await b.event('data'),{t:'cinema',sid,op:'data',d:book});
 assert(!JSON.stringify(r.cinema).includes('example.org'));
 for(const kind of ['status','sync','ready','report']){
   b.film('data',sid,{kind,at:3.125});
   assert.deepEqual((await a.event('data',sid)).d,{kind,at:3.125})
 }
 b.film('data',sid,book);b.film('data',sid,{kind:'play'});
 a.film('data',sid,['play']);a.film('data',sid,{kind:'queue',nested:{constructor:'bad'}});
 a.film('data','wrong',book);a.film('end','wrong');
 c.film('data',sid,book);
 await quiet(c,b);await quiet(a,b,c,legacy);
 assert(r.call.active&&r.cinema.active);
 // Only the visible host can send complete, current-session JPEG frames.
 b.ws.send(small);a.ws.send(frame('00'.repeat(16)));
 const bad=Buffer.from(small);bad[17]=0;a.ws.send(bad);a.ws.send(small.subarray(0,-1));
 a.ws.send(small.subarray(0,18));c.ws.send(small);
 await quiet(b,a);await quiet(c,legacy);
 assert.equal(a.frames.length+b.frames.length+c.frames.length+legacy.frames.length,0);
 a.ws.send(big);a.ws.send(big);await quiet(a,b);
 assert.deepEqual(b.frames,[big]);b.frames=[];
 await sleep(225);
 for(let i=0;i<24;i++)a.ws.send(small);
 await quiet(a,b);
 assert(b.frames.length>=2&&b.frames.length<6);b.frames=[];
 await sleep(125);
 a.ws.send(small);await quiet(a,b);assert.deepEqual(b.frames,[small]);b.frames=[];
 // Validate bound including JSON envelope, independent call media and flow control.
 const sample={t:'cinema',op:'data',sid,d:{kind:'queue',name:''}};
 sample.d.name='x'.repeat(12*1024-Buffer.byteLength(JSON.stringify(sample)));
 a.ws.send(JSON.stringify(sample));assert.deepEqual(await b.event('data'),sample);
 const target=r.p[1].ws;
 // One large picture in flight prevents new frames, but not audio or input.
 Object.defineProperty(target,'bufferedAmount',{value:60000,configurable:true});
 a.ws.send(small);a.ws.send(audio);a.film('data',sid,{kind:'pause'});
 await b.event('data',sid);assert.deepEqual(b.frames,[audio]);b.frames=[];
 Object.defineProperty(target,'bufferedAmount',{value:150000,configurable:true});
 a.film('data',sid,book);await quiet(a,b);delete target.bufferedAmount;
 for(let i=0;i<60;i++)a.film('data',sid,{kind:'cursor',i});
 a.ws.send(audio);await a.flush();await b.flush();
 const received=b.msg.filter(m=>m.t==='cinema');
 b.msg=b.msg.filter(m=>m.t!=='cinema');
 assert(received.length>0&&received.length<60);
 assert.deepEqual(b.frames,[audio]);
 a.film('end',sid);await verifyEnd(a,b,sid);
 assert(r.call.active&&!r.cinema);
 a.ws.send(small);await quiet(a,b);assert.deepEqual(b.frames,[audio]);
 b.ws.send(audio);await b.flush();await a.flush();assert.deepEqual(a.frames,[audio]);
 await sleep(300);
 const next=await invite(a,b);assert.notEqual(sid,next);
 a.film('data',sid,book);b.film('accept',sid);b.film('end',sid);await quiet(a,b);
 assert.equal(r.cinema.active,false);
 r.cinema.expires=Date.now()-10;main.hub.reap();await verifyEnd(a,b,next);
 assert(r.call.active&&!r.cinema);
 // A game can start as soon as viewing ends. It keeps the same phone call.
 for(const p of [a,b])p.send('ready',{on:true});
 await a.take('room',m=>m.phase==='play');
 assert(r.call.active);a.film('invite');await a.event('error');
 await quiet(a,b);

 // When seat zero leaves, seat one becomes host. A viewer without call
 // support can still use the larger event envelope and survive backgrounding.
 c.send('leave');await c.take('left');
 await legacy.take('room',m=>m.host===1);
 const host=await client(1,legacy.key,0),guest=await client(1,undefined,0);
 host.send('join',{code:other.code,resume:true});await host.take('room');
 guest.send('join',{code:other.code});await guest.take('room');
 await host.take('room',m=>m.players[0]);
 const second=main.hub.rooms.get(other.code);
 const live=await invite(host,guest);await accept(host,guest,live);
 second.created=Date.now()-50*60*1000;main.hub.reap();
 guest.send('hide',{on:true});await guest.flush();
 host.ws.send(frame(live));host.film('data',live,book);await quiet(host,guest);
 assert.equal(guest.frames.length,0);
 guest.send('hide',{on:false});await guest.flush();
 host.ws.send(small);host.ws.send(frame(live));await quiet(host,guest);
 assert.deepEqual(guest.frames,[frame(live)]);guest.frames=[];
 guest.film('data',live,{kind:'sync'});await host.event('data',live);
 host.film('data',live,{kind:'queue',name:'a'.repeat(2500)});await guest.event('data',live);
 guest.film('end',live);await verifyEnd(host,guest,live);
 main.hub.reap();assert(second.p.every(Boolean));
 const switched=await invite(host,guest);await accept(host,guest,switched);
 const replacement=await client(1,guest.key);
 replacement.send('join',{code:other.code,resume:true});await replacement.take('room');
 await host.event('end',switched);
 guest.ws.terminate();
 const lost=await invite(host,replacement);await accept(host,replacement,lost);
 replacement.ws.terminate();await host.event('end',lost);
 const resumed=await client(1,replacement.key);
 resumed.send('join',{code:other.code,resume:true});await resumed.take('room');
 host.film('data',lost,book);await quiet(host,resumed);
 const last=await invite(host,resumed);
 resumed.send('leave');await verifyEnd(host,resumed,last);
 await resumed.take('left');
 const closed=once(host.ws,'close');
 host.film('data',last,{kind:'queue',name:'x'.repeat(12288)});
 assert.equal((await closed)[0],1009);
 const tooLarge=once(resumed.ws,'close');
 resumed.ws.send(frame(last,116*1024+1));assert.equal((await tooLarge)[0],1009);
 await Promise.race([
  dedicated().then(fastLane),
  sleep(22000,null,{ref:false}).then(()=>assert.fail('Dedicated browse test timed out'))
 ]);
 assert.equal(main.hub.stats.errors,0);
 console.log('Cinema relay OK: consent, clocks, host JPEGs, limits, audio and control priority, both seats, old clients, background and teardown')
}finally{
 for(const p of clients)p.ws.terminate();
 main.close()
}
