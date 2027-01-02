import {raceClient} from './drift-lane.mjs';
import {videoClient} from './video.mjs';
import {randomBytes} from 'node:crypto';

// A separate TLS socket for each seat keeps a large screen update from
// blocking the voice / control socket. No room keys, cookies or URLs here.
export const browseLimit = 17 + 288 * 1024;
const lanes = new WeakMap();
const writable = ws => ws?.readyState === 1;
const present = p => p && !p.hidden && writable(p.ws);
function live(r,s) {
 return r.cinema === s && s.active && r.phase === 'lobby' && r.p.every(present);
}

export function closeBrowse(s) {
 const lane = lanes.get(s);
 if (!lane) return;
 lanes.delete(s);
 for (const socket of lane.sockets) socket?.close(1000);
}

export function offerBrowse(r) {
 const s = r.cinema;
 if (!s || !live(r,s) || !r.p.every(p=>p.browse) || lanes.has(s)) return;
 const time = Date.now();
 if (time - (s.offeredAt||0) < 8000) return;
 s.offeredAt = time;
 const keys = r.p.map(()=>randomBytes(24).toString('hex'));
 const lane = {keys, avc:r.p.every(p=>p.avc), until:time+8500, sockets:[null,null]};
 lanes.set(s,lane);
 r.p.forEach((p,i)=>p.ws.send(JSON.stringify({t:'cinema',op:'pipe',sid:s.sid,ticket:keys[i],...(lane.avc?{avc:1}:{})})));
}

export function checkBrowse(r,now) {
 const lane = lanes.get(r.cinema);
 if (!lane) return;
 if (!live(r,r.cinema) || !lane.ready && now>lane.until) return closeBrowse(r.cinema);
 for (const socket of lane.sockets) {
  if (!writable(socket)) continue;
  if (now-socket.seen>13000) return closeBrowse(r.cinema);
  if (now-socket.probed>4000) {socket.probed=now;socket.ping()}
 }
}

// A final dropped reference can leave a static page stale until the next
// scroll. Tell only the original publisher, on the same authenticated pipe.
// A hint has no media/room data and must not create a second packet flood.
function missed(lane,buf) {
 if(buf[0]!==86)return;
 const src=lane.sockets[lane.host],now=Date.now();
 if(!writable(src)||src.bufferedAmount>4096||now<(lane.hintAfter||0))return;
 lane.hintAfter=now+240;
 src.send('lost/'+buf.readUInt32BE(17)+'/'+buf.readUInt32BE(21))
}

function forward(lane,s,buf) {
 if (!lane.ready || buf.length<22 || buf.length>browseLimit || buf.toString('hex',1,17)!==s.sid) return;
 // V | sid(16) | generation(4) | seq(4) | IDR(1) | w(2) | h(2) | Hz(1) | Annex B.
 // Only the dedicated socket of two opted-in peers accepts video access units.
 const video=buf[0]===86;
 if(video){
  if (!lane.avc || buf.length<36 || buf.length>31+270*1024 || !buf.readUInt32BE(17) ||
      buf[25]>1 || !buf[30] || buf[30]>120 || buf[31] || buf[32] ||
      !(buf[33]===1 || buf[33]===0&&buf[34]===1)) return;
  const w=buf.readUInt16BE(26),h=buf.readUInt16BE(28);
  if(Math.max(w,h)>1920||Math.min(w,h)<64||Math.min(w,h)>1280)return;
 }else if(buf[0]!==87||buf[17]!==255||buf[18]!==216||buf[19]!==255||buf.readUInt16BE(buf.length-2)!==0xffd9)return;
 const dst=lane.sockets[1-lane.host];
 if (!writable(dst)) return;
 if (dst.bufferedAmount>(video?48:16)*1024) return missed(lane,buf);
 // Limit sustained throughput to 20 Mbit/s. No queue of old pictures.
 const now=Date.now(),dt=Math.max(0,now-(lane.at??now)),cap=384*1024;
 lane.at=now;
 lane.frames=Math.min(2,(lane.frames??2)+dt*.024);
 lane.video=Math.min(5,(lane.video??5)+dt*.124);
 const kind=video?'video':'frames';
 lane.bytes=Math.min(cap,(lane.bytes??cap)+dt*2500);
 if (lane[kind]<1||lane.bytes<buf.length) return missed(lane,buf);
 lane[kind]--;lane.bytes-=buf.length;
 dst.send(buf,{binary:true,compress:false});
}

export function browseClient(hub,ws) {
 const expiry=setTimeout(()=>ws.terminate(),5000);
 ws.on('error',()=>ws.terminate());
 ws.once('close',()=>clearTimeout(expiry));
 ws.once('message',(token,binary)=>{
  if (!binary&&token.length===49){
    clearTimeout(expiry);
    return (token[0]===82?raceClient:videoClient)(hub,ws,token.toString('utf8'))
  }
  if (binary||token.length!==48) return ws.close(1008);
  const ticket=token.toString('utf8');
  for (const r of hub.rooms.values()) {
   const s=r.cinema,lane=lanes.get(s);
   if (!lane||Date.now()>lane.until||!live(r,s)) continue;
   const index=lane.keys.indexOf(ticket);
   if (index<0) continue;
   lane.keys[index]=null;
   clearTimeout(expiry);
   lane.sockets[index]=ws;
   ws.probed=ws.seen=Date.now();
   ws.on('pong',()=>{ws.seen=Date.now()});
   ws.once('close',()=>{if (lanes.get(s)===lane) closeBrowse(s)});
   ws.on('message',(buf,bin)=>{
    if (!bin||index!==r.host||lanes.get(s)!==lane||!live(r,s)) return ws.close(1008);
    forward(lane,s,buf);
   });
   if (lane.sockets.every(writable)) {
    lane.ready=true;lane.host=r.host;
    for(const socket of lane.sockets) socket.send('ready');
   }
   return;
  }
  ws.close(1008);
 });
}
