// Replay message order, not wall-time speed. One possible ordered trace for
// adjacent 46 and 381 snapshot windows. These aggregates do NOT specify the
// real packet trace, device refresh rate, or the length of any real stall.
import {strict as assert} from 'node:assert'
import {EventEmitter} from 'node:events'
import {Hub} from '../server/hub.mjs'
import {raceClient,closeRace,syncRace} from '../server/drift-lane.mjs'
import {catalog} from '../web/catalog.js'
import {RaceTiming} from '../web/games/drift/timing.js'
import {Link} from '../web/relay.js'
import {roadMotion} from '../web/games/drift/motion.js'
import {create,step,input,tracks} from '../web/games/drift/race.js'
import {PairedPerformance} from '../web/performance.js'
import {reserveFields} from '../web/performance-fields.js'

const dt=1/60
let clock=0
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>clock}})
function channel(){
 const w=new EventEmitter()
 const agent={readyState:1,bufferedAmount:0,close(){w.terminate()}}
 const backlog=[]
 return Object.assign(w,{
  readyState:1,bufferedAmount:0,held:false,agent,size:0,count:0,
  terminate(){if(w.readyState===3)return;agent.readyState=w.readyState=3;w.emit('close');agent.onclose?.()},
  deliver(data){agent.onmessage?.({data})},
  send(x){
    const data=typeof x==='string'?x:x.slice().buffer
    this.size+=typeof x==='string'?Buffer.byteLength(x):x.byteLength
    this.count++
    if(this.held)backlog.push(data);else this.deliver(data)
  },
  release(){this.held=false;for(const data of backlog)this.deliver(data);backlog.length=0}
 })
}
function example(id,seat,mode){
 globalThis.window=new EventTarget()
 const hasReserve=mode!=='primary'
 const s=create(73591,4,!!(id%2)),hub=new Hub(catalog)
 for(const i of [0,1])input(s,i,{k:'vote',v:id})
 while(s.phase!=='race')step(s,dt)
 for(let n=0;n<140;n++)step(s,dt)
 const ctrl=channel(),aux=channel(),both=mode==='both'
 const history=[],timing=new RaceTiming()
 const fx={now:0,dt,mem:{},seat,rtt:.043}
 clock=0
 globalThis.WebSocket=class{constructor(url){return (url.endsWith('/browse')?aux:ctrl).agent}}
 const l=new Link({name:'测试',key:'10'.repeat(16),avatar:0},{
   signal(){},raceTiming:()=>timing,
   frame(m){
     if(m.t!=='snap')return
     assert(m.n>(history.at(-1)??-1),'stale state reached presentation')
     fx.arrival=clock*.001
     fx.snapshot=m.s
     history.push(m.n)
     timing.receive(clock,true)
   }})
 clearInterval(l.timer)
 try{
   const p=hub.connect(ctrl)
   const r={game:'drift',code:'124578',data:s,phase:'play',p:[],tick:0,round:4,host:0,paused:false}
   hub.rooms.set(r.code,r)
   ctrl.agent.send=x=>{
     const m=JSON.parse(x)
     if(!hasReserve&&m.t==='hello')delete m.raceReserve
     if(m.t==='ping')return // The model counts game updates only.
     ctrl.emit('message',Buffer.from(JSON.stringify(m)),false)
   }
   l.connect()
   ctrl.agent.onopen()
   p.room=r;p.seat=seat
   r.p[seat]=p;r.p[1-seat]={hello:true,hidden:false,seat:1-seat,room:r,ws:channel()}
   const room={t:'room',phase:'play',code:r.code,game:'drift',round:r.round,seat,host:0,
       paused:false,players:[{online:true},{online:true}]}
   ctrl.send(JSON.stringify(room))
   syncRace(r)
   if(hasReserve){
     aux.agent.send=x=>raceClient(hub,aux,x)
     aux.agent.onopen()
     assert(l.reserve.live)
   }
   let maxJump=0,stopped=0,old,starved=false
   const windows=[0,0]
   let served=0
   const deliver=ctrl.deliver.bind(ctrl)
   ctrl.deliver=x=>{served++;deliver(x)}
   const off=mode!=='healthy'
   for(let n=-60;n<=650;n++){
     clock=(n+61)*(1000/60)
     r.tick=n+61
     step(s,dt)
     if(n===1){ctrl.size=aux.size=0;served=0}
     const gap=off&&n>62&&n<=300
     if(gap){ctrl.held=true;if(both)aux.held=true}
     if(n===301){ctrl.release();aux.release()}
     // 16 skipped states under primary pressure before the stall, then
     // 81 queued and 157 skipped. No packet reordering on either socket.
     ctrl.bufferedAmount=off&&((n>30&&n<=62&&n%2===1)||(n>143&&n<=300))?18000:0
     if(both)aux.bufferedAmount=ctrl.bufferedAmount
     const mid=ctrl.count
     hub.snapshot(r,false,p)
     assert(ctrl.count-mid<=1)
     if(n===300||n===600){windows[n/300-1]=served;served=0}
     fx.now=clock*.001
     const v=roadMotion(fx.snapshot,fx)[seat]
     assert(v.d>=0&&v.d<s.length)
     timing.paint(clock,fx.mem.motion.waiting)
     if(fx.mem.motion.waiting)starved=true
     if(old!=null&&n>0){
       if(Math.abs(v.d-old)<.01)stopped++
       maxJump=Math.max(maxJump,v.d-old)
     }
     old=v.d
   }
   const result=timing.report(clock)
   assert.deepEqual(windows,off?[46,381]:[300,300])
   if(off){
     assert.equal(result.gSkipN,173)
     assert(result.gMainGap>3900&&result.gMainGap<4100)
   }
   if(!hasReserve||both){
     assert(starved&&stopped>200&&result.gStopMs>3400)
     assert(!fx.mem.motion.waiting)
   }else{
     assert(!starved&&stopped===0)
     assert(result.gStopMs===0&&result.gSnapGap<=100.1)
     assert(maxJump<2)
     if(off)assert(result.gOldN>=75&&result.gHelpN>=30)
     if(!off)assert(!result.gOldN&&!result.gHelpN&&!result.gSkipN&&aux.size<ctrl.size*.25)
   }
   return {windows,primaryGap:result.gMainGap,deliveredGap:result.gSnapGap,waiting:result.gStopMs,late:result.gOldN,
     maxJump:+maxJump.toFixed(2),extraKbPerSecond:+(aux.size*8/650*60/1000).toFixed(2)}
 }finally{closeRace(l.scope?hub.rooms.values().next().value:{});l.retireProfile()}
}
for(const id of tracks.keys())for(const seat of [0,1]){
 for(const mode of ['healthy','primary','assisted','both']){
   const x=example(id,seat,mode)
   if(!id&&!seat)console.log(mode,JSON.stringify(x))
 }
}
console.log('PASS 6 courses × 2 seats × 4 controlled delivery patterns')

const room={phase:'play',game:'drift',round:4,players:[{online:true},{online:true}]}
for(const on of [true,false])for(const paired of [true,false])for(const support of [true,false]){
 const reports=[]
 const source={g:{id:'drift'},room,perfSample:()=>({gMainGap:1300,gSnapGap:89,gAltN:12,gHelpN:10,gSkipN:7,gBusyMs:9,gOldN:53,gPingMax:421})}
 const link={ws:{readyState:1,bufferedAmount:0},hello:true,send:(k,v)=>{reports.push(v);return true}}
 const check=new PairedPerformance({link,permitted:()=>on,enabled:()=>on,room:()=>({...room,solo:!paired}),
   session:()=>source,live:{},cinema:{},phone:{},quality:()=>'auto',eco:()=>false})
 check.ready=check.race=true;check.reserve=support
 check.check(10);check.check(5100)
 assert.equal(reports.length,Number(on&&paired))
 if(on&&paired)for(const k of reserveFields)assert.equal(k in reports[0].data,support)
}
console.log('PASS analytics opt-out, solo and old-service gates')
