import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import WebSocket from 'ws';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
import {Link} from '../web/relay.js';

// Reserve a bounded tail for shutdown controls only. No invitations or stale
// commands should be retried after the transport recovers.
{
 const link=Object.create(Link.prototype),sent=[];
 const ws=link.ws={readyState:1,bufferedAmount:210000,send(b){sent.push(JSON.parse(b))}};
 for(const [t,data={}] of [['call',{op:'end'}],['call',{op:'decline'}],['cinema',{op:'end'}],
    ['spectate',{op:'end'}],['hide',{on:true}],['leave'],['returnLobby',{code:'123456',round:3}]]){
   assert(link.send(t,data));assert.deepEqual(sent.pop(),{t,...data})
 }
 for(const [t,data] of [['call',{op:'invite'}],['call',{op:'accept'}],['cinema',{op:'open'}],
    ['spectate',{op:'start'}],['leave',{t:'create'}],['hide',{on:false}],['ready',{on:true}],
    ['call',{op:'end',data:'画'.repeat(80)}]])assert(!link.send(t,data));
 ws.bufferedAmount=262140;assert(!link.send('leave'));
 ws.bufferedAmount=0;ws.readyState=3;assert(!link.send('leave'));
 ws.readyState=1;assert(link.send('ping'));assert.deepEqual(sent,[{t:'ping'}])
 let rejoins=0;
 link.reconnect=()=>rejoins++;link.last=performance.now();ws.bufferedAmount=210000;
 link.visibility(false,true);
 assert.equal(rejoins,1);assert.deepEqual(sent,[{t:'ping'}])
}

// WebView can continue dispatching packets while its interval timer is
// starved. Exercise the actual socket handlers with eight seconds of data
// and no timer ticks, including a muted camera-independent client.
{
 const oldSocket=globalThis.WebSocket,oldClock=Object.getOwnPropertyDescriptor(globalThis,'performance');
 const probes=[];let now=0;
 try{
   Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
   globalThis.WebSocket=class{
     readyState=1;bufferedAmount=0;
     send(s){if(JSON.parse(s).t==='ping')probes.push(now)}
     close(){this.readyState=3}
     feed(m){this.onmessage({data:JSON.stringify(m)})}
   };
   const link=Object.assign(Object.create(Link.prototype),{
     ev:{frame(){},signal(){},gameStream:()=>true},lanes:{},tries:0,profile:{},history:[]
   });
   link.connect();const w=link.ws;
   w.onopen();w.feed({t:'hello'});w.feed({t:'room',phase:'play',game:'drift'});
   const frames=()=>{for(let j=0;j<12;j++)w.onmessage({data:new ArrayBuffer(16)})};
   for(let i=0;i<16;i++){now+=500;frames()}
   assert.deepEqual(probes,[0,2000,4000,6000,8000]);
   link.heartbeat();probes.length=0;
   for(let i=0;i<5;i++){now+=500;frames();assert.equal(probes.length,i);link.heartbeat()}
   assert.equal(probes.length,5);
   link.hidden=true;now+=5000;frames();assert.equal(link.serviceControl(),false);assert.equal(probes.length,5);
   link.hidden=false;w.feed({t:'room',phase:'lobby'});probes.length=0;
   now+=5000;frames();assert.equal(link.serviceControl(),false);assert.equal(probes.length,0);

   // During heavier load even socket events can sit behind animation
   // frames. Never count a local ping as an incoming packet.
   w.feed({t:'room',phase:'play',game:'drift'});
   link.heartbeat();probes.length=0;
   const receivedAt=link.last;
   for(let i=1;i<=80;i++){now+=100;assert.equal(link.serviceControl(),i>14)}
   assert.deepEqual(probes.map(s=>s-receivedAt),[1800,3600,5400,7200]);
   assert.equal(link.last,receivedAt);
   w.feed({t:'pong',time:probes.at(-1)});link.heartbeat();
   assert.equal(link.serviceControl(),false);

   // A long task can cause the delayed timer to be dispatched *before*
   // the waiting socket data. Test it separately from a real network loss.
   const stalled=(before,delay)=>{
     const a=Object.assign(Object.create(Link.prototype),{
       ev:{frame(){},signal(){},gameStream:()=>true},lanes:{},tries:0,profile:{},history:[]
     });
     a.connect();const ws=a.ws;ws.onopen();ws.feed({t:'hello'});ws.feed({t:'room',phase:'play',game:'blade'});
     a.bootGrace=0;a.last=now-before;
     probes.length=0;now+=delay;a.heartbeat();return a
   };
   const alive=stalled(190,13700);
   assert(alive.ws&&alive.grace>now);assert.equal(probes.length,1);
   now+=130;alive.ws.feed({t:'pong',time:probes[0]});assert.equal(alive.grace,0);
   now+=600;alive.heartbeat();assert(alive.ws);
   const offline=stalled(0,13700);now+=801;offline.heartbeat();assert.equal(offline.ws,null);
   assert.equal(stalled(3000,13700).ws,null); // already stale before the timer delay
   assert.equal(stalled(3700,500).ws,null); // timely timer, no incoming traffic
   // During a Hongguo player handoff WebView can process native media
   // callbacks or messages, but starve its ordinary timers. A local
   // sample may request a ping. It cannot acknowledge that ping.
   const film=(app='hg')=>{
     const a=Object.assign(Object.create(Link.prototype),{
       ev:{frame(){},signal(){}},lanes:{},tries:0,profile:{},history:[]
     });
     a.connect();const ws=a.ws;ws.onopen();ws.feed({t:'hello'});
     ws.feed({t:'room',phase:'lobby',players:[{online:true},{online:true}]});
     ws.feed({t:'cinema',op:'invite',app,sid:'red'});
     ws.feed({t:'cinema',op:'start',app,sid:'red'});
     probes.length=0;return a
   };
   const red=film(),start=now;
   for(let j=0;j<64;j++){now+=125;red.serviceControl()}
   assert.deepEqual(probes.map(p=>p-start),[1750,3500,5250,7000]);
   assert.equal(red.last,start);
   red.ws.feed({t:'cinema',op:'end',sid:'old'});
   now+=2000;assert(red.serviceControl());
   red.ws.feed({t:'cinema',op:'end',sid:'red'});
   now+=2000;assert(!red.serviceControl());
   const queued=film();
   now+=11700;queued.heartbeat();
   assert(queued.ws&&queued.grace>now);assert.equal(probes.length,1);
   now+=100;queued.ws.feed({t:'pong',time:probes[0]});
   assert(queued.ws&&!queued.grace);
   const missing=film();now+=11700;missing.heartbeat();
   now+=801;missing.heartbeat();assert.equal(missing.ws,null);
   const timely=film();
   for(let j=0;j<19;j++){now+=500;timely.heartbeat()}
   assert.equal(timely.ws,null);
   const bg=film();bg.visibility(true,true);
   now+=3200;assert(!bg.serviceControl());assert(!bg.pairedMedia);
   for(const app of [null,'xt','tree']){
    const p=film(app);
    now+=2100;assert(p.serviceControl());
    p.ws.feed({t:'follow',op:'start',sid:'same'});
    p.ws.feed({t:'cinema',op:'end',sid:'red'});assert(p.pairedMedia);
    p.ws.feed({t:'follow',op:'end',sid:'old'});assert(p.pairedMedia);
    p.ws.feed({t:'follow',op:'end',sid:'same'});assert(!p.pairedMedia);
    p.ws.feed({t:'call',op:'invite',id:'video'});
    p.ws.feed({t:'call',op:'accept',id:'video'});
    now+=2000;assert(p.serviceControl());
    p.ws.feed({t:'call',op:'end',id:'video'});assert(!p.pairedMedia)
   }

 }finally{
   globalThis.WebSocket=oldSocket;
   Object.defineProperty(globalThis,'performance',oldClock)
 }
}

// Local integration with real sockets. No cameras, microphones or external ICE
// servers are required to test signalling, consent and isolated frame relays.
const main=listen(catalog,{countdown:100});
await once(main.srv,'listening');
const url='ws://127.0.0.1:'+main.srv.address().port+'/v1/play';
const clients=[];
const randomId=()=>randomBytes(8).toString('hex');
const packet=(id,kind=1,bytes=Buffer.from([1,2,3]))=>
 Buffer.concat([Buffer.from([67,kind]),Buffer.from(id,'hex'),bytes]);
async function client({call=true,key=randomBytes(16).toString('hex'),flash=true}={}){
 const ws=new WebSocket(url),p={key,ws,msg:[],frames:[]};clients.push(p);
 ws.on('message',(data,binary)=>{
  if(binary)p.frames.push(data);
  else p.msg.push(JSON.parse(data))
 });
 p.send=(t,m={})=>ws.send(JSON.stringify({t,...m}));
 p.signal=(op,id,data={})=>p.send('call',{op,id,data});
 p.take=async(t,pred=()=>true)=>{
  for(let i=0;i<320;i++){
   const index=p.msg.findIndex(m=>m.t===t&&pred(m));
   if(index>=0)return p.msg.splice(index,1)[0];
   await sleep(5)
  }
  throw Error('Missing '+t+' '+p.msg.map(x=>x.t).slice(-7))
 };
 p.call=(op,id)=>p.take('call',m=>m.op===op&&m.id===id);
 p.flush=async()=>{p.send('ping',{time:17});await p.take('pong')};
 p.clear=()=>{p.msg.length=0;p.frames.length=0};
 await once(ws,'open');
 p.send('hello',{v:2,key,call:call?1:undefined,flash:flash?1:undefined});
 p.hello=await p.take('hello');return p
}
async function join(a,b,game){
 a.send('create',{game});const {code}=await a.take('room');
 b.send('join',{code});
 const room=await b.take('room',m=>m.code===code);
 await a.take('room',m=>m.code===code&&m.players[1]);
 return room
}
async function noCall(sender,...receivers){
 await sender.flush();
 for(const p of receivers){
  await p.flush();
  assert.equal(p.msg.filter(x=>x.t==='call').length,0);
  assert.equal(p.frames.length,0)
 }
}
async function accept(a,b,id){
 a.signal('invite',id,{video:true,audio:true});
 const invite=await b.call('invite',id);
 assert.deepEqual(invite.data,{video:true,audio:true});
 b.signal('accept',id,{video:true,audio:true});
 await a.call('accept',id)
}
async function expectClose(p,bytes){
 const closed=once(p.ws,'close');p.ws.send(bytes);
 assert.equal((await closed)[0],1009)
}
try{
 const [a,b,c,d,old]=await Promise.all([client(),client(),client(),client({flash:false}),client({call:false})]);
 const id=randomId(),alt=randomId();
 const lobby=await join(a,b,'ice'),other=await join(c,old,'drift');
 const r=main.hub.rooms.get(lobby.code);
 assert.deepEqual(lobby.players.map(x=>x.call),[1,1]);
 assert.deepEqual(other.players.map(x=>x.call),[1,0]);
 c.signal('invite',id);
 assert.equal((await c.call('decline',id)).data.reason,'unsupported');
 await noCall(c,old);
 old.send('leave');await old.take('left');
 c.signal('invite',alt);
 assert.equal((await c.call('decline',alt)).data.reason,'offline');
 d.send('join',{code:other.code});await d.take('room');
 await c.take('room',x=>x.players[1]?.call===1);
 a.signal('invite','INVALID');a.signal('accept',id);
 a.signal('offer',id,{sdp:'x'});a.ws.send(packet(id));await noCall(a,b);
 a.signal('invite',id);await b.call('invite',id);
 b.signal('invite',alt);assert.equal((await b.call('decline',alt)).data.reason,'busy');
 a.signal('accept',id); // Caller cannot consent for the other seat.
 a.signal('offer',id,{type:'offer',sdp:'x'.repeat(4096)});
 a.signal('ice',id,{candidate:'example'});a.ws.send(packet(id));
 await noCall(a,b);
 b.signal('accept',alt);b.ws.send(packet(id));await noCall(b,a);
 assert.equal(r.call.active,false);
 b.signal('decline',id);await a.call('decline',id);assert.equal(r.call,null);

 // Both users can leave a running game without leaving each other.
 // A delayed command cannot cancel a rematch, a new room, a pending
 // invitation or the ongoing call, even after the game switches.
 {
  const x=await client(),y=await client(),cid=randomId();
  const {code}=await join(x,y,'blade');
  const room=main.hub.rooms.get(code);
  assert.equal(x.hello.returnLobby,1);
  const back=(seat,round,c=code)=>seat.send('returnLobby',{round,code:c});
  const stage=(phase,round)=>Promise.all([x,y].map(p=>p.take('room',m=>m.phase===phase&&m.round===round)));
  const start=async round=>{
    for(const p of [x,y])p.send('ready',{on:true});
    await stage('count',round)
  };
  const speech=packet(cid,5,Buffer.from([248,255,254]));
  const stillCalling=async()=>{
    assert.equal(room.call?.id,cid);assert(room.call.active);
    for(const [src,dest] of [[x,y],[y,x]]){
      dest.frames=[];src.ws.send(speech);await src.flush();await dest.flush();
      assert.deepEqual(dest.frames,[speech]);
      assert(!dest.msg.some(m=>m.t==='left'||m.t==='call'&&m.op==='end'))
    }
  };
  await accept(x,y,cid);
  await start(1);await stage('play',1);
  y.send('i',{a:{k:8},q:1,round:1});assert.equal((await x.take('pad')).k,8);
  // A real speech packet on the control socket proves that socket is
  // active, even during a gap in controllers and app-level pings.
  const talking=room.p[1];
  const voice=packet(cid,5,Buffer.from([0,0,0,1,187,128,3,192,248,255,254]));
  const badLength=Buffer.from(voice);badLength[17]--;
  y.ws.send(speech);y.ws.send(badLength);y.ws.send(packet(randomId(),5,voice.subarray(10)));
  await y.flush();await x.flush();
  assert(!room.call.voiceAt);
  x.frames=[];y.ws.send(voice);
  for(let n=0;n<200&&!x.frames.length;n++)await sleep(5);
  assert.deepEqual(x.frames,[voice]);
  assert.equal(room.call.voiceAt[0],0);
  talking.watch=true;talking.last=Date.now()-7100;
  main.hub.reap();assert.equal(talking.ws.readyState,1);
  back(x,1,other.code);back(y,0);back(x,'1');await x.flush();await y.flush();
  assert.equal(room.phase,'play');assert.equal(room.data.keys[1],8);
  // Simulate a burst of delayed game inputs. Stopping must still work, but
  // must not reset a rate limit or promote other traffic.
  room.p[1].budget=-18;room.p[1].menu=-2;
  back(y,1);const waiting=await stage('lobby',1);
  assert(room.p[1].menu<0);
  room.p[1].budget=80;room.p[1].menu=16;
  assert.equal((await x.take('pad')).k,0);
  assert.equal(room.data,null);
  assert(waiting.every(m=>m.code===code&&m.host===0&&m.players.every(p=>p.online&&!p.ready)));
  await stillCalling();
  y.send('ready',{on:true});await y.flush();
  back(x,1);await x.flush();assert(room.p[1].ready);
  y.send('choose',{game:'ice'});await x.take('room',m=>m.game==='ice');
  await start(2);back(x,1);await x.flush();assert.equal(room.round,2);
  assert.notEqual(room.phase,'lobby');back(x,2);await stage('lobby',2);await stillCalling();
  await start(3);await stage('play',3);
  room.data.result={winner:'both'};main.hub.finish(room);await stage('end',3);
  back(x,3);back(y,3);await stage('lobby',3);await stillCalling();
  x.signal('end',cid);await y.call('end',cid);
  const ringing=randomId();
  x.signal('invite',ringing);await y.call('invite',ringing);
  await start(4);back(y,4);await stage('lobby',4);
  assert.equal(room.call.id,ringing);assert(!room.call.active);
  assert(!room.call.voiceAt); // No previous speech or consent can carry over.
  y.signal('accept',ringing);await x.call('accept',ringing);
  const last=room.p[0];last.budget=-18;last.menu=-2;
  x.send('leave');await x.take('left');
  last.budget=80;last.menu=16;
  assert.equal((await y.call('end',ringing)).data.reason,'left');assert(!room.call);
  x.frames=[];y.ws.send(speech);await y.flush();await x.flush();assert.equal(x.frames.length,0);
  y.send('leave');await y.take('left');assert(!main.hub.rooms.has(code));
 }

 const live=randomId();
 // Matching session ids in different rooms cannot be used as addresses.
 await Promise.all([accept(a,b,live),accept(c,d,live)]);
 // A stale client's unavailable game choice must not disrupt a call.
 d.send('choose',{game:'fleet'});
 assert.match((await d.take('err',m=>m.code==='game')).text,/已下架/);
 assert.equal(main.hub.rooms.get(other.code).game,'drift');
 const offer={type:'offer',sdp:'v=0\r\n'+'a=ice-options:trickle\r\n'.repeat(720)};
 const answer={type:'answer',sdp:'v=0\r\n'+'a=mid:audio\r\n'.repeat(980)};
 a.send('call',{op:'offer',id:live,data:offer,to:other.code});
 assert.deepEqual(await b.call('offer',live),{t:'call',op:'offer',id:live,data:offer});
 b.signal('answer',live,answer);assert.deepEqual((await a.call('answer',live)).data,answer);
 const candidate={candidate:'candidate:1 1 UDP 500 192.0.2.1 5355 typ host',sdpMLineIndex:0,sdpMid:'video',usernameFragment:'test'};
 for(let i=0;i<23;i++)a.signal('ice',live,candidate);
 for(let i=0;i<23;i++)assert.deepEqual((await b.call('ice',live)).data,candidate);
 await noCall(a,c,d);
 a.signal('mode',live,{video:false,mic:true});await b.call('mode',live);
 b.signal('fallback',live);await a.call('fallback',live);
 a.signal('end',alt);a.signal('decline',live);
 a.signal('offer',live,{type:'answer',sdp:'invalid'});
 a.signal('ice',live,{candidate:{candidate:'nested'}});
 a.signal('other',live);a.signal('mode',live,{sdp:'invalid'});
 a.ws.send(packet(alt));a.ws.send(packet(live,6));a.ws.send(packet(live,0));a.ws.send(Buffer.alloc(10,67));
 await noCall(a,b);assert(r.call.active);
 const video=[
  packet(live,1,Buffer.from('ffd8ffe00004ffd9','hex')),
  packet(live,2,Buffer.alloc(960)),
  packet(live,3,Buffer.from('8AIAnQEqEAAQAABHCIWFiIWEiAICAnWqA/gD+gINTRgA/v1u8//itYdZxf+K3//TZPFXjP/piwA=','base64')),
  packet(live,4,Buffer.from('sQEABRCsABgAGFgv9AAIAAA=','base64')),
  packet(live,5,Buffer.from([248,255,254]))
 ];
 for(const buf of video){a.ws.send(buf);b.ws.send(buf)}
 await a.flush();await b.flush();await a.flush();
 assert.deepEqual(a.frames,video);assert.deepEqual(b.frames,video);
 await noCall(a,c,d);
 a.clear();b.clear();
 d.ws.send(video[4]);await d.flush();await c.flush();
 assert.deepEqual(c.frames,[video[4]]);c.clear();
 await noCall(d,a,b);

 // Lobby, countdown, play, end, game selection and rematch use the same
 // signalling session, with neither call credentials nor SDP in snapshots.
 for(const p of [a,b])p.send('ready',{on:true});
 await a.take('room',x=>x.phase==='count');
 a.signal('mode',live,{video:true});await b.call('mode',live);
 await b.take('room',x=>x.phase==='play');assert(r.call.active);
 const snap=await b.take('snap');
 assert(!JSON.stringify(snap).includes(live));
 const flash=Buffer.alloc(14);flash[0]=70;flash[1]=1;flash.writeUInt16BE(1,2);
 a.ws.send(flash);a.ws.send(video[4]);await a.flush();await b.flush();
 assert.deepEqual(b.frames,[flash,video[4]]);
 a.clear();b.clear();
 // Backpressure drops call video first and keeps controller edges intact.
 const dst=r.p[1].ws;
 Object.defineProperty(dst,'bufferedAmount',{value:18000,configurable:true});
 a.ws.send(video[0]);a.ws.send(video[4]);await a.flush();await b.flush();
 delete dst.bufferedAmount;
 assert.deepEqual(b.frames,[video[4]]);
 b.clear();
 const large=packet(live,1,Buffer.alloc(98304-10));
 for(let i=0;i<12;i++)a.ws.send(large);
 a.ws.send(video[4]);
 b.send('i',{a:{k:16},round:1,q:1});b.send('i',{a:{k:0},round:1,q:2});
 assert.equal((await a.take('pad')).k,16);assert.equal((await a.take('pad')).k,0);
 await a.flush();await b.flush();
 assert(b.frames.length>=1&&b.frames.length<12);
 assert.deepEqual(b.frames.at(-1),video[4]);
 a.clear();b.clear();
 // A mobile handover can dump seconds of both streams at once. Keep
 // dropping excess frames, but recover immediately with fresh input/audio.
 for(let i=0;i<196;i++){a.ws.send(video[4]);a.ws.send(flash)}
 await a.flush();await b.flush();
 assert(r.call.active&&b.frames.length<392);
 b.send('i',{a:{k:16,slow:1},round:1,q:3});b.send('i',{a:{k:0},round:1,q:4});
 assert.equal((await a.take('pad')).slow,1);assert.equal((await a.take('pad')).k,0);
 await sleep(85);b.clear();
 a.ws.send(video[4]);a.ws.send(flash);
 await a.flush();await b.flush();assert.deepEqual(b.frames,[video[4],flash]);
 a.clear();b.clear();
 // The original titles have no synthetic result; simulate the normal
 // room's end transition without changing code in those games.
 r.data.result={winner:'both'};main.hub.finish(r);
 await a.take('room',x=>x.phase==='end');
 a.signal('mode',live,{audio:true});await b.call('mode',live);
 a.send('choose',{game:'blade'});await b.take('room',x=>x.phase==='lobby'&&x.game==='blade');
 for(const p of [a,b])p.send('ready',{on:true});
 await a.take('room',x=>x.phase==='play'&&x.round===2);assert(r.call.active);
 b.ws.send(video[1]);await b.flush();await a.flush();assert.deepEqual(a.frames,[video[1]]);
 a.clear();b.clear();
 a.signal('end',live);await b.call('end',live);assert.equal(r.call,null);
 a.ws.send(video[4]);await noCall(a,b);
 // AVC is a per-call capability and requires two peers. Legacy uplinks
 // and the next session must not inherit it.
 {
 const a=await client(),b=await client();await join(a,b,'ice');
 for(const [x,y] of [[false,true],[true,false],[true,true]]){
  const n=randomId();
  a.signal('invite',n,{camAvc:x});await b.call('invite',n);
  b.signal('accept',n,{camAvc:y});await a.call('accept',n);
  a.ws.send(packet(n,6));a.ws.send(packet(n,7));
  await a.flush();await b.flush();
  assert.deepEqual(b.frames,x&&y?[packet(n,6),packet(n,7)]:[]);
  a.clear();b.clear();a.signal('end',n);await b.call('end',n)
 }
 }
 // Late messages from an earlier call cannot affect a new call.
 const next=randomId();await accept(b,a,next);
 a.signal('end',live);a.ws.send(video[4]);await noCall(a,b);
 assert.equal(r.call.id,next);
 b.send('hide',{on:true});await a.call('end',next);await b.call('end',next);
 assert.equal(r.call,null);
 b.send('hide',{on:false});await b.flush();
 const timeout=randomId();a.signal('invite',timeout);await b.call('invite',timeout);
 r.call.expires=Date.now()-1;main.hub.reap();
 assert.equal((await a.call('end',timeout)).data.reason,'timeout');
 await b.call('end',timeout);assert.equal(r.call,null);
 const dropped=randomId();await accept(b,a,dropped);
 a.ws.terminate();await b.call('end',dropped);assert.equal(r.call,null);
 const replacement=await client({key:a.key});
 replacement.send('join',{code:lobby.code,resume:true});await replacement.take('room');
 b.ws.send(packet(dropped));await noCall(b,replacement);
 const swap=randomId();await accept(replacement,b,swap);
 const swapper=await client({key:a.key});
 swapper.send('join',{code:lobby.code,resume:true});await swapper.take('room');
 await b.call('end',swap);assert.equal(r.call,null);
 const left=randomId();await accept(swapper,b,left);
 b.send('leave');await swapper.call('end',left);assert.equal(r.call,null);
 // Oversize ordinary JSON still fails, even on a call-capable connection.
 await expectClose(swapper,JSON.stringify({t:'ping',payload:'x'.repeat(1401)}));
 await expectClose(c,JSON.stringify({t:'call',op:'offer',id:live,data:{sdp:'x'.repeat(49152)}}));
 await d.call('end',live);
 assert.equal(main.hub.stats.errors,0);
 console.log('Call relay OK: consent, SDP/ICE, 7 negotiated media types, limits, game controls, cross-round calls, expiry and disconnect');
}finally{
 for(const p of clients)p.ws.terminate();
 main.close()
}

// Confirmations on new and older servers. A generic quit must never
// silently become the explicit hangup action when a call is active.
{
 globalThis.window=globalThis;
 globalThis.CanvasRenderingContext2D=class {};
 globalThis.document={};
 const {dialog}=await import('../web/views.js');
 const s={room:{game:'blade',phase:'play',solo:false},page:'play',net:'online',returnLobby:true};
 const actions=calling=>Array.from(dialog(s,'leave',null,calling).matchAll(/data-action="([^"]+)"/g),
   m=>m[1]).filter(k=>k!=='close');
 assert.deepEqual(actions(true),['returnLobby']);
 assert.deepEqual(actions(false),['returnLobby','leave']);
 s.returnLobby=false;
 assert.deepEqual(actions(true),['leaveCall']);
 assert.deepEqual(actions(false),['leave']);
 s.returnLobby=true;s.page='lobby';
 assert.deepEqual(actions(true),['leaveCall']);
 s.page='play';s.room.solo=true;
 assert.deepEqual(actions(true),['leave']);
 assert.doesNotThrow(()=>dialog({room:null},'error'));
 console.log('Call ownership: round-only exits, consent, shutdown priority, voice liveness and legacy confirmations OK')
}
