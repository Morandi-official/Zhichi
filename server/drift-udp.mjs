// The worker contains only network and encryption code. Queue credit, expiry
// and feedback are per driver. A worker or NAT failure cannot pause the race.
import {Worker} from 'node:worker_threads'
import {isIPv4} from 'node:net'
import {validIce,inputCopies} from '../web/games/drift/datagram.js'
import {encodeDatagram} from '../web/games/drift/packet.js'

function worker(){
 const packaged=typeof __ZHICHI_DRIFT_WORKER__==='string'
 const source=packaged?__ZHICHI_DRIFT_WORKER__:new URL('./drift-worker.mjs',import.meta.url)
 return new Worker(source,{eval:packaged,
   resourceLimits:{maxOldGenerationSizeMb:48,maxYoungGenerationSizeMb:8},
   // No inherited credentials, application data paths or diagnostic logging.
   env:{},execArgv:[]})
}

export class RaceSockets{
 constructor(local=false){
   this.local=local
   this.lanes=new Map()
   this.next=0
 }
 // Production forbids interface enumeration. The authenticated TCP
 // connection already supplies the correct destination address behind NAT.
 address(ip){
   if(this.local)return '127.0.0.1'
   if(isIPv4(ip)&&ip!=='0.0.0.0'&&!ip.startsWith('127.'))return ip
 }
 open(offer,notify,localAddress){
   const bind=this.address(localAddress)
   if(!bind||!validIce(offer)||this.lanes.size>=2)return
   clearTimeout(this.idle)
   if(!this.worker){
     const w=this.worker=worker()
     const fail=()=>{if(this.worker===w)this.close()}
     w.on('error',fail)
     w.on('exit',fail)
     w.on('message',({id,type,data})=>{
       const lane=this.lanes.get(id)
       if(w!==this.worker||!lane)return
       if(type==='credit')lane.pending=Math.max(0,lane.pending-1)
       try{notifyLane(lane,type,data)}catch{lane.close();lane.notify('end')}
     })
   }
   const id=++this.next,w=this.worker
   const lane={notify,pending:0,
     send:(bytes)=>{
       if(!this.lanes.has(id)||lane.pending>=3)return false
       lane.pending++
       w.postMessage({id,type:'pose',data:bytes,at:performance.now()},[bytes.buffer])
       return true
     },
     close:()=>{
       if(!this.lanes.delete(id))return
       w.postMessage({id,type:'stop'})
       if(!this.lanes.size)this.idle=setTimeout(()=>this.close(),6000).unref()
     }}
   this.lanes.set(id,lane)
   w.postMessage({id,type:'offer',data:offer,bind})
   return lane
 }
 close(){
   clearTimeout(this.idle)
   const w=this.worker
   this.worker=null
   const held=[...this.lanes.values()]
   this.lanes.clear()
   w?.terminate().catch(()=>{})
   for(const lane of held)lane.notify('end')
 }
}
function notifyLane(lane,type,data){
 if(type==='packet'&&performance.now()-data.at>100)return
 lane.notify(type,data)
}

// The server never infers UDP health from a successful handshake. A client
// must keep returning recent *decoded* tick numbers, with continuity checks.
export class DriverUDP{
 constructor(pool,valid,reply,apply,r,bind){
   this.bind=bind
   this.pool=pool;this.valid=valid;this.reply=reply;this.apply=apply;this.room=r
   this.attempt=0;this.next=0
 }
 signal(m,now){
   if(m.t==='udpCold'&&m.id===this.attempt){this.cold();return}
   if(m.t==='udpStop'&&m.id===this.attempt){this.close();return}
   if(m.t!=='udpOffer'||!validIce(m)||!Number.isSafeInteger(m.id)||m.id<=this.attempt||
      m.id>999||this.next>now||!this.valid())return
   this.close()
   this.next=now+4500
   const id=this.attempt=m.id
   try{
     this.lane=this.pool.open({u:m.u,p:m.p,f:m.f},(type,data)=>{
       if(this.attempt!==id||!this.lane)return
       if(!this.valid())return this.close()
       if(type==='answer')this.reply({t:'udpAnswer',id,...data})
       if(type==='open')this.ready=true
       if(type==='credit'&&!data)this.cold()
       if(type==='packet'&&this.ready)this.read(data.text)
       if(type==='end'){this.close();this.reply({t:'udpEnd',id})}
     },this.bind)
   }catch{}
   if(!this.lane)this.reply({t:'udpEnd',id})
 }
 read(text){
   const r=this.room
   if(r.data.phase!=='race'||r.data.result)return
   let m
   try{m=JSON.parse(text)}catch{return}
   if(!m||m.s!==r.data.stage)return
   if(Object.hasOwn(m,'n')){
     if(this.stage!==m.s||!Number.isSafeInteger(m.n)||m.n<=this.echo||m.n>this.sent||
        r.tick-m.n>12)return
     const now=performance.now()
     if(now-this.last>185||m.n-this.echo>10)this.cold()
     this.last=now;this.echo=m.n
     this.streak=m.ok===1?Math.min(3,this.streak+1):0
     return
   }
   const commands=inputCopies(m,r.round)
   if(commands)for(const c of commands)this.apply(c,Date.now(),'viaUdp')
 }
 cold(){this.streak=0}
 close(){
   this.lane?.close();this.lane=null;this.ready=false;this.stage=null
   this.cold()
 }
 pose(p,getView,flow){
   const r=this.room
   if(!this.ready||r.data.phase!=='race'||r.data.result)return false
   if(this.stage!==r.data.stage){
     this.stage=r.data.stage;this.sent=this.echo=-1;this.last=-Infinity;this.cold()
   }
   // Compare elapsed time as well as ticks, including after a stalled worker
   // or a server scheduling gap. Keep TCP at full cadence during qualification.
   if(performance.now()-this.last>185||r.tick-this.echo>15)this.cold()
   try{
     const bytes=encodeDatagram(getView(),r.round,r.tick,p.ack)
     if(!bytes||!this.lane.send(bytes)){this.cold();return false}
     this.sent=r.tick
     if(flow)flow.udpSent++
     return this.streak===3
   }catch{this.close();return false}
 }
}
