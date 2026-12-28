// Local HTTPS /v1/station against a synthetic OpenList. No real identities,
// storage configuration, ports, media, passwords or external network access.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import filesAPI,{promises as fs} from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {station} from '../server/station.mjs';

const host='127.0.0.1',allowed=new Set(),listen0=net.Server.prototype.listen,connect0=net.Socket.prototype.connect;
net.Server.prototype.listen=function(port,address,...rest){
 assert.equal(port,0);
 assert([host,'0.0.0.0'].includes(address));
 return listen0.call(this,0,host,...rest)
};
net.Socket.prototype.connect=function(...args){
 const arg=Array.isArray(args[0])?args[0][0]:args[0];
 const {host:dst,port}=typeof arg==='object'?arg:{host:args[1],port:args[0]};
 assert(dst===host&&allowed.has(Number(port)),'unexpected connection outside the local test');
 return connect0.apply(this,args)
};
const {listen}=await import('../server/network.mjs');
const rnd=n=>randomBytes(n).toString('hex'),MiB=1<<20;
const temp=await fs.mkdtemp(join(tmpdir(),'station-test-')),dir=join(temp,'state'),tmp=join(temp,'stage');
await fs.mkdir(dir,{mode:0o700});await fs.mkdir(tmp,{mode:0o700});
const oldTMP=process.env.TMPDIR;
process.env.TMPDIR=tmp;
const statfs=fs.statfs;
let disk=8192;
fs.statfs=async path=>path===tmp?{bavail:disk,bsize:MiB}:statfs(path);
const A=rnd(32),B=rnd(32),owner=rnd(6),bound=new Map([[A,owner],[B,rnd(6)]]);
const members={device:k=>bound.get(k)??null,check:()=>null};
const config={owner:42,mounts:['mobile','quark','local'].map((id,i)=>({
 id,label:['移动 139','夸克','本机'][i],folder:'/模拟 网盘 '+i+'/中转 + #',tag:rnd(6)
}))};
const folders=new Map(config.mounts.map(m=>[m.folder,new Map()]));
const token=rnd(32),sign=rnd(24)+'+/=:',creds={username:'test-user',password:rnd(24),otp_code:'123456'};
const admin={role:2,id:config.owner,base_path:'/',disabled:false};
let identity=admin,mode='',putCount=0,removed=0,meCount=0,lastPage=0,gate;
const body=async(req,onChunk)=>{
 const data=[];for await(const c of req){onChunk?.(c);data.push(c)}
 return Buffer.concat(data)
};
const errors=[];
async function upstream(req,res){
 const {pathname,searchParams}=new URL(req.url,'http://'+host);
 const send=(code,data,message)=>res.end(JSON.stringify({code,data,message}));
 const auth=req.headers.authorization;
 if(pathname==='/api/auth/login'){
  assert(!auth);assert.equal(req.method,'POST');
  const got=JSON.parse(await body(req));
  if(got.username!==creds.username||got.password!==creds.password||got.otp_code!==creds.otp_code)
   return send(401,null,token);
  return send(200,{token})
 }
 if(pathname.startsWith('/p/')){
  assert(!auth);assert.equal(req.method,'GET');
  assert.equal(searchParams.get('sign'),sign);assert.equal(searchParams.get('force'),'1');
  const p=decodeURIComponent(pathname.slice(2)),at=p.lastIndexOf('/');
  const file=folders.get(p.slice(0,at))?.get(p.slice(at+1));
  assert(file);
  if(mode==='redirect'){res.writeHead(302,{Location:'/ignored'});return res.end()}
  if(mode==='truncated')return res.end(file.data.subarray(1));
  if(mode==='slow'){
   for(let off=0;off<file.data.length;off+=MiB){
    await sleep(45);
    now+=10*60*1000;
    res.write(file.data.subarray(off,off+MiB));
   }
   return res.end()
  }
  if(gate){
   res.write(file.data.subarray(0,16384));
   await gate.promise;
   return res.end(file.data.subarray(16384))
  }
  return res.end(file.data)
 }
 assert.equal(auth,token);
 if(pathname==='/api/me'){
  assert.equal(req.method,'GET');meCount++;
  return send(200,identity)
 }
 if(pathname==='/api/fs/put'){
  assert.equal(req.method,'PUT');
  assert.equal(req.headers['as-task'],'false');assert.equal(req.headers.overwrite,'false');
  const p=decodeURIComponent(req.headers['file-path']),at=p.lastIndexOf('/');
  const folder=p.slice(0,at),files=folders.get(folder),name=p.slice(at+1);
  assert(files);assert(name.startsWith('OT1-'+config.mounts.find(m=>m.folder===folder).tag+'-'));
  assert(!files.has(name));
  const data=await body(req);
  assert.equal(+req.headers['content-length'],data.length);
  if(mode==='full')return send(500,null,'quota '+token);
  putCount++;files.set(name,{name,size:data.length,sign,is_dir:false,data});
  return send(200,null)
 }
 assert.equal(req.method,'POST');
 const b=JSON.parse(await body(req)),files=folders.get(b.path||b.dir);
 assert(files);
 if(pathname==='/api/fs/remove'){
  assert.equal(b.names.length,1);assert(files.delete(b.names[0]));removed++;
  return send(200,null)
 }
 assert.equal(pathname,'/api/fs/list');
 if(mode==='offline'){res.writeHead(503);return res.end(token)}
 if(mode==='expired')return send(401,null,'expired '+token);
 if(mode==='replace')bound.set(A,rnd(6));
 assert.equal(b.per_page,200);assert.equal(b.refresh,b.page===1);lastPage=b.page;
 const entries=[...files.values()].map(({data,...v})=>({...v,sign:mode==='unsigned'?'':v.sign}));
 return send(200,{total:entries.length,content:entries.slice((b.page-1)*200,b.page*200)})
}
const fake=http.createServer((req,res)=>upstream(req,res).catch(e=>{errors.push(e);res.destroy()}));
const port=async srv=>{
 await once(srv,'listening');assert.equal(srv.address().address,host);
 allowed.add(srv.address().port);return srv.address().port
};
const close=async s=>{
 if(!s || !s.listening)return;
 const done=once(s,'close');s.closeAllConnections();s.close();await done
};
let target,cert,live,raw,front,base,now=Date.now();
const root='/v1/station';
async function post(device,sid,obj,expected=200,opts={}){
 const {path='',headers={},method='POST',binary=false}=opts;
 const buf=Buffer.isBuffer(obj)?obj:Buffer.from(JSON.stringify(obj));
 const secure=target===live?.srv.address()?.port;
 const req=(secure?https:http).request({hostname:host,port:target,path:root+path,method,agent:false,
  ...(secure?{ca:cert}:{}),headers:{'Content-Length':buf.length,
   'Content-Type':Buffer.isBuffer(obj)?'application/octet-stream':'application/json',
   ...(device?{'X-Zhichi-Install':device}:{}),...(sid?{'X-Station-Session':sid}:{}),...headers}});
 req.setTimeout(8000,()=>req.destroy(Error('local timeout')));
 const reply=once(req,'response');req.end(buf);
 const [r]=await reply;
 const data=await body(r,opts.onChunk);
 if(errors.length)throw errors[0];
 assert.equal(r.statusCode,expected,obj?.op||path||'station');
 if(secure){assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.headers['x-content-type-options'],'nosniff')}
 if(binary){
  assert.equal(r.headers['content-disposition'],'attachment');
  assert.equal(r.headers['content-type'],'application/octet-stream');
  assert.equal(+r.headers['content-length'],data.length);return data
 }
 const text=data.toString('utf8');
 for(const secret of [A,B,token,sign,creds.password,...folders.keys()])assert(!text.includes(secret),'unexpected transfer metadata');
 if(!text)return;
 const result=JSON.parse(text);assert.equal(result.ok,expected===200);return result
}
const login=(device,expected=200,b=creds)=>post(device,null,b,expected,{path:'/login'});
const part=(sid,key,offset,buf,expected=200)=>post(A,sid,buf,expected,{
 path:'/part',headers:{'X-Batch':key,'X-Offset':String(offset)}
});
const tempEmpty=async()=>{
 for(let i=0;i<50;i++){if(!(await fs.readdir(tmp)).length)return;await sleep(10)}
 assert.fail('staging files remained after cleanup')
};
const floor=()=>Math.floor(Date.now()/1000);
function seed(m,{time=floor(),name='测试',tag=m.tag,is_dir=false,size=1}={}){
 const id=['OT1',tag,time,600,rnd(12),'f',Buffer.from(name).toString('base64url')].join('-')+'.bin';
 folders.get(m.folder).set(id,{name:id,is_dir,size,sign,data:Buffer.of(1)});
 return id
}
try{
 assert.equal(station({members,dir}),null);
 assert.equal(station({members,config,base:'https://127.0.0.1'}),null);
 assert.equal(station({members,config:{...config,mounts:config.mounts.slice(1)}}),null);
 const keyPath=join(temp,'fixture.key');
 cert=execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','1','-keyout',keyPath,'-subj','/CN='+host,'-addext','subjectAltName=IP:'+host],{stdio:['ignore','pipe','pipe']});
 fake.listen(0,host);base='http://'+host+':'+await port(fake);
 await fs.writeFile(join(dir,'station.json'),JSON.stringify(config));
 const tls={key:await fs.readFile(keyPath),cert};
 live=listen({},{dir,members,openlist:base,tls});
 target=await port(live.srv);
 const list={op:'list',store:'mobile'};
 await login(null,403);
 await login(rnd(32),403);
 await post(A,null,creds,403,{path:'/login',headers:{Origin:'https://appassets.androidplatform.net'}});
 await post(A,null,{},403,{method:'GET'});
 await post(A,null,list,401);
 await login(A,401,{...creds,password:rnd(8)});
 await login(A,400,{...creds,otp_code:'0'});
 await login(A,400,null);
 for(const invalid of [{role:0},{id:9},{disabled:true},{base_path:'/limited'}]){
  identity={...admin,...invalid};await login(B,401)
 }
 identity=admin;
 const first=await login(A),a=first.session,b=(await login(B)).session;
 assert(a&&b&&a!==b&&a!==token);
 assert.deepEqual(first.mounts,config.mounts.map(({id,label})=>({id,label})));
 await post(B,a,list,401);
 await post(A,a,{...list,store:'other'},400);
 assert.deepEqual((await post(A,a,list)).rows,[]);
 console.log('PASS loopback TLS, member, session, OpenList login and administrator isolation');

 const [mobile,quark,local]=config.mounts;
 const entries=folders.get(mobile.folder);
 for(let i=0;i<200;i++)entries.set('ordinary-'+i,{name:'ordinary-'+i,is_dir:false,size:30});
 const stale=seed(mobile,{time:floor()-605});
 seed(mobile,{time:floor()+60});seed(mobile,{tag:quark.tag});seed(mobile,{is_dir:true});
 seed(mobile,{name:'bad/name'});seed(mobile,{size:0});
 await post(A,a,{op:'remove',store:'mobile',id:stale,confirm:true},410);
 assert(entries.has(stale));assert.equal(removed,0);
 const plain='文字、标点和换行\n第二行 🚲';
 const rich='<p><strong>两个人</strong>的<em>中转</em> 🍓</p>';
 for(const m of config.mounts){
  const store=m.id,isRich=m!==mobile,text=isRich?rich:plain;
  await post(A,a,{op:'text',store,ttl:600,text,rich:isRich});
  const {rows}=await post(B,b,{op:'list',store});
  if(store==='mobile')assert.equal(lastPage,2);
  assert.equal(rows.length,1);
  const [item]=rows;assert.equal(item.kind,'text');assert.equal(item.size,Buffer.byteLength(text));
  assert.equal(item.store,store);assert.equal(item.expires-item.created,600000);
  assert.equal(item.name,isRich?'富文本.html':'文字.txt');
  const read={op:'read',store,id:item.id},get=await post(B,b,read);
  assert.equal(get.text,text);assert.equal(get.rich,isRich);
  await post(A,a,{...read,store:store==='quark'?'mobile':'quark'},410);
  await post(A,a,{...read,op:'download'},400);
  if(store==='quark'){
   for(const fail of ['offline','unsigned','truncated','redirect']){
    mode=fail;await post(B,b,read,502)
   }
   mode=''
  }
  await post(A,a,{...read,op:'remove'},400);
  await post(A,a,{...read,op:'remove',confirm:true});
  await post(B,b,read,410)
 }
 assert.equal(putCount,3);assert.equal(removed,3);assert(entries.has(stale));
 console.log('PASS all three mounts, pagination, formatted text round trip, TTL filtering, confirmed remove and upstream errors');

 const begin={op:'begin',store:'local',name:'小草莓 #1 +2.bin',ttl:3600,size:MiB+237};
 for(const overrides of [{ttl:1},{name:'夹/图'},{name:'..'},{name:'\u202e图'},{size:0},{size:5120*MiB+1}]){
  await post(A,a,{...begin,...overrides},400)
 }
 await post(A,a,{op:'text',store:'quark',ttl:600,text:' '},400);
 await post(A,a,{op:'text',store:'quark',ttl:600,text:'a'.repeat(MiB+1)},413);
 disk=1024;await post(A,a,begin,507);disk=8192;
 const buf=randomBytes(begin.size),{batch}=await post(A,a,begin);
 const [tmpFile]=await fs.readdir(tmp);assert(tmpFile);
 assert.equal((await fs.stat(join(tmp,tmpFile))).mode&0o777,0o600);
 await part(a,rnd(24),0,Buffer.of(9),409);
 await part(a,batch,1,Buffer.of(9),409);
 await post(A,a,{op:'finish',batch},409);
 await part(a,batch,0,buf.subarray(0,MiB+1),413);
 assert.equal((await part(a,batch,0,buf.subarray(0,MiB))).written,MiB);
 await part(a,batch,0,Buffer.of(9),409);
 await part(a,batch,MiB,Buffer.alloc(238),400);
 assert.equal((await part(a,batch,MiB,buf.subarray(MiB))).written,buf.length);
 await post(A,a,{op:'finish',batch});await tempEmpty();
 await post(A,a,{op:'finish',batch},409);
 const {rows:[file]}=await post(B,b,{op:'list',store:begin.store});
 assert.equal(file.kind,'file');assert.equal(file.name,begin.name);assert.equal(file.size,begin.size);
 const getFile={op:'download',store:begin.store,id:file.id};
 await post(B,b,{...getFile,op:'read'},400);
 assert.deepEqual(await post(B,b,getFile,200,{binary:true}),buf);
 await post(B,b,{...getFile,op:'remove',confirm:true});
 await post(A,a,getFile,410);assert.equal(removed,4);
 const small={...begin,size:3,store:'mobile'};
 const canceled=await post(A,a,small);
 await post(A,a,{op:'cancel',batch:rnd(24)},409);
 await post(A,a,{op:'cancel'});await tempEmpty();
 await part(a,canceled.batch,0,Buffer.of(1),409);
 const full=await post(A,a,small);
 await part(a,full.batch,0,Buffer.of(1,2,3));
 mode='full';await post(A,a,{op:'finish',batch:full.batch},502);mode='';await tempEmpty();
 const over=seed(local,{size:5120*MiB});
 await post(A,a,{op:'text',store:'local',ttl:600,text:'不足'},413);
 const quota=await post(A,a,{...small,store:'local'});
 await part(a,quota.batch,0,Buffer.of(4,5,6));
 const stream=filesAPI.createReadStream;
 let opens=0;
 try{
  filesAPI.createReadStream=(path,...args)=>{
   if(String(path).startsWith(tmp+'/'))opens++;
   return stream(path,...args)
  };
  syncBuiltinESMExports();
  await post(A,a,{op:'finish',batch:quota.batch},413);
  assert.equal(opens,0);await tempEmpty()
 }finally{filesAPI.createReadStream=stream;syncBuiltinESMExports()}
 folders.get(local.folder).delete(over);
 assert.equal(putCount,4);
 console.log('PASS staged binary round trip, ordering, receipts, canceled and failed upload cleanup, disk limits');

 await post(A,a,begin);
 const again=(await login(A)).session;await tempEmpty();
 await post(A,a,list,401);await post(A,again,begin);
 await post(A,again,{op:'logout'});await tempEmpty();await post(A,again,list,401);
 mode='expired';await post(B,b,list,401);mode='';await post(B,b,list,401);
 const renewed=(await login(B)).session;await post(B,renewed,begin);
 bound.delete(B);await post(B,renewed,list,403);
 const closed=once(live.srv,'close');live.close();live.srv.closeAllConnections();await closed;live=null;
 await tempEmpty();

 // Use the real station's injectable clock for expiry without waiting half an hour.
 raw=station({members,dir,base,clock:()=>now});assert(raw);
 front=http.createServer(raw.receive);front.listen(0,host);target=await port(front);
 const session=(await login(A)).session;
 await post(A,session,begin);
 now+=180001;raw.reap();await tempEmpty();
 now+=1800001;raw.reap();await post(A,session,list,401);
 const replaced=(await login(A)).session;
 await post(A,replaced,begin);bound.set(A,rnd(6));
 await post(A,replaced,list,401);await tempEmpty();
 bound.set(A,owner);
 for(let i=0;i<5;i++)await login(A,401,{...creds,password:rnd(8)});
 await login(A,429);
 now+=60001;
 const updating=(await login(A)).session;
 mode='replace';await post(A,updating,{op:'list',store:'quark'},401);mode='';
 bound.set(A,owner);
 // Stop exactly between the permission check and opening the temporary
 // file, then sign out. A new file must not appear after the old one is gone.
 const departing=(await login(A)).session,tx=await post(A,departing,small);
 const open=fs.open,arrived=Promise.withResolvers(),release=Promise.withResolvers();
 try{
  fs.open=async(path,...args)=>{
   if(String(path).startsWith(tmp+'/')){arrived.resolve();await release.promise}
   return open(path,...args)
  };
  const waiting=part(departing,tx.batch,0,Buffer.of(9),401);
  await Promise.race([waiting,arrived.promise]);
  await post(A,departing,{op:'logout'});await tempEmpty();
  release.resolve();await waiting;await tempEmpty()
 }finally{release.resolve();fs.open=open}
 console.log('PASS logged-out staged write, denied quota descriptor, device replacement during directory refresh');
 const size=4*MiB+777,id=seed(quark,{size});
 folders.get(quark.folder).get(id).data=Buffer.alloc(size,0x22);
 const download={op:'download',store:'quark',id};
 const interrupted=e=>['ECONNRESET','ERR_STREAM_PREMATURE_CLOSE'].includes(e.code);
 now+=60001;
 const riding=(await login(A)).session;
 const start=now;
 mode='slow';
 assert.deepEqual(await post(A,riding,download,200,{binary:true}),folders.get(quark.folder).get(id).data);
 mode='';
 assert(now-start>30*60*1000);
 raw.reap();await post(A,riding,list);
 await post(A,riding,{op:'logout'});
 console.log('PASS 50 simulated minutes with download progress, renewed only until hard limit');
 for(const event of ['replace','timeout','reap']){
  bound.set(A,owner);now+=60001;
  const sid=(await login(A)).session;
  let bytes=0;
  gate=Promise.withResolvers();
  try{
   const onChunk=chunk=>{
    if(!bytes){
     if(event==='timeout')now+=1800001;else bound.set(A,rnd(6));
     if(event==='reap')raw.reap();
     gate.resolve()
    }
    bytes+=chunk.length
   };
   await assert.rejects(post(A,sid,download,200,{binary:true,onChunk}),interrupted);
   assert(bytes>=1&&bytes<=16384+262144,'too much data after authorization expired');
   bound.set(A,owner);await post(A,sid,list,401)
  }finally{gate.resolve();gate=null}
 }
 const online=(await login(A)).session;
 mode='truncated';await assert.rejects(post(A,online,download,200,{binary:true}),interrupted);mode='';
 // Even a regularly used session must expire four hours after login.
 for(let i=0;i<11;i++){now+=1200000;await post(A,online,{op:'list',store:'quark'})}
 now+=1200000;await post(A,online,list,401);
 console.log('PASS large stream interruption on replacement or expiry, truncated body and four-hour session cap');
 assert(meCount>10);assert.deepEqual(errors,[]);
 console.log('PASS re-login, logout, revoked token, member replacement, idle reap, shutdown and retry limit')
}finally{
 live?.close();raw?.close();
 await close(front);await close(fake);
 fs.statfs=statfs;
 if(oldTMP===undefined)delete process.env.TMPDIR;else process.env.TMPDIR=oldTMP;
 await fs.rm(temp,{recursive:true,force:true});
 net.Server.prototype.listen=listen0;net.Socket.prototype.connect=connect0
}
