// Run from the current checkout: node tests/car-latency.mjs ../previous/web
// Loads only local JS. Synthetic room time, no audio, Android or network.
// Measures guest receipt -> command dispatch, NOT end-to-end playback latency.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

if (process.argv.length !== 3) {
  console.error('Usage: node tests/car-latency.mjs <previous-web-directory>')
  process.exit(2)
}

const tick = 70 // Together.update interval in ms
// Sweep every integer arrival phase across a 230 ms poll rounded to room ticks.
const span = Math.ceil(230 / tick) * tick
const sid = 'b'.repeat(32)
function measure(CarShare, received, action) {
  const state = {id:'18', duration:200000, playing:true}
  const calls = []
  let now = 1000
  const sample = (t, change={}) => ({...state, pos:5000+t, stamp:t, ...change})
  const guest = new CarShare({
    sid, host:false, notice(){}, hold(){},
    cmd(op, data) {
      if (op === 'status') return {...state, pos:5000+now}
      if (op === 'control') calls.push({time:now, type:data.type})
      return true
    }
  })
  guest.receive(sid, sample(now), now)
  guest.begin(now)
  guest.confirm(now)
  assert.equal(guest.phase, 'active')
  const change = action === 'pause' ? {playing:false} : {pos:10000+received}
  // A stable local player and a single, isolated host gesture after warm-up.
  // Stop before the controller's 1500 ms retry window.
  for (now += tick; now < received+1300; now += tick) {
    if (now-tick < received && received <= now) {
      guest.receive(sid, sample(received, change), received)
    }
    guest.tick(now)
  }
  assert.deepEqual(calls.map(c => c.type), [action])
  assert.ok(calls[0].time >= received)
  return calls[0].time - received
}

console.log('Synthetic guest scheduling delay (ms), nearest-rank percentiles')
for (const [label, folder] of [['previous', process.argv[2]], ['current', 'web']]) {
  const {CarShare} = await import(pathToFileURL(resolve(folder, 'car-wire.js')).href)
  for (const action of ['pause', 'seek']) {
    const values = Array.from({length:span}, (_,i) => measure(CarShare, 1850+i, action))
    values.sort((a,b) => a-b)
    const percentile = p => values[Math.ceil(p*values.length)-1]
    console.log(label, action, 'n', span, 'p50', percentile(.5), 'p95', percentile(.95), 'max', values.at(-1))
  }
}
