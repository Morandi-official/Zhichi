import {CarShare} from '../web/car-wire.js'
import {Hub} from '../server/hub.mjs'
import {EventEmitter} from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'

const t=1798891200000, sid='b'.repeat(32), id='924', song=(v={})=>({id,duration:90000,pos:6000,playing:true,...v})
const raw=(v={})=>song({stamp:t,...v})
function fixture(host,v={}){
 const log=[],notes=[],local=song(v)
 const cmd=(op,d)=>{
  log.push([op,d])
  if(op==='status')return local.ready===false?null:{...local,secret:'local metadata'}
  return true
 }
 const share=new CarShare({sid,host,cmd,notice:x=>notes.push(x),hold:()=>log.push(['hold'])})
 const controls=()=>log.filter(([o])=>o==='control').map(([,v])=>v)
 return {log,share,notes,local,controls}
}
function shareNow(g){
 g.share.begin(t)
 assert.equal(g.share.phase,'confirm')
 assert.ok(!g.log.some(([o])=>o==='select'))
 g.share.confirm(t+100)
 assert.equal(g.share.phase,'active')
}
test('unmodified in-memory Hub relays a 900-byte view and car payload to only the follower',()=>{
 const hub=new Hub({})
 const participants=Array.from({length:2},(_,seat)=>{
  const ws=new EventEmitter(),out=[]
  Object.assign(ws,{readyState:1,bufferedAmount:0,send:data=>out.push(JSON.parse(data)),close:()=>assert.fail('unexpected close')})
  hub.connect(ws)
  const p=Array.from(hub.clients).find(x=>x.ws===ws)
  Object.assign(p,{follow:true,seat,hello:true,out})
  return p
 })
 const r={p:participants,host:0,phase:'lobby',follow:{sid,at:Date.now(),budget:16},bondId:'a'.repeat(32)}
 for(const p of r.p)p.room=r
 const src={v:1,p:'my',z:'x'.repeat(877)}
 const envelope={t:'follow',op:'view',sid,d:{...src,car:raw({id:'9223372036854775807',duration:86400000,pos:85000123})}}
 const forward=(seat,msg)=>r.p[seat].ws.emit('message',Buffer.from(JSON.stringify(msg)),false)
 assert.ok(Buffer.byteLength(JSON.stringify(envelope))<=1200)
 forward(0,envelope)
 assert.deepEqual(r.p[1].out,[envelope])
 forward(1,envelope)
 forward(0,{...envelope,sid:'x'.repeat(32)})
 r.phase='play';forward(0,envelope)
 r.phase='lobby';r.p[1].hidden=true;forward(0,envelope)
 assert.equal(r.p[1].out.length,1)
 assert.equal(r.p[0].out.length,0)
})
test('room consent alone does nothing; each user must preview and confirm own exact current song',()=>{
 const a=fixture(true), b=fixture(false,{playing:false})
 a.share.tick(t)
 assert.deepEqual(a.log,[])
 assert.equal(a.share.published,undefined)
 a.share.begin(t)
 assert.equal(a.share.published,undefined)
 a.share.confirm(t+100)
 const p=a.share.published
 assert.deepEqual(p,raw({stamp:t+100}))
 b.share.receive(sid,p,t+120)
 b.share.tick(t+200)
 assert.deepEqual(b.log,[])
 b.share.begin(t+250);b.share.tick(t+300)
 assert.equal(b.share.phase,'confirm')
 assert.deepEqual(b.controls(),[])
 assert.ok(!b.log.some(([op])=>op==='select'))
 b.share.confirm(t+320)
 assert.deepEqual(b.controls(),[])
 b.share.tick(t+650)
 assert.deepEqual(b.controls(),[{type:'play',id}])
 assert.equal(b.share.published,undefined)
 assert.equal(a.controls().length,0)
})
test('same ID only, wrong peer or malformed media is ignored, wrong song cannot drive local media',()=>{
 const g=fixture(false)
 for(const [key,p] of [['other',raw()],[sid,raw({title:'name'})],[sid,raw({id:'abc'})],[sid,raw({stamp:t-5500})]]){
  g.share.receive(key,p,t);g.share.begin(t)
 }
 assert.deepEqual(g.log,[])
 g.share.receive(sid,raw({id:'774'}),t)
 g.share.begin(t)
 assert.equal(g.share.phase,'different')
 assert.deepEqual(g.log.map(([o])=>o),['listen','status','close'])
 g.share.confirm(t+500)
 assert.deepEqual(g.controls(),[])
})
test('unavailable session, buffering timeout, pre-confirm change, preview expiration',()=>{
 const g=fixture(true,{ready:false})
 g.share.begin(t)
 assert.equal(g.share.phase,'loading')
 g.share.tick(t+5000)
 assert.equal(g.share.phase,'unavailable')
 assert.equal(g.share.published,undefined)
 g.share.cancel()
 g.local.ready=true;g.share.begin(t+5300)
 g.local.id='5';g.share.confirm(t+5700)
 assert.equal(g.share.published,undefined)
 assert.equal(g.log.filter(([o])=>o==='hold').length,0)
 g.share.begin(t+5800)
 g.share.tick(t+28000)
 assert.equal(g.share.phase,'idle')
})
test('host stop, guest revoke, buffering and song change never pause independently selected local playback',()=>{
 const a=fixture(true),g=fixture(false,{playing:false})
 shareNow(a)
 g.share.receive(sid,raw(),t)
 shareNow(g)
 a.local.buffering=true
 a.share.tick(t+450)
 assert.equal(a.share.published,null)
 g.share.receive(sid,null,t+450)
 g.share.tick(t+600);assert.deepEqual(g.controls(),[])
 a.local.id='527';a.local.buffering=false;a.share.tick(t+760)
 assert.equal(a.share.published,undefined)
 g.share.receive(sid,undefined,t+780);g.share.tick(t+830)
 assert.equal(g.share.phase,'idle')
 assert.deepEqual(g.controls(),[])
 assert.deepEqual(g.log.at(-1),['close',undefined])
 g.share.receive(sid,raw({stamp:t+850}),t+900);g.share.begin(t+900);g.share.confirm(t+910)
 g.share.end()
 g.share.receive(sid,raw({stamp:t+1150}),t+1160);g.share.tick(t+1500)
 assert.equal(g.share.dismissed,true)
 assert.deepEqual(g.controls(),[])
})
test('no stale guest confirmation after remote track change or network stall',()=>{
 const g=fixture(false)
 g.share.receive(sid,raw(),t);g.share.begin(t)
 g.share.receive(sid,raw({id:'561',stamp:t+200}),t+200);g.share.confirm(t+220)
 assert.equal(g.share.phase,'idle')
 g.share.receive(sid,raw({stamp:t+300}),t+350);g.share.begin(t+400);g.share.confirm(t+2500)
 assert.equal(g.share.phase,'idle')
 assert.ok(!g.log.some(([o])=>o==='select'))
 assert.deepEqual(g.controls(),[])
})

test('ten simulated minutes with burst loss, delayed duplicates, pause, scrub, long stall and stale replay',()=>{
 const a=fixture(true,{pos:0,duration:900000})
 const b=fixture(false,{pos:29500,duration:900000,playing:false})
 shareNow(a)
 const pending=[],seen=new Set(),applied=[]
 let prior=0
 for(let tick=150;tick<=600100;tick+=50){
  const now=t+tick
  for (const account of [a,b]) if(account.local.playing)account.local.pos+=50
  if(tick===30100)a.local.playing=false
  if(tick===40100){a.local.pos=100000;a.local.playing=true}
  if(tick===70100)a.local.pos=3000
  if(tick===80100)a.local.buffering=true
  if(tick===81850)delete a.local.buffering
  a.share.tick(now)
  const p=a.share.published
  if(p!==undefined&&(!p||!seen.has(p.stamp))){
   const k=seen.size
   if(p)seen.add(p.stamp)
   if(k%11!==8){
    pending.push([now+50+(k%7)*50,p])
    if(k%5===1)pending.push([now+1500,p])
   }
  }
  for(let i=pending.length-1;i>=0;i--){
   if(pending[i][0]>now)continue
   const [,payload]=pending.splice(i,1)[0]
   b.share.receive(sid,payload,now)
  }
  if(tick===1350){b.share.begin(now);b.share.confirm(now)}
  b.share.tick(now)
  const ops=b.controls()
  for(const op of ops.slice(prior)){
    assert.equal(op.id,id)
    applied.push([tick,op.type])
    if(op.type==='seek')b.local.pos=1000*Math.floor(op.pos/1000)
    else if(op.type==='play')b.local.playing=true
    else if(op.type==='pause')b.local.playing=false
    else assert.fail('unrequested transport operation')
  }
  prior=ops.length
  if(tick>85000){
    assert.equal(b.share.phase,'active')
    assert.equal(b.local.playing,a.local.playing)
    assert.ok(Math.abs(b.local.pos-a.local.pos)<=1500)
  }
 }
 assert.ok(seen.size>550)
 assert.deepEqual(a.controls(),[])
 assert.equal(b.share.published,undefined)
 assert.ok(applied.some(x=>x[1]==='pause') && applied.filter(x=>x[1]==='seek').length>=3)
 assert.ok(applied.length<=9)
 b.share.tick(t+608000)
 assert.equal(b.share.phase,'idle')
 assert.equal(b.local.playing,true)
 b.share.receive(sid,a.share.published,t+608000)
 b.share.begin(t+608000)
 assert.equal(b.share.phase,'idle')
 assert.equal(b.controls().length,prior)
})
