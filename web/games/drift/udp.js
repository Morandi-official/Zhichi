import {channelOptions,credentials,description,inputSuffix} from './datagram.js'
import {decodeDatagram} from './packet.js'

// The optional channel is data-only. No microphone, camera, third-party
// signalling or shared PeerConnection with the call. Control is always WSS.
export class RaceUDP{
 constructor({host,valid,signal,owner,round,deliver}){
   this.host=host;this.valid=valid;this.signal=signal
   this.owner=owner;this.round=round;this.deliver=deliver
   this.attempt=0;this.failures=0
   this.start()
 }
 async start(){
   if(this.closed||!this.valid())return
   const id=++this.attempt
   try{
     const pc=this.pc=new RTCPeerConnection({iceServers:[],bundlePolicy:'max-bundle'})
     const dc=this.dc=pc.createDataChannel('drift',channelOptions)
     const current=()=>this.pc===pc&&this.valid()
     const fail=()=>{if(current())this.retry()}
     dc.binaryType='arraybuffer'
     dc.onerror=dc.onclose=fail
     pc.onconnectionstatechange=()=>{
       if(pc.connectionState==='failed'||pc.connectionState==='closed')fail()
     }
     dc.onopen=()=>{
       if(!current())return
       clearTimeout(this.connect)
       this.opened=performance.now()
       this.last=this.opened
     }
     dc.onmessage=e=>{
       if(!current()||!this.base)return
       const m=decodeDatagram(e.data,this.base,this.round)
       if(!m)return
       this.received(m)
     }
     this.connect=setTimeout(fail,9000)
     const offer=await pc.createOffer()
     if(!current())return
     await pc.setLocalDescription(offer)
     if(current()&&!this.signal({t:'udpOffer',id,...credentials(offer.sdp)}))fail()
   }catch{if(id===this.attempt&&this.valid())this.retry()}
 }
 async answer(m){
   const pc=this.pc
   if(!pc||!this.valid()||m.id!==this.attempt)return
   if(m.t==='udpEnd')return this.retry()
   if(this.answered)return
   this.answered=true
   try{await pc.setRemoteDescription(description(m,this.host))}
   catch{if(this.pc===pc)this.retry()}
 }
 received(m){
   const at=performance.now(),old=this.owner.raceTick??-1
   // Reordered samples may never move the feedback frontier backwards.
   if(m.n>this.high){
     const good=m.n>=old-1&&m.n-this.high<=4&&at-this.last<=85
     this.high=m.n;this.last=at;this.failures=0
     this.continuous=good?this.continuous+1:0
     if(m.n-this.echo>=3||this.warm&&!good){
       this.echo=m.n
       this.warm=this.continuous>=2
       this.send({s:m.s.stage,n:m.n,ok:+this.warm})
     }
   }
   this.deliver(m)
 }
 // Both reliable streams can supply the immutable stage description. It
 // survives JSON base refreshes, but never a stage change or seat change.
 observe(m,racing){
   if(!racing||this.base?.stage!==m.s.stage){
     this.cancelInput()
     this.base=racing?m.s:null
     this.high=this.echo=-1;this.last=performance.now()
     this.continuous=0;this.warm=false
   }
   if(!this.base||!this.opened)return
   const gap=performance.now()-this.last
   if(gap>85&&this.warm){
     this.warm=false;this.continuous=0
     this.signal({t:'udpCold',id:this.attempt})
   }
   // Be patient with a handoff, but don't stay on a dead ICE mapping.
   if(gap>2600)this.retry()
 }
 send(data){
   const dc=this.dc
   if(dc?.readyState!=='open'||!this.valid()||dc.bufferedAmount>512)return false
   try{dc.send(JSON.stringify(data));return true}
   catch{this.retry();return false}
 }
 input(data){
   if(!this.base||this.dc?.readyState!=='open'||data.round!==this.round||
      data.a?.stage!==this.base.stage)return
   const suffix=inputSuffix(this.trail,data,this.owner.raceAck)
   this.cancelInput()
   if(!suffix)return
   this.trail=suffix
   this.send(suffix)
   // Repeat only the most recent unacknowledged suffix. A release carries
   // its own down edge even if the first two packets disappeared together.
   const repeat=()=>{
     if(this.trail===suffix&&suffix.q>(this.owner.raceAck||0))this.send(suffix)
   }
   this.first=setTimeout(repeat,27)
   this.second=setTimeout(repeat,64)
 }
 cancelInput(){
   clearTimeout(this.first);clearTimeout(this.second);this.trail=null
 }
 reset(){
   const {pc,dc}=this
   this.pc=this.dc=null;this.answered=this.warm=false
   this.opened=0;this.continuous=0;this.high=this.echo=-1
   this.cancelInput()
   clearTimeout(this.connect);clearTimeout(this.restart)
   if(dc)dc.onmessage=dc.onopen=dc.onclose=dc.onerror=null
   if(pc)pc.onconnectionstatechange=null
   try{pc?.close()?.catch?.(()=>{})}catch{}
 }
 retry(){
   if(this.closed)return
   this.reset()
   this.signal({t:'udpStop',id:this.attempt})
   this.restart=setTimeout(()=>this.start(),Math.min(60000,6000*2**Math.min(4,this.failures++)))
 }
 close(){this.closed=true;this.reset();this.base=null}
}
