// Run the shipped browser Link and the server on loopback with two
// synthetic seats. No device permissions, user records or image capture.
// Pass --blocked to exercise WebViews whose ICE cannot send UDP.
import {listen} from '../server/network.mjs'
import {catalog} from '../web/catalog.js'
import {build} from 'esbuild'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtemp,rm} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'

const blocked=process.argv.includes('--blocked')
async function exercise(){
 let step='ready'
 const sleep=n=>new Promise(r=>setTimeout(r,n))
 const done=async x=>fetch('/done/'+x,{method:'POST'})
 const must=v=>{if(!v)throw Error(step)}
 const until=async f=>{for(let n=0;n<480;n++){if(f())return;await sleep(25)}must(false)}
 const links=[]
 const create=async digit=>{
   const driver={q:0}
   const l=driver.l=new Link({name:'QA',avatar:1,key:digit.repeat(32)},{
     signal(){},frame:m=>{driver[m.t]=m},media(){must(false)}
   })
   links.push(l)
   l.connect();await until(()=>driver.hello)
   driver.send=a=>must(l.send('i',{a,q:++driver.q,round:driver.room.round}))
   return driver
 }
 try{
   step='join'
   const a=await create('1'),b=await create('2'),players=[a,b]
   a.l.send('create',{game:'drift'});await until(()=>a.room)
   b.l.send('join',{code:a.room.code});await until(()=>b.room&&a.room.players[1]?.online)
   for(const x of players)x.l.send('ready',{on:true})
   step='reserve'
   await until(()=>players.every(p=>p.l.reserve?.live))
   for(const x of players)x.send({k:'vote',v:2})
   step='race'
   await until(()=>players.every(p=>p.snap?.s.phase==='race'))
   if(blocked){
     // This check is run only in a UDP-blocked browser.
     await sleep(500)
     must(players.every(x=>!x.l.reserve.udp?.warm))
   }else{
     step='ice'
     await until(()=>players.every(p=>p.l.reserve.udp?.warm))
     for(const x of players){
       const u=x.l.reserve.udp
       must(u.dc.readyState==='open'&&!u.dc.ordered&&u.dc.maxRetransmits===0)
       must(!u.pc.getSenders().length)
       step='candidate'
       const all=await u.pc.getStats()
       const pair=Array.from(all.values()).find(j=>j.type==='candidate-pair'&&j.nominated&&j.state==='succeeded')
       must(pair&&all.get(pair.remoteCandidateId)?.protocol==='udp')
     }
   }
   step='input'
   for(const [i,p] of players.entries()){
     const defer=[]
     if(!blocked){
       for(const ws of [p.l.ws,p.l.reserve.socket]){
         const send=ws.send.bind(ws),read=ws.onmessage,tx=[],rx=[]
         ws.send=x=>typeof x==='string'&&x.startsWith('{"t":"i"')?tx.push(x):send(x)
         ws.onmessage=e=>typeof e.data==='string'&&!/^\{"t":"(?:d|snap)"/.test(e.data)?read.call(ws,e):rx.push(e)
         defer.push(()=>{ws.send=send;ws.onmessage=read;tx.forEach(send);for(const e of rx)read.call(ws,e);must(tx.length===2)})
       }
     }
     const start=p.snap.n
     p.send({k:'turn',stage:0,v:1,slide:true})
     await until(()=>p.snap.n>=start+4&&p.snap.q===p.q&&p.snap.s.p[i].turn===1)
     p.send({k:'turn',stage:0,v:0,slide:false})
     await until(()=>p.snap.q===p.q&&p.snap.s.p[i].turn===0)
     const n=p.snap.n
     defer.forEach(fn=>fn())
     must(p.snap.n>=n)
     await until(()=>p.snap.n>=n+4)
   }
   step='cleanup'
   a.l.send('leave')
   await until(()=>!a.l.reserve&&!b.l.reserve)
   await done('ok')
 }catch{await done(step)}
 finally{for(const l of links){clearInterval(l.timer);l.closeGame();l.ws?.close()}}
}
const service=listen(catalog,{raceUDP:'loopback',countdown:1})
const path=await mkdtemp(join(tmpdir(),'drift-browser-'))
let chrome,http,result
try{
 if(!service.srv.listening)await once(service.srv,'listening')
 const {address,port}=service.srv.address()
 assert.equal(address,'127.0.0.1')
 const body=(await build({stdin:{resolveDir:process.cwd(),contents:
   "import {Link} from './web/relay.js';const blocked="+blocked+";("+exercise.toString()+")()"},
   define:{__PLAY_HOST__:JSON.stringify('ws://127.0.0.1:'+port+'/v1/play')},
   target:'chrome73',bundle:true,platform:'browser',minify:true,write:false})).outputFiles[0].text
 const ticket='/'+randomBytes(16).toString('hex')
 http=createServer((req,res)=>{
   if(req.url===ticket){res.setHeader('Content-Type','text/html');return res.end('<script src="/client.js"></script>')}
   if(req.url==='/client.js'){res.setHeader('Content-Type','application/javascript');return res.end(body)}
   if(req.method==='POST'&&/^\/done\/[a-z]+$/.test(req.url)){result=req.url.slice(6);return res.end()}
   res.writeHead(404);res.end()
 })
 http.listen(0,'127.0.0.1');await once(http,'listening')
 chrome=spawn(process.env.CHROMIUM||'google-chrome',[
   '--headless','--no-first-run','--disable-background-networking','--disable-dev-shm-usage',
   '--allow-loopback-in-peer-connection','--user-data-dir='+path,
   'http://127.0.0.1:'+http.address().port+ticket],{stdio:process.env.RACE_DEBUG?'inherit':'ignore'})
 chrome.on('error',()=>{result='chrome'})
 for(let n=0;n<400&&!result&&chrome.exitCode===null&&!chrome.signalCode;n++)await wait(100)
 assert.equal(result,'ok','Browser check failed at '+(result||'start'))
 assert.equal(service.hub.stats.input,6)
 assert.equal(service.hub.stats.errors,0)
 assert.equal(service.hub.racePool.lanes.size,0)
 console.log(blocked?'PASS browser, no UDP, both drivers use TCP':'PASS browser, two WebRTC UDP pairs, both TCP paths held, turn/release, no rewind')
}finally{
 chrome?.kill();http?.closeAllConnections();http?.close();service.close()
 if(chrome?.exitCode==null&&!chrome?.signalCode)await Promise.race([wait(800),once(chrome,'exit').catch(()=>{})])
 await rm(path,{recursive:true,force:true,maxRetries:4})
}
