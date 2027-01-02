// No wall clock or simulated device. Compare the full server model with
// independent datagrams through every map, pitch change and finish window.
import assert from 'node:assert/strict'
import {input,step,bot,view,create,tracks} from '../web/games/drift/race.js'
import {encodeDatagram,decodeDatagram,decodeRace,racePacket} from '../web/games/drift/packet.js'
import {inputSuffix,inputCopies,validIce,description,credentials} from '../web/games/drift/datagram.js'
import {deliverRace} from '../web/games/drift/reserve.js'
import {RaceTiming} from '../web/games/drift/timing.js'

const round=124
let poses=0,finish=0,stages=0,max=0,first
for(const index of tracks.keys())for(const gates of [true,false]){
 const s=create(98765+index*123,4,gates)
 for(let i=0;i<2;i++){
   if(index===1)input(s,i,{k:'cup',v:true})
   input(s,i,{k:'vote',v:index})
 }
 let base
 for(let n=1;!s.result&&n<42000;n++){
   for(let i=0;i<2;i++)input(s,i,bot(s,i,1/60))
   step(s,1/60)
   const v=view(s),b=encodeDatagram(v,round,n,n)
   if(s.phase!=='race'||s.result){assert(!b);continue}
   assert(b,'no datagram for '+index+' '+n)
   const buffer=b.slice().buffer
   assert(!racePacket(buffer))
   if(!base||base.stage!==v.stage){
     if(base)assert.equal(decodeDatagram(buffer,base,round),undefined)
     base=JSON.parse(JSON.stringify(v))
     stages++
   }
   poses++
   max=Math.max(max,b.length)
   if(v.finish.some(t=>t))finish++
   const decoded=decodeDatagram(buffer,base,round)
   assert(decoded&&decoded.round===round&&decoded.q===n&&decoded.n===n)
   assert.equal(JSON.stringify(decoded.s),JSON.stringify(v))
   if(!first&&s.clock>1)first={base,buffer,n}
 }
 assert(s.result)
}
assert(finish>0&&max<=236&&stages===tracks.length*2+4)
const {buffer,base,n}=first
const corrupt=buffer.slice(0)
new DataView(corrupt).setFloat64(28,NaN)
for(const x of [null,corrupt,buffer.slice(0,8),buffer.slice(0,-1)])assert(!decodeDatagram(x,base,round))
assert(!decodeDatagram(buffer,base,round+1))
assert(!decodeRace(buffer,{id:base.stage,base,round},()=>{}))
const ok=decodeDatagram(buffer,base,round)
const seen=[],link={scope:{game:'drift',round,phase:'play'},ev:{frame:m=>seen.push(m.n)}}
for(const i of [1,4,3,4,2,7])deliverRace(link,{...ok,n:n+i},'udp')
deliverRace(link,{...ok,n:n+6})
assert.deepEqual(seen,[n+1,n+4,n+7])
const watch=new RaceTiming()
for(const [time,path,k,take] of [[0,false,1,true],[1,'udp',1,false],[18,'udp',2,true],[85,'udp',3,true],[102,true,4,true]]){
 watch.packet(time,true,path,k,0,take)
}
const stats=watch.report(110)
assert.equal(stats.gUdpN,3);assert.equal(stats.gUdpWinN,2);assert.equal(stats.gUdpHelpN,1)
assert.equal(stats.gUdpGap,67);assert.equal(stats.gAltN,1)
console.log('PASS loss-independent car states',JSON.stringify({stages,poses,finish,max}))
const commands=Array.from({length:16},(_,i)=>({t:'i',q:i+1,round,a:i===12?{k:'boost',stage:0}:
 {k:'turn',stage:0,v:i===15?0:i%2?-.126:1,slide:i%4===0}}))
let trail
for(const packet of commands)trail=inputSuffix(trail,packet,0)
assert.deepEqual(inputCopies(trail,round),commands.slice(-8))
const tap={t:'i',q:17,round,a:{k:'turn',v:0,slide:false,stage:0}}
assert.deepEqual(inputCopies(inputSuffix(trail,tap,16),round),[tap])
for(const extra of [{q:20},{a:{...tap.a,stage:1}}]){
 const m={...tap,...extra}
 assert.deepEqual(inputCopies(inputSuffix(trail,m,0),round),[m])
}
for(const a of [[2,2,2,2,2,2,2,2,2],[[-2,0]],[[0,2]],[],[{}],[[1,false]]])assert(!inputCopies({a,q:18,s:0},round))
assert(!inputSuffix(trail,{q:17,a:{k:'pit',stage:0,v:2}},0))
const valid={u:'test',p:'Z'.repeat(24),f:Array(32).fill('01').join(':'),port:49190}
assert(validIce(valid))
for(const change of [{u:'ha'},{p:'x'.repeat(80)},{u:'test\r\na=candidate:1'},{f:valid.f+'x'}])assert(!validIce({...valid,...change}))
assert.throws(()=>description({...valid,port:3478},'127.0.0.1'))
assert.throws(()=>description(valid,'host.example'))
const offer=description({...valid,candidate:'untrusted',sdp:'m=audio',host:'host.example'})
assert(!offer.sdp.includes('candidate:')&&!offer.sdp.includes('audio')&&!offer.sdp.includes('host.example'))
assert.equal(credentials(offer.sdp).f,valid.f)
console.log('PASS reordered snapshots, invalid, oversized and cross-stage copies, narrow ICE signalling')
