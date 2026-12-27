// Standalone HTTPS regression. Only the synthetic OpenList account service is
// stubbed. Every listener and request is pinned to the IPv4 loopback interface.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {EventEmitter,once} from 'node:events';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAdmin} from '../server/admin/console.mjs';
import {Hub} from '../server/hub.mjs';
import {SandGifts} from '../server/sand-gifts.mjs';
import {catalog} from '../web/catalog.js';

const host='127.0.0.1';
const secret='fixture-password-only', token='fixture-token-only';
const account={username:'admin',password:secret,otp_code:'123456'};
const batch={count:2,coins:500,confirm:true};
const sha=s=>createHash('sha256').update(s).digest('hex');
const randomId=()=>randomBytes(16).toString('hex');

async function bind(server,t){
  server.listen(0,host);
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()}));
  return server.address().port;
}
async function body(req){
  const chunks=[];
  for await(const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}
async function setup(t){
  const dir=await mkdtemp(join(tmpdir(),'zhichi-admin-test-'));
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const ca=execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
    '-nodes','-days','1','-keyout',join(dir,'test.key'),'-subj','/CN='+host,'-addext','subjectAltName=IP:'+host],
    {stdio:['ignore','pipe','pipe']});
  const seed={id:'001',coins:500,sha256:sha('SANDBOX012345678')};
  await writeFile(join(dir,'sand-gifts.json'),JSON.stringify([seed]),{mode:0o600});
  const known=[];
  const open=http.createServer(async (req,res)=>{
    res.setHeader('Content-Type','application/json');
    const send=(code,data=null)=>res.end(JSON.stringify({code,data,message:'fixture'}));
    known.push(req.method+' '+req.url);
    if(req.method==='POST'&&req.url==='/api/auth/login'){
      const a=JSON.parse(await body(req));
      if(a.password!==secret||a.otp_code!==account.otp_code||!['admin','reader'].includes(a.username))return send(401);
      return send(200,{token:token+'-'+a.username});
    }
    if(req.method==='GET'&&req.url==='/api/me'){
      const auth=req.headers.authorization;
      if(auth===token+'-admin')return send(200,{role:2,username:'admin',id:1});
      if(auth===token+'-reader')return send(200,{role:0,username:'reader',id:2});
      return send(401);
    }
    return send(404);
  });
  const openlist='http://'+host+':'+await bind(open,t);
  const hub=new Hub(catalog,{dir});
  assert.equal(await hub.gifts.ready,true);
  const server=https.createServer({key:await readFile(join(dir,'test.key')),cert:ca});
  const port=await bind(server,t),origin='https://'+host+':'+port;
  const handler=await createAdmin({dir,origin,openlist,hub,day:{sockets:{clients:new Set()}},previews:{clients:new Set()}});
  server.on('request',(req,res)=>handler(req,res));
  const request=async(action,data={},cookie='',overrides={})=>{
    const headers={'Content-Type':'application/json','X-Zhichi-Admin':'1',Origin:origin,...overrides};
    if(cookie)headers.Cookie=cookie;
    for(const k in headers)if(headers[k]==null)delete headers[k];
    const req=https.request({hostname:host,port,path:'/admin/api/'+action,method:'POST',headers,agent:false,ca});
    req.setTimeout(6000,()=>req.destroy(Error('Local admin API timed out')));
    const pending=once(req,'response');
    req.end(JSON.stringify(data));
    const [res]=await pending;
    const text=await body(res);
    assert(!text.includes(secret)&&!text.includes(token),'response must not expose OpenList secrets');
    return {status:res.statusCode,headers:res.headers,json:JSON.parse(text),text};
  };
  const login=async()=>{
    const result=ok(await request('login',account));
    const set=result.headers['set-cookie']?.find(v=>v.startsWith('__Host-zhichi='));
    assert(set,'expected a host-scoped session');
    for(const v of ['Path=/','Secure','HttpOnly','SameSite=Strict']){
      assert(set.split(';').map(x=>x.trim().toLowerCase()).includes(v.toLowerCase()),'cookie missing '+v);
    }
    assert.doesNotMatch(set,/Domain=/i);
    assert(!set.includes(token)&&!result.text.includes(set.split(';')[0].split('=')[1]));
    return set.split(';')[0];
  };
  const get=async(path,cookie='')=>{
    const url=new URL(path,origin);
    assert.equal(url.origin,origin);
    const req=https.get({hostname:host,port,path:url.pathname+url.search,agent:false,ca,
      headers:cookie?{Cookie:cookie}:{}});
    req.setTimeout(6000,()=>req.destroy(Error('Local admin GET timed out')));
    const [res]=await once(req,'response');
    return {status:res.statusCode,headers:res.headers,text:await body(res)};
  };
  return {dir,hub,request,login,get,known};
}
function ok(r){
  assert.equal(r.status,200,r.json.message);
  assert.equal(r.json.ok,true);
  return r;
}
function denied(r,status){
  if(status)assert.equal(r.status,status);
  assert(r.status>=400&&r.status<500,'expected rejection, got HTTP '+r.status);
  assert.equal(r.json.ok,false);
  assert(!r.json.codes&&!r.json.rooms&&!r.json.url);
}
function seat(hub){
  const ws=Object.assign(new EventEmitter(),{readyState:1,bufferedAmount:0,send(){},
    close(){this.readyState=3;this.emit('close')}});
  const p=hub.connect(ws,host);
  const send=m=>ws.emit('message',Buffer.from(JSON.stringify(m)),false);
  send({t:'hello',v:2,key:randomId(),flash:1,call:1});
  assert(p.hello);
  return {p,send};
}

test('OpenList login, admin role, HTTPS cookie and sign-out invalidate privileged requests',async t=>{
  const {request,login,known}=await setup(t);
  for(const action of ['status','download','issue','closeRoom'])denied(await request(action,action==='issue'?batch:{}),401);
  assert.deepEqual(known,[]);
  denied(await request('login',{...account,password:'wrong'}));
  denied(await request('login',{...account,username:'reader'}));
  assert(known.includes('GET /api/me'));
  const cookie=await login();
  ok(await request('status',{},cookie));
  ok(await request('logout',{},cookie));
  denied(await request('status',{},cookie),401);
  denied(await request('issue',batch,cookie),401);
});

test('A session expires 30 minutes after sign-in, even after a successful refresh',async t=>{
  const {request,login}=await setup(t);
  const start=Date.now(),cookie=await login();
  const clock=t.mock.method(Date,'now',()=>start+29*60000);
  ok(await request('status',{},cookie));
  clock.mock.mockImplementation(()=>start+31*60000);
  denied(await request('status',{},cookie),401);
  denied(await request('issue',batch,cookie),401);
});

test('Same-origin JSON requests require the explicit admin header, including login',async t=>{
  const {request,login,hub,known}=await setup(t);
  const invalid=[{Origin:null},{Origin:'https://other.invalid'},{'X-Zhichi-Admin':null},{'Content-Type':'text/plain'}];
  for(const headers of invalid)denied(await request('login',account,'',headers));
  assert.deepEqual(known,[]);
  const cookie=await login();
  for(const headers of invalid)denied(await request('issue',batch,cookie,headers));
  assert.equal(hub.gifts.byId.size,1);
  ok(await request('status',{},cookie));
});

test('Only the confirmed room is closed; anonymous identifiers do not expose seats or join codes',async t=>{
  const {hub,request,login}=await setup(t);
  const cookie=await login(),a=seat(hub),b=seat(hub),c=seat(hub);
  a.send({t:'create',game:'blade'});
  const room=a.p.room;
  b.send({t:'join',code:room.code});
  assert.equal(b.p.room,room);
  c.send({t:'create',game:'ice'});
  const snap=ok(await request('status',{},cookie));
  assert.equal(snap.json.rooms.length,2);
  const listed=snap.json.rooms.find(r=>r.online===2);
  assert(listed?.id);
  assert(!JSON.stringify(snap.json.rooms).includes(room.code));
  for(const {p} of [a,b,c])assert(!snap.text.includes(p.key));
  const id=listed.id;
  denied(await request('closeRoom',{id},cookie));
  denied(await request('closeRoom',{id,confirm:true}),401);
  assert.equal(hub.rooms.size,2);
  ok(await request('closeRoom',{id,confirm:true},cookie));
  assert.equal(hub.rooms.size,1);
  assert(!a.p.room&&!b.p.room&&c.p.room);
  denied(await request('closeRoom',{id,confirm:true},cookie));
  assert.equal(hub.rooms.get(c.p.room.code),c.p.room);
});

test('Issued codes redeem once across service restarts. A retry of the same receipt is idempotent',async t=>{
  const {dir,hub,request,login}=await setup(t);
  const cookie=await login();
  for(const args of [{confirm:false},{count:0},{count:11},{coins:501}])
    denied(await request('issue',{...batch,...args},cookie));
  const {codes}=ok(await request('issue',batch,cookie)).json;
  assert.equal(new Set(codes).size,2);
  const clean=codes.map(s=>s.replace(/[- ]/g,''));
  for(const code of clean)assert.match(code,/^[A-Z0-9]{16}$/);
  const claim=(g,i,request=randomId())=>g.redeem({key:randomId()},host,
    {t:'sandRedeem',request,code:clean[i]},Date.now());
  const token=randomId();
  const first=await claim(hub.gifts,0,token);
  assert.equal(first.status,'ok');
  assert.equal(first.coins,500);
  assert.equal((await claim(hub.gifts,0)).status,'used');
  const report=ok(await request('status',{},cookie));
  assert.equal(report.json.gifts.total,3);
  assert.equal(report.json.gifts.used,1);
  const catalogText=await readFile(join(dir,'sand-gifts.json'),'utf8');
  for(const raw of [...codes,...clean]){
    assert(!report.text.includes(raw));
    assert(!catalogText.includes(raw));
  }
  const restarted=new SandGifts(dir);
  assert.equal(await restarted.ready,true);
  assert.deepEqual(await claim(restarted,0,token),first);
  assert.equal((await claim(restarted,0)).status,'used');
  const attempts=await Promise.all([claim(restarted,1),claim(restarted,1)]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),['ok','used']);
  assert.equal(attempts.find(r=>r.status==='ok').coins,500);
});

test('Admin page has a restrictive CSP. Downloads require authorization and deliver the selected test build',async t=>{
  const {dir,get,login,request}=await setup(t);
  const page=await get('/admin/');
  assert.equal(page.status,200);
  assert.match(page.headers['content-security-policy'],/frame-ancestors 'none'/);
  assert.doesNotMatch(page.headers['content-security-policy'],/unsafe-inline|unsafe-eval/);
  assert.match(page.text,/管理台/);
  for(const path of ['/admin/console.js','/admin/console.css']){
    assert(page.text.includes(path));
    const asset=await get(path);
    assert.equal(asset.status,200);
    assert(asset.text.length>100);
  }
  const payload='Synthetic test build. Not an installable APK.';
  const sha256=sha(payload),size=Buffer.byteLength(payload),at=Date.now();
  const name='ZhiChi-Test-1.8.4-ci.141-'+sha256.slice(0,8)+'.apk';
  const files=join(dir,'admin-release');
  await mkdir(files,{recursive:true});
  await writeFile(join(files,sha256+'.apk'),payload,{mode:0o600});
  await writeFile(join(files,'current.json'),JSON.stringify({name,sha256,size,at}),{mode:0o600});
  const cookie=await login();
  assert.deepEqual(ok(await request('status',{},cookie)).json.release,{name,sha256,size,at});
  denied(await request('download'),401);
  const link=async()=>ok(await request('download',{},cookie)).json.url;
  const other=await login();
  assert.notEqual(other,cookie);
  const target=await link();
  assert.match(target,/^\/admin\/file\/[a-zA-Z0-9_-]+$/);
  for(const session of ['',other]){
    const deniedFile=await get(target,session);
    assert.equal(deniedFile.status,401);
    assert(!deniedFile.text.includes(payload));
  }
  const apk=await get(target,cookie);
  assert.equal(apk.status,200);
  assert.equal(apk.headers['content-type'],'application/vnd.android.package-archive');
  assert(apk.headers['content-disposition'].includes(name));
  assert.equal(sha(apk.text),sha256);
  assert.equal((await get(target,cookie)).status,401,'used links must expire');
  const next=await link();
  assert.notEqual(target,next);
  const now=Date.now();
  t.mock.method(Date,'now',()=>now+61000);
  assert.equal((await get(next,cookie)).status,401,'unused links expire after 60 s');
  ok(await request('status',{},cookie));
});

test('Diagnostic lookup requires a receipt and returns only a matching, current record',async t=>{
  const {request,login,dir}=await setup(t);
  const d=join(dir,'sand-failures'),base=Math.floor(Date.now()/86400000)*86400000;
  await mkdir(d,{recursive:true});
  for(const [age,receipt] of [[0,'FEDCBA98'],[0,'1234FFFF'],[7,'00112233']]){
    const time=base-age*86400000;
    await writeFile(join(d,new Date(time).toISOString().slice(0,10)+'.jsonl'),
      JSON.stringify({at:time/1000,receipt,api:35,model:'MOCK',build:141,exit:'R1S1',page:16,code:37})+'\n',{flag:'a'})
  }
  const body={receipt:'FEDCBA98'};
  denied(await request('report',body),401);
  const c=await login();
  for(const receipt of ['../.test','00112233','FEDCBA99'])denied(await request('report',{receipt},c));
  const {json,text}=ok(await request('report',body,c));
  assert(!text.includes('1234FFFF'));
  assert.equal(json.report.code,37);
  assert.equal(json.report.build,141)
});
