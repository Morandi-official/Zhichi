import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,writeFile,readFile,readdir,rm} from 'node:fs/promises';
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
const folders=new Set(['/','/vault','/test',...station.mounts.map(s=>s.folder)]);
const parcel=Buffer.from('ChromiumOpenList\n'.repeat(126000)+'Android\n');
const report=Buffer.from('aurora-pocket\n');
const local='/test/local/OT1-'+station.mounts[0].tag+'-';
const drive={preview:0,upload:0,rename:0,mkdir:0,download:0,move:0,share:0,keep:0};
let gets=0,puts=0,removed=0,started=false;
function entry(path,data){
 assert(!files.has(path)&&!folders.has(path));
 files.set(path,{name:path.split('/').pop(),size:data.length,sign:rnd(),is_dir:false,data})
}
entry('/vault/note.txt',report);
function status(){
 const stored=path=>files.get(path)?.data.equals(parcel)===true;
 return {puts,gets,removed,remaining:[...files.keys()].filter(k=>k.startsWith('/test/')).length,
  drive,valid:started&&folders.has('/vault/archive')&&stored('/vault/archive/atlas.txt')&&
   stored('/vault/atlas.txt')&&files.get('/vault/note.txt')?.data.equals(report)===true&&files.size===3}
}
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
  if(name.startsWith(local))gets++;
  else if(name==='/vault/note.txt')drive.preview++;
  else if(name==='/vault/atlas.txt')drive.download++;
  else assert.equal(name,'/vault/archive/atlas.txt');
  res.setHeader('Content-Length',file.size);
  return res.end(file.data)
 }
 assert.equal(req.headers.authorization,token);
 if(u.pathname==='/api/me')return reply({id:3,role:2,base_path:'/',disabled:false});
 if(u.pathname==='/api/fs/put'){
  const path=decodeURIComponent(req.headers['file-path']);
  assert.equal(+req.headers['content-length'],raw.length);
  assert(raw.length>0&&!files.has(path));
  if(path.startsWith(local)){
   if(started){
    assert(raw.equals(parcel)&&path.endsWith('-f-'+Buffer.from('atlas.txt').toString('base64url')+'.bin'));
    drive.share++
   }
   puts++
  }else{
   assert(started&&raw.equals(parcel));
   if(path==='/vault/parcel.txt')drive.upload++;
   else{assert.equal(path,'/vault/atlas.txt');drive.keep++}
  }
  entry(path,raw);
  return reply(null)
 }
 const b=JSON.parse(raw);
 if(u.pathname==='/api/fs/list'){
  assert(folders.has(b.path));
  if(!started&&b.path==='/vault'){
   assert(puts===2&&gets===2&&removed===2&&files.size===1);
   started=true
  }
  const child=p=>p!=='/'&&(p.slice(0,p.lastIndexOf('/'))||'/')===b.path;
  const content=[...[...folders].filter(child).map(p=>({name:p.split('/').pop(),is_dir:true,size:0})),
   ...[...files].filter(([p])=>child(p)).map(([, {data,...row}])=>row)];
  const page=b.page||1,n=b.per_page||100;
  return reply({content:content.slice((page-1)*n,page*n).map(row=>({...row,modified:'2025-01-02T03:04:05Z'})),total:content.length})
 }
 if(u.pathname==='/api/fs/mkdir'){
  assert.equal(b.path,'/vault/archive');
  assert(!folders.has(b.path));
  folders.add(b.path);drive.mkdir++;return reply(null)
 }
 if(u.pathname==='/api/fs/rename'){
  assert.equal(b.path,'/vault/parcel.txt');assert.equal(b.name,'atlas.txt');
  entry('/vault/atlas.txt',files.get(b.path).data);
  assert(files.delete(b.path));drive.rename++;return reply(null)
 }
 if(u.pathname==='/api/fs/move'){
  assert.equal(b.src_dir,'/vault');assert.equal(b.dst_dir,'/vault/archive');
  assert.deepEqual(b.names,['atlas.txt']);
  entry('/vault/archive/atlas.txt',files.get('/vault/atlas.txt').data);
  assert(files.delete('/vault/atlas.txt'));drive.move++;return reply(null)
 }
 assert.equal(u.pathname,'/api/fs/remove');
 assert.equal(b.names.length,1);
 const path=b.dir+'/'+b.names[0];
 assert(path.startsWith(local)&&files.delete(path));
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
// Inspect only counters and persisted numeric rows in the disposable dir.
// Do not intercept request bodies or log any install/session values.
const car={requests:0,bad:0,accepted:0};
svc.srv.on('request',(req,res)=>{
 if(req.method!=='POST'||req.url!=='/v1/car-performance')return;
 car.requests++;
 const member=members.device(req.headers['x-zhichi-install'])===prior.id;
 res.once('finish',()=>{
  if(res.statusCode!==200||!member)car.bad++;
  else car.accepted++
 })
});
async function carCounts(){
 const counts={...car,starts:0,loaders:0,frames:0,fps:0,active:0,latencies:0};
 if(!car.accepted)return counts;
 const folder=join(dir,'performance','car');
 for(const name of await readdir(folder)){
  if(!/^\d{4}-\d\d-\d\d\.jsonl$/.test(name))continue;
  const text=await readFile(join(folder,name),'utf8');
  for(const line of text.split('\n').slice(0,-1)){
   const row=JSON.parse(line),m=row.metrics;
   assert.deepEqual(Object.keys(row).sort(),['at','build','metrics']);
   assert(Number.isSafeInteger(row.build)&&row.build>=162);
   assert(Object.values(m).every(Number.isSafeInteger));
   if(m.loader>0)counts.loaders++;
   if(m.screen!==3)continue;
   if(m.start>0)counts.starts++;
   if(m.frames>0)counts.frames+=m.frames;
   if(m.frames>0&&m.span>0&&m.fps10>0)counts.fps++;
   if(m.activeMs>0&&m.active10>0)counts.active++;
   if(m.samples>0&&m.touch95>=0&&m.touchMax>=m.touch95)counts.latencies+=m.samples;
  }
 }
 return counts
}
const reply=x=>console.log(JSON.stringify(x));
reply({port:svc.srv.address().port,pass,code:grant.code});
for await(const op of stream){
 if(op==='stop')break;
 if(op==='metrics')reply(await carCounts());
 if(op==='status')reply({...status(),saves,arrivals,claims,retired:!members.device(old)})
}
const done=once(svc.srv,'close');
svc.close();svc.srv.closeAllConnections();await done;
disk.close();disk.closeAllConnections();members.close();await rm(dir,{recursive:true,force:true});
