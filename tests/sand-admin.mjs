// A dropped Unity reply, lost network acknowledgement and a WebView quota
// failure may each happen independently. Neither board can credit twice.
import assert from 'node:assert/strict';
import {nativeAdmin,recoveryAdmin,sandStatus,deliverSand} from '../web/games/sand-admin.js';
import {walletPort} from '../web/games/sand-wallet.js';
const values=new Map(),owner='f'.repeat(32),put=(k,v)=>values.set('duo_'+k,JSON.stringify(v));
let quota=false,awake=true,events=0,used=4,coins=93,items=[2,8,7],drop=false;
globalThis.window=new EventTarget();
window.addEventListener('sand-wallet-ready',()=>events++);
globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>{
 if(quota)throw Error('quota');
 values.set(k,v)
}};
put('self',{key:owner});put('sand-pass-dec26',{owner,granted:true});
put('sand-cloud-passes-v1',{owner,count:5});
const grant={id:'2c'.repeat(16),target:'native',coins:520,items:[1,2,3],tickets:5};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const committed=new Set(),passes=[];
let token='first',port,session;
function launch(){
 port=walletPort({sandWallet(id,n,op,...args){
  assert.equal(id,token);
  if(op==='passes'){passes.push(args[0]);return}
  if(op.startsWith('mail:')&&!committed.has(op)){
   committed.add(op);coins+=args[0];items=items.map((v,i)=>v+args[i+1])
  }
  window.duoSandWallet(id,n,drop?null:[coins,...items,118,2,used],1);
 }},token);
 session=nativeAdmin(port,()=>awake);
 return tick()
}
function stop(){session.close();port.close();token+='2'}
assert(!await deliverSand(grant));
assert.deepEqual(sandStatus(),{native:null,recovery:null});
await launch();
assert(port.mail&&events===1);
const snapshot=()=>({...sandStatus().native,at:0});
assert.deepEqual(snapshot(),{coins:93,items:[2,8,7],passed:118,tickets:3,at:0});
for(const bad of [{id:'short'},{items:[1,2]},{coins:100000},{tickets:-1},{items:[1,100,1]},
 {tickets:100},{target:'recovery'},{coins:0,items:[0,0,0],tickets:0}]){
 assert(!await deliverSand({...grant,...bad}))
}
awake=false;assert(!await deliverSand(grant));awake=true;
assert.equal(committed.size,0);
drop=true;
assert(!await deliverSand(grant));assert.equal(coins,613);
drop=false;stop();
await launch();quota=true;
assert(!await deliverSand(grant));assert.equal(coins,613);
quota=false;
const first=deliverSand(grant);
assert(!await deliverSand(grant));
assert(await first);assert(await deliverSand(grant));
assert.deepEqual(snapshot(),{coins:613,items:[3,10,10],passed:118,tickets:8,at:0});
assert.equal(passes.at(-1),12);
used=6;coins=13;items[2]=1;stop();
await launch();
assert(await deliverSand(grant));
assert.deepEqual(snapshot(),{coins:13,items:[3,10,1],passed:118,tickets:6,at:0});
assert.equal(passes.at(-1),12);
assert.equal(committed.size,1);
put('self',{key:'0'.repeat(32)});
assert(!await deliverSand({...grant,id:'10'.repeat(16)}));
assert.deepEqual(sandStatus(),{native:null,recovery:null});stop();
assert.equal(nativeAdmin(port,()=>true),null);
put('self',{key:owner});
const album={shared:1,starter:2,won:[1,2,4],coins:300,items:[4,3,2],mail:[]};
const flush=()=>put('sand_world',{album:JSON.stringify(album)});
flush();
session=recoveryAdmin(g=>{
 if(!album.mail.includes(g.id)){
  album.mail.push(g.id);album.coins+=g.coins;album.items=album.items.map((v,i)=>v+g.items[i]);flush()
 }
 return true
});
assert(!await deliverSand(grant));
assert(!await deliverSand({...grant,target:'recovery'}));
for(let i=0;i<2;i++)assert(await deliverSand({...grant,target:'recovery',tickets:0}));
assert.deepEqual({...sandStatus().recovery,at:0},{coins:820,items:[5,5,5],passed:2,tickets:0,at:0});
assert.equal(snapshot().coins,13);
session.close();
console.log('Sand mail: owner isolation, mixed legacy grants, duplicate, lost callback/ack, quota, restart, recovery passed');
