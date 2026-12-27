// node tests/day.mjs  — disposable loopback only. No real codes or accounts.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,rm,readFile,stat,symlink} from 'node:fs/promises';
import WebSocket from 'ws';
import {listen} from '../server/network.mjs';

const root=await mkdtemp(join(tmpdir(),'day-test-')),dir=join(root,'data');
const token=()=>randomBytes(16).toString('hex');
const user=(name,avatar)=>({name,avatar,key:token()});
const anna=user('晚风',2),ben=user('山雀',3),copycat=user('晚风',2);
const sample={date:'2026-03-07',sky:4,end:1,note:'咖啡 ☕️ 南风吹过，心情很好。',items:[
 {text:'沿河散步',time:'',keep:false,done:true},
 {text:'看落日',time:'18:30',keep:true,done:false}
],after:[{date:'2026-03-09',text:'那天真美'}]};
const real=Date.now();
let now=real,svc,url;
async function start(){
 svc=listen({},{dir,day:{clock:()=>now}});
 await once(svc.srv,'listening');
 url='ws://127.0.0.1:'+svc.srv.address().port+'/v1/day'
}
async function stop(){
 const done=once(svc.srv,'close');svc.close();await done;svc=null
}
async function socket(){
 const ws=new WebSocket(url),frames=[];
 let seq=0;
 ws.on('message',data=>{
   const s=data.toString();
   assert(![anna,ben,copycat].some(u=>s.includes(u.key)));
   frames.push(JSON.parse(s))
 });
 await once(ws,'open');
 async function next(){
   if(!frames.length)await once(ws,'message',{signal:AbortSignal.timeout(4000)});
   return frames.shift()
 }
 async function req(op,extra={},want=''){
   ws.send(JSON.stringify({op,q:++seq,...extra}));
   const pushed=[];
   for(;;){
     const f=await next();
     if(f.op==='ack'){
       assert.equal(f.q,seq);assert.equal(f.server,now);
       if(want){assert.match(f.error,want);assert.equal(pushed.length,0);return f}
       assert.equal(f.error,undefined);
       return pushed
     }
     pushed.push(f)
   }
 }
 async function hello(u){
   const frames=await req('hello',u);assert.equal(frames[0].op,'state');return frames
 }
 return {ws,req,next,hello}
}
async function pair(a,b){
 const [invite]=await a.req('invite');
 assert.match(invite.code,/^\d{8}$/);assert.equal(invite.expires,now+600000);
 const [bb]=await b.req('join',{code:invite.code});
 const aa=await a.next();
 assert.equal(aa.op,'state');assert.equal(bb.op,'state');
 assert.equal(aa.code,'');assert.equal(bb.code,'');
 assert.match(aa.pair,/^[a-f0-9]{32}$/);assert.equal(bb.pair,aa.pair);
 assert.deepEqual(aa.entries,[]);assert.deepEqual(bb.entries,[]);
 return {aa,bb,pair:aa.pair,code:invite.code}
}
try{
 // Real production StateDirectory can be a symlink.
 await symlink(root,dir,'dir');
 await start();
 const a=await socket(),b=await socket(),c=await socket();
 await c.req('sync',{},/连接/);
 await c.req('hello',{...copycat,key:'not-an-identity'},/身份/);
 for(const [client,user] of [[a,anna],[b,ben],[c,copycat]]){
   const [first]=await client.hello(user);
   assert.equal(first.pair,'');assert.equal(first.peer,null);
   assert.equal(first.code,'');assert.deepEqual(first.entries,[])
 }
 assert.equal(svc.hub.clients.size,0);
 await a.req('hello',copycat,/身份/);
 const [first]=await a.req('invite');
 await a.req('join',{code:first.code},/邀请码/);
 const [again]=await a.req('invite');
 assert.notEqual(first.code,again.code);
 await b.req('join',{code:first.code},/邀请码/);
 assert.equal((await a.req('cancel'))[0].code,'');
 await b.req('join',{code:again.code},/邀请码/);
 const [expiry]=await a.req('invite');
 now=expiry.expires;
 await b.req('join',{code:expiry.code},/邀请码/);
 await c.req('ping');
 assert.equal((await a.req('sync'))[0].code,'');
 const bound=await pair(a,b);
 assert.deepEqual(bound.aa.peer,{name:ben.name,avatar:ben.avatar});
 assert.deepEqual(bound.bb.peer,{name:anna.name,avatar:anna.avatar});
 const id=bound.pair;
 await c.req('join',{code:bound.code},/邀请码/);
 await b.req('invite',{},/已有/);
 await c.req('put',{pair:id,entry:sample},/绑定/);
 await c.req('unlink',{pair:id},/绑定/);
 await c.req('remove',{pair:id,date:sample.date},/绑定/);
 assert.equal((await c.req('sync'))[0].pair,'');
 now+=10000;
 for(const invalid of [
    {date:'2026-02-29'},{sky:7},{end:-1},{note:'a'.repeat(401)},
    {items:Array(17).fill(sample.items[0])},{after:Array(9).fill(sample.after[0])},
    {items:[{...sample.items[1],time:'25:00'}]},{items:[{...sample.items[0],text:''}]},
    {items:[{...sample.items[0],done:1}]},{after:[{date:'2026-01-01',text:'a'.repeat(201)}]}
 ]){
   await a.req('put',{pair:id,entry:{...sample,...invalid}},/日记/)
 }
 const [saved]=await a.req('put',{pair:id,owner:ben.key,mine:false,at:-2,entry:{...sample,fake:anna.key}});
 assert.deepEqual(saved,{op:'change',mine:true,pair:id,date:sample.date,at:now,entry:sample});
 assert.deepEqual(await b.next(),{...saved,mine:false});
 now+=1000;
 const [repeat]=await a.req('put',{pair:id,entry:sample});
 assert.deepEqual(repeat,saved);
 assert.deepEqual(await b.next(),{...saved,mine:false});
 const partner={...sample,note:'同一天的另一片天空',sky:0,end:null,after:[]};
 const [theirs]=await b.req('put',{pair:id,entry:partner});
 assert.deepEqual(await a.next(),{...theirs,mine:false});
 assert.equal((await a.req('sync'))[0].entries.length,2);
 async function widget(who,patches=[],pair=id,status=200){
   const r=await fetch(url.replace('ws:','http:')+'/widget',{method:'POST',headers:{'content-type':'application/json'},
     body:JSON.stringify({key:who.key,pair,patches})});
   assert.equal(r.status,status);assert.equal(r.headers.get('cache-control'),'no-store');
   if(status===200)return r.json()
 }
 const patch={date:sample.date,index:1,at:saved.at,done:true};
 assert.deepEqual(await widget(copycat,[patch]),{pair:''});
 assert.deepEqual(await widget(anna,[patch],token()),{pair:''});
 await widget(anna,[{...patch,index:-1}],id,400);
 await widget(anna,[{...patch,done:'false'}],id,400);
 const desk=await widget(anna,[patch,{...patch,index:0,done:false}]);
 assert.deepEqual(desk.rows.map(v=>v.entry),[partner]);
 assert.deepEqual(desk.applied,[{date:sample.date,at:now}]);
 const changed=await a.next();
 assert.deepEqual(changed.entry.items.map(i=>i.done),[false,true]);
 assert.deepEqual(await b.next(),{...changed,mine:false});
 assert.deepEqual((await widget(anna,[patch])).applied,[]);
 assert.deepEqual((await widget(ben)).rows[0].entry,changed.entry);
 const [gone]=await a.req('remove',{pair:id,date:sample.date,owner:ben.key});
 assert.equal(gone.entry,null);assert.equal(gone.mine,true);
 assert.deepEqual(await b.next(),{...gone,mine:false});
 const [remaining]=await b.req('sync');
 assert.deepEqual(remaining.entries,[{mine:true,at:theirs.at,entry:partner}]);
 assert.deepEqual((await c.req('sync'))[0].entries,[]);
 // Multi-page history, split on whole dates. Every frame precedes ack.
 for(let i=0;i<130;i++){
   now+=600;
   if(i%30===0)await c.req('ping');
   const entry={...sample,date:new Date(Date.UTC(2024,0,i+1)).toISOString().slice(0,10)};
   const [p]=await a.req('put',{pair:id,entry});
   assert.deepEqual(await b.next(),{...p,mine:false})
 }
 assert.equal((await widget(ben)).rows.length,14);
 const history=await a.req('sync');
 assert.deepEqual(history.map(p=>[p.op,p.entries.length,p.more]),[
   ['state',64,true],['history',64,true],['history',3,false]
 ]);
 await stop();
 const db=join(root,'day','journal.sqlite');
 assert.equal((await stat(db)).mode&0o777,0o600);
 const bytes=await readFile(db);
 assert(!bytes.includes(anna.key)&&!bytes.includes(ben.key)&&!bytes.includes(copycat.key));
 await start();
 const d=await socket(),e=await socket(),f=await socket();
 const restored=await d.hello(anna);
 assert.equal(restored[0].pair,id);
 assert.deepEqual(restored.flatMap(p=>p.entries),history.flatMap(p=>p.entries));
 const renamed={...ben,name:'晨雾',avatar:12};
 await e.hello(renamed);
 const update=await d.next();
 assert.deepEqual(update.peer,{name:'晨雾',avatar:12});
 assert.equal(update.more,true);
 assert.equal((await d.next()).op,'history');assert.equal((await d.next()).more,false);
 assert.deepEqual((await f.hello(copycat))[0].entries,[]);
 const [cleared]=await e.req('unlink',{pair:id});
 assert.equal(cleared.pair,'');assert.equal((await d.next()).peer,null);
 assert(!(await readFile(db)).includes(Buffer.from(sample.note)));
 assert.deepEqual(await widget(anna,[patch]),{pair:''});
 const second=await pair(d,f);
 assert.notEqual(second.pair,id);
 await d.req('put',{pair:id,entry:sample},/绑定/);
 await e.req('put',{pair:second.pair,entry:partner},/绑定/);
 await d.req('unlink',{pair:id},/绑定/);
 assert.deepEqual((await f.req('sync'))[0].entries,[]);
 await d.req('unlink',{pair:second.pair});await f.next();
 // Parallel join attempts must never create a third member.
 now+=15000;
 const [offered]=await d.req('invite');
 const race=await Promise.allSettled([e.req('join',{code:offered.code}),f.req('join',{code:offered.code})]);
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 const winner=race[0].status==='fulfilled'?e:f;
 assert.equal((await d.next()).pair,(await winner.req('sync'))[0].pair);
 const loser=winner===e?f:e;
 assert.equal((await loser.req('sync'))[0].pair,'');
 let limited;
 for(let i=0;i<11;i++)limited=await loser.req('join',{code:'00000000'},/邀请码|操作太快/);
 assert(limited.retryMs>0);
 console.log('day ok: consent, expiry, cancel, rate limits, atomic bind, isolated dates, profile restore, 131 records, unlink, stale replay, restart')
}finally{
 if(svc)await stop();
 await rm(root,{recursive:true,force:true})
}
