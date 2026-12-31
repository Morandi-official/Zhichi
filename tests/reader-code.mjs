import './saves-loopback.cjs';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,createHash} from 'node:crypto';
import {request} from 'node:https';
import {once} from 'node:events';
import {Members} from '../server/admin/members.mjs';
import {listen} from '../server/network.mjs';
import {readerCodes} from '../server/reader-code.mjs';
import {catalog} from '../web/catalog.js';
const root=mkdtempSync(join(tmpdir(),'code-test-'));
const tls={key:readFileSync('tls/test.key'),cert:readFileSync('tls/test.crt')};
const hex=n=>randomBytes(n).toString('hex');
const keys=[hex(16),hex(16)],devices=[hex(32),hex(32)];
const seed=keys.map((key,i)=>({owner:createHash('sha256').update('zhichi-day-v1/'+key).digest('hex'),avatar:3+i,name:'fixture '+i}));
const file=join(root,'fixture.json');
const rows=seed.map(({owner},i)=>({owner,code:Array(4).fill(String(2+i).repeat(4)).join('-')}));
let svc,members;
function post(i,key=keys[i],device=devices[i],more={},headers={},path='/v1/reader-code'){
 const body=JSON.stringify({key,...more});
 return new Promise((resolve,reject)=>{
  const r=request({host:'127.0.0.1',port:svc.srv.address().port,path,method:'POST',ca:tls.cert,
   headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),'X-Zhichi-Install':device,...headers}},res=>{
    let text='';res.on('data',b=>text+=b).on('end',()=>{
     assert.match(res.headers['cache-control'],/no-store/);
     if(res.statusCode!==200)assert.equal(text,'');
     resolve(res.statusCode===200?JSON.parse(text):res.statusCode);
    });
   });
  r.on('error',reject);r.end(body);
 });
}
try{
 writeFileSync(join(root,'members-seed.json'),JSON.stringify(seed));
 members=new Members(root);
 assert.equal(readerCodes(file),null);
 for(const bad of [[],[rows[0]],[rows[0],rows[0]],[rows[0],{...rows[1],code:rows[0].code}],[rows[0],{...rows[1],code:null}]]){
  writeFileSync(file,JSON.stringify(bad));assert.equal(readerCodes(file),null);
 }
 writeFileSync(file,JSON.stringify(rows));
 let lookup=readerCodes(file);
 svc=listen(catalog,{tls,dir:root,members,readerCodes:k=>lookup?.(k)});
 await once(svc.srv,'listening');
 assert.equal(await post(0),403);
 for(const i of [0,1]){
  assert.ok(members.auth({key:keys[i],device:devices[i],repair:true}));
  assert.deepEqual(await post(i),{user:i?'读者二':'读者一',code:rows[i].code});
  assert.equal(await post(i,keys[1-i]),403);
  assert.equal(await post(i,keys[i],''),403);
  assert.equal(await post(i,hex(16)),403);
  assert.equal(await post(i,keys[i],devices[i],{index:1-i}),400);
  assert.equal(await post(i,keys[i],devices[i],{},{Origin:'https://example.org'}),403);
 }
 const id=members.check(keys[0],devices[0]),next=hex(32);
 const ticket=members.invite({user:id,confirm:true});
 assert.equal(members.auth({invite:ticket.code,device:next}).id,id);
 assert.equal(await post(0),403);
 assert.equal((await post(0,keys[0],next)).code,rows[0].code);
 lookup=null;
 assert.equal(await post(1),503);
 console.log('PASS personal reader codes: two accounts, strict shape, revoked devices, cross-reader denial, no-store and fail-closed');
}finally{
 if(svc){const close=once(svc.srv,'close');svc.close();svc.srv.closeAllConnections();await close}
 members?.close();rmSync(root,{recursive:true,force:true});
}
