// Use the same relay clock on both devices. Date.now() is only compared to
// a local sample in the same callback, never to another phone's wall clock.
export class RoomTime {
 constructor(){this.reset()}
 reset(){this.offset=null;this.samples=[]}
 probe(sent,received,server){
  const rtt=received-sent;
  if(!Number.isFinite(server)||server<1e12||!(rtt>=0&&rtt<2600))return;
  const value=server-(sent+received)/2;
  this.samples=this.samples.filter(s=>received-s.at<35000).slice(-11);
  this.samples.push({at:received,rtt,value});
  const fastest=[...this.samples].sort((a,b)=>a.rtt-b.rtt).slice(0,3).sort((a,b)=>a.value-b.value);
  this.offset=fastest[fastest.length>>1].value
 }
 at(t){return this.offset===null?null:t+this.offset}
}
const clamp=(a,x,b)=>Math.min(Math.max(x,a),b);
export function hgId(id){
 return typeof id==='string'&&/^hg:[0-9]{1,24}:(?:1001|1004):(?:[0-9]{1,30}|v1_[A-Za-z0-9_-]{1,60})$/.test(id)
}
export function xtId(id){
 return typeof id==='string'&&/^(?:xhs:[0-9a-f]{24}|hg:[0-9]{1,30}:(?:1001|1004):[0-9]{1,30})$/.test(id)
}
export function media(d){
 return !!d&&typeof d.id==='string'&&((xtId(d.id)||hgId(d.id))?!d.live&&!d.cached&&d.bvid===''&&d.room===0&&d.aid===0&&d.cid===0&&d.ep===0:/^(?:vod:(?:av\d{1,16}|BV[0-9a-zA-Z]{10}):\d{1,16}:\d{1,16}|live:\d{1,10})$/.test(d.id))&&
  ['room','aid','cid','ep','ms'].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0)&&typeof d.bvid==='string'&&d.bvid.length<=12&&
  d.ms<=2678400000&&typeof d.speed==='number'&&d.speed>=.125&&d.speed<=5&&
  ['play','running','ready','live'].every(k=>typeof d[k]==='boolean')
}
// A live stream may have no program time at all. Two clients can use
// different CDN windows even for the same room, so never seek by position.
function liveTime(p,now){
 if(!p.live||!Number.isSafeInteger(p.epoch)||p.epoch<=1500000000000||p.epoch>=4102444800000||!Number.isFinite(p.at))return null;
 return p.epoch+(p.running?p.speed*clamp(0,now-p.at,2000):0)
}
export function project(p,now){
 if(!p||p.live)return 0;
 const elapsed=p.running?clamp(0,now-p.at,2000):0;
 const duration=p.duration>0?p.duration:2678400000;
 return Math.round(clamp(0,p.ms+p.speed*elapsed,duration))
}
// Only the guest adjusts playback. Don't continually seek to nearby GOPs
// during network jitter. Apply explicit scrubs and paused changes immediately.
export class Follower {
 constructor(){this.reset()}
 reset(){this.lastSeek=-Infinity;this.lastFix=-Infinity;this.correcting=false;this.ref=null;this.jump=true;this.recovered=false;this.drift=null;this.skew=null}
 receive(data,now,serverNow,estimated){
  if(!media(data))return false;
  const external=serverNow!==null&&Number.isFinite(data.when)?serverNow-data.when:estimated;
  if(external>2400||external< -2100)return false;
  const at=now-clamp(0,external,1900),prev=this.ref;
  if(prev?.id!==data.id)this.reset();
  // Two deliberate scrubs while paused can be much closer than the
  // running-player discontinuity threshold. Do not debounce the second.
  else if(!data.live&&Math.abs(project(prev,at)-data.ms)>
   (!prev.play&&!data.play&&prev.ready&&data.ready?64:380)){
   this.jump=true;this.lastSeek=-Infinity
  }
  this.ref={...data,at,received:now};return true
 }
 adjust(local,now){
  const ref=this.ref;
  if(!ref||!media(local)||ref.id!==local.id||now-ref.received>2300)return null;
  if(!local.ready){this.recovered=true;this.skew=null;return null}
  const play=ref.play&&(ref.live||ref.ready&&ref.running),target=project(ref,now);
  const diff=target-local.ms,gap=Math.abs(diff);
  this.drift=ref.live?null:diff;
  let speed=ref.speed,ms=-1;
  if(ref.live){
   this.skew=null;
   const a=liveTime(ref,now),b=liveTime(local,now);
   speed=1;
   this.correcting=false;
   if(play&&ref.ready&&ref.running&&local.running&&a!==null&&b!==null&&Math.abs(a-b)<=30000){
    this.drift=a-b;
    // Leave enough headroom to avoid turning catch-up into a rebuffer.
    const threshold=Math.abs(local.speed-1)>.01?80:160;
    if(this.drift < -threshold)speed=.97;
    else if(this.drift>threshold&&Number.isFinite(local.reserve)&&local.reserve>=2400)speed=1.04
   }
  }else{
   // Only tighten the loop when both players positively identify an
   // offline copy of this exact part. Live and mixed sessions stay conservative.
   const localPair=ref.cached===true&&local.cached===true;
   // A persistent same-direction slip on two healthy players is not a
   // scrub. Allow ordinary speed trim first. Only realign if it still
   // exceeds the budget on fresh samples, with a long seek cooldown.
   if(this.jump||this.recovered||!play||!local.running||gap<200)this.skew=null;
   else if(!this.skew||this.skew.sign!==Math.sign(diff)||now-this.skew.at>1600)
    this.skew={at:now,sign:Math.sign(diff)};
   const persistent=this.skew&&now-this.skew.at>=(localPair?230:345)&&now-this.lastSeek>=3400;
   const threshold=persistent?(localPair?210:245):localPair?(!play?45:this.jump?90:this.recovered?155:360)
                            :(!play?64:this.jump?125:this.recovered?260:575);
   if(gap>threshold&&now-this.lastSeek>(play?(localPair?850:1450):420)){
    ms=target;this.lastSeek=now;this.correcting=false;this.skew=null
   }else if(play&&ref.running&&now-this.lastSeek>(localPair?250:600)){
    // A seek completes a few decoded frames after the command. Correct
    // that residual with a brief speed trim instead of chasing another
    // keyframe. Leave ordinary playback thresholds alone during jitter.
    const settling=now-this.lastSeek<3000&&local.running;
    const enter=localPair?(settling?40:75):(settling?65:110);
    const leave=localPair?28:45;
    this.correcting=gap>(this.correcting?leave:enter);
    const trim=gap>195 ? .055 : settling&&localPair ? .045 : .032;
    if(this.correcting)speed=clamp(.125,ref.speed+Math.sign(diff)*trim,5)
   }else this.correcting=false;
   this.jump=false;this.recovered=false
  }
  if(ms===-1&&play===local.play&&(Math.abs(local.speed-speed)<.009||now-this.lastFix<250))return null;
  this.lastFix=now;
  return {id:local.id,ms,play,speed}
 }
}
export function publish(last,d,now){
 if(!last||last.id!==d.id||last.running!==d.running||last.ready!==d.ready||last.play!==d.play||
    last.speed!==d.speed||last.cached!==d.cached||now-last.at>=590)return true;
 if(!d.live)return Math.abs(project(last,now)-d.ms)>(!d.play&&d.ready?64:150);
 // Live positions are always zero. Detect a program-clock discontinuity
 // without waiting for the periodic heartbeat or seeking into a CDN window.
 const a=liveTime(last,now),b=liveTime({...d,at:now},now);
 return a===null||b===null?a!==b:Math.abs(a-b)>260
}
