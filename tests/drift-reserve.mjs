// Two real loopback control sockets + two independent race sockets. Block
// only selected directions of one connection; do not limit aggregate rate.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import WebSocket from 'ws'
import {Link} from '../web/relay.js'
import {RaceTiming} from '../web/games/drift/timing.js'
import {listen} from '../server/network.mjs'
import {catalog} from '../web/catalog.js'
import {validate} from '../server/diagnostics.mjs'

async function until(check){
 for(let i=0;i<600;i++){if(check())return;await wait(8)}
 assert.fail('timeout '+String(check).slice(0,160))
}
const key=()=>randomBytes(16).toString('hex')
function hold(w,match){
 const send=w.send,waiting=[]
 w.send=function(data,...rest){
   if(match(data))waiting.push([data,...rest])
   else send.call(w,data,...rest)
 }
 return ()=>{
   w.send=send
   for(const args of waiting)send.apply(w,args)
   return waiting.length
 }
}
const pose=x=>typeof x!=='string'||/^\{"t":"(?:d|snap)"/.test(x)
const act=x=>typeof x==='string'&&x.startsWith('{"t":"i"')
const turn=(v,slide=false)=>({k:'turn',stage:0,v,slide})
globalThis.window=new EventTarget()
const dir=await mkdtemp(join(tmpdir(),'race-reserve-'))
const app=listen(catalog,{dir,countdown:1,grace:15000})
const sockets=[],links=[]
try{
 await once(app.srv,'listening')
 const {port,address}=app.srv.address()
 assert.equal(address,'127.0.0.1')
 const root='ws://127.0.0.1:'+port
 globalThis.WebSocket=class extends WebSocket{
   constructor(url){
     const path=new URL(url).pathname
     assert(['/v1/play','/v1/browse'].includes(path))
     super(root+path)
     sockets.push(this)
     this.alt=path.endsWith('/browse')
   }
 }
 async function create(id=key()){
   const p={profile:{key:id,name:'车手',avatar:1},q:0,watch:new RaceTiming()}
   const l=p.link=new Link(p.profile,{
     signal(){},raceTiming:()=>p.watch,
     frame:m=>{
       if(m.t==='snap'){
         if(m.round===p.snap?.round&&m.s.phase==='race'){
           assert(m.n>=p.snap.n,'an old pose overtook a fresh one')
           assert(m.q>=p.snap.q,'an old receipt overtook a fresh one')
         }
         p.q=Math.max(p.q,m.q)
       }
       if(m.t==='err')assert.fail(m.code)
       p[m.t]=m
     },
     media(){assert.fail('race escaped into the media path')}
   })
   links.push(l)
   l.connect()
   await until(()=>p.hello)
   assert.equal(p.hello.perfReserve,1)
   p.input=a=>assert(l.send('i',{a,q:++p.q,round:p.room.round}))
   return p
 }
 const a=await create(),b=await create()
 a.link.send('create',{game:'drift'})
 await until(()=>a.room)
 const code=a.room.code
 b.link.send('join',{code})
 await until(()=>b.room&&a.room.players[1]?.online)
 assert(!a.link.reserve&&!b.link.reserve)
 const both=[a,b]
 for(const p of both)p.link.send('ready',{on:true})
 await until(()=>both.every(p=>p.room.phase==='play'&&p.link.reserve?.live))
 const r=app.hub.rooms.get(code),s=r.data,round=r.round
 assert.notEqual(a.link.reserve.socket,a.link.ws)
 const duplicate=new WebSocket(root+'/v1/browse')
 await once(duplicate,'open')
 duplicate.send(a.link.reserve.grant.ticket)
 assert.equal((await once(duplicate,'close'))[0],1008,'ticket must be single-use')
 for(const p of both)p.input({k:'vote',v:4})
 await until(()=>s.vote.every(x=>x===4))
 s.grace=.0001
 await until(()=>both.every(p=>p.snap?.s.phase==='grid'))
 s.wait=.0001
 await until(()=>both.every(p=>p.snap?.s.phase==='race'))
 for(const [seat,p] of both.entries()){
   const other=both[1-seat]
   const server=r.p[seat].ws,driver=s.p[seat]
   const before=app.hub.stats.input
   driver.energy=100
   const unblockDown=hold(server,pose),unblockUp=hold(p.link.ws,act)
   const begin=r.tick
   p.input(turn(1,true))
   await until(()=>driver.turn===1&&driver.slide&&p.snap.q===p.q)
   p.input(turn(-1))
   await until(()=>driver.turn===-1&&p.snap.q===p.q)
   p.input({k:'boost',stage:0})
   await until(()=>driver.bursts===1&&p.snap.q===p.q)
   p.input(turn(0))
   await until(()=>driver.turn===0&&p.snap.q===p.q)
   await until(()=>p.snap.n>begin+32&&other.snap.n>begin+32)
   assert.equal(p.snap.s.p[seat].bursts,1)
   assert.equal(p.snap.s.p[seat].turn,0)
   assert.equal(app.hub.stats.input-before,4)
   const n=p.snap.n
   assert(unblockDown()>25);assert.equal(unblockUp(),4)
   await until(()=>p.snap.n>n+5)
   assert.equal(app.hub.stats.input-before,4,'an echoed input ran twice')
   assert.equal(driver.bursts,1)
   assert.equal(driver.turn,0)
   assert.equal(r.p[seat].raceCopies.size,0)
   const w=p.watch.report()
   assert(w.gAltN>0&&w.gHelpN>0&&w.gMainGap>350&&w.gOldN>15,JSON.stringify(w))
   assert(w.gSnapGap<w.gMainGap/2,'secondary lane failed to bridge a stall')
   const sample={v:1,build:222,kind:'game',ref:round,call:null,data:{span:2000,...w}}
   assert(validate(r.p[seat],sample,Date.now()))
   assert(!validate(r.p[seat],{...sample,data:{span:2000,gAltN:1.5}},Date.now()))
   assert(!validate(r.p[seat],{...sample,data:{span:2000,gBusyMs:-1}},Date.now()))
   p.link.send('perf',sample)
   await until(()=>p.perfOk)
   console.log('PASS frozen primary both directions',seat,'turn, reverse, boost once, release, no rewind')
   // Back pressure may stop outgoing control writes before a snapshot is
   // serialised. The reserve still owns an independent snapshot budget.
   Object.defineProperty(server,'bufferedAmount',{configurable:true,get:()=>24000})
   const start=r.tick
   await until(()=>p.snap.n>start+14)
   delete server.bufferedAmount
   await until(()=>p.snap.n>start+20)
   Object.defineProperty(server,'bufferedAmount',{configurable:true,get:()=>4800})
   await until(()=>r.tick>start+40)
   delete server.bufferedAmount
   const peer=r.p[seat]
   const later=peer.nextPerf+500
   assert.equal(app.hub.diag.accept(peer,{...sample,data:{...sample.data,peakBytes:100}},later),undefined)
   assert(app.hub.diag.accept(peer,sample,later))
   await app.hub.diag.tail
   const folder=app.hub.diag.dir
   const rows=[]
   for(const name of await readdir(folder)){
     if(!name.endsWith('.jsonl'))continue
     rows.push(...(await readFile(join(folder,name),'utf8')).trim().split('\n').map(JSON.parse))
   }
   const mine=rows.filter(row=>row.side===(seat===r.host?'host':'guest'))
   assert.equal(mine.length,2)
   assert(!('delivery' in mine[0]))
   const d=mine[1].delivery
   assert.equal(d.peakBytes,24000)
   assert(d.blocked>=12&&d.limited>=8&&d.limited+d.blocked<=d.opportunities)
   assert(d.ticks>=d.opportunities&&d.span===4000)
   assert.deepEqual(Object.keys(d).sort(),['blocked','limited','opportunities','peakBytes','span','ticks','viaReserve'])
   assert(app.hub.diag.accept(peer,sample,later+8100))
   await app.hub.diag.tail
   const latest=[]
   for(const name of await readdir(folder)){
     if(name.endsWith('.jsonl'))latest.push(...(await readFile(join(folder,name),'utf8')).trim().split('\n').map(JSON.parse))
   }
   assert.equal(latest.filter(row=>row.side===mine[0].side&&row.delivery).length,1)
   console.log('PASS separate server queue pressure counts, authenticated sample gate and expiry',seat)
 }
 // A missing preceding primary control must block subsequent copies: an
 // earlier queued boost may not be skipped in favour of a later steering event.
 const alt=a.link.reserve.socket
 const pause=hold(a.link.ws,act)
 const waitCopy=hold(alt,x=>act(x)&&x.includes('"boost"'))
 const before=app.hub.stats.input
 s.p[0].energy=100;s.p[0].boost=0
 a.input({k:'boost',stage:0});a.input(turn(1))
 await wait(110)
 assert.equal(app.hub.stats.input,before)
 assert.equal(pause(),2)
 await until(()=>a.snap.q===a.q)
 assert.equal(waitCopy(),1)
 await wait(50)
 assert.equal(s.p[0].bursts,2)
 assert.equal(app.hub.stats.input,before+2)
 // Invalid commands only close the secondary. No new actions, authentication
 // or room control are possible on a reserve socket.
 alt.send(JSON.stringify({t:'leave'}))
 await until(()=>!a.link.reserve)
 assert.equal(a.room.phase,'play');assert(b.link.reserve.live)
 a.input(turn(0))
 await until(()=>a.snap.q===a.q&&!s.p[0].turn)
 console.log('PASS no skipped commands, no overtake, reserve-only failure')
 const old=b.link.reserve.socket,seen=old.onmessage
 const seq=b.snap.n
 b.link.visibility(true,true)
 await until(()=>r.paused&&a.room.paused&&!b.link.reserve)
 assert(!a.link.reserve)
 seen({data:'ready'})
 assert.equal(b.snap.n,seq)
 b.link.visibility(false,true)
 await until(()=>!r.paused&&both.every(p=>p.link.reserve?.live&&p.snap.n>seq+3))
 assert.notEqual(b.link.reserve.socket,old)
 const prior=b.link.reserve
 clearInterval(b.link.timer)
 b.link.ws.close(1000)
 await until(()=>r.paused&&a.room.paused&&!a.link.reserve)
 const c=await create(b.profile.key)
 c.link.send('join',{resume:true,code})
 await until(()=>c.link.reserve?.live&&a.link.reserve?.live&&c.snap?.s.phase==='race')
 assert.notEqual(c.link.reserve,prior)
 c.input(turn(-1))
 await until(()=>s.p[1].turn===-1&&a.snap.s.p[1].turn===-1)
 for(const [i,p] of s.p.entries())Object.assign(p,{v:60,d:s.length-.04-i*.08,next:999})
 await until(()=>[a,c].every(p=>p.snap.s.result&&p.room.phase==='end'&&!p.link.reserve))
 assert.deepEqual(a.snap.s.result,c.snap.s.result)
 assert.equal(app.hub.stats.errors,0)
 assert.equal(app.hub.stats.ended,1)
 console.log('PASS revocation, resume, reconnect, late delivery and consistent finish')
}finally{
 for(const l of links)clearInterval(l.timer)
 for(const s of sockets)s.terminate()
 app.close()
 await app.hub.diag.tail
 await rm(dir,{recursive:true,force:true})
}
