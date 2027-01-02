// Secondary socket for an already authorised race. This connection must
// never drive room state, reconnect, account identity, calls or results.
import {SnapReader} from '../../wire.js'
import {decodeRace,racePacket} from './packet.js'

export function eligibleRace(link,grant){
 const s=link.scope
 return !link.hidden&&link.hello&&link.ws?.readyState===1&&s?.paired&&
   s.phase==='play'&&!s.paused&&s.game==='drift'&&s.code===grant.code&&
   s.round===grant.round&&s.seat===grant.seat
}

// Decode each ordered stream against its own base BEFORE choosing a winner.
// A delayed primary can contain hundreds of superseded frames. Keep the
// frontier after loss of the reserve until the room/round itself changes.
export function deliverRace(link,m,alternate=false){
 const scope=link.scope
 if(scope?.game!=='drift'||scope.round!==m.round||!Number.isInteger(m.n)||!m.s)return
 const race=m.s.phase==='race'&&!m.s.result
 if(alternate&&(!race||scope.phase!=='play'||scope.paused))return
 const old=link.raceTick??-1
 const fresh=m.n>old||!alternate&&m.n===old&&(!race||m.q>link.raceAck)
 link.ev.raceTiming?.()?.packet(performance.now(),race,alternate,m.n,old,fresh)
 if(!fresh)return
 link.raceTick=m.n;link.raceAck=m.q
 link.ev.frame(m)
}

export class RaceReserve{
 constructor(owner,grant){
   this.owner=owner;this.grant=grant;this.main=owner.ws
   const reader=new SnapReader()
   const w=this.socket=owner.openBrowse()
   w.binaryType='arraybuffer'
   const valid=()=>owner.reserve===this&&owner.ws===this.main&&eligibleRace(owner,grant)
   w.onopen=()=>{
     if(!valid())return this.close()
     try{w.send(grant.ticket)}catch{this.close()}
   }
   w.onerror=w.onclose=()=>this.close()
   w.onmessage=({data})=>{
     if(!valid())return this.close()
     if(!this.live){
       if(data!=='ready')return this.close()
       this.live=true;return
     }
     let m
     try{
       const lost=()=>this.close()
       if(data instanceof ArrayBuffer){
         if(!racePacket(data))return this.close()
         m=decodeRace(data,reader,lost)
       }else if(typeof data==='string'&&data.length<12000){
         const x=JSON.parse(data)
         if(x.t==='snap'||x.t==='d')m=reader.read(x,lost)
       }
     }catch{return this.close()}
     if(m?.t!=='snap'||m.round!==grant.round||m.s?.phase!=='race'||m.s.result||
         m.s.p?.length!==4||!Number.isSafeInteger(m.q)||!Number.isSafeInteger(m.n))return this.close()
     deliverRace(owner,m,true)
   }
 }
 mirror(data,packet){
   if(!this.live||this.main!==this.owner.ws||!eligibleRace(this.owner,this.grant)||
      this.socket.readyState!==1||this.socket.bufferedAmount>1024||packet.length>140||
      data.round!==this.grant.round||!Number.isInteger(data.a?.stage)||
      !(data.a.k==='boost'||data.a.k==='turn'&&typeof data.a.slide==='boolean'))return
   try{this.socket.send(packet)}catch{this.close()}
 }
 close(){
   if(this.owner.reserve===this)this.owner.reserve=null
   this.live=false
   const w=this.socket
   w.onmessage=w.onerror=w.onclose=w.onopen=null
   try{w.close()}catch{}
 }
}
