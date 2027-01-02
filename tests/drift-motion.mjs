// Virtual time only. A render sample measures travel along the road in metres,
// not device performance. Both runners consume the same ordered snapshots.
import assert from 'node:assert/strict'
import {roadMotion,rememberTurn} from '../web/games/drift/motion.js'
import {create,view,input,step,bot,tracks} from '../web/games/drift/race.js'
import {SnapReader,SnapWriter} from '../web/wire.js'
const {abs,min,max,round}=Math
const tick=1/60
const near=(a,b,t=1e-6)=>assert(abs(a-b)<t,a+' vs '+b)
const freeze=o=>{
 if(o&&typeof o==='object'&&!Object.isFrozen(o)){
   Object.freeze(o)
   for(const v of Object.values(o))freeze(v)
 }
 return o
}
function start(track,gates=true){
 const s=create(987234,4,gates)
 for(let i=0;i<2;i++)input(s,i,{k:'vote',v:track})
 while(s.phase!=='race')step(s,tick)
 return s
}
function tempo(n){
 // A deterministic slow mobile path with jitter and ordered (TCP) bursts.
 const x=n%300,ms=[0,3,9,0,0,18,0,0,12,6,1,0,0,10,0,0,24][n%17]
 return .021+.001*(x===61?97:x===121?165:x===194?252:x===257?198:ms)
}
function simulate(track,interval,seat,gates,lag=tempo){
 const state=start(track,gates),wire=new SnapWriter(),recv=new SnapReader()
 const data=[],arrival=[],time=1000
 let last=0
 for(let n=0;n<=1080;n++){
   for(let j=0;j<2;j++)input(state,j,bot(state,j,tick))
   step(state,tick)
   if(n<180)continue
   const packet=wire.write(JSON.stringify(view(state)),8,n,n>>2)
   const snap=recv.read(JSON.parse(packet),()=>assert.fail('delta error'))
   data.push(freeze(snap.s))
   last=max(last,time+n*tick+lag(n))
   arrival.push(last)
 }
 let n=0,held=0,oldStill=0,newStill=0,oldJump=0,newJump=0,oldPeak=0,peak=0
 let e0=0,e1=0,err=0,k=0,lastRoad,oldD,side=0,offset=0
 const fx={seat,mem:{},rtt:.046,dt:0,solo:false}
 for(let t=arrival[0];t<arrival.at(-1);t+=interval){
   while(arrival[n+1]<=t)n++
   const s=data[n],prev=data[n-1]||s
   fx.now=t;fx.arrival=arrival[n];fx.age=t-fx.arrival
   fx.alpha=min(1,fx.age/tick)
   const poses=roadMotion(s,fx)
   assert.equal(poses.length,4)
   const old=prev.p[seat].d+(s.p[seat].d-prev.p[seat].d)*fx.alpha
   if(lastRoad&&t>arrival[0]+.12){
     const d=poses[seat].d,ideal=s.p[seat].v*interval
     const od=(old-oldD)/ideal,nd=(d-lastRoad[seat].d)/ideal
     e0+=(od-1)**2
     e1+=(nd-1)**2
     oldStill+=+(od<.05);newStill+=+(nd<.05)
     oldJump+=+(od>1.8);newJump+=+(nd>1.8)
     oldPeak=max(oldPeak,od);peak=max(peak,nd)
     if(fx.age>.073)held++
     const ref=data[round((t-time-.021)/tick)-180]
     if(ref){
       const distance=abs(d-ref.p[seat].d)
       err+=distance;offset=max(offset,distance)
     }
     for(const [i,car] of poses.entries()){
       const before=lastRoad[i]
       assert(car!==s.p[i]&&car.d>=before.d&&car.d<s.length)
       assert(abs(car.x)<=1.18&&Number.isFinite(car.dx)&&Number.isFinite(car.v))
       side=max(side,abs(car.x-before.x)/interval)
       for(const f of ['hits','items','bursts','energy','stars','next','kit'])assert.equal(car[f],s.p[i][f])
     }
     k++
   }
   lastRoad=poses;oldD=old;fx.dt=interval
 }
 return {oldStill,newStill,oldJump,newJump,oldPeak,peak,side,offset,mean:err/k,held,k,
   oldRms:Math.sqrt(e0/k),rms:Math.sqrt(e1/k)}
}

for(const interval of [1/120,1/90,1/60,1/30]){
 const r=simulate(4,interval,1,true)
 console.log('virtual dt',round(interval*10000)/10,'ms',JSON.stringify(r,(k,v)=>typeof v==='number'?round(v*1000)/1000:v))
 assert(r.held>20&&r.oldStill>20&&r.oldJump>10)
 assert(r.newStill===0&&r.newJump===0&&r.rms<.21*r.oldRms&&r.mean<.52)
}
for(const id of tracks.keys()){
 for(const seat of [0,1]){
   const r=simulate(id,1/120,seat,id%2===0)
   assert(r.newStill===0&&r.newJump===0&&r.peak<1.75&&r.side<4.8)
   assert(r.rms<.19*r.oldRms&&r.mean<.55)
 }
}
console.log('PASS all tracks, both seats, four cars, with/without gates, ordered deltas and short bursts')

// A touch changes the local heading before even one server echo. The opponent
// keeps the authoritative direction, as do the two computer-controlled cars.
for(const seat of [0,1]){
 const state=start(0),fx={seat,mem:{},now:73,dt:0,rtt:.065,arrival:73}
 for(const p of state.p)Object.assign(p,{v:50,d:11,dx:0,x:0})
 const ref=freeze(view(state))
 roadMotion(ref,fx)
 const frame=()=>{
   fx.dt=tick/2;fx.now+=fx.dt
   return roadMotion(ref,fx)
 }
 const steer=v=>{
   Object.assign(fx.mem,{finger:v?1:null,turn:v,changed:fx.now,pressed:fx.now})
   rememberTurn(fx,ref.stage,v,false)
 }
 steer(1)
 const first=frame()
 assert(first[seat].x>0&&first[seat].dx>.07,'steering delayed')
 near(first[1-seat].x,0)
 let car=first[seat]
 for(let n=0;n<7;n++)car=frame()[seat]
 const before=car.dx
 steer(-1)
 car=frame()[seat]
 assert(car.dx<before-.09,'direction change delayed')
 for(let n=0;n<11;n++)car=frame()[seat]
 assert(car.dx<0)
 steer(0)
 for(let n=0;n<4;n++)car=frame()[seat]
 assert.equal(car.turn,0)
 for(let i=0;i<100;i++)steer(i%2?-1:1)
 assert(fx.mem.turns.length<=32)
 // After the coast limit neither axis can drift away indefinitely.
 for(let n=0;n<35;n++)car=frame()[seat]
 assert(fx.mem.motion.waiting)
 assert(car.d<=ref.p[seat].d+50*.281)
 const frozen=frame()[seat]
 for(let n=0;n<70;n++){
   const p=frame()[seat]
   near(p.d,frozen.d);near(p.x,frozen.x)
 }
 const copy=structuredClone(ref)
 copy.p[seat].d=55;copy.clock+=1.1
 fx.arrival=fx.now+tick/2;fx.now=fx.arrival
 const resume=roadMotion(copy,fx)
 near(resume[seat].d,55)
 assert(!fx.mem.motion.waiting)
 // Never guess a finish or a change of course on an old sample.
 const close=structuredClone(copy)
 close.p[seat].d=copy.length-.04
 fx.dt=0;roadMotion(close,fx)
 for(let j=0;j<45;j++){
   fx.dt=tick;fx.now+=tick
   const car=roadMotion(close,fx)[seat]
   assert(car.d<copy.length&&!close.finish[seat])
 }
 close.finish[seat]=close.clock;close.p[seat].d=close.length;close.p[seat].v=0
 assert.deepEqual(roadMotion(close,fx)[seat],close.p[seat])
 for(const phase of ['break','pick','grid']){
   assert.equal(roadMotion({...ref,phase},fx),null)
   assert.equal(fx.mem.motion,null)
 }
 assert.equal(roadMotion({...ref,result:{winner:1}},fx),null)
 assert.equal(roadMotion(ref,{...fx,solo:true}),null)
}
console.log('PASS immediate steering, reversal, release, long outage, rejoin, stage change and confirmed finish')
