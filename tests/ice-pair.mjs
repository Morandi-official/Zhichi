import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import WebSocket from 'ws';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
import {iceProvider,optionalIce} from '../server/ice.mjs';
import {createHmac} from 'node:crypto';
const secret=randomBytes(32).toString('hex');
const ice=iceProvider({ip:'192.0.2.1',secret});
assert.equal(optionalIce(undefined),null);
assert.equal(iceProvider({ip:'invalid',secret}),null);
const main=listen(catalog,{countdown:100,ice});
await once(main.srv,'listening');
const url='ws://127.0.0.1:'+main.srv.address().port+'/v1/play';
const clients=[];
const randomId=()=>randomBytes(8).toString('hex');
const packet=(id,kind=1,bytes=Buffer.from([1,2,3]))=>
 Buffer.concat([Buffer.from([67,kind]),Buffer.from(id,'hex'),bytes]);
async function client({call=true,key=randomBytes(16).toString('hex'),flash=true}={}){
 const ws=new WebSocket(url),p={key,ws,msg:[],frames:[]};clients.push(p);
 ws.on('message',(data,binary)=>{
  if(binary)p.frames.push(data);
  else p.msg.push(JSON.parse(data))
 });
 p.send=(t,m={})=>ws.send(JSON.stringify({t,...m}));
 p.signal=(op,id,data={})=>p.send('call',{op,id,data});
 p.take=async(t,pred=()=>true)=>{
  for(let i=0;i<320;i++){
   const index=p.msg.findIndex(m=>m.t===t&&pred(m));
   if(index>=0)return p.msg.splice(index,1)[0];
   await sleep(5)
  }
  throw Error('Missing '+t+' '+p.msg.map(x=>x.t).slice(-7))
 };
 p.call=(op,id)=>p.take('call',m=>m.op===op&&m.id===id);
 p.flush=async()=>{p.send('ping',{time:17});await p.take('pong')};
 p.clear=()=>{p.msg.length=0;p.frames.length=0};
 await once(ws,'open');
 p.send('hello',{v:2,key,rtc60:1,call:call?1:undefined,flash:flash?1:undefined});
 p.hello=await p.take('hello');return p
}
async function join(a,b,game){
 a.send('create',{game});const {code}=await a.take('room');
 b.send('join',{code});
 const room=await b.take('room',m=>m.code===code);
 await a.take('room',m=>m.code===code&&m.players[1]);
 return room
}
try{
 const [a,b,c]=await Promise.all([client(),client(),client()]);
 const id=randomId();
 await join(a,b,'ice');
 await a.flush();await b.flush();
 assert(!clients.some(x=>x.msg.some(m=>m.t==='iceConfig')));
 a.signal('invite',id,{video:true,camAvc:true});
 await b.call('invite',id);
 const credentials=[];
 for(const p of [a,b]){
   const m=await p.take('iceConfig');
   assert.equal(m.servers.length,2);
   const [stun,turn]=m.servers;
   assert.equal(stun.urls,'stun:192.0.2.1:3478');
   assert.equal(turn.urls,'turn:192.0.2.1:3478?transport=udp');
   assert(Math.abs(+turn.username.split(':')[0]-Date.now()/1000-3600)<3);
   assert.equal(turn.credential,createHmac('sha1',secret).update(turn.username).digest('base64'));
   credentials.push(turn.credential);
   assert(!JSON.stringify(m).includes(secret));
 }
 assert.notEqual(...credentials);
 b.signal('accept',id,{video:true,camAvc:true});await a.call('accept',id);
 assert(!c.msg.some(m=>m.t==='iceConfig'));
 console.log('ICE config only to invited pair, short unique credentials OK');
}finally{for(const p of clients)p.ws.terminate();main.close()}
