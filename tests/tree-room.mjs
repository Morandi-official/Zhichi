// Exercise the production WS parser and relay with synthetic, in-memory seats.
// No real media, accounts, storage, clock delays or network.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Hub} from '../server/hub.mjs';
import {catalog} from '../web/catalog.js';

class Seat extends EventEmitter {
 readyState=1;bufferedAmount=0;events=[];binary=[];
 constructor(hub,n,tree=1,follow=1){
   super();
   this.p=hub.connect(this);
   this.msg('hello',{v:2,key:String(n).repeat(32),tree,follow,cinema:1,browse:1,xt:1,flash:1,call:1,spectate:1});
 }
 send(x){if(Buffer.isBuffer(x))this.binary.push(x);else this.events.push(JSON.parse(x))}
 close(code){this.code=code;this.readyState=3;this.emit('close')}
 msg(t,data){this.emit('message',Buffer.from(JSON.stringify({t,...data})),false)}
 media(frame){this.emit('message',frame,true)}
 share(op,sid,d){this.msg('cinema',{app:'tree',op,sid,d})}
 get film(){return this.events.filter(x=>x.t==='cinema')}
 get room(){return this.events.findLast(x=>x.t==='room')}
}
function pair(tree=1,auto=[0,0],follow=1){
 const hub=new Hub(catalog);
 const a=new Seat(hub,1),b=new Seat(hub,2,tree,follow);
 a.msg('create',{game:'blade',autoVideo:auto[0]});
 assert.equal(a.room.players[0].autoVideo,auto[0]||undefined);
 const r=a.p.room;
 b.msg('join',{code:r.code,autoVideo:auto[1]});
 assert.equal(r,b.p.room);
 return {hub,a,b,r}
}
function invite(a,b){
 a.share('invite');
 const {sid}=a.film.at(-1);
 assert.match(sid,/^[0-9a-f]{32}$/);
 for(const p of [a,b])assert.deepEqual(p.film.at(-1),{t:'cinema',op:'invite',app:'tree',sid});
 return sid
}
function start(a,b){
 const sid=invite(a,b);
 b.share('accept',sid);
 for(const p of [a,b])assert.deepEqual(p.film.at(-1),{t:'cinema',op:'start',app:'tree',sid});
 return sid
}
const state={kind:'tree',scene:2,zoom:4.9,x:-0.1,y:0.2};
const photo={kind:'photo',chunk:'x'.repeat(10240)};
const ack={kind:'sync',received:0};
const id='1234567890abcdef';
const voice=Buffer.from('4305'+id+'f8fffe','hex');

test('Only a host with two capable seats can request the tree',()=>{
 const {r,a,b}=pair(0);
 assert.equal(a.room.players[0].tree,1);
 assert.equal(b.room.players[1].tree,undefined);
 a.share('invite');
 assert.equal(a.film[0].op,'error');
 assert.equal(a.film[0].app,'tree');
 assert.deepEqual(b.film,[]);
 assert(!r.cinema);
 const next=pair();
 next.b.share('invite');
 assert.equal(next.b.film[0].op,'error');
 assert.deepEqual(next.a.film,[]);
 assert(!next.r.cinema)
});

test('Consent requires matching app, session and seat. No browse pipe or screen sharing',()=>{
 const {r,a,b}=pair(),sid=invite(a,b);
 b.msg('cinema',{op:'accept',sid});
 b.msg('cinema',{op:'accept',sid,app:'xt'});
 a.share('accept',sid);b.share('accept','invalid');
 a.share('data',sid,photo);
 assert(!r.cinema.active);
 assert.equal(b.film.length,1);
 b.share('accept',sid);
 assert(r.cinema.active);
 a.share('pipe',sid);b.msg('cinema',{op:'pipe',sid});
 a.media(Buffer.from('57'+sid+'ffd8ffe000ffd9','hex'));
 assert.equal(b.binary.length,0);
 for(const p of [a,b])assert.deepEqual(p.film.map(m=>m.op),['invite','start']);
 a.msg('ready',{on:true});b.msg('choose',{game:'ice'});
 assert.equal(r.game,'blade');assert.equal(r.phase,'lobby');
 assert(r.p.every(x=>!x.ready))
});

test('Only scene and image fragments from publisher, only receipts from guest, no private data in snapshots',()=>{
 const {a,b,r,hub}=pair(),sid=start(a,b);
 for(const d of [state,photo]){
   a.share('data',sid,d);
   assert.deepEqual(b.film.at(-1),{t:'cinema',op:'data',sid,d,app:'tree'});
 }
 b.share('data',sid,ack);assert.deepEqual(a.film.at(-1).d,ack);
 for(const d of [photo,state,{kind:'ready'},{kind:'report'},{kind:'status'}])b.share('data',sid,d);
 for(const d of [ack,{kind:'media'},{kind:'tree',nested:{prototype:1}}])a.share('data',sid,d);
 assert.equal(a.film.length,3);assert.equal(b.film.length,4);
 hub.info(r);
 for(const p of [a,b]){
   const raw=JSON.stringify(p.room);
   assert(!raw.includes(sid));assert(!raw.includes('chunk'));assert(!raw.includes('zoom'))
 }
 assert(!JSON.stringify(r.cinema).includes('chunk'));
 b.share('end',sid);
 const next=start(a,b);
 assert.notEqual(next,sid);
 a.share('data',sid,state);b.share('end',sid);
 assert.equal(b.film.at(-1).op,'start');
 assert.equal(r.cinema.sid,next);
 b.close(1001);
 assert.equal(r.cinema,null);
 assert.deepEqual(a.film.at(-1),{t:'cinema',op:'end',sid:next,app:'tree'})
});

test('Voice takes priority over photos. Ending tree during a rate burst preserves a call and both seats',()=>{
 const {a,b,r}=pair();
 b.msg('call',{op:'invite',id});a.msg('call',{op:'accept',id});
 const sid=start(a,b);
 b.bufferedAmount=16384;
 a.share('data',sid,photo);a.media(voice);
 assert.equal(b.film.length,2);assert.deepEqual(b.binary,[voice]);
 b.bufferedAmount=0;
 for(let n=0;n<75;n++)a.share('data',sid,state);
 assert(b.film.length>2&&b.film.length<77);
 a.share('end',sid);
 assert.deepEqual(b.film.at(-1),{t:'cinema',op:'end',sid,app:'tree'});
 assert.equal(r.cinema,null);assert(r.call.active&&r.p.every(Boolean));
 b.media(voice);assert.deepEqual(a.binary,[voice])
});

test('Decline, timeout, publication by seat 1 and independent hangup',()=>{
 const {hub,a,b,r}=pair();
 b.share('end',invite(a,b));
 assert.equal(r.cinema,null);
 invite(a,b);r.cinema.expires=0;hub.reap();
 assert.equal(a.film.at(-1).op,'end');
 a.msg('leave');assert.equal(r.host,1);
 a.msg('join',{code:r.code});
 const sid=start(b,a);
 b.msg('call',{op:'invite',id});a.msg('call',{op:'accept',id});
 b.msg('call',{op:'end',id});
 assert.equal(r.call,null);
 b.share('data',sid,state);
 assert.deepEqual(a.film.at(-1).d,state);
 const closed=pair(),session=start(closed.a,closed.b);
 closed.a.share('data',session,{kind:'photo',chunk:'a'.repeat(12288)});
 assert.equal(closed.a.code,1009);
 assert.equal(closed.b.film.at(-1).op,'end')
});

const call={op:'invite',id,data:{video:true,arrival:1}};
const last=(seat,t='follow')=>seat.events.findLast(x=>x.t===t);
function follow(a,b){
 a.msg('follow',{op:'start'});
 const sid=last(a).sid;
 assert.match(sid,/^[a-f0-9]{32}$/);
 assert.deepEqual(last(b),{t:'follow',op:'start',sid});
 return sid
}
test('Entry preferences never initiate media. A host can relay an arrival offer only once to two opted-in seats',()=>{
 const {a,b,r}=pair(1,[1,1]);
 assert(b.room.players.every(p=>p.follow===1&&p.autoVideo===1));
 assert(!r.call&&!last(a,'call')&&!last(b,'call'));
 a.msg('call',call);
 assert.deepEqual(last(b,'call'),{t:'call',...call});
 assert(!r.call.active);
 b.msg('call',{op:'accept',id});
 assert(r.call.active);
 a.msg('call',{op:'end',id});
 a.msg('call',call);
 assert.equal(last(a,'call').data.reason,'consent');
 assert(!r.call);
 a.msg('call',{op:'invite',id,data:{video:true}});
 assert(r.call&&!r.call.active)
});
test('No arrival invite for opt-out, legacy, guest sender, forged marker, prior ordinary call or restored connection',()=>{
 for(const args of [[[1,0]],[[0,1]],[[1,1],0]]){
   const {a,b,r}=pair(1,...args);
   a.msg('call',call);
   assert.equal(last(a,'call').data.reason,'consent');
   assert(!last(b,'call')&&!r.call)
 }
 for(const obj of [{arrival:true,video:true},{arrival:1,video:false}]){
   const {a,r}=pair(1,[1,1]);
   a.msg('call',{...call,data:obj});
   assert.equal(last(a,'call').data.reason,'consent');
   assert(!r.call)
 }
 const {a,b,r,hub}=pair(1,[1,1]);
 b.msg('call',call);assert.equal(last(b,'call').data.reason,'consent');
 a.msg('call',{op:'invite',id});b.msg('call',{op:'decline',id});
 a.msg('call',call);assert.equal(last(a,'call').data.reason,'consent');
 const c=new Seat(hub,2);
 c.msg('join',{code:r.code,resume:true,autoVideo:1});
 assert(c.room.players.every(p=>!p.autoVideo));
 a.msg('call',call);assert.equal(last(a,'call').data.reason,'consent');
 assert(!r.call)
});
test('Follow needs both capabilities, a host and an idle lobby; guest can stop with no effect on call',()=>{
 const old=pair(1,[1,1],0);
 old.a.msg('follow',{op:'start'});assert.equal(last(old.a).op,'error');assert(!old.r.follow);
 const {a,b,r}=pair();
 b.msg('follow',{op:'start'});assert.equal(last(b).op,'error');assert(!r.follow);
 const pending=invite(a,b);
 a.msg('follow',{op:'start'});assert.equal(last(a).op,'error');assert(!r.follow);
 b.share('end',pending);
 a.msg('call',{op:'invite',id});b.msg('call',{op:'accept',id});
 a.msg('ready',{on:true});assert(a.p.ready);
 const sid=follow(a,b);
 assert(!a.p.ready&&!a.room.players[0].ready);
 b.msg('spectate',{op:'invite',game:'blade'});
 assert.equal(last(b,'spectate').op,'error');assert(!r.spectate);
 a.msg('spectate',{op:'invite',game:'blade'});
 assert(r.spectate);
 b.msg('spectate',{op:'end',sid:r.spectate.sid});
 const movie=start(a,b);b.share('end',movie);
 a.msg('choose',{game:'ice'});
 assert.equal(r.follow.sid,sid);
 for(const p of [a,b])p.msg('ready',{on:true});
 assert.equal(r.phase,'count');assert.equal(r.follow.sid,sid);
 a.msg('follow',{op:'view',sid,d:{tab:1}});assert.equal(last(b).op,'start');
 b.msg('returnLobby',{code:r.code,round:r.round});
 assert.equal(r.phase,'lobby');assert.equal(r.follow.sid,sid);
 b.msg('follow',{op:'end',sid});
 assert.deepEqual(last(a),{t:'follow',op:'end',sid});
 assert.deepEqual(last(a),last(b));
 assert(r.call.active&&!r.follow);
 a.media(voice);assert.deepEqual(b.binary,[voice])
});
test('Follow views are ephemeral, role-checked, bounded and rate-limited independently of termination',()=>{
 const {a,b,r,hub}=pair(),sid=follow(a,b);
 const d={scene:'tree',scroll:.42};
 const view={op:'view',sid,d};
 b.msg('follow',view);assert.equal(last(a).op,'start');
 for(const packet of [{...view,sid:'invalid'},{...view,d:{prototype:0}},{...view,d:{v:'x'.repeat(1140)}},{...view,d:[]}]){
   a.msg('follow',packet);
 }
 b.bufferedAmount=16384;a.msg('follow',view);b.bufferedAmount=0;
 assert.equal(last(b).op,'start');
 a.msg('follow',view);assert.deepEqual(last(b),{t:'follow',...view});
 hub.info(r);assert(!JSON.stringify(b.room).includes(sid));assert(!JSON.stringify(r.follow).includes('scroll'));
 for(let i=0;i<100;i++)a.msg('follow',view);
 const n=b.events.filter(m=>m.op==='view').length;assert(n>1&&n<60);
 a.msg('follow',{sid,op:'end'});assert(!r.follow);
 const next=follow(a,b);assert.notEqual(next,sid);
 a.msg('follow',view);b.msg('follow',{op:'end',sid});
 assert.equal(r.follow.sid,next);assert.equal(last(b).op,'start')
});
test('Hide, disconnection, replacement and leave revoke tracking and pending entry, and stale clicks cannot restart it',()=>{
 for(const op of ['hide','leave','offline','replace']){
   const {a,b,hub,r}=pair(1,[1,1]),sid=follow(a,b);
   if(op==='offline')b.close(1001);
   else if(op==='replace')new Seat(hub,2).msg('join',{code:r.code,resume:true,autoVideo:1});
   else b.msg(op,{on:true});
   assert(!r.follow&&!a.p.autoVideo);
   assert.deepEqual(last(a),{t:'follow',op:'end',sid});
   a.msg('follow',{sid,op:'view',d:{x:1}});
   if(op==='hide'){
     a.msg('follow',{op:'start'});assert(!r.follow);
     b.msg('hide',{on:false});assert(!r.follow)
   }
 }
});
