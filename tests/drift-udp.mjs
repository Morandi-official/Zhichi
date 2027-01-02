// Loopback only. Freeze both TCP streams, inject physical UDP packet
// loss and delay. Test state continuity and correctness, not device FPS.
import {createSocket} from 'node:dgram'
import {RTCPeerConnection} from 'werift'
const proxies=[]
class Path{
 async bridge(sdp){
   const line=sdp.split(/\r?\n/).find(x=>x.startsWith('a=candidate:'))
   const port=Number(line.split(' ')[5]),address='127.0.0.1'
   assert(line.includes(' '+address+' ')&&port>=49188&&port<=49191)
   const sock=this.sock=createSocket('udp4')
   sock.bind(0,address)
   await once(sock,'listening')
   this.from={in:0,out:0};this.lost={in:0,out:0};this.delayed=0
   // Intercept only the secure datagrams on loopback. ICE, DTLS, SCTP,
   // congestion control, message ordering and the application remain real.
   let client
   sock.on('message',(bytes,src)=>{
     const down=src.port===port
     if(!down)client=src.port
     if(!client)return
     const dest=down?client:port,dir=down?'in':'out',n=++this.from[dir]
     if(this.drop?.(dir,n)){
       this.lost[dir]++;return
     }
     const send=()=>{if(!this.closed)sock.send(bytes,dest,address)}
     if(this.delay)setTimeout(send,this.delay(dir))
     else if(this.late?.(dir,n)){this.delayed++;setTimeout(send,78)}else send()
   })
   return sdp.replace(' '+port+' typ host',' '+sock.address().port+' typ host')
 }
 close(){this.closed=true;this.sock?.close()}
}
class Client extends RTCPeerConnection{
 constructor(config){
   assert.deepEqual(config.iceServers,[])
   super({...config,iceServers:[],iceUseDefaultStunServer:false,iceUseIpv4:true,iceUseIpv6:false,
     iceUseTcp:false,iceInterfaceAddresses:{udp4:'127.0.0.1'},iceAdditionalHostAddresses:['127.0.0.1']})
 }
 async setRemoteDescription(s){
   proxies.push(this.route=new Path())
   await super.setRemoteDescription({type:s.type,sdp:await this.route.bridge(s.sdp)})
 }
}
globalThis.RTCPeerConnection=Client
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import WebSocket from 'ws'
import {Link} from '../web/relay.js'
import {RaceSockets} from '../server/drift-udp.mjs'
import {RaceTiming} from '../web/games/drift/timing.js'
import {listen} from '../server/network.mjs'
import {catalog} from '../web/catalog.js'
import {validate} from '../server/diagnostics.mjs'

async function until(check){
 for(let i=0;i<1500;i++){if(check())return;await wait(8)}
 assert.fail('timeout '+String(check).slice(0,160))
}
// Use the kernel's destination, never the peer address or a default
// interface guess. Production may forbid getifaddrs entirely.
const publicPool=new RaceSockets(false)
for(const bad of [undefined,'','127.0.0.1','0.0.0.0','::1','bad'])
 assert.equal(publicPool.address(bad),undefined)
assert.equal(publicPool.address('192.0.2.4'),'192.0.2.4')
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
const app=listen(catalog,{dir,countdown:1,grace:15000,raceUDP:'loopback'})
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
 await until(()=>both.every(p=>p.link.reserve.udp?.warm))
 const stall=w=>{
   const resume=w.onmessage,events=[]
   w.onmessage=e=>{
     if(pose(e.data))events.push(e);else resume.call(w,e)
   }
   return ()=>{w.onmessage=resume;for(const ev of events)resume.call(w,ev);return events.length}
 }
 for(const [seat,p] of both.entries()){
   const u=p.link.reserve.udp,path=u.pc.route,driver=s.p[seat]
   assert(u.dc.ordered===false&&u.dc.maxRetransmits===0)
   assert.equal(p.hello.perfUdp,1)
   const peer=r.p[seat]
   const sample={v:1,build:223,kind:'game',ref:round,call:null,data:{span:2000,gMainGap:0,gUdpMode:4}}
   assert(!validate(peer,{...sample,data:{span:2000,gUdpN:1.8}},Date.now()))
   assert(!validate(peer,{...sample,data:{span:2000,gUdpMode:5}},Date.now()))
   assert(!validate({...peer,raceUdp:false},sample,Date.now()))
   assert(p.link.send('perf',sample));await until(()=>p.perfOk)
   await until(()=>u.warm&&u.continuous>=12)
   const baseline=p.snap.n,before=app.hub.stats.input
   driver.energy=100
   const resume=[stall(p.link.ws),stall(p.link.reserve.socket),hold(p.link.ws,act),hold(p.link.reserve.socket,act)]
   // Simultaneous TCP freeze, a two-packet uplink burst and out-of-order
   // traffic. Repeated copies use their original sequence numbers.
   const start=path.from.out
   path.drop=(dir,k)=>dir==='out'?k<=start+2:k%13===0
   path.late=(dir,k)=>dir==='in'&&k%9===0
   p.input(turn(-1,true))
   p.input({k:'boost',stage:0})
   p.input(turn(1))
   await until(()=>driver.bursts===1&&driver.turn===1&&p.snap.q===p.q)
   p.input(turn(0))
   await until(()=>driver.turn===0&&p.snap.q===p.q&&p.snap.n>=baseline+30)
   assert.equal(driver.slide,false)
   assert.equal(app.hub.stats.input-before,4)
   const peak=p.snap.n
   const held=resume.map(fn=>fn())
   assert(held[0]>8&&held[1]>=3&&held[2]===4&&held[3]===4)
   assert(p.snap.n>=peak)
   path.drop=path.late=null
   await until(()=>peer.raceCopies.size===0&&p.snap.n>peak+7)
   assert.equal(driver.bursts,1);assert.equal(app.hub.stats.input-before,4)
   assert(path.lost.in>=1&&path.lost.out>=2&&path.delayed>=2)
   const report=p.watch.report(performance.now())
   assert(report.gUdpN>0&&report.gUdpWinN>=12&&report.gUdpHelpN>=10,JSON.stringify(report))
   sample.data={span:2000,gUdpMode:4,...report}
   assert(validate(peer,sample,Date.now()))
   assert(app.hub.diag.accept(peer,sample,peer.nextPerf+500))
   await app.hub.diag.tail
   const dir=app.hub.diag.dir,rows=[]
   for(const f of await readdir(dir)){
     if(f.endsWith('.jsonl'))rows.push(...(await readFile(join(dir,f),'utf8')).trim().split('\n').map(JSON.parse))
   }
   const d=rows.filter(x=>x.side===(seat===r.host?'host':'guest')).at(-1).delivery
   assert(d?.viaUdp===4&&d.udpSent>=30&&d.udpTrim>0,JSON.stringify(d))
   assert(!JSON.stringify(rows).match(/udpOffer|fingerprint|ticket|candidate|127\.0\.0|[a-f0-9]{32}/))
   console.log('PASS seat',seat,'two TCP paths held, UDP loss, reordering, release, boost once, no rewind',
     JSON.stringify({advanced:peak-baseline,lost:path.lost,reordered:path.delayed,byUdp:d.viaUdp}))
 }
 // Both players on high-capacity loopback, deterministic 1/100 and 3/100
 // encrypted packets removed independently in EACH direction. Count actual
 // datagrams, not game frames. No device frame-rate benchmark.
 const campaigns=both.map((p,i)=>{
   const u=p.link.reserve.udp,path=u.pc.route
   const seen={in:0,out:0},dropped={in:0,out:0},quota=i?3:1
   path.drop=dir=>{
     const n=seen[dir]++
     if(n<100&&(n*37+11)%100<quota){dropped[dir]++;return true}
     return false
   }
   return {u,path,seen,dropped,quota,start:p.snap.n}
 })
 let turnN=0
 await until(()=>{
   if(campaigns.every(c=>c.seen.in>=100&&c.seen.out>=100))return true
   if(r.tick>turnN+7){
     for(const [index,p] of both.entries())p.input(turn((turnN+index)%2?.2:-.2))
     turnN=r.tick
   }
   return false
 })
 for(const [i,p] of both.entries()){
   const {path,u,dropped,quota,start}=campaigns[i]
   path.drop=null
   assert.deepEqual(dropped,{in:quota,out:quota})
   p.input(turn(0))
   await until(()=>u.warm&&p.snap.q===p.q&&s.p[i].turn===0)
   assert.equal(u.pc.route,path)
   assert(p.snap.n-start>=50)
   console.log('PASS high-capacity loopback seat',i,'UDP losses per 100 packets',dropped,'same ICE session, input restored')
 }
 if(process.argv.includes('--extended')){
   // Loss is sampled without replacement. Delays are synthetic and apply
   // only to encrypted loopback packets. No transport latency is inferred.
   function profile(rate,seed){
     const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed}
     const plan=Array.from({length:1000},(_,i)=>i<rate)
     for(let i=999;i>0;i--){
       const n=rand()%(i+1),x=plan[n];plan[n]=plan[i];plan[i]=x
     }
     let pos=0,drops=0
     return {
       lose(){if(!plan[pos++])return false;drops++;return true},
       delay(){return 14+rand()%19+(rand()%37===0?50:0)},
       complete:()=>pos>=1000,report:()=>drops
     }
   }
   const lanes=both.map((p,i)=>{
     const path=p.link.reserve.udp.pc.route,rate=i?30:10
     const test={in:profile(rate,4612+i),out:profile(rate,3005+i)}
     path.drop=dir=>test[dir].lose()
     path.delay=dir=>test[dir].delay()
     return {path,test,rate,id:p.link.reserve.udp.pc}
   })
   const byUdp=[0,0]
   for(let round=0;round<8;round++){
     await until(()=>both.every(p=>p.link.reserve.udp.warm&&p.snap.q===p.q))
     const release=both.map(p=>[stall(p.link.ws),stall(p.link.reserve.socket),
       hold(p.link.ws,act),hold(p.link.reserve.socket,act)])
     const start=r.tick
     for(const [i,p] of both.entries())p.input(turn((i+round)%2?1:-1,true))
     await until(()=>r.tick>=start+10)
     for(const p of both)p.input(turn(0))
     await until(()=>r.tick>=start+24)
     for(const [i,p] of both.entries()){
       if(p.snap.q===p.q&&p.snap.n>=start+18&&s.p[i].turn===0)byUdp[i]++
     }
     for(const batch of release)for(const resume of batch)resume()
     await until(()=>both.every((p,i)=>p.snap.q===p.q&&s.p[i].turn===0&&!r.p[i].raceCopies?.size))
     await until(()=>r.tick>=start+43)
   }
   for(let step=0;step<1800&&!lanes.every(({test})=>test.in.complete()&&test.out.complete());step++){
     if(step%4===0)for(const [i,p] of both.entries())p.input(turn((step/4+i)%2?.4:-.4))
     await wait(22)
   }
   for(const [i,{test,path,id,rate}] of lanes.entries()){
     const p=both[i]
     path.drop=path.delay=null
     p.input(turn(0))
     await until(()=>p.snap.q===p.q&&s.p[i].turn===0&&p.link.reserve.udp.warm)
     assert.equal(p.link.reserve.udp.pc,id)
     for(const dir of [test.in,test.out])assert(dir.complete()&&dir.report()===rate)
     console.log('PASS extended encrypted loss /1000 each direction',rate,'seat',i,
       'before TCP resumed',byUdp[i],'/ 8, original session')
     assert(byUdp[i]>=7,'UDP did not sustain the held intervals')
   }
 }
 // Both channels are independent per seat. Continuous healthy traffic at
 // one endpoint must never qualify a black-holed channel at the other.
 const u=a.link.reserve.udp,path=u.pc.route,main=a.link.ws
 await until(()=>u.warm&&u.continuous>=12)
 path.drop=()=>true
 await until(()=>!u.warm)
 const begin=r.tick
 let sent=0
 const count=x=>{if(x instanceof ArrayBuffer&&new DataView(x).getUint32(0)===0x44520104)sent++}
 main.on('message',count)
 a.input(turn(.5))
 await until(()=>a.snap.q===a.q&&a.snap.n>=begin+20)
 assert.equal(s.p[0].turn,.5)
 main.off('message',count)
 assert(sent>=15,'full TCP did not return: '+sent)
 assert(b.link.reserve.udp.warm)
 path.drop=null
 a.input(turn(0))
 await until(()=>u.warm&&a.snap.q===a.q)
 assert.equal(a.link.ws,main)
 console.log('PASS full TCP during UDP outage, other driver stays qualified, recovery without rejoining')
 // Compare the same pause on both reliable paths with a total path outage.
 // Swap the affected seat. A shared route can stall every transport at once.
 for(const [index,offline] of both.entries()){
   const online=both[1-index],blocked=offline.link.reserve.udp.pc.route
   await until(()=>both.every(p=>p.link.reserve.udp.warm&&p.snap.q===p.q))
   const resume=both.map(p=>[stall(p.link.ws),stall(p.link.reserve.socket),
       hold(p.link.ws,act),hold(p.link.reserve.socket,act)])
   const before=app.hub.stats.input,prior=offline.snap.q,start=r.tick
   blocked.drop=()=>true
   for(const p of both)p.input(turn(-1,true))
   await until(()=>online.snap.q===online.q&&online.snap.n>=start+8)
   assert.equal(s.p[1-index].turn,-1)
   for(const p of both)p.input(turn(0))
   await until(()=>online.snap.q===online.q&&online.snap.n>=start+18)
   assert.equal(s.p[1-index].turn,0)
   assert.equal(offline.snap.q,prior)
   assert.equal(r.p[index].ack,prior)
   assert.equal(app.hub.stats.input-before,2)
   // Restore UDP before TCP and allow both stale and fresh copies to arrive.
   blocked.drop=null
   for(const fns of resume)for(const f of fns)assert(f()>0)
   await until(()=>both.every((p,j)=>p.snap.q===p.q&&p.link.reserve.udp.warm&&
     s.p[j].turn===0&&!s.p[j].slide&&!r.p[j].raceCopies?.size))
   assert.equal(app.hub.stats.input-before,4)
   assert.equal(offline.link.reserve.udp.pc.route,blocked)
   console.log('PASS shared outage seat',index,'no false ACK, other seat steers on UDP, both recover with exactly one release')
 }
 // Simulate losing the optional worker. Only the optional channels restart.
 await app.hub.racePool.worker.terminate()
 await until(()=>both.every(p=>!p.link.reserve?.udp?.dc))
 const last=r.tick
 a.input(turn(-.5))
 await until(()=>a.snap.n>last+6&&a.snap.q===a.q)
 assert.equal(a.link.ws,main);assert(!r.paused)
 await until(()=>both.every(p=>p.link.reserve.udp?.warm))
 assert.notEqual(a.link.reserve.udp.pc.route,path)
 assert.equal(app.hub.stats.errors,0)
 console.log('PASS worker failure, full service, new handshake on the original seats')
 const old=a.link.reserve.udp
 b.link.visibility(true,true)
 await until(()=>r.paused&&!a.link.reserve&&app.hub.racePool.lanes.size===0)
 assert(old.closed&&!old.pc)
 b.link.visibility(false,true)
 await until(()=>!r.paused&&both.every(p=>p.link.reserve?.udp?.warm))
 assert.notEqual(old,a.link.reserve.udp)
 const names=both.map(p=>p.link.profile.key)
 clearInterval(b.link.timer)
 b.link.ws.close(1000)
 await until(()=>r.paused&&!a.link.reserve)
 delete globalThis.RTCPeerConnection
 const c=await create(names[1])
 c.link.send('join',{resume:true,code})
 globalThis.RTCPeerConnection=Client
 await until(()=>c.link.reserve?.live&&a.link.reserve?.udp?.warm)
 assert(!c.link.reserve.udp)
 c.input(turn(1))
 await until(()=>s.p[1].turn===1&&a.snap.s.p[1].turn===1)
 Object.assign(s.p[2],{v:60,d:s.length-.04,next:20})
 await until(()=>a.snap.s.finish[2]>0&&c.snap.s.finish[2]>0)
 const t=r.tick
 await until(()=>a.link.reserve.udp.high>t+6)
 for(const [i,p] of s.p.entries())Object.assign(p,{v:60,d:s.length-.04-i*.08,next:20})
 await until(()=>[a,c].every(p=>p.snap.s.result&&p.room.phase==='end'&&!p.link.reserve))
 assert.deepEqual(a.snap.s.result,c.snap.s.result)
 assert.equal(app.hub.racePool.lanes.size,0)
 assert.equal(app.hub.stats.errors,0)
 assert.equal(app.hub.stats.ended,1)
 console.log('PASS hidden, resume, rejoin, mixed UDP/TCP seats, after-AI driving, same final scores, teardown')
}finally{
 for(const l of links){clearInterval(l.timer);l.closeGame()}
 for(const s of sockets)s.terminate()
 app.close()
 for(const path of proxies)path.close()
 await app.hub.diag.tail
 await rm(dir,{recursive:true,force:true})
}
