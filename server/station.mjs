// A bounded client of OpenList's loopback API. Admin tokens and signed URLs
// never leave this process. No request can choose an upstream or privileged identity.
import {randomBytes} from 'node:crypto';
import {readFileSync,createReadStream,createWriteStream,promises as fs} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';

const MiB=1048576, LOCAL=5120*MiB, idle=30*60*1000;
const rand=(n=24)=>randomBytes(n).toString('hex');
const validName=n=>typeof n==='string'&&n.trim()!==''&&n!=='.'&&n!=='..'&&
 !/[\u0000-\u001f\u007f/\\\u202a-\u202e\u2066-\u2069]/u.test(n)&&Buffer.byteLength(n)<=255&&Buffer.from(n).toString()===n;
const clean=n=>validName(n)&&Buffer.byteLength(n)<=135;
class Problem extends Error{constructor(status,msg){super(msg);this.status=status}}
function need(ok,status=400,msg='请检查中转内容和保留时间'){if(!ok)throw new Problem(status,msg)}
const int=(n,max)=>Number.isSafeInteger(n)&&n>0&&n<=max;
const validTTL=ttl=>[600,3600,86400,604800].includes(ttl);
const expired=()=>new Problem(410,'该内容已过期或被删除');
async function bytes(stream,limit){
 const pieces=[];let n=0;
 for await(const b of stream){
  n+=b.length;need(n<=limit,413,'内容过大，请分段发送');
  pieces.push(b)
 }
 return Buffer.concat(pieces,n)
}
async function json(stream,limit){
 const raw=await bytes(stream,limit);
 try{return JSON.parse(raw.toString('utf8'))}catch{throw new Problem(400,'数据格式错误')}
}
const respond=(res,status,obj)=>{
 if(res.destroyed||res.writableEnded)return;
 if(res.headersSent){res.destroy();return}
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))
};
function parse(m,r){
 const id=r?.name;
 if(typeof id!=='string'||!id.startsWith('OT1-'+m.tag+'-')||r.is_dir!==false||!int(r.size,Number.MAX_SAFE_INTEGER))return;
 const parts=/^OT1-[0-9a-f]{12}-(\d{10})-(600|3600|86400|604800)-[a-f0-9]{24}-([tf])-([A-Za-z0-9_-]{2,180})\.bin$/.exec(id);
 if(!parts||parts[0]!==id)return;
 const name=Buffer.from(parts[4],'base64url').toString('utf8');
 if(!clean(name)||Buffer.from(name).toString('base64url')!==parts[4])return;
 const created=+parts[1]*1000,expires=created+(+parts[2])*1000;
 if(expires<=Date.now()||created>Date.now()+30000)return;
 return {id,name,store:m.id,kind:parts[3]==='t'?'text':'file',size:r.size,created,expires}
}
// Drive paths are exact OpenList names, never URLs, filesystem paths or links.
// Do not silently normalise an unsafe input into a different user's target.
const fold=n=>n.normalize('NFKC').toLowerCase().trimEnd();
const entry=n=>validName(n)&&validName(fold(n))&&!fold(n).startsWith('ot1-')&&
 !/%(?:25|2e|2f|5c|00)/i.test(fold(n))&&n===n.trim();
const combine=(path,name)=>path==='/'?'/'+name:path+'/'+name;
const under=(a,b)=>a===b||a.startsWith(b+'/');
const textTypes=new Set('txt md markdown log json csv lrc srt vtt ini yaml yml xml html css js ts py java sql conf'.split(' '));
const images=new Map([['jpg','image/jpeg'],['jpeg','image/jpeg'],['png','image/png'],['webp','image/webp']]);
function format(name){
 const ext=name.includes('.')?name.split('.').at(-1).toLowerCase():'';
 if(textTypes.has(ext))return 'text';
 need(images.has(ext),415,'此格式请下载后查看');
 return images.get(ext)
}
function preview(name,data){
 const mime=format(name);
 if(mime==='text'){
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(data)}catch{throw new Problem(415,'请下载后使用对应编码查看')}
  need(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text),415,'此格式请下载后查看');
  return {text}
 }
 // No SVG, animated images or arbitrary MIME chosen by the upstream.
 const marker=(start,len)=>data.toString('latin1',start,start+len);
 const valid=mime==='image/jpeg'?data.length>=4&&data[0]===255&&data[1]===216&&data[2]===255:
  mime==='image/png'?marker(0,8)==='\x89PNG\r\n\x1a\n'&&marker(12,4)==='IHDR'&&!data.includes('acTL'):
  marker(0,4)==='RIFF'&&marker(8,4)==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(marker(12,4))&&
   !data.includes('ANIM')&&!data.includes('ANMF')&&!(marker(12,4)==='VP8X'&&(data[20]&2));
 need(valid,415,'仅支持静态图片，请下载后查看');
 return {mime,data:data.toString('base64')}
}
export function station({members,dir,base='http://127.0.0.1:5244',config,clock=Date.now}){
 if(!config){
  try{config=JSON.parse(readFileSync(join(dir,'station.json'),'utf8'))}catch{return null}
 }
 const root=new URL(base),mounts=config.mounts;
 if(root.protocol!=='http:'||root.hostname!=='127.0.0.1'||!members||!Number.isInteger(config.owner)||
   !Array.isArray(mounts)||mounts.length!==3||new Set(mounts.map(s=>s.id)).size!==3||
   !mounts.every(m=>['mobile','quark','local'].includes(m.id)&&/^[0-9a-f]{12}$/.test(m.tag)&&
   typeof m.folder==='string'&&m.folder.startsWith('/')&&m.folder.slice(1).split('/').every(clean)))return null;
 const sessions=new Map(),attempts=new Map(),pending=new Set();
 const reservedFolders=mounts.filter(m=>m.folder.lastIndexOf('/')>0).map(m=>fold(m.folder));
 const remove=async tx=>{if(tx){pending.delete(tx);await fs.unlink(tx.path).catch(()=>{})}};
 const revoke=s=>{if(s&&sessions.get(s.sid)===s){sessions.delete(s.sid);s.stop.abort();void remove(s.tx)}};
 const current=s=>sessions.get(s.sid)===s&&clock()<s.until&&clock()<s.end&&members.device(s.device)===s.owner;
 function verify(s){if(!current(s)){revoke(s);throw new Problem(401,'连接已过期，请重新登录 OpenList')}}
 async function api(token,path,{data,put,abort}={}){
  const headers=token?{Authorization:token}:{};
  if(data)headers['Content-Type']='application/json';
  if(put)Object.assign(headers,{'Content-Type':'application/octet-stream','Content-Length':String(put.size),
    'As-Task':'false','Overwrite':'false','File-Path':encodeURIComponent(put.path)});
  const timeout=AbortSignal.timeout(put?600000:23000);
  const r=await fetch(new URL('/api/'+path,root),{method:put?'PUT':data?'POST':'GET',headers,
    signal:abort?AbortSignal.any([timeout,abort]):timeout,redirect:'error',duplex:'half',
    body:put?put.body:data?JSON.stringify(data):undefined});
  if(!r.ok){await r.body?.cancel();throw new Problem(r.status===401?401:502,'网盘请求失败，请检查登录状态')}
  const b=await json(r.body,3*MiB);
  const login=path==='auth/login';
  if(!login&&b?.code!==200&&b?.code!==401&&/file exists|already exists|同名|已存在/i.test(b?.message))
   throw new Problem(409,'已有同名文件或文件夹，请先改名');
  need(b?.code===200,login||b?.code===401?401:502,login?'账号、密码或动态验证码不正确':b?.code===401?'OpenList 登录已失效':/quota|capacity|空间|容量/i.test(b?.message)?'存储空间不足':'网盘暂时无法完成操作');
  return b.data
 }
 async function auth(s){
  const user=await api(s.token,'me',{abort:s.stop.signal});
  need(user?.role===2&&user.id===config.owner&&!user.disabled&&user.base_path==='/',401,'请使用中转站所属的 OpenList 管理员账号');
  verify(s)
 }
 async function login(device,owner,b){
  const now=clock(),recent=(attempts.get(owner)||[]).filter(t=>t>now-60000);
  need(recent.length<6,429,'尝试次数较多，请一分钟后再试');
  attempts.set(owner,[...recent,now]);
  need(b&&typeof b==='object');
  const {username,password,otp_code=''}=b;
  need([username,password].every(x=>typeof x==='string'&&x.length&&x.length<=512)&&typeof otp_code==='string'&&/^(?:[0-9]{6})?$/.test(otp_code));
  const login=await api(null,'auth/login',{data:{username,password,otp_code}});
  need(typeof login?.token==='string'&&login.token.length,401,'登录失败，请检查账号和验证码');
  const s={device,owner,token:login.token,sid:rand(),until:now+idle,end:now+4*3600000,stop:new AbortController()};
  sessions.set(s.sid,s);
  try{await auth(s)}catch(e){revoke(s);throw e}
  for(const a of sessions.values())if(a!==s&&a.device===device)revoke(a);
  return {session:s.sid,mounts:mounts.map(({id,label})=>({id,label}))}
 }
 async function list(s,m,find){
  const rows=[];
  for(let page=1;page<=100;page++){
   verify(s);
   const result=await api(s.token,'fs/list',{data:{path:m.folder,refresh:page===1,page,per_page:200},abort:s.stop.signal});
   verify(s);
   const files=result?.content||[];
   need(Array.isArray(files),502,'目录暂时不可用');
   for(const f of files){
    const item=parse(m,f);
    if(!item)continue;
    if(find&&item.id===find)return {...item,sign:f.sign};
    if(!find)rows.push(item)
   }
   if(!files.length||page*200>=result.total)break
  }
  if(find)throw expired();
  return rows.sort((a,b)=>b.created-a.created)
 }
 let localBusy=false;
 async function save(s,m,b,kind,size,body){
  verify(s);
  const {name,ttl}=b;
  need(validTTL(ttl)&&clean(name)&&int(size,Number.MAX_SAFE_INTEGER));
  const local=m.id==='local';
  if(local){need(!localBusy,409,'本机中转正在写入，请稍后再试');localBusy=true}
  try{
   if(local)need((await list(s,m)).reduce((n,x)=>n+x.size,size)<=LOCAL,413,'本机中转最多 5 GB，请先清理或改用云盘');
   verify(s);
   const start=Math.floor(Date.now()/1000);
   const key=['OT1',m.tag,start,ttl,rand(12),kind,Buffer.from(name).toString('base64url')].join('-')+'.bin';
   // Do not open a file before quota, available space and permissions pass.
   const file=kind==='f'?createReadStream(body):null;
   try{await api(s.token,'fs/put',{put:{body:file||body,size,path:m.folder+'/'+key},abort:s.stop.signal})}
   finally{file?.destroy()}
   verify(s);
   if(Date.now()>=(start+ttl)*1000)throw expired();
   return {sent:true}
  }finally{if(local)localBusy=false}
 }
 async function read(s,m,b,res){
  need(typeof b.id==='string'&&b.id.length>0&&b.id.length<260);
  const f=await list(s,m,b.id);
  verify(s);
  if(b.op==='remove'){
   need(b.confirm===true);
   await api(s.token,'fs/remove',{data:{dir:m.folder,names:[f.id]},abort:s.stop.signal});return {removed:true}
  }
  need(b.op==='download'?f.kind==='file':f.kind==='text'&&f.size<=MiB);
  return delivery(s,f,m.folder+'/'+f.id,res,b.op)
 }
 async function delivery(s,f,full,res,mode,target){
  need(typeof f.sign==='string'&&f.sign,502,'文件签名不可用，请刷新重试');
  const path='/p'+full.split('/').map(encodeURIComponent).join('/');
  const url=new URL(path,root);url.search=new URLSearchParams({sign:f.sign,force:'1',d:'1'});
  const io=new AbortController();
  const stalled=setTimeout(()=>io.abort(),90000);
  stalled.unref();
  const disconnect=()=>io.abort();
  res.once('close',disconnect);
  try{
   const reply=await fetch(url,{signal:AbortSignal.any([s.stop.signal,io.signal]),redirect:'error'});
   if(!reply.ok){await reply.body?.cancel();throw new Problem(502,'未能下载，请刷新后重试')}
   if(mode==='read'||mode==='drivePreview'){
    const data=await bytes(reply.body,f.size);verify(s);
    need(data.length===f.size,502,'内容不完整，请重试');
    if(f.expires<=Date.now())throw expired();
    if(mode==='drivePreview')return preview(f.name,data);
    return {text:data.toString('utf8'),rich:f.name==='富文本.html'}
   }
   let n=0,last=0,checked=clock();
   try{verify(s)}catch(e){await reply.body?.cancel();throw e}
   if(!target)res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':f.size,'Content-Disposition':'attachment'});
   await pipeline(reply.body,new Transform({transform(chunk,enc,cb){
    n+=chunk.length;
    const time=clock();
    if(time-checked>=100||n-last>=262144||n>=f.size){
     try{verify(s)}catch(e){cb(e);return}
     // A slow, active download is not idle. Only after rechecking account,
     // expiry and device may the session move forward, never past its cap.
     if(n>last){s.until=Math.min(time+idle,s.end);stalled.refresh()}
     last=n;checked=time
    }
    if(n>f.size||Date.now()>=f.expires||time>=s.until||time>=s.end||s.stop.signal.aborted)return cb(Error('interrupted'));
    cb(null,chunk)
   },flush(cb){cb(n===f.size?undefined:Error('truncated'))}}),target?createWriteStream(target.path,{flags:'r+'}):res);return null
  }finally{
   res.off('close',disconnect);
   clearTimeout(stalled);io.abort()
  }
 }
 // Short chunks respect the shared listener's 9 s request limit. Stage only
 // in private temporary storage and remove on finish, logout or timeout.
 async function part(req,s){
  const t=s.tx;
  need(t&&t.key===req.headers['x-batch']&&t.written===Number(req.headers['x-offset']),409,'上传已过期，请重新选择');
  const buf=await bytes(req,MiB);verify(s);
  need(buf.length&&t===s.tx&&t.written+buf.length<=t.size);
  // Reopening with append could resurrect a file removed by a concurrent logout.
  let fh;
  try{
   fh=await fs.open(t.path,'r+');
   for(let off=0;off<buf.length;){
    verify(s);
    const {bytesWritten}=await fh.write(buf,off,buf.length-off,t.written+off);
    need(bytesWritten,507,'临时空间不足');off+=bytesWritten
   }
  }finally{await fh?.close();verify(s)}
  need(s.tx===t,409,'分块已失效');t.written+=buf.length;t.until=clock()+180000;
  return {written:t.written}
 }
 async function perform(s,b,res){
  if(b.op==='logout'){revoke(s);return {closed:true}}
  if(b.op==='cancel'){const t=s.tx;need(!t||!b.batch||t.key===b.batch,409,'分块已失效');s.tx=null;await remove(t);return {canceled:true}}
  if(b.op==='finish'){
   const t=s.tx;need(t&&b.batch===t.key&&t.size===t.written,409,'上传尚未完成');
   s.tx=null;
   try{
    await auth(s);
    if(t.drive)return await edit(s,()=>drivePut(s,t.parent,t.name,t));
    return await save(s,t.mount,t,'f',t.size,t.path)
   }
   finally{await remove(t)}
  }
  if(b.op.startsWith('drive')||b.drive===true){
   await auth(s);
   return drive(s,b,res)
  }
  const m=mounts.find(x=>x.id===b.store);need(m);
  await auth(s);
  if(b.op==='list')return {rows:(await list(s,m)).slice(0,500)};
  if(['download','read','remove'].includes(b.op))return read(s,m,b,res);
  if(b.op==='text'){
   need(typeof b.text==='string'&&b.text.trim().length);
   const data=Buffer.from(b.text);
   need(data.length<=MiB,413,'文字最多 1 MB');
   return save(s,m,{name:b.rich===true?'富文本.html':'文字.txt',ttl:b.ttl},'t',data.length,data)
  }
  need(b.op==='begin'&&validTTL(b.ttl)&&clean(b.name)&&int(b.size,LOCAL));
  return begin(s,{mount:m,name:b.name,ttl:b.ttl,size:b.size})
 }
 async function begin(s,data){
  if(s.tx){await remove(s.tx);s.tx=null}
  const t=await reserve(s,data);
  s.tx=t;return {batch:t.key}
 }
 async function reserve(s,b){
  const disk=await fs.statfs(tmpdir());verify(s);
  const reserved=Array.from(pending).reduce((n,t)=>n+t.size-t.written,0);
  need(pending.size<3&&disk.bavail*disk.bsize-reserved-b.size>1024*MiB,507,'服务器临时空间不足');
  const t={...b,key:rand(),written:0,until:clock()+180000};
  t.path=join(tmpdir(),'station-'+t.key);
  pending.add(t);
  try{await fs.writeFile(t.path,'',{flag:'wx',mode:0o600});verify(s)}
  catch(e){await remove(t);throw e}
  return t
 }
 // Only the three top-level mounts are navigable at /. The local mount
 // doubles as a station, so hide OT1 items there, not its ordinary files.
 const hidden=full=>reservedFolders.some(r=>under(fold(full),r));
 function directory(path,rootOK=false){
  need(typeof path==='string'&&path.startsWith('/')&&Buffer.byteLength(path)<=3072&&
   (path==='/'?rootOK:path.split('/').length<=65&&path.slice(1).split('/').every(entry)),400,'请选择网盘中的文件夹');
  need(!hidden(path),409,'中转内容请通过中转站管理');
  return path
 }
 function target(path,name){
  need(entry(name),400,'请检查文件名或文件夹名称');
  const full=combine(path,name);
  need(!hidden(full)&&!reservedFolders.some(r=>under(r,fold(full))),409,'此目录受保护');
  return full
 }
 const call=async(s,op,data)=>{
  verify(s);
  const value=await api(s.token,op,{data,abort:s.stop.signal});
  verify(s);
  return value
 };
 async function pageOf(s,path,page,refresh,per_page=100){
  const a=await call(s,'fs/list',{path,page,per_page,refresh}),files=a?.content??[];
  need(Array.isArray(files)&&Number.isSafeInteger(a?.total)&&a.total>=0&&files.length<=per_page&&
    files.length===Math.min(per_page,Math.max(0,a.total-(page-1)*per_page)),502,'目录有变化，请刷新后重试');
  return {files,total:a.total}
 }
 // For mixed directories collapse hidden rows before slicing. Never return a
 // signed link, raw URL, upstream path, private metadata or a transfer file.
 async function driveList(s,b){
  const path=directory(b.path,true),{page=1,per_page=100,refresh=false}=b;
  need(int(page,1000000)&&per_page===100&&typeof refresh==='boolean',400,'请检查分页参数');
  const rows=[];
  const mixed=mounts.some(m=>fold(m.folder)===fold(path)||fold(m.folder.slice(0,m.folder.lastIndexOf('/')))===fold(path));
  let count=0;
  for(let i=mixed?1:page;;i++){
   need(!mixed||i<=200,413,'文件过多，请在网盘中分类后重试');
   const {files,total}=await pageOf(s,path,i,refresh&&(!mixed||i===1));
   for(const f of files){
    if(!entry(f?.name)||typeof f.is_dir!=='boolean'||hidden(combine(path,f.name)))continue;
    if(!mixed||Math.floor(count/100)===page-1){
     const time=typeof f.modified==='number'?f.modified:Date.parse(f.modified);
     rows.push({name:f.name,dir:f.is_dir,size:Number.isSafeInteger(f.size)&&f.size>=0?f.size:0,
      modified:Number.isSafeInteger(time)&&time>0?time:0})
    }
    count++
   }
   if(!mixed)return {rows,total:Math.max(0,total-files.length+rows.length)};
   if(i*100>=total)return {rows,total:count}
  }
 }
 // Mutations do not trust a client-supplied size, type or cached display row.
 // Enumerate through all pages on absence, fail closed on incomplete scans.
 async function lookup(s,path,name,unused=false){
  for(let i=1;i<=200;i++){
   const {files,total}=await pageOf(s,path,i,i===1);
   for(const f of files){
    if(typeof f?.name!=='string')throw new Problem(502,'目录数据不可用');
    if(unused)need(fold(f.name)!==fold(name),409,'已有同名文件或文件夹，请先改名');
    else if(f.name===name){
     need(typeof f.is_dir==='boolean',502,'文件信息不可用');
     return f
    }
   }
   if(i*100>=total){if(unused)return;throw new Problem(404,'文件已移动或不存在，请刷新')}
  }
  throw new Problem(413,'目录过大，请在网盘中分类后重试')
 }
 let editing=false;
 const transfers=new Map();
 async function edit(s,operation){
  need(!editing,409,'网盘正在写入，请稍后重试');
  editing=true;
  try{verify(s);return await operation()}finally{editing=false}
 }
 // OpenList 4.2 may enqueue copies/moves. Keep the source and destination
 // reserved across sessions until that provider job leaves the active list.
 async function unlocked(s,full){
  const name=fold(full);
  for(const [kind,jobs] of transfers){
   // Also prune after a burst of unrelated paths, even if no target repeats.
   if(jobs.length<32&&!jobs.some(job=>job.paths.some(x=>under(name,x)||under(x,name))))continue;
   const active=await call(s,'task/'+kind+'/undone');
   need(active==null||Array.isArray(active),502,'无法查询网盘任务');
   const ids=new Set((active||[]).map(t=>t.id));
   const waiting=jobs.filter(job=>job.ids.some(id=>ids.has(id)));
   transfers.set(kind,waiting);
   need(!waiting.some(job=>job.paths.some(x=>under(name,x)||under(x,name))),409,'网盘正在处理此文件，请稍后刷新')
  }
 }
 async function fresh(s,path,name){
  const full=target(path,name);
  await unlocked(s,full);
  await lookup(s,path,name,true);
  return full
 }
 async function drivePut(s,path,name,t){
  const full=await fresh(s,path,name);
  verify(s);
  const file=createReadStream(t.path);
  try{
   await api(s.token,'fs/put',{put:{path:full,body:file,size:t.size},abort:s.stop.signal});
   verify(s);
   return {sent:true}
  }finally{file.destroy()}
 }
 async function copyThroughStation(s,f,source,res,action){
  need(!f.is_dir&&int(f.size,LOCAL),413,'只能中转 5 GB 以内的非空文件');
  const t=await reserve(s,{size:f.size});
  try{
   await delivery(s,f,source,res,'stage',t);
   verify(s);
   if(f.expires<=Date.now())throw expired();
   await auth(s);
   return await action(t)
  }finally{await remove(t)}
 }
 async function drive(s,b,res){
  const {op,name}=b;
  if(op==='driveList')return driveList(s,b);
  const path=directory(b.path);
  const m=mounts.find(x=>x.id===b.store);
  if(op==='driveKeep'){
   need(m&&typeof b.id==='string'&&b.id.length>0&&b.id.length<260);
   const f=await list(s,m,b.id);
   need(f.kind==='file',400,'请先选择中转文件');
   await fresh(s,path,f.name);
   return copyThroughStation(s,f,m.folder+'/'+f.id,res,t=>edit(s,()=>drivePut(s,path,f.name,t)))
  }
  const full=target(path,name);
  if(op==='begin'&&b.drive===true){
   need(int(b.size,LOCAL),400,'请选择 5 GB 以内的非空文件');
   await fresh(s,path,name);
   return begin(s,{drive:true,parent:path,name,size:b.size})
  }
  if(op==='drivePreview'||op==='download'&&b.drive===true||op==='driveShare'){
   const f=await lookup(s,path,name);
   need(f.is_dir===false&&int(f.size,Number.MAX_SAFE_INTEGER),400,'请选择非空文件');
   if(op==='driveShare'){
    need(m&&validTTL(b.ttl)&&clean(name),400,'请检查中转位置、保留时间及文件名长度');
    return copyThroughStation(s,f,full,res,t=>save(s,m,b,'f',f.size,t.path))
   }
   if(op==='drivePreview'){
    const text=format(name)==='text';
    need(f.size<=(text?MiB:3*MiB),413,text?'文字过大，请下载查看':'图片过大，请下载查看')
   }
   return delivery(s,f,full,res,op)
  }
  need(['driveMkdir','driveRename','driveMove','driveCopy','driveRemove'].includes(op),400,'不支持的网盘操作');
  return edit(s,async()=>{
   if(op==='driveMkdir'){
    await fresh(s,path,name);
    await call(s,'fs/mkdir',{path:full});return {created:true}
   }
   await unlocked(s,full);
   const f=await lookup(s,path,name);
   if(op==='driveRemove'){
    need(b.confirm===true,400,'请先确认删除');
    if(f.is_dir)need((await pageOf(s,full,1,true)).total===0,409,'只能删除空文件夹');
    await call(s,'fs/remove',{dir:path,names:[name]});return {removed:true}
   }
   if(op==='driveRename'){
    await fresh(s,path,b.newName);
    await call(s,'fs/rename',{path:full,name:b.newName});return {renamed:true}
   }
   const dest=directory(b.dest);
   need(!under(fold(dest),fold(full))&&fold(path)!==fold(dest),409,'请选择其他目录，不能选择自身或子目录');
   const out=await fresh(s,dest,name),kind=op==='driveCopy'?'copy':'move';
   need((transfers.get(kind)?.length||0)<32,409,'正在处理较多网盘任务，请稍后再试');
   const result=await call(s,'fs/'+kind,{src_dir:path,dst_dir:dest,names:[name],overwrite:false});
   const ids=Array.isArray(result?.tasks)?result.tasks.map(t=>t?.id).filter(id=>typeof id==='string'&&id.length):[];
   if(ids.length){
    const jobs=transfers.get(kind)||[];
    jobs.push({ids,paths:[fold(full),fold(out)]});transfers.set(kind,jobs);
    return {queued:true}
   }
   return {queued:false}
  })
 }
 async function receive(req,res){
  let s,locked=false;
  try{
   need(req.method==='POST'&&!req.headers.origin,403,'仅支持智齿客户端');
   const device=req.headers['x-zhichi-install'],owner=members.device(device);
   need(owner,403,'请先完成智齿设备绑定');
   const chunk=req.url==='/v1/station/part';
   if(!chunk&&req.url==='/v1/station/login'){
    const out=await login(device,owner,await json(req,8192));return respond(res,200,{ok:true,...out,now:Date.now()})
   }
   s=sessions.get(req.headers['x-station-session']);
   need(s&&s.device===device,401,'请登录 OpenList');
   verify(s);s.until=clock()+idle;
   const b=chunk?null:await json(req,6*MiB+1024);
   need(b===null&&chunk||b&&typeof b.op==='string');
   if(b?.op!=='list'&&b?.op!=='driveList'&&b?.op!=='logout'){
    need(!s.busy,409,'有操作正在进行，请稍候');s.busy=locked=true
   }
   const out=chunk?await part(req,s):await perform(s,b,res);
   if(out&&b?.op!=='logout')verify(s);
   if(out)respond(res,200,{ok:true,...out,now:Date.now()})
  }catch(e){
   const code=e instanceof Problem?e.status:502;
   if(code===401&&s&&s.device===req.headers['x-zhichi-install'])revoke(s);
   respond(res,code,{ok:false,message:e instanceof Problem?e.message:'连接网盘失败，请稍后再试'})
  }finally{if(locked)s.busy=false}
 }
 function reap(){
  for(const s of sessions.values()){
   if(!current(s))revoke(s);
   else if(s.tx&&!s.busy&&clock()>=s.tx.until){void remove(s.tx);s.tx=null}
  }
 }
 return {receive,reap,close(){for(const s of sessions.values())revoke(s)}}
}
