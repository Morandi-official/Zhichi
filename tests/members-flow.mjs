// Real client, WebSocket, member registry and wallet protocol. The Unity
// save callback alone is simulated. Never opens a production listener.
import {createHash,randomBytes} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import WebSocket from 'ws';
import {memberAccess} from '../web/member.js';
import {nativeAdmin} from '../web/games/sand-admin.js';
import {walletPort} from '../web/games/sand-wallet.js';
import {Members} from '../server/admin/members.mjs';
import {listen} from '../server/network.mjs';

const root=await mkdtemp(join(tmpdir(),'members-flow-'));
const hex=n=>randomBytes(n).toString('hex');
const people=[0,1].map(avatar=>({avatar,name:'test'+avatar,key:hex(16)}));
const self=people[0];
const owner=x=>createHash('sha256').update('zhichi-day-v1/'+x).digest('hex');
let registry,server,ws,port,session;
async function until(cond){
 for(let i=0;i<200&&!cond();i++)await sleep(35);
 assert(cond())
}
try{
 await writeFile(join(root,'members-seed.json'),JSON.stringify(people.map(({key,...rest})=>({...rest,owner:owner(key)}))));
 registry=new Members(root);
 const store=new Map([['duo_self',JSON.stringify(self)]]);
 globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),get length(){return store.size},key:i=>[...store.keys()][i]};
 globalThis.window=new EventTarget();
 globalThis.document=new EventTarget();
 const setIntervals=globalThis.setInterval;
 globalThis.setInterval=(...args)=>setIntervals(...args).unref();
 const install={offline:true,device:hex(32),hasBackup:true};
 const member=registry.users()[0].id;
 let coins=5200,tools=[0,0,0],passes=0,dropped=false;
 const committed=new Set();
 const grant={user:member,confirm:true,target:'native',coins:100,items:[2,3,4],tickets:5,request:hex(16)};
 const first=registry.grant(grant);
 assert(first.ok);
 assert.equal(registry.grant(grant).id,first.id);
 server=listen({},{members:registry,dir:root,port:0});
 await once(server.srv,'listening');
 const link={hello:false,send(t,m){
  if(t==='claim'&&!dropped){dropped=true;ws.close();return false}
  if(ws.readyState!==1)return false;
  ws.send(JSON.stringify({t,...m}));return true
 }};
 const app=memberAccess({link,self,unknown:false,notice:()=>{}},install);
 function connect(){
  link.hello=false;
  link.ws=ws=new WebSocket('ws://127.0.0.1:'+server.srv.address().port+'/v1/play');
  ws.on('open',()=>link.send('hello',{v:2,...self,...app.auth()}));
  ws.on('message',d=>{
   const m=JSON.parse(d);
   if(m.t==='hello')link.hello=true;
   else app.frame(m)
  })
 }
 app.start();connect();
 await until(()=>registry.users()[0].synced);
 assert.equal(registry.pending(member).length,1);
 assert.equal(coins,5200);
 port=walletPort({sandWallet(id,n,op,...args){
  if(op==='passes'){passes=args[0];return}
  if(op.startsWith('mail:')&&!committed.has(op)){
   committed.add(op);coins+=args[0];tools=tools.map((v,i)=>v+args[i+1])
  }
  window.duoSandWallet(id,n,[coins,...tools,12,2,0],1)
 }},'flow');
 session=nativeAdmin(port,()=>true);
 await until(()=>dropped&&ws.readyState===3);
 assert.equal(registry.pending(member).length,1);
 connect();
 await until(()=>!registry.pending(member).length);
 assert.deepEqual([coins,...tools,passes],[5300,2,3,4,5]);
 assert.equal(committed.size,1);
 assert(registry.grant({...grant,request:hex(16)}).ok);
 server.hub.notifyUser(member);
 await until(()=>registry.users()[0].native?.coins===5400);
 const {native,grants}=registry.users()[0];
 assert.deepEqual([native.coins,...native.items,native.tickets],[5400,4,6,8,10]);
 assert.equal(native.passed,12);
 assert(grants.length===2&&grants.every(g=>g.claimed));
 assert.equal(registry.users()[1].grants.length,0);
 console.log('PASS offline targeted grant, wallet activation, lost ack, reconnect, online grant, inventory and other-account isolation');
}finally{
 session?.close();port?.close();
 if(ws&&ws.readyState!==3){ws.close();await once(ws,'close')}
 server?.close();registry?.close();
 await rm(root,{force:true,recursive:true})
}
