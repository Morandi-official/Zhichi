// Loopback only. Each scenario uses fresh synthetic profiles and private state.
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import WebSocket from 'ws';
import {Members} from '../server/admin/members.mjs';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
const token=(n=16)=>randomBytes(n).toString('hex');
const owner=u=>createHash('sha256').update('zhichi-day-v1/'+u.key).digest('hex');
const flags={v:2,follow:1,bond:1,build:153,flash:1,call:1,cinema:1,xt:1,hg:1,
             spectate:1,sand:1,rabbit:1,tree:1};
const serve=process.argv[2]==='--serve';
async function fixture(title,test){
 const dir=await mkdtemp(join(tmpdir(),'bond-test-'));
 const [A,B]=['萤火','远星'].map((name,avatar)=>({name,avatar,key:token(),device:token(32)}));
 if(serve){
    Object.assign(A,{key:'a'.repeat(32),device:'1'.repeat(64)});
    Object.assign(B,{key:'b'.repeat(32),device:'2'.repeat(64)})
 }
 const sockets=[];
 let members,svc;
 try{
   await writeFile(join(dir,'members-seed.json'),JSON.stringify([A,B].map(u=>({name:u.name,avatar:u.avatar,owner:owner(u)}))),{flag:'wx',mode:0o600});
   members=new Members(dir);
   svc=listen(catalog,{dir,members,countdown:40});
   await once(svc.srv,'listening');
   assert.equal(svc.srv.address().address,'127.0.0.1');
   const url='ws://127.0.0.1:'+svc.srv.address().port+'/v1/';
   async function socket(route='play'){
     const ws=new WebSocket(url+route),frames=[];
     sockets.push(ws);
     const p={ws,frames,wire:[]};
     ws.on('message',(buf,binary)=>{
       if(binary){p.wire.push(buf);return}
       const s=buf.toString(),m=JSON.parse(s);
       if(m.t!=='recover')assert(![A,B].some(u=>[u.key,u.device,owner(u)].some(v=>s.includes(v))),'credential in frame');
       frames.push(m)
     });
     await once(ws,'open');
     p.send=(t,m={})=>ws.send(JSON.stringify({t,...m}));
     p.take=async(t,pred=()=>true)=>{
       for(let i=0;i<250;i++){
         const j=frames.findIndex(x=>x.t===t&&pred(x));
         if(j>=0)return frames.splice(j,1)[0];
         await wait(6)
       }
       throw Error('Missing '+t+' in '+frames.slice(-10).map(m=>[m.t,m.op||m.code&&'code'||''].join('/')))
     };
     p.bond=(op,m)=>p.send('bond',{op,...m});
     p.event=op=>p.take('bond',x=>x.op===op);
     p.flush=async()=>{p.send('ping',{time:17});await p.take('pong')};
     p.close=async()=>{const done=once(ws,'close');ws.close();await done;await wait(12)};
     return p
   }
   async function play(u,overrides={},ready=true){
     const p=await socket();
     p.send('hello',{...flags,...u,...overrides});
     p.cap=(await p.take('hello')).bond;
     if(ready){p.bond('ready',{on:true});await p.flush()}
     return p
   }
   async function bind(){
     const x=await socket('day'),y=await socket('day');
     let q=0;
     async function req(p,op,data={}){
       p.ws.send(JSON.stringify({op,...data,q:++q}));
       const ack=await p.take(undefined,m=>m.op==='ack'&&m.q===q);assert(!ack.error)
     }
     await req(x,'hello',A);await req(y,'hello',B);await req(x,'invite');
     const code=(await x.take(undefined,m=>m.op==='state'&&m.code)).code;
     await req(y,'join',{code});
     const pair=(await x.take(undefined,m=>m.op==='state'&&m.pair)).pair;
     return ()=>req(x,'unlink',{pair})
   }
   await test({A,B,play,bind,socket,hub:svc.hub,members,url});
   assert.equal(svc.hub.stats.errors,0);
   console.log('PASS',title)
 }finally{
   if(svc){
     for(const s of sockets)s.terminate();
     const done=once(svc.srv,'close');svc.close();await done
   }
   members?.close();
   await rm(dir,{recursive:true,force:true})
 }
}
async function request(viewer,host){
 viewer.bond('watch');
 const q=await viewer.event('waiting'),prompt=await host.event('prompt');
 assert.equal(q.id,prompt.id);assert.equal(q.role,'guest');assert.equal(prompt.role,'host');
 assert.match(q.id,/^[0-9a-f]{32}$/);assert.match(prompt.scope,/^[0-9a-f]{64}$/);
 return prompt
}
async function accept(v,h,id){
 h.bond('accept',{id});
 const rooms=await Promise.all([v,h].map(async p=>{
   const role=p===v?'guest':'host';
   const r=await p.take('room',x=>x.bondId===id&&x.players.every(z=>z?.online));
   assert.equal(r.bond,1);assert(r.players.every(x=>!x.autoVideo));
   assert.equal(r.host===r.seat,p===h);
   const a=await p.event('active');assert.equal(a.role,role);assert.equal(a.id,id);
   assert.equal(!!a.scope,p===h);
   return {r,sid:(await p.take('follow',m=>m.op==='start')).sid}
 }));
 assert.equal(rooms[0].r.code,rooms[1].r.code);assert.equal(rooms[0].sid,rooms[1].sid);
 return {...rooms[0],code:rooms[0].r.code}
}
async function start(d){
 const v=await d.play(d.A),h=await d.play(d.B),unlink=await d.bind();
 const {id,scope}=await request(v,h);
 return {v,h,id,scope,unlink,...await accept(v,h,id)}
}
if(serve){
 await fixture('closed local fixture',async({A,B,play,bind,url,hub})=>{
   const v=await play(A),h=await play(B);
   await bind();await v.close();await h.close();
   // A modern client receives an explicit null schedule at login if
   // none is armed. Exercise the normal room handshake on this loopback
   // server only. Do not set the system clock or use a live admin event.
   if(process.env.TEST_PAIR_CHIME_MS){
     const target=Number(process.env.TEST_PAIR_CHIME_MS);
     assert(Number.isSafeInteger(target)&&target>Date.now());
     hub.publishChime({id:token(),target});
   }
   console.log('LISTEN',url);
   await new Promise(resolve=>{
     const end=setTimeout(resolve,15*60*1000);
     const stop=()=>{clearTimeout(end);resolve()};
     process.once('SIGTERM',stop);process.once('SIGINT',stop)
   })
 })
}else{
await fixture('unbound and old installations cannot trigger sharing; another device cannot assume an account',async({A,B,play,socket,bind,hub})=>{
 const v=await play(A),h=await play(B,{build:152},false);
 assert.equal(h.cap,undefined);
 v.bond('watch');await v.event('error');
 const x=await socket();x.send('hello',{...flags,...A,device:token(32)});await x.take('denied');
 const y=await socket();y.send('hello',{...flags,...B,key:token(),device:token(32)});await y.take('denied');
 await bind();v.bond('watch');await v.event('end');
 h.bond('watch');await h.event('error');
 assert(!hub.rooms.size&&!hub.bonds.byPair.size)
});
await fixture('no room before affirmative permission; reject, stale accepts and simultaneous reverse request',async({A,B,play,bind,hub})=>{
 const v=await play(A),h=await play(B);await bind();
 const {id}=await request(v,h);
 v.bond('accept',{id});h.bond('watch');h.bond('accept',{id:token()});
 await Promise.all([v.flush(),h.flush()]);
 assert(!h.frames.some(m=>m.t==='bond'&&m.op==='error'));assert.equal(hub.rooms.size,0);
 h.bond('decline',{id});await h.event('end');await v.event('end');
 h.bond('accept',{id});v.bond('ready',{on:true});await h.flush();
 assert(!hub.rooms.size&&!hub.bonds.byPair.size)
});
await fixture('offline waiting, strict direction, no automatic call, duplicate connection denied, explicit stop',async({A,B,play,bind,hub})=>{
 const v=await play(A,{build:165}),off=await play(B);await bind();await off.close();
 v.bond('watch');const {id}=await v.event('waiting');assert(!hub.rooms.size);
 const h=await play(B,{build:165});assert.equal((await h.event('prompt')).id,id);
 const {code,sid}=await accept(v,h,id);
 const dup=await play(A,{},false);dup.bond('ready',{on:true});await dup.event('error');
 dup.send('join',{code,resume:true});await dup.take('err');
 const legacy=await play(B,{bond:0},false);legacy.send('join',{code,resume:true});await legacy.take('err');
 const room=hub.rooms.get(code);assert(!room.call);assert(!v.frames.some(m=>m.t==='call'));
 h.bond('watch');v.send('follow',{op:'view',sid,d:{p:'reverse'}});
 h.send('follow',{op:'view',sid,d:{p:'apps'}});
 assert.equal((await v.take('follow',m=>m.op==='view')).d.p,'apps');
 await v.flush();assert(!h.frames.some(x=>x.t==='follow'&&x.op==='view'));
 const picture=Buffer.concat([Buffer.of(77),Buffer.from(sid,'hex'),Buffer.from('ffd8ff0011ffd9','hex')]);
 h.ws.send(picture);await h.flush();assert.equal(v.wire.length,0);
 h.send('follow',{op:'view',sid,d:{music:1}});await v.take('follow',m=>m.d?.music===1);
 const stale=Buffer.from(picture);stale[1]^=1;h.ws.send(stale);
 h.ws.send(picture.subarray(0,-1));v.ws.send(picture);
 h.ws.send(picture);await h.flush();await v.flush();
 assert.deepEqual(v.wire,[picture]);assert.equal(h.wire.length,0);
 h.send('follow',{op:'view',sid,d:{p:'apps'}});await v.take('follow',m=>m.d?.p==='apps');
 h.ws.send(picture);await h.flush();assert.deepEqual(v.wire,[picture]);
 console.log('PASS music window, correct host, exact lease, heartbeat, wrong direction and return');
 v.bond('stop',{id:token()});await v.flush();assert(room.follow);
 v.bond('stop',{id});await v.take('left');await h.take('left');
 v.bond('ready',{on:true});h.bond('ready',{on:true});await v.flush();
 assert(!hub.rooms.size&&!hub.bonds.byPair.size)
});
await fixture('pause/restore, fresh SID, disconnect/rejoin, queued revoke before ready',async d=>{
 const {v,h,id,scope,sid,code}=await start(d);
 v.bond('ready',{on:false});await h.event('paused');assert(!d.hub.rooms.get(code).follow);
 v.bond('ready',{on:true});assert.equal((await h.event('prompt')).scope,scope);
 const session=await accept(v,h,id);assert.notEqual(sid,session.sid);
 h.send('follow',{op:'end',sid});await h.flush();assert(d.hub.rooms.get(code).follow);
 await h.close();await v.event('paused');
 const h2=await d.play(d.B);
 assert.equal((await h2.event('prompt')).id,id);await accept(v,h2,id);
 await h2.close();await v.event('paused');
 const h3=await d.play(d.B,{},false);h3.bond('revoke',{id});h3.bond('ready',{on:true});
 await v.take('left');await h3.flush();
 assert(!d.hub.rooms.size&&!d.hub.bonds.byPair.size&&!h3.frames.some(x=>x.op==='prompt'))
});
await fixture('unlink ends session immediately and invalidates old consent fingerprint on rebind',async d=>{
 const {v,h,id,scope,unlink}=await start(d);
 await unlink();await v.take('left');await h.take('left');assert.equal(d.hub.rooms.size,0);
 await d.bind();await wait(1550);
 const next=await request(v,h);
 assert.notEqual(next.scope,scope);assert.notEqual(next.id,id);
 h.bond('accept',{id});await h.flush();assert(!d.hub.rooms.size);
 h.bond('decline',{id:next.id});await v.event('end')
});
await fixture('suspension expires and cannot be restarted by ready alone',async d=>{
 const {v,h,id}=await start(d);await v.close();await h.event('paused');
 const b=[...d.hub.bonds.byPair.values()][0];
 b.expires=Date.now()-1;d.hub.bonds.check();
 await h.event('end');await h.take('left');
 const v2=await d.play(d.A,{},false);v2.bond('ready',{on:true,id});
 await v2.event('end');assert(!d.hub.rooms.size&&!d.hub.bonds.byPair.size)
});
await fixture('BT, XT and Hongguo, strict media identifiers, host-only data, no authorization or URL payloads',async d=>{
 const {v,h,code,id}=await start(d);
 const room=d.hub.rooms.get(code);
 for(const app of [undefined,'xt','hg']){
   h.send('cinema',{op:'invite',app});
   const {sid}=await v.take('cinema',m=>m.op==='invite'&&m.app===app);
   v.send('cinema',{op:'accept',app,sid});
   await h.take('cinema',m=>m.op==='start'&&m.sid===sid&&m.app===app);
   assert(room.follow&&!room.call);
   if(app==='hg'){
     const media={kind:'media',id:'hg:3456:1001:901',live:false,room:0,bvid:'',aid:0,cid:0,ep:0,
       ms:121,speed:1,duration:45678,ready:true,running:true,play:true,when:Date.now(),latency:5};
     const data=(p,d)=>p.send('cinema',{op:'data',sid,d});
     for(const bad of ['https://fixture.invalid','hg:1:1001:https://fixture.invalid','hg:1:1002:3',
       'hg:1:1001:2?x=demo','hg:1:1004:v1_','hg:1:1004:v1_ xyz',
       'hg:'+'0'.repeat(25)+':1001:45','hg:1:1001:'+'0'.repeat(31),
       'hg:1:1004:v1_'+'a'.repeat(61),'xhs:'+'0'.repeat(24)])data(h,{...media,id:bad});
     data(h,{...media,extra:'https://fixture.invalid'});
     data(h,{...media,when:'https://fixture.invalid'});
     data(h,{kind:'browse',picture:'https://fixture.invalid',stalled:false,v:0});
     data(h,{kind:'hidden',reason:'https://fixture.invalid'});
     data(h,{kind:'queue',url:'https://fixture.invalid'});
     data(v,media);data(v,{kind:'status',state:'https://fixture.invalid'});
     data(v,{kind:'sync',href:'https://fixture.invalid'});
     await h.flush();await v.flush();
     for(const x of [v,h])assert(!x.frames.some(m=>m.t==='cinema'&&m.op==='data'));
     await wait(400);
     for(const ok of [media,{...media,id:'hg:1:1004:v1_cD_0-z'},{...media,id:'hg:'+'9'.repeat(24)+':1001:'+'8'.repeat(30)},
       {kind:'browse',picture:'3132-107',stalled:false,v:3},{kind:'loading'},{kind:'hidden',reason:'manual'}]){
       data(h,ok);
       assert.deepEqual((await v.take('cinema',m=>m.op==='data')).d,ok)
     }
     for(const ok of [{kind:'report',v:1,n:850,slow:0,fps:60,camera:1,call:0},{kind:'ready',avc:1,hz:60},{kind:'sync'}]){
       data(v,ok);
       assert.deepEqual((await h.take('cinema',m=>m.op==='data')).d,ok)
     }
   }
   v.send('cinema',{op:'end',sid});
   await h.take('cinema',m=>m.op==='end'&&m.sid===sid);
   assert(!room.cinema&&room.follow&&room.bondId===id)
 }
});
async function voice(a,b,id){
 const blob=Buffer.concat([Buffer.from([67,5]),Buffer.from(id,'hex'),Buffer.from([248,255,254])]);
 a.ws.send(blob);await a.flush();await b.flush();assert(b.wire.some(x=>x.equals(blob)));b.wire=[]
}
await fixture('paired Hongguo playback, episode change, returning to browse and ending playback preserve the call',async d=>{
 const {v,h,code}=await start(d);
 const room=d.hub.rooms.get(code),id=token(8);
 h.send('call',{op:'invite',id,data:{video:true}});
 await v.take('call',m=>m.op==='invite'&&m.id===id);
 v.send('call',{op:'accept',id,data:{video:true}});
 await h.take('call',m=>m.op==='accept'&&m.id===id);
 const call=room.call,follow=room.follow;
 assert(call.active&&follow);
 h.send('cinema',{op:'invite',app:'hg'});
 const {sid}=await v.take('cinema',m=>m.op==='invite'&&m.app==='hg');
 v.send('cinema',{op:'accept',app:'hg',sid});
 await h.take('cinema',m=>m.op==='start'&&m.sid===sid);
 const episode={kind:'media',id:'hg:100:1001:901',live:false,room:0,bvid:'',aid:0,cid:0,ep:0,
   ms:0,speed:1,duration:0,ready:false,running:false,play:true,when:Date.now(),latency:5};
 const browse={kind:'browse',picture:'',stalled:false,v:2};
 for(const frame of [browse,{kind:'loading'},episode,
     {...episode,ms:180,duration:13500,ready:true,running:true},
     {...episode,id:'hg:100:1001:902'},browse]){
   h.send('cinema',{op:'data',sid,d:frame});
   assert.deepEqual((await v.take('cinema',m=>m.op==='data'&&m.sid===sid)).d,frame);
   assert.equal(room.call,call);assert.equal(room.follow,follow);
   await voice(v,h,id)
 }
 h.send('cinema',{op:'end',sid});
 await v.take('cinema',m=>m.op==='end'&&m.sid===sid);
 assert(!room.cinema&&room.call===call&&room.follow===follow);
 await voice(h,v,id)
});
async function manual(d,game){
 const a=await d.play(d.A),b=await d.play(d.B);await d.bind();
 a.send('create',{game});const {code}=await a.take('room');
 b.send('join',{code});await b.take('room');
 const id=token(8);
 a.send('call',{op:'invite',id,data:{video:true}});
 await b.take('call',m=>m.op==='invite'&&m.id===id);
 b.bond('watch');await b.event('error');assert(!d.hub.bonds.byPair.size);
 b.send('call',{op:'accept',id,data:{video:true}});
 await a.take('call',m=>m.op==='accept'&&m.id===id);
 const r=d.hub.rooms.get(code);assert(r.call.active);
 return {a,b,r,call:r.call,code}
}
await fixture('manual connected video survives watch, stop and renewed consent in the same seats',async d=>{
 const {a,b,r,call,code}=await manual(d,'drift');
 const seats=r.p.slice();
 await voice(a,b,call.id);
 const q=await request(a,b);assert(!r.follow);
 const first=await accept(a,b,q.id);
 assert.equal(first.code,code);assert.equal(first.r.host,1);
 for(const i of [0,1])assert.equal(r.p[i],seats[i]);
 assert.equal(r.call,call);await voice(b,a,call.id);
 a.bond('stop',{id:q.id});await b.event('end');
 assert(!r.follow&&r.call===call&&r.call.active);
 await voice(a,b,call.id);
 await wait(1510);
 const renewed=await request(a,b);assert.notEqual(q.id,renewed.id);
 await accept(a,b,renewed.id);
 assert.equal(r.call,call);assert.equal(r.host,1);await voice(b,a,call.id);
 b.bond('revoke',{id:renewed.id});await a.take('bond',m=>m.op==='end'&&m.id===renewed.id);assert.equal(r.call,call)
});
await fixture('manual Blade host cannot be displaced before inventory, with local save, or during a match',async d=>{
 const {a,b,r,call}=await manual(d,'blade');
 const host=r.p[0],viewer=r.p[1];
 a.bond('watch');await a.event('error');assert(!r.follow&&r.host===0);
 a.send('inventory',{slots:{blade:{count:2,size:3256}}});await a.flush();
 a.bond('watch');await a.event('error');assert(!r.follow&&r.host===0&&host.bladeSave);
 // Preserve the host setting even if a future game gains a server-side slot.
 r.saveLabel='保留第四关';r.restore=false;
 const q=await request(b,a);await accept(b,a,q.id);
 assert.equal(r.saveLabel,'保留第四关');assert(!r.restore);
 b.bond('stop',{id:q.id});await a.event('end');
 for(const p of [a,b])p.send('ready',{on:true});
 await a.take('room',m=>m.phase==='play');
 b.bond('watch');await b.event('error');
 assert(r.owner===host.key&&r.p[0]===host&&r.p[1]===viewer&&r.phase==='play'&&r.call===call&&!r.follow)
});
await fixture('starting a game while consent is pending invalidates sharing and retains host and call',async d=>{
 const {a,b,r,call}=await manual(d,'air');
 const q=await request(a,b);
 for(const p of [a,b])p.send('ready',{on:true});
 await a.take('room',m=>m.phase==='play');
 b.bond('accept',{id:q.id});await a.event('end');
 assert.equal(r.owner,d.A.key);assert(!r.follow&&r.host===0&&r.call===call&&r.phase==='play')
});
await fixture('onboarding never auto-accepts a call; independent call survives a follow stop',async d=>{
 const {v,h,code,id}=await start(d);
 const room=d.hub.rooms.get(code),call=token(8);
 h.send('call',{op:'invite',id:call,data:{arrival:1,video:true}});
 assert.equal((await h.take('call')).data.reason,'consent');assert(!room.call);
 h.send('call',{op:'invite',id:call,data:{video:true}});
 await v.take('call',m=>m.op==='invite');v.send('call',{op:'accept',id:call,data:{video:true}});
 await h.take('call',m=>m.op==='accept');
 h.bond('revoke',{id});await v.event('end');await h.event('end');
 assert(!room.follow&&!room.bondId&&room.call?.active&&d.hub.rooms.has(code));
 await wait(1510);
 const q=await request(v,h);const second=await accept(v,h,q.id);
 assert.equal(second.code,code);assert.equal(room.call.id,call);await voice(h,v,call);
 v.send('call',{op:'end',id:call});await h.take('call',m=>m.op==='end');
 assert(!room.call&&room.follow);
 v.bond('stop',{id:q.id});await h.take('bond',m=>m.op==='end'&&m.id===q.id);assert(!d.hub.rooms.has(code))
});
await fixture('existing room promotes the publisher; no reversed activation after ending in same room',async d=>{
 const v=await d.play(d.A),h=await d.play(d.B);await d.bind();
 v.send('inventory',{slots:{}});await v.flush();
 v.send('create',{game:'blade',autoVideo:1});const {code}=await v.take('room');
 h.send('join',{code,autoVideo:1});await h.take('room');
 const {id}=await request(v,h);
 const {r}=await accept(v,h,id);
 assert.equal(r.code,code);assert.equal(r.host,1);
 h.bond('revoke',{id});await v.event('end');assert(d.hub.rooms.has(code));
 h.bond('watch');await h.event('error');assert(!d.hub.rooms.get(code).follow)
});
await fixture('game returns to the same synchronized lobby and current match is not aborted by stop',async d=>{
 const {v,h,code,id}=await start(d);
 const room=d.hub.rooms.get(code);
 async function match(){
   v.send('ready',{on:true});h.send('ready',{on:true});
   await v.take('room',x=>x.phase==='play');
   assert.equal(room.phase,'play')
 }
 await match();
 h.send('returnLobby',{code,round:room.round});
 await h.take('room',x=>x.phase==='lobby'&&x.round===1);
 assert(room.follow&&room.bondId===id);
 await match();
 v.bond('stop',{id});await h.event('end');
 assert(!room.follow&&room.phase==='play'&&d.hub.rooms.get(code)===room)
});
await fixture('new installation revokes prior permission and cannot inherit the old device-specific scope',async d=>{
 const {v,h,id,scope}=await start(d);
 const user=d.members.check(d.B.key,d.B.device);
 const invite=d.members.invite({user,confirm:true}).code;
 const migrated={...d.B,device:token(32)};
 const ws=await d.socket();ws.send('hello',{...flags,...migrated,invite});
 await ws.take('recover');await v.event('end');assert(!d.hub.rooms.size);
 const updated=await d.play(migrated);
 await wait(1550);
 const next=await request(v,updated);
 assert.notEqual(next.scope,scope);assert.notEqual(next.id,id);
 updated.bond('accept',{id});await updated.flush();assert(!d.hub.rooms.size)
});
await fixture('refusal survives disconnect, old offline peer receives no automatic invitation',async d=>{
 const v=await d.play(d.A),h=await d.play(d.B);await d.bind();
 const {id}=await request(v,h);
 await h.close();await v.event('paused');
 const newer=await d.play(d.B,{},false);
 newer.bond('decline',{id});newer.bond('ready',{on:true});await newer.flush();
 await v.event('end');assert(!newer.frames.some(f=>f.op==='prompt'));
 await newer.close();await wait(1600);
 v.bond('watch');await v.event('waiting');
 const legacy=await d.play(d.B,{build:152},false);
 await v.event('end');assert(!legacy.frames.some(f=>f.t==='bond')&&!d.hub.bonds.byPair.size)
});
await fixture('Hongguo is never negotiated with a legacy partner',async d=>{
 const v=await d.play(d.A,{hg:0}),h=await d.play(d.B);await d.bind();
 await accept(v,h,(await request(v,h)).id);
 h.send('cinema',{op:'invite',app:'hg'});
 assert.match((await h.take('cinema',m=>m.op==='error')).text,/更新/);
 assert(!v.frames.some(f=>f.t==='cinema'))
});
}
