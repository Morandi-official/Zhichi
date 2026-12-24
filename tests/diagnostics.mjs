import {PairedPerformance} from '../web/performance.js';
import {validate} from '../server/diagnostics.mjs';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import WebSocket from 'ws';

let allowed=true;
const packets=[],room={seat:0,players:[{online:true},{online:false}],phase:'play',round:3};
const session={room,solo:false,perfSample(){return {gDrawFps:59.7,gSnapFps:60,gAckMs:21.3,gGapMs:30,gW:1920,gH:1080,
 gTxFps:30,gCodec:2,gHw:1,gEncodeMs:9,gKbps:3210,url:'private',input:33,profile:11}}};
const cinema={active:false,perfSample:()=>({bMode:2,bFps:59.7,bAck:42,bCodec:1,bHw:2})};
const live={active:false,perfSample:()=>({gRxFps:30,gW:720,gH:1016})};
const phone={ready:false,perfSample:()=>({cPath:2,cTier:5,cLoad:0,cHot:0,cTxW:1920,cTxH:1080,cTxFps:29.8,cTxHw:1,cTxMs:7,
 cTxKbps:2800,cTxCodec:1,cRxW:1280,cRxH:720,cRxFps:29.7,cRxHw:0,cRxKbps:1500,cRxMs:6,cRxCodec:2,cViewFps:29.5,
 cViewMax:137,cViewP95:70,cCamW:1920,cCamH:1080,cCamFps:30,cRtt:43,cJitter:10,cLost:0})};
const link={ws:{readyState:1,bufferedAmount:0},hello:true,ping:18,send:(t,p)=>{packets.push({t,...p});return true}};
const log=new PairedPerformance({link,phone,live,cinema,session:()=>session,room:()=>room,enabled:()=>allowed,quality:()=>'high',eco:()=>false});
const check=t=>log.check(t);
log.ready=true;
check(0);check(8000);assert.equal(packets.length,0);
room.players[1].online=true;
session.solo=true;check(8500);check(12000);assert.equal(packets.length,0);
session.solo=false;
check(13000);assert(session.perfActive);check(15000);
assert.equal(packets.length,1);assert.equal(packets[0].kind,'game');
assert(!JSON.stringify(packets).match(/private|input|profile/));
allowed=false;check(15300);assert(!session.perfActive);
check(26000);assert.equal(packets.length,1);
allowed=true;phone.ready=true;phone.s={id:'b'.repeat(16),connected:true};
check(27000);check(29000);assert.equal(packets.length,2);
link.ws.bufferedAmount=10000;check(34000);link.ws.bufferedAmount=0;check(35000);
assert.equal(packets.length,2);check(39000);assert.equal(packets.length,3);
assert.equal(packets[2].data.span,5000);assert(session.perfActive&&phone.perfActive);
room.players[1].online=false;check(39001);assert(!session.perfActive&&!phone.perfActive);
room.players[1].online=true;room.phase='lobby';check(40000);check(44000);
assert.equal(packets.at(-1).kind,'call');
cinema.active=true;cinema.local=true;check(45000);check(50000);assert.equal(packets.length,4);
Object.assign(cinema,{local:false,agreed:true,sid:'c'.repeat(32)});
check(50500);check(53000);assert.equal(packets[4].kind,'browse');
cinema.protected=true;check(53100);check(60500);assert.equal(packets.length,5);
assert(!cinema.perfActive);cinema.active=false;
session.solo=true;check(61000);check(67000);assert.equal(packets.length,5);
live.active=true;live.sid=233;check(68000);check(70000);
assert.equal(packets[5].kind,'watch');assert(!session.perfActive);
live.onHold=true;check(70100);assert(!live.perfActive);
assert(!phone.perfActive);
const sizes=packets.map(q=>Buffer.byteLength(JSON.stringify(q)));
console.log('Two-seat gating, privacy, opt-out and congestion OK, sample bytes',sizes);
assert(Math.max(...sizes)<=1250);

// Spectator samples must survive brief video bursts but never accumulate
// packets or cross a watch, permission, peer or socket boundary.
{
 let watchReads=0,callReads=0,enabled=true;
 const seen=[],watch={active:true,sid:91,perfSample(){watchReads++;return {gTxFps:25}}};
 const mic={...phone,perfSample(){callReads++;return {cTxFps:30}}};
 const bus={...link,ws:{readyState:1,bufferedAmount:0},send(t,p){seen.push(p);return true}};
 const diag=new PairedPerformance({link:bus,phone:mic,live:watch,cinema,session:()=>session,
   room:()=>room,enabled:()=>enabled,eco:()=>false});
 diag.ready=true;
 const poll=(t,n)=>{bus.ws.bufferedAmount=n;diag.check(t)};
 poll(0,0);poll(2000,5600);poll(3000,7000);
 assert.equal(watchReads+callReads,0,'a queued picture does not reset either counter');
 poll(4000,4096);
 assert.equal(seen.length,1);assert.equal(seen[0].build,45);
 assert.deepEqual([seen[0].data.span,seen[0].data.gTxFps,seen[0].data.cTxFps],[4000,25,30]);
 poll(8999,0);assert.equal(seen.length,1);
 for(let t=9000;t<17000;t+=1000)poll(t,4097);
 assert.deepEqual([watchReads,callReads],[1,1]);
 poll(17000,46000);poll(18000,0);
 assert.deepEqual([watchReads,callReads],[2,2],'discard the saturated window at 13 seconds');
 assert.equal(seen.length,1,'no queued sample replay');
 poll(22000,0);assert.equal(seen.length,2);assert.equal(seen[1].data.span,5000);
 poll(27000,5000);enabled=false;poll(27200,0);
 assert(!watch.perfActive&&!mic.perfActive);
 enabled=true;poll(28000,0);poll(30000,5300);
 watch.onHold=true;poll(30100,0);assert(!watch.perfActive&&!mic.perfActive);
 watch.onHold=false;poll(32000,0);poll(34000,5300);
 bus.ws={readyState:1,bufferedAmount:0};poll(34100,0);
 assert.equal(seen.length,2);
 poll(36100,0);assert.equal(seen.length,3);
 assert.equal(seen.at(-1).data.span,2000);
 console.log('Spectator burst deferral, congestion expiry, opt-out, pause and reconnect OK')
}

const peers=[0,1].map(seat=>({hello:true,seat,ws:{readyState:1}}));
const r={p:peers,phase:'play',game:'blade',round:3,host:0};
peers.forEach(p=>p.room=r);
const ok=(m,i=0)=>validate(peers[i],m,Date.now());
assert(ok(packets[0]));assert(!ok(packets[1]));
r.call={id:phone.s.id,active:true};assert(ok(packets[1]));
assert(!ok({...packets[1],ref:33}));
for(const invalid of [{gW:2e6},{media:'image'},{cPath:9},{gTxFps:null},{bMode:1},{cRxW:NaN},{gHw:1.4}]){
 assert(!ok({...packets[1],data:{...packets[1].data,...invalid}}))
}
peers[1].hidden=true;assert(!ok(packets[1]));peers[1].hidden=false;
r.phase='lobby';assert(!ok(packets[1]));assert(ok(packets[3]));
r.cinema={sid:cinema.sid,active:false,app:'xt'};assert(!ok(packets[4]));
r.cinema.active=true;assert(!ok(packets[3]));assert.equal(ok(packets[4]).activity,'xt');
r.cinema=null;r.spectate={sid:233,active:true,seat:1,game:'sand'};
assert.equal(ok(packets[5],1).side,'host');r.spectate.paused=true;assert(!ok(packets[5]));

const dir=await fs.mkdtemp(tmpdir()+'/duo-diag-'),server=listen(catalog,{dir,countdown:1});
const diag=server.hub.diag,clients=[];
async function client(){
 const ws=new WebSocket('ws://127.0.0.1:'+server.srv.address().port+'/v1/play');
 clients.push(ws);
 const queue=[];
 ws.on('message',d=>queue.push(JSON.parse(d)));
 await once(ws,'open');
 const send=(t,m)=>ws.send(JSON.stringify({t,...m}));
 const wait=async(t,f=()=>true)=>{
   for(let i=0;i<200;i++){
    const j=queue.findIndex(v=>v.t===t&&f(v));
    if(j>=0)return queue.splice(j,1)[0];
    await sleep(10)
   }
   throw new Error('no '+t)
 };
 send('hello',{key:randomBytes(16).toString('hex'),name:'private',v:2,flash:1});
 assert.equal((await wait('hello')).perf,1);
 return {send,wait,queue}
}
try{
 await once(server.srv,'listening');
 await diag.tail;
 const a=await client();a.send('create',{game:'blade'});
 const first=await a.wait('room');a.send('perf',packets[0]);a.send('ping',{time:1});await a.wait('pong');
 assert.deepEqual(await fs.readdir(diag.dir),[]);
 const b=await client();b.send('join',{code:first.code});await b.wait('room');
 a.send('ready',{on:true});b.send('ready',{on:true});
 const {round}=await a.wait('room',m=>m.phase==='play');await b.wait('room',m=>m.phase==='play');
 const packet={...packets[0],ref:round};
 a.send('perf',packet);a.send('perf',packet);await a.wait('perfOk');b.send('perf',packet);await b.wait('perfOk');
 const list=await fs.readdir(diag.dir);assert.equal(list.length,1);
 const file=diag.dir+'/'+list[0],raw=await fs.readFile(file,'utf8');
 const rows=raw.trim().split('\n').map(JSON.parse);assert.equal(rows.length,2);
 assert.equal(rows[0].pair,rows[1].pair);assert.equal(rows[1].side,'guest');
 assert(!raw.match(/private|room|ref|name|url|input|session/));assert.equal((await fs.stat(file)).mode&0o777,0o600);
 await fs.writeFile(diag.dir+'/2000-01-01.jsonl','expired');
 await fs.writeFile(diag.dir+'/unrelated','keep');
 await diag.cleanup();
 assert.deepEqual((await fs.readdir(diag.dir)).sort(),[list[0],'unrelated']);
 assert(!a.queue.some(x=>x.t==='perf'||x.t==='perfOk'));
 assert(!b.queue.some(x=>x.t==='perf'||x.t==='perfOk'));
 diag.size=16*1024*1024;
 const host=[...server.hub.clients][0];host.nextPerf=0;
 diag.accept(host,packet,Date.now());await diag.tail;assert.equal(await fs.readFile(file,'utf8'),raw);
 console.log('Live sockets, matching pair, disk ACK, 0600, no forwarding, replay limit, retention + quota OK');
}finally{
 clients.forEach(ws=>ws.terminate());server.close();await diag.tail;await fs.rm(dir,{recursive:true,force:true})
}
