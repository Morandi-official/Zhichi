// Presentation only. A TCP read can contain a run of old race ticks. Advancing
// the camera on each arrival (or stopping after one tick) makes even a steady
// RAF look jerky. All four poses use one clock. Never modify the delta base.
import {clamp,conditions,mix,route,steering,tracks} from './race.js'
const {abs,exp,max,min}=Math
const TICK=1/60, FULL=.22, BRAKE=.12, LIMIT=FULL+BRAKE

// Coast through a short hole in the stream, then brake the clock to zero.
// A stopped/paused race never simulates itself indefinitely on a phone.
function coast(t){
 if(t<=FULL)return max(-TICK,t)
 const x=min(BRAKE,t-FULL)
 return FULL+x*(1-x/(2*BRAKE))
}

// Record only changes, not hold pulses. The most recent steering direction
// must not be replayed over the *entire* ping on every rapid reversal.
export function rememberTurn(fx,stage,v,slide){
 if(fx.solo)return
 const m=fx.mem,now=fx.now
 if(m.inputStage!==stage){m.turns=[];m.inputStage=stage}
 const a=m.turns??=[]
 while(a.length&&(now-a[0].t>.45||a.length>=32))a.shift()
 const prev=a[a.length-1]
 if(prev&&prev.v===v&&prev.slide===slide)return
 // The authority preserves a quick down/up pair for five ticks.
 const until=v&&(!prev||v*prev.v<=0)?now+5*TICK:prev?.until||0
 a.push({t:now,v,slide,until,tap:!v&&!slide&&now<until?prev?.v||0:0})
}

function advance(car,curve,weather,dt){
 if(dt<=0)return
 const {v,rate}=steering(car,curve,weather)
 const f=1-exp(-rate*dt),delta=(v-car.dx)*f
 // Integrate the damping analytically, including the half-step of the
 // server's semi-implicit update. No speculative gates, hits or rewards.
 car.x=clamp(car.x+v*dt-delta/rate+delta*min(dt,TICK)*.5,-1.18,1.18)
 car.dx+=delta
 if(abs(car.x)>=1.18&&car.x*car.dx>0)car.dx=0
}

function lateral(s,fx,car,own,age,road,old,dt){
 const m=fx.mem,now=fx.now,curvature=road.bend(car.d),weather=conditions(s.id,car.d)
 const active=own&&m.inputStage===s.stage&&m.turns?.length&&
   (now-m.changed<.42||(m.finger!=null||m.slideId!=null)&&now-m.pressed<.72)
 // Keep prediction bounded even on a very late ping. Only the local axle
 // is advanced over the expected command round trip. Other cars never use it.
 const lead=active?clamp((fx.rtt||.05)+.008,.025,.115):0
 let at=now-clamp(age+lead,0,active?.32:.15)
 if(active){
   // The render timestamp may precede the pointer task. Apply the leading
   // edge immediately instead of waiting for the next server turn echo.
   const end=now+TICK
   for(let i=0;i<m.turns.length;i++){
     const e=m.turns[i],t=min(now,e.t)
     if(t>at)advance(car,curvature,weather,t-at)
     at=max(at,t)
     const until=i+1<m.turns.length?min(now,m.turns[i+1].t):end
     car.turn=e.v;car.slide=e.slide
     if(e.tap&&at<e.until&&until>at){
       car.turn=e.tap
       const stop=min(e.until,until)
       advance(car,curvature,weather,stop-at)
       at=stop
       if(at>=e.until)car.turn=0
     }
     if(until>at)advance(car,curvature,weather,until-at)
     at=max(at,until)
   }
 }else advance(car,curvature,weather,now-at)
 if(!old)return
 // Drive from the last displayed pose with the *current* controls. Only
 // the positional error is damped, never the driver's first steering input.
 const next={x:old.x,dx:old.dx}
 if(active){
   next.turn=car.turn;next.slide=car.slide;next.v=car.v;next.air=car.air
   advance(next,curvature,weather,dt)
 }else next.x+=old.dx*dt
 const steer=1-exp(-dt*(active?9:16))
 car.x=clamp(next.x+clamp((car.x-next.x)*steer,-dt*.95,dt*.95),-1.18,1.18)
 car.dx=mix(next.dx,car.dx,steer)
}

// Returns new draw objects. Time, scores, rank, triggers and the finish
// decision always come directly from the latest authoritative snapshot.
export function roadMotion(s,fx){
 const m=fx.mem
 if(fx.solo||s.phase!=='race'||s.result){
   m.motion=null
   return null
 }
 const now=fx.now,clock=s.clock
 const received=fx.arrival??(now-(fx.age||0))
 let a=m.motion
 const reset=!a||a.stage!==s.stage||a.seed!==s.seed||a.id!==s.id||
   a.cars.length!==s.p.length||!fx.dt||now<=a.now||now-a.now>.2||
   clock<a.clock||clock-a.clock>.65||a.cold&&clock>a.clock
 if(reset){
   a=m.motion={seed:s.seed,id:s.id,stage:s.stage,now,clock,received,
     cold:now-received>.12,offset:received-clock,time:clock,cars:s.p.map(p=>({v:p.v,accel:0})),road:route(s.seed,s.id)}
 }
 const span=clock-a.clock
 if(span>0){
   // Follow the recent lower envelope of network delay. A single late
   // packet must not move everyone's timeline backwards. Allow slow drift.
   a.offset=min(received-clock,a.offset+.004*span)
   a.received=received
 }
 const age=a.cold?0:coast(now-a.offset-clock)
 const targetTime=clock+age
 const dt=clamp(targetTime-a.time,0,now-a.now)
 const length=s.length??tracks[s.id].length
 const cars=s.p.map((src,j)=>{
   const car={...src},prev=a.cars[j]
   if(span>0){
     prev.accel=span>.12||src.hits!==prev.hits?0:clamp((src.v-prev.v)/span,-55,130)
     prev.v=src.v
   }
   prev.hits=src.hits
   if(s.finish?.[j])return car
   const dv=clamp(prev.accel*age,-min(src.v,8),11)
   const speed=max(0,src.v+dv)
   const goal=src.d+(src.v+.5*dv)*age
   lateral(s,fx,car,j===fx.seat,age,a.road,prev.pose,dt)
   if(prev.pose){
     const old=prev.pose
     const cruise=(old.v+speed)*.5*dt
     const error=goal-old.d-cruise
     const adjust=clamp(error*(1-exp(-dt*12)),-cruise*.32,dt*max(5,speed*.4))
     car.d=old.d+cruise+adjust
   }else car.d=goal
   car.d=clamp(car.d,0,length-.001)
   car.v=speed
   prev.pose={d:car.d,x:car.x,dx:car.dx,v:car.v}
   return car
 })
 a.time=targetTime;a.now=now;a.clock=clock
 a.waiting=now-a.received>LIMIT
 return cars
}
