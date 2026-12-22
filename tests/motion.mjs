// Exercise the production input, prediction, pause and rejoin paths without
// network access, wall-clock delays, a browser or saved profiles.
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {Hub} from '../server/hub.mjs'
import air from '../web/games/air.js'
import drift from '../web/games/drift.js'
import {motion} from '../web/games/air/screen.js'
import {rivalPose} from '../web/games/drift/world.js'

const dt=1/30, controls=()=>({mem:{},now:0,dt:1/60,rtt:.15,ack:0,seq:0,seat:0,alpha:1,sound(){},buzz(){}})
const point=(type,x,id=1)=>({type,id,x,y:700})

// Move faster than a single server tick can travel. ACKs arrive before
// the server has reached the target, including while a newer move is in flight.
function flick(hz,rtt,parts){
 const s=air.create(123),fx=controls(),rx=[],tx=[]
 let current=air.view(s),ack=0,previous=current.p[0].x,next=0,last
 fx.rtt=rtt;fx.dt=1/hz
 motion(current,fx,0)
 air.touch(current,point('down',100),fx)
 for(let frame=0;frame<2*hz;frame++){
  const t=fx.now=frame/hz
  if(next<parts&&t>=next*.033){
   const x=100+380*(++next)/parts
   last=air.touch(current,point('move',x),fx)
   tx.push({at:t+rtt/2,q:++fx.seq,command:last})
   if(next===parts)air.touch(current,point('up',x),fx)
  }
  if(frame%(hz/30)===0){
   while(tx.length&&tx[0].at<=t){
    const msg=tx.shift()
    air.input(s,0,msg.command);ack=msg.q
   }
   air.step(s,dt)
   rx.push({at:t+rtt/2,ack,view:air.view(s)})
  }
  while(rx.length&&rx[0].at<=t){
   const msg=rx.shift()
   fx.prev=current;fx.ack=msg.ack;current=msg.view
  }
  const v=motion(current,fx,0).p[0]
  assert(v.x>=previous&&v.x<=last.x,'backtracking at '+hz+' Hz / '+rtt+' s: '+previous+' → '+v.x)
  assert(v.x-previous<=1380/hz+.01)
  previous=v.x
 }
 assert.equal(previous,last.x)
 assert.equal(current.p[0].x,last.x)
 assert.equal(fx.mem.target,null)
}
for(const hz of [30,60,120])for(const rtt of [0,.065,.1,.15,.22,.4]){
 flick(hz,rtt,1);flick(hz,rtt,5)
}

// A second gesture supersedes the first. Old ACKs, key releases and
// late pulses must never bring back its target.
{
 const fx=controls(),s=air.view(air.create(13))
 fx.ack=77
 air.touch(s,point('down',100),fx)
 air.touch(s,point('move',400),fx)
 assert.equal(fx.mem.target.seq,78)
 fx.seq=78;fx.ack=78;fx.now=.1
 s.p[0].x+=46
 motion(s,fx,0)
 const revised=air.touch(s,point('move',315),fx)
 fx.seq=79;fx.now=.28
 assert.deepEqual(air.pulse(s,fx),revised)
 fx.ack=79
 assert.equal(air.pulse(s,fx),undefined)
 air.touch(s,point('cancel',315),fx)
 assert(!fx.mem.finger&&!fx.mem.target)
 assert.equal(air.pulse(s,fx),undefined)
 // No pointer is held after this flick, but the pending prediction must
 // still be discarded by a pause even when game audio is disabled.
 air.touch(s,point('down',100),fx)
 air.touch(s,point('up',380),fx)
 assert(fx.mem.target)
 fx.mem.freeze(true);fx.mem.freeze(false)
 assert(!fx.mem.finger&&!fx.mem.target&&!fx.mem.visual)
 assert.equal(motion(s,fx,0).p[0].x,s.p[0].x)
}
for(const stale of ['wrong-way','stalled','no-ack','death']){
 const fx=controls(),s=air.view(air.create(47))
 air.touch(s,point('down',80),fx)
 air.touch(s,point('move',520),fx)
 fx.ack=stale==='no-ack'?0:1
 motion(s,fx,0)
 if(stale==='wrong-way')s.p[0].x-=46
 if(stale==='death')s.p[0].hp=0
 fx.now=stale==='wrong-way'||stale==='death'?.033:1.2
 motion(s,fx,0)
 assert.equal(fx.mem.target,null,stale)
}

function exercise(game,disconnect){
 const dt=1/60
 const hub=new Hub({air,drift},{countdown:0})
 function peer(i){
  const socket=new EventEmitter()
  socket.readyState=1;socket.bufferedAmount=0;socket.send=()=>{}
  socket.close=()=>{socket.readyState=3;socket.emit('close')}
  const player=hub.connect(socket)
  const send=(t,data={})=>socket.emit('message',Buffer.from(JSON.stringify({t,...data})),false)
  send('hello',{v:2,key:String(i+1).repeat(32),name:'旅人',spectate:1})
  return {player,socket,send}
 }
 const a=peer(0)
 let b=peer(1)
 a.send('create',{game:game.id})
 const room=a.player.room
 b.send('join',{code:room.code})
 for(const p of [a,b])p.send('ready',{on:true})
 hub.tick()
 const {round,data}=room
 assert.equal(room.phase,'play')
 if(game===drift){
  for(const p of [a,b])p.send('i',{a:{k:'vote',v:0},q:1,round})
  for(let i=0;i<290;i++)hub.tick()
  assert.equal(data.phase,'race')
  const fx=controls()
  const turn=game.touch(data,{type:'down',id:1,x:288,y:602},fx)
  assert.equal(turn.v,1)
  const slide=game.touch(data,{type:'down',id:2,x:957,y:605},fx)
  assert(slide.slide)
  fx.mem.axle={x:.8,v:2}
  for(const actor of [a,b])actor.send('i',{a:slide,q:2,round})
  fx.mem.freeze(true);fx.mem.freeze(false);fx.now=.4
  assert.equal(game.pulse(data,fx),undefined)
  assert(!fx.mem.axle&&!fx.mem.finger&&!fx.mem.slideId)
 }else{
  for(const actor of [a,b])actor.send('i',{a:{x:514,y:109},q:2,round})
 }
 hub.tick()
 const reference=structuredClone(data)
 for(const p of reference.p){
  if(game===drift){assert(p.slide);p.turn=p.hold=p.tap=0;p.slide=false}
  else{assert.notEqual(p.y,p.ty);p.tx=p.x;p.ty=p.y}
 }
 if(disconnect)b.socket.close()
 else b.send('hide',{on:true})
 assert(room.paused)
 a.send('i',{a:game===drift?{k:'turn',v:-1}:{x:36,y:140},q:3,round})
 hub.tick()
 assert.deepEqual(data,reference)
 if(disconnect){
  b=peer(1);b.send('join',{code:room.code,resume:true})
  assert.equal(b.player.seat,1)
 }else b.send('hide',{on:false})
 assert(!room.paused)
 for(let j=0;j<19;j++){
  game.step(reference,dt);hub.tick()
  assert.deepEqual(data,reference)
 }
 // Only the newest input for this round takes effect after resumption.
 const command=game===drift?{k:'turn',v:-1}:{x:98,y:440}
 a.send('i',{a:command,q:5,round})
 a.send('i',{a:game===drift?{k:'turn',v:1}:{x:560,y:107},q:4,round})
 game.input(reference,0,command);game.step(reference,dt);hub.tick()
 assert.deepEqual(data,reference)
 assert.equal(hub.stats.errors,0)
}
for(const game of [air,drift])for(const drop of [true,false])exercise(game,drop)
console.log('Motion OK: 36 flick traces, late/cancelled inputs, pause and rejoin in both games')

// Constant-speed motion, with no artificial queue. Vary both transport
// delay and the offset between display refreshes and the server's ticks.
function jitter(hz,amplitude,phase){
 const airFx=controls(),carFx=controls(),local=air.view(air.create(444))
 const airFrame=n=>({...local,time:Math.round(n*100/60)/100,
  p:[local.p[0],{...local.p[1],x:100+n}],enemies:[{id:1,x:81+n,y:320}],
  shots:[{id:2,x:150+n,y:402,i:0},{id:3,x:150+n,y:404,i:2}]})
 const carFrame=n=>({phase:'race',stage:0,clock:n/60,
  p:[{d:n*1.7,x:.1},{d:n*1.95+5,x:n/400,v:58.5,dx:.075}]})
 let prev,now,prevCar,car,received,tick=0,delivery=-1
 let baseline=0,filtered=0,meanLag=0,samples=0,priorRaw,priorSmooth
 const due=n=>n/60+.09+amplitude*(.7*Math.sin(n*9)+.3*Math.sin(n*1.6))
 for(let j=0;j<hz*10;j++){
  const t=(j+phase)/hz
  while(due(tick)<=t){
   prev=now;prevCar=car;now=airFrame(tick);car=carFrame(tick)
   delivery=Math.max(delivery,due(tick));received=tick++
  }
  if(!prev)continue
  const age=t-delivery,alpha=Math.min(1,age*60)
  Object.assign(airFx,{now:t,dt:1/hz,age,alpha,prev})
  Object.assign(carFx,{now:t,dt:1/hz,age,alpha,prev:prevCar})
  const raw=received-1+alpha
  const value=motion(now,airFx,0)
  const smooth=value.p[1].x-100
  assert(smooth>=received-1-1e-8&&smooth<=received+1e-8,'remote extrapolation')
  assert(Math.abs(value.enemies[0].x-81-smooth)<1e-8)
  assert(Math.abs(value.shots[1].x-150-smooth)<1e-8)
  assert(Math.abs(value.shots[0].x-150-raw)<1e-8,'local fire must keep its timing')
  const my={d:raw*1.7,x:.1},other={x:raw/400,d:raw*1.95+5}
  const rival=rivalPose(car,0,carFx,my,other)
  assert(Math.abs(rival.x*400-smooth)<1e-8)
  assert(Math.abs((rival.d-my.d-5)*4-smooth)<1e-8,'camera-relative distance')
  assert.equal(my.d,raw*1.7)
  if(t>1){
   const ideal=60/hz
   baseline+=(raw-priorRaw-ideal)**2
   filtered+=(smooth-priorSmooth-ideal)**2
   meanLag+=raw-smooth;samples++
  }
  priorRaw=raw;priorSmooth=smooth
 }
 return {baseline,filtered,meanLag:meanLag/samples}
}
for(const jitterMs of [0,8,15,22]){
 let base=0,filtered=0,lag=0
 for(const hz of [30,60,120])for(const phase of [0,.24,.51,.87]){
  const q=jitter(hz,jitterMs/1000,phase)
  base+=q.baseline;filtered+=q.filtered;lag=Math.max(lag,Math.abs(q.meanLag))
 }
 const ratio=Math.sqrt(filtered/Math.max(base,1e-12))
 console.log('Jitter ±'+jitterMs+' ms: RMS ratio',ratio.toFixed(3),'max mean timing shift',(1000*lag/60).toFixed(2),'ms')
 assert(!jitterMs?filtered<1e-12:ratio<.8)
 assert(lag<.25)
}

// Rebase on a long pause, missing ticks or a course change. Never reuse
// arrival history for local practice or a driver whose race has finished.
{
 const f=controls()
 const snap=(n,d)=>({stage:0,phase:'race',clock:n/60,p:[{d,x:0},{d:d+7,x:n/100,dx:0,v:15}]})
 const local={d:3},other={d:10,x:.02}
 f.prev=snap(1,1);f.now=.12;f.age=.012;f.alpha=.36
 rivalPose(snap(2,2),0,f,local,other)
 f.prev=snap(2,2);f.now+=.024;f.age=.01;f.alpha=.3
 const moving=rivalPose(snap(3,3),0,f,local,other)
 assert.notEqual(moving,other)
 assert.equal(moving.d-local.d,7)
 assert.equal(rivalPose({...snap(3,3),stage:1},0,f,local,other),other)
 assert.equal(rivalPose({...snap(3,3),result:{}},0,f,local,other),other)
 f.solo=true
 assert.equal(rivalPose(snap(3,3),0,f,local,other),other)
 f.solo=false;f.now+=3
 assert.equal(rivalPose(snap(3,3),0,f,local,other),other)
 assert.equal(rivalPose(snap(5,5),0,f,local,other),other)
 assert.equal(f.mem.delivery,null)
}
