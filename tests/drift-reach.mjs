// Exercise the real pointer conversion and movement coalescing with two hands.
// The field is centred, possibly turned clockwise by the WebView.
import assert from 'node:assert/strict'
import game from '../web/games/drift.js'
globalThis.window=globalThis
globalThis.CanvasRenderingContext2D=class {}
const {Session}=await import('../web/runtime.js')
const prefs=new Map()
globalThis.localStorage={getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)}
function rig(w,h,seat){
 Object.assign(globalThis,{innerWidth:w,innerHeight:h})
 const turn=h>w,f=Math.min((turn?h:w)/1280,(turn?w:h)/720)
 const width=f*(turn?720:1280),height=f*(turn?1280:720),left=(w-width)/2,top=(h-height)/2,right=left+width
 const s=game.create(179,4,true),actions=[]
 for(let i=0;i<2;i++)game.input(s,i,{k:'vote',v:1})
 for(let j=0;j<200&&s.phase!=='race';j++)game.step(s,1/30)
 assert.equal(s.phase,'race')
 const p=s.p[seat];p.energy=100
 const r=new Session(game,{phase:'play',seat,round:1},{
   prefs:{},sound:{play(){}},buzz(){},turn:()=>turn,crash(e){throw e},
   act({a}){actions.push(a);game.input(s,seat,a)}
 })
 r.canvas={getBoundingClientRect:()=>({width,height,left,top,right}),setPointerCapture(){}}
 function send(kind,pointerId,x=0,y=0){
   r.view=game.view(s,seat)
   r.pointer({type:kind==='lost'?'lostpointercapture':'pointer'+kind,pointerId,
     clientX:turn?right-f*y:left+f*x,clientY:top+f*(turn?x:y),preventDefault(){}})
 }
 send('down',99,640,400);send('up',99)
 assert.equal(actions.length,0)
 return {r,p,actions,send,m:r.fx.mem,f}
}
for(const [w,h] of [[960,600],[1024,724],[1500,1060],[1060,1500],[1600,1000]])for(const seat of [0,1]){
 prefs.clear()
 const {send,m,p,actions,r,f}=rig(w,h,seat)
 const {k,x,y,driftX,driftY,nitroX,nitroY}=m.deck
 assert((1280-driftX)*f<180&&(x+86*k)*f<200)
 assert(132*k*f>74&&nitroY-100*k>260)
 send('down',1,x-86*k,y)
 send('down',2,driftX,driftY)
 assert.equal(p.turn,-1);assert(p.slide)
 // One hand changes steering while the other swipes from drift to boost.
 r.moveAt=Infinity
 send('move',1,x+86*k,y)
 assert(r.move)
 send('move',2,nitroX,nitroY)
 assert.equal(p.turn,1);assert(p.slide);assert.equal(p.bursts,1)
 assert.equal(actions.at(-2).k,'turn');assert.equal(actions.at(-1).k,'boost')
 send('move',2,nitroX+5,nitroY-5)
 assert.equal(actions.filter(a=>a.k==='boost').length,1)
 send('lost',2);send('cancel',1)
 assert.equal(p.slide,false);assert.equal(actions.at(-1).v,0)
 assert.equal(r.pointers.size,0)
 const n=actions.length
 send('down',3,x,y+132*k);send('move',3,x,10)
 send('down',4,nitroX,nitroY);send('up',4);send('up',3)
 assert.equal(m.gripLevel,0);assert.equal(actions.length,n)
 const again=rig(w,h,seat),d=again.m.deck
 assert.equal(d.y,d.high)
 again.send('down',5,d.x,d.y+132*d.k);again.send('move',5,d.x,721)
 assert.equal(again.m.gripLevel,1)
 again.send('cancel',5)
 assert.equal(again.m.gripLevel,0)
 again.send('down',6,d.driftX,d.driftY)
 assert(again.p.slide)
 again.r.release()
 assert.equal(again.p.slide,false)
}
prefs.clear()
const changing=rig(1200,800,0)
const {x,y,k}=changing.m.deck
changing.send('down',1,x,y+132*k)
Object.assign(globalThis,{innerWidth:852,innerHeight:393})
changing.send('move',1,x,y)
assert.equal(changing.m.grip,null);assert.equal(changing.m.gripLevel,.5)
const phone=rig(852,393,0)
assert.equal(phone.m.deck,undefined)
phone.send('down',1,111,606);phone.send('down',2,957,605);phone.send('move',2,1141,578)
assert.equal(phone.p.turn,-1);assert(phone.p.slide);assert.equal(phone.p.bursts,0)
phone.send('up',2);phone.send('down',3,1141,578);assert.equal(phone.p.bursts,1)
console.log('PASS both seats, tablet steering + simultaneous drift/boost, height preference, cancellation and phone defaults')
