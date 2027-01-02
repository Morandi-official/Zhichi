import assert from 'node:assert/strict'
import {eligibleRace,RaceReserve,deliverRace} from '../web/games/drift/reserve.js'
import {RaceTiming} from '../web/games/drift/timing.js'
import {encodeRace} from '../web/games/drift/packet.js'
import {SnapWriter} from '../web/wire.js'
import {create,view,input,step} from '../web/games/drift/race.js'
const ticket='R'+'9'.repeat(48)
const grant={round:1,code:'012345',seat:1,ticket}
function start(){
 const seen=[],w={readyState:1,bufferedAmount:0,tx:[],send(packet){this.tx.push(packet)},close(){this.readyState=3}}
 const link={hello:true,ws:{readyState:1},scope:{game:'drift',paired:true,phase:'play',...grant},
  openBrowse:()=>w,ev:{frame:m=>seen.push(m.n)}}
 assert(eligibleRace(link,grant))
 link.reserve=new RaceReserve(link,grant)
 w.onopen();assert.deepEqual(w.tx,[ticket])
 w.onmessage({data:'ready'})
 return {link,w,seen}
}
for(const change of [{code:'999999'},{round:2},{seat:0},{paired:false},{phase:'lobby'},{phase:'end'},{paused:true},{game:'ice'}]){
 const {link,w}=start()
 Object.assign(link.scope,change)
 assert(!eligibleRace(link,grant))
 w.onmessage({data:'ready'})
 assert(!link.reserve&&w.readyState===3)
}
{
 const {link,w,seen}=start()
 const control={a:{k:'turn',v:1,slide:false,stage:0},round:1,q:4}
 const str=JSON.stringify({t:'i',...control})
 w.bufferedAmount=4096;link.reserve.mirror(control,str)
 assert.equal(w.tx.length,1)
 w.bufferedAmount=0;link.reserve.mirror(control,str)
 assert.deepEqual(w.tx,[ticket,str])
 const s=create(191,4,true)
 const wire=new SnapWriter()
 const tick=()=>step(s,1/60)
 for(const i of [0,1])input(s,i,{k:'vote',v:0})
 while(s.phase!=='race')tick()
 const snap=(n,q=4)=>({t:'snap',s:view(s),round:1,n,q})
 const deliver=n=>deliverRace(link,snap(n))
 deliver(10)
 w.onmessage({data:wire.write(JSON.stringify(view(s)),1,9,4)})
 tick()
 const spare=encodeRace(view(s),wire,1,14,5)
 w.onmessage({data:spare.slice().buffer})
 // Superseded primary packets remain decodable but cannot move the pose.
 for(const n of [10,11,12,13,14])deliver(n)
 assert.deepEqual(seen,[10,14])
 w.onmessage({data:spare.slice(0,30).buffer})
 assert(!link.reserve)
 deliver(13);deliverRace(link,snap(15,6))
 assert.deepEqual(seen,[10,14,15])
 assert.equal(link.ws.readyState,1)
}
{
 const t=new RaceTiming()
 t.packet(1,true,false,30,-1,true)
 t.packet(2,true,true,30,30,false)
 t.packet(105,true,true,36,30,true)
 t.probe(90);t.work(3.75)
 const a=t.report(155)
 assert.equal(a.gMainGap,154)
 assert.equal(a.gAltN,2);assert.equal(a.gHelpN,1)
 assert.equal(a.gPingMax,90);assert.equal(a.gBusyMs,3.8)
 t.packet(201,true,false,34,36,false)
 const b=t.report(202)
 assert.equal(b.gOldN,1);assert.equal(b.gMainGap,200);assert.equal(b.gSkipN,3)
 t.packet(305,false,false,31,36,false)
 t.packet(905,true,false,101,-1,true)
 assert.equal(t.report(922).gMainGap,17)
}
console.log('PASS scoped race grant, independent decoder, sequence frontier, partial failure and timing')
