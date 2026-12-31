import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
import {SnapReader} from '../web/wire.js';
import {raceLength,tracks} from '../web/games/drift/race.js';
import {randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import WebSocket from 'ws';
import assert from 'node:assert/strict';

const main=listen(catalog,{countdown:50,grace:4500});
const {hub,srv}=main,clients=new Set();
await new Promise(r=>srv.once('listening',r));
async function wait(fn){
 for(let n=0;n<500;n++){
   const v=fn();if(v)return v;
   await sleep(6);
 }
 throw Error('Timeout: '+fn.toString());
}
async function client(drift4,key=randomBytes(16).toString('hex')){
 const ws=new WebSocket('ws://127.0.0.1:'+srv.address().port+'/v1/play');
 const reader=new SnapReader(),c={ws,key,send:(t,data)=>ws.send(JSON.stringify({t,...data}))};
 clients.add(c);
 ws.on('open',()=>c.send('hello',{key,v:2,name:'QA',delta:1,drift4}));
 ws.on('message',data=>{
   const m=reader.read(JSON.parse(data),()=>assert.fail('unexpected missing frame'));
   c[m.t]=m;
 });
 await wait(()=>c.hello);
 return c;
}
async function run(a,b,count){
 const h=await client(a);let g=await client(b);
 h.send('create',{game:'drift'});
 const {code}=await wait(()=>h.room);
 g.send('join',{code});
 await wait(()=>g.room);
 for(const p of [h,g])p.send('ready',{on:true});
 const r=hub.rooms.get(code);
 await wait(()=>h.room.phase==='play'&&g.room.phase==='play'&&h.snap&&g.snap);
 assert.equal(r.p.length,2);
 assert.equal(h.snap.s.p.length,count);assert.equal(g.snap.s.p.length,count);
 assert.equal(h.snap.s.seed,g.snap.s.seed);
 if(count===4){
   // An obsolete client must not steal the guest seat or disrupt a continuing match.
   const old=await client(undefined,g.key);
   old.send('join',{code,resume:true});
   await wait(()=>old.err);
   assert.equal(old.err.code,'game');assert.equal(g.ws.readyState,1);assert(!r.paused);
   old.ws.terminate();
   const round=r.round;
   for(const [i,p] of [h,g].entries()){
     p.send('i',{round,q:1,a:{k:'cup',v:true}});
     p.send('i',{round,q:2,a:{k:'vote',v:i}});
   }
   await wait(()=>h.snap.s.vote[1]===1&&g.snap.s.vote[0]===0);
   // Coalesce snapshots during accelerated virtual ticks, leaving normal real-time network I/O.
   const advance=()=>hub.tick(Date.now(),true,1);
   for(let j=0;j<500;j++)advance();
   assert.equal(r.data.phase,'race');
   assert(r.data.p.every(p=>p.d>0));assert(r.data.length>tracks[r.data.id].length);
   assert.equal(r.data.length,raceLength(r.data.id,count));
   const resumeKey=g.key;g.ws.terminate();
   await wait(()=>h.room.paused);
   const tick=r.tick;for(let j=0;j<30;j++)advance();assert.equal(r.tick,tick);
   g=await client(1,resumeKey);g.send('join',{resume:true,code});
   await wait(()=>g.snap&&g.room.seat===1&&!h.room.paused);
   assert.equal(g.snap.round,round);assert.equal(g.snap.s.p.length,4);assert(g.snap.s.p[3].d>0);
   for(let j=0;j<660*60&&!r.data.result;j++){
     for(const i of [0,1]){
       const action=catalog.drift.bot(r.data,i,1/60);
       if(action)catalog.drift.input(r.data,i,action);
     }
     advance();
   }
   await wait(()=>h.room.phase==='end'&&g.room.phase==='end');
   const result=r.data.result;
   assert.equal(r.data.stage,2);assert.equal(r.data.series.length,3);assert(r.tick<660*60);
   assert.deepEqual([...result.order].sort(),[0,1,2,3]);
   assert.deepEqual(h.snap.s.result,result);assert.deepEqual(g.snap.s.result,result);
   assert.deepEqual(r.tally,[0,1].map(i=>+(result.winner===i)));
   console.log('cup',Math.round(r.tick/60),'s, winner',result.winner,'tally',r.tally);
   for(const p of [h,g])p.send('again',{});
   await wait(()=>h.snap.round===round+1&&g.snap.round===round+1);
   assert.equal(h.snap.s.p.length,4);assert.equal(g.snap.s.p.length,4);
   assert(h.snap.s.p.every(p=>p.d===0));assert.deepEqual(g.snap.s.total,[0,0,0,0]);
 }
 g.send('leave',{});await wait(()=>g.left);h.send('leave',{});await wait(()=>h.left);
 g.ws.terminate();h.ws.terminate();
 assert.equal(hub.rooms.size,0);assert.equal(hub.stats.errors,0);assert.equal(hub.stats.saves,0);
}
try{
 for(const pair of [[1,undefined,2],[undefined,1,2],[1,'1',2],[1,true,2],[1,1,4]])await run(...pair);
 console.log('drift4-smoke-ok');
}finally{
 for(const c of clients)c.ws.terminate();
 main.close();
}
