// Synthetic accounts and temporary databases only. The single TLS listener
// and all clients stay on loopback; the WAN and all real devices stay unused.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,readdirSync,rmSync,renameSync,statSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer,request} from 'node:https';
import {once} from 'node:events';
import {Members} from '../server/admin/members.mjs';
import {Saves} from '../server/admin/saves.mjs';
const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
const dir=mkdtempSync(join(tmpdir(),'zhichi-saves-'));
const hex=n=>randomBytes(n).toString('hex');
const origin='https://appassets.androidplatform.net';
const user=()=>({key:hex(16),device:hex(32)});
const json=JSON.stringify;
const a=user(),b=user(),stranger=user();
const reading={...a,op:'read'};
const writing=(base,patch,who=a)=>({...who,op:'write',base,patch});
const datafile=join(dir,'saves.sqlite'),keyfile=join(dir,'saves.key');
const album=v=>json({album:json(v)});
const unity=v=>Buffer.from(json({sand:v})).toString('base64');
const seed=[a,b].map(({key},i)=>({owner:createHash('sha256').update('zhichi-day-v1/'+key).digest('hex'),avatar:i,name:'fixture'+i}));
let members,saves,other,server;
const active=[];
function mock(value,{headers={},encrypted=true,url='/v1/saves',method='POST',between,service=saves}={}){
 const buf=Buffer.from(typeof value==='string'||Buffer.isBuffer(value)?value:json(value));
 const req={
  url,method,socket:{encrypted},complete:true,
  headers:{origin,'content-length':String(buf.length),'content-type':'text/plain;charset=UTF-8',...headers},
  async *[Symbol.asyncIterator](){
   yield buf.subarray(0,2);
   if(between)await between();
   yield buf.subarray(2);
  }
 };
 let data;
 const out={
  headers:{},statusCode:200,
  setHeader(k,v){this.headers[k]=v},
  end(v){data=JSON.parse(v)}
 };
 return service.receive(req,out).then(()=>({code:out.statusCode,data,headers:out.headers}))
}
async function check(value,status=200,opts){
 const {code,data,headers}=await mock(value,opts);
 assert.equal(code,status,'expected '+status+' got '+code+' '+(data?.error||''));
 assert.equal(data.ok,status===200);
 assert.equal(headers['Cache-Control'],'no-store');
 assert.equal(headers.Vary,'Origin');
 return data
}
try{
 writeFileSync(join(dir,'members-seed.json'),json(seed));
 members=new Members(dir);
 saves=new Saves(dir,members);
 assert.equal(statSync(keyfile).mode&0o777,0o600);
 assert.equal(statSync(datafile).mode&0o777,0o600);
 assert.equal(statSync(keyfile).size,32);
 await check(reading,403);
 const auth=members.auth({...a,avatar:1,name:'first',build:143});
 members.auth({...b,avatar:0,name:'second',build:143});
 const empty={ok:true,rev:0,at:0,data:{}};
 assert.deepEqual(await check(reading),empty);
 assert.deepEqual(await check({...reading,head:true}),{ok:true,rev:0,at:0});
 assert.deepEqual(await check({...reading,...b}),empty);
 for(const fields of [stranger,{device:undefined},{device:''},{device:b.device},{key:undefined},{key:b.key},{key:hex(16)}]){
  await check({...reading,...fields},403);
  await check({...writing(0,{ice:'wrong-account'}),...fields},403)
 }
 await check({...reading,owner:auth.id},400);
 await check({...reading,op:'remove'},400);
 await check({...reading,head:1},400);
 await check(reading,404,{method:'GET'});
 await check(reading,404,{url:'/v1/other'});
 await check(reading,403,{encrypted:false});
 for(const h of ['https://invalid.example',null,undefined]){
  const result=await mock(reading,{headers:{origin:h}});
  assert.equal(result.code,403);
  assert.equal(result.headers['Access-Control-Allow-Origin'],undefined)
 }
 for(const h of [{'content-encoding':'gzip'},{'transfer-encoding':'chunked'},{'content-type':'application/json'}])await check(reading,415,{headers:h});
 for(const n of [undefined,'0','-1','4','7',String(6*1024*1024+1)])await check(reading,413,{headers:{'content-length':n}});
 await check('{bad',400);
 await check(Buffer.from([0xff,0xff]),400);
 for(const v of [null,'',{},[],{other:'1'},{blade:' '},{blade:'{}'},{ice:'[ ]'},{ice:'null'},
  {blade:null},{slime:'undefined'},{papa1:'""'},{ledger:'{}'},{life:'{"games":{},"badges":[],"xp":0}'},
  {air:'{"data":{}}'},{rabbit:'{"data":[]}'},{world:album({})},{native:'%%'},{native:unity({})},
  {native:Buffer.from('{}').toString('base64')},{mail:'{}'},{legacy:'{"granted":false}'},
  {passes:'{"count":0}'},{passes:json({count:1,owner:a.key})}]){
  await check(writing(0,v),400)
 }
 await check(writing(-1,{ice:'sample'}),400);
 assert.deepEqual(await check(reading),empty);
 console.log('PASS enrollment and identity, origin, limits, invalid data and empty saves');

 const first=hex(16),receipt='zhichiMail_'+first;
 const wallet={coins:5200,items:[0,1,2],passed:20,tickets:5,at:Date.now()};
 const mail={extra:5,receipts:{[first]:5},native:wallet};
 const stage={gold:5200,playedLevelIds:[10,20,30],guideRecord:{zhichiWalletV2:1,zhichiLevelPassV1:1,[receipt]:1}};
 const opaque='record-'+hex(32);
 const all={
  blade:json({levels_unlocked:4}),blade2:'legacy-'+opaque,ice:opaque,box:'record',slime:'sim',
  papa1:opaque,papa2:opaque,papa3:opaque,drift:json({data:[1]}),air:json({data:{n:2}}),
  rabbit:json({data:{score:1}}),life:json({xp:17}),native:unity(stage),world:album({won:[1,3],coins:400,mail:[first]}),
  ledger:album({shared:1,gifts:['001']}),mail:json(mail),legacy:json({granted:true}),passes:json({count:5})
 };
 const one=await check(writing(0,all));
 assert.equal(one.rev,1);
 assert(one.at>0);
 assert.deepEqual(one,await check(writing(1,all)));
 assert.deepEqual(await check({...reading,head:true}),one);
 assert.deepEqual(await check(reading),{...one,data:all});
 assert.deepEqual(await check({...reading,...b}),empty);
 await check(writing(0,{ice:'stale'}),409);
 for(const patch of [
  {blade:json({levels_unlocked:2})},
  {world:album({won:[1,2],coins:600,mail:[first]})},
  {world:album({coins:450})},{ledger:album({shared:1,gifts:[]})},{passes:json({count:2})},
  {mail:json({...mail,extra:4})},{mail:json({...mail,receipts:{}})},
  {mail:json({...mail,native:null})},{mail:json({...mail,native:{...wallet,passed:10}})},
  {native:unity({...stage,playedLevelIds:[1]})},{native:unity({...stage,guideRecord:{[receipt]:1}})},
  {native:unity({...stage,guideRecord:{zhichiLevelPassV1:1}})}
 ]){
  await check(writing(1,{box:'must-not-commit',...patch}),422)
 }
 assert.deepEqual(await check(reading),{...one,data:all});
 const nextMail={...mail,receipts:{...mail.receipts,[hex(16)]:0}};
 await check(writing(1,{box:'deferred',mail:json(nextMail)}),503);
 assert.deepEqual(await check(reading),{...one,data:all});
 const second=await check(writing(1,{
  native:unity({...stage,gold:0,playedLevelIds:[10,20,30,40]}),
  mail:json({...mail,native:{...wallet,coins:0,tickets:0,items:[0,0,0]}}),
  world:album({won:[1,2,3],coins:0,mail:[first]})
 }));
 assert.equal(second.rev,2);
 assert(second.at>one.at);
 assert.equal((await check(reading)).data.blade,all.blade);
 other=new Saves(dir,members);
 const replies=await Promise.all([mock(writing(2,{ice:'first'})),mock(writing(2,{ice:'second'}),{service:other})]);
 assert.deepEqual(replies.map(x=>x.code).sort(),[200,409]);
 other.close();other=null;
 await check(writing(0,{box:'private2'},b));
 console.log('PASS all 18 fields, sparse atomic merge, stale writes, monotonic awards and concurrent CAS');

 // A non-empty, newly initialized Flash file is also a rollback.
 function blade(available){
  const b=Buffer.concat([Buffer.from([0,191,0,0,0,0]),Buffer.from('TCSO'),
    Buffer.from([0,4,0,0,0,0,0,15]),Buffer.from('so_doubleedged1'),
    Buffer.from([0,0,0,3,31]),Buffer.from('levels_unlocked'),Buffer.from([9,25,1]),
    Buffer.from(Array.from({length:12},(_,i)=>[4,Number(available.includes(i+1))]).flat()),Buffer.from([0])]);
  b.writeUInt32BE(b.length-6,2);
  return b.toString('base64')
 }
 const fourth=blade([1,2,3,4]);
 await check(writing(3,{blade:fourth}));
 for(const back of [blade([1]),blade([1,2,3,5]),fourth.slice(0,-12),'bad-slot',json({levels_unlocked:[1,0,0,0,0,0,0,0,0,0,0,0]})])
  await check(writing(4,{blade:back}),422);
 assert.equal((await check(reading)).data.blade,fourth);
 await check(writing(4,{blade:blade([1,2,3,4,5])}));
 console.log('PASS Blade TCSO flags, unexpected slot, missing middle level and new first-level rollback');
 let rev=5;
 for(let i=0;i<14;i++)rev=(await check(writing(rev,{ice:'round-'+i}))).rev;
 const raw=new DatabaseSync(datafile,{readOnly:true});
 active.push(raw);
 assert.equal(raw.prepare('PRAGMA journal_mode').get().journal_mode,'wal');
 const rows=raw.prepare('SELECT rev FROM versions WHERE user=? ORDER BY rev DESC').all(auth.id);
 assert.deepEqual(rows.map(r=>r.rev),Array.from({length:10},(_,i)=>rev-i));
 assert.equal(raw.prepare('SELECT count(*) AS n FROM versions').get().n,11);
 active.pop().close();
 for(const f of readdirSync(dir).filter(f=>f.startsWith('saves.sqlite'))){
  const bytes=readFileSync(join(dir,f));
  for(const value of [opaque,first,a.key,a.device])assert(!bytes.includes(value))
 }
 saves.close();saves=new Saves(dir,members);
 assert.equal((await check(reading)).rev,rev);
 const code=members.invite({user:auth.id,confirm:true}).code;
 const device=hex(32);
 await check(writing(rev,{ice:'retired'}),403,{between(){
   assert.equal(members.auth({invite:code,device})?.id,auth.id)
 }});
 await check(reading,403);
 const newer={key:a.key,device};
 const current=await check({...reading,...newer});
 assert.equal(current.rev,rev);
 assert.equal(current.data.ice,'round-13');
 assert.deepEqual((await check({...reading,...b})).data,{box:'private2'});
 const pad='x'.repeat(1024*1024-Buffer.byteLength(json({sand:{...stage,text:''}})));
 await check(writing(rev,{native:unity({...stage,text:pad+'y'})},newer),413);
 const full=await check(writing(rev,{native:unity({...stage,text:pad,playedLevelIds:[1,2,3,4]})},newer));
 assert.equal(full.rev,rev+1);
 rev=full.rev;
 console.log('PASS per-account history, encrypted WAL, restart, handover mid-upload, Unity 1 MiB limit');

 // Test a real HTTPS request without any DNS or remote host.
 const key=join(dir,'tls.key'),crt=join(dir,'tls.pem');
 execFileSync('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',crt],{stdio:'ignore'});
 server=createServer({key:readFileSync(key),cert:readFileSync(crt)},(req,res)=>saves.receive(req,res));
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 async function post(body){
  return new Promise((resolve,reject)=>{
   const bytes=Buffer.from(json(body));
   const req=request({host:'127.0.0.1',port:server.address().port,path:'/v1/saves',method:'POST',agent:false,
    ca:readFileSync(crt),headers:{Origin:origin,'Content-Type':'text/plain','Content-Length':bytes.length}},res=>{
    let s='';
    res.on('data',b=>{s+=b});
    res.on('end',()=>resolve([res.statusCode,res.headers['access-control-allow-origin'],JSON.parse(s)]))
   });
   req.on('error',reject);
   req.end(bytes)
  })
 }
 assert.deepEqual(await post({...reading,...newer,head:true}),[200,origin,{ok:true,rev,at:full.at}]);
 assert.equal((await post({...reading,...stranger}))[0],403);
 assert.equal((await post(writing(rev,{box:'secure-write'},newer)))[0],200);
 assert.equal((await post({...reading,...newer}))[2].data.box,'secure-write');
 server.close();server=null;
 saves.close();saves=null;
 const secret=readFileSync(keyfile);
 writeFileSync(keyfile,randomBytes(32));
 assert.throws(()=>new Saves(dir,members));
 writeFileSync(keyfile,secret);
 renameSync(keyfile,keyfile+'.moved');
 assert.throws(()=>new Saves(dir,members));
 symlinkSync(keyfile+'.moved',keyfile);
 assert.throws(()=>new Saves(dir,members));
 rmSync(keyfile);renameSync(keyfile+'.moved',keyfile);
 renameSync(datafile,datafile+'.moved');
 assert.throws(()=>new Saves(dir,members));
 renameSync(datafile+'.moved',datafile);
 saves=new Saves(dir,members);
 assert.equal((await check({...reading,...newer})).data.box,'secure-write');
 console.log('PASS local HTTPS, CORS, restart, missing or mismatched secrets and database');
}finally{
 server?.close();
 for(const db of active)db.close();
 other?.close();saves?.close();members?.close();
 rmSync(dir,{recursive:true,force:true})
}
