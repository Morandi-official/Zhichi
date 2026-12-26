import assert from 'node:assert/strict'
import fs from 'node:fs'
import {StarLink,validCamera,safePreview} from '../web/star-link.js'
let t=1000,seed=177,slow=false
globalThis.performance={now:()=>t}
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
// Use an expendable 40–100 kB baseline JPEG, maximum 1024 pixels per side.
// Transmission is in memory only. No connection to a real room.
assert(process.argv[2], 'Expected a JPEG fixture path')
const jpeg=fs.readFileSync(process.argv[2]).toString('base64')
assert(safePreview(jpeg) && jpeg.length>=50000)
assert(!safePreview(jpeg.slice(10)))
let camera=[2,1,1,1,0,0,0,0,0,0,2,0,-1],events=[],gallery=[],seen=[],sent=0,lost=0,acked=false
assert(validCamera(camera));assert(!validCamera([1,0]));assert(!validCamera(camera.map((n,i)=>i===3?7:n)))
const wire=owner=>data=>{
 const size=JSON.stringify(data).length
 assert(size<10000)
 if(slow&&owner)assert.fail('sent despite backlog')
 sent++
 if(rand()<=.14){lost++;return true}
 events.push([t+rand()*240,data,owner]);return true
}
const make=owner=>new StarLink(owner,{role(){},camera:()=>camera,follow:v=>seen.push(v),append:s=>gallery.push(s),clear:()=>gallery=[],delivered:()=>acked=true},wire(owner),()=>t,()=>slow?30000:0,msg=>assert.equal(msg,'搭档已收到照片预览'))
const owner=make(true),guest=make(false)
const run=ms=>{
 for(let n=0;n<ms;n+=32){
  t+=32
  for(const [at,d,o] of events)if(at<=t)(o?guest:owner).receive(d)
  events=events.filter(x=>x[0]>t)
  owner.pump();guest.pump()
 }
}
try{
 run(1800);owner.publish([jpeg,jpeg]);run(900)
 slow=true;run(1400);slow=false
 camera=[0,0,0,3,.4,.07,0,0,0,0,5,0,4]
 owner.publish(Array(5).fill(jpeg));run(90000)
 assert(acked);assert.deepEqual(gallery,Array(5).fill(jpeg));assert.deepEqual(seen.at(-1),camera)
 owner.publish();run(7000);assert.equal(gallery.length,0)
 console.log('PASS photo batches, new revision, gallery clear, camera sync after backlog, simulated reorder and loss',{sent,lost})
}finally{owner.stop();guest.stop()}
