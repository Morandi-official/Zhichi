// Run via isolated-wire.sh. Never open a genuine login service or an existing
// server state directory. Authenticate only two generated test profiles.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';

process.umask(0o077);
const here=dirname(fileURLToPath(import.meta.url));
assert.equal(process.cwd(),dirname(here));
import {tmpdir} from 'node:os';
const host='127.0.0.1',allowed=new Set();
const originalListen=net.Server.prototype.listen;
const originalConnect=net.Socket.prototype.connect;
net.Server.prototype.listen=function(port,address,...rest){
 assert.equal(port,0);
 assert.ok(address===host||address==='0.0.0.0');
 return originalListen.call(this,0,host,...rest);
};
net.Socket.prototype.connect=function(...args){
 const arg=Array.isArray(args[0])?args[0][0]:args[0];
 const {host:dst,port}=typeof arg==='object'?arg:{host:args[1],port:args[0]};
 assert.ok(dst===host&&allowed.has(Number(port)),'Not a test listener');
 return originalConnect.apply(this,args);
};
const {default:WebSocket}=await import('ws');
const {Members}=await import('../server/admin/members.mjs');
const {listen}=await import('../server/network.mjs');
const {catalog}=await import('../web/catalog.js');
const dir=await mkdtemp(join(tmpdir(),'wire-'));
const origin='https://'+host,app='https://appassets.androidplatform.net';
const random=(n=16)=>randomBytes(n).toString('hex');
const hash=s=>createHash('sha256').update(s).digest('hex');
const owner=p=>hash('zhichi-day-v1/'+p.key);
const A={name:'云端样本甲',avatar:7,key:random(),device:random(32),build:142};
const B={name:'云端样本乙',avatar:3,key:random(),device:random(32),build:142};
const E={...A,key:random(),device:random(32)};
const legacy=({name,avatar,key})=>({name,avatar,key});
const password=random(),token=random(),account={username:'admin',password,otp_code:'123456'};
const hidden=[password,token,A.key,B.key,A.device,B.device,E.key,E.device,owner(A),owner(B)];
const scrub=s=>{for(const value of hidden)assert(!s.includes(value),'Unexpected credential in API response')};
const body=async req=>{
 const chunks=[];
 for await(const c of req)chunks.push(c);
 return Buffer.concat(chunks).toString('utf8');
};
const open=http.createServer(async(req,res)=>{
 res.setHeader('Content-Type','application/json');
 const send=(code,data)=>res.end(JSON.stringify({code,data}));
 if(req.method==='POST'&&req.url==='/api/auth/login'){
  const m=JSON.parse(await body(req));
  if(m.password!==password||m.otp_code!==account.otp_code||!['reader','admin'].includes(m.username))return send(401);
  return send(200,{token:token+'-'+m.username});
 }
 if(req.method==='GET'&&req.url==='/api/me'){
  const id=req.headers.authorization;
  if(id===token+'-admin')return send(200,{username:'admin',id:1,role:2});
  if(id===token+'-reader')return send(200,{username:'reader',id:2,role:0});
  return send(401);
 }
 return send(404);
});
let ca,tls,port,svc,members,cookie='',openlist;
const clients=new Set();
async function start(){
 members=new Members(dir);
 svc=listen(catalog,{dir,tls,adminOrigin:origin,openlist,members});
 await once(svc.srv,'listening');
 assert.equal(svc.srv.address().address,host);
 port=svc.srv.address().port;allowed.add(port);
 assert.equal(await svc.hub.gifts.ready,true);
}
async function stop(){
 if(!svc)return;
 for(const c of clients)c.terminate();
 const closed=once(svc.srv,'close');
 svc.close();svc.srv.closeAllConnections();
 await closed;
 members.close();members=null;svc=null;allowed.delete(port);
}
async function post(path,obj,headers={}){
 const data=Buffer.from(JSON.stringify(obj));
 const req=https.request({hostname:host,port,path,method:'POST',headers:{
  Host:host,'Content-Type':'application/json','Content-Length':String(data.length),...headers
 },ca,agent:false});
 req.setTimeout(3500,()=>req.destroy(Error('local HTTPS timeout')));
 const response=once(req,'response');req.end(data);
 const [res]=await response,text=await body(res);
 scrub(text);
 const json=res.headers['content-type']?.includes('application/json')&&text?JSON.parse(text):null;
 return {status:res.statusCode,json,text,headers:res.headers};
}
function status(r,expected=200){
 assert.equal(r.status,expected,'Unexpected HTTP response: '+r.status+' '+r.text.slice(0,100));
 return r.json;
}
async function admin(op,b={},auth=cookie,headers={}){
 return post('/admin/api/'+op,b,{Origin:origin,'X-Zhichi-Admin':'1',...(auth?{Cookie:auth}:{}),...headers});
}
async function login(){
 const r=await admin('login',account,'');
 assert.equal(status(r).ok,true);
 const value=r.headers['set-cookie']?.[0];
 assert.match(value,/^__Host-zhichi=[0-9a-f]{64};/);
 for(const tag of ['HttpOnly','Secure','SameSite=Strict','Path=/'])assert.ok(value.includes(tag));
 cookie=value.split(';')[0];
}
async function users(){
 const data=status(await admin('users'));
 assert.equal(data.users.length,2);
 return data.users;
}
async function find(id){const row=(await users()).find(u=>u.id===id);assert(row);return row}
async function eventually(fn,label){
 for(let attempt=0;attempt<30;attempt++){
  const v=await fn();if(v)return v;
  await sleep(40);
 }
 throw Error('Timeout: '+label);
}
async function ws(path){
 const client=new WebSocket('wss://'+host+':'+port+path,{origin:app,ca,handshakeTimeout:2200,perMessageDeflate:false});
 clients.add(client);
 const messages=[];
 let ended=0;
 client.on('message',(raw,binary)=>{if(!binary)messages.push(JSON.parse(raw.toString()))});
 client.on('close',code=>{clients.delete(client);ended=code});
 client.on('error',()=>{});
 await once(client,'open');
 const send=obj=>client.send(JSON.stringify(obj));
 async function take(label,match){
  for(let i=0;i<350;i++){
   const j=messages.findIndex(match);
   if(j!==-1)return messages.splice(j,1)[0];
   if(ended)break;
   await sleep(10);
  }
  throw Error('Missing '+label+'; close='+ended+'; received '+messages.map(x=>x.op||x.t).join(','));
 }
 const next=t=>take(t,m=>m.t===t);
 async function close(){if(!ended){client.close();await eventually(()=>ended,'client close')}}
 return {send,take,next,messages,close,ended:()=>ended};
}
async function play(p){
 const c=await ws('/v1/play');
 c.send({t:'hello',v:2,flash:1,call:1,sand:1,spectate:1,...p});
 return c;
}
async function enter(p){
 const c=await play(p);
 assert.equal((await c.next('hello')).v,2);
 if(p.device){
  const frame=await c.next('member');
  assert.equal(frame.ok,true);assert(Array.isArray(frame.grants));
  c.grants=frame.grants;
  scrub(JSON.stringify(frame));
 }
 return c;
}
async function refuse(p){
 const c=await play(p);
 await eventually(()=>c.ended(),'denied play closed');
 assert.equal(c.ended(),4403);
 assert(!c.messages.some(m=>['member','hello','recover'].includes(m.t)));
}
async function recovered(p,want){
 const c=await play(p);
 const m=await c.next('recover');
 assert.deepEqual(m.user,legacy(want));
 assert(!c.messages.some(item=>item.t==='hello'||item.t==='member'));
 await c.close();
}
let tick=0;
async function barrier(c){
 c.send({t:'ping',time:++tick});
 assert.equal((await c.next('pong')).time,tick);
}
async function journal(p,valid=true){
 const c=await ws('/v1/day');
 let q=0;
 async function action(op,args={}){
  c.send({op,q:++q,...args});
  const m=await c.take('journal '+op,m=>m.op==='ack'&&m.q===q);
  assert(!m.error,'Journal '+op+' rejected');
  return c.take('journal state',m=>m.op==='state');
 }
 c.action=action;
 if(!valid){
  c.send({op:'hello',q:1,...p});
  await eventually(()=>c.ended()||c.messages.some(m=>m.op==='ack'&&m.error),'unauthorized journal hello');
  assert(!c.messages.some(m=>m.op==='state'));await c.close();return;
 }
 c.state=await action('hello',p);
 return c;
}
const feed=(p,pair='',op='list',extra={})=>post('/v1/day/feed',{key:p.key,device:p.device,pair,op,...extra},
 {Origin:app,'Content-Type':'text/plain;charset=UTF-8'});
const widget=(p,pair)=>post('/v1/day/widget',{key:p.key,device:p.device,pair,patches:[]});
const sandExit=p=>post('/v1/sand-exit',{api:35,build:142,model:'SYNTHETIC',page:4,code:36,exit:''},
 p?.device?{'X-Zhichi-Install':p.device}:{});
const inventory={
 native:{coins:5200,passed:4,items:[1,2,3],tickets:2,at:Date.now()},
 recovery:{coins:99,passed:2,items:[2,0,3],tickets:0,at:Date.now()},
 slots:{blade:{count:1,size:88}}
};
async function sendInventory(c,data=inventory){
 c.send({t:'inventory',...data});await barrier(c);
}
async function claim(c,id){
 c.send({t:'claim',id});await barrier(c);
}
const grant=(user,overrides={})=>({request:random(),confirm:true,user,target:'native',coins:250,items:[1,2,0],tickets:2,...overrides});
function verifyGrant(actual,order,id){
 const {target,coins,items,tickets}=order;
 assert.deepEqual(actual,{id,target,coins,items,tickets});
}
async function run(){
 const keyfile=join(dir,'test.key');
 ca=execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','1','-keyout',keyfile,'-subj','/CN='+host,'-addext','subjectAltName=IP:'+host],{stdio:['ignore','pipe','pipe']});
 tls={key:await readFile(keyfile),cert:ca};
 await writeFile(join(dir,'members-seed.json'),JSON.stringify([A,B].map(p=>({owner:owner(p),name:p.name,avatar:p.avatar}))),{mode:0o600,flag:'wx'});
 await writeFile(join(dir,'sand-gifts.json'),JSON.stringify([{id:'001',coins:500,sha256:hash('SANDBOX012345678')}]),{mode:0o600,flag:'wx'});
 open.listen(0,host);await once(open,'listening');
 allowed.add(open.address().port);openlist='http://'+host+':'+open.address().port;
 await start();
 for(const action of ['users','grant','invite'])status(await admin(action),401);
 status(await admin('login',{...account,username:'reader'}),401);
 status(await admin('login',{...account,password:'incorrect'}),401);
 await login();
 status(await admin('users',{},cookie,{Origin:'https://invalid.invalid'}),403);
 status(await admin('grant',{},cookie,{'X-Zhichi-Admin':'0'}),403);
 const [first,second]=await users(),a=first.id,b=second.id;
 assert.notEqual(a,b);assert.equal(first.name,A.name);assert.equal(second.avatar,B.avatar);
 assert(!first.online&&!first.device&&!second.device&&first.last===0);
 status(await admin('invite',{confirm:true,user:a}),400);
 status(await admin('grant',grant(a,{confirm:false})),400);
 status(await admin('grant',grant(a,{target:'recovery'})),400);
 status(await admin('grant',grant(b,{coins:-1})),400);
 const offline=grant(a);
 const order=status(await admin('grant',offline)).id;
 assert.match(order,/^[a-f0-9]{32}$/);
 assert.equal(status(await admin('grant',offline)).id,order);
 status(await admin('grant',{...offline,user:b}),400);
 assert.equal((await find(a)).grants.length,1);assert.equal((await find(b)).grants.length,0);
 console.log('PASS HTTPS admin role, unauthenticated and cross-origin denials, offline award, duplicate and invalid order handling');

 await refuse(E);await refuse(legacy(E));
 await journal(E,false);
 status(await feed(E),403);
 status(await feed(A),403);
 status(await widget(E,random()),403);
 status(await sandExit(E),403);
 const old=await enter(legacy(A)),oldDay=await journal(legacy(A));
 status(await feed(legacy(A)));
 assert(!(await find(a)).device);
 await claim(old,order);assert.equal((await find(a)).grants[0].claimed,null);
 const alice=await enter(A);
 assert.equal(alice.grants.length,1);verifyGrant(alice.grants[0],offline,order);
 await eventually(()=>old.ended()===4403&&oldDay.ended()===4403,'revoke old clients');
 const bob=await enter(B);
 assert.deepEqual(bob.grants,[]);
 await refuse(legacy(A));await refuse({...A,device:B.device});await refuse({...B,device:A.device});
 status(await feed(legacy(A)),403);status(await feed({...A,device:B.device}),403);
 status(await sandExit(A),201);
 const current=await find(a);
 assert(current.device&&current.online&&current.last>0&&current.build===142);
 console.log('PASS allowlist, same-name stranger denied, legacy migration, existing session revocation, unauthorized journal and report denial');

 await sendInventory(alice);
 const entry=await find(a);
 assert.deepEqual(entry.native,inventory.native);assert.deepEqual(entry.recovery,inventory.recovery);
 assert.equal(entry.saves.length,1);assert.equal(entry.saves[0].game,'双刃战士');assert.match(entry.saves[0].label,/1 个存档.*88 字符/);
 assert(entry.synced>0);assert.equal((await find(b)).native,null);
 await sleep(230);
 await sendInventory(alice,{native:{...inventory.native,coins:-1},slots:{}});
 assert.deepEqual((await find(a)).native,inventory.native);
 await claim(bob,order);
 assert.equal((await find(a)).grants[0].claimed,null);
 await claim(alice,order);
 assert.deepEqual((await alice.next('member')).grants,[]);
 const claimed=(await find(a)).grants[0].claimed;
 assert(claimed>0);await claim(alice,order);
 assert.equal((await find(a)).grants[0].claimed,claimed);
 const live=grant(b,{target:'recovery',coins:1314,tickets:0});
 const secondOrder=status(await admin('grant',live)).id;
 const liveData=await bob.next('member');
 assert.equal(liveData.grants.length,1);verifyGrant(liveData.grants[0],live,secondOrder);
 assert(!alice.messages.some(m=>m.grants?.some(g=>g.id===secondOrder)));
 assert(!bob.messages.some(m=>m.grants?.some(g=>g.id===order)));
 console.log('PASS both inventories, Blade slot metadata, malformed snapshot rejection, online delivery, cross-claim denial and duplicate acknowledgement');

 const ja=await journal(A),jb=await journal(B);
 const offer=await ja.action('invite');assert.match(offer.code,/^[0-9]{8}$/);
 const {pair}=await jb.action('join',{code:offer.code});
 assert.match(pair,/^[a-f0-9]{32}$/);
 assert.equal((await ja.take('journal pair',m=>m.op==='state')).pair,pair);
 const text='合成文本，仅用于本次隔离联调';
 const pub=status(await feed(A,pair,'publish',{text,mood:2,nonce:random(),media:[]}));
 const view=status(await feed(B,pair));
 assert.equal(view.posts[0].text,text);assert.equal(view.posts[0].mine,false);
 status(await feed(B,pair,'delete',{id:pub.id}),404);
 status(await feed(E,pair),403);status(await widget({...B,device:A.device},pair),403);
 assert.equal(status(await widget(B,pair)).posts[0].text,text);
 assert(!(await admin('users')).text.includes(text),'Do not expose journal data in admin');
 console.log('PASS paired Day WebSocket, publication and partner feed, author-only removal, widget access and private body isolation');

 const changed={...A,name:'更名后的样本甲',avatar:11};
 await alice.close();
 const editing=await enter(changed);
 await recovered({...changed,key:random(),name:'访客',repair:true},changed);
 editing.send({t:'create',game:'blade'});
 const lobby=await editing.next('room');
 assert.equal(lobby.seat,0);assert.equal(lobby.game,'blade');
 bob.send({t:'join',code:lobby.code});
 const paired=await bob.next('room');
 assert.equal(paired.seat,1);assert.equal(paired.players[0].name,changed.name);
 assert.equal(paired.players[1].name,B.name);
 assert.equal(status(await admin('status')).rooms[0].online,2);
 const request={user:a,confirm:true};
 const unused=status(await admin('invite',request));
 const code=status(await admin('invite',request));
 assert.match(code.code,/^[A-Z2-9]{12}$/);assert(code.expires>Date.now()&&code.expires<=Date.now()+600000);
 hidden.push(code.code,unused.code);
 const destination={...changed,device:random(32)};
 hidden.push(destination.device);
 await refuse({...destination,invite:unused.code});
 await refuse({...B,invite:code.code});
 await refuse({...E,device:B.device,invite:code.code});
 await recovered({...E,device:destination.device,invite:code.code,repair:true},changed);
 await eventually(()=>editing.ended()===4403&&ja.ended()===4403,'handoff revocation');
 await refuse({...E,device:random(32),invite:code.code});await refuse(A);
 status(await feed(A,pair),403);status(await widget(A,pair),403);status(await sandExit(A),403);
 const released=await bob.take('old seat released',m=>m.t==='room'&&m.host===1&&m.players[0]===null);
 assert.equal(released.code,lobby.code);
 const migrated=await enter(destination);
 migrated.send({t:'join',code:lobby.code});
 const again=await migrated.next('room');
 assert.equal(again.players[again.seat].name,changed.name);
 assert.equal(again.players[again.seat].avatar,changed.avatar);
 assert.equal(again.game,'blade');assert.equal(again.host,1);
 assert.equal(status(await admin('status')).rooms[0].online,2);
 for(const c of [migrated,bob]){c.send({t:'leave'});await c.next('left')}
 assert.equal(status(await admin('status')).rooms.length,0);
 console.log('PASS Blade two-seat room, live device transfer, previous seat revoked, host promotion, replacement seat and cleanup');
 assert.deepEqual(migrated.grants,[]);
 assert.equal(status(await feed(destination,pair)).posts[0].mine,true);
 assert.equal(status(await widget(destination,pair)).posts[0].text,text);
 const row=await find(a);
 assert.equal(row.name,changed.name);assert.equal(row.avatar,changed.avatar);
 assert.equal(row.grants[0].claimed,claimed);assert.deepEqual(row.native,inventory.native);
 assert(!(await admin('status')).text.includes(text));
 console.log('PASS same-install repair, name and avatar retention, one-use transfer, retired play and journal revoked, recovery of owner and partner feed');

 await migrated.close();await bob.close();await jb.close();
 await eventually(async()=>!(await find(b)).online,'offline status');
 const savedCookie=cookie;
 await stop();await start();
 status(await admin('users',{},savedCookie),401);
 await login();
 const restored=await enter(destination);
 assert.deepEqual(restored.grants,[]);
 assert.equal((await find(a)).grants.length,1);
 const retry=await enter(B);
 assert.equal(retry.grants.length,1);verifyGrant(retry.grants[0],live,secondOrder);
 await claim(retry,secondOrder);
 const secondRow=await find(b);
 assert(secondRow.grants.length===1&&secondRow.grants[0].claimed>0);
 await retry.close();
 assert.deepEqual((await enter(B)).grants,[]);
 await refuse(A);
 assert.equal(status(await feed(destination,pair)).posts[0].text,text);
 status(await feed(destination,pair,'delete',{id:pub.id}));
 assert.equal(status(await feed(B,pair)).posts.length,0);
 status(await admin('logout'));status(await admin('users'),401);
 console.log('PASS restart: old admin session invalid, device and identity retained, unclaimed order redelivered once, acknowledged orders not resent');
}
try{
 await run();
}finally{
 await stop();
 if(open.listening){open.closeAllConnections();await new Promise(resolve=>open.close(resolve))}
 await rm(dir,{recursive:true,force:true});
}
console.log('PASS isolated full member wire');
