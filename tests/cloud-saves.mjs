import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {cloudSaves} from '../web/cloud-saves.js';
const user={key:'1'.repeat(32)},blade='appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged1';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
globalThis.window=new EventTarget();
globalThis.sessionStorage=memory();
const id='a'.repeat(32),order={target:'native',id};
let device,active,rev=0,cloud={},attempts=0,drop=false,offline=false;
const connect=()=>active.connect(()=>true);
function fresh(){
 active?.disconnect();device=device==='b'?'c':'b';
 globalThis.localStorage=memory();
 localStorage.setItem('duo_self',JSON.stringify(user));
 let native=null;
 const install={device:device.repeat(64),restorePending:!!rev,archive(op,body){
  if(op==='restore'){
   const data=JSON.parse(body).data;
   if(native&&data!==native)return {ok:false,error:'occupied'};
   native=data;return {ok:true,restored:true}
  }
  if(!native)return {ok:true,empty:true};
  return {ok:true,data:native,sha256:createHash('sha256').update(Buffer.from(native,'base64')).digest('hex')}
 }};
 active=cloudSaves({install,self:user,notice(){},store(k,v){localStorage.setItem('duo_'+k,JSON.stringify(v));return true},
  async request(url,opts){
   const m=JSON.parse(opts.body);
   assert.equal(m.device,device.repeat(64));
   if(offline)throw Error('offline');
   if(m.op==='write'){
    attempts++;assert.equal(m.base,rev);rev++;Object.assign(cloud,m.patch);
    if(drop){drop=false;throw Error('lost ack')}
   }
   return {ok:true,json:()=>({ok:true,rev,at:rev,data:m.head?undefined:{...cloud}})}
  }});
 return {install,get:()=>native,set:obj=>native=Buffer.from(JSON.stringify(obj)).toString('base64')}
}
try{
 const a=fresh();
 localStorage.setItem(blade,'opaque-4');
 localStorage.setItem('duo_sand_mail_v1',JSON.stringify({owner:user.key,extra:2,native:null,receipts:{[id]:2}}));
 localStorage.setItem('duo_day','unrelated');
 const obj={sand:{gold:5240,props:{1:2},guideRecord:{zhichiWalletV2:1}}};
 a.set(obj);
 assert.equal(await connect(),false);
 assert.equal(await active.receipt(order),false);
 assert.equal(await active.save(),true);
 assert.deepEqual(cloud,{blade:'opaque-4'});
 obj.sand.guideRecord['zhichiMail_'+id]=1;a.set(obj);
 drop=true;assert.equal(await active.receipt(order),false);
 assert.equal(await active.receipt(order),true);
 assert.equal(rev,2);
 assert.equal(await active.save(),true);
 assert.equal(cloud.native,a.get());assert.equal(JSON.parse(cloud.mail).extra,2);
 const copy=structuredClone(cloud);
 const b=fresh();
 offline=true;await assert.rejects(connect);
 assert.equal(await active.save(),false);
 offline=false;
 assert.equal(await connect(),true);
 assert.equal(b.get(),a.get());assert.equal(localStorage.getItem(blade),'opaque-4');
 assert.equal(JSON.parse(localStorage.getItem('duo_sand_mail_v1')).owner,user.key);
 assert.equal(await active.save(),false);
 b.install.restorePending=false;
 assert.equal(await connect(),false);
 localStorage.removeItem(blade);
 assert.equal(await active.save(),true);assert.deepEqual(cloud,copy);
 fresh();localStorage.setItem(blade,'different');
 await assert.rejects(connect);assert.equal(await active.save(),false);
 assert.equal(attempts,2);assert.deepEqual(cloud,copy);
 console.log('PASS cloud initialization, delayed native receipt, lost ACK, reconnect, transfer, empty and divergent records')
}finally{active?.disconnect()}
