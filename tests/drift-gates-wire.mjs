// Two human seats, synthetic local identities, no camera or frame benchmarks.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import WebSocket from 'ws';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
import {SnapReader} from '../web/wire.js';
import {gateFor,raceLength} from '../web/games/drift/race.js';

const token=n=>randomBytes(n).toString('hex');
const both={drift4:1,gates:1},older={drift4:1};
async function until(check){
 for(let i=0;i<300;i++){if(check())return;await wait(8)}
 assert.fail('Timeout '+check)
}

async function round(a,b,cars,gates,bond=false){
 const users=[0,1].map(()=>({key:token(16),device:token(32)}));
 const member=(key,device)=>users.find(u=>u.key===key&&u.device===device)?.key;
 const members={auth:({key,device})=>({id:member(key,device)}),check:member,
   authorizedOwner:member,pending:()=>[],touch:()=>{}};
 const main=listen(catalog,{members,countdown:30,grace:8000});
 const {srv,hub}=main,clients=[];
 try{
  await once(srv,'listening');
  assert.equal(srv.address().address,'127.0.0.1');
  if(bond)hub.bondLink=key=>({pair:'pair',other:users.find(u=>u.key!==key).key});
  async function connect(index,caps){
   const ws=new WebSocket('ws://127.0.0.1:'+srv.address().port+'/v1/play');
   const c={ws,send:(t,data)=>ws.send(JSON.stringify({t,...data}))},reader=new SnapReader();
   clients.push(c);
   ws.on('message',msg=>{
    const m=reader.read(JSON.parse(msg),()=>assert.fail('missing base'));
    if(m)c[m.t]=m
   });
   await once(ws,'open');
   c.send('hello',{v:2,build:207,bond:1,follow:1,delta:1,...users[index],...caps});
   await until(()=>c.hello);
   if(bond)c.send('bond',{op:'ready',on:true});
   return c
  }
  const h=await connect(0,a),g=await connect(1,b);
  if(bond){
   g.send('bond',{op:'watch'});
   await until(()=>h.bond?.op==='prompt');
   h.send('bond',{op:'accept',id:h.bond.id});
   await until(()=>g.follow?.op==='start'&&h.follow?.op==='start')
  }else{
   h.send('create',{game:'drift'});
   await until(()=>h.room);
   g.send('join',{code:h.room.code})
  }
  await until(()=>g.room&&h.room.players[1]?.online);
  const code=h.room.code,r=hub.rooms.get(code);
  assert.equal(r.game,'drift');
  assert.equal(r.p.length,2);
  for(const c of [h,g])c.send('ready',{on:true});
  await until(()=>h.room.phase==='play'&&g.room.phase==='play'&&h.snap&&g.snap);
  for(const c of [h,g]){
   assert.equal(c.snap.s.p.length,cars);
   assert.equal(c.snap.s.gates===1,gates);
   c.send('i',{round:r.round,q:1,a:{k:'vote',v:3}})
  }
  await until(()=>r.data.vote.every(x=>x===3));
  // Skip only the vote grace timer. Let the real server enter the grid.
  r.data.grace=.001;
  await until(()=>h.snap.s.phase==='grid'&&g.snap.s.phase==='grid');
  if(cars===4){
   for(const c of [h,g])assert.equal(c.snap.s.length,raceLength(3,4,gates));
   if(gates)assert.ok(r.data.length>raceLength(3,4,false))
  }
  if(gates){
   // Place both players just before the same fork after two collected stars.
   // The server alone awards each lane and both views must see both awards.
   const oldSeat=r.p[1],state=r.data;
   const next=Array.from({length:40},(_,i)=>i+1).find(i=>gateFor(state,i));
   const gate=gateFor(state,next);
   state.wait=.001;
   for(const [i,p] of state.p.slice(0,2).entries()){
    Object.assign(p,{next,stars:2,x:(i?-.52:.52)*gate.cyan,d:gate.d-.1,v:50,energy:10})
   }
   await until(()=>h.snap.s.p[0].stars===3&&g.snap.s.p[1].stars===3);
   for(const c of [h,g]){
    const [cyan,gold]=c.snap.s.p;
    assert.equal(cyan.gate,1);assert(cyan.energy>=46);
    assert.equal(gold.gate,2);assert(gold.dash>0);
    assert(cyan.star>0&&gold.star>0)
   }
   if(!bond){
    const early=await connect(1,older);
    early.send('join',{code,resume:true});
    await until(()=>early.err);
    assert.equal(early.err.code,'game');assert.equal(r.p[1],oldSeat);
    assert(!r.paused&&g.ws.readyState===1);early.ws.terminate()
   }
   g.ws.terminate();
   await until(()=>h.room.paused);
   const old=await connect(1,older);
   if(!bond)old.send('join',{code,resume:true});
   await until(()=>old.err);
   assert.equal(old.err.code,'game');assert.equal(r.p[1],oldSeat);
   assert.equal(r.data,state);assert(r.paused);
   old.ws.terminate();
   const replacement=await connect(1,both);
   if(!bond)replacement.send('join',{code,resume:true});
   await until(()=>replacement.snap&&!h.room.paused);
   assert.equal(replacement.room.seat,1);
   assert.equal(replacement.snap.s.gates,1);
   assert.equal(replacement.snap.s.length,state.length);
   assert.equal(replacement.snap.s.seed,state.seed);
   assert.deepEqual(replacement.snap.s.p.slice(0,2).map(p=>p.stars),[3,3]);
   assert.equal(r.data,state);assert.equal(hub.stats.reconnects,1)
  }
  // Jump the watchdog's integer counter, not the client clock. No load loop.
  r.tick=660*60-1;hub.tick();
  if(gates){
   assert.equal(r.phase,'play');
   r.tick=780*60-1;hub.tick()
  }
  assert.equal(r.phase,'end');assert.equal(r.data.result.winner,'draw');
  assert.equal(hub.stats.errors,0);assert.equal(hub.stats.saves,0)
 }finally{
  for(const c of clients)c.ws.terminate();
  const done=once(srv,'close');main.close();await done
 }
}
await round(both,both,4,true);
await round(both,both,4,true,true);
for(const old of [older,{drift4:1,gates:'1'},{drift4:1,gates:true}]){
 await round(both,old,4,false);await round(old,both,4,false)
}
await round(both,{gates:1},2,false);
console.log('PASS Drift gates negotiation, shared grid, room and partner reconnect, reserved seats and mixed versions');
