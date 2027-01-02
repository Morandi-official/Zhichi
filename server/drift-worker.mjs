// One short-lived worker owns the optional WebRTC transports. It has no
// room or account data. Only an authenticated race can ask it to bind UDP.
// ICE-Lite never dials a client-supplied address or a public STUN/TURN URL.
import {parentPort,workerData} from 'node:worker_threads'
import {networkInterfaces} from 'node:os'
import {RTCPeerConnection} from 'werift'
import {channelOptions,ports,credentials,description} from '../web/games/drift/datagram.js'

const sessions=new Map()
const bind=workerData.local?'127.0.0.1':
 Object.values(networkInterfaces()).flat().find(x=>!x.internal&&x.family==='IPv4')?.address
function event(s,type,data){
 if(sessions.get(s.id)===s)parentPort.postMessage({id:s.id,type,data})
}
function stop(s){
 if(sessions.get(s.id)!==s)return
 event(s,'end')
 sessions.delete(s.id)
 clearTimeout(s.timer)
 s.pc.close().catch(()=>{})
}
async function accept(id,offer){
 if(!bind||sessions.has(id)||sessions.size>=2)throw Error('No race slot')
 const pc=new RTCPeerConnection({
   iceServers:[],iceLite:true,iceUseDefaultStunServer:false,
   iceUseIpv4:true,iceUseIpv6:false,iceUseTcp:false,icePortRange:[...ports],
   iceInterfaceAddresses:{udp4:bind},iceAdditionalHostAddresses:[bind],
   maxMessageSize:1024
 })
 const s={id,pc,tokens:48,since:performance.now()}
 sessions.set(id,s)
 s.timer=setTimeout(()=>stop(s),10000)
 const dc=s.dc=pc.createDataChannel('drift',channelOptions)
 pc.connectionStateChange.subscribe(state=>{if(state==='failed'||state==='closed')stop(s)})
 // A remote in-band channel is never part of the agreed protocol.
 pc.onDataChannel.subscribe(()=>stop(s))
 dc.stateChange.subscribe(state=>{
   if(state==='closed'||state==='closing')stop(s)
   if(state==='open'){clearTimeout(s.timer);event(s,'open')}
 })
 dc.onMessage.subscribe(data=>{
   const now=performance.now()
   s.tokens=Math.min(48,s.tokens+Math.max(0,now-s.since)*.16)-1
   s.since=now
   if(typeof data!=='string'||data.length>300||s.tokens<0)return stop(s)
   event(s,'packet',{text:data,at:now})
 })
 await pc.setRemoteDescription(description(offer))
 if(sessions.get(id)!==s)return
 await pc.setLocalDescription(await pc.createAnswer())
 if(sessions.get(id)!==s)return
 const sdp=pc.localDescription.sdp
 const port=Number(sdp.split(/\r?\n/).find(v=>v.startsWith('a=candidate:')&&
    v.split(' ')[4]===bind&&v.includes(' typ host '))?.split(' ')[5])
 if(!Number.isInteger(port)||port<ports[0]||port>ports[1]||!sdp.includes('a=setup:active'))
   throw Error('Unavailable UDP port')
 event(s,'answer',{...credentials(sdp),port})
}

parentPort.on('message',({id,type,data,at})=>{
 if(type==='offer'){
   accept(id,data).catch(()=>{
     const s=sessions.get(id)
     if(s)stop(s)
     else parentPort.postMessage({id,type:'end'})
   })
   return
 }
 const s=sessions.get(id)
 if(!s)return
 if(type==='stop')return stop(s)
 if(type!=='pose')return
 const dc=s.dc
 // Obsolete poses are cheaper to replace than to queue. Return a credit
 // even on drops so the main thread can immediately use the TCP streams.
 let sent=false
 if(dc.readyState==='open'&&dc.bufferedAmount<=512&&performance.now()-at<=55){
   try{dc.send(Buffer.from(data.buffer,data.byteOffset,data.byteLength));sent=true}
   catch{return stop(s)}
 }
 event(s,'credit',sent)
})
