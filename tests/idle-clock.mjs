import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
import {setTimeout as sleep} from 'node:timers/promises';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import WebSocket from 'ws';
import assert from 'node:assert/strict';
const main=listen(catalog,{countdown:110,grace:500});
const {hub,srv,perf}=main;
await once(srv,'listening');
const url='ws://127.0.0.1:'+srv.address().port+'/v1/play';
const ws=new WebSocket(url);
const send=(t,extra={})=>ws.send(JSON.stringify({t,...extra}));
const inbox=[];
async function until(t){
 for(let i=0;i<100;i++){
  const index=inbox.findIndex(v=>v.t===t);
  if(index>=0)return inbox.splice(index,1)[0];
  await sleep(15)
 }
 throw Error(t+' timeout '+JSON.stringify(inbox.filter(m=>m.t==='error')))
}
try{
 ws.on('message',msg=>inbox.push(JSON.parse(msg)));
 await once(ws,'open');
 send('hello',{v:2,name:'QA',flash:1,fastVideo:1,spectate:1,sand:1,rabbit:1,key:randomBytes(16).toString('hex')});
 await until('hello');
 await sleep(350);
 const initial=perf.ticks;
 if(!process.argv.includes('--baseline'))assert.equal(initial,0);
 const rounds=[];
 for(let i=0;i<4;i++){
  const before=perf.ticks,start=performance.now();
  send('create',{game:'air'});
  await until('room');
  await sleep(560);
  const duration=performance.now()-start;
  const diff=perf.ticks-before;
  // Long idle intervals must not be simulated when the clock wakes.
  const expected=duration*60/1000;
  assert(diff>expected-4&&diff<expected+3,'active clock drift: '+diff+' expected '+expected);
  rounds.push(+(diff*1000/duration).toFixed(1));
  send('leave');await until('left');assert.equal(hub.rooms.size,0);
  await sleep(65);const final=perf.ticks;await sleep(250);
  if(!process.argv.includes('--baseline'))assert.equal(perf.ticks,final)
 }
 console.log('Idle simulation Hz',Math.round(initial*1000/350),'active cycles',rounds,'late',perf.late)
}finally{ws.terminate();main.close()}
