// WebRTC may be sending 15 frames/sec while the selected track and the
// encoder cap both say 30. Base auto quality on complete outbound windows,
// skipping changes of SSRC, camera, game or quality setting. A user-selected
// tier is never overridden by this controller.
export function paceCamera(s,out,now,risk){
 const active=!s.tier&&!s.relay&&s.camera&&!s.hot&&!s.changing&&!s.resizing;
 const key=out?.ssrc??out?.id;
 if(!active||!out||out.active===false||s.camera.muted||s.camera.enabled===false){
  if(!s.resizing)s.cadence=null;
  return
 }
 let p=s.cadence;
 if(!p||p.camera!==s.camera||p.game!==s.playing||p.key!==key)
  p=s.cadence={camera:s.camera,key,game:s.playing,cap:4,slow:0,clean:0,probe:0};
 const frames=out.framesSent??out.framesEncoded;
 const prev=p.frames,span=now-p.t;
 p.t=now;p.frames=frames;
 if(!(span>=700&&span<=4500)||p.quality!==s.quality||frames<prev){
  p.quality=s.quality;p.slow=p.clean=0;return
 }
 const fps=Number.isFinite(frames-prev)?1000*(frames-prev)/span:out.framesPerSecond;
 if(!Number.isFinite(fps)||fps<=0||fps>90){p.slow=p.clean=0;return}
 const constrained=['cpu','bandwidth'].includes(out.qualityLimitationReason);
 const outputHeight=Math.min(out.frameWidth||Infinity,out.frameHeight||Infinity);
 const over=out.qualityLimitationReason==='cpu'||outputHeight>720||constrained;
 // Prefer one smaller encode to sustained low cadence. Do not repeatedly
 // shrink a low-light source, and never chase short keyframe interruptions.
 if(s.quality===4&&over&&fps<23){
  if(++p.slow>=3){
   p.cap=3;p.probe=now+30000;p.slow=0
  }
 }else p.slow=0;
 if(!risk&&!constrained&&fps>=27)p.clean++;else p.clean=0;
 if(p.cap===3&&p.clean>=8&&now>=p.probe&&s.quality===3){
  p.cap=4;p.clean=0
 }
}
export function reduced(s){
 const p=s.cadence;
 return !s.tier&&!s.relay&&p?.cap===3&&p.camera===s.camera&&p.game===s.playing
}
