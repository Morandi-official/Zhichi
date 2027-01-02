// Loopback transport only. Exercise the production WebSocket handlers and Link
// without user credentials, a physical clock benchmark or a live phone.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import WebSocket from 'ws'
import {Link} from '../web/relay.js'
import {listen} from '../server/network.mjs'
import {catalog} from '../web/catalog.js'
import {racePacket} from '../web/games/drift/packet.js'
import {validate} from '../server/diagnostics.mjs'
async function until(f){
 for(let i=0;i<400;i++){if(f())return;await wait(8)}
 assert.fail('timeout '+f)
}
const key=()=>randomBytes(16).toString('hex')
async function run(mode){
 globalThis.window=new EventTarget()
 const dir=await mkdtemp(join(tmpdir(),'drift-wire-'))
 const app=listen(catalog,{dir,countdown:1,grace:15000})
 const links=[],wsList=[]
 try{
   await once(app.srv,'listening')
   const {port,address}=app.srv.address()
   assert.equal(address,'127.0.0.1')
   let seq=0
   globalThis.WebSocket=class extends WebSocket{
     constructor(){
       super('ws://127.0.0.1:'+port+'/v1/play')
       this.pos=seq++
       this.on('message',(data,binary)=>{
         if(binary&&racePacket(data))this.raceN=(this.raceN||0)+1
       })
       wsList.push(this)
     }
     send(packet,...args){
       if(typeof packet==='string'){
         const m=JSON.parse(packet)
         // Exercise the one-socket protocol for older peers. The separate
         // reserve test routes real /browse and /play connections.
         if(m.t==='hello'){delete m.raceReserve;packet=JSON.stringify(m)}
         if(m.t==='hello'&&this.pos===1&&mode!=='both'){
           delete m.raceWire
           if(mode==='198')delete m.gates
           packet=JSON.stringify(m)
         }
       }
       return super.send(packet,...args)
     }
   }
   const connect=async id=>{
     const peer={last:0,profile:{key:id,name:'练习',avatar:1}}
     const link=peer.link=new Link(peer.profile,{
       signal(){},frame:m=>{
         if(m.t==='snap'&&m.n<peer.last&&m.round===peer.snap?.round)assert.fail('tick regression')
         if(m.t==='snap')peer.last=m.n
         if(m.t==='err')assert.fail(m.code)
         peer[m.t]=m
       },media:()=>assert.fail('race sent to media')
     })
     links.push(link)
     link.connect()
     await until(()=>peer.hello)
     return peer
   }
   const h=await connect(key()),g=await connect(key())
   assert.equal(h.hello.perfRace,1)
   assert.equal(!!g.hello.perfRace,mode==='both')
   h.link.send('create',{game:'drift'})
   await until(()=>h.room)
   const code=h.room.code
   g.link.send('join',{code})
   await until(()=>g.room&&h.room?.players[1]?.online)
   for(const c of [h,g])c.link.send('ready',{on:true})
   await until(()=>h.room.phase==='play'&&g.room.phase==='play'&&g.snap&&h.snap)
   const r=app.hub.rooms.get(code)
   const data=r.data,round=r.round
   for(const c of [h,g])c.link.send('i',{a:{k:'vote',v:5},round,q:1})
   await until(()=>data.vote.every(x=>x===5))
   data.grace=.0001
   await until(()=>h.snap.s.phase==='grid'&&g.snap.s.phase==='grid')
   data.wait=.0001
   await until(()=>h.snap.s.phase==='race'&&g.snap.s.phase==='race'&&h.link.ws.raceN>2)
   assert.equal(h.snap.s.p.length,4)
   assert.equal(h.snap.s.gates===1,mode!=='198')
   assert.equal(!!g.link.ws.raceN,mode==='both')
   for(const [i,c] of [h,g].entries()){
     c.link.send('i',{a:{k:'turn',v:i?-1:1,slide:true,stage:0},q:2,round})
   }
   await until(()=>[h,g].every(c=>c.snap.q===2&&c.snap.s.p[0].turn===1&&c.snap.s.p[1].turn===-1))
   for(const c of [h,g])c.link.send('i',{a:{k:'turn',v:0,slide:false,stage:0},q:3,round})
   await until(()=>[h,g].every(c=>c.snap.q===3&&!c.snap.s.p[0].turn&&!c.snap.s.p[1].turn))

   if(mode==='both'){
     for(const [me,other,slot] of [[h,g,0],[g,h,1]]){
       // At 1.5 kB the compact transport should send new ACKs but avoid
       // adding out-of-date racing poses. Other seat must stay responsive.
       const w=r.p[slot].ws
       const lag=n=>Object.defineProperty(w,'bufferedAmount',{configurable:true,get:()=>n})
       lag(1500)
       try{
         const mine=me.link.ws.raceN,theirs=other.link.ws.raceN
         await until(()=>other.link.ws.raceN>=theirs+16)
         // A slow seat still receives fresh poses with no input and has
         // a lower delivery rate than its uncongested partner.
         assert(me.link.ws.raceN>mine && me.link.ws.raceN-mine<other.link.ws.raceN-theirs)
         me.link.send('i',{a:{k:'turn',v:1,slide:true,stage:0},q:4,round})
         await until(()=>me.snap.q===4 && me.snap.s.p[slot].turn===1)
         me.link.send('i',{a:{k:'turn',v:0,slide:false,stage:0},q:5,round})
         // A server-side short tap can still be active on the ACK tick.
         await until(()=>me.snap.q===5 && me.snap.s.p[slot].turn===0)
         for(const pressure of [4800,9100]){
           lag(pressure)
           const at=me.snap.n
           await until(()=>me.snap.n>=at+8)
           assert(me.snap.n-at<30)
         }
         lag(20000)
         const a=me.snap.n,b=other.snap.n
         await until(()=>other.snap.n>b+14)
         assert.equal(me.snap.n,a)
         me.link.send('sync')
         await until(()=>me.snap.n>a+9)
       }finally{delete w.bufferedAmount}
       await until(()=>me.snap.n+1>=other.snap.n && r.p[slot].lastAck===5)
       console.log('PASS pressure, current input, forced refresh and recovery seat',slot)
     }
   }
   const metrics={span:5000,gSnapGap:52,gLateN:1,gBurstN:4,gStopMs:0}
   const perf={v:1,kind:'game',build:214,call:null,ref:round,data:metrics}
   for(const [i,p] of r.p.entries()){
     assert.equal(!!validate(p,perf,Date.now()),i===0||mode==='both')
     assert(!validate(p,{...perf,data:{...metrics,gLateN:1.3}},Date.now()))
     assert(!validate(p,{...perf,data:{...metrics,gSnapGap:-1}},Date.now()))
   }
   h.link.send('perf',perf)
   await until(()=>h.perfOk)
   const n=h.snap.n
   h.link.send('sync')
   await until(()=>h.snap.n>n+2)
   g.link.visibility(true,true)
   await until(()=>r.paused&&h.room.paused)
   assert.equal(validate(r.p[0],perf,Date.now()),undefined)
   g.link.visibility(false,true)
   await until(()=>!r.paused&&!h.room.paused&&!g.room.paused&&h.snap.n>n+4)
   const before=g.snap.n
   clearInterval(g.link.timer)
   g.link.ws.close(1000)
   await until(()=>r.paused&&h.room.paused)
   const back=await connect(g.profile.key)
   back.link.send('join',{resume:true,code})
   await until(()=>back.room?.phase==='play'&&back.snap?.n>before&&back.link.ws.raceN>0)
   assert.equal(back.room.seat,1)
   back.link.send('i',{a:{k:'turn',v:1,stage:0},q:6,round})
   await until(()=>h.snap.s.p[1].turn===1&&back.snap.q===6)
   // A final result must never be dropped, even at the hard backlog cap.
   Object.defineProperty(r.p[0].ws,'bufferedAmount',{configurable:true,get:()=>20000})
   for(const [i,p] of data.p.entries())Object.assign(p,{v:60,d:data.length-.04-i*.08,next:999})
   await until(()=>[h,back].every(c=>c.snap.s.result&&c.room.phase==='end'))
   delete r.p[0].ws.bufferedAmount
   assert.deepEqual(h.snap.s.result,back.snap.s.result)
   assert.equal(h.snap.s.result.winner,0)
   assert.equal(app.hub.stats.errors,0)
   console.log('PASS link',mode,'hello, independent ACKs, release, metrics, resync, hide, resume and identical finish')
 }finally{
   for(const l of links)clearInterval(l.timer)
   for(const w of wsList)w.terminate()
   app.close()
   await app.hub.diag.tail
   await rm(dir,{recursive:true,force:true})
 }
}
for(const mode of ['both','198','208'])await run(mode)
