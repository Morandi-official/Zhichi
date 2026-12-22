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
 const lane = {keys, until:time+8500, sockets:[null,null]};
 lanes.set(s,lane);
 r.p.forEach((p,i)=>p.ws.send(JSON.stringify({t:'cinema',op:'pipe',sid:s.sid,ticket:keys[i]})));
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

function forward(lane,s,buf) {
 if (!lane.ready || buf.length<22 || buf.length>browseLimit || buf[0]!==87 ||
     buf.toString('hex',1,17)!==s.sid || buf[17]!==255 || buf[18]!==216 ||
     buf[19]!==255 || buf.readUInt16BE(buf.length-2)!==0xffd9) return;
 const dst=lane.sockets[1-lane.host];
 if (!writable(dst) || dst.bufferedAmount>16*1024) return;
 // Limit sustained throughput to 20 Mbit/s. No queue of old pictures.
 const now=Date.now(),dt=Math.max(0,now-(lane.at??now)),cap=384*1024;
 lane.at=now;
 lane.frames=Math.min(2,(lane.frames??2)+dt*.024);
 lane.bytes=Math.min(cap,(lane.bytes??cap)+dt*2500);
 if (lane.frames<1||lane.bytes<buf.length) return;
 lane.frames--;lane.bytes-=buf.length;
 dst.send(buf,{binary:true,compress:false});
}

export function browseClient(hub,ws) {
 const expiry=setTimeout(()=>ws.terminate(),5000);
 ws.on('error',()=>ws.terminate());
 ws.once('close',()=>clearTimeout(expiry));
 ws.once('message',(token,binary)=>{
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
