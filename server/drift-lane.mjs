import {DriverUDP} from './drift-udp.mjs'
// Optional racing reserve on an independent TLS connection. The primary
// remains authoritative for rooms, menus, calls, disconnections and results.
// A ticket is bound to one installed seat and one live race, never a login.
import {randomBytes} from 'node:crypto'
import {SnapWriter} from '../web/wire.js'
import {encodeRace} from '../web/games/drift/packet.js'

const slots=new WeakMap()
const ready=ws=>ws?.readyState===1
const present=p=>p?.hello&&!p.hidden&&!p.revoked&&ready(p.ws)
const active=r=>r.game==='drift'&&r.phase==='play'&&!r.paused&&
 r.data?.p?.length===4&&r.p.every(present)
function valid(l){
 const {r,seat,peer}=l
 return slots.get(r)?.[seat]===l&&active(r)&&r.data===l.game&&
    r.round===l.round&&r.p[seat]===peer&&peer.room===r&&peer.seat===seat&&peer.ws===l.control
}
function retire(l){
 const list=slots.get(l.r)
 if(list?.[l.seat]!==l)return
 list[l.seat]=null
 l.ticket=null
 l.udp?.close()
 l.socket?.terminate()
}
export function closeRace(r){
 const list=slots.get(r)
 if(!list)return
 for(const l of list)if(l)retire(l)
 slots.delete(r)
}
export function syncRace(r,now=Date.now()){
 if(!active(r)){closeRace(r);return}
 let list=slots.get(r)
 if(!list){list=[];slots.set(r,list)}
 r.p.forEach((peer,seat)=>{
   if(!peer.raceReserve)return
   const l=list[seat]
   if(l){
     if(!valid(l)||now>l.until)retire(l)
     else{
       if(ready(l.socket)&&now-l.probe>4000){l.probe=now;l.socket.ping()}
       return
     }
   }
   if(now<list['next'+seat])return
   list['next'+seat]=now+8000
   const ticket='R'+randomBytes(24).toString('hex')
   list[seat]={ticket,seat,r,peer,control:peer.ws,round:r.round,game:r.data,until:now+8000,
      writer:new SnapWriter(),sent:-Infinity,ack:peer.ack}
   peer.ws.send(JSON.stringify({t:'raceLane',ticket,code:r.code,round:r.round,seat,...(peer.raceUdp?{udp:1}:{})}))
 })
}

// Arm only on a valid, opted-in race sample and publish only alongside
// the next one. A broken connection, new race, hidden player, or missed
// reporting interval discards this seat's counters. The server window runs
// receipt-to-receipt; its boundaries can differ from the client's window.
export function raceDelivery(p,row,now){
 const r=p.room,l=slots.get(r)?.[p.seat]
 if(!l||l.peer!==p)return
 const old=l.flow
 l.flow=null
 if(row.kind!=='game'||row.activity!=='drift'||row.metrics.gMainGap==null||
    !valid(l)||r.data.phase!=='race'||r.data.result)return
 l.flow={start:now,stage:r.data.stage,tick:r.tick,
    stats:{opportunities:0,limited:0,blocked:0,peakBytes:0,viaReserve:0,
       ...(p.raceUdp?{udpSent:0,udpTrim:0,viaUdp:0}:{})}}
 if(!old||old.stage!==r.data.stage||now<=old.start||now-old.start>7500||
    !old.stats.opportunities||r.tick<=old.tick)return
 row.delivery={span:now-old.start,ticks:r.tick-old.tick,...old.stats}
}

// Never inspect payloads or keep per-packet history. These are counts of
// PRIMARY send decisions, not TCP retransmission counts or link capacity.
export function raceQueue(p,r,pending){
 const l=slots.get(r)?.[p.seat]
 if(!l?.flow||l.peer!==p)return
 const f=l.flow
 if(Date.now()-f.start>7500||f.stage!==r.data.stage||r.data!==l.game){
   l.flow=null;return
 }
 const s=f.stats
 s.opportunities++
 s.peakBytes=Math.max(s.peakBytes,Math.min(pending,16777216))
 return s
}

// Never put the reserve behind the primary's send queue. It has its own
// baseline and no dependency on the primary sequence. A steady anchor every
// six ticks bridges a stuck TCP read. Give fresh commands an earlier receipt
// but never copy every frame of a burst of thumb movement.
export function reservePose(r,p,getView,flow){
 const l=slots.get(r)?.[p.seat]
 if(!l||!ready(l.socket)||l.peer!==p||!valid(l)||r.data.phase!=='race'||r.data.result)return
 const hot=l.udp?.pose(p,getView,flow)
 if(l.socket.bufferedAmount>1536||r.tick-l.sent<(l.ack===p.ack?6:2))return hot
 try{
   const view=getView()
   const bytes=encodeRace(view,l.writer,r.round,r.tick,p.ack)
   if(bytes)l.socket.send(bytes,{binary:true,compress:false})
   else l.socket.send(l.writer.write(JSON.stringify(view),r.round,r.tick,p.ack))
   l.sent=r.tick;l.ack=p.ack
 }catch{retire(l);return false}
 return hot
}

function command(m,l){
 const a=m?.a
 if(m?.t!=='i'||m.round!==l.round||!Number.isSafeInteger(m.q)||m.q<1||m.q>1e9||
    !a||!Number.isInteger(a.stage)||Object.keys(m).some(k=>!['t','a','q','round'].includes(k)))return false
 if(a.k==='boost')return Object.keys(a).length===2
 return a.k==='turn'&&Number.isFinite(a.v)&&Math.abs(a.v)<=1&&typeof a.slide==='boolean'&&
   Object.keys(a).length===4
}
export function raceClient(hub,ws,ticket){
 if(!/^R[a-f0-9]{48}$/.test(ticket))return ws.close(1008)
 const now=Date.now()
 for(const r of hub.rooms.values()){
   const l=slots.get(r)?.find(x=>x?.ticket===ticket)
   if(!l||!valid(l)||now>l.until)continue
   l.socket=ws;l.ticket=null;l.probe=now;l.until=now+13000
   const p=l.peer
   let since=now,tokens=45
   ws.once('close',()=>retire(l))
   ws.on('pong',()=>{l.until=Date.now()+13000})
   function apply(m,time,via){
     // All paths share this same per-seat input frontier. Only a contiguous
     // suffix may win. A missing vote or pit action must arrive via control.
     if(m.q!==p.ack+1||m.a.stage!==r.data.stage||r.data.phase!=='race'||
        r.data.result||r.data.finish?.[l.seat]||p.raceCopies?.size>=320)return
     if(!hub.mirrorInput(p,m,time))return
     if(l.flow&&time-l.flow.start<=7500)l.flow.stats[via]++
     ;(p.raceCopies??=new Set()).add(m.q)
   }
   if(p.raceUdp)l.udp=new DriverUDP(hub.racePool,
     ()=>valid(l)&&ready(ws)&&Date.now()<=l.until,
     data=>{if(ready(ws)&&ws.bufferedAmount<4096)ws.send(JSON.stringify(data))},apply,r,p.raceBind)
   ws.on('message',(b,bin)=>{
     const time=Date.now()
     tokens=Math.min(45,tokens+Math.max(0,time-since)*.082)-1;since=time
     if(bin||b.length>(l.udp?300:140)||tokens<0||!valid(l)||time>l.until)return retire(l)
     let m
     try{m=JSON.parse(b.toString())}catch{return retire(l)}
     if(l.udp&&(m?.t==='udpOffer'||m?.t==='udpStop'||m?.t==='udpCold'))return l.udp.signal(m,time)
     if(b.length>140||!command(m,l))return retire(l)
     apply(m,time,'viaReserve')
   })
   ws.send('ready')
   return
 }
 ws.close(1008)
}
