// A bounded client of OpenList's loopback API. Admin tokens and signed URLs
// never leave this process. No request can choose an upstream, path or user.
import {randomBytes} from 'node:crypto';
import {readFileSync,createReadStream,promises as fs} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';

const MiB=1048576, LOCAL=5120*MiB, idle=30*60*1000;
const rand=(n=24)=>randomBytes(n).toString('hex');
const clean=n=>typeof n==='string'&&n.trim()!==''&&n!=='.'&&n!=='..'&&
 !/[\u0000-\u001f\u007f/\\\u202a-\u202e\u2066-\u2069]/u.test(n)&&Buffer.byteLength(n)<=135&&Buffer.from(n).toString()===n;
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
  need(typeof f.sign==='string'&&f.sign,502,'文件签名不可用，请刷新重试');
  const path='/p'+m.folder.split('/').map(encodeURIComponent).join('/')+'/'+f.id;
  const url=new URL(path,root);url.search=new URLSearchParams({sign:f.sign,force:'1',d:'1'});
  const io=new AbortController();
  const stalled=setTimeout(()=>io.abort(),90000);
  stalled.unref();
  const disconnect=()=>io.abort();
  res.once('close',disconnect);
  try{
   const reply=await fetch(url,{signal:AbortSignal.any([s.stop.signal,io.signal]),redirect:'error'});
   if(!reply.ok){await reply.body?.cancel();throw new Problem(502,'未能下载，请刷新后重试')}
   if(b.op==='read'){
    const data=await bytes(reply.body,MiB);verify(s);
    need(data.length===f.size,502,'内容不完整，请重试');
    if(f.expires<=Date.now())throw expired();
    return {text:data.toString('utf8'),rich:f.name==='富文本.html'}
   }
   let n=0,last=0,checked=clock();
   try{verify(s)}catch(e){await reply.body?.cancel();throw e}
   res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':f.size,'Content-Disposition':'attachment'});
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
   },flush(cb){cb(n===f.size?undefined:Error('truncated'))}}),res);return null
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
   try{await auth(s);return await save(s,t.mount,t,'f',t.size,t.path)}
   finally{await remove(t)}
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
  if(s.tx){await remove(s.tx);s.tx=null}
  const disk=await fs.statfs(tmpdir());verify(s);
  const reserved=Array.from(pending).reduce((n,t)=>n+t.size-t.written,0);
  need(pending.size<3&&disk.bavail*disk.bsize-reserved-b.size>1024*MiB,507,'服务器临时空间不足');
  const t={key:rand(),mount:m,name:b.name,ttl:b.ttl,size:b.size,written:0,until:clock()+180000};
  t.path=join(tmpdir(),'station-'+t.key);
  s.tx=t;pending.add(t);
  try{await fs.writeFile(t.path,'',{flag:'wx',mode:0o600});verify(s)}
  catch(e){await remove(t);s.tx=null;throw e}
  return {batch:t.key}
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
   if(b?.op!=='list'&&b?.op!=='logout'){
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
