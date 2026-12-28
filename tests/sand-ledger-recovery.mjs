// Synthetic account, storage, Android and cloud. No real saves or redeem codes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cloudSaves,cloudStatus} from '../web/cloud-saves.js';
import {SandLedger,key as ledger} from '../web/games/sand-wallet.js';

const stamp='duo_game_backup_v1',mail='duo_sand_mail_v1';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const self={name:'验收',key:'1'.repeat(32),avatar:2};
const id='c'.repeat(32),owner=self.key;
const reward={shared:1,coins:702,items:[1,3,4],gifts:['001'],giftDevice:'f'.repeat(32)};
const journal=fields=>JSON.stringify({album:JSON.stringify({...reward,...fields})});
const file=(level=3)=>Buffer.from(JSON.stringify({sand:{curLevelId:level+1,gold:402+100*level,
 playedLevelIds:Array.from({length:level},(_,i)=>i+1),ownCollects:[1,2],props:{remove:1,refresh:3,magnet:4},
 guideRecord:{zhichiWalletV2:1,zhichiLevelPassV1:1,['zhichiMail_'+id]:1}}})).toString('base64');
class Storage extends Map{
 get length(){return this.size}
 key(i){return [...this.keys()][i]}
 getItem(k){return this.get(k)??null}
 setItem(k,v){this.set(k,v)}
 removeItem(k){this.delete(k)}
}
globalThis.window=new EventTarget();
globalThis.CanvasRenderingContext2D=class {};
globalThis.sessionStorage=new Storage();
globalThis.localStorage=new Storage([[ledger,journal()]]);
const {mountStorage}=await import('../web/storage.js');
{
 const panel={},dialog={open:false,showModal(){this.open=true},close(){this.open=false}};
 let listener;
 const page={matches:()=>true,querySelector:s=>s==='dialog'?dialog:s==='.ds-grid'?panel:null,
  addEventListener(k,fn){listener=fn},removeEventListener(){}};
 const unmount=mountStorage(page,()=>{});
 const click=store=>listener({target:{closest:()=>({dataset:{store}})}});
 assert.match(panel.innerHTML,/兑换账本.*只读/);
 assert.doesNotMatch(panel.innerHTML,/data-store="item-/);
 click('item-0');assert.equal(dialog.open,false);
 click('confirm');assert.equal(localStorage.getItem(ledger),journal());
 localStorage.setItem('duo_sand_world','{}');
 click('refresh');assert.match(panel.innerHTML,/data-store="item-1"/);
 click('item-1');assert(dialog.open);
 click('cancel');assert.equal(localStorage.getItem(ledger),journal());
 unmount()
}

async function scenario(run){
 const opts={native:file(),writes:0,restores:0,remote:{rev:0,at:0,data:{}},playing:false,reads:[]};
 globalThis.localStorage=new Storage([
  ['duo_self',JSON.stringify(self)],[ledger,journal()],
  [mail,JSON.stringify({owner,extra:0,receipts:{[id]:1},native:null})],
  ['duo_sand-cloud-passes-v1',JSON.stringify({owner,count:2})]
 ]);
 const install=opts.install={device:'e'.repeat(64),offline:true,hasBackup:true,restorePending:false,
  archive(op){
   if(op!=='read'){opts.restores++;throw Error('never restore native')}
   return opts.native?{ok:true,data:opts.native,sha256:opts.digest??sha(Buffer.from(opts.native,'base64'))}:{ok:true,empty:true}
  }};
 const request=async(url,options)=>{
  const m=JSON.parse(options.body),r=opts.remote;
  if(m.op==='write'){
   opts.writes++;
   assert.equal(m.base,r.rev);
   Object.assign(r.data,m.patch);r.rev++;r.at++
  }else{
   opts.reads.push(m.head);
   opts.during?.()
  }
  return {ok:true,json:async()=>({ok:true,rev:r.rev,at:r.at,...(m.head?{}:{data:{...r.data}})})}
 };
 const archive=cloudSaves({self,install,request,playing:()=>opts.playing,notice(){}});
 const connect=()=>archive.connect(()=>true);
 try{
  assert.equal(await connect(),false);
  assert(await archive.save());
  assert.equal(opts.writes,1);
  assert.equal(opts.remote.data.ledger,journal());
  archive.disconnect();
  opts.reads.length=0;
  localStorage.removeItem(ledger);
  await run(opts,archive,connect);
  assert.equal(opts.restores,0)
 }finally{archive.disconnect()}
}
await scenario(async(o,a,connect)=>{
 const original=localStorage.getItem(stamp);
 assert.equal(await connect(),false);
 assert.deepEqual(o.reads,[false]);
 assert.equal(localStorage.getItem(ledger),journal());
 assert.equal(localStorage.getItem(stamp),original);
 const wallet=new SandLedger(localStorage);
 assert.deepEqual(wallet.load(),reward);
 assert(await wallet.settle([702,1,3,4,3,1],()=>assert.fail('replayed balance')));
 assert(await a.save());assert.equal(o.writes,1);
 o.native=file(4);assert(await a.save());
 assert.equal(o.remote.data.native,o.native);
 assert.equal(o.writes,2);
 a.disconnect();await connect();assert.deepEqual(o.reads,[false,true]);
 assert.equal(localStorage.getItem(ledger),journal())
});
for(const scenarioChange of [
 o=>{o.native=file(4)},o=>{o.native=null},o=>{o.digest='0'.repeat(64)},o=>{o.playing=true},
 o=>{o.remote.data.ledger=journal({coins:99})},o=>{o.remote.at++},
 o=>{o.during=()=>{o.native=file(5)}},o=>{o.during=()=>{o.playing=true}},
 o=>{o.during=()=>{localStorage.setItem(mail,JSON.stringify({owner:'b'.repeat(32)}))}},
 o=>{o.during=()=>{localStorage.setItem=(k,v)=>{throw Error('quota')}}},
 ...[{base:[200,2]},{gifts:['001','001']},{items:[-1,3,4]}].map(fields=>o=>{
  const bad=journal(fields),s=JSON.parse(localStorage.getItem(stamp));
  o.remote.data.ledger=bad;s.hashes.ledger=sha(bad);localStorage.setItem(stamp,JSON.stringify(s))
 })
]){
 await scenario(async(o,a,connect)=>{
  scenarioChange(o);
  await connect();
  assert.equal(localStorage.getItem(ledger),null);
  assert.equal(o.writes,1);
  assert.equal(o.remote.data.native,file())
 })
}
for(const local of ['', 'invalid',journal({base:[702,4]}),journal({coins:802})]){
 await scenario(async(o,a,connect)=>{
  localStorage.setItem(ledger,local);
  await connect();
  assert.deepEqual(o.reads,[true]);
  assert.equal(localStorage.getItem(ledger),local);assert.equal(o.writes,1)
 });
 await scenario(async(o,a,connect)=>{
  o.during=()=>localStorage.setItem(ledger,local);
  await connect();
  assert.equal(localStorage.getItem(ledger),local);assert.equal(o.writes,1)
 })
}
await scenario(async(o,a,connect)=>{
 o.native=file(4);
 await connect();await a.save();
 assert.match(cloudStatus().text,/保留/);
 assert.equal(o.remote.data.native,file());assert.equal(o.writes,1)
});
for(const interrupt of [
 (o,a)=>a.disconnect(),
 o=>{o.install.device='a'.repeat(64)},
 ()=>localStorage.removeItem(stamp),
 ()=>localStorage.setItem('duo_self',JSON.stringify({...self,key:'a'.repeat(32)})),
 o=>o.remote.rev++
]){
 await scenario(async(o,a,connect)=>{
  o.during=()=>interrupt(o,a);
  await assert.rejects(connect());
  assert.equal(localStorage.getItem(ledger),null);assert.equal(o.writes,1)
 })
}
console.log('PASS protected sand ledger, exact recovery, no award replay, resumed backup, stale/missing/corrupt state and identity races');
