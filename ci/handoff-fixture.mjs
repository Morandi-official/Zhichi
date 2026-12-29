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
const enabled=process.env.QA_SHARE==='true';
const buddy={name:'山间赤狐',avatar:4,key:rnd(),device:rnd(32)};
const seed=[{name:'松果红茶',avatar:3,owner:digest(key)},{name:'山间赤狐',avatar:4,owner:digest(buddy.key)}];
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
const svc=listen(enabled?{drift:{}}:{},{dir,tls,members,station,openlist});
await once(svc.srv,'listening');
assert.equal(svc.srv.address().address,host);
// The disposable friends pair through the real Day service before the
// simulated reinstall. Only this runner's TLS certificate and loopback are
// used. The guest has no camera or microphone and does not request playback.
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
const WebSocket=createRequire(join(root,'server/network.mjs'))('ws');
function openPeer(path){
 const origin='https://appassets.androidplatform.net';
 const sock=new WebSocket('wss://127.0.0.1:'+svc.srv.address().port+'/v1/'+path,
  {origin,ca:tls.cert,perMessageDeflate:false,handshakeTimeout:5000});
 sock.on('error',()=>{});
 return sock
}
async function waitUntil(fn){
 for(let i=0;i<400;i++){
   if(fn())return;
   await delay(20)
 }
 throw Error('unavailable simulated peer')
}
async function bindPair(){
 const a=openPeer('day'),b=openPeer('day');
 let q=0;
 const acked=new Set();
 let invite,paired=false;
 for(const s of [a,b])s.on('message',buf=>{
  const m=JSON.parse(buf.toString());
  if(m.op==='ack'&&!m.error)acked.add(m.q);
  if(m.op==='state'&&s===a){
   if(m.code)invite=m.code;
   if(m.pair)paired=true
  }
 });
 const ask=async(s,op,d={})=>{
  s.send(JSON.stringify({op,q:++q,...d}));
  await waitUntil(()=>acked.has(q))
 };
 try{
  await waitUntil(()=>a.readyState===1&&b.readyState===1);
  await ask(a,'hello',{key,device:old,name:seed[0].name,avatar:seed[0].avatar});
  await ask(b,'hello',buddy);
  await ask(a,'invite');
  await waitUntil(()=>invite);
  await ask(b,'join',{code:invite});
  await waitUntil(()=>paired)
 }finally{a.close();b.close()}
}
// Validate frame boundaries, follow lease and intrinsic JPEG dimensions
// without decoding, retaining, writing or printing any image bytes.
function validStill(buf){
 if(buf.length<40||buf.readUInt16BE(17)!==0xffd8||buf.readUInt16BE(buf.length-2)!==0xffd9)return false;
 for(let i=19;i+9<buf.length;){
  if(buf[i]!==255)return false;
  const tag=buf[i+1],len=buf.readUInt16BE(i+2);
  if(len<2||i+2+len>buf.length)return false;
  if([192,193,194].includes(tag)){
   const h=buf.readUInt16BE(i+5),w=buf.readUInt16BE(i+7)
   if(len<8||h<100||w<180)return false
   view.stillHeight=h;view.stillWidth=w
   return true
  }
  if(tag===218)return false;
  i+=2+len
 }
 return false
}
let peer,heartbeat,sid,bond,film,cid;
const signal=(t,op,props)=>peer.send(JSON.stringify({t,op,...props}));
const view={active:false,views:0,music:0,frames:0,bad:0,ended:false,cam:0,talk:false,dropped:false,cinema:false,closed:false,playing:0,progress:0};
// One guest clock. These are inter-arrival times, not glass-to-glass
// latency. The 1080p synthetic input can be resized by the real fallback.
let firstCam,lastCam,lastBytes,lastChange,lastStill,lastMusic
Object.assign(view,{maxGap:0,gaps400:0,changes:0,maxChangeGap:0,maxStillGap:0,maxHeartbeatGap:0,firstToLast:0,lastWidth:0,lastHeight:0})
function cameraPacket(data){
 const t=performance.now()
 if(lastCam!=null){
  const gap=t-lastCam
  view.maxGap=Math.max(view.maxGap,Math.round(gap))
  if(gap>=400)view.gaps400++
 }else firstCam=t
 lastCam=t
 view.firstToLast=Math.round(t-firstCam)
 view.cam++
 // Only the disposable synthetic moving stripe, without timing or stream headers.
 // Retain a single digest in process. Never print digests or media.
 const code=createHash('sha256').update(data.subarray(18)).digest('hex')
 if(code!==lastBytes){
  if(lastChange!=null)view.maxChangeGap=Math.max(view.maxChangeGap,Math.round(t-lastChange))
  lastBytes=code;lastChange=t;view.changes++
 }
 for(let i=20;i+9<data.length;){
  if(data[i]!==255)break
  const tag=data[i+1],len=data.readUInt16BE(i+2)
  if(len<2||i+2+len>data.length||tag===218)break
  if([192,193,194].includes(tag)&&len>=8){
   view.lastHeight=data.readUInt16BE(i+5);view.lastWidth=data.readUInt16BE(i+7);break
  }
  i+=2+len
 }
}
function arrive(data,binary){
 if(binary){
  if(data[0]===0x43){
   if(!cid||data.length<=10||data.toString('hex',2,10)!==cid){view.bad++;view.callError=true}
   else if(view.talk&&data[1]===1&&data.length>21&&data.readUInt16BE(18)===0xffd8&&
           data.readUInt16BE(data.length-2)===0xffd9)cameraPacket(data);
   return
  }
  if(data[0]===0x57){
   if(!film||data.toString('hex',1,17)!==film){view.bad++;view.filmError=true}
   return
  }
  if(!sid||!view.active||data[0]!==0x4d||data.toString('hex',1,17)!==sid||!validStill(data)){view.bad++;view.otherLane=data[0]}
  else {
   const at=performance.now()
   if(lastStill!=null)view.maxStillGap=Math.max(view.maxStillGap,Math.round(at-lastStill))
   lastStill=at;view.frames++
  }
  return
 }
 const m=JSON.parse(data.toString());
 if(m.t==='call'&&cid&&m.id===cid){
  if(m.op==='accept'&&m.data?.video===true){
   view.talk=true;signal('call','fallback',{id:cid,data:{}})
  }
  if(m.op==='end'||m.op==='decline'){view.dropped=true;view.talk=false}
 }
 if(m.t==='cinema'&&m.op==='invite')view.invited=true;
 if(m.t==='cinema'&&m.op==='invite'&&m.app==='tree'&&view.talk&&!film){
  film=m.sid;signal('cinema','accept',{sid:film,app:'tree'})
 }
 if(m.t==='cinema'&&film&&m.sid===film&&m.op==='data'&&m.d?.kind==='tree'){
  if(!Array.isArray(m.d.c)||m.d.c.length!==13||!m.d.c.every(Number.isFinite))view.bad++;
  else view.poses=(view.poses||0)+1
 }
 if(m.t==='cinema'&&m.op==='invite'&&m.app==='hg'&&view.talk&&!film){
  film=m.sid;signal('cinema','accept',{sid:film,app:'hg'})
 }
 if(m.t==='cinema'&&film&&m.sid===film){
  if(m.op==='start'&&m.app==='hg')view.cinema=true;
  if(m.op==='end'){view.cinema=false;view.closed=true}
  if(m.op==='data'&&view.cinema&&m.d?.kind==='media'){
   const [,series,type,episode]=m.d.id.split(':');
   view.seriesOK=series==='92837465023981';
   view.episodeOK=episode==='92837465023982';
   view.knownType=type==='1001'||type==='1004';
   if(!view.seriesOK||!view.episodeOK||!view.knownType)view.bad++;
   else if(m.d.ready&&m.d.running){
    view.playing++;
    view.progress=Math.max(view.progress,m.d.ms)
   }
  }
 }
 if(m.t==='bond'&&m.op==='active'&&m.role==='guest'){bond=m.id;view.active=true}
 if(m.t==='bond'&&m.op==='end'){view.active=false;view.ended=true}
 if(m.t==='follow'&&m.op==='start')sid=m.sid;
 if(m.t==='follow'&&m.op==='view'&&sid&&sid===m.sid){
   if(m.d?.music===1){
    const at=performance.now()
    if(lastMusic!=null)view.maxHeartbeatGap=Math.max(view.maxHeartbeatGap,Math.round(at-lastMusic))
    lastMusic=at;view.music++
   }
   else view.views++
 }
}
async function watch(){
 assert(enabled&&!peer);
 peer=openPeer('play');
 let ready=false;
 peer.on('message',arrive);
 peer.on('message',(buf,binary)=>{
  if(!binary&&!ready){
   const m=JSON.parse(buf.toString());
   if(m.t==='hello'&&m.bond===1)ready=true
  }
 });
 await waitUntil(()=>peer.readyState===1);
 peer.send(JSON.stringify({t:'hello',v:2,follow:1,bond:1,build:166,flash:1,call:1,cinema:1,hg:1,tree:1,...buddy}));
 await waitUntil(()=>ready);
 peer.send(JSON.stringify({t:'bond',op:'ready',on:true}));
 peer.send(JSON.stringify({t:'bond',op:'watch'}));
 heartbeat=setInterval(()=>{if(peer?.readyState===1)peer.send(JSON.stringify({t:'ping',time:1}))},1800)
}
if(enabled){
 assert(members.auth({...buddy,build:166,repair:true})?.id);
 await bindPair()
}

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
 if(enabled&&op==='watch'){await watch();reply({ok:true})}
 if(enabled&&op==='watch-state')reply({...view,online:peer?.readyState===1});
 if(enabled&&op==='hg-call'){
  assert(view.active&&peer?.readyState===1&&bond&&!cid);
  cid=rnd(8);signal('call','invite',{id:cid,data:{video:true,mute:true}});
  reply({ok:true})
 }
 if(enabled&&op==='hg-exit'){
  assert(view.active&&view.talk&&view.cinema&&film);
  signal('cinema','end',{sid:film});reply({ok:true})
 }
 if(enabled&&op==='hg-hangup'){
  assert(view.active&&view.talk&&cid&&!view.dropped&&view.closed);
  signal('call','end',{id:cid,data:{}});view.talk=false;reply({ok:true})
 }
 if(enabled&&op==='watch-end'){
  assert(peer?.readyState===1&&bond);
  peer.send(JSON.stringify({t:'bond',op:'stop',id:bond}));
  reply({ok:true})
 }
 if(op==='metrics')reply(await carCounts());
 if(op==='status')reply({...status(),saves,arrivals,claims,retired:!members.device(old)})
}
clearInterval(heartbeat);
peer?.terminate();
const done=once(svc.srv,'close');
svc.close();svc.srv.closeAllConnections();await done;
disk.close();disk.closeAllConnections();members.close();await rm(dir,{recursive:true,force:true});
