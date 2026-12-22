// Use the fixed simulation clock for both games. Smooth the
// offset between that clock and the arrival clock instead of restarting a
// fresh animation at every packet. No queue and no extrapolation.
export function remoteBlend(fx,time,previous){
 const fallback=fx.alpha??1
 const hz=60
 const n=Math.round(time*hz),before=Math.round(previous*hz)
 const offset=(fx.now-fx.age)*hz-n
 const m=fx.mem
 if(fx.solo||!Number.isFinite(offset+before)||n!==before+1||fx.dt===0||fx.age>.15){
  m.delivery=null
  return fallback
 }
 const d=m.delivery
 if(!d||n<d.tick||n>d.tick+6||Math.abs(offset-d.offset)>6){
  m.delivery={tick:n,offset,cushion:0}
  return fallback
 }
 if(n!==d.tick){
  d.tick=n
  const error=offset-d.offset
  // A 20 ms burst can now span more than one simulation tick.
  // Shift only remote interpolation by at most 3 ms under jitter.
  d.cushion+=.15*(Math.min(.18,Math.max(0,Math.abs(error)-.1)*.8)-d.cushion)
  d.offset+=Math.max(-.1,Math.min(.1,error*.12))
 }
 return Math.max(0,Math.min(1,fx.now*hz-d.offset-n-d.cushion))
}
