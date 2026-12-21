// Use the application's two gain buses for independent music, effects and call mix.
const names=['bullet','button','achievement','out_porp','big_spaceship_flying','game_music']
function stop(a){
 if(!a)return
 a.abort.abort()
 for(const voice of a.live)try{voice.stop()}catch{}
 a.live.clear()
}
export function dispose(fx){
 stop(fx.mem.airAudio);fx.mem.airAudio=null;fx.mem.freeze=null
}
function voice(a,id,gain,loop=false){
 const {ctx,out,effects}=a.bus
 const buf=a.buffers[id]
 if(!buf||a.frozen||a.abort.signal.aborted)return false
 try{
  const v=ctx.createBufferSource(),gainNode=ctx.createGain()
  v.buffer=buf;v.loop=loop
  gainNode.gain.value=gain
  v.connect(gainNode);gainNode.connect(loop?out:effects)
  a.live.add(v)
  v.onended=()=>{a.live.delete(v);v.disconnect();gainNode.disconnect()}
  v.start(0,loop?a.offset%buf.duration:0)
  if(loop){a.bgm=v;a.started=ctx.currentTime}
  return true
 }catch{return false}
}
function silence(a,on){
 if(on===a.frozen)return
 a.frozen=on
 if(on){
  if(a.bgm){a.offset+=a.bus.ctx.currentTime-a.started;a.bgm=null}
  for(const v of a.live)try{v.stop()}catch{}
  a.live.clear()
 }
}
export function freezeAudio(m,on){
 m.airFrozen=on
 const a=m.airAudio
 if(a)silence(a,on||!a.playing)
}
export function tune(fx,s){
 const bus=fx.audio,m=fx.mem
 if(!bus?.ctx||!bus.effects||!bus.out)return
 let a=m.airAudio
 if(a?.bus!==bus){
  stop(a)
  a=m.airAudio={bus,live:new Set(),offset:0,frozen:!!m.airFrozen,buffers:{},abort:new AbortController()}
  for(const id of names)fetch('art/air/'+id+'.wav',{signal:a.abort.signal}).then(r=>r.arrayBuffer())
   .then(b=>a.abort.signal.aborted?null:bus.ctx.decodeAudioData(b)).then(b=>{a.buffers[id]=b}).catch(()=>{})
 }
 a.playing=fx.running!==false&&!s.result
 silence(a,!a.playing||!!m.airFrozen)
 if(!a.frozen&&!a.bgm)voice(a,'game_music',.32,true)
}
export function cue(fx,id,backup,volume=.34,debounce=.09){
 const m=fx.mem,last=m.cueTime??={}
 if(fx.now-(last[id]??-1)<debounce)return
 last[id]=fx.now
 if(!m.airAudio||!voice(m.airAudio,id,volume))fx.sound?.(backup)
}
