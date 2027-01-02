// Use the actual server model and original delta stream as the oracle.
// This verifies bytes and state equality, never wall-clock throughput.
import assert from 'node:assert/strict'
import {input,step,bot,view,create,tracks} from '../web/games/drift/race.js'
import {encodeRace,decodeRace,racePacket} from '../web/games/drift/packet.js'
import {SnapWriter,SnapReader} from '../web/wire.js'
const tick=1/60
const bytes=a=>a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength)
const check=()=>assert.fail('unexpected resync')
const same=(a,b)=>assert.deepEqual(a,JSON.parse(JSON.stringify(b)))
const totals={ticks:0,plain:0,new:0,binary:0,peak:0}
let saved
for(const index of tracks.keys())for(const gates of [true,false]){
 const s=create(6173+index*123,4,gates)
 const ref=new SnapWriter(),out=new SnapWriter(),r=new SnapReader()
 const cup=gates&&index===1
 for(let i=0;i<2;i++){
   if(cup)input(s,i,{k:'cup',v:true})
   input(s,i,{k:'vote',v:index})
 }
 let q=2,n=0
 while(!s.result&&n<42000){
   n++
   for(let i=0;i<2;i++){
     const a=bot(s,i,tick)
     if(a&&i===0)q++
     input(s,i,a)
   }
   step(s,tick)
   const v=view(s),j=JSON.stringify(v),round=312
   const force=n===1||n===3316||!!s.result
   if(n%130===0&&!force)continue
   totals.ticks++
   totals.plain+=ref.write(j,round,n,q,force).length
   const bin=!force&&encodeRace(v,out,round,n,q)
   let frame
   if(bin){
     const buffer=bytes(bin)
     assert(racePacket(buffer))
     totals.new+=buffer.byteLength;totals.binary++
     totals.peak=Math.max(totals.peak,buffer.byteLength)
     // Deliberately skip a run of samples. No delta dependency.
     if(n%67<8)continue
     frame=decodeRace(buffer,r,check)
     if(!saved&&gates&&s.clock>2)saved={buffer,r:structuredClone(r),out:structuredClone(out),v:JSON.parse(j)}
   }else{
     const str=out.write(j,round,n,q,force)
     totals.new+=str.length
     frame=r.read(JSON.parse(str),check)
   }
   assert(frame&&frame.n===n&&frame.round===round&&frame.q===q&&frame.t==='snap')
   // JSON equality includes all fields, ordering, timers, counters and precision.
   assert.equal(JSON.stringify(frame.s),j)
 }
 assert(s.result&&n<42000)
}
assert(totals.binary>totals.ticks*.83)
assert(totals.new<totals.plain*.58)
console.log('Deterministic wire totals',totals,'reduction',Math.round((1-totals.new/totals.plain)*100)+'%')
const {buffer,r,out,v}=saved
assert.equal(racePacket(new Uint8Array([67,2,1,0]).buffer),false)
assert.equal(racePacket(new Uint8Array().buffer),false)
for(const bad of [buffer.slice(0,20),buffer.slice(0,-1),buffer.slice(),buffer.slice(),buffer.slice()]){
 const reader=Object.assign(new SnapReader(),structuredClone(r))
 if(bad.byteLength===buffer.byteLength){
   if(!saved.id){reader.id++;saved.id=true}
   else if(!saved.round){reader.round++;saved.round=true}
   else new DataView(bad).setFloat64(28,NaN)
 }
 let sync=0
 for(let j=0;j<4;j++)assert(!decodeRace(bad,reader,()=>sync++))
 assert.equal(sync,1)
 reader.read({t:'snap',s:r.base,round:r.round,j:r.id},check)
 same(decodeRace(buffer,reader,check).s,v)
}
for(const invalid of [{d:2**33},{x:.00001},{next:256},{gate:5},{turn:.07},{last:'new'}]){
 const alt=structuredClone(v)
 Object.assign(alt.p[0],invalid)
 assert(!encodeRace(alt,out,out.round,400,5))
}
console.log('PASS all tracks, mixed and current four-car fields, full cup, dropped samples, forced sync, bad packets and recovery')
