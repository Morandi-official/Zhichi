import {lookup} from './reports.mjs';
import {readChime,chimeWriter} from './chime.mjs';
import {promises as fs,readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {metrics,carMetrics} from './metrics.mjs';
import {verifyAdmin} from './openlist.mjs';
import {issue} from './gifts.mjs';
import {release,download} from './release.mjs';

const names={blade:'双刃战士',ice:'坏蛋冰淇淋',box:'僵尸危机 3',drift:'漂移竞速',air:'飞机大战',papa:'老爹汉堡店历险记',slime:'史莱姆实验室',rabbit:'兔子过河',sand:'沙画消消消',tree:'圣诞树',bt:'BT 一起看',xt:'XT 一起看'};
const pages={'/admin/':['index.html','text/html'],'/admin/console.js':['console.js','application/javascript'],'/admin/console.css':['console.css','text/css']};
const cookie='__Host-zhichi',age=1800;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'X-Frame-Options':'DENY','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Resource-Policy':'same-origin',
 'Permissions-Policy':'microphone=(), camera=(), geolocation=()',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'"};
const id=bytes=>randomBytes(bytes).toString('hex');
function setCookie(res,value){
 res.setHeader('Set-Cookie',cookie+'='+value+'; Max-Age='+(value?age:0)+'; Path=/; Secure; HttpOnly; SameSite=Strict')
}
function reply(res,status,body){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
 res.end(JSON.stringify({ok:status===200,...body}))
}
const fail=(res,status,message)=>reply(res,status,{message});
async function data(req){
 let text='';
 req.setEncoding('utf8');
 for await(const chunk of req){
   if(text.length+chunk.length>4096)return;
   text+=chunk
 }
 const b=JSON.parse(text);
 if(b&&typeof b==='object'&&!Array.isArray(b))return b
}
function auditLog(dir){
 const path=join(dir,'admin-audit.json');
 let queue=Promise.resolve(),entries;
 const read=async()=>{
   if(entries)return entries;
   try{
     const f=await fs.lstat(path);
     if(!f.isFile()||f.size>131072)throw Error('audit');
     const d=JSON.parse(await fs.readFile(path,'utf8'));
     if(!Array.isArray(d))throw Error('audit');
     entries=d.slice(0,250)
   }catch(e){if(e.code!=='ENOENT')throw e;entries=[]}
   return entries
 };
 const add=(action,detail)=>{
   const op=queue.then(async()=>{
     const next=[{action,detail,at:Date.now()},...(await read())].slice(0,250);
     const tmp=path+'.'+id(10);
     try{
       await fs.writeFile(tmp,JSON.stringify(next),{mode:0o600,flag:'wx'});
       await fs.rename(tmp,path);entries=next
     }finally{await fs.unlink(tmp).catch(()=>{})}
   });
   queue=op.catch(()=>{});
   return op
 };
 return {add,async recent(){await queue;return (await read()).slice(0,60)}}
}

export function createAdmin({dir,origin,openlist='http://127.0.0.1:5244',hub,day,previews,onChime}){
 if(!dir||new URL(origin).protocol!=='https:'||new URL(origin).origin!==origin)throw Error('admin configuration');
 const host=new URL(origin).host;
 const files=typeof __ZHICHI_ADMIN_FILES__!=='undefined'?__ZHICHI_ADMIN_FILES__:
   Object.fromEntries(Object.values(pages).map(([file])=>[file,readFileSync(join('server/admin/public',file),'utf8')]));
 const sessions=new Map(),labels=new WeakMap(),limits=new Map(),audit=auditLog(dir);
 const setChime=chimeWriter(dir,audit,onChime);
 function allow(k,n,ms){
   const now=Date.now(),ticks=limits.get(k)||[];
   while(ticks.length&&ticks[0]<=now-ms)ticks.shift();
   if(ticks.length>=n)return false;
   if(limits.size>=256&&!limits.has(k)){
     for(const [ip,q] of limits)if(q.at(-1)<=now-600000)limits.delete(ip);
     if(limits.size>=256)return false
   }
   ticks.push(now);limits.set(k,ticks);return true
 }
 function label(room){
   if(!labels.has(room))labels.set(room,id(6).toUpperCase());
   return labels.get(room)
 }
 async function snapshot(){
   const g=hub.gifts;
   const [disk,rows,apk,events,enabled,car,chime]=await Promise.all([fs.statfs(dir),metrics(dir).catch(()=>[]),release(dir),audit.recent(),g.ready,carMetrics(dir).catch(()=>[]),readChime(dir).catch(()=>false)]);
   const unit=disk.bsize/1048576;
   const rooms=[...hub.rooms.values()].map(r=>({
     id:label(r),game:names[r.cinema?.app]||names[r.spectate?.game]||names[r.game]||'好友房间',
     online:r.p.filter(p=>p?.ws?.readyState===1).length,call:!!r.call?.active,
     playing:r.phase==='play'||r.phase==='count'||!!r.spectate||!!r.cinema?.active
   }));
   return {now:Date.now(),uptime:Math.floor(process.uptime()),rss:Math.round(process.memoryUsage().rss/1048576),
     storage:{free:Math.floor(disk.bavail*unit),total:Math.floor(disk.blocks*unit)},peers:hub.clients.size,
     day:day.sockets.clients.size,previews:previews.clients.size,rooms,metrics:rows,car,release:apk,audit:events,chime,
     gifts:{enabled,total:g.byId.size,used:g.used.size,items:enabled?[...g.byId.values()].slice(-100).reverse().map(({id,coins})=>({id,coins,used:g.used.has(id)})):[]}}
 }
 async function route(req,res){
   for(const [key,value] of Object.entries(headers))res.setHeader(key,value);
   if(!req.socket.encrypted||req.headers.host!==host)return fail(res,403,'需要安全连接');
   const {url,method,headers:h}=req;
   if(method==='GET'&&url==='/admin'){res.writeHead(302,{Location:'/admin/'});res.end();return}
   if(method==='GET'&&Object.hasOwn(pages,url)){
     const [name,mime]=pages[url];res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});res.end(files[name]);return
   }
   const now=Date.now();
   for(const [sid,s] of sessions)if(s.expires<=now)sessions.delete(sid);
   const sid=/(?:^|;\s*)__Host-zhichi=([a-f0-9]{64})(?:;|$)/.exec(h.cookie||'')?.[1];
   const s=sessions.get(sid);
   if(method==='GET'&&url==='/admin/friends.webp'){
     if(!s)return fail(res,401,'请登录');
     const path=join(dir,'admin-release','friends.webp'),stat=await fs.lstat(path);
     if(!stat.isFile()||stat.size>1048576)return fail(res,404,'头像暂不可用');
     const bytes=await fs.readFile(path);
     if(createHash('sha256').update(bytes).digest('hex')!=='952cc5ebfd2005db7b4eb68d2c09cabf8d4aa965bca8d52021c8f52802e06489')return fail(res,404,'头像校验失败');
     res.writeHead(200,{'Content-Type':'image/webp'});return res.end(bytes)
   }
   if(method==='GET'&&url.startsWith('/admin/file/')){
     if(!s||!s.link||s.link.url!==url||s.link.until<=now)return fail(res,401,'下载已过期');
     const key=s.link.sha;s.link=null;
     const apk=await release(dir);
     if(!apk||apk.sha256!==key)return fail(res,409,'版本已更新，请刷新');
     return download(dir,apk,res)
   }
   if(!/^\/admin\/api\/(login|logout|status|report|issue|closeRoom|download|users|grant|invite|chime)$/.test(url))return fail(res,404,'无此页面');
   if(method!=='POST'||h.origin!==origin||h['x-zhichi-admin']!=='1'||
     !/^application\/json(?:\s*;|$)/i.test(h['content-type']||'')||
     (h['sec-fetch-site']&&h['sec-fetch-site']!=='same-origin'))return fail(res,403,'请从管理页面发起');
   const op=url.split('/').at(-1);
   if(op!=='login'&&!s)return fail(res,401,'请登录');
   if(Number(h['content-length'])>4096)return fail(res,413,'参数过长');
   const b=await data(req).catch(()=>null);
   if(!b)return fail(res,400,'参数不正确');
   if(op==='login'){
     const ip=req.socket.remoteAddress;
     if(!allow(ip,5,300000)||!allow('all',16,300000))return fail(res,429,'尝试过于频繁，稍后再试');
     const valid=await verifyAdmin(openlist,b).catch(()=>null);
     if(valid===null)return fail(res,503,'暂时无法连接网盘登录服务');
     if(!valid)return fail(res,401,'请检查管理员身份、密码和动态口令');
     limits.delete(ip);
     await audit.add('登录','OpenList 管理员');
     sessions.delete(sid);
     if(sessions.size>=12)sessions.delete(sessions.keys().next().value);
     const next=id(32);sessions.set(next,{expires:Date.now()+age*1000});
     setCookie(res,next);return reply(res,200,{})
   }
   if(op==='logout'){
     sessions.delete(sid);setCookie(res,'');await audit.add('退出','管理会话已结束');return reply(res,200,{})
   }
   if(!allow('panel',120,60000))return fail(res,429,'操作过于频繁');
   if(['users','grant','invite'].includes(op)&&!hub.members)return fail(res,503,'此环境未设置用户管理');
   if(op==='users'){
     const users=hub.members.users();
     for(const user of users)user.online=Array.from(hub.clients).some(p=>p.member===user.id&&p.hello&&
       !p.revoked&&!p.hidden&&p.ws?.readyState===1);
     return reply(res,200,{users,now:Date.now()})
   }
   if(op==='status')return reply(res,200,await snapshot());
   if(op==='report'){
     if(typeof b.receipt!=='string'||!/^[0-9A-F]{8}$/.test(b.receipt))return fail(res,400,'请输入八位回执号');
     if(!allow('reports',12,60000))return fail(res,429,'请稍后再查询');
     await audit.add('查询沙画诊断','按回执号查询');
     const report=await lookup(dir,b.receipt);
     return report?reply(res,200,{report}):fail(res,404,'七天内没有找到该回执')
   }
   if(op==='download'){
     const apk=await release(dir);
     if(!apk)return fail(res,404,'暂时没有安装包');
     await audit.add('请求下载',apk.name);
     s.link={url:'/admin/file/'+id(16),until:now+60000,sha:apk.sha256};
     return reply(res,200,{url:s.link.url})
   }
   if(b.confirm!==true)return fail(res,400,'需要确认操作');
   if(op==='chime'){
     if(sessions.get(sid)!==s||s.expires<=Date.now())return fail(res,401,'请登录');
     if(!allow('chime-write',20,60000))return fail(res,429,'操作频繁，请稍后再试');
     const {status,message,chime}=await setChime(b);
     return status===200?reply(res,200,{now:Date.now(),chime}):fail(res,status,message)
   }
   if(op==='grant'||op==='invite'){
     if(!allow('member-write',20,60000))return fail(res,429,'请稍后再试');
     const result=op==='grant'?hub.members.grant(b):hub.members.invite(b);
     if(!result.ok)return fail(res,400,result.error);
     if(op==='grant')hub.notifyUser(b.user);
     if(!result.duplicate)await audit.add(op==='grant'?'定向发放':result.revoked?'作废换机码':b.first?'生成首次绑定换机码':'生成换机码',
       '成员 '+b.user+(op==='grant'?' · 订单 '+result.id.slice(0,8):'')).catch(()=>{});
     return reply(res,200,result)
   }
   if(op==='closeRoom'){
     const r=[...hub.rooms.values()].find(room=>label(room)===b.id);
     if(!r)return fail(res,404,'房间已结束');
     await audit.add('请求关闭房间',label(r));
     if(hub.rooms.get(r.code)!==r)return fail(res,409,'房间已变化');
     for(const peer of [...r.p])if(peer?.room===r)hub.leave(peer,true);
     return reply(res,200,{})
   }
   if(!Number.isInteger(b.count)||b.count<1||b.count>10||b.coins!==500)return fail(res,400,'每次可生成 1 至 10 份，每份 500 金币');
   if(!allow('gifts',6,60000))return fail(res,429,'请稍后再生成');
   await audit.add('申请兑换码',b.count+' 份，每份 500 金币');
   const {codes,ids}=await issue(hub.gifts,b.count);
   await audit.add('兑换码已生成','编号 '+ids.join('、')).catch(()=>{});
   return reply(res,200,{codes})
 }
 return (req,res)=>route(req,res).catch(()=>{if(res.headersSent)res.destroy();else fail(res,503,'服务繁忙，请刷新核对操作结果')})
}
