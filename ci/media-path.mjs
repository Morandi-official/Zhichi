// No deployment credentials. Pin this check to the owner's public endpoint.
// A temporary empty room provides TURN grants to a loopback-only page.
import {randomBytes,createHash} from 'node:crypto'
import {createSocket} from 'node:dgram'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {once} from 'node:events'
import {isIPv4} from 'node:net'
const ip=process.env.DUO_IP
const sockets=[]
const hex=n=>randomBytes(n).toString('hex')
const ok=b=>{if(!b)throw Error('invalid')}
let phase='endpoint',browser,http
async function stun(){
 const s=createSocket('udp4')
 try{
  s.connect(3478,ip)
  await once(s,'connect')
  const nonce=randomBytes(12)
  const req=Buffer.concat([Buffer.from('000100002112a442','hex'),nonce])
  let seen=false
  s.on('message',b=>{
   if(b.length>=32&&b.readUInt16BE(0)===257&&b.subarray(8,20).equals(nonce)&&b.includes(Buffer.from([0,32,0,8]),20))seen=true
  })
  s.on('error',()=>{})
  for(let i=0;i<4&&!seen;i++){s.send(req);await wait(900)}
  ok(seen)
  console.log('External STUN mapped address confirmed')
 }finally{s.close()}
}
async function player(){
 const ws=new WebSocket('wss://'+ip+'/v1/play',{headers:{Origin:'https://appassets.androidplatform.net'}})
 sockets.push(ws)
 const events=[]
 ws.onmessage=e=>{if(typeof e.data==='string')events.push(JSON.parse(e.data))}
 ws.onerror=()=>{}
 const send=(t,data)=>ws.send(JSON.stringify({t,...data}))
 async function take(t,op){
  for(let i=0;i<350;i++){
   const index=events.findIndex(m=>m.t===t&&(!op||m.op===op))
   if(index>=0)return events.splice(index,1)[0]
   if(ws.readyState>1)throw Error()
   await wait(25)
  }
  throw Error()
 }
 for(let i=0;i<160&&ws.readyState===0;i++)await wait(50)
 ok(ws.readyState===1)
 send('hello',{key:hex(16),name:'QA',v:2,flash:1,call:1,rtc60:1,fastVideo:1})
 await take('hello')
 return {send,take}
}
async function pair(){
 const a=await player(),b=await player(),id=hex(8)
 a.send('create',{game:'blade'})
 const {code}=await a.take('room')
 b.send('join',{code});await b.take('room');await a.take('room')
 a.send('call',{op:'invite',id,data:{video:true,camAvc:true}})
 await b.take('call','invite')
 b.send('call',{op:'accept',id,data:{video:true,camAvc:true}})
 await a.take('call','accept')
 const list=await Promise.all([a,b].map(async p=>{
  const {servers}=await p.take('iceConfig')
  const t=servers[1]
  ok(t.urls==='turn:'+ip+':3478?transport=udp'&&/^[0-9]+:[0-9a-f]+$/.test(t.username)&&/^[A-Za-z0-9+/]+=*$/.test(t.credential))
  return {urls:t.urls,username:t.username,credential:t.credential}
 }))
 ok(list[0].username!==list[1].username)
 return list
}
async function relay(servers){
 const peers=servers.map(s=>new RTCPeerConnection({iceServers:[s],iceTransportPolicy:'relay'}))
 const [a,b]=peers
 const done=v=>fetch(location.pathname+'/'+v,{method:'POST'})
 const ready=p=>new Promise((yes,no)=>{
  if(p.iceGatheringState==='complete')return yes()
  p.onicegatheringstatechange=()=>{if(p.iceGatheringState==='complete')yes()}
  setTimeout(no,12000)
 })
 const got=new Promise(resolve=>{
  const ch=a.createDataChannel('test')
  b.ondatachannel=e=>{e.channel.onmessage=m=>e.channel.send(m.data)}
  let n=0
  ch.onopen=()=>ch.send('0')
  ch.onmessage=e=>{if(e.data===String(n)){if(++n===6)resolve();else ch.send(String(n))}}
 })
 try{
  await a.setLocalDescription(await a.createOffer());await ready(a)
  if(!a.localDescription.sdp.includes(' typ relay '))return done('no-first-relay')
  await b.setRemoteDescription(a.localDescription)
  await b.setLocalDescription(await b.createAnswer());await ready(b)
  if(!b.localDescription.sdp.includes(' typ relay '))return done('no-second-relay')
  await a.setRemoteDescription(b.localDescription)
  await got
  await done('ok')
 }catch{await done('failed')}
 finally{peers.forEach(p=>p.close())}
}
async function chrome(servers){
 const ticket='/'+hex(16)
 let outcome
 http=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  if(req.url===ticket&&req.method==='GET'){
   res.setHeader('Content-Type','text/html')
   res.end('<script>('+relay.toString()+')('+JSON.stringify(servers)+')</script>')
  }else if(req.method==='POST'&&req.url.startsWith(ticket+'/')){
   outcome=req.url.slice(ticket.length+1);res.end()
  }else{res.writeHead(404);res.end()}
 })
 http.listen(0,'127.0.0.1');await once(http,'listening')
 browser=spawn('google-chrome',['--headless','--no-first-run','--disable-background-networking',
  '--user-data-dir='+process.env.RUNNER_TEMP+'/relay-'+hex(5),'http://127.0.0.1:'+http.address().port+ticket],{stdio:'ignore'})
 browser.on('error',()=>{outcome='start'})
 for(let i=0;i<240&&!outcome&&browser.exitCode===null;i++)await wait(200)
 if(['no-first-relay','no-second-relay','failed','start'].includes(outcome))phase=outcome
 if(browser.exitCode!=null)phase='browser-exit'
 ok(outcome==='ok')
 console.log('External WebRTC relay pair delivered six bidirectional echoes')
}
try{
 ok(isIPv4(ip)&&createHash('sha256').update(ip).digest('hex')==='77ef34622506f5f5bc3aa35ec6637bd8f74fa7af88be86baef302d6b24e0d8e2')
 phase='stun';await stun()
 phase='room';const servers=await pair();console.log('Encrypted pairing and scoped credentials confirmed')
 phase='relay';await chrome(servers)
}catch{console.log('Stopped during '+phase);process.exitCode=1}
finally{
 for(const w of sockets)if(w.readyState===1){w.send('{"t":"leave"}');w.close()}
 browser?.kill();http?.close();http?.closeAllConnections()
 setTimeout(()=>process.exit(process.exitCode||0),1500).unref()
}
