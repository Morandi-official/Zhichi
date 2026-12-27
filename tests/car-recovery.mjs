import {CarShare,carControls} from '../web/car-wire.js'
import test from 'node:test'
import assert from 'node:assert/strict'

const base = 1798891200000, sid='d'.repeat(32)
const frame = (t=0, extra={}) => ({id:'924', duration:180000, playing:true, pos:2000+t, stamp:base+t, ...extra})
function device(host, state={}) {
 const calls=[], notices=[], local={id:'924', duration:180000, pos:2000, playing:true, ...state}
 const cmd=(op,data)=>{
  calls.push([op,data])
  return op==='status'?{...local}:true
 }
 const share=new CarShare({sid,host,cmd,notice:s=>notices.push(s),hold:()=>calls.push(['hold'])})
 const send=(t,p=frame(t))=>share.receive(sid,p,base+t)
 const tick=t=>share.tick(base+t)
 const controls=()=>calls.filter(c=>c[0]==='control').map(c=>c[1])
 const join=()=>{
  if(!host)send(0)
  share.begin(base+10)
  share.confirm(base+30)
  assert.equal(share.phase,'active')
 }
 return {share,local,calls,controls,send,tick,join,notices}
}

test('a stalled UI cannot confirm a timed-out preview or start a stale offer',()=>{
 const a=device(true)
 a.share.begin(base)
 a.share.confirm(base+22000)
 assert.equal(a.share.phase,'idle')
 assert.equal(a.share.published,undefined)
 assert.ok(!a.calls.some(c=>c[0]==='hold'||c[0]==='select'))
 const b=device(false)
 b.send(0)
 b.share.begin(base+2000)
 assert.deepEqual(b.calls,[])
 b.send(2100)
 b.send(2150,null)
 b.share.begin(base+2200)
 assert.deepEqual(b.calls,[])
 b.send(2400)
 b.share.begin(base+2410)
 assert.equal(b.share.phase,'confirm')
})

test('fresh data after a suspended timer cannot revive an expired approval',()=>{
 const b=device(false,{playing:false})
 b.join()
 b.send(6160)
 b.tick(6200)
 b.tick(6500)
 assert.equal(b.share.phase,'idle')
 assert.equal(b.share.wire.sid,null)
 assert.deepEqual(b.controls(),[])
 assert.equal(b.calls.filter(c=>c[0]==='close').length,1)
 assert.ok(b.share.offer)
 b.share.begin(base+6560)
 b.share.confirm(base+6610)
 assert.equal(b.share.phase,'active')
})

test('a short remote buffering event does not pause playback or act on old samples',()=>{
 const b=device(false,{playing:false})
 b.join()
 b.send(80,null)
 b.tick(700)
 b.tick(1500)
 assert.equal(b.share.phase,'active')
 assert.deepEqual(b.controls(),[])
 b.send(1610,frame(1610,{pos:2000}))
 b.tick(1700)
 b.tick(2000)
 assert.deepEqual(b.controls(),[{type:'play',id:'924'}])
})

test('track changes detected during buffering revoke the old selection on either side',()=>{
 for(const host of [true,false]){
  const d=device(host)
  d.join()
  d.local.buffering=true
  d.local.id='35'
  d.tick(350)
  assert.equal(d.share.phase,'idle')
  assert.equal(d.share.published,undefined)
  assert.deepEqual(d.controls(),[])
  assert.equal(d.calls.filter(c=>c[0]==='close').length,1)
 }
})

test('a new pause or scrub can run at the next room update despite a recent poll',()=>{
 for (const [event,type] of [[{playing:false},'pause'],[{pos:9000},'seek']]) {
  const b=device(false)
  b.join()
  b.tick(350)
  b.send(380,frame(380,event))
  b.tick(420)
  assert.equal(b.controls().length,1)
  assert.equal(b.controls()[0].type,type)
  b.tick(490)
  assert.equal(b.controls().length,1)
 }
})

test('normal progress and duplicate packets do not increase media-session polling',()=>{
 const b=device(false)
 b.join()
 b.calls.length=0
 for(let ms=70;ms<=7000;ms+=70){
  b.local.pos=2000+ms
  b.send(ms)
  b.send(ms+1,frame(ms))
  b.tick(ms+2)
 }
 assert.ok(b.calls.filter(c=>c[0]==='status').length<=26)
 assert.deepEqual(b.controls(),[])
})

test('unacknowledged commands are bounded, wait for the final reply, then allow a manual retry',()=>{
 const b=device(false,{playing:false})
 b.send(0,frame(0,{pos:2000}))
 b.join()
 for(let ms=300;ms<=4500;ms+=300){
  b.send(ms,frame(ms,{pos:2000}))
  b.tick(ms)
 }
 assert.deepEqual(b.controls().map(c=>c.type),['play','play','play'])
 assert.equal(b.share.phase,'active')
 b.send(4800,frame(4800,{pos:2000}))
 b.tick(4800)
 assert.equal(b.share.phase,'idle')
 assert.equal(b.share.dismissed,false)
 assert.equal(b.notices.length,1)
 b.send(5100,frame(5100,{pos:2000}));b.tick(5100)
 assert.equal(b.controls().length,3)
 assert.equal(b.calls.at(-1)[0],'close')
 b.share.begin(base+5150)
 assert.equal(b.share.phase,'confirm')
})

test('a track change revokes local control even while remote audio is frozen',()=>{
 const b=device(false)
 b.join()
 b.send(100,null)
 b.local.id='21';b.local.buffering=true
 b.tick(310)
 assert.equal(b.share.phase,'idle')
 assert.equal(b.share.wire.sid,null)
 assert.deepEqual(b.controls(),[])
 b.local.id='924';b.local.buffering=false
 b.send(500);b.tick(760)
 assert.deepEqual(b.controls(),[])
})

test('a long local buffering gap cannot renew the old sharing grant',()=>{
 const a=device(true)
 a.join()
 a.local.buffering=true
 a.tick(300)
 assert.equal(a.share.published,null)
 a.local.buffering=false
 a.tick(6100)
 assert.equal(a.share.phase,'idle')
 assert.equal(a.share.published,undefined)
})
