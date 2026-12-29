import {Phone} from './calls/phone.js'
import {store} from './platform.js'
const who=location.pathname==='/left'?0:1
// Only log dimensions and exception classes if API calls fail. Do not log
// device identifiers, SDP, media, ICE addresses or arbitrary errors.
function traceMethod(owner,name){
 const original=owner[name]
 if(!original)return
 owner[name]=function(req){
  const onError=e=>console.log('QA '+[name,who,e?.name,e?.constraint].join(','))
  try{
   const result=original.call(this,req)
   result.then(()=>{
    if(name==='applyConstraints'){
     const d=this.getSettings()
     console.log('QA resize '+[who,req?.height?.ideal,req?.frameRate?.ideal,d.width,d.height,d.frameRate])
    }
   },onError)
   return result
  }catch(e){onError(e);throw e}
 }
}
traceMethod(MediaStreamTrack.prototype,'applyConstraints')
traceMethod(RTCRtpSender.prototype,'setParameters')
const room=()=>({code:'six',phase:'lobby',seat:who,players:[{name:'one',online:true},{name:'two',online:true}]})
store('callQuality',window.testQuality==='auto'?0:5)
const link={ws:{bufferedAmount:0},media(){return false},send(t,m){console.log('QA signal',who,m.op);
 if(t==='call')setTimeout(async()=>{
   const p=parent.frames[1-who].phone;
   await p.event(JSON.parse(JSON.stringify(m)))
   if(m.op==='invite')p.action('video')
 },0)
 return true
}}
const p=window.phone=new Phone(link,room,t=>console.log('QA '+t),()=>{})
const t0=performance.now(), v=p.view.remote
const log=window.logs={frames:[],stats:[]}
function rendered(now,m){
 log.frames.push([now,m.width,m.height,m.rtpTimestamp,m.presentedFrames,m.captureTime,m.expectedDisplayTime,m.presentationTime])
 v.requestVideoFrameCallback(rendered)
}
v.requestVideoFrameCallback(rendered)
window.report=async()=>{
 const s=p.s,pc=s?.pc
 if(!pc)return false
 const report=await pc.getStats()
 const quality=v.getVideoPlaybackQuality()
 const data={time:performance.now(),n:log.frames.length,presented:log.frames.at(-1)?.[4],
  played:quality.totalVideoFrames-quality.droppedVideoFrames,drop:quality.droppedVideoFrames}
 for(const v of report.values())if(v.kind==='video'){
   if(v.type==='outbound-rtp')Object.assign(data,{tx:v.framesSent,impl:v.encoderImplementation,why:v.qualityLimitationReason,te:v.totalEncodeTime})
   if(v.type==='inbound-rtp')Object.assign(data,{rx:v.framesDecoded,w:v.frameWidth,h:v.frameHeight,td:v.totalDecodeTime,rendered:v.framesRendered})
   if(v.type==='media-source')Object.assign(data,{src:v.frames,sh:v.height,sourceFPS:v.framesPerSecond})
 }
 const d=s.camera.getSettings()
 if(!log.stats.length){
   console.log('QA settings '+[d.width,d.height,d.frameRate,s.camera.getCapabilities().frameRate?.max,s.motion?.limit,s.motion?.canProbe,s.camera.getCapabilities()?.width?.max,s.camera.getCapabilities()?.height?.max])
 }
 log.stats.push(data);
 return [s.motion?.limit,Math.max(0,Math.round((s.motion?.hdUntil-performance.now())/1000)),s.sendFps,data.why,data.sourceFPS,data.sh,s.quality,d.height,d.frameRate,data.tx,data.h,data.rx,s.asked,data.n,Math.round(log.frames.at(-1)?.[6]-log.frames.at(-1)?.[5])]
}
