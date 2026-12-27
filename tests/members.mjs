// Synthetic data only. No live network or production identities.
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,readFileSync,renameSync,writeFileSync,statSync,readdirSync,rmSync} from 'node:fs';
import {Members} from '../server/admin/members.mjs';

const dir=mkdtempSync(join(tmpdir(),'zhichi-members-'));
const hex=n=>randomBytes(n).toString('hex');
const a=hex(16),b=hex(16),other=hex(16),ad=hex(32),bd=hex(32),replacement=hex(32);
const owner=k=>createHash('sha256').update('zhichi-day-v1/'+k).digest('hex');
const A={key:a,avatar:19,name:'山林'},B={key:b,avatar:3,name:'湖水'};
const seed=[A,B].map(({key,name,avatar})=>({owner:owner(key),name,avatar}));
const setSeed=s=>writeFileSync(join(dir,'members-seed.json'),JSON.stringify(s));
const start=Date.now;
let db;
try{
 assert.throws(()=>new Members(dir));
 for(const rows of [[seed[0]],[seed[0],seed[0]],[...seed,seed[1]],[{...seed[0],owner:'bad'},seed[1]]]){
  setSeed(rows);assert.throws(()=>new Members(dir));
 }
 setSeed(seed);
 db=new Members(dir);
 const [u,v]=db.users();
 assert.match(u.id,/^[a-f0-9]{12}$/);
 assert.notEqual(u.id,v.id);
 assert(!db.invite({user:u.id,confirm:true}).ok);
 assert.equal(db.auth({...A,key:other}),null);
 assert.equal(db.auth({...A,key:other,device:ad}),null);
 assert.equal(db.auth({...A,device:'zzz'}),null);
 assert.equal(db.auth({...A,device:ad,avatar:20}),null);
 assert.equal(db.auth({...A,device:ad,build:1.5}),null);
 assert.equal(db.check(a,ad),null);
 assert.equal(db.check(a),u.id);
 assert.equal(db.check(other),null);
 assert.deepEqual(db.auth(A),{id:u.id});
 assert.deepEqual(db.auth({...A,device:ad,build:142}),{id:u.id});
 assert.equal(db.check(a,ad),u.id);
 assert.equal(db.check(a),null);
 assert.equal(db.check(a,bd),null);
 assert.equal(db.device(ad),u.id);
 assert.equal(db.device(bd),null);
 assert.equal(db.auth(A),null);
 assert.equal(db.auth({...A,device:bd}),null);
 assert.equal(db.auth({...B,device:ad}),null);
 assert.deepEqual(db.auth({...B,device:bd,repair:1,name:'待授权'}),{id:v.id,recover:B});
 assert.deepEqual(db.auth({...B,device:bd}),{id:v.id});
 const a2={...A,avatar:5,name:'小兔'};
 assert.deepEqual(db.auth({...a2,device:ad,build:143}),{id:u.id});
 for(const m of [{device:ad},{device:ad,key:other,name:'新用户',avatar:1},{...A,device:ad,repair:1}]){
  assert.deepEqual(db.auth(m),{id:u.id,recover:a2});
 }
 assert.equal(db.auth({...B,device:ad,repair:true}),null);
 assert.equal(db.users()[0].name,a2.name);
 assert.equal(db.users()[0].build,143);
 assert.equal(db.users()[0].device,true);
 const game={game:'双刃战士',label:'第 4 关',at:Date.now()-30};
 assert(db.touch(u.id,[{...game,extra:a}]));
 assert(db.touch(u.id));
 assert(!db.touch(u.id,[{game:{},label:'x'}]));
 assert.deepEqual(db.users()[0].saves,[game]);
 const native={coins:1300,items:[4,3,2],tickets:1,passed:95,at:Date.now()-3};
 const recovery={coins:5200,items:[0,2,3],tickets:0,passed:0,at:Date.now()-3};
 assert(db.inventory(u.id,{native:{...native,extra:b}}));
 assert(db.inventory(u.id,{native:null,recovery}));
 for(const bad of [{coins:-4},{coins:10000000},{coins:3.5},{tickets:-1},{passed:2501},{items:[3,2]},{items:[1,'2',3]},{items:[3,100000,0]},{at:'x'}]){
  assert(!db.inventory(u.id,{native:{...native,...bad}}));
 }
 assert(!db.inventory(u.id,{native:recovery,recovery:native}));
 assert.deepEqual(db.users()[0].native,native);
 assert.deepEqual(db.users()[0].recovery,recovery);
 const body={confirm:true,user:u.id,request:hex(16),target:'native',coins:99999,items:[4,99,1],tickets:99};
 for(const bad of [{confirm:false},{user:'0'},{request:1},{coins:100000},{items:[1,2]},{items:[1,2,100]},{tickets:100},
   {coins:0,items:[0,0,0],tickets:0},{target:'other'},{target:'recovery'}])assert(!db.grant({...body,...bad}).ok);
 const second=new Members(dir);
 const g=db.grant(body);
 assert.deepEqual(second.grant(body),{...g,duplicate:true});
 second.close();
 assert(g.ok);
 assert.match(g.id,/^[a-f0-9]{32}$/);
 assert.deepEqual(db.grant(body),{...g,duplicate:true});
 assert(!db.grant({...body,user:v.id}).ok);
 assert(!db.grant({...body,coins:123}).ok);
 assert(!db.grant({...body,items:[1,2,3]}).ok);
 assert.deepEqual(db.pending(u.id),[{id:g.id,target:'native',coins:body.coins,items:body.items,tickets:body.tickets}]);
 assert.deepEqual(db.pending(v.id),[]);
 assert(!db.claim(v.id,g.id));
 assert(db.claim(u.id,g.id));
 const claimed=db.users()[0].grants[0].claimed;
 assert(claimed);
 const wall=Date.now();
 Date.now=()=>wall+1000;
 assert(db.claim(u.id,g.id));
 assert.equal(db.users()[0].grants[0].claimed,claimed);
 assert(db.grant(body).duplicate);
 assert.deepEqual(db.pending(u.id),[]);
 for(let i=0;i<9;i++)assert(db.grant({...body,target:'recovery',tickets:0,request:hex(16)}).ok);
 const g2=db.grant({...body,request:hex(16)});
 assert(db.pending(u.id).some(o=>o.id===g2.id));
 assert.equal(db.pending(u.id).length,8);
 const pair=()=>db.invite({user:u.id,confirm:true});
 assert(!db.invite({user:u.id}).ok);
 const expired=pair();
 Date.now=()=>expired.expires;
 assert.equal(db.auth({device:replacement,invite:expired.code}),null);
 const stale=pair(),invite=pair();
 assert.match(invite.code,/^[A-Z0-9]{12}$/);
 assert.equal(invite.expires-Date.now(),600000);
 assert.equal(db.auth({device:replacement,invite:stale.code}),null);
 assert.equal(db.auth({device:bd,invite:invite.code}),null);
 assert.equal(db.auth({device:replacement,key:b,invite:invite.code}),null);
 assert.equal(db.auth({device:ad,invite:invite.code}),null);
 assert.equal(db.device(ad),u.id);
 assert.equal(db.device(bd),v.id);
 const secrets=[a,b,other,ad,bd,replacement,invite.code,stale.code];
 const publicText=JSON.stringify(db.users());
 for(const s of [...secrets,owner(a),owner(b),body.request])assert(!publicText.includes(s));
 for(const file of readdirSync(dir)){
  if(file==='members-seed.json')continue;
  const path=join(dir,file);
  assert.equal(statSync(path).mode&0o077,0);
  const contents=readFileSync(path);
  for(const s of secrets)assert(!contents.includes(s));
 }
 db.close();db=new Members(dir);
 const code=invite.code.toLowerCase().replace(/(.{4})(.{4})/,'$1-$2 ');
 assert.deepEqual(db.auth({device:replacement,key:other,invite:code}),{id:u.id,recover:a2});
 assert.equal(db.auth({device:hex(32),invite:code}),null);
 assert.equal(db.auth({...A,device:ad}),null);
 assert.equal(db.auth({...A,device:ad,repair:true}),null);
 assert.equal(db.device(ad),null);
 assert.equal(db.check(a,ad),null);
 assert.equal(db.check(a,replacement),u.id);
 assert.equal(db.check(a),null);
 assert.equal(db.auth({device:ad,invite:db.invite({user:v.id,confirm:true}).code}),null);
 db.close();db=new Members(dir);
 assert.deepEqual(db.auth({device:replacement,key:other}),{id:u.id,recover:a2});
 assert.equal(db.check(b,bd),v.id);
 assert.equal(db.grant(body).id,g.id);
 assert.equal(db.users()[0].grants.length,11);
 assert.deepEqual(db.users()[0].native,native);
 assert.deepEqual(db.users()[0].saves,[game]);
 db.close();db=null;
 setSeed([seed[0],{...seed[1],owner:owner(other)}]);
 assert.throws(()=>new Members(dir));
 setSeed(seed);
 for(const f of ['members.key','members.sqlite']){
  const src=join(dir,f),bak=src+'.backup';
  renameSync(src,bak);
  assert.throws(()=>new Members(dir));
  renameSync(bak,src);
 }
 writeFileSync(join(dir,'members.key'),randomBytes(32));
 assert.throws(()=>new Members(dir));
 console.log('Members: two-owner allowlist, registration, recovery, rotation, revocation, WAL privacy, profiles, snapshots, grants, restart and key mismatch passed');
}finally{
 Date.now=start;
 db?.close();
 rmSync(dir,{recursive:true,force:true});
}
