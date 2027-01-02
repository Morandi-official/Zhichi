// Owner-operated, short-lived reachability window only. Each reserved
// port must answer a fresh nonce. Never request or log a player credential.
import {createSocket} from 'node:dgram'
import {randomBytes,createHash} from 'node:crypto'
import {isIPv4} from 'node:net'
import {setTimeout as pause} from 'node:timers/promises'
import assert from 'node:assert/strict'
const ip=process.env.DUO_IP
const sha=x=>createHash('sha256').update(x).digest()
assert(isIPv4(ip)&&sha(ip).toString('hex')==='77ef34622506f5f5bc3aa35ec6637bd8f74fa7af88be86baef302d6b24e0d8e2')
async function check(port){
 const s=createSocket('udp4'),stun=port===3478
 const req=stun?Buffer.concat([Buffer.from('000100002112a442','hex'),randomBytes(12)]):
   Buffer.concat([Buffer.from('DUO-DRIFT-UDP-1!'),randomBytes(32)])
 let seen=false
 try{
   s.on('error',()=>{})
   s.on('message',(b,p)=>{
     if(p.address!==ip||p.port!==port)return
     if(stun?b.length>=20&&b.readUInt16BE(0)===257&&b.subarray(4,20).equals(req.subarray(4)):b.equals(sha(req)))seen=true
   })
   for(let n=0;n<10&&!seen;n++){
     s.send(req,port,ip)
     await pause(700)
   }
   console.log('UDP',port,seen?'response verified':'no matching response')
   return seen
 }finally{s.close()}
}
assert((await Promise.all([3478,49188,49189,49190,49191].map(check))).every(Boolean))
