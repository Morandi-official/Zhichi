// First enrolment after loss of a legacy install. All listeners are local,
// OpenList is a stub, and the two accounts and their data are disposable.
import './saves-loopback.cjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {request} from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import WebSocket from 'ws';
import {Members} from '../server/admin/members.mjs';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';

process.umask(0o077);
const host='127.0.0.1',origin='https://'+host,app='https://appassets.androidplatform.net';
const hex=(n=16)=>randomBytes(n).toString('hex');
const digest=s=>createHash('sha256').update(s).digest('hex');
const a={name:'测试样本甲',avatar:7,key:hex()},b={name:'测试样本乙',avatar:4,key:hex()};
const fresh={name:'新安装',avatar:1,key:hex(),device:hex(32),repair:true};
const credentials={username:'admin',password:hex()},token=hex();
const dir=await mkdtemp(join(tmpdir(),'member-recovery-'));
const clients=new Set(),secret=[a.key,b.key,fresh.key,fresh.device,token,credentials.password];
let svc,members,port,tls,cookie='';
async function body(r){
 let text='';
 for await(const chunk of r)text+=chunk;
 return text;
}
const open=createServer(async(req,res)=>{
 const send=data=>res.end(JSON.stringify({code:data?200:401,data}));
 if(req.url==='/api/auth/login'){
  const m=JSON.parse(await body(req));
  return send(m.username===credentials.username&&m.password===credentials.password?{token}:null);
 }
 send(req.url==='/api/me'&&req.headers.authorization===token?{username:'admin',role:2}:null);
});
async function start(){
 members=new Members(dir);
 svc=listen(catalog,{dir,tls,members,adminOrigin:origin,openlist:'http://'+host+':'+open.address().port});
 await once(svc.srv,'listening');
 assert.equal(svc.srv.address().address,host);
 port=svc.srv.address().port;
 cookie='';
 await admin('login',credentials);
 assert(cookie);
}
async function stop(){
 for(const ws of clients)ws.terminate();
 if(svc){
  const stopped=once(svc.srv,'close');
  svc.close();svc.srv.closeAllConnections();await stopped;
  svc=null;
 }
 members?.close();members=null;
}
async function post(path,data,expected=200){
 const ui=path.startsWith('/admin/'),payload=Buffer.from(JSON.stringify(data));
 const req=request({host,port,path,method:'POST',agent:false,ca:tls.cert,headers:{
  Host:host,'Content-Length':payload.length,...(ui?{Origin:origin,Cookie:cookie,
   'X-Zhichi-Admin':'1','Content-Type':'application/json'}:path==='/v1/day/widget'?{'Content-Type':'application/json'}:
   {Origin:app,'Content-Type':'text/plain;charset=UTF-8'})
 }});
 req.setTimeout(4000,()=>req.destroy(Error('local HTTPS timeout')));
 const response=once(req,'response');req.end(payload);
 const [res]=await response,text=await body(res);
 assert.equal(res.statusCode,expected,path+' status '+res.statusCode);
 if(ui)assert(!secret.some(value=>text.includes(value)),'Credential leaked into admin response');
 if(path==='/admin/api/login')cookie=res.headers['set-cookie'][0].split(';')[0];
 return expected===200?JSON.parse(text):null;
}
const admin=(op,data={},expected)=>post('/admin/api/'+op,data,expected);
const users=async()=> (await admin('users')).users;
const feed=({key,device},pair,expected)=>post('/v1/day/feed',{key,device,pair,op:'list'},expected);
async function connect(channel){
 const ws=new WebSocket('wss://'+host+':'+port+'/v1/'+channel,{ca:tls.cert,origin:app,handshakeTimeout:3500});
 clients.add(ws);
 const frames=[];
 ws.on('message',data=>frames.push(JSON.parse(data)));
 ws.on('close',status=>{clients.delete(ws);frames.push({closed:status})});
 await once(ws,'open');
 const send=data=>ws.send(JSON.stringify(data));
 async function take(type){
  for(let i=0;i<350;i++){
   const index=frames.findIndex(m=>m.t===type||m.op===type||type==='closed'&&m.closed);
   if(index>=0)return frames.splice(index,1)[0];
   if(ws.readyState===WebSocket.CLOSED)break;
   await sleep(10);
  }
  throw Error('Missing '+channel+' '+type);
 }
 return {send,take};
}
async function hello(user,channel='play'){
 const c=await connect(channel);
 c.send(channel==='play'?{t:'hello',v:2,...user}:{op:'hello',q:1,...user});
 return c;
}
async function denied(user){
 const c=await hello(user);
 await c.take('denied');
 assert.equal((await c.take('closed')).closed,4403);
}

try{
 const path=join(dir,'test.key');
 const cert=execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
  '-nodes','-days','1','-keyout',path,'-subj','/CN='+host,'-addext','subjectAltName=IP:'+host],{stdio:['ignore','pipe','pipe']});
 tls={cert,key:await readFile(path)};
 const seed=[a,b].map(({key,name,avatar})=>({name,avatar,owner:digest('zhichi-day-v1/'+key)}));
 await writeFile(join(dir,'members-seed.json'),JSON.stringify(seed));
 open.listen(0,host);await once(open,'listening');
 await start();
 const old=await hello(a);await old.take('hello');
 const ja=await hello(a,'day'),jb=await hello(b,'day');
 await ja.take('state');await jb.take('state');
 ja.send({op:'invite',q:2});
 jb.send({op:'join',q:2,code:(await ja.take('state')).code});
 const {pair}=await jb.take('state');
 assert(pair&&(await ja.take('state')).pair===pair);
 const entry={date:'2026-12-01',note:'恢复前的记录',items:[],after:[],sky:1,end:null};
 ja.send({op:'put',q:3,pair,entry});await ja.take('change');
 const text='恢复前的动态';
 await post('/v1/day/feed',{op:'publish',key:a.key,pair,text,mood:2,nonce:hex(),media:[]});
 assert.equal((await feed(b,pair)).posts[0].mine,false);

 const [prior,partner]=await users(),user=prior.id;
 assert(!prior.device&&prior.inviteExpires===0&&prior.name===a.name);
 const reward={target:'native',coins:300,items:[1,0,2],tickets:2};
 const {id}=await admin('grant',{user,confirm:true,request:hex(),...reward});
 await admin('invite',{user,confirm:true},400);
 const first={user,confirm:true,first:true,expectedExpires:0};
 const canceled=await admin('invite',first);
 assert(/^[A-Z2-9]{12}$/.test(canceled.code));secret.push(canceled.code);
 assert((await admin('invite',{...first,revoke:true,expectedExpires:canceled.expires})).revoked);
 await denied({...fresh,invite:canceled.code});
 assert.equal((await users())[0].inviteExpires,0);
 assert((await feed(a,pair)).posts[0].mine);
 const superseded=await admin('invite',first);
 secret.push(superseded.code);
 await sleep(5);
 const {code,expires}=await admin('invite',{...first,expectedExpires:superseded.expires});
 await denied({...fresh,invite:superseded.code});
 await admin('invite',{...first,revoke:true,expectedExpires:superseded.expires},400);
 assert(/^[A-Z2-9]{12}$/.test(code)&&expires>Date.now()&&expires<=Date.now()+600000);
 secret.push(code);
 await admin('invite',first,400); // Stale tab cannot silently replace the outstanding code.
 assert.equal((await users())[0].inviteExpires,expires);
 await denied({...b,device:hex(32),invite:code});
 const activation=await hello({...fresh,invite:code});
 const {user:profile}=await activation.take('recover');
 assert(profile.name===a.name&&profile.avatar===a.avatar&&/^[a-f0-9]{32}$/.test(profile.key));
 assert(profile.key!==a.key&&profile.key!==fresh.key);
 secret.push(profile.key);
 const restored={...profile,device:fresh.device};
 for(const c of [old,ja])assert.equal((await c.take('closed')).closed,4403);
 await denied(a);await denied({...a,device:hex(32)});await denied({...a,device:fresh.device,repair:true});
 await denied({...fresh,device:hex(32),invite:code});
 await feed(a,pair,403);
 await admin('invite',first,400);
 const [current,other]=await users();
 assert(current.id===user&&current.device&&current.inviteExpires===0);
 assert(other.id===partner.id&&!other.device&&other.inviteExpires===0);
 assert.equal(current.grants[0].id,id);
 assert.equal(current.grants[0].claimed,null);

 // Reopen the original seed and stores to catch volatile identity mappings.
 await stop();await start();
 await denied(a);
 const player=await hello(restored);
 await player.take('hello');
 assert.deepEqual((await player.take('member')).grants,[{id,...reward}]);
 const day=await hello(restored,'day'),state=await day.take('state');
 assert(state.pair===pair&&state.peer.name===b.name);
 assert(state.entries[0].mine);assert.deepEqual(state.entries[0].entry,entry);
 for(const [person,mine] of [[restored,true],[b,false]]){
  const {posts}=await feed(person,pair);
  assert.equal(posts[0].mine,mine);assert.equal(posts[0].text,text);
 }
 const widget=await post('/v1/day/widget',{key:restored.key,device:restored.device,pair,patches:[]});
 assert(widget.pair===pair&&widget.posts[0].mine);
 player.send({t:'claim',id});
 assert.deepEqual((await player.take('member')).grants,[]);
 const [final]=await users();
 assert(final.id===user&&final.online&&final.grants[0].claimed>0);
 // An ordinary login by the original owner wins a race against an
 // outstanding first-device code. That code must not become a transfer.
 const staged=await admin('invite',{...first,user:partner.id});
 secret.push(staged.code);
 const original=await hello({...b,device:hex(32)});
 await original.take('hello');
 await denied({...fresh,device:hex(32),invite:staged.code});
 const right=(await users())[1];
 assert(right.device&&right.id===partner.id&&right.inviteExpires===0);
 await admin('status');
 console.log('PASS legacy first binding: invite, revocation, restart, identity, Day pair, notes, feed, widget and reward');
}finally{
 await stop();
 if(open.listening){open.closeAllConnections();await new Promise(resolve=>open.close(resolve))}
 await rm(dir,{recursive:true,force:true});
}
