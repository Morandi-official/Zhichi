// Two peers, real TLS + game + camera sockets. Byte-shaped local TCP
// proxies model ordered streams sharing each access link. Optional head of
// line holds simulate a lost segment, not packet loss or capture latency.
// Payloads are synthetic. This does NOT measure devices or network video.
import assert from 'node:assert/strict';
import net from 'node:net';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import WS from 'ws';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
import {Link} from '../web/relay.js';
const now=()=>performance.now();
const dir=process.env.DUO_TEST_TLS;
const tls=dir?{key:readFileSync(dir+'/test.key'),cert:readFileSync(dir+'/test.crt')}:null;
const duration=Number(process.env.HOP_SECONDS||42);
assert(duration>=20&&duration<=4*3600);
globalThis.window={addEventListener(){}};
const bound=net.Server.prototype.listen;
net.Server.prototype.listen=function(p,addr,...a){return bound.call(this,p,'127.0.0.1',...a)};
const main=listen(catalog,{tls,countdown:180});
net.Server.prototype.listen=bound;
await once(main.srv,'listening');
const addr='127.0.0.1';
const wait=async(f,tag)=>{
 const until=now()+5500;
 while(!f()&&now()<until)await sleep(8);
 assert(f(),tag)
};
let start=0;
import {radioPath} from './radio-path.mjs';
const path=radioPath(main),{proxy}=path;
const q=(samples,k)=>Math.round((samples.sort((a,b)=>a-b)[Math.ceil(samples.length*k)-1]||0)*10)/10;
async function test(split){
 const servers=[await proxy(12,7,14),await proxy(25,6,10)];
 const id=randomBytes(8).toString('hex');
 const clients=[],hits=[],pad=[],picture=[],voice=[],latest=[];
 let stage=0,shown=0,echo=0,camera=0;
 function seat(proxy){
  class Wire extends WS{
   constructor(url){
    const scheme=tls?'wss':'ws';
    super(scheme+'://'+addr+':'+proxy.address().port+new URL(url).pathname,
     tls?{origin:'https://appassets.androidplatform.net',ca:tls.cert}:{})
   }
   send(b,...p){
    if(!split&&typeof b==='string'&&b.startsWith('{')){
     const m=JSON.parse(b);
     if(m.t==='hello'){delete m.fastVideo;b=JSON.stringify(m)}
    }
    return super.send(b,...p)
   }
  }
  const s={};
  s.link=new Link({key:randomBytes(16).toString('hex'),name:'qa',avatar:0},{
   gameStream:()=>true,signal(){},
   frame(m){
    if(m.t==='room')s.room=m;
    if(m.t==='err')assert.fail(m.code);
    if(m.t==='call')s.call=m.op;
    if(m.t==='pad'&&s===clients[0]&&start){
     const input=hits[echo++];
     assert(input&&m.k===input.mask,'unexpected or lost input');
     pad.push(now()-input.at)
    }
   },
   media(data){
    if(!start)return;
    const v=new DataView(data),lag=now()-v.getFloat64(24);
    if(v.getUint8(0)===70){
     picture.push(lag);
     const read=v.getUint32(8);
     if(read>shown){latest.push(now()-hits[read-1].at);shown=read}
    }else if(v.getUint8(1)===5)voice.push(lag);
    else camera++
   }
  });
  function wire(fn){
   const prev=globalThis.WebSocket;
   globalThis.WebSocket=Wire;
   try{return fn()}finally{globalThis.WebSocket=prev}
  }
  for(const method of ['openBrowse','connect']){
   const original=s.link[method].bind(s.link);
   s.link[method]=(...args)=>wire(()=>original(...args))
  }
  s.send=(t,d)=>assert(s.link.send(t,d));
  s.callOp=op=>s.send('call',{op,id,data:{video:true,camAvc:true}});
  s.link.connect();clients.push(s);return s
 }
 function message(game,seq,key,audio=false){
  const b=Buffer.alloc(game?key?30000:3200:audio?120:key?49000:11200);
  if(game){
   b[0]=70;b[1]=key?3:4;b.writeUInt16BE(1,2);b.writeUInt32BE(seq,4);b.writeUInt32BE(echo,8)
  }else{
   b[0]=67;b[1]=audio?5:key?6:7;b.write(id,2,'hex');b.writeUInt32BE(seq,10);
   b.writeUInt16BE(audio?48000:1920,14);b.writeUInt16BE(audio?960:1080,16)
  }
  b.writeDoubleBE(now(),24);return b
 }
 try{
  const a=seat(servers[0]),b=seat(servers[1]);
  await wait(()=>a.link.hello&&b.link.hello,'hello');
  a.send('create',{game:'blade'});await wait(()=>a.room,'create');
  b.send('join',{code:a.room.code});await wait(()=>b.room&&a.room.players[1],'join');
  a.callOp('invite');await wait(()=>b.call==='invite','invite');
  b.callOp('accept');await wait(()=>a.call==='accept','answer');
  a.callOp('fallback');
  for(const s of clients)s.send('ready',{on:true});
  await wait(()=>clients.every(s=>s.room.phase==='play'&&(!split||
    s.link.lanes.G?.live&&s.link.lanes.C?.live)),'play');
  await sleep(250);
  assert.equal(!!a.link.lanes.G,split);
  start=now();path.begin();
  let next=start,action=start,talk=start,spoken=0;
  const end=start+duration*1000;
  while(now()<end){
   const t=now();
   if(t>=action){
    action=Math.max(action+75,t+2);
    const mask=hits.length%2?0:8;
    hits.push({at:now(),mask});
    b.send('i',{a:{k:mask},q:hits.length,round:1})
   }
   if(t>=next){
    next=Math.max(next+1000/30,t+1);
    const key=++stage%60===1;
    a.link.media(message(true,stage,key));
    for(const s of clients)s.link.media(message(false,stage,key))
   }
   if(t>=talk){
    talk=Math.max(talk+20,t+2);spoken++;
    for(const s of clients)assert(s.link.media(message(false,spoken,false,true)))
   }
   await sleep(Math.min(7,Math.max(1,Math.min(action,next,talk)-now())))
  }
  await sleep(1000);
  const stats={split,duration,input:[pad.length,hits.length],voice:[voice.length,spoken*2],
   camera:[camera,stage*2],frames:[picture.length,stage],fresh:[latest.length,hits.length],
   p95p99ms:Object.fromEntries(Object.entries({pad,voice,picture,echo:latest}).map(([k,v])=>[k,[q(v,.95),q(v,.99)]]))};
  console.log('timing',JSON.stringify(stats));
  assert.equal(echo,hits.length);assert.equal(main.hub.stats.errors,0);
  assert.equal(main.hub.stats.reconnects,0);assert.equal(a.room.phase,'play');
  // Only the candidate must meet the deadlines. Always report failures
  // of the baseline instead of aborting the head-to-head on the first one.
  if(split)assert(voice.length>=spoken*1.98&&camera>=stage*1.90&&picture.length>=stage*.95);
  start=0;path.end();
  a.send('returnLobby',{round:1,code:a.room.code});
  await wait(()=>b.room.phase==='lobby','keep call');
  assert.equal(main.hub.rooms.get(a.room.code).call.id,id);
  b.callOp('end');await wait(()=>a.call==='end','hangup');
  return stats
 }finally{
  start=0;path.end();
  for(const s of clients){
   clearInterval(s.link.timer);s.link.blocked=true;s.link.closeVideo();s.link.ws?.terminate()
  }
  servers.forEach(s=>s.close());path.close();
  await sleep(250)
 }
}
try{
 const a=await test(false),b=await test(true);
 console.log('isolated vs shared, p99 pad ms:',b.p95p99ms.pad[1],a.p95p99ms.pad[1]);
}finally{main.close()}
