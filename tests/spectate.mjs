import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import WebSocket from 'ws';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';

// Loopback only. Exercise the actual protocol, without a phone or movie.
const server=listen(catalog,{countdown:50});
await once(server.srv,'listening');
const url='ws://127.0.0.1:'+server.srv.address().port+'/v1/play';
const clients=[];
async function client(flags={},key=randomBytes(16).toString('hex')){
 const ws=new WebSocket(url),p={ws,key,msg:[],frames:[]};
 clients.push(p);
 ws.on('message',(data,binary)=>binary?p.frames.push(data):p.msg.push(JSON.parse(data)));
 p.send=(t,m={})=>ws.send(JSON.stringify({t,...m}));
 p.live=(op,sid,vp)=>p.send('spectate',{op,sid,vp});
 p.take=async(t,pred=()=>true)=>{
   for(let n=0;n<300;n++){
     const index=p.msg.findIndex(x=>x.t===t&&pred(x));
     if(index!==-1)return p.msg.splice(index,1)[0];
     await sleep(4)
   }
   throw Error('Missing '+t+' in '+JSON.stringify(p.msg.slice(-3)))
 };
 p.event=op=>p.take('spectate',m=>m.op===op);
 p.flush=async()=>{p.send('ping',{time:1});await p.take('pong')};
 await once(ws,'open');
 p.send('hello',{v:2,key,call:1,cinema:1,flash:1,spectate:1,sand:1,rabbit:1,...flags});
 await p.take('hello');
 return p
}
function frame(sid,type=1){
 const b=Buffer.alloc(12);
 b[0]=70;b[1]=type;b.writeUInt16BE(sid,2);b.writeUInt32BE(1,4);
 return b
}
async function pair(a,b,game='drift'){
 a.send('create',{game});
 const {code}=await a.take('room');
 a.send('spectate',{op:'invite',game});assert((await a.event('error')).text);
 b.send('join',{code});
 await b.take('room');
 const lobby=await a.take('room',m=>m.players[1]);
 assert.equal(lobby.players[0].spectate,1);
 return server.hub.rooms.get(code)
}
async function invite(a,b,game,seat){
 a.send('spectate',{op:'invite',game,seat:1-seat,sid:-1});
 const m=await a.event('invite');
 assert(Number.isInteger(m.sid)&&m.sid>=1&&m.sid<=65535);
 assert.deepEqual(m,{t:'spectate',op:'invite',sid:m.sid,seat,game});
 assert.deepEqual(await b.event('invite'),m);
 return m
}
async function accept(a,b,m,vp=1){
 b.live('accept',m.sid,vp);
 for(const p of [a,b])assert.deepEqual(await p.event('start'),{...m,op:'start',vp})
}
async function ended(sid,...peers){
 for(const p of peers)assert.deepEqual(await p.event('end'),{t:'spectate',op:'end',sid})
}
async function quiet(...peers){
 for(const p of peers)await p.flush();
 for(const p of peers)assert.deepEqual(p.msg.filter(m=>m.t==='spectate'),[])
}
try{
 const [a,b,c,d]=await Promise.all([client(),client(),client(),client({spectate:0})]);
 const r=await pair(a,b),other=await pair(c,d);
 assert(!other.p[1].spectate);
 c.send('spectate',{op:'invite',game:'blade'});assert.match((await c.event('error')).text,/更新/);
 for(const game of ['conquest','sky','bastion','__proto__']){
   c.send('choose',{game});assert.equal((await c.take('err')).code,'game');
   b.send('spectate',{op:'invite',game});assert((await b.event('error')).text)
 }
 r.created=0;b.send('keepRoom');await b.flush();assert(r.created>0);
 const id=randomBytes(8).toString('hex');
 const audio=Buffer.concat([Buffer.from([67,5]),Buffer.from(id,'hex'),Buffer.from([248,255,254])]);
 a.send('call',{op:'invite',id});await b.take('call');
 b.send('call',{op:'accept',id});await a.take('call');
 a.send('ready',{on:true});await a.take('room',m=>m.players[0].ready);

 // Seat one broadcasts a different game without changing this room's state.
 const m=await invite(b,a,'ice',1),sid=m.sid;
 assert(r.p.every(x=>!x.ready));
 assert.equal(r.phase,'lobby');assert.equal(r.game,'drift');assert.equal(r.round,0);
 assert(!r.data&&r.call.active);
 a.send('ready',{on:true});assert.equal((await a.take('err')).code,'spectate');
 a.send('cinema',{op:'invite'});await a.take('cinema',x=>x.op==='error');
 a.send('spectate',{op:'invite',game:'blade'});await a.event('error');
 b.live('accept',sid,1);a.live('accept',sid,2);a.live('accept',sid,'1');a.live('accept',0,1);
 b.ws.send(frame(sid));a.live('refresh',sid,1);
 await quiet(b,a);assert(!r.spectate.active);assert.equal(a.frames.length,0);
 await accept(b,a,m);
 const pause={t:'spectate',op:'pause',sid,on:true};
 a.send('spectate',pause);b.send('spectate',{...pause,on:1});
 await quiet(a,b);
 b.send('spectate',pause);b.send('spectate',pause);b.send('spectate',{...pause,on:false});
 assert.deepEqual(await a.event('pause'),pause);
 assert.deepEqual(await a.event('pause'),{...pause,on:false});
 assert(!r.paused);
 b.send('choose',{game:'ice'});assert.equal((await b.take('err')).code,'spectate');
 b.send('again');assert.equal((await b.take('err')).code,'spectate');
 a.live('end',0);a.live('refresh',0,1);b.live('refresh',sid,1);
 a.live('refresh',sid,0);a.live('refresh',sid,1);
 assert.deepEqual(await b.event('refresh'),{t:'spectate',op:'refresh',sid,vp:0});
 const pictures=[1,2,3,4].map(k=>frame(sid,k));
 a.ws.send(frame(sid));b.ws.send(frame(sid,5));b.ws.send(frame(0));c.ws.send(frame(sid));
 b.ws.send(frame(sid).subarray(0,8));b.ws.send(audio);
 for(const f of pictures)b.ws.send(f);
 await quiet(b,a,c,d);
 assert.deepEqual(a.frames,[audio,...pictures]);a.frames=[];
 assert.equal(b.frames.length+c.frames.length+d.frames.length,0);
 r.created=0;server.hub.reap();assert(r.spectate.active);
 a.live('end',sid);await ended(sid,a,b);
 assert(r.call.active&&!r.spectate&&!r.data);
 b.ws.send(frame(sid));await quiet(b,a);assert.equal(a.frames.length,0);

 // Together mode also excludes streaming while an invitation is pending.
 a.send('cinema',{op:'invite'});const cinema=await a.take('cinema',x=>x.op==='invite');
 b.send('spectate',{op:'invite',game:'drift'});await b.event('error');
 a.send('cinema',{op:'end',sid:cinema.sid});await a.take('cinema',x=>x.op==='end');
 const pending=await invite(a,b,'drift',0);
 assert.notEqual(pending.sid,sid);
 r.spectate.expires=Date.now()-1;server.hub.reap();await ended(pending.sid,a,b);
 b.live('accept',pending.sid,1);await quiet(b,a);
 const next=await invite(a,b,'drift',0);await accept(a,b,next,0);
 a.ws.send(frame(pending.sid));a.ws.send(frame(next.sid));await quiet(a,b);
 assert.deepEqual(b.frames,[frame(next.sid)]);b.frames=[];
 b.send('hide',{on:true});await ended(next.sid,a,b);
 b.send('hide',{on:false});await b.flush();
 a.ws.send(frame(next.sid));await quiet(a,b);assert.equal(b.frames.length,0);
 for(const p of [a,b])p.send('ready',{on:true});
 await a.take('room',x=>x.phase==='play');
 a.send('spectate',{op:'invite',game:'blade'});await a.event('error');
 assert.equal(r.game,'drift');assert.equal(r.round,1);

 const [e,f]=await Promise.all([client({flash:0}),client()]);
 const last=await pair(e,f);
 const live=await invite(e,f,'blade',0);await accept(e,f,live);
 e.ws.send(frame(live.sid));await quiet(e,f);assert.equal(f.frames.length,1);
 const swap=await client({},f.key);swap.send('join',{code:last.code,resume:true});
 await swap.take('room');await ended(live.sid,e);
 const lost=await invite(swap,e,'ice',1);await accept(swap,e,lost);
 swap.ws.terminate();await ended(lost.sid,e);
 const back=await client({},f.key);back.send('join',{code:last.code,resume:true});await back.take('room');
 back.ws.send(frame(lost.sid));await quiet(back,e);assert.equal(e.frames.length,0);
 const stop=await invite(e,back,'drift',0);e.live('end',stop.sid);await ended(stop.sid,e,back);
 const exit=await invite(back,e,'drift',1);back.send('leave');await ended(exit.sid,e,back);
 const [g,h]=await Promise.all([client(),client()]);
 await pair(g,h,'air');
 for(const [i,game] of ['air','box','papa','slime','sand','rabbit'].entries()){
   const [sender,viewer]=i%2?[h,g]:[g,h];
   const m=await invite(sender,viewer,game,i%2);
   await accept(sender,viewer,m);
   sender.ws.send(frame(m.sid));
   await quiet(sender,viewer);
   assert.deepEqual(viewer.frames.shift(),frame(m.sid));
   viewer.live('end',m.sid);
   await ended(m.sid,sender,viewer)
 }
 // AVC is only offered on an explicit Rabbit viewer request. Downgrading
 // must go through even immediately after the normal key-frame request.
 const rabbit=await invite(g,h,'rabbit',0);
 h.send('spectate',{op:'accept',sid:rabbit.sid,vp:1,avc:1});
 for(const peer of [g,h])assert.deepEqual(await peer.event('start'),{...rabbit,op:'start',vp:1,avc:1});
 h.live('refresh',rabbit.sid,1);
 assert.equal((await g.event('refresh')).vp,1);
 h.send('spectate',{op:'refresh',sid:rabbit.sid,vp:1,avc:0});
 assert.deepEqual(await g.event('refresh'),{t:'spectate',op:'refresh',sid:rabbit.sid,vp:1,avc:0});
 h.live('end',rabbit.sid);await ended(rabbit.sid,g,h);
 // A same-protocol older build knows how to spectate, but has no Sand
 // catalog entry. Reject the room or invite before it reaches that build.
 const [owner,legacy,observer]=await Promise.all([client(),client({sand:0,rabbit:0}),client()]);
 const mixed=await pair(owner,legacy);
 owner.send('spectate',{op:'invite',game:'rabbit'});assert.match((await owner.event('error')).text,/更新/);
 owner.send('choose',{game:'rabbit'});assert.match((await owner.take('err')).text,/更新/);
 owner.send('spectate',{op:'invite',game:'sand'});assert.match((await owner.event('error')).text,/更新/);
 owner.send('choose',{game:'sand'});assert.match((await owner.take('err')).text,/更新/);
 assert.equal(mixed.game,'drift');assert(!mixed.spectate);
 legacy.send('leave');await legacy.take('left');
 owner.send('choose',{game:'sand'});const room=await owner.take('room',m=>m.game==='sand');
 legacy.send('join',{code:room.code});assert.match((await legacy.take('err')).text,/更新/);
 observer.send('join',{code:room.code});await observer.take('room');
 const sand=await invite(owner,observer,'sand',0);await accept(owner,observer,sand,1);
 owner.ws.send(frame(sand.sid,3));observer.ws.send(frame(sand.sid,3));
 observer.send('i',{a:{x:1,y:2},round:0,q:1});await quiet(owner,observer);
 assert.equal(mixed.phase,'lobby');assert(!mixed.data);
 assert.deepEqual(observer.frames,[frame(sand.sid,3)]);assert.equal(owner.frames.length,0);
 assert(!owner.msg.some(m=>m.t==='pad'));
 observer.live('end',sand.sid);await ended(sand.sid,owner,observer);
 assert.equal(server.hub.stats.errors,0);
 console.log('Spectate OK: nine games, both seats, consent, frame isolation, call, timeout, hide, reconnect and leave')
}finally{
 for(const p of clients)p.ws.terminate();
 server.close()
}
