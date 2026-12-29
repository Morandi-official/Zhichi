// Media relay for peers behind incompatible NATs. Every packet is bound to
// the accepted two-seat invitation by the server and by the receiving client.
// Header C, kind, session[8], sequence[4], width/rate[2], height/samples[2].
import {onPictureLoss} from '../video-lane.js';
import {fastModes} from './rate.js';
import {VoiceBuffer,VoiceCapture} from './audio-worklet.js';
import {cameraPlan,encoderConfig,hardware,codecFromSps,CameraFrames,FrameMeter} from './hardware.js';
const AVC='avc1.420028',VP='vp8',MAX=98304,HEADER=18;
export const profiles=[
 {height:180,fps:12,rate:170000},
 {height:360,fps:20,rate:450000},
 {height:540,fps:24,rate:880000},
 {height:720,fps:30,rate:1680000},
 {height:1080,fps:30,rate:3250000}
];
export function capabilities(){
 return {
  vp:!!(globalThis.VideoDecoder&&globalThis.EncodedVideoChunk),
  wide:true,fhd:true,camAvc:!!(globalThis.VideoDecoder&&globalThis.EncodedVideoChunk),
  opus:!!(globalThis.AudioDecoder&&globalThis.EncodedAudioChunk)
 }
}
function fits(w,h,full){
 const edge=full?1920:1280,short=full?1080:720;
 return w>0&&h>0&&w<=edge&&h<=edge&&w*h<=edge*short
}
// The stream remains full resolution. Match the backing store to the small
// call overlay, including device pixel ratio, only while it is collapsed.
function cameraSize(w,h,mini){
 if(!mini)return [w,h];
 const size=Math.max(320,Math.min(800,224*(globalThis.devicePixelRatio||1)));
 const s=Math.min(1,size/Math.max(w,h));
 return [Math.round(w*s),Math.round(h*s)]
}
function annexB(data,key){
 let cfg=false,pps=false;
 for(let i=2;i<data.length-1&&i<8192;i++){
  if(data[i]!==1||data[i-1]||data[i-2])continue;
  const nal=data[i+1]&31;
  if(nal===7)cfg=true;
  if(nal===8)pps=true;
  if(nal===5)return !!(key&&cfg&&pps);
  if(nal===1)return !key
 }
 return false
}
// Per-call, bounded caches. Mode changes can bounce between two sizes
// when the same device is also sharing the BT surface.
function remember(cache,key,value){
 if(cache.size>=10&&!cache.has(key))cache.delete(cache.keys().next().value);
 cache.set(key,value)
}
function safeClose(o){try{o?.close()}catch{}}
// A low-pass polyphase resampler for native 44.1/48 kHz WebViews,
// legacy 16 kHz peers and PCM fallback. Preserve filter history across
// 20 ms frames. A 48 kHz Opus call takes the unmodified fast path.
export class VoiceConverter{
 convert(pcm,from,to){
  if(from===to){this.history=null;return pcm}
  const phases=48,taps=48;
  if(!this.history||from!==this.from||to!==this.to){
   this.from=from;this.to=to;
   this.history=new Float32Array(taps);
   this.kernel=new Float32Array(phases*taps);
   const cutoff=.84*Math.min(1,to/from);
   for(let p=0;p<phases;p++){
    let sum=0;
    for(let i=0;i<taps;i++){
     const x=Math.PI*(i-taps/2+p/phases);
     const sinc=x===0?cutoff:Math.sin(x*cutoff)/x;
     const w=.5-.5*Math.cos(2*Math.PI*i/taps);
     sum+=this.kernel[p*taps+i]=sinc*w
    }
    for(let i=0;i<taps;i++)this.kernel[p*taps+i]/=sum
   }
  }
  const count=Math.round(pcm.length*to/from),out=new Float32Array(count);
  for(let k=0;k<count;k++){
   const pos=k*pcm.length/count,start=Math.floor(pos);
   const offset=Math.floor((pos-start)*phases)*taps;
   let a=0;
   for(let i=0;i<taps;i++){
    const j=start-i;
    a+=this.kernel[offset+i]*(j<0?this.history[taps+j]:pcm[j])
   }
   out[k]=a
  }
  if(pcm.length>=taps)this.history.set(pcm.subarray(-taps));
  else{this.history.copyWithin(0,pcm.length);this.history.set(pcm,taps-pcm.length)}
  return out
 }
}

export class CallRelay{
 constructor(opts){
  this.o=opts;
  this.key=Uint8Array.from(opts.id.match(/../g),s=>parseInt(s,16));
  this.seq=0;this.audio=0;this.time=0;this.due=0;this.nextKey=0;this.last=0;this.need=true;
  this.blockDeltas=true;this.slowUntil=0;this.jobs=[];
  // The lane's rejection receipt arrives before the far end can request
  // repair. Never restart a newer key chain or chase an old camera.
  this.rejected=seq=>{
   if(this.done||this.blockDeltas||!this.o.camera()||seq<this.sentKey)return;
   const now=performance.now();
   if(now-this.lastRejection<1000)this.lost();
   else {this.blockDeltas=true;this.nextKey=0}
   this.lastRejection=now
  };
  this.paths=new Map();this.failedDecoders=new Map();this.decodeJobs=[];
  this.sheet=document.createElement('canvas');
  this.g=this.sheet.getContext('2d',{alpha:false});
  this.paint=opts.remote.getContext('2d',{alpha:false,desynchronized:true});
  this.tx=new FrameMeter();this.rx=new FrameMeter();
  this.capture=new CameraFrames((now,f)=>this.draw(now,f),true);
  this.up=new VoiceConverter();this.down=new VoiceConverter();this.started=false;
 }
 start(){
  if(this.started||this.done)return;
  this.started=true;
  this.record().catch(()=>{if(!this.done)this.o.fail('audio')});
  this.source(this.o.local.srcObject?.getVideoTracks?.()[0]);
  // A stuck track reader or a preview which stops presenting must not
  // stall the call. Most frames take neither a timer nor a video readback.
  this.live=setInterval(()=>{
   const t=performance.now();
   if(!this.capture.active(t)&&(!this.lastFrame||t-this.lastFrame>120))this.draw(t)
   this.checkDecode(t)
  },this.o.local.requestVideoFrameCallback?50:16)
 }
 checkDecode(t){
  const since=this.recoveryAt??this.decodeAt;
  if(this.vd&&since!=null&&t-since>800){
   // A codec may keep consuming frames after being preempted without
   // reporting an error. Also guard the second, automatic attempt.
   const spec=this.rxCodec+'-'+this.decodeWidth+'x'+this.decodeHeight;
   const full=!fits(this.decodeWidth,this.decodeHeight,false);
   this.resetPicture(true);
   if(this.hwDecode){
    remember(this.failedDecoders,spec,t+30000);this.missing()
   }else if(this.decodedSpec===spec){
    // An output-proven mode can miss its watchdog when the WebView is
    // suspended. Request a fresh reference before revoking this codec
    // for the peer. Explicit decoder errors are handled separately.
    this.decodedSpec=null;this.missing()
   }else if(!full&&!this.decodeAvc){
    // Consecutive busy callbacks can occur throughout the same heavy
    // game. They are not an unsupported codec. The publisher controls
    // bounded backoff; never auto-open a decoder or accept a stale delta.
    this.waitVP=t+4000;
    this.o.fail('vpBusy')
   }else this.rejectMode(this.decodeAvc,full)
  }
 }
 suspendVP(){
  const now=performance.now();
  if(this.done||this.noVP||!this.o.cap.vp||now<this.peerWait)return;
  // A repeated hint cannot extend an active hold. Probe with a fresh
  // 360p key after 5/10/20/30 s and reset after a minute without trouble.
  this.peerDelay=now-this.peerWait<60000?Math.min(30000,this.peerDelay*2):5000;
  this.peerWait=now+this.peerDelay;
  this.resetVideo()
 }
 rejectMode(avc,full){
  const retry=performance.now()+1800;
  // Preserve functional 720p hardware if only FHD was rejected.
  if(full){this.noFullDecode=true;this.retryFullAt=retry;this.o.fail('fhd')}
  else if(avc){this.noAvcDecode=true;this.retryAvcAt=retry;this.o.fail('avc')}
  else{this.noVD=true;this.retryVideoAt=retry;this.o.fail('vp')}
 }
 source(track){
  this.path=null;this.paths.clear();this.timeoutAt=0;this.avoidFullUntil=0;
  this.coolUntil=this.retryEncoderAt=this.retryCount=0;
  this.capture.attach(track);
  this.sampled=this.capturePTS=undefined;this.lastFrame=0;
  const v=this.o.local;
  if(this.callback!=null)v.cancelVideoFrameCallback?.(this.callback);
  this.callback=null;
  if(!track||this.done)return;
  const next=(_,meta)=>{
   if(this.done||v.srcObject?.getVideoTracks?.()[0]!==track)return;
   const t=performance.now();
   if(!this.capture.active(t)){
    this.lastFrame=t;
    this.draw(t,null,meta?.mediaTime)
   }
   if(!this.done)this.callback=v.requestVideoFrameCallback(next)
  };
  if(v.requestVideoFrameCallback)this.callback=v.requestVideoFrameCallback(next)
 }
 summary(){
  return [this.o.camera()&&this.tx.read('发'),this.o.cap.video&&this.rx.read('收'),this.o.camera()&&this.perf?.captureSummary?.()].filter(Boolean).join('\n')
 }
 // Cache successful and rejected configurations for this resolution. A
 // device losing its second codec during BT launch can retry after the
 // competing session ends. Ignore completions from an obsolete camera.
 select(w,h,p,now,keep=false){
  const avc=!!this.o.cap.camAvc&&!this.noAvc;
  if(!globalThis.VideoEncoder.isConfigSupported)return encoderConfig(this.avc?AVC:VP,w,h,p,!!this.avc);
  let path=this.path;
  if(!path||path.w!==w||path.h!==h||path.p!==p||path.avc!==avc){
   const key=w+'x'+h+'-'+p.height+'-'+p.fps+'-'+avc;
   path=this.path=this.paths.get(key);
   if(!path){
    path=this.path={w,h,p,avc,at:now,plans:null,index:0};
    remember(this.paths,key,path);
    cameraPlan(w,h,p,avc).then(plans=>{
     if(this.done||this.paths.get(key)!==path)return;
     path.plans=plans;
     if(this.path===path&&this.ve&&this.txPath===path&&plans[0].hardwareAcceleration)this.resetVideo()
    }).catch(()=>{})
   }
  }
  if(!path.plans){
   if(now-path.at<(keep?1200:200))return null;
   return encoderConfig(VP,w,h,p,false)
  }
  if(now>=path.retryAt&&!this.o.playing?.()&&this.o.queued()<8192){
   path.index=0;path.retryAt=undefined;this.resetVideo()
  }
  return path.plans[path.index]
 }
 out(kind,size,x,y){
  if(this.done||size+HEADER>MAX)return null;
  const bytes=new Uint8Array(size+HEADER),v=new DataView(bytes.buffer);
  bytes.set([67,kind]);bytes.set(this.key,2);
  v.setUint32(10,kind===2||kind===5?++this.audio:++this.seq);
  v.setUint16(14,x);v.setUint16(16,y);
  return bytes
 }
 async record(){
  const c=this.o.ctx;
  this.mic=c.createMediaStreamSource(new MediaStream([this.o.mic]));
  if(c.audioWorklet&&globalThis.AudioWorkletNode){
   try{
    await c.audioWorklet.addModule('calls/audio-worklet.js');
    if(this.done)return;
    const processor=this.processor=new AudioWorkletNode(c,'duo-voice',{
     numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit'
    });
    processor.port.onmessage=({data})=>{
     if(this.processor!==processor||this.done||!this.o.mic.enabled)return;
     const age=c.currentTime-data.at;
     if(age<.14)this.speech(data.pcm,c.sampleRate);
     // A queue this stale is a local scheduling problem, not link loss.
     // Discard the audio as before. Keep only a short-lived timestamp.
     else if(age>=.7)this.voiceBusyUntil=performance.now()+240
    };
    processor.onprocessorerror=()=>{
     if(this.processor!==processor||this.done)return;
     this.detach();
     try{this.compatibility()}catch{this.o.fail('audio')}
    };
    this.mic.connect(processor);processor.connect(this.o.output);return
   }catch{
    if(this.done)return;
    this.detach()
   }
  }
  this.compatibility()
 }
 compatibility(){
  const c=this.o.ctx;
  this.sink=new VoiceBuffer(c.sampleRate);
  const input=new VoiceCapture(c.sampleRate,packet=>{
   if(!this.done&&this.o.mic.enabled)this.speech(packet,c.sampleRate)
  });
  const processor=this.processor=c.createScriptProcessor(1024,1,1);
  processor.onaudioprocess=e=>{
   if(this.done)return;
   input.take(e.inputBuffer.getChannelData(0));
   this.sink.render(e.outputBuffer.getChannelData(0))
  };
  this.mic.connect(processor);processor.connect(this.o.output)
 }
 detach(){
  const processor=this.processor;
  if(processor?.port){
   processor.onprocessorerror=processor.port.onmessage=null;
   processor.port.postMessage(null);
   processor.port.close()
  }else if(processor)processor.onaudioprocess=null;
  this.mic?.disconnect();processor?.disconnect();
  this.processor=this.sink=null
 }
 speech(samples,sourceRate=16000){
  if((this.o.voiceQueue?.()??this.o.queued())>(this.o.playing?.()?46000:220*1024))return;
  if(!this.noOpus&&this.o.cap.opus&&globalThis.AudioEncoder&&globalThis.AudioData){
   let frame;
   try{
    const hz=this.o.cap.wide?48000:16000;
    if(!this.ae){
     this.ae=new AudioEncoder({output:chunk=>{
      if(this.done||!this.o.mic.enabled||this.noOpus||!this.o.cap.opus)return;
      const data=this.out(5,chunk.byteLength,hz,hz/50);
      if(data){chunk.copyTo(data.subarray(HEADER));this.o.send(data)}
     },error:()=>{this.noOpus=true}});
     this.ae.configure({codec:'opus',sampleRate:hz,numberOfChannels:1,bitrate:hz===48000?40000:26000})
    }
    if(this.ae.encodeQueueSize>5)return;
    const pcm=this.up.convert(samples,sourceRate,hz);
    frame=new AudioData({format:'f32',numberOfFrames:pcm.length,numberOfChannels:1,sampleRate:hz,timestamp:this.time,data:pcm});
    this.time+=20000;this.ae.encode(frame);
    return
   }catch{this.noOpus=true}finally{frame?.close()}
  }
  const hz=this.o.cap.wide?24000:16000;
  const pcm=this.up.convert(samples,sourceRate,hz);
  const data=this.out(2,pcm.byteLength/2,hz,pcm.length);
  if(!data)return;
  const view=new DataView(data.buffer);
  for(let i=0;i<pcm.length;i++)view.setInt16(HEADER+i*2,Math.max(-32767,Math.min(32767,pcm[i]*32767)),true);
  this.o.send(data)
 }
 // A camera switch, a lost reference and a bitrate change have different
 // lifetimes. Don't restart the encoder just to request an intra frame.
 resetVideo(){
  const ve=this.ve;
  if(this.wait?.retry!=null)clearTimeout(this.wait.retry);
  this.ve=null;this.wait=null;this.upgrade=null;this.jobs.length=0;
  this.busyAt=undefined;
  this.nextKey=0;this.due=0;this.capturePTS=undefined;this.blockDeltas=true;
  safeClose(ve)
 }
 requestKey(){
  const now=performance.now();
  if(this.done||!this.o.camera()||this.noVP||!this.o.cap.vp||now<this.forceAt)return;
  this.forceAt=now+(now-this.lastForced<1200?500:180);this.lastForced=now;this.nextKey=0
 }
 pressure(now){
  // A single burst (e.g. a game key frame) doesn't need a profile change.
  const game=this.o.playing?.();
  if(now-this.windowAt>1000||this.windowAt==null){this.windowAt=now;this.stalls=0}
  if(++this.stalls>=(game?2:4)){
   this.slowUntil=now+(game?2800:1400);
   this.stalls=0;this.windowAt=now
  }
 }
 lost(){
  const now=performance.now();
  this.pressure(now);
  // Give a dropped key one quick retry after the queue drains.
  this.due=Math.max(this.due,now+(now-this.retryLost<1000?300:65));
  this.capturePTS=undefined;this.retryLost=now;
  this.blockDeltas=true;this.nextKey=0
 }
 get videoHD(){
  return !!(this.o.cap.vp&&!this.noVP&&globalThis.VideoEncoder&&globalThis.VideoFrame)
 }
 get fullHD(){
  return this.videoHD&&this.o.cap.fhd===true&&!this.noFHD
 }
 disableAvc(){
  this.avc=false;this.noAvc=true;this.path=null;this.resetVideo()
 }
 videoError(full){
  const path=this.txPath;
  if(this.txConfig?.hardwareAcceleration&&path?.plans&&path.index+1<path.plans.length){
   path.index++;path.failures=(path.failures||0)+1;
   if(path.failures<=2)path.retryAt=performance.now()+24000;
   this.resetVideo();return
  }
  if(path?.p?.fps===60){
   this.fastOff=performance.now()+5000;this.o.rejectFast?.();this.resetVideo();return
  }
  if(this.avc)return this.disableAvc();
  // Some devices expose VP8 only up to 720p. Preserve the working
  // hardware path on failure instead of jumping straight to JPEGs.
  if(full)this.noFHD=true;
  else this.noVP=true;
  this.resetVideo()
 }
 // A game picture and a camera picture may finish in the same event-loop
 // turn. Keep at most one already-compressed camera packet for one short
 // drain interval. This never holds audio, game input or a second picture.
 sendPicture(ve,data,key,config,at){
  const playing=this.o.playing?.(),queued=this.o.queued();
  if(queued>(playing?8200:124*1024)){
   if(!playing||queued>32768||this.jobs.length||this.o.pressured?.())return this.lost();
   const until=performance.now()+16;
   const job=this.wait={};
   const again=()=>{
    if(this.done||this.wait!==job||ve!==this.ve)return;
    const pending=this.o.queued(),now=performance.now();
    if(now<until-4&&pending>8200&&pending<=32768&&!this.o.pressured?.()){
     job.retry=setTimeout(again,5);return
    }
    this.wait=null;
    if(!this.o.camera()||!this.o.cap.vp||now>until||pending>8200)return this.lost();
    this.writePicture(data,key,config,at)
   };
   job.retry=setTimeout(again,5);
   return
  }
  this.writePicture(data,key,config,at)
 }
 writePicture(data,key,config,at){
  // A queued delta can outlive the rejection of its reference frame.
  if(!key&&this.blockDeltas)return;
  const seq=new DataView(data.buffer,data.byteOffset,HEADER).getUint32(10);
  onPictureLoss(data,seq,this.rejected);
  if(!this.o.send(data))return this.lost();
  this.fastSent=(this.fastSent||0)+1;
  this.busyAt=undefined;
  const {width:w,height:h,hardwareAcceleration:hw}=config;
  const avc=config.codec!==VP;
  this.perf?.sent(w,h,avc?1:2,hw,data.length-HEADER,at);
  this.tx.add(w,h,(avc?'H.264':'VP8')+(hw?' 优先硬编':' 自动'));
  if(key){this.sentKey=seq;this.largeAt=null;this.blockDeltas=false}
 }
 draw(now,source,mediaTime){
  const v=this.o.local;
  if(this.done||!this.o.camera())return;
  const measure=this.perf?.capture;
  if(source||mediaTime!=null)measure?.input(now,source?'相机':'预览');
  // Android WebView can leave a main-thread JPEG queued for an idle
  // slice for several seconds behind a native activity. Detach one such
  // request and ignore its eventual completion. Never cancel a codec job.
  if(this.wait?.jpegAt!=null&&now-this.wait.jpegAt>=230){
   this.lateJpeg=this.wait;this.wait=null;
   this.jpegUntil=now+4000
  }
  if(this.wait){measure?.skip('busy');return}
  // A busy UI thread may deliver one camera callback 16 ms late and
  // the next on time. Pace by the sensor timeline instead of mistaking
  // that pair for a 60 Hz source. A camera change, discontinuity or
  // explicit backoff falls back to the local deadline. Never replay a
  // backlog or feed two pictures into the encoder in the same burst.
  const pts=source?source.timestamp/1000:mediaTime*1000;
  const elapsed=now-this.captureAt,delta=pts-this.capturePTS;
  const timed=this.ve&&delta>0&&delta<250&&Math.abs(elapsed-delta)<75;
  if(timed?(elapsed<9||pts+3<this.captureDue):now+(source&&this.plan?.fps===30?8:2)<this.due){
   measure?.skip('pace');return
  }
  const vw=source?.displayWidth||v.videoWidth,vh=source?.displayHeight||v.videoHeight;
  if(!vw||!vh)return;
  const media=source?source.timestamp:(mediaTime??v.currentTime);
  if(media>0&&media===this.sampled&&now<this.nextKey)return;
  // Nothing was encoded yet. Skipping this camera capture does not break
  // the reference chain or warrant another large key frame.
  const playing=this.o.playing?.();
  const queued=this.o.queued();
  // One already-configured hardware encode may overlap an isolated
  // game write. The transport still rechecks the queue before sending
  // (sendPicture), so controller events and speech never wait on this.
  const overlapWrite=playing&&queued>5200&&queued<=16384&&this.txConfig?.hardwareAcceleration&&
   this.ve&&!this.jobs.length&&!this.ve.encodeQueueSize&&!this.blockDeltas&&
   !this.o.pressured?.()&&this.busyAt==null;
  if(queued>(playing?5200:32768)&&!overlapWrite){
   // Skip this sensor frame on an isolated game burst. A 70 ms backoff
   // would also discard the next two healthy 30 Hz camera frames.
   const burst=playing&&queued<=32768&&!this.o.pressured?.()&&this.busyAt==null;
   this.busyAt??=now;
   if(!burst)this.pressure(now);
   measure?.skip('queue');
   this.capturePTS=undefined;this.due=now+(burst?12:70);return
  }
  this.busyAt=overlapWrite?now:undefined;
  const vp=!(now<this.peerWait)&&!this.noVP&&this.o.cap.vp&&globalThis.VideoEncoder&&globalThis.VideoFrame&&!(now<this.retryEncoderAt);
  // Normal JPEG stays asynchronous and full tier. A tiny synchronous
  // encode is a last resort for a proven stall, never a codec replacement.
  const small=!vp&&(!!this.lateJpeg||now<this.jpegUntil);
  if(small&&now<this.jpegRest)return;
  if(small&&(document.hidden||document.hasFocus?.()===false))this.jpegUntil=now+4000;
  const short=Math.min(vw,vh);
  const q=now<this.coolUntil||now<this.peerWait+3500?Math.min(this.o.quality(),1):this.o.quality();
  let p=profiles[q===4&&this.fullHD&&short>=1080&&!(now<this.avoidFullUntil)?4:Math.min(3,q)];
  if(vp&&p.height>=720&&this.o.fast?.()&&VideoEncoder.isConfigSupported&&!(now<this.fastOff))
   p=fastModes[p.height];
  // Both ends recover on nearly identical timer ticks. Offset only the
  // answerer's upward change, so each device need not start a new encoder
  // and decoder at once. Continue sending live frames at the working size.
  if(this.o.stagger&&this.ve&&!playing&&p.height>this.plan.height){
   if(this.upgrade!==p){this.upgrade=p;this.changeAt=now+320}
   if(now<this.changeAt)p=this.plan
  }else this.upgrade=null;
  const factor=small?Math.min(1,p.height/short,360/short,640/Math.max(vw,vh)):
   Math.min(1,p.height/short,(p.height===1080?1920:1280)/Math.max(vw,vh));
  let w=Math.max(2,Math.floor(vw*factor/2)*2),h=Math.max(2,Math.floor(vh*factor/2)*2);
  // Probe a higher mode without interrupting the existing stream. Only
  // reuse the old encoder on a genuine promotion with matching aspect.
  // Never prolong a downgrade, orientation change or rejected codec.
  const keep=this.ve&&(!playing&&p.height>this.plan.height||
   p.height===this.plan.height&&p.fps>this.plan.fps)&&
   w>=this.sheet.width&&h>=this.sheet.height&&Math.abs(this.sheet.width*vh-this.sheet.height*vw)<=vw*2;
  let config=vp&&this.select(w,h,p,now,keep);
  // A high-rate software fallback can starve the concurrent share.
  // Retry the normal hardware mode before resorting to software/JPEG.
  if(vp&&config&&p.fps===60&&!config.hardwareAcceleration){
   this.fastOff=now+5000;this.o.rejectFast?.();return
  }
  if(vp&&!config){
   if(!keep||this.txPath?.avc!==this.path?.avc)return;
   this.path=this.txPath;config=this.txConfig;p=this.plan;
   w=this.sheet.width;h=this.sheet.height
  }
  const full=p.height===1080,resized=w!==this.sheet.width||h!==this.sheet.height;
  if(this.ve&&(resized||!vp||this.plan!==p||this.txPath!==this.path))this.resetVideo();
  if(resized){this.sheet.width=w;this.sheet.height=h}
  // encodeQueueSize excludes jobs that are already inside a codec.
  // Bound those too. A stalled encoder shouldn't build a queue of old faces.
  const age=now-this.jobs[0]/1000;
  // Some surface codecs prime three buffers before producing an IDR.
  // Allow a third hardware job only when the API queue drained and the
  // oldest pending frame is still fresh. Never wait an extra 40 ms.
  const priming=config?.hardwareAcceleration&&this.blockDeltas;
  const limit=config?.hardwareAcceleration&&age<(priming?260:105)?3:2;
  const deadline=priming?350:850;
  // A single fresh hardware submission can still be on its way to
  // MediaCodec at the next capture callback. Permit double buffering
  // here, but never build an unbounded queue or relax software limits.
  const overlap=config?.hardwareAcceleration&&this.jobs.length===1&&age<50&&queued<4096&&!this.o.pressured?.();
  if(this.ve&&(this.ve.encodeQueueSize>(overlap?1:0)||this.jobs.length>=limit||age>=deadline)){
   measure?.skip('busy');
   this.easeUntil=now+2000;
   this.pressure(now);
   if(age<deadline){this.capturePTS=undefined;this.due=now+4;return}
   if(this.txConfig?.hardwareAcceleration)return this.videoError(full);
   if(this.timeoutAt&&now-this.timeoutAt<4000){
    // Two late callbacks do not prove the codec unsupported. Restart
    // small, keeping the user's tier intact. If even that wedges,
    // bound the cost of JPEG and space out key-frame probes.
    if(now<this.coolUntil){
     this.retryCount=Math.min((this.retryCount||0)+1,4);
     this.retryEncoderAt=now+5000*2**(this.retryCount-1);
     this.coolUntil=this.retryEncoderAt+4500
    }else this.coolUntil=now+4500;
    this.timeoutAt=now;this.resetVideo();return
   }
   this.timeoutAt=now;this.resetVideo()
  }
  // Keep the selected cadence even in a small floating window. Only real
  // codec/network backpressure and the thermal policy can step down.
  const gap=1000/(vp?p.fps:Math.min(10,p.fps));
  this.sampled=media;
  this.due=timed?now+gap:Math.max(this.due+gap,now+gap*.65);
  if(vp){
   this.captureAt=now;
   this.captureDue=timed&&this.ve?Math.max(this.captureDue+gap,pts+gap*.2):pts+gap;
   this.capturePTS=pts;
   let frame;
   try{
    if(!this.ve){
     const avc=this.avc=config.codec!==VP;
     this.txConfig=config;this.txPath=this.path;
     let seen=0,late=0,successful=0;
     const ve=this.ve=new VideoEncoder({output:chunk=>{
      if(this.done||this.ve!==ve||!this.o.camera()||!this.o.cap.vp)return;
      this.timeoutAt=0;
      if(++successful===15)this.retryCount=0;
      // If automatic 1080p encoding is actually missing its deadline
      // repeatedly, seek a real-time 720p hardware session. Avoid a
      // resolution oscillation and never apply a fixed inset fps cap.
      if(full&&!config.hardwareAcceleration){
       const elapsed=performance.now()-chunk.timestamp/1000;
       if(elapsed>57)late++;
       if(++seen>=14){
        if(late>=8)this.avoidFullUntil=performance.now()+15000;
        seen=late=0
       }
      }
      const completed=this.jobs.indexOf(chunk.timestamp);
      this.jobs.splice(0,Math.max(1,completed+1));
      const key=chunk.type==='key';
      // A queued delta may finish after a replacement key was submitted.
      // Only a successful key *write* restores the remote reference.
      if(!key&&this.blockDeltas)return;
      const data=this.out(avc?(key?6:7):(key?3:4),chunk.byteLength,w,h);
      if(!data){
       // Detailed key pictures can exceed the wire bound.
       // Retrying them indefinitely may never trip
       // the shorter queue-stall window. Reduce one tier on a repeat.
       if(key){
        const now=performance.now();
        if(this.largeAt!=null&&now-this.largeAt<1500)this.slowUntil=now+1550;
        this.largeAt=now
       }
       return this.lost()
      }
      chunk.copyTo(data.subarray(HEADER));
      if(avc&&!annexB(data.subarray(HEADER),key))return this.videoError(full);
      this.sendPicture(ve,data,key,config,chunk.timestamp/1000)
     },error:()=>{if(!this.done&&this.ve===ve)this.videoError(full)}});
     this.plan=p;
     ve.configure(config)
    }
    const key=now>=this.nextKey;
    if(key)this.nextKey=now+1300;
    const timestamp=Math.round(now*1000);
    // Preserve the camera's YUV frame and let the encoder scale it.
    // Avoid a full canvas conversion on every frame. Keep the canvas
    // path for rotation, different aspect ratios and older WebViews.
    if(!source?.rotation&&!source?.flip&&Math.abs(w*vh-h*vw)<=vw*2){
     try{
      frame=new VideoFrame(source||v,{timestamp});
      if(frame.rotation||frame.flip||frame.displayWidth!==vw||frame.displayHeight!==vh){
       frame.close();frame=null
      }
     }catch{safeClose(frame);frame=null}
    }
    if(!frame){
     if(!this.orient(source,v,w,h))return;
     frame=new VideoFrame(this.sheet,{timestamp})
    }
    this.jobs.push(timestamp);
    this.ve.encode(frame,{keyFrame:key});return
   }catch{this.videoError(full);return}finally{frame?.close()}
  }
  // In a hidden WebView the compositor's GPU readback can cost more than
  // JPEG itself. Keep a separate, CPU-backed surface for the small rescue
  // image. Never switch the regular camera / hardware canvas to software.
  const begin=performance.now();
  let photo=this.sheet,context=this.g;
  if(small&&(document.hidden||document.hasFocus?.()===false)){
   if(!this.rescue){
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
    if(ctx)this.rescue={canvas,ctx}
   }
   if(this.rescue){
    photo=this.rescue.canvas;context=this.rescue.ctx;
    if(photo.width!==w||photo.height!==h){photo.width=w;photo.height=h}
   }
  }
  if(!this.orient(source,v,w,h,context))return;
  const job=this.wait={jpegAt:now};
  const stale=()=>this.wait!==job||this.done||!this.o.camera();
  const release=()=>{
   if(this.lateJpeg===job)this.lateJpeg=null;
   if(this.wait===job)this.wait=null
  };
  const send=async (size,read)=>{
   if(stale()||!size)return;
   this.due=Math.max(this.due,now+size*8000/p.rate);
   const limit=this.o.playing?.()?8200:32768;
   if(size+HEADER>MAX){
    this.jpeg=Math.max(.36,(this.jpeg??.68)-.12);
    this.due=performance.now()+100;
    return this.pressure(performance.now())
   }
   if(size<MAX*.48)this.jpeg=Math.min(.68,(this.jpeg??.68)+.02);
   if(this.o.queued()>limit)return this.pressure(performance.now());
   const buffer=await read();
   if(stale()||this.o.queued()>limit)return;
   if(performance.now()-now>=230){this.jpegUntil=performance.now()+4000;return}
   const data=this.out(1,buffer.byteLength,w,h);data.set(new Uint8Array(buffer),HEADER);if(this.o.send(data)){
    this.perf?.sent(w,h,3,false,buffer.byteLength,now);
    this.tx.add(w,h,'JPEG')
   }
  };
  try{
   if(!small){
    this.sheet.toBlob(async blob=>{
     try{if(blob)await send(blob.size,()=>blob.arrayBuffer())}catch{}finally{release()}
    },'image/jpeg',this.jpeg??.68);
    return
   }
   const prefix='data:image/jpeg;base64,';
   const url=photo.toDataURL('image/jpeg',this.jpeg??.68);
   if(!url.startsWith(prefix))throw Error('JPEG unavailable');
   const raw=url.length>prefix.length+4*Math.ceil(MAX/3)?null:atob(url.slice(prefix.length));
   const read=()=>{
    const bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    return bytes
   };
   send(raw==null?MAX:raw.length,read).catch(()=>{}).finally(release);
   // Keep input responsive on devices where even a small readback is costly.
   const cost=performance.now()-begin;
   // Allow about one tenth of one CPU core for expensive rescues. A
   // single 21 ms read should not suspend the call for a full second.
   if(cost>10)this.jpegRest=now+Math.min(1200,Math.max(380,Math.ceil(cost*10)))
  }catch{
   release();
   if(small){this.jpegRest=now+1000;this.jpegUntil=0}
   else this.jpegUntil=now+4000
  }
 }
 // drawImage honours a VideoFrame's presentation rotation and flip.
 // The encoded Annex B payload has no orientation field, so never pass
 // an untransformed rotated sensor buffer directly to VideoEncoder.
 orient(frame,preview,w,h,context=this.g){
  try{context.drawImage(frame||preview,0,0,w,h);return true}
  catch{
   if(!frame)return false;
   // A WebView may expose the processor but reject a GPU-backed frame
   // in drawImage. Resume preview capture without banning the encoder.
   this.capture.close();this.capturePTS=this.sampled=undefined;this.due=0;
   return false
  }
 }
 play(float,hz,seq){
  const c=this.o.ctx;
  if(this.done||c.state!=='running'||!this.o.listening())return;
  const pcm=this.down.convert(float,hz,c.sampleRate);
  if(this.processor?.port)this.processor.port.postMessage({pcm,seq},[pcm.buffer]);
  else this.sink?.push(pcm,seq)
 }
 // Give the compositor a YUV video track in the floating window. No
 // per-frame RGB canvas conversion on the main thread. Keep the canvas
 // live until the first frame is visible and as a fallback for older WebViews.
 closeInset(failed=false){
  const feed=this.feed;
  this.feed=null;
  if(failed)this.insetFailed=true;
  if(!feed)return;
  if(feed.id!=null)feed.video.cancelVideoFrameCallback?.(feed.id);
  feed.video.onplaying=null;feed.video.srcObject=null;feed.video.remove();
  // A writer can synchronously reject a pending frame as its track is
  // stopped. Release our handle now, even if its promise never settles.
  safeClose(feed.pending);feed.pending=null;
  feed.writer.abort().catch(()=>{});feed.track.stop()
 }
 inset(frame){
  if(!this.o.small?.()||!frame.displayWidth||!globalThis.MediaStreamTrackGenerator||this.insetFailed){
   if(this.feed)this.closeInset();
   return false
  }
  try{
   const t=performance.now();
   if(!this.feed){
    const track=new MediaStreamTrackGenerator({kind:'video'});
    const video=document.createElement('video');
    const feed=this.feed={video,track,writer:track.writable.getWriter(),last:t,ready:false};
    video.className='cw-inset';video.autoplay=video.muted=video.playsInline=true;
    video.style.visibility='hidden';video.srcObject=new MediaStream([track]);
    this.o.remote.after(video);
    const ready=()=>{
     if(this.feed!==feed)return;
     feed.ready=true;feed.last=performance.now();video.style.visibility='visible';
     if(video.requestVideoFrameCallback){
      this.o.paintInset?.();
      feed.id=video.requestVideoFrameCallback(ready)
     }
    };
    if(video.requestVideoFrameCallback)feed.id=video.requestVideoFrameCallback(ready);
    else video.onplaying=ready;
    video.play().catch(()=>{if(this.feed===feed)this.closeInset(true)})
   }
   const feed=this.feed;
   if(t-feed.last>750&&(feed.video.requestVideoFrameCallback||!feed.ready)){
    this.closeInset(true);return false
   }
   if(!feed.pending&&feed.writer.desiredSize>0){
    const copy=feed.pending=new VideoFrame(frame,{timestamp:Math.round(t*1000)});
    feed.writer.write(copy).catch(()=>{if(this.feed===feed)this.closeInset(true)})
     .finally(()=>{if(feed.pending===copy){safeClose(copy);feed.pending=null}})
   }
   if(feed.ready&&feed.video.requestVideoFrameCallback&&t-feed.last>145){
    feed.video.style.visibility='hidden';feed.ready=false
   }
   return feed.ready
  }catch{this.closeInset(true);return false}
 }
 show(frame,seq){
  try{
   if(this.done)return;
   const w=frame.displayWidth||frame.width,h=frame.displayHeight||frame.height;
   if(!fits(w,h,this.o.cap.fhd===true))return;
   const c=this.o.remote;
   this.perf?.decoded(seq,w,h,this.vd?(this.decodeAvc?1:2):3,this.vd&&this.hwDecode);
   this.rx.add(w,h,this.vd?(this.decodeAvc?'H.264':'VP8')+(this.hwDecode?' 优先硬解':' 自动'):'JPEG');
   if(this.inset(frame)){this.o.painted();return}
   const [dw,dh]=cameraSize(w,h,this.o.small?.());
   if(c.width!==dw||c.height!==dh){c.width=dw;c.height=dh}
   this.sourceWidth=w;this.sourceHeight=h;
   this.paint.drawImage(frame,0,0,dw,dh);this.o.painted();
   if(this.o.small?.())this.o.paintInset?.()
  }finally{frame.close()}
 }
 resetPicture(keepTrack=false){
  if(!keepTrack)this.closeInset();
  const vd=this.vd;
  this.vd=null;this.decoding=null;this.need=true;this.recoveryAt=this.decodeAt=null;this.decodeJobs.length=0;
  safeClose(vd)
 }
 missing(){
  this.need=true;
  const now=performance.now();
  if(now<this.askAt)return;
  this.askAt=now+(now-this.lastAsked<1200?550:200);this.lastAsked=now;
  this.o.requestKey?.()
 }
 receive(buf){
  if(this.done||!this.started||buf.byteLength<=HEADER||buf.byteLength>MAX)return;
  const v=new DataView(buf),kind=v.getUint8(1),seq=v.getUint32(10),w=v.getUint16(14),h=v.getUint16(16);
  if(v.getUint8(0)!==67||this.key.some((b,i)=>b!==v.getUint8(i+2)))return;
  const data=new Uint8Array(buf,HEADER);
  if(kind===2||kind===5){
   if(h!==w/50||w!==16000&&w!==(kind===2?24000:48000))return;
   if(kind===2?data.length!==2*h:data.length>1275)return;
   // The browser may report an empty socket while modem queues build.
   // Two delayed voice arrivals (not unmuting) should slow screen updates.
   const now=performance.now(),gap=now-this.voiceAt;
   if(gap>95&&gap<1000){
    if(now-this.lagAt<2200&&!(now<this.audioLagUntil)){
     this.audioLagUntil=now+3400;this.o.audioLag?.()
    }
    this.lagAt=now
   }
   this.voiceAt=now;
   if(kind===2){
    const pcm=new Float32Array(h);
    for(let i=0;i<h;i++)pcm[i]=v.getInt16(HEADER+2*i,true)/32768;
    this.play(pcm,w,seq);return
   }
   const fail=()=>{
    if(this.done||performance.now()<this.retryAudioAt)return;
    this.retryAudioAt=performance.now()+1800;
    this.noAD=true;this.o.fail('opus')
   };
   if(this.noAD)return fail();
   try{
    if(!this.ad){
     this.ad=new AudioDecoder({output:frame=>{
      try{
       if(!this.done&&frame.numberOfFrames<=5760){
        const pcm=new Float32Array(frame.numberOfFrames);
        frame.copyTo(pcm,{planeIndex:0,format:'f32-planar'});this.play(pcm,frame.sampleRate,Math.round(frame.timestamp/20000))
       }
      }finally{frame.close()}
     },error:fail});
     this.ad.configure({codec:'opus',sampleRate:w,numberOfChannels:1})
    }
    if(this.ad.decodeQueueSize<8)this.ad.decode(new EncodedAudioChunk({type:'key',timestamp:seq*20000,data}))
   }catch{fail()}
   return
  }
  if(this.o.cap.video===false||!fits(w,h,kind!==1&&this.o.cap.fhd===true))return;
  const full=!fits(w,h,false);
  if(full&&this.noFullDecode){
   if(performance.now()>=(this.retryFullAt||0)){
    this.retryFullAt=performance.now()+1800;this.o.fail('fhd')
   }
   return
  }
  if(kind===1){
   if(this.decoding||data[0]!==255||data[1]!==216)return;
   if(this.vd)this.resetPicture();
   const job=this.decoding={};
   this.perf?.queued(seq,data.length);
   createImageBitmap(new Blob([data],{type:'image/jpeg'}),{resizeWidth:w,resizeHeight:h})
    .then(pic=>this.decoding===job?this.show(pic,seq):pic.close()).catch(()=>{})
    .finally(()=>{if(this.decoding===job)this.decoding=null});
   return
  }
  const avc=kind===6||kind===7;
  if(avc){
   if(!this.o.cap.camAvc||this.noAvcDecode){
    if(this.noAvcDecode&&performance.now()>=(this.retryAvcAt||0)){
     this.retryAvcAt=performance.now()+1800;this.o.fail('avc')
    }
    return
   }
   if(!annexB(data,kind===6))return this.missing()
  }else if(kind!==3&&kind!==4)return;
  if(!avc&&this.waitVP){
   // A stale delta from before the suspension must never start a decoder.
   if(performance.now()<this.waitVP)return;
   if(kind!==3)return this.missing();
   this.waitVP=0
  }
  if(this.noVD){
   if(performance.now()>=(this.retryVideoAt||0)){
    this.retryVideoAt=performance.now()+1800;this.o.fail('vp')
   }
   return
  }
  const key=kind===3||kind===6;
  // decodeQueueSize stops counting as soon as a chunk reaches the
  // platform codec. Bound those outstanding pictures as well. Do not
  // submit a whole TCP burst to a codec which has not presented yet.
  const fullQueue=this.decodeJobs.length>=5;
  const codec=avc?(key?codecFromSps(data):this.rxCodec):VP;
  if(!codec)return this.missing();
  if(key){
   if(!avc&&(data.length<10||(v.getUint16(HEADER+6,true)&16383)!==w||(v.getUint16(HEADER+8,true)&16383)!==h))return this.missing();
   const changed=this.rxCodec!==codec||this.decodeAvc!==avc||this.decodeWidth!==w||this.decodeHeight!==h;
   if(this.vd&&(fullQueue||this.vd.decodeQueueSize>2||changed)){
    // Repeated replacement keys must not reset the watchdog if the
    // same underlying hardware mode has never emitted a frame.
    const since=this.recoveryAt??this.decodeAt;
    this.resetPicture(true);
    if(!changed)this.recoveryAt=since
   }
   this.rxCodec=codec;this.decodeAvc=avc;this.decodeWidth=w;this.decodeHeight=h;
   this.decoding=null;
   if(this.need||this.last+1!==seq)this.minPTS=seq*40000;
   this.need=false
  }else if(this.need||this.last+1!==seq||fullQueue||this.vd?.decodeQueueSize>2||this.decodeAvc!==avc||this.decodeWidth!==w||this.decodeHeight!==h)return this.missing();
  this.last=seq;
  const spec=codec+'-'+w+'x'+h;
  const fail=()=>{
   this.resetPicture(true);
   if(this.hwDecode){
    // Only blacklist the failed mode, never the entire camera. Reuse
    // the first key immediately if no successor has been processed yet.
    remember(this.failedDecoders,spec,performance.now()+30000);
    if(key&&this.last===seq)this.receive(buf);
    else this.missing();
    return
   }
   this.rejectMode(avc,full)
  };
  try{
   if(!this.vd){
    this.hwDecode=!!VideoDecoder.isConfigSupported&&!(performance.now()<this.failedDecoders.get(spec));
    const vd=this.vd=new VideoDecoder({output:frame=>{
     if(this.done||this.vd!==vd){frame.close();return}
     this.decodedSpec=spec;
     const seq=frame.timestamp/40000,now=performance.now();
     const i=this.decodeJobs.findIndex(j=>j.seq===seq);
     const started=this.decodeJobs[i]?.at;
     if(i>=0)this.decodeJobs.splice(0,i+1);
     this.recoveryAt=null;this.decodeAt=this.decodeJobs[0]?.at;
     // Let the decoder consume reference frames. After a UI stall, skip
     // expensive draws of old intermediate pictures in the same refresh.
     const stale=this.decodeJobs.length&&now-started>50&&now-this.lastPaint<9;
     if(this.need||frame.timestamp<this.minPTS||stale)frame.close();
     else {this.lastPaint=now;this.show(frame,seq)}
    },error:()=>{if(!this.done&&this.vd===vd)fail()}});
    vd.configure({codec,codedWidth:w,codedHeight:h,optimizeForLatency:true,
     ...(this.hwDecode?{hardwareAcceleration:hardware}:{})})
   }
   this.decodeJobs.push({seq,at:performance.now()});
   this.decodeAt=this.decodeJobs[0].at;
   this.perf?.queued(seq,data.length);
   this.vd.decode(new EncodedVideoChunk({type:kind===3||kind===6?'key':'delta',timestamp:seq*40000,data}))
  }catch{fail()}
 }
 close(){
  this.done=true;this.capture.close();this.path=null;clearInterval(this.live);
  if(this.callback!=null)this.o.local.cancelVideoFrameCallback?.(this.callback);
  this.detach();
  this.resetVideo();this.resetPicture();
  for(const codec of [this.ae,this.ad])safeClose(codec);
 }
}
