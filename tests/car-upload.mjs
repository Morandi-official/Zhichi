import './saves-loopback.cjs';
import {listen} from '../server/network.mjs';
import {carPerformance} from '../server/car-performance.mjs';
import {metrics,carMetrics} from '../server/admin/metrics.mjs';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {promises as fs} from 'node:fs';
import {request} from 'node:https';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const dir=await fs.mkdtemp(join(tmpdir(),'car-check-'));
const cert=execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','1','-keyout',join(dir,'key'),'-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'],{stdio:['ignore','pipe','pipe']});
const a=randomBytes(32).toString('hex'),b=randomBytes(32).toString('hex');
const members={device:k=>k===a?'one':k===b?'two':null,check:()=>null};
const svc=listen({},{tls:{key:await fs.readFile(join(dir,'key')),cert},dir,members});
await once(svc.srv,'listening');
const {address,port}=svc.srv.address();assert.equal(address,'127.0.0.1');
const send=async(body,expected=200,key=a,extra={})=>{
 const payload=Buffer.from(JSON.stringify(body));
 const r=request({method:'POST',host:address,port,path:'/v1/car-performance',ca:cert,agent:false,headers:{
  'Content-Type':'application/json','Content-Length':payload.length,'X-Zhichi-Install':key,...extra}});
 const reply=once(r,'response');r.end(payload);const [response]=await reply;
 let data='';for await(const text of response)data+=text;
 assert.equal(response.statusCode,expected);
 assert.equal(response.headers['cache-control'],'no-store');
 assert.deepEqual(JSON.parse(data),{ok:expected===200});
};
const start={span:500,cold:1,screen:3,start:500,orient:2,hz10:1200};
const sample={span:15000,screen:3,frames:400,samples:20,touch95:131,queue95:8,ui95:5,gpu95:4,fps10:267,active10:535,activeMs:4000,activeFrames:214};
const valid={build:162,v:1,batch:1,entries:[start,sample]};
try{
 await send(valid,403,'unknown');await send(valid,403,a,{Origin:'https://example.invalid'});
 await send({...valid,extra:'x'.repeat(9000)},413);
 for(const data of [{url:'unused'},{queue95:-1},{gpu95:34.3},{ui95:120001},{active10:5800},{samples:0,touch50:17},{frameMax:-1},{orient:3},{age:150000},{screen:'3'},{span:1.5},{frames:0,fps10:232}]){
  await send({...valid,entries:[start,{...sample,...data}]},400)
 }
 await send({...valid,entries:[]},400);
 await send({...valid,entries:Array(9).fill(sample)},400);
 await send({...valid,device:a},400);
 await send(valid);await send(valid);
 await send({...valid,batch:2,entries:[{failure:2,span:12000}]});
 await send({...valid,entries:[{span:55,screen:1,cold:0,loader:55}]},200,b);
 const root=join(dir,'performance','car');
 const name=(await fs.readdir(root))[0];const file=join(root,name);
 assert.equal((await fs.lstat(file)).mode&511,384);
 const raw=await fs.readFile(file,'utf8');
 assert(!raw.includes(a)&&!raw.includes(b)&&!raw.includes('batch')&&!raw.includes('unused'));
 assert.equal(raw.trim().split('\n').length,4);
 const list=await carMetrics(dir);
 assert.equal(list.length,4);
 assert(list.some(m=>m.start===500));assert(list.some(m=>m.loader===55));
 assert(list.some(m=>m.touch95===131&&m.ui95===5&&m.gpu95===4&&m.queue95===8&&m.active10===535));assert(list.some(m=>m.failure===2));
 assert.deepEqual(await metrics(dir),[]);
 console.log('PASS authenticated loopback, numeric allowlist, launch and frame/touch rows, retries deduplicated, no identifiers or drift into paired logs');
 for(let i=0;i<14;i++)await send(valid,200,b);
 for(let i=0;i<15;i++)await send(valid,200,b);
 await send(valid,429,b);
 const fresh=carPerformance(dir,members);
 await fresh.reap(Date.now()+7*86400000);
 assert.equal((await fs.readdir(root)).length,0);
 console.log('PASS bounded intake and 7 UTC-day expiry');
}finally{
 const done=once(svc.srv,'close');svc.close();svc.srv.closeAllConnections();await done;
 await fs.rm(dir,{recursive:true,force:true});
}
