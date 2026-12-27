import test from 'node:test'
import assert from 'node:assert/strict'
import {packet, parse, CarFollower} from '../web/car-time.js'

const start = 1798000000000
const id = '4500000020000001234'
const other = '99'
const state = (pos=8000, extra={}) => ({id, pos, playing:true, duration:220000, ...extra})
const frame = (t=0, extra={}) => packet(state(8000+t, extra),start+t)
function follower(t=0, extra={}) {
  const f = new CarFollower()
  assert.ok(f.receive(frame(t, extra),start+t))
  return f
}

test('minimal transport, long IDs remain exact, no private metadata or intermediate scrub', () => {
  const event = frame(0,{title:'private', image:'local', account:'private', lyrics:'private', url:'private', other})
  assert.deepEqual(event,{id, pos:8000, duration:220000, playing:true, stamp:start})
  assert.deepEqual(parse(JSON.stringify(event),start+10),event)
  assert.notEqual(parse(event,start),event)
  assert.equal(packet(state(10000,{seeking:true}),start),null)
  assert.equal(frame(0,{buffering:true}),null)
  assert.equal(frame(0,{ended:true}).pos,220000)
  assert.equal(frame(0,{ended:true}).playing,false)
})

test('reject unknown transport keys, malformed IDs, invalid times, stale or future samples', () => {
  for (const val of [null,'0','01',123.5,12345,'-2','3.4','1e2','3\n',' 8','file:55',
                     '9223372036854775808', '１']) {
    assert.equal(frame(0,{id:val}),null)
    assert.equal(parse({...frame(),id:val},start),null)
  }
  for (const raw of [null,[],'{}','{', '{}'.repeat(200), {...frame(),title:'reject'},
                     {...frame(),stamp:NaN}, {...frame(),stamp:start-5001},
                     {...frame(),stamp:start+1001},{...frame(),pos:1.5}, {...frame(),pos:-1},
                     {...frame(),pos:220000}, {...frame(),playing:1}, {...frame(),duration:0}]) {
    assert.equal(parse(raw,start),null)
  }
  assert.equal(packet(state(),undefined),null)
  assert.equal(parse(frame(),undefined),null)
})

test('only a confirmed same-track player receives seek and playback controls', () => {
  const f=follower()
  assert.equal(f.step(null,start),null)
  assert.equal(f.step(state(100,{id:other}),start+250),null)
  assert.equal(f.status,'waiting-track')
  assert.equal(f.step(state(99,{buffering:true}),start+500),null)
  assert.equal(f.step(state(99,{duration:30000}),start+750),null)
  assert.equal(f.status,'unconfirmed-media')
  assert.equal(f.step(state(0,{playing:false}),start+1000),null)
  assert.deepEqual(f.step(state(0,{playing:false}),start+1250),{type:'seek',id,pos:9250})
  assert.equal(f.step(state(0,{playing:false}),start+1500),null)
  assert.deepEqual(f.step(state(9750,{playing:false}),start+1750),{type:'play',id})
  assert.equal(f.step(state(10000),start+2000),null)
  assert.equal(f.status,'synced')
})

test('pause freezes position, scrubs supersede prior command, resume follows local ACK', () => {
  const f = follower()
  f.step(state(),start)
  f.receive(frame(100,{playing:false}),start+120)
  assert.deepEqual(f.step(state(8350),start+350),{type:'pause',id})
  assert.equal(f.step(state(8500),start+600),null)
  f.receive(frame(650,{pos:90000,playing:false}),start+720)
  assert.equal(f.step(state(18000,{seeking:true}),start+720),null)
  f.receive(frame(750,{pos:12000,playing:false}),start+800)
  f.step(state(8500,{playing:false}),start+850)
  assert.deepEqual(f.step(state(8500,{playing:false}),start+1100),{type:'seek',id,pos:12000})
  f.receive(frame(1400,{pos:12000}),start+1420)
  assert.deepEqual(f.step(state(12000,{playing:false}),start+1430),{type:'play',id})
})

test('ignore one-second seek rounding and require distinct samples to correct moving drift', () => {
  const f = follower()
  for (let t=0;t<=750;t+=250) assert.equal(f.step(state(6750+t),start+t),null)
  assert.equal(f.status,'synced')
  assert.equal(f.step(state(6750),start+1000),null)
  assert.equal(f.step(state(7000),start+1250),null)
  assert.equal(f.status,'checking-drift')
  assert.ok(f.receive(frame(1400),start+1410))
  assert.deepEqual(f.step(state(7250),start+1500),{type:'seek',id,pos:9500})
  for(let t=1750;t<5000;t+=250) {
    f.receive(frame(t),start+t)
    assert.equal(f.step(state(7700+t),start+t),null)
  }
  assert.equal(f.status,'synced')
})

test('no song switching on mismatch or reconnection, bounded OS-command retries', () => {
  const f=follower(), g=follower(0,{playing:false})
  let pauses=0
  for (let t=0;t<30000;t+=250) {
    if (!(t%1000) && t) {
      f.receive(frame(t),start+t)
      g.receive(frame(t,{playing:false,pos:8000}),start+t)
    }
    assert.equal(f.step(t%500 ? null : state(8000+t,{id:other}),start+t),null)
    if (g.step(state(8000+t),start+t)?.type==='pause') pauses++
  }
  assert.equal(f.status,'waiting-track')
  assert.equal(pauses,3)
  assert.equal(g.status,'control-limit')
  f.receive(frame(31000,{id:other}),start+31000)
  assert.equal(f.step(null,start+31500),null)
})
test('end clears pending commands and rejects older frames, timeout does not affect local playback', () => {
  const f = follower()
  assert.ok(f.receive(frame(500,{ended:true}),start+570))
  assert.equal(f.receive(frame(490),start+600),false)
  assert.equal(f.step(state(),start+760),null)
  assert.equal(f.status,'ended')
  assert.ok(f.receive(frame(900,{id:other,pos:219900}),start+910))
  assert.equal(f.step(null,start+1250),null)
  assert.equal(f.status,'ended')
  const g = follower()
  assert.equal(g.step(null,start+5500),null)
  assert.equal(g.status,'stale')
  g.stop()
  assert.equal(g.target,null)
  assert.equal(g.status,'idle')
  assert.equal(g.step(state(),start+6500),null)
})

test('a real paused seek stays stationary until resumed, not trapped in repeated seeks', () => {
  const f=follower()
  const paused=state(0,{playing:false})
  f.step(paused,start)
  assert.deepEqual(f.step(paused,start+250),{type:'seek',id,pos:8250})
  assert.deepEqual(f.step(state(8250,{playing:false}),start+1000),{type:'play',id})
})
