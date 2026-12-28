import '../saves-loopback.cjs';
import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]);
const {listen}=await import(join(root,'server/network.mjs'));
const {Members}=await import(join(root,'server/admin/members.mjs'));
const {catalog}=await import(join(root,'web/catalog.js'));
process.umask(0o077);
const host='127.0.0.1',hex=(n=16)=>randomBytes(n).toString('hex');
const digest=s=>createHash('sha256').update(s).digest('hex');
const dir=await mkdtemp(join(tmpdir(),'member-browser-'));
const path=join(dir,'test.key');
const cert=execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
 '-nodes','-days','1','-keyout',path,'-subj','/CN='+host,'-addext','subjectAltName=IP:'+host],{stdio:['ignore','pipe','pipe']});
const tls={cert,key:await readFile(path)};
const seed=['验收甲','验收乙'].map((name,i)=>({name,avatar:1+i,owner:digest('zhichi-day-v1/'+hex())}));
await writeFile(join(dir,'members-seed.json'),JSON.stringify(seed));
const members=new Members(dir);
const svc=listen(catalog,{dir,tls,members});
await once(svc.srv,'listening');
assert.equal(svc.srv.address().address,host);
const reply=x=>console.log(JSON.stringify(x));
reply({port:svc.srv.address().port});
for await(const m of createInterface({input:process.stdin})){
 if(m==='stop')break;
 const a=members.users().find(x=>x.name===m);
 assert(a,'missing fixture');
 const r=members.invite({user:a.id,confirm:true,first:!a.device,expectedExpires:a.inviteExpires});
 assert(r.ok);
 reply({code:r.code})
}
const p=once(svc.srv,'close');svc.close();svc.srv.closeAllConnections();await p;
members.close();await rm(dir,{recursive:true,force:true});
