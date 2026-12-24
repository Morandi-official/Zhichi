// Offline in-memory tests. No Android API, real sockets, media, network or data directories.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Hub} from '../server/hub.mjs';
import {videoClient} from '../server/video.mjs';
import {Link} from '../web/relay.js';
import {Downlink} from '../web/games/flash/media.js';
import * as blade from '../web/games/flash/state.js';
const C='1122334455667788';
function frame(sid,n=1,kind=1){
 const b=Buffer.alloc(20);b[0]=70;b[1]=kind;b.writeUInt16BE(sid,2);b.writeUInt32BE(n,4);return b
}
function camera(){
 const b=Buffer.alloc(24);b[0]=67;b[1]=1;b.write(C,2,'hex');b.writeUInt16BE(320,14);b.writeUInt16BE(240,16);return b
}
class Control extends EventEmitter{
 readyState=1;bufferedAmount=0;wire=[];
 send(d){if(this.readyState===1)this.wire.push(d)}
 endCode=null;
 close(code){this.endCode=code;this.terminate()}
 terminate(){if(this.readyState===1){this.readyState=3;this.emit('close')}}
 ping(){this.emit('pong')}
 get frames(){return this.wire.filter(Buffer.isBuffer)}
 get events(){return this.wire.filter(x=>typeof x==='string'&&x!=='ready').map(x=>JSON.parse(x))}
 msg(t,fields={}){this.emit('message',Buffer.from(JSON.stringify({t,...fields})),false)}
 picture(b){this.emit('message',b,true)}
}
function pair(){
 const h=new Hub({blade},{countdown:0});
 const a=new Control(),b=new Control();
 [a,b].forEach((w,i)=>{
  w.p=h.connect(w);
  w.msg('hello',{v:2,key:String(i+1).repeat(32),name:'QA',call:1,flash:1,fastVideo:1,spectate:1})
 });
 a.msg('create',{game:'blade'});
 const r=a.p.room;
 b.msg('join',{code:r.code});
 assert.equal(b.p.room,r);
 function attach(kind){
  const lanes=[a,b].map(p=>{
   const lane=new Control();
   const t=p.events.findLast(x=>x.t==='videoLane'&&x.ticket[0]===kind);
   assert(t);videoClient(h,lane,t.ticket);return lane
  });
  assert(lanes.every(l=>l.wire.includes('ready')));return lanes
 }
 function start(){
  a.msg('ready',{on:true});b.msg('ready',{on:true});h.tick(Date.now()+1);
  assert.equal(r.phase,'play');return attach('G')
 }
 function live(){
  a.msg('spectate',{op:'invite',game:'blade'});
  const sid=r.spectate.sid;
  b.msg('spectate',{op:'accept',sid,vp:1});
  assert(r.spectate.active);return {sid,lanes:attach('G')}
 }
 function call(){
  a.msg('call',{op:'invite',id:C,data:{video:true}});
  b.msg('call',{op:'accept',id:C,data:{video:true}});
  assert(r.call.active)
 }
 return {a,b,h,r,start,live,call,attach}
}
test('Server: ending spectate terminates G; camera remains until explicit hangup',()=>{
 const {a,b,live,call,attach}=pair();
 call();a.msg('call',{op:'fallback',id:C});const [cam,dst]=attach('C');
 const {sid,lanes:[tx,rx]}=live();tx.picture(frame(sid));assert.equal(rx.frames.length,1);
 assert.equal(rx.owed.length,1);
 a.msg('spectate',{op:'end',sid});assert.equal(tx.readyState,3);assert.equal(rx.readyState,3);
 assert.equal(rx.owed.length,0);assert.equal(rx.bytes,0);
 tx.picture(frame(sid,2));assert.equal(rx.frames.length,1);
 cam.picture(camera());assert.equal(dst.frames.length,1);
 b.msg('call',{op:'end',id:C});assert.equal(cam.readyState,3);assert.equal(dst.readyState,3);
 cam.picture(camera());assert.equal(dst.frames.length,1)
});
test('Server: a broken control connection pauses and releases both pads and independent lanes',()=>{
 const {a,b,r,start,call,attach}=pair();
 call();a.msg('call',{op:'fallback',id:C});const cams=attach('C');
 const game=start();b.msg('i',{round:1,q:1,a:{k:8}});assert.equal(r.data.keys[1],8);
 b.terminate();assert.equal(r.data.keys[1],0);assert.equal(r.paused,true);
 assert.equal(r.call,null);assert([...game,...cams].every(w=>w.readyState===3))
});
test('Server: after pause, ignore any late game video and audio until resume',()=>{
 const {a,b,live}=pair();
 const {sid,lanes:[tx,rx]}=live();
 a.msg('spectate',{op:'pause',sid,on:true});
 assert(b.events.some(m=>m.op==='pause'&&m.on));
 tx.picture(frame(sid,1));a.picture(frame(sid,2,2));
 assert.deepEqual([rx.frames.length,b.frames.length],[0,0]);
 a.msg('spectate',{op:'pause',sid,on:false});
 tx.picture(frame(sid,3));a.picture(frame(sid,4,2));
 assert.deepEqual([rx.frames.length,b.frames.length],[1,1])
});
test('Server: exactly one relay fallback notice after the control writer drains',()=>{
 const {a,b,r,call,h}=pair();call();b.bufferedAmount=200000;
 a.msg('call',{op:'fallback',id:C});assert.equal(r.call.relay,true);
 const notices=()=>b.events.filter(m=>m.t==='call'&&m.op==='fallback').length;
 assert.equal(notices(),0);
 h.tick();assert.equal(notices(),0);
 assert(!b.events.some(m=>m.t==='videoLane'));
 b.bufferedAmount=0;
 h.tick();h.tick();a.msg('call',{op:'fallback',id:C});
 assert.equal(notices(),1);
 assert.equal(b.events.filter(m=>m.t==='videoLane'&&m.id===C).length,1)
});
test('Server: ICE congestion cannot strand an accepted call on different transports',()=>{
 const {a,b,r,call,h}=pair();call();
 const notices=()=>b.events.filter(m=>m.t==='call'&&m.op==='fallback').length;
 a.p.signals=-10;a.p.signalAt=Date.now();
 a.msg('call',{op:'fallback',id:'f'.repeat(16)});
 a.msg('call',{op:'fallback',id:C,data:{pad:'unexpected'}});
 assert(!r.call.switchRequested);assert.equal(notices(),0);
 const before=a.p.signals;
 a.msg('call',{op:'fallback',id:C,data:{}});
 assert.equal(a.p.signals,before);assert.equal(notices(),1);
 assert(r.call.relay&&r.call.switchRequested);
 a.msg('call',{op:'fallback',id:C});h.tick();
 assert.equal(notices(),1);
 a.msg('call',{op:'end',id:C});assert.equal(r.call,null)
});
test('Server: release last held key despite depleted control budget',()=>{
 const {b,a,r,start}=pair();start();
 b.msg('i',{round:1,q:1,a:{k:264}});assert.equal(r.data.keys[1],264);
 // State directly after a normal queued burst reached the server together.
 b.p.budget=0;b.p.last=Date.now();
 b.msg('i',{round:1,q:2,a:{k:256,slow:1}});
 assert.deepEqual(a.events.filter(m=>m.t==='pad').map(m=>m.k),[264,256]);
 assert.equal(r.data.keys[1],256)
});

class LocalWS {
 readyState=1;bufferedAmount=0;writes=[];
 close(){this.readyState=3;this.onclose?.({code:1000})}
 send(d){this.writes.push(d)}
 emit(d){this.onmessage?.({data:Buffer.isBuffer(d)?Uint8Array.from(d).buffer:typeof d==='string'?d:JSON.stringify(d)})}
}
function client(t){
 const window=globalThis.window,WebSocket=globalThis.WebSocket;
 globalThis.window={addEventListener(){}};
 globalThis.WebSocket=LocalWS;
 const observed=[];
 const l=new Link({name:'QA',key:'1'.repeat(32)},{signal(){},frame(){},media(data){observed.push(data)}});
 l.connect();const control=l.ws;control.onopen();control.emit({t:'hello'});
 const room=(code,phase='play',round=1)=>control.emit({t:'room',code,phase,round,seat:1,host:0,game:'blade',players:[{online:true},{online:true}]});
 room('111111');
 function lane(kind){
  if(kind==='C'&&!l.callReady){
   control.emit({t:'call',op:'invite',id:C,data:{video:true}});
   assert(l.send('call',{id:C,op:'accept',data:{video:true}}));
  }
  const scope=kind==='C'?{id:C}:{round:1};
  control.emit({t:'videoLane',ticket:kind+'a'.repeat(48),code:'111111',...scope});
  const w=l.lanes[kind].socket;w.onopen();w.emit('ready');return w
 }
 t.after(()=>{
  clearInterval(l.timer);l.closeVideo();
  if(window===undefined)delete globalThis.window;else globalThis.window=window;
  globalThis.WebSocket=WebSocket
 });
 return {l,control,room,observed,lane}
}
test('Link: a delayed old G picture cannot pass into the same-numbered round of another room',t=>{
 const {l,control,room,lane}=client(t);
 const old=lane('G');
 // Separate transports have independent arrival order. A picture may have
 // left the old server before teardown but reach WebView after the new room.
 control.emit({t:'left'});room('222222','lobby',0);room('222222','count',1);room('222222','play',1);
 const captures=[];
 const d=new Downlink({round:1,game:'blade',deferVP:true},{});
 d.stillFrame=(_data,seq)=>captures.push(seq);
 l.ev.media=b=>d.receive(b);
 old.emit(frame(1,123));
 assert.deepEqual(captures,[]);
 assert.equal(l.lanes.G,undefined)
});
test('Link: game exit closes G immediately but leaves C available',t=>{
 const {l,lane,room,observed}=client(t);
 const g=lane('G'),c=lane('C');
 room('111111','lobby');
 g.emit(frame(1));c.emit(camera());
 assert.deepEqual(observed.map(x=>new Uint8Array(x)[0]),[67]);
 assert(!l.lanes.G&&l.lanes.C?.live)
});
test('Link: hangup only closes C, does not affect game',t=>{
 const {l,control,lane,observed}=client(t);
 const g=lane('G');control.emit({t:'call',op:'invite',id:C,data:{video:true}});
 l.send('call',{id:C,op:'accept',data:{video:true}});
 const c=lane('C');
 control.emit({t:'call',op:'end',id:C});c.emit(camera());g.emit(frame(1));
 assert.deepEqual(observed.map(x=>new Uint8Array(x)[0]),[70]);
 assert(!l.lanes.C&&l.lanes.G?.live)
});
test('Link: same-control reconnect callback cannot target a replacement connection',t=>{
 const {l,lane,observed}=client(t);
 const w=lane('G');l.reconnect();w.emit(frame(1));
 assert.equal(observed.length,0);assert.equal(l.lanes.G,undefined)
});
test('Link: overfull hangup cannot leave an authorized C lane running indefinitely',t=>{
 const {l,control,lane}=client(t);lane('C');control.bufferedAmount=262144;
 const ok=l.send('call',{op:'end',id:C});
 assert(ok||control.readyState!==1||!l.lanes.C)
});
test('Link: neutral release under ordinary congestion headroom precedes forced disconnect',t=>{
 const {l,control}=client(t);assert(l.send('i',{q:1,round:1,a:{k:264}}));control.bufferedAmount=200000;
 assert.equal(l.send('i',{q:2,round:1,a:{k:256,slow:1}}),true)
});
test('Server: camera disabled in mode should drop that side late C pictures only',()=>{
 const {a,call,attach,b}=pair();call();a.msg('call',{op:'fallback',id:C});
 const [cam,other]=attach('C');
 a.msg('call',{op:'mode',id:C,data:{video:false,mute:false}});
 assert(b.events.some(x=>x.t==='call'&&x.op==='mode'&&!x.data.video));
 cam.picture(camera());other.picture(camera());
 const pictures=w=>w.frames.filter(msg=>msg[0]===67);
 assert.equal(pictures(cam).length,1,'other camera must remain available');
 assert.equal(pictures(other).length,0,'ignore old picture even before peer processes mode')
});
test('Link: matching local end must not have to await a response that only goes to the other participant',t=>{
 const {l,control,lane,observed}=client(t);
 control.emit({t:'call',op:'invite',id:C,data:{video:true}});
 l.send('call',{id:C,op:'accept',data:{video:true}});
 const g=lane('G'),c=lane('C');
 l.send('call',{op:'end',id:C,data:{}});
 c.emit(camera());g.emit(frame(1));
 assert.deepEqual(observed.map(b=>new Uint8Array(b)[0]),[70])
});
test('Link: old declines and unsent stale invitations must not disturb an unrelated active stream',t=>{
 const {l,control,lane,observed}=client(t);
 control.emit({t:'call',op:'invite',id:C,data:{video:true}});
 l.send('call',{id:C,op:'accept',data:{video:true}});
 const stale='ffeeddccbbaa9988';
 const g=lane('G'),c=lane('C');
 control.emit({t:'call',op:'decline',id:stale});
 l.send('call',{op:'decline',id:stale,data:{reason:'busy'}});
 l.send('spectate',{op:'end',sid:81});
 g.emit(frame(1));c.emit(camera());
 assert.equal(l.lanes.G?.live,true);assert.equal(l.lanes.C?.live,true);
 assert.deepEqual(observed.map(b=>new Uint8Array(b)[0]),[70,67])
});
test('Link: returning to lobby must leave a live call in place when G is already gone',t=>{
 const {l,control,lane,room}=client(t);
 control.emit({t:'call',op:'invite',id:C,data:{video:true}});
 l.send('call',{id:C,op:'accept',data:{video:true}});
 lane('C');room('111111','lobby');assert(l.lanes.C?.live)
});
test('Link: full pause and foreground reconnect dispose of old in-flight accounting',t=>{
 const {l,lane,observed}=client(t);
 const g=lane('G'),c=lane('C'),old=[l.lanes.G,l.lanes.C];
 assert(l.media(frame(1)));assert(l.media(camera()));
 assert(old.every(w=>w.bytes>0&&w.flight.length===1));
 l.visibility(true,true);l.visibility(false,true);
 g.emit(frame(1));c.emit(camera());
 assert.deepEqual(observed,[]);assert(old.every(w=>w.bytes===0&&!w.live&&w.flight.length===0))
});
test('Server: send one press and one release, never duplicate or replay an old sequence',()=>{
 const {a,b,start}=pair();start();
 for(const [q,k] of [[1,264],[1,264],[2,256],[1,264],[2,256]])b.msg('i',{q,round:1,a:{k}});
 assert.deepEqual(a.events.filter(m=>m.t==='pad').map(m=>m.k),[264,256])
});

function grant(control,k,fields){
 control.emit({t:'videoLane',code:'111111',ticket:k+'f'.repeat(48),...fields})
}
test('Link: stale grants cannot replace the current pair of lanes or revive a hangup',t=>{
 const {l,control,lane}=client(t);
 const g=lane('G'),c=lane('C');
 for(const scope of [{id:C,code:'222222'},{id:'ffeeddccbbaa9988'}])grant(control,'C',scope);
 for(const scope of [{round:2},{sid:1},{code:'222222',round:1}])grant(control,'G',scope);
 assert.equal(l.lanes.G.socket,g);assert.equal(l.lanes.C.socket,c);
 l.send('call',{id:C,op:'end'});
 grant(control,'C',{id:C});assert(!l.lanes.C);
 assert.equal(l.lanes.G.socket,g)
});
test('Server: the two seats see scoped spectator tickets only after acceptance',()=>{
 const {a,b,live,r}=pair();
 const {sid}=live();
 for(const w of [a,b]){
  const events=w.events;
  const index=events.findIndex(m=>m.t==='videoLane');
  assert(index>events.findIndex(m=>m.t==='spectate'&&m.op==='start'));
  assert.equal(events[index].sid,sid);assert.equal(events[index].code,r.code)
 }
});
test('Link: spectator consent, ticket before or after start, camera unaffected by stop',t=>{
 const {l,control,room,lane}=client(t);
 room('111111','lobby',0);
 const cam=lane('C');
 for(const sid of [40,41]){
  const event=op=>control.emit({t:'spectate',op,sid,seat:0,game:'blade'});
  event('invite');
  grant(control,'G',{sid});assert(!l.lanes.G);
  assert(l.send('spectate',{op:'accept',sid,vp:1}));
  if(sid===40)grant(control,'G',{sid});
  event('start');
  if(sid===41)grant(control,'G',{sid});
  const w=l.lanes.G.socket;w.onopen();w.emit('ready');
  room('111111','lobby',0);
  grant(control,'G',{sid:sid-1});
  assert.equal(l.lanes.G.socket,w);
  if(sid===40)assert(l.send('spectate',{op:'end',sid}));
  else event('end');
  assert.equal(w.readyState,3);
  grant(control,'G',{sid});assert(!l.lanes.G);
  assert.equal(l.lanes.C.socket,cam)
 }
});
test('Link: one-way fallback waits for writable control, never crosses a call',t=>{
 const {l,control,lane}=client(t);lane('C');
 const notice=()=>control.writes.map(x=>JSON.parse(x)).filter(x=>x.op==='fallback');
 const request=()=>l.send('call',{op:'fallback',id:C,data:{}});
 control.bufferedAmount=200000;
 request();request();l.heartbeat();
 assert.equal(notice().length,0);
 control.bufferedAmount=0;l.heartbeat();l.heartbeat();
 assert.equal(notice().length,1);
 control.bufferedAmount=200000;request();
 l.send('call',{op:'end',id:C});
 control.bufferedAmount=0;l.heartbeat();
 assert.equal(notice().length,1)
});
test('Server: undelivered transport notice is cancelled on end, even across a new call',()=>{
 const {a,b,h,call,r}=pair();call();
 b.bufferedAmount=200000;a.msg('call',{op:'fallback',id:C});
 a.msg('call',{op:'end',id:C});assert(!r.call);
 b.bufferedAmount=0;call();h.tick();
 assert(!b.events.some(e=>e.op==='fallback'))
});
test('Server: closing both cameras releases only C, stale pictures blocked, audio stays up',()=>{
 const {a,b,r,call,attach,start}=pair();
 call();a.msg('call',{op:'fallback',id:C});
 const cams=attach('C'),games=start();
 for(const p of [a,b])p.msg('call',{op:'mode',id:C,data:{video:false}});
 assert(cams.every(c=>c.readyState===3));assert(games.every(g=>g.readyState===1));
 assert(r.call.active);
 const voice=camera();voice[1]=5;
 a.picture(camera());a.picture(voice);
 assert.deepEqual(b.frames,[voice]);
 a.msg('call',{op:'mode',id:C,data:{video:true}});
 a.picture(camera());assert.deepEqual(b.frames,[voice,camera()])
});
test('Link: local camera revocation applies immediately even if its status is delayed',t=>{
 const {l,control,lane}=client(t);lane('C');lane('G');
 const change=video=>l.send('call',{op:'mode',id:C,data:{video}});
 control.bufferedAmount=200000;assert(!change(false));
 control.bufferedAmount=0;
 assert(!l.media(camera()));
 const voice=camera();voice[1]=5;
 assert(l.media(voice));assert(l.media(frame(1)));
 assert(change(true));assert(l.media(camera()))
});
test('Link: release reserve is guest-only, bounded, neutral and never replays stale controls',t=>{
 const {l,control}=client(t);
 const send=(q,k,round=1,extra={})=>l.send('i',{q,round,a:{k,...extra}});
 control.bufferedAmount=200000;
 assert(!send(1,0));assert(!send(1,256));
 control.bufferedAmount=0;assert(send(2,264));
 control.bufferedAmount=200000;
 assert(!send(2,256));assert(!send(3,256,2));assert(!send(3,256,1,{sync:1}));
 assert(!send(3,257));assert(!send(3,256,1,{text:'a'.repeat(127)}));
 control.bufferedAmount=262140;assert(!send(3,256));
 control.bufferedAmount=200000;assert(send(3,256));
 assert(!send(4,256));
 control.bufferedAmount=0;assert(send(5,264));
 l.releaseAt=performance.now();
 control.bufferedAmount=200000;assert(!send(6,256));
 control.bufferedAmount=0;l.heartbeat();
 assert.deepEqual(control.writes.map(d=>JSON.parse(d)).filter(d=>d.t==='i').map(d=>d.q),[2,3,5])
});
test('Server: key-up relief cannot exceed the flood cutoff, cooldown or round guard',t=>{
 const now=Date.now();t.mock.method(Date,'now',()=>now);
 const {a,b,r,start}=pair();start();
 const controls=()=>a.events.filter(m=>m.t==='pad').map(m=>m.k);
 const burst=(q,k,round=1,extra={})=>{
  b.p.budget=0;b.p.last=Date.now();
  b.msg('i',{q,round,a:{k,...extra}})
 };
 b.msg('i',{q:1,round:1,a:{k:264}});
 burst(1,256);burst(2,256,2);burst(2,257);burst(2,256,1,{sync:1});
 burst(2,256,1,{text:'a'.repeat(127)});
 assert.deepEqual(controls(),[264]);
 burst(2,256);burst(3,256);assert.deepEqual(controls(),[264,256]);
 b.p.budget=10;b.msg('i',{q:4,round:1,a:{k:264}});
 b.p.releaseAt=Date.now();burst(5,256);assert.equal(r.data.keys[1],264);
 b.p.budget=-35;b.p.last=Date.now();b.msg('i',{q:6,round:1,a:{k:256}});
 assert.equal(b.endCode,1008);assert.equal(r.data.keys[1],0)
});
test('Server: no emergency host control, unknown payload or release without a previous press',t=>{
 const now=Date.now();t.mock.method(Date,'now',()=>now);
 const {a,b,r,start}=pair();start();
 a.msg('i',{q:1,round:1,a:{k:257}});
 a.p.budget=b.p.budget=0;
 a.msg('i',{q:2,round:1,a:{k:256}});
 b.msg('i',{q:1,round:1,a:{k:256}});
 assert.deepEqual(r.data.keys,[257,0]);
 b.p.budget=1;
 b.msg('i',{q:2,round:1,a:{k:264}});
 b.msg('i',{q:3,round:1,a:{k:256,other:1}});
 assert.deepEqual(r.data.keys,[257,264])
});
test('Link: a camera ticket cannot be used before acceptance or after declining',t=>{
 const {l,control}=client(t);
 control.emit({t:'call',op:'invite',id:C,data:{video:true}});
 grant(control,'C',{id:C});
 assert(!l.lanes.C);assert(!l.media(camera()));
 assert(l.send('call',{op:'decline',id:C}));
 control.emit({t:'call',op:'accept',id:C,data:{video:true}});
 grant(control,'C',{id:C});
 assert(!l.lanes.C);assert(!l.media(camera()))
});
test('Link: stale cancellation or rejected return to lobby cannot disconnect another call',t=>{
 const {l,control,lane}=client(t);
 const c=lane('C');control.bufferedAmount=262144;
 assert(!l.send('returnLobby',{round:1,code:'111111'}));
 assert(!l.send('call',{op:'end',id:'ffeeddccbbaa9988'}));
 assert.equal(l.lanes.C.socket,c);assert.equal(l.ws,control);assert.equal(control.readyState,1)
});
test('Link: restore an explicit spectator setting once, discard it on end, never revive a stale sender',t=>{
 const {l,control,room}=client(t);room('111111','lobby',0);
 let sid=88;
 const begin=()=>{
  for(const op of ['invite','start'])control.emit({t:'spectate',op,seat:1,sid,game:'blade'})
 };
 const pause=on=>l.send('spectate',{op:'pause',sid,on});
 const notices=()=>control.writes.filter(m=>typeof m==='string').map(m=>JSON.parse(m))
   .filter(m=>m.t==='spectate'&&m.op==='pause').map(m=>m.on);
 begin();assert(l.media(frame(sid)));
 assert(pause(true));assert(!l.media(frame(sid)));
 control.bufferedAmount=200000;assert(!pause(false));
 l.heartbeat();assert.deepEqual(notices(),[true]);
 control.bufferedAmount=0;l.heartbeat();l.heartbeat();
 assert.deepEqual(notices(),[true,false]);assert(l.media(frame(sid)));
 control.bufferedAmount=200000;pause(true);pause(false);pause(true);
 assert(l.send('spectate',{op:'end',sid}));
 control.bufferedAmount=0;sid++;begin();l.heartbeat();
 assert.deepEqual(notices(),[true,false]);
 assert(!l.media(frame(sid-1)));assert(l.media(frame(sid)))
});
test('Server: a final pause setting is scoped to the active broadcaster under pressure',t=>{
 const now=Date.now();t.mock.method(Date,'now',()=>now);
 const {a,b,r,live}=pair();const {sid}=live();
 a.p.budget=b.p.budget=0;
 a.msg('spectate',{op:'pause',sid,on:true});
 b.msg('spectate',{op:'pause',sid,on:false});assert.equal(r.spectate.paused,true);
 a.msg('spectate',{op:'pause',sid:sid+1,on:false});assert.equal(r.spectate.paused,true);
 a.msg('spectate',{op:'pause',sid,on:false});assert.equal(r.spectate.paused,false)
});
