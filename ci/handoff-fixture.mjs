import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
process.umask(0o077);
const root=resolve(process.argv[2]);
const host='127.0.0.1',rnd=(n=16)=>randomBytes(n).toString('hex');
const digest=s=>createHash('sha256').update('zhichi-day-v1/'+s).digest('hex');
const dir=await mkdtemp(join(process.cwd(),'temporary-handoff-'));
const tls={cert:await readFile('device.pem'),key:await readFile('device.key')};
await import(join(root,'tests/saves-loopback.cjs'));
const {listen}=await import(join(root,'server/network.mjs'));
const {Members}=await import(join(root,'server/admin/members.mjs'));
const key=rnd(),old=rnd(32);
const seed=[{name:'松果红茶',avatar:3,owner:digest(key)},{name:'山间赤狐',avatar:4,owner:digest(rnd())}];
await writeFile(join(dir,'members-seed.json'),JSON.stringify(seed));
const members=new Members(dir);
const prior=members.auth({key,device:old,repair:true,build:159});
assert(prior?.id&&prior.recover);
const grant=members.invite({user:prior.id,confirm:true,first:false,expectedExpires:0});
assert(grant.ok&&grant.code);
const svc=listen({},{dir,tls,members});
await once(svc.srv,'listening');
assert.equal(svc.srv.address().address,host);
const stream=createInterface({input:process.stdin});
let saves=0,arrivals=0,claims=0;
svc.srv.on('request',(req,res)=>{
 if(req.url==='/v1/saves')res.once('finish',()=>{if(res.statusCode===200)saves++})
});
const check=members.auth.bind(members);
members.auth=m=>{
 const r=check(m);
 if(r?.id===prior.id)r.recover?claims++:arrivals++;
 return r
};
const reply=x=>console.log(JSON.stringify(x));
reply({port:svc.srv.address().port,code:grant.code});
for await(const op of stream){
 if(op==='stop')break;
 if(op==='status')reply({saves,arrivals,claims,retired:!members.device(old)})
}
const done=once(svc.srv,'close');
svc.close();svc.srv.closeAllConnections();await done;
members.close();await rm(dir,{recursive:true,force:true});
