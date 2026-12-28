// Exercise the actual TLS site + independent OpenList login using only two
// disposable loopback ports. All files, accounts and private links are synthetic.
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const host='127.0.0.1',allowed=new Set(),listen0=net.Server.prototype.listen,connect0=net.Socket.prototype.connect;
net.Server.prototype.listen=function(port,address,...rest){
 assert.equal(port,0);assert([host,'0.0.0.0'].includes(address));
 return listen0.call(this,0,host,...rest)
};
net.Socket.prototype.connect=function(...args){
 const arg=Array.isArray(args[0])?args[0][0]:args[0];
 const {host:dst,port}=typeof arg==='object'?arg:{host:args[1],port:args[0]};
 assert(dst===host&&allowed.has(Number(port)),'unexpected connection');
 return connect0.apply(this,args)
};
const {listen}=await import('../server/network.mjs');
const random=(n=24)=>randomBytes(n).toString('hex'),MiB=1048576;
const temp=await fs.mkdtemp(join(tmpdir(),'drive-test-')),dir=join(temp,'state'),tmp=join(temp,'stage');
await fs.mkdir(dir);await fs.mkdir(tmp);
const old=process.env.TMPDIR,statfs=fs.statfs;
process.env.TMPDIR=tmp;
fs.statfs=async p=>p===tmp?{bsize:MiB,bavail:8192}:statfs(p);
const a=random(32),b=random(32),bound=new Map([[a,random()],[b,random()]]);
const members={device:id=>bound.get(id),check:()=>null};
const local='/本机 网盘',quark='/夸克',mobile='/139',relay='临时 + #';
const config={owner:12,mounts:['mobile','quark','local'].map((id,i)=>({
 id,folder:[mobile+'/'+relay,quark+'/'+relay,local][i],tag:random(6),label:id
}))};
const token=random(),sign=random()+'+/=:',creds={username:'test',password:random(),otp_code:'456789'};
const admin={role:2,id:12,base_path:'/',disabled:false};
const nodes=new Map(),modified='2026-12-23T10:25:29.500+08:00',pending=[];
const add=(path,data=null)=>nodes.set(path,data);
const child=(path,file)=>(path==='/'?'':path)+'/'+file;
const fileName=p=>p.slice(p.lastIndexOf('/')+1);
const children=path=>[...nodes.keys()].filter(k=>k!=='/'&&(k.slice(0,k.lastIndexOf('/'))||'/')===path);
for(const p of ['/',mobile,quark,...config.mounts.map(m=>m.folder)])add(p);
const read=async r=>{const data=[];for await(const chunk of r)data.push(chunk);return Buffer.concat(data)};
let access=admin,mode='',arrive,release,transactions=0;
async function openlist(req,res){
 const url=new URL(req.url,'http://'+host),op=url.pathname.slice(5);
 const send=(data=null,code=200,message=token)=>res.end(JSON.stringify({code,data,message}));
 if(url.pathname.startsWith('/p/')){
  assert(!req.headers.authorization);
  assert.equal(url.searchParams.get('sign'),sign);
  assert.equal(url.searchParams.get('force'),'1');
  const file=nodes.get(decodeURIComponent(url.pathname.slice(2)));assert(Buffer.isBuffer(file));
  if(mode==='redirect'){res.writeHead(302,{Location:'/'+token});return res.end()}
  return res.end(mode==='short'?file.subarray(1):file)
 }
 assert(url.pathname.startsWith('/api/'));
 if(op==='auth/login'){
  assert(!req.headers.authorization);
  const x=JSON.parse(await read(req));
  return x.password===creds.password&&x.otp_code===creds.otp_code?send({token}):send(null,401)
 }
 assert.equal(req.headers.authorization,token);
 if(op==='me')return send(access);
 if(op==='task/copy/undone')return send(pending);
 if(op==='fs/put'){
  const p=decodeURIComponent(req.headers['file-path']);
  assert.equal(req.headers['as-task'],'false');assert.equal(req.headers.overwrite,'false');
  assert.equal(req.method,'PUT');const file=await read(req);assert.equal(file.length,+req.headers['content-length']);
  if(nodes.has(p)||mode==='exists')return send(null,403,'file exists '+token);
  add(p,file);transactions++;return send()
 }
 assert.equal(req.method,'POST');
 const q=JSON.parse(await read(req));
 if(op==='fs/list'){
  if(mode==='broken')return send(null,500);
  if(nodes.get(q.path)!==null)return send(null,404);
  if(mode==='revoke')bound.set(a,random());
  const paths=children(q.path);
  const content=paths.slice((q.page-1)*q.per_page,q.page*q.per_page).map(p=>({
   name:fileName(p),is_dir:nodes.get(p)===null,size:nodes.get(p)?.length||0,sign:mode==='unsigned'?'':sign,modified,
   raw_url:'https://invalid.example/'+token,thumb:token,hash_info:sign
  }));
  return send({content:content.length?content:null,total:paths.length,readme:token})
 }
 if(op==='fs/mkdir'){
  assert(!nodes.has(q.path));
  if(mode==='paused'){arrive.resolve();await release.promise}
  add(q.path)
 }else if(op==='fs/remove'){
  assert.equal(q.names.length,1);
  const path=child(q.dir,q.names[0]);
  assert(!children(path).length);assert(nodes.delete(path))
 }else if(op==='fs/rename'){
  const to=child(q.path.slice(0,q.path.lastIndexOf('/')),q.name);
  assert(!nodes.has(to));add(to,nodes.get(q.path));assert(nodes.delete(q.path))
 }else if(op==='fs/copy'||op==='fs/move'){
  assert.equal(q.names.length,1);assert.equal(q.overwrite,false);
  const from=child(q.src_dir,q.names[0]),to=child(q.dst_dir,q.names[0]);
  assert(nodes.has(from)&&!nodes.has(to));add(to,nodes.get(from));
  if(op==='fs/move')nodes.delete(from);
  else if(mode==='pending'){
   pending.push({id:random(),name:token});
   return send({tasks:pending})
  }
 }else assert.fail('unexpected endpoint '+op);
 transactions++;return send()
}
const errors=[];
const fake=http.createServer((req,res)=>openlist(req,res).catch(e=>{errors.push(e);res.destroy()}));
const port=async srv=>{
 await once(srv,'listening');assert.equal(srv.address().address,host);
 allowed.add(srv.address().port);return srv.address().port
};
let site,dst,cert,sid;
async function post(payload,expected=200,{device=a,session=sid,route='',more={},binary=false}={}){
 const data=Buffer.isBuffer(payload)?payload:Buffer.from(JSON.stringify(payload));
 const req=https.request({hostname:host,port:dst,ca:cert,method:'POST',agent:false,path:'/v1/station'+route,
  headers:{'Content-Length':data.length,'X-Zhichi-Install':device,'X-Station-Session':session||'',...more}});
 req.setTimeout(7000,()=>req.destroy(Error('test timeout')));
 const result=once(req,'response');req.end(data);
 const [r]=await result;
 const raw=await read(r);
 if(errors.length)throw errors[0];
 assert.equal(r.statusCode,expected,payload?.op||route);
 assert.equal(r.headers['cache-control'],'no-store');
 if(binary){
  assert.equal(r.headers['content-disposition'],'attachment');
  assert.equal(+r.headers['content-length'],raw.length);return raw
 }
 const str=raw.toString();
 for(const secret of [token,sign,creds.password,a,b,'raw_url','hash_info'])
  assert(!str.includes(secret),'private OpenList data leaked');
 const json=JSON.parse(str);
 assert.equal(json.ok,expected===200);return json
}
const login=async device=>(await post(creds,200,{route:'/login',device})).session;
const listing=(path,page=1)=>({op:'driveList',path,page,per_page:100,refresh:true});
const list=async(...params)=>post(listing(...params));
const upload=async(path,name,data)=>{
 const {batch}=await post({op:'begin',drive:true,path,name,size:data.length});
 for(let offset=0;offset<data.length;offset+=MiB){
  const part=data.subarray(offset,offset+MiB);
  const got=await post(part,200,{route:'/part',more:{'X-Batch':batch,'X-Offset':offset}});
  assert.equal(got.written,offset+part.length)
 }
 return batch
};
try{
 const keyPath=join(temp,'test.key');
 cert=execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','1','-keyout',keyPath,'-subj','/CN='+host,'-addext','subjectAltName=IP:'+host],{stdio:['ignore','pipe','pipe']});
 fake.listen(0,host);
 const base='http://'+host+':'+await port(fake);
 await fs.writeFile(join(dir,'station.json'),JSON.stringify(config));
 site=listen({},{dir,members,openlist:base,tls:{key:await fs.readFile(keyPath),cert}});
 dst=await port(site.srv);
 await post(listing('/'),401);
 await post({...creds,password:'bad'},401,{route:'/login'});
 access={...admin,role:0};await post(creds,401,{route:'/login'});access=admin;
 sid=await login(a);const second=await login(b);
 await post(listing('/'),401,{device:b});
 await post(listing('/'),403,{device:random()});
 await post(listing('/'),403,{more:{Origin:'https://invalid.example'}});
 const top=await list('/');
 assert.deepEqual(top.rows.map(f=>f.name),[mobile,quark,local].map(fileName));
 assert(top.rows.every(f=>f.dir&&f.modified===Date.parse(modified)&&f.size===0));
 assert.equal((await list(quark)).total,0);
 add(local+'/OT1-not-yours.bin',Buffer.from('reserved'));add(local+'/游戏安装包');
 for(let i=0;i<201;i++)add(local+'/文件'+i+'.txt',Buffer.from('page'));
 const first=await list(local),next=await list(local,2),last=await list(local,3);
 assert.equal(first.total,202);assert.equal(first.rows.length,100);assert.equal(next.rows.length,100);
 assert.equal(last.rows.length,2);
 assert(!first.rows.some(f=>f.name.startsWith('OT1-')));
 assert.deepEqual(Object.keys(first.rows[0]).sort(),['dir','modified','name','size']);
 console.log('PASS TLS login, account binding, scoped sessions, mixed local root and filtered pagination');
 for(const path of ['',null,[],'.','/../','//invalid',local+'/',local+'/..',local+'/%2e%2e','https://fake',local+'/OT1-private']){
  await post(listing(path),400)
 }
 for(const path of [mobile+'/'+relay,quark+'/'+relay+'/child'])await post(listing(path),409);
 await post({...listing('/'),page:0},400);await post({...listing('/'),per_page:500},400);
 for(const name of ['','..',' .','a/b','a\\b','OT1-X','ot1-file','\u202econfused','%2f','..%252F','../abc','x'.repeat(256)]){
  await post({op:'driveMkdir',path:local,name},400)
 }
 for(const op of ['driveRemove','driveRename','driveCopy','driveMove']){
  await post({op,path:'/',name:fileName(local),confirm:true,dest:mobile,newName:'other'},400);
  await post({op,path:quark,name:relay,confirm:true,dest:local,newName:'other'},409)
 }
 assert.equal(transactions,0);
 const box='相簿',folder=local+'/'+box,mkdir={op:'driveMkdir',path:local,name:box};
 await post(mkdir);await post(mkdir,409);
 await post({op:'driveCopy',path:local,name:box,dest:folder+'/子目录'},409);
 await post({op:'driveMove',path:local,name:box,dest:folder},409);
 const fname='雪 + # %? 🫧.txt',data=Buffer.from('第一段\n🦌和雪人\n第二段');
 const begin={op:'begin',drive:true,path:folder,name:fname,size:data.length};
 await post({...begin,size:0},400);
 await post({...begin,size:5120*MiB+1},400);
 await post({...begin,path:mobile+'/'+relay},409);
 let batch=await upload(folder,fname,data);
 await post({op:'finish',batch,drive:true,path:quark,name:'trick.txt'});
 assert(nodes.get(folder+'/'+fname).equals(data));assert(!nodes.has(quark+'/trick.txt'));
 await post(begin,409);await post({...begin,name:fname.toUpperCase()},409);
 await post({op:'driveRemove',path:local,name:box,confirm:true},409);
 await post({op:'driveRemove',path:folder,name:fname},400);
 const arrival='并发.txt',before=Buffer.from('existing');
 batch=await upload(folder,arrival,data);add(folder+'/'+arrival,before);
 await post({op:'finish',batch},409);assert.deepEqual(nodes.get(folder+'/'+arrival),before);
 batch=await upload(folder,'外部竞争.txt',data);mode='exists';
 await post({op:'finish',batch},409);mode='';
 assert.deepEqual(await fs.readdir(tmp),[]);
 const large=randomBytes(MiB+41);
 batch=await upload(quark,'测试.bin',large);await post({op:'finish',batch});
 assert.deepEqual(await post({op:'download',drive:true,path:quark,name:'测试.bin'},200,{binary:true}),large);
 console.log('PASS protected mounts and transfer folders, strict paths, no overwrites, chunked upload and byte-for-byte download');
 const preview={op:'drivePreview',path:folder,name:fname};
 assert.equal((await post(preview)).text,data.toString());
 for(const bad of ['short','unsigned','redirect','broken']){
  mode=bad;await post(preview,502);mode=''
 }
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 add(quark+'/图.png',png);
 const image=await post({...preview,path:quark,name:'图.png'});
 assert.equal(image.mime,'image/png');assert.deepEqual(Buffer.from(image.data,'base64'),png);
 for(const [name,file,status] of [
  ['bad.txt',Buffer.from([0xc0]),415],['bad.png',Buffer.from('<svg></svg>'),415],
  ['bad.svg',Buffer.from('<svg></svg>'),415],['big.png',Buffer.alloc(3*MiB+1),413],
  ['long.txt',Buffer.alloc(MiB+1),413],['动图.png',Buffer.concat([png,Buffer.from('acTL')]),415]
 ]){
  add(quark+'/'+name,file);await post({...preview,path:quark,name},status)
 }
 const share={...preview,op:'driveShare',store:'local',ttl:3600};
 await post({...share,ttl:33},400);mode='short';await post(share,502);mode='';
 assert.deepEqual(await fs.readdir(tmp),[]);
 await post(share);
 const transfer=(await post({op:'list',store:'local'})).rows[0];
 assert.equal(transfer.name,fname);assert.equal(transfer.size,data.length);
 assert.equal((await list(local)).total,203);
 await post({op:'download',drive:true,path:local,name:transfer.id},400);
 const keep={op:'driveKeep',store:'local',path:mobile,id:transfer.id};
 await post({...keep,store:'quark'},410);await post(keep);
 assert.deepEqual(nodes.get(mobile+'/'+fname),data);
 await post(keep,409);await post({op:'remove',store:'local',id:transfer.id,confirm:true});
 await post(keep,410);assert.deepEqual(nodes.get(mobile+'/'+fname),data);
 assert.deepEqual(nodes.get(folder+'/'+fname),data);
 console.log('PASS text and image preview, size/type guards, no redirected or incomplete reads, share and keep without original loss');
 const rename={...preview,op:'driveRename',newName:'新名字.txt'};
 await post({...rename,newName:arrival},409);
 await post(rename);
 const copy={op:'driveCopy',path:folder,name:rename.newName,dest:quark};
 mode='pending';assert((await post(copy)).queued);mode='';
 await post({op:'driveRemove',path:quark,name:copy.name,confirm:true},409);
 pending.length=0;
 const move={...copy,op:'driveMove',dest:mobile};
 await post(move);
 assert(!nodes.has(folder+'/'+copy.name));
 assert.deepEqual(nodes.get(quark+'/'+copy.name),data);assert.deepEqual(nodes.get(mobile+'/'+copy.name),data);
 await post({op:'driveRemove',path:folder,name:arrival,confirm:true});
 await post({op:'driveRemove',path:local,name:box,confirm:true});assert(!nodes.has(folder));
 mode='paused';arrive=Promise.withResolvers();release=Promise.withResolvers();
 const waiting=post(mkdir);
 try{
  await Promise.race([arrive.promise,waiting]);
  await post(mkdir,409,{device:b,session:second});
  await post(listing(local),200,{device:b,session:second})
 }finally{release.resolve();await waiting;mode=''}
 mode='revoke';await post(listing(local),401);mode='';
 assert.deepEqual(await fs.readdir(tmp),[]);assert.deepEqual(errors,[]);
 console.log('PASS rename/copy/move, asynchronous task guard, empty-only remove, concurrent sessions and revoked identity')
}finally{
 site?.close();site?.srv.closeAllConnections();
 if(fake.listening){const closed=once(fake,'close');fake.closeAllConnections();fake.close();await closed}
 fs.statfs=statfs;if(old===undefined)delete process.env.TMPDIR;else process.env.TMPDIR=old;
 net.Server.prototype.listen=listen0;net.Socket.prototype.connect=connect0;
 await fs.rm(temp,{recursive:true,force:true})
}
