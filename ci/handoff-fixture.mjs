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
import {createServer} from 'node:http';
// Keep the original member and device checks. Only the cloud disk is a fake.
// All contents and credentials are generated on the runner and remain in memory.
const station={owner:3,mounts:['local','mobile','quark'].map((id,i)=>({
 id,label:'QA'+i,folder:'/test/'+id,tag:rnd(6)
}))};
const token=rnd(),pass=rnd(8),files=new Map();
let gets=0,puts=0,removed=0;
const disk=createServer(async(req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');
 const reply=(data,code=200)=>res.end(JSON.stringify({code,data}));
 const buf=[];
 for await(const c of req)buf.push(c);
 const raw=Buffer.concat(buf);
 if(u.pathname==='/api/auth/login'){
  const b=JSON.parse(raw);
  if(b.username!=='offline'||b.password!==pass)return reply(null,401);
  return reply({token})
 }
 if(u.pathname.startsWith('/p/')){
  const name=decodeURIComponent(u.pathname.slice(2));
  const file=files.get(name);
  assert(file&&u.searchParams.get('sign')===file.sign&&!req.headers.authorization);
  gets++;return res.end(file.data)
 }
 assert.equal(req.headers.authorization,token);
 if(u.pathname==='/api/me')return reply({id:3,role:2,base_path:'/',disabled:false});
 if(u.pathname==='/api/fs/put'){
  const path=decodeURIComponent(req.headers['file-path']);
  assert(path.startsWith('/test/local/OT1-'+station.mounts[0].tag+'-'));
  assert.equal(+req.headers['content-length'],raw.length);
  assert(raw.length>0&&!files.has(path));
  files.set(path,{name:path.split('/').pop(),size:raw.length,sign:rnd(),is_dir:false,data:raw});
  puts++;
  return reply(null)
 }
 const b=JSON.parse(raw);
 if(u.pathname==='/api/fs/list'){
  const content=[...files.values()].filter(f=>files.has(b.path+'/'+f.name)).map(({data,...entry})=>entry);
  return reply({content,total:content.length})
 }
 assert.equal(u.pathname,'/api/fs/remove');
 assert.equal(b.names.length,1);
 assert(files.delete(b.dir+'/'+b.names[0]));
 removed++;
 reply(null)
});
disk.listen(0,host);
await once(disk,'listening');
const openlist='http://127.0.0.1:'+disk.address().port;
const svc=listen({},{dir,tls,members,station,openlist});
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
reply({port:svc.srv.address().port,pass,code:grant.code});
for await(const op of stream){
 if(op==='stop')break;
 if(op==='status')reply({puts,gets,removed,remaining:files.size,saves,arrivals,claims,retired:!members.device(old)})
}
const done=once(svc.srv,'close');
svc.close();svc.srv.closeAllConnections();await done;
disk.close();disk.closeAllConnections();members.close();await rm(dir,{recursive:true,force:true});
