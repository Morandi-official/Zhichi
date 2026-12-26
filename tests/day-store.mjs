import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {dayStore} from '../web/day-store.js';

function browser(){
 const env=new EventTarget();
 env.document=new EventTarget();env.navigator={onLine:true};
 const memory=new Map();
 env.localStorage={
  setItem(k,v){if(env.full)throw Error('quota');memory.set(k,v)},
  getItem(k){return memory.get(k)??null}
 };
 env.disk=()=>[...memory.values()].join('');
 env.visible=on=>{env.document.hidden=!on;env.document.dispatchEvent(new Event('visibilitychange'))};
 return env
}
const alice={key:'1'.repeat(32),name:'小山',avatar:2};
const bob={key:'2'.repeat(32),name:'明月',avatar:11};
const date='2026-10-04';
const day=(note,dateKey=date)=>({date:dateKey,sky:0,end:null,note,after:[],
 items:[{text:'散步',time:'16:00',done:false,keep:true}]});
const peer={name:bob.name,avatar:bob.avatar},env=browser();
let ws;
class Fake {
 constructor(url){ws=this;this.url=url;this.queue=[]}
 send(data){this.queue.push(JSON.parse(data))}
 reply(record){this.onmessage({data:JSON.stringify(record)})}
 ack(request,error){this.reply({op:'ack',q:request.q,error})}
 take(op){const packet=this.queue.shift();assert.equal(packet?.op,op);return packet}
 close(){this.closed=true}
}
const messages=[];
const launch=()=>dayStore(alice,()=>{},s=>messages.push(s),{environment:env,WebSocket:Fake});
const push=(extra={})=>ws.reply({op:'state',entries:[],pair:'a',peer,...extra});
function open(d,extra={}){
 d.start();ws.onopen();
 const msg=ws.take('hello');
 assert.equal(msg.key,alice.key);
 assert.match(ws.url,/\/v1\/day$/);
 assert(!ws.url.includes(msg.key));
 push(extra);ws.ack(msg);
 assert.equal(d.status,'online')
}
let d=launch();
try{
 assert(!d.save(day('unbound'),true));
 assert(!d.save(day('bad','2026-02-29')));
 assert(!d.save({...day('bad'),sky:7}));
 assert(!d.save(day('x'.repeat(401))));
 assert(!d.save({...day('bad'),items:[{text:'t',done:true,time:'24:01',keep:false}]}));
 assert(d.save(day('draft')));
 open(d,{pair:'',peer:null});
 assert.equal(ws.queue.length,0);
 assert(d.send('invite'));
 const offer=ws.take('invite');
 assert(!d.send('invite'));
 push({pair:'',peer:null,code:'11112222',expires:610000,server:10000});
 ws.ack(offer);
 assert(!d.busy);
 assert(d.expires>Date.now()+590000);
 push({entries:[{mine:false,at:2,entry:day('partner-only')}],more:true});
 assert(!d.pair);
 ws.reply({op:'history',pair:'a',entries:[{mine:false,at:3,entry:day('partner-only','2026-10-03')}],more:false});
 assert.equal(d.rows().length,3);
 assert.equal(ws.queue.length,0);
 assert(!env.disk().includes('partner-only'));
 assert.equal(d.rows()[0].shared,false);
 // A late ack must never clear a newer edit or disclose private text.
 const edit={...day('first'),editor:'local only'};
 assert(d.save(edit,true));edit.note='mutated';
 const put=ws.take('put');assert.equal(put.entry.note,'first');assert(!('editor' in put.entry));
 d.save(day('second'),true);
 ws.reply({op:'change',pair:'a',mine:true,date,at:42,entry:put.entry});
 ws.ack(put);
 assert.equal(d.pending,1);
 const next=ws.take('put');assert.equal(next.entry.note,'second');
 assert(d.save(day('private'),false));
 const remove=ws.take('remove');
 ws.ack(next);
 assert.deepEqual(Object.keys(remove).sort(),['date','op','pair','q']);
 ws.ack(remove);
 assert.equal(d.pending,0);
 assert.equal(d.rows()[0].entry.note,'private');
 env.full=true;
 assert(!d.erase(date));assert(!d.save(day('wont-write'),true));
 assert.equal(ws.queue.length,0);
 assert.equal(d.rows()[0].entry.note,'private');
 env.full=false;
 const oldSocket=ws;
 env.visible(false);
 assert.equal(d.status,'offline');assert(ws.closed);
 assert(d.save(day('offline'),true));
 d.stop();
 assert(!d.peer);
 assert.equal(d.rows().length,1);
 env.visible(true);d=launch();
 assert.equal(d.pending,1);
 open(d,{entries:[{mine:true,at:8,entry:day('stale')}]});
 const replay=ws.take('put');assert.equal(replay.entry.note,'offline');
 assert.equal(replay.pair,'a');
 oldSocket.reply({op:'change',mine:true,date,pair:'a',at:15,entry:day('old-session')});
 ws.ack(replay);
 assert.equal(d.rows()[0].entry.note,'offline');
 assert(d.erase(date));
 assert.equal(d.rows().length,0);
 assert.equal(d.pending,1);
 d.stop();
 d=launch();open(d);
 const retry=ws.take('remove');ws.ack(retry);
 assert.equal(d.pending,0);
 d.save(day('must not transfer'),true);
 d.stop();d=launch();
 open(d,{pair:'b'});
 assert.equal(ws.queue.length,0);
 assert.equal(d.pending,0);
 assert.equal(d.rows()[0].entry.note,'must not transfer');
 assert(!d.rows()[0].shared);
 ws.reply({op:'change',mine:false,date,pair:'a',at:55,entry:day('old partner')});
 assert.equal(d.rows().length,1);
 assert(d.send('unlink'));
 const unlink=ws.take('unlink');
 assert.equal(unlink.pair,'b');
 push({pair:'',peer:null});ws.ack(unlink);
 assert(!d.pair);
 assert(d.send('join',{code:'12345678',key:bob.key}));
 const wrong=ws.take('join');
 assert(!('key' in wrong));ws.ack(wrong,'邀请码无效');
 assert(!d.busy);assert.equal(messages.at(-1),'邀请码无效');
 assert.equal(dayStore(bob,()=>{},()=>{},{environment:env}).rows().length,0)
}finally{d.stop()}
console.log('Day store local ownership, private changes, paged history, stale acks, quota, reconnect and unlink passed');

// The signed client branch and paired source branch ship separately.
// Exercise the actual local WebSocket route when paired sources are present.
const paired=process.argv[2]?pathToFileURL(process.argv[2]):new URL('../server/network.mjs',import.meta.url);
if(existsSync(new URL('./day.mjs',paired))){
 const {listen}=await import(paired);
 const service=await new Promise(resolve=>{
   const server=listen({},{port:0,ready:()=>resolve(server)})
 });
 const endpoint='ws://127.0.0.1:'+service.srv.address().port+'/v1/day';
 const errors=[];
 const launchClient=(profile,environment)=>dayStore(profile,()=>{},s=>errors.push(s),{environment,endpoint,WebSocket});
 const left=browser(),right=browser();
 const a=launchClient(alice,left),b=launchClient(bob,right);
 async function until(test){
   for(let i=0;i<200;++i){
     assert.deepEqual(errors,[]);
     if(test())return;
     await wait(10)
   }
   assert.fail('day service condition timeout')
 }
 try{
   a.start();b.start();
   await until(()=>a.status==='online'&&b.status==='online');
   a.send('invite');
   await until(()=>a.code&&!a.busy);
   b.send('join',{code:a.code});
   await until(()=>a.pair&&a.pair===b.pair&&!b.busy);
   assert.equal(a.peer.name,bob.name);assert.equal(b.peer.name,alice.name);
   a.save(day('mine only'));b.save(day('b shared'),true);
   await until(()=>a.rows().length===2&&b.pending===0);
   assert.equal(b.rows().length,1);assert(!left.disk().includes('b shared'));
   a.save(day('a shared'),true);
   await until(()=>b.rows().length===2&&!a.pending);
   const complete=day('a shared');complete.items[0].done=true;
   a.save(complete,true);
   await until(()=>b.rows().some(r=>!r.mine&&r.entry.items[0].done));
   right.visible(false);
   b.save(day('b offline'),true);
   right.visible(true);
   await until(()=>a.rows().some(r=>!r.mine&&r.entry.note==='b offline')&&!b.pending);
   a.save(day('a withdrawn'),false);
   await until(()=>b.rows().length===1&&!a.pending);
   b.send('unlink');
   await until(()=>!a.pair&&!b.pair&&!b.busy);
   assert(!a.rows()[0].shared&&!b.rows()[0].shared);
   assert.equal(a.rows().length,1);assert.equal(b.rows().length,1)
 }finally{a.stop();b.stop();service.close()}
 console.log('Day paired server joined, streamed, updated, reconnected, withdrew and unlinked two journals')
}
