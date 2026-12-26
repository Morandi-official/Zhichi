import assert from 'node:assert/strict';
import {reservePasses} from '../web/games/sand-grant.js';
import {passRecipient} from '../web/friends.js';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const names=readFileSync('web/friends.js','utf8').split('const cast=')[1].split('];')[0]+']';
const cast=runInNewContext(names);
for(const [name,day,ok] of [[cast[7][0],25,true],[cast[0][2],26,true],[cast[7][1],25,false],[cast[7][0],24,false]]){
 const state={self:{key:'0'.repeat(32),name},life:{bond:{recent:[{id:'watch',day:'2026-12-'+day,seconds:120}]}}};
 const check=()=>reservePasses(k=>state[k],(k,v)=>state[k]=v,passRecipient);
 assert.equal(check(),ok);
 state.self.name=cast[0][2];state.life.bond.recent[0].day=ok?'2026-12-27':'2026-12-25';
 assert.equal(check(),ok);
 state.self.key='1'.repeat(32);assert.equal(check(),false)
}
const host=readFileSync('web/sand/host.js','utf8');
for(const legacy of [false,true])for(const seed of [null,0,241,5200]){
 const world='duo_sand_world';
 const rows={};
 if(seed!=null)rows[world]=JSON.stringify({album:JSON.stringify({shared:1,coins:seed,items:[0,19,2],won:[1,2,4]})});
 for(const hash of ['#world','','#world']){
  const w={localStorage:{getItem:k=>rows[k],setItem:(k,v)=>rows[k]=v},Duo:{oldSandWallet:()=>legacy},location:{hash},addEventListener(){}};
  w.window=w;runInNewContext(host,w);
  const album=JSON.parse(JSON.parse(rows[world]).album);
  assert.equal(album.coins,seed===null?5200:seed+(legacy?4680:0));
  if(seed!==null){assert.deepEqual(album.items,[0,19,2]);assert.deepEqual(album.won,[1,2,4])}
 }
}
console.log('Pass qualification, account binding and compatibility wallet upgrade passed.');

const {accountPasses}=await import('../web/games/sand-grant.js');
for(const legacy of [true,false]){
 const saved={},got=[],send=n=>got.push(n),read=k=>saved[k],store=(k,v)=>saved[k]=v;
 const who={key:'f'.repeat(32)},base=legacy?2:0;
 const api=async(url,opt)=>{
  assert.deepEqual(JSON.parse(opt.body),{key:who.key,op:'vouchers'});
  return {ok:true,json:async()=>({tickets:5})}
 };
 await accountPasses(who,legacy,read,store,api)(send);
 assert.equal(got.at(-1),base+5);
 got.length=0;
 await accountPasses(who,legacy,read,store,api)(send);
 assert.deepEqual(got,[base+5]);
 got.length=0;
 const offline=async()=>{throw Error()};
 await accountPasses(who,legacy,read,store,offline)(send);
 assert.deepEqual(got,[base+5]);
 got.length=0;
 await accountPasses({key:'d'.repeat(32)},false,read,store,offline)(send);
 assert.deepEqual(got,[])
}
console.log('Cloud pass cache, independent entitlement, additive grant and retry verified');

const {watchPasses}=await import('../web/games/sand-grant.js');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
{
 const env=new EventTarget(),clock=new Map(),got=[],pending=[],saved={};
 env.document=new EventTarget();
 let handle=0,awake=true;
 env.setTimeout=(fn,delay)=>{clock.set(++handle,{fn,delay});return handle};
 env.clearTimeout=h=>clock.delete(h);
 const who={key:'e'.repeat(32)};
 const field='sand-cloud-passes-v1';
 saved[field]={owner:who.key,count:3};
 const load=accountPasses(who,true,k=>saved[k],(k,v)=>saved[k]=v,(_,opt)=>
  new Promise(resolve=>pending.push({signal:opt.signal,finish:tickets=>resolve({ok:true,json:async()=>({tickets})})})));
 const session=watchPasses(load,n=>got.push(n),()=>awake,env);
 const network=()=>env.dispatchEvent(new Event('online'));
 const visibility=()=>env.document.dispatchEvent(new Event('visibilitychange'));
 assert.deepEqual(got,[5]); // old cache + two legacy vouchers, before network
 visibility();network();assert.equal(pending.length,1);
 pending[0].finish(9999);await tick();
 assert.equal(clock.size,1);assert.equal(saved[field].count,3);
 const delayed=clock.get(handle);assert.equal(delayed.delay,2000);
 delayed.fn();assert.equal(clock.size,0);
 assert.deepEqual(got,[5,5]);
 awake=false;session.visibility();visibility();
 assert(pending[1].signal.aborted);
 pending[1].finish(500);await tick();
 assert.equal(saved[field].count,3);
 network();assert.equal(pending.length,2);
 awake=true;visibility();session.visibility();
 pending[2].finish(5);await tick();assert.deepEqual(got,[5,5,5,7]);
 assert.equal(saved[field].count,5);
 awake=false;visibility();awake=true;session.visibility();
 assert.equal(got.at(-1),7);
 pending[3].finish(2);await tick(); // stale server count cannot reduce balance
 assert.equal(saved[field].count,5);assert.equal(clock.size,0);
 network();pending[4].finish(-1);await tick();assert.equal(clock.size,1);
 network();assert.equal(clock.size,0);
 pending[5].finish(9998);await tick();assert.equal(got.at(-1),10000);
 network();session.close();assert(pending[6].signal.aborted);
 const count=got.length;
 pending[6].finish(4);network();visibility();await tick();
 assert.equal(clock.size,0);assert.equal(got.length,count);assert.equal(pending.length,7);
}
{
 const env=new EventTarget(),who={key:'c'.repeat(32)},got=[];
 let steps=0,timer,storeCount=0;
 env.setTimeout=(fn,ms)=>{timer={fn,ms};return 1};
 env.clearTimeout=()=>{timer=null};
 const sync=accountPasses(who,false,()=>null,()=>storeCount++,async()=>{
  steps++;throw Error('no connection')
 });
 const session=watchPasses(sync,n=>got.push(n),()=>true,env);
 for(const ms of [2000,6000,20000,60000]){
  await tick();assert.equal(timer.ms,ms);timer.fn()
 }
 await tick();assert.equal(timer,null);assert.equal(steps,5);
 env.dispatchEvent(new Event('online'));await tick();assert.equal(timer.ms,2000);
 session.close();assert.equal(timer,null);
 const change=accountPasses(who,false,()=>null,()=>storeCount++,async()=>{
  who.key='b'.repeat(32);return {ok:true,json:async()=>({tickets:9})}
 });
 await change(n=>got.push(n));
 assert.deepEqual(got,[]);assert.equal(storeCount,0)
}
console.log('Foreground voucher recovery, capped retry, duplicate events, late responses, identity change and teardown passed.');
