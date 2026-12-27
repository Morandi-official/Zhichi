import { randomBytes } from 'node:crypto';

// Each accepted pair can put game pictures and relayed camera pictures on
// separate WSS connections. Audio, input and control stay on /play. Use the
// existing whitelisted /browse endpoint, with a distinct one-use ticket.
// An auxiliary connection never authenticates a user or joins a room.
const lanes=new WeakMap();
const ready=w=>w?.readyState===1;
const online=p=>p?.fastVideo&&!p.hidden&&ready(p.ws);
const ack=Buffer.from([1]), congested=Buffer.from([2]);
const games=new Set(['blade','ice','box']);
function owner(r,kind){
 if(!r.p.every(online))return;
 if(kind==='C')return r.call?.active&&r.call.relay&&!r.call.cameraOff?.every(Boolean)?r.call:null;
 if(r.spectate?.active&&r.phase==='lobby')return r.spectate;
 if(!r.paused&&(r.phase==='count'||r.phase==='play')&&games.has(r.game))return r.data
}
function valid(slot){
 const {r,kind,session,seats}=slot;
 return lanes.get(r)?.[kind]===slot&&session===owner(r,kind)&&
  seats.every((p,i)=>r.p[i]===p&&p.room===r)
}
function retire(slot){
 const pair=lanes.get(slot.r);
 if(pair?.[slot.kind]!==slot)return;
 delete pair[slot.kind];
 slot.live=false;slot.keys.fill(null);
 for(const ws of slot.sockets){
  if(!ws)continue;
  ws.owed.length=0;ws.bytes=0;ws.terminate()
 }
}
export function closeVideo(r){
 const slots=lanes.get(r);
 if(slots?.C)retire(slots.C);
 if(slots?.G)retire(slots.G);
 lanes.delete(r)
}
export function syncVideo(r,now=Date.now()){
 if(!r.p.every(online)){closeVideo(r);return}
 let pair=lanes.get(r);
 if(!pair){pair={};lanes.set(r,pair)}
 for(const kind of ['G','C']){
  let s=pair[kind];
  if(s){
   if(!valid(s)||!s.live&&now>s.until){retire(s)}
   else{
    for(const w of s.sockets){
     if(!ready(w))continue;
     if(now-w.pongAt>13000||w.owed.length&&now-w.owed[0].at>2500){retire(s);break}
     if(now-w.pingAt>4000){w.pingAt=now;w.ping()}
    }
    continue
   }
  }
  const session=owner(r,kind);
  if(!session||kind==='C'&&session.notifySeat!=null||now<(pair[kind+'At']||0))continue;
  pair[kind+'At']=now+7500;
  const keys=r.p.map(()=>kind+randomBytes(24).toString('hex'));
  pair[kind]={r,kind,session,seats:r.p.slice(),keys,sockets:[null,null],until:now+8000};
  // The control socket can outlive many rooms and calls. Scope the
  // ticket to its announcement so a delayed grant cannot replace a
  // live socket after local cancellation. These fields grant no access.
  const scope=kind==='C'?{id:session.id}:session===r.spectate?{sid:session.sid}:{round:r.round};
  r.p.forEach((p,i)=>p.ws.send(JSON.stringify({t:'videoLane',ticket:keys[i],code:r.code,...scope})))
 }
}
// Even when the OS accepts writes instantly, downstream radio queues can
// hold seconds of video. Count only lengths and times until the WebView
// acknowledges receipt. Never retain pictures or audio on the server.
export function routeVideo(peer,kind,b,now){
 const s=lanes.get(peer.room)?.[kind];
 if(!s?.live||!valid(s))return null;
 if(s.seats[peer.seat]!==peer||s.session.paused||s.session.cameraOff?.[peer.seat])return false;
 const dst=s.sockets[1-peer.seat];
 if(!ready(dst))return false;
 const last=dst.owed[0];
 if(dst.bufferedAmount>32768||dst.owed.length>=24||
    dst.bytes+b.length>272*1024||last&&now-last.at>Math.min(480,Math.max(190,dst.floor+145)))return false;
 dst.owed.push({at:now,len:b.length});dst.bytes+=b.length;
 dst.send(b,{binary:true,compress:false});
 return true
}
export function videoClient(hub,ws,ticket){
 if(!/^[GC][a-f0-9]{48}$/.test(ticket))return ws.close(1008);
 const kind=ticket[0];
 for(const r of hub.rooms.values()){
  const s=lanes.get(r)?.[kind];
  if(!s||!valid(s)||Date.now()>s.until)continue;
  const i=s.keys.indexOf(ticket);
  if(i<0)continue;
  s.keys[i]=null;s.sockets[i]=ws;
  ws.pongAt=ws.pingAt=Date.now();
  ws.owed=[];ws.floor=Infinity;ws.bytes=0;
  ws.on('pong',()=>{ws.pongAt=Date.now()});
  ws.once('close',()=>retire(s));
  ws.on('message',(b,binary)=>{
   if(!binary||!s.live||!valid(s))return retire(s);
   if(b.length===1&&b[0]===1){
    const q=ws.owed.shift();
    if(!q)return retire(s);
    ws.bytes-=q.len;ws.floor=Math.min(ws.floor+.2,Date.now()-q.at);
    return
   }
   if(b.length<=8||b.length>98304||b[0]!== (kind==='G'?70:67)||
        b[1]===2||kind==='C'&&b[1]===5)return retire(s);
   // Same checks, consent and per-seat rate budgets as the original route.
   const sent=hub.videoPacket(s.seats[i],b);
   // Each write has exactly one FIFO receipt. Silently skipping one
   // would apply all later feedback to the wrong picture.
   if(!ready(ws)||ws.bufferedAmount>=131072)return retire(s);
   ws.send(sent?ack:congested,{binary:true,compress:false})
  });
  if(s.sockets.every(ready)){
   s.live=true;
   for(const w of s.sockets)w.send('ready')
  }
  return
 }
 ws.close(1008)
}
