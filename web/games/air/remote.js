// Both server simulations advance exactly 30 ticks a second. Smooth the
// offset between that clock and the arrival clock instead of restarting a
// fresh 33 ms animation at every packet. No queue and no extrapolation.
export function remoteBlend(fx,time,previous){
 const fallback=fx.alpha??1
 const n=Math.round(time*30),before=Math.round(previous*30)
 const offset=(fx.now-fx.age)*30-n
 const m=fx.mem
 if(fx.solo||!Number.isFinite(offset+before)||n!==before+1||fx.dt===0||fx.age>.15){
  m.delivery=null
  return fallback
 }
 const d=m.delivery
 if(!d||n<d.tick||n>d.tick+3||Math.abs(offset-d.offset)>3){
  m.delivery={tick:n,offset}
  return fallback
 }
 if(n!==d.tick){
  d.tick=n
  d.offset+=Math.max(-.1,Math.min(.1,(offset-d.offset)*.12))
 }
 return Math.max(0,Math.min(1,fx.now*30-d.offset-n))
}
