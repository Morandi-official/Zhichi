// No wall-clock sleeps, network, accelerometer or display needed.
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {Hub} from '../server/hub.mjs'
import {SnapReader,SnapWriter} from '../web/wire.js'
import air from '../web/games/air.js'
import drift from '../web/games/drift.js'
import {remoteBlend} from '../web/games/air/remote.js'

const near=(a,b,tol=1e-7)=>assert(Math.abs(a-b)<tol,a+' versus '+b)
const peers=(hub,game)=>{
 const connect=(id)=>{
  const ws=Object.assign(new EventEmitter(),{readyState:1,bufferedAmount:0})
  const frames=[],reader=new SnapReader(),peer=hub.connect(ws)
  ws.send=data=>{
   const m=reader.read(JSON.parse(data),()=>assert.fail('invalid delta'))
   if(m.t==='snap')frames.push(m)
   if(m.t==='room')peer.status=m
  }
  const send=(t,rest)=>ws.emit('message',Buffer.from(JSON.stringify({t,...rest})),false)
  send('hello',{v:2,delta:1,key:String(id).repeat(32),spectate:1})
  return {peer,ws,send,frames}
 }
 const a=connect(1),b=connect(2)
 a.send('create',{game:game.id})
 const r=a.peer.room
 b.send('join',{code:r.code})
 for(const p of [a,b])p.send('ready',{on:true})
 return {a,b,r}
}
for(const game of [air,drift]){
 const hz=60,hub=new Hub({air,drift},{countdown:0})
 const {a,b,r}=peers(hub,game)
 const dt=1/hz
 const reference=structuredClone(r.data)
 for(let i=0;i<120;i++){
  // 120 slots represent two seconds.
  const extra=!!(i%2)
  if(i===10){
   const command=game===air?{x:40,y:150}:{k:'vote',v:2}
   for(const [j,p] of [a,b].entries()){
    p.send('i',{q:1,a:command,round:r.round})
    game.input(reference,j,command)
   }
  }
  game.step(reference,dt)
  hub.tick(Date.now(),extra)
  assert.deepEqual(r.data,reference)
 }
 near(r.data.time??r.data.t,2)
 assert.equal(r.tick,120)
 for(const p of [a,b]){
  const frames=p.frames.filter(f=>f.n>0)
  assert.equal(frames.length,hz*2)
  frames.forEach((v,i)=>near(v.n,i+1))
  assert.equal(frames.at(-1).q,1)
 }
 const n=a.frames.length
 b.ws.bufferedAmount=4900
 hub.tick(Date.now(),false)
 hub.tick(Date.now(),true)
 assert.equal(a.frames.length,n+2)
 assert.equal(b.frames.length,n+1)
 b.ws.bufferedAmount=0
 for(const p of [a,b])p.frames.length=0
 // One late scheduler wake-up spanning four slots emits only the last view.
 for(let i=0;i<4;i++)hub.tick(Date.now(),i%2,3-i)
 for(const p of [a,b])assert.equal(p.frames.length,1)
 const frozen=structuredClone(r.data)
 b.send('hide',{on:true})
 for(let i=0;i<16;i++)hub.tick(Date.now(),i%2)
 assert.deepEqual(r.data,frozen)
 b.send('hide',{on:false})
 hub.tick(Date.now(),false)
 game.step(frozen,dt)
 assert.deepEqual(r.data,frozen)
 assert.equal(hub.stats.errors,0)
 // Both games retain the same round safety timeout in real seconds.
 r.tick=660*hz-1
 hub.tick(Date.now(),false)
 assert.equal(r.phase,'end')
 assert.equal(a.frames.at(-1).s.result.text,'本局时间已到')
}

// Snapshot frequency and seat traffic, eight deterministic 20 s openings.
// This is serialized game data before WebSocket/TLS, excluding calls.
for(const game of [drift,air])for(const hz of [30,60]){
 let bytes=0,count=0,duration=0
 for(let seed=1;seed<=8;seed++){
  const s=game.create(seed),writer=new SnapWriter()
  if(game===drift){s.id=(seed-1)%6;s.phase='race'}
  for(let i=1;i<=hz*20;i++){
   game.step(s,1/hz)
   const payload=writer.write(JSON.stringify(game.view(s,0)),1,i,0)
   bytes+=Buffer.byteLength(payload);count++
  }
  duration+=s.time??s.clock
 }
 near(duration,160)
 assert.equal(count,hz*160)
 console.log(game.id,hz+' Hz, opening kbit/s/seat',(bytes*8/duration/1000).toFixed(1))
}
// Every track still resolves fairly within the normal time limit.
for(const hz of [30,60]){
 const wins=[0,0,0]
 let seconds=0
 for(let id=0;id<6;id++)for(let seed=1;seed<=18;seed++){
  const s=drift.create(seed*999031),dt=1/hz
  for(let seat=0;seat<2;seat++)drift.input(s,seat,{k:'vote',v:id})
  for(let i=0;i<140*hz&&!s.result;i++){
   for(let seat=0;seat<2;seat++){
    const a=drift.bot(s,seat,dt)
    if(a)drift.input(s,seat,a)
   }
   drift.step(s,dt)
  }
  assert(s.result&&s.clock>42&&s.clock<126)
  wins[s.result.winner==='draw'?2:s.result.winner]++
  seconds+=s.clock
 }
 assert(Math.min(...wins.slice(0,2))>30)
 console.log('drift',hz+' Hz, 108 bot races, mean s',(seconds/108).toFixed(2),wins)
}
// Air time is rounded to 0.01 s on the wire. At 60 Hz this must map
// to adjacent integer ticks, even on a 120 Hz rendering clock.
{
 const hz=60,fx={hz,mem:{},dt:1/120,alpha:.5,age:.5/hz}
 for(let i=1;i<hz*6;i++){
  fx.now=(i+.5)/hz+.077
  near(remoteBlend(fx,Math.round(i*100/hz)/100,Math.round((i-1)*100/hz)/100),.5)
 }
 assert.equal(fx.mem.delivery.tick,hz*6-1)
}

let at=1000
globalThis.window=globalThis
globalThis.CanvasRenderingContext2D=class{}
Object.defineProperty(globalThis,'performance',{value:{now:()=>at},configurable:true})
const {Session}=await import('../web/runtime.js')
for(const solo of [false,true])for(const hz of [60,90,120,240]){
 const sent=[],opts={prefs:{},act:m=>sent.push(m),turn:()=>false,crash:e=>{throw e}}
 const run=new Session(air,{solo,phase:'play',seat:0,round:1},opts)
 run.state=air.create(22,solo)
 run.canvas={getBoundingClientRect:()=>({top:0,left:0,width:720,height:1000}),setPointerCapture(){}}
 run.snap({s:air.view(run.state),n:0,q:0})
 assert.equal(run.hz,60)
 const event=(type,x)=>run.pointer({type:'pointer'+type,clientX:x,clientY:800,
   preventDefault(){},pointerId:1})
 event('down',100)
 const t=at
 for(let i=1;i<=hz;i++){
  at=t+i*1000/hz
  event('move',100+i)
  near(run.fx.mem.target.x,(solo?360:245)+i*1.09,.501)
 }
 if(!solo)assert(sent.length>=59&&sent.length<=61)
 event('up',100+hz)
 assert.equal(run.move,null)
 if(solo){
  for(let i=0;i<60;i++)run.tick()
  near(run.state.time,1)
  assert.equal(run.state.p[0].x,run.fx.mem.target.x)
  near(run.span,1/60)
 }else{
  assert.equal(sent.at(-1).a.x,run.fx.mem.target.x)
  assert(sent.every((m,i)=>m.q===i+1))
  console.log('Drag',hz+' Hz, local samples',hz,'sent incl final point',sent.length)
 }
}
console.log('60 Hz motion, timeout, frozen input, bounded snapshots and drag OK')
