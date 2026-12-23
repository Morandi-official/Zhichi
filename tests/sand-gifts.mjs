// node tests/sand-gifts.mjs — disposable local catalogs and loopback only.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as fs from 'node:fs/promises';
import WebSocket from 'ws';
import {listen} from '../server/network.mjs';
import {SandGifts} from '../server/sand-gifts.mjs';

const root=await fs.mkdtemp(join(tmpdir(),'duo-gifts-'));
const services=new Set(),sockets=new Set();
const sha=s=>createHash('sha256').update(s).digest('hex');
const token=()=>randomBytes(16).toString('hex');
const codes=Array.from({length:24},()=>randomBytes(8).toString('hex').toUpperCase());
const items=codes.map((code,i)=>({id:String(i+1).padStart(3,'0'),sha256:sha(code),coins:1000+i}));
const catalog=join(root,'sand-gifts.json'),log=join(root,'sand-used');
const config=rows=>fs.writeFile(catalog,JSON.stringify(rows),{mode:0o600});
const claim=(i,request=token())=>({t:'sandRedeem',code:codes[i],request});
const reply=(m,status,i)=>({t:'sandReward',request:m.request,status,
  ...(status==='ok'?{id:items[i].id,coins:items[i].coins}:{})});
async function start(){
  const s=listen({sand:{}},{dir:root});
  services.add(s);
  await once(s.srv,'listening');
  s.base='127.0.0.1:'+s.srv.address().port;
  return s
}
async function stop(s){
  const closed=once(s.srv,'close');
  s.close();await closed;services.delete(s)
}
async function send(ws,m){
  const waiting=once(ws,'message',{signal:AbortSignal.timeout(4000)});
  ws.send(JSON.stringify(m));
  const [data]=await waiting;
  return JSON.parse(data)
}
async function connect(s,key=token()){
  const ws=new WebSocket('ws://'+s.base+'/v1/play');
  sockets.add(ws);
  ws.once('close',()=>sockets.delete(ws));
  await once(ws,'open');
  assert.equal((await send(ws,{t:'hello',v:2,key,spectate:1,sand:1})).t,'hello');
  return ws
}
async function list(s,used=[],status=200){
  const r=await fetch('http://'+s.base+'/v1/sand/redeemed',{headers:{connection:'close'}});
  assert.equal(r.status,404);
  const gifts=s.hub.gifts;
  assert.equal(await gifts.ready,status===200);
  if(status===200){
    await gifts.work(()=>gifts.catchUp());
    assert.deepEqual([...gifts.used.keys()].sort(),used)
  }
}
try{
  // Disabled checkout must not prevent a normal handshake and ping.
  let s=await start(), a=await connect(s);
  const m=claim(0);
  assert.deepEqual(await send(a,m),reply(m,'offline'));
  assert.equal((await send(a,{t:'ping',time:2})).t,'pong');
  await list(s,[],503);await stop(s);
  const alias=join(root,'systemd-state');
  await fs.symlink(root,alias,'dir');
  const full=Array.from({length:4096},(_,i)=>({
    id:String(i+1).padStart(3,'0'),sha256:sha('fixture-'+i),coins:1000
  }));
  await config(full);
  assert.equal(await new SandGifts(alias).ready,true);
  await config(items);
  s=await start();
  const other=await start();
  await Promise.all([list(s),list(other)]);
  const player=token(),second=token();
  a=await connect(s,player);
  let b=await connect(other,second);
  const race=[claim(23),claim(23)];
  const results=await Promise.all([send(a,race[0]),send(b,race[1])]);
  const winner=results.findIndex(r=>r.status==='ok');
  assert(winner>=0);
  assert.deepEqual(results[winner],reply(race[winner],'ok',23));
  assert.deepEqual(results[1-winner],reply(race[1-winner],'used'));
  // Idempotence depends on the exact request and code, not on connectivity.
  assert.deepEqual(await send(b,race[winner]),results[winner]);
  const wrong=claim(1,race[winner].request);
  assert.deepEqual(await send(a,wrong),reply(wrong,'invalid'));
  const simultaneous=[claim(10),claim(0)];
  assert.deepEqual(await Promise.all([send(a,simultaneous[0]),send(b,simultaneous[1])]),
    [reply(simultaneous[0],'ok',10),reply(simultaneous[1],'ok',0)]);
  await Promise.all([list(s,['001','011','024']),list(other,['001','011','024'])]);
  await stop(s);await stop(other);

  const files=await fs.readdir(log);
  assert.equal(files.length,3);
  for(const file of files){
    const path=join(log,file),data=await fs.readFile(path,'utf8');
    assert.equal((await fs.stat(path)).mode&0o777,0o600);
    for(const privateValue of [...codes,player,second,...[...race,...simultaneous].map(m=>m.request)])
      assert(!data.includes(privateValue))
  }
  s=await start();a=await connect(s);
  assert.deepEqual(await send(a,race[winner]),results[winner]);
  assert.deepEqual(await send(a,race[1-winner]),reply(race[1-winner],'used'));
  const retry=claim(2);
  // Make the state path unwritable even when running this test as root.
  await fs.rename(log,log+'.old');
  try{
    await fs.writeFile(log,'blocked',{mode:0o600});
    assert.deepEqual(await send(a,retry),reply(retry,'offline'));
  }finally{await fs.unlink(log);await fs.rename(log+'.old',log)}
  assert.deepEqual(await send(a,retry),reply(retry,'ok',2));
  await list(s,['001','003','011','024']);

  b=await connect(s);
  for(const code of ['lowercaseinvalid',codes[1]+'-',null,[],{}]){
    const bad={...claim(1),code};
    assert.deepEqual(await send(b,bad),reply(bad,'invalid'))
  }
  assert.deepEqual(await send(b,claim(1,'malformed')),{t:'sandReward',request:'',status:'invalid'});
  const gated=claim(1);
  assert.deepEqual(await send(b,gated),reply(gated,'limited'));
  assert.equal((await send(b,{t:'ping',time:3})).t,'pong');
  await stop(s);

  // A host's checkout must never be relayed to the other seat.
  s=await start();a=await connect(s);b=await connect(s);
  const room=await send(a,{t:'create',game:'sand'});
  const joined=once(a,'message');
  assert.equal((await send(b,{t:'join',code:room.code})).t,'room');
  await joined;
  const messages=[];
  b.on('message',d=>messages.push(JSON.parse(d).t));
  assert.deepEqual(await send(a,gated),reply(gated,'ok',1));
  await send(b,{t:'ping',time:4});
  assert.deepEqual(messages,['pong']);
  await stop(s);

  // Reconnecting and changing keys cannot bypass all three rate limits.
  const gifts=new SandGifts(root);
  assert(await gifts.ready);
  const attempt=async(key,ip,time=0)=>(await gifts.redeem({key},ip,{...m,code:'bad'},time)).status;
  for(let i=0;i<10;i++)assert.equal(await attempt(player,'loopback'),'invalid');
  assert.equal(await attempt(player,'other'),'limited');
  for(let i=0;i<14;i++)assert.equal(await attempt(token(),'loopback'),'invalid');
  assert.equal(await attempt(token(),'loopback'),'limited');
  assert.equal(await attempt(player,'loopback',6000),'invalid');
  gifts.reap(200000);assert.equal(gifts.limits.size,0);

  // Bad catalogs, invalid file permissions, and broken logs fail closed.
  for(const rows of [[items[0],items[0]],[items[0],{...items[1],sha256:items[0].sha256}],
      [{...items[0],coins:-1}],[{...items[0],id:'../x'}],Array(4097).fill(items[1])]){
    await config(rows);
    assert.equal(await new SandGifts(root).ready,false)
  }
  await config(items);
  await fs.chmod(catalog,0o644);
  assert.equal(await new SandGifts(root).ready,false);
  await fs.chmod(catalog,0o600);
  await fs.writeFile(join(log,files[0]),'{');
  s=await start();a=await connect(s);
  assert.deepEqual(await send(a,m),reply(m,'offline'));
  await list(s,[],503);
  console.log('Sand gifts: atomic claims, retry, durability, rate limits and privacy OK')
}finally{
  for(const ws of sockets)ws.terminate();
  for(const s of services)await stop(s);
  await fs.rm(root,{recursive:true,force:true})
}
