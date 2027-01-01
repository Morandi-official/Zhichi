// No tenant data, public sockets or live displays. Use app protocol over loopback.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join as pathJoin} from 'node:path';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import WebSocket from 'ws';
import {listen} from '../server/network.mjs';
import {chimeWriter} from '../server/admin/chime.mjs';
import {catalog} from '../web/catalog.js';
import {SnapReader} from '../web/wire.js';
const dir=await mkdtemp(pathJoin(tmpdir(),'newyear-'));
const audit={add:async()=>{}},clients=[];
const preset=(await chimeWriter(dir,audit)({mode:'now',expectedId:null})).chime;
const main=listen(catalog,{dir});
const {hub,srv}=main;
const write=chimeWriter(dir,audit,e=>hub.publishChime(e));
async function until(check){
 for(let i=0;i<200;i++){if(check())return;await wait(10)}
 assert.fail(check.toString())
}
async function join(chime=1){
 const ws=new WebSocket('ws://127.0.0.1:'+srv.address().port+'/v1/play');
 clients.push(ws);
 const reader=new SnapReader(),events=[];
 let ready=false;
 ws.on('message',buf=>{
  const m=reader.read(JSON.parse(buf),()=>assert.fail('missing hello'));
  if(m.t==='hello')ready=true;
  if(m.t==='chime'){assert(Number.isSafeInteger(m.server));events.push(m.event)}
 });
 await once(ws,'open');
 ws.send(JSON.stringify({t:'hello',v:2,key:randomBytes(16).toString('hex'),delta:1,cinema:1,tree:1,chime}));
 await until(()=>ready);
 return {ws,events}
}
try{
 await once(srv,'listening');
 await until(()=>hub.chime?.id===preset.id);
 const a=await join(),b=await join(),legacy=await join(0);
 a.ws.send(JSON.stringify({t:'chime',event:null}));
 const target=Date.now()+60000;
 const next=(await write({mode:'schedule',expectedId:preset.id,target})).chime;
 const late=await join();
 await write({mode:'cancel',expectedId:next.id});
 await until(()=>late.events.length===2&&a.events.length===3&&b.events.length===3);
 for(const p of [a,b])assert.deepEqual(p.events,[preset,next,null]);
 assert.deepEqual(late.events,[next,null]);
 const revoked=[...hub.clients].find(p=>p.chime);
 revoked.revoked=true;
 const sent=[];
 hub.sendChime({...revoked,ws:{readyState:1,send:x=>sent.push(x)}});
 assert.equal(sent.length,0);
 hub.publishChime({...preset,target:Date.now()-9000});
 await until(()=>a.events.length===4||b.events.length===4);
 assert.equal(a.events.at(-1),null);assert.equal(b.events.at(-1),null);
 assert.deepEqual(legacy.events,[]);
 console.log('PASS persisted event, two clients, schedule, rejoin, cancel, expiry, revocation, legacy opt-out')
}finally{
 for(const ws of clients)ws.terminate();
 main.close();
 await rm(dir,{recursive:true,force:true})
}
