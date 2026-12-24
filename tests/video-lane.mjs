// Local loopback only. Real Link + Hub + WSS framing (no TLS on local).
// Payloads are synthetic counters, never microphone, display or camera data.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import WS from 'ws';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
import {Link} from '../web/relay.js';
import {pictureKind} from '../web/video-lane.js';

const outages=process.env.VIDEO_LANE_OUTAGES==='1';
const duration=Number(process.env.VIDEO_LANE_SECONDS||0);
assert(Number.isFinite(duration)&&duration>=0&&duration<=8*3600);
const main=listen(catalog,{countdown:160});
await once(main.srv,'listening');
const endpoint='ws://127.0.0.1:'+main.srv.address().port;
globalThis.window={addEventListener(){}};
class LocalSocket extends WS{
 constructor(url){super(endpoint+new URL(url).pathname)}
}
globalThis.WebSocket=LocalSocket;
const all=[],clock=()=>performance.now();
const wait=async(f,label,timeout=2800)=>{
 const end=clock()+timeout;
 while(!f()&&clock()<end)await sleep(5);
 assert(f(),'deadline: '+label)
};
function client(){
 const profile={name:'test',key:randomBytes(16).toString('hex'),avatar:1};
 const p={frames:0,camera:0,speech:0,gameAudio:0,controls:0,delay:[],lag:[],sequence:0,maxBytes:0};
 p.link=new Link(profile,{
  gameStream:()=>true,
  signal(){},
  frame(m){
   if(m.t==='room')p.room=m;
   if(m.t==='err')throw Error('room '+m.code);
   if(m.t==='call')p.call=m;
   if(m.t==='pad'){p.controls++;if(p.inputAt)p.delay.push(clock()-p.inputAt)}
   if(m.t==='spectate')p.watch=m;
   if(m.t==='left')p.leave=true
  },
  media(data){
   const b=new Uint8Array(data);
   if(pictureKind(b)==='G'){p.frames++;p.sequence=new DataView(data).getUint32(4)}
   else if(pictureKind(b)==='C')p.camera++;
   else if(b[0]===67)p.speech++;
   else p.gameAudio++;
   if(data.byteLength>=40)p.lag.push(clock()-new DataView(data).getFloat64(24))
  }
 });
 p.send=(t,d)=>assert(p.link.send(t,d));
 p.signal=(op,id)=>p.send('call',{id,op,data:{video:true,camAvc:true}});
 p.link.connect();
 all.push(p);
 return p
}
const game=(round,seq,n=3800,kind=4)=>{
 const b=Buffer.alloc(n);
 b[0]=70;b[1]=kind;b.writeUInt16BE(round,2);b.writeUInt32BE(seq,4);b.writeDoubleBE(clock(),24);
 return b
};
const pic=(id,seq,n=7200,kind=7)=>{
 const b=Buffer.alloc(n);
 b[0]=67;b[1]=kind;b.write(id,2,'hex');b.writeUInt32BE(seq,10);
 b.writeUInt16BE(1280,14);b.writeUInt16BE(720,16);b.writeDoubleBE(clock(),24);
 return b
};
const quantile=(a,q)=>Math.round((a.sort((a,b)=>a-b)[Math.ceil(a.length*q)-1]||0)*10)/10;
const usable=(a,b,k)=>a.link.lanes[k]?.live&&b.link.lanes[k]?.live;
const laneOk=(p,k)=>assert((p.link.lanes[k]?.flight.length??0)<=24);
async function traffic(a,b,id){
 const begin=clock(),end=begin+duration*1000;
 let last=begin,nextFrame=begin,nextControl=begin,nextVoice=begin,seq=0,actions=0;
 let attempted=0,sent=0,worst=0,memory=0;
 const base=[b.frames,a.camera,b.camera,a.speech,b.speech,a.controls];
 const results=[];
 let reports=0,lagMax=0,lateWake=0,prev=clock(),voice=0;
 while(clock()<end){
  const now=clock();
  const delay=now-prev;prev=now;
  if(delay>35)lateWake++;
  lagMax=Math.max(lagMax,Math.round(delay));
  if(now>=nextFrame){
   nextFrame=Math.max(nextFrame+1000/30,now+1);
   seq++;
   const key=(seq%60)===1;
   for(const [p,k,d] of [[a,'G',game(1,seq,key?27000:3200,key?3:4)],
     [a,'C',pic(id,seq,key?45000:9500,key?6:7)],[b,'C',pic(id,seq,key?42000:9000,key?6:7)]]){
    attempted++;
    if(p.link.media(d))sent++;
    const l=p.link.lanes[k];assert(l?.live);
    laneOk(p,k);p.maxBytes=Math.max(p.maxBytes,l.bytes)
   }
  }
  if(now>=nextVoice){
   voice++;nextVoice=Math.max(nextVoice+20,now+1);
   for(const p of [a,b])assert(p.link.media(pic(id,seq,110,5)))
  }
  if(now>=nextControl){
   nextControl=Math.max(nextControl+75,now+5);
   a.inputAt=clock();
   b.send('i',{a:{k:actions%2?0:8},q:++actions,round:1})
  }
  if(now-last>=30000||end-now<4&&now-last>400){
   const lag=a.lag.splice(0).concat(b.lag.splice(0));
   const controls=a.delay.splice(0);
   const mem=process.memoryUsage();
   const r={elapsed:Math.round((now-begin)/1000),p95PadMs:quantile(controls,.95),p99PadMs:quantile(controls,.99),p95PacketMs:quantile(lag,.95),heapMB:Math.round(mem.heapUsed/1048576),rssMB:Math.round(mem.rss/1048576),media:lag.length};
   worst=Math.max(worst,r.p95PadMs);memory=Math.max(memory,r.heapMB);
   results.push(r);reports++;
   if(reports%10===1)console.log('interval',JSON.stringify(r));
   assert.equal(main.hub.stats.errors,0);assert.equal(a.room.phase,'play');
   last=now
  }
  await sleep(Math.min(8,Math.max(1,Math.min(nextVoice,nextControl,nextFrame)-clock())))
 }
 await sleep(250);
 const counts=[b.frames,a.camera,b.camera,a.speech,b.speech,a.controls].map((v,i)=>v-base[i]);
 const report={lagMax,lateWake,voice,seconds:duration,seq,attempted,sent,counts,inputs:actions,worstIntervalPadP95:worst,maxHeapMB:memory,maxOutstandingBytes:Math.max(a.maxBytes,b.maxBytes),intervals:results.length,disconnects:main.hub.stats.reconnects,errors:main.hub.stats.errors};
 console.log('endurance',JSON.stringify(report));
 assert(counts.slice(0,3).every(n=>n>=seq*.99));assert(counts[5]>=actions*.99);
 assert(counts[3]>=voice*.99&&counts[4]>=voice*.99);
 assert.equal(report.disconnects,0);assert.equal(report.errors,0)
}
async function interrupt(a,b,id){
 // Stall exactly one browser read path and exercise both directions.
 // The durations mirror long inter-picture gaps, not an assumption
 // that the observed gaps were caused by a particular network hop.
 let seq=0,q=300000;
 for(const [kind,ms] of [['G',2115],['G',3111],['G',5334],['C',24346]]){
  const other=kind==='G'?'C':'G',healthy=a.link.lanes[other];
  await wait(()=>usable(a,b,kind),'new lane '+kind,12000);
  const socket=b.link.lanes[kind].socket;
  const controls=a.controls,voice=b.speech;
  const start=clock(),data=kind==='G'?'frames':'camera',alt=kind==='G'?'camera':'frames';
  const seen=b[data],passed=b[alt];
  let count=0,largest=0,travel=0,alternate=0;
  socket.pause();
  while(clock()-start<ms){
   const value=++seq;
   const ok=a.link.media(game(1,value,3600,3));
   const cam=a.link.media(pic(id,value,11000,6));
   if(kind==='G'?cam:ok)alternate++;
   a.link.media(pic(id,value,160,5));
   a.inputAt=clock();b.send('i',{round:1,q:++q,a:{k:q%2?8:0}});
   count++;
   if(a.link.lanes[kind]?.live)largest=Math.max(largest,a.link.lanes[kind].bytes);
   if(b[data]>seen)travel++;
   await sleep(34)
  }
  socket.resume();await sleep(120);
  assert.equal(a.link.lanes[other],healthy,'independent transports');
  assert(a.controls-controls>=count*.98&&b.speech-voice>=count*.98);
  assert(b[alt]-passed>=alternate*.95);
  assert(largest<=272*1024);
  assert(a.link.hello&&b.link.hello);
  const prev=b[data],recovery=clock();
  await wait(()=>{
   if(prev<b[data])return true;
   if(kind==='G')a.link.media(game(1,++seq,3600,3));
   else a.link.media(pic(id,++seq,11000,6));
   return false
  },'live after interruption',1500);
  await wait(()=>usable(a,b,kind),'independent renegotiation',13000);
  console.log('outage',JSON.stringify({kind,ms,count,controls:a.controls-controls,
   voice:b.speech-voice,alternate:b[alt]-passed,largest,rerouted:!!travel,
   restoredLaneMs:Math.round(clock()-recovery)}));
  await sleep(150)
 }
 assert.equal(main.hub.stats.reconnects,0);
}
try{
 const a=client(),b=client(),id=randomBytes(8).toString('hex');
 await wait(()=>a.link.hello&&b.link.hello,'hello');
 a.send('create',{game:'blade'});
 await wait(()=>a.room,'create');
 const code=a.room.code;
 b.send('join',{code});await wait(()=>b.room&&a.room.players[1],'join');
 a.signal('invite',id);await wait(()=>b.call?.op==='invite','invite');
 b.signal('accept',id);await wait(()=>a.call?.op==='accept','accept');
 assert(!a.link.lanes.C&&!a.link.lanes.G);
 a.signal('fallback',id);await wait(()=>usable(a,b,'C'),'camera lane');
 for(const p of [a,b])p.send('ready',{on:true});
 await wait(()=>a.room.phase==='play'&&b.room.phase==='play'&&usable(a,b,'G'),'game lane');
 assert.notEqual(a.link.lanes.C.socket,a.link.lanes.G.socket);
 const speech=pic(id,1,156,5),musicless=game(1,1,160,2);
 a.link.media(game(1,1));a.link.media(pic(id,1));b.link.media(speech);a.link.media(musicless);
 await wait(()=>b.camera===1&&b.frames===1&&a.speech===1&&b.gameAudio===1,'separate media');
 if(duration)await traffic(a,b,id);
 if(outages)await interrupt(a,b,id);
 // Stop the receiving camera and game sockets. Their kernel send buffers
 // remain writable. Each lane should stop admitting pictures independently.
 for(const k of ['G','C'])b.link.lanes[k].socket.pause();
 const before=b.frames,voices=b.speech,keys=a.controls;
 for(let n=0;n<40;n++){
  a.link.media(game(1,n+2,2500));a.link.media(pic(id,n+2,2500));
  if(n%3===0)a.link.media(speech);
  if(n%4===0)b.send('i',{round:1,q:700000+n,a:{k:n%8?8:0}});
  await sleep(12)
 }
 assert.equal(b.frames,before);assert(a.controls>keys+6&&b.speech>=voices+10);
 assert(a.link.lanes.C.busy&&a.link.lanes.G.busy);
 for(const k of ['G','C'])b.link.lanes[k].socket.resume();
 await sleep(180);
 assert(b.frames-before>0&&b.frames-before<=24);
 // Missing media lane must not disconnect the control path.
 b.link.lanes.C.socket.terminate();
 await wait(()=>!a.link.lanes.C&&!b.link.lanes.C,'fallback');
 const c=b.camera;
 assert(a.link.media(pic(id,222)));
 await wait(()=>b.camera===c+1,'control fallback');
 assert(usable(a,b,'G'));
 b.send('returnLobby',{round:1,code});
 await wait(()=>a.room.phase==='lobby'&&!a.link.lanes.G&&!b.link.lanes.G,'leave stage');
 assert.equal(main.hub.rooms.get(code).call?.id,id);
 const f=b.frames;
 a.link.media(game(1,301));a.link.media(speech);
 await sleep(100);assert.equal(b.frames,f);
 a.signal('end',id);await wait(()=>b.call?.op==='end','hangup');
 assert.equal(main.hub.rooms.get(code).call,null);
 assert.equal(main.hub.stats.errors,0);
 console.log('Video lanes OK: active call, camera & stage, pressure, pad, speech, recovery, exit')
}finally{
 for(const p of all){
  clearInterval(p.link.timer);p.link.closeVideo();p.link.ws?.terminate()
 }
 main.close()
}
