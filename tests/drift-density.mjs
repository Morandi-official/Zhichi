// Deterministic layout policy checks, without a device or frame benchmark.
import assert from 'node:assert/strict'
globalThis.window=globalThis
globalThis.CanvasRenderingContext2D=class{}
const {Session}=await import('../web/runtime.js')
const targets=[
 [1500,1060,2,3008,1692],
 [1060,1500,2,3008,1692],
 [924,426.66,3,2288,1287],
 [852,393,3,2096,1179],
 [1920,1080,2,3200,1800],
 [852,393,1,1280,720]
]
function check(w,h,d,quality,game='drift'){
 Object.assign(globalThis,{innerWidth:w,innerHeight:h,devicePixelRatio:d})
 const x={W:1280,H:720,g:{id:game},opt:{prefs:{quality}},canvas:{},
   ctx:{setTransform(...args){x.matrix=args}}}
 Session.prototype.resolveQuality.call(x,1)
 return x
}
for(const [w,h,d,W,H] of targets){
 const x=check(w,h,d,'auto')
 assert.deepEqual([x.canvas.width,x.canvas.height],[W,H])
 assert.deepEqual(x.matrix,[W/1280,0,0,H/720,0,0])
 assert.equal(check(w,h,d,'low').canvas.width,1280)
 assert(check(w,h,d,'high').canvas.width>=1920)
}
const x=check(1500,1060,2,'auto')
x.jank=30
Session.prototype.resolveQuality.call(x,5000,.05)
assert(x.scale>1.5&&x.scale<2)
x.smooth=190
Session.prototype.resolveQuality.call(x,20000,.02)
assert.equal(x.canvas.width,2688)
Object.assign(globalThis,{innerWidth:800,innerHeight:400})
Session.prototype.resolveQuality.call(x,20100)
assert.equal(x.canvas.height,801)
assert.equal(check(1500,1060,2,'auto','air').scale,1.25)
assert.equal(check(1500,1060,2,'auto','ice').scale,1100/720)
console.log('PASS drift density, rotation, tier limits, step-down and recovery')
