// Probe the actual camera mode, including portrait and fractional aspect
// ratios. A 720p capability is not a promise that 1080p is available while
// the same SoC is also encoding the BT surface.
export const hardware='prefer-hardware';
export function encoderConfig(codec,w,h,p,accelerate){
 return {codec,width:w,height:h,bitrate:p.rate,framerate:p.fps,latencyMode:'realtime',
  ...(accelerate?{hardwareAcceleration:hardware}:{}),
  ...(codec.startsWith('avc1.')?{avc:{format:'annexb'}}:{})}
}
export async function cameraPlan(w,h,p,avc,probe=config=>VideoEncoder.isConfigSupported(config)){
 const plans=[];
 // AVC level 3.1 fits 720p30. Some Android implementations only expose
 // constrained baseline at this level. Do not guess from a model string.
 const mb=Math.ceil(w/16)*Math.ceil(h/16);
 // Level 4.0 suffices for 720p60, but 1080p60 requires 4.2.
 const codecs=avc?(mb*p.fps>245760?
  ['avc1.42e02a','avc1.42002a','vp8']:mb<=3600&&mb*p.fps<=108000?
  ['avc1.42e01f','avc1.420028','vp8']:['avc1.42e028','avc1.420028','vp8']):['vp8'];
 for(const codec of codecs){
  if(plans.length&&codec!=='vp8')continue;
  const c=encoderConfig(codec,w,h,p,true);
  try{
   const result=await probe(c);
   if(result.supported&&result.config?.hardwareAcceleration===hardware)plans.push(c)
  }catch{}
 }
 plans.push(encoderConfig('vp8',w,h,p,false));
 return plans
}
export function codecFromSps(bytes){
 for(let i=2;i<bytes.length-4&&i<8192;i++){
  if(bytes[i]===1&&!bytes[i-1]&&!bytes[i-2]&&(bytes[i+1]&31)===7){
   return 'avc1.'+Array.from(bytes.subarray(i+2,i+5),b=>b.toString(16).padStart(2,'0')).join('')
  }
 }
}

// Read the existing permission-gated camera track directly. Leave the
// preview's track owned by Phone, including when canceling the reader.
// Never enqueue old images behind a busy encoder or keep a camera clone.
export class CameraFrames{
 constructor(onFrame,canOrient=false){this.onFrame=onFrame;this.canOrient=canOrient}
 attach(track){
  if(track===this.track)return;
  this.close();
  this.track=track;
  if(!track||!globalThis.MediaStreamTrackProcessor)return;
  try{
   const source=new MediaStreamTrackProcessor({track,maxBufferSize:1});
   this.processor=source;
   this.reader=source.readable.getReader();
   this.since=performance.now();
   this.drained=this.run(this.reader)
  }catch{this.close()}
 }
 async run(reader){
  let hot=0,batch=0;
  try{
   while(this.reader===reader){
    const before=performance.now();
    const {done,value}=await reader.read();
    if(done){value?.close();break}
    try{
     if(this.reader!==reader)break;
     if(!value.displayWidth||!value.displayHeight)break;
     // Android commonly carries the sensor rotation as frame metadata.
     // A consumer that honours that transform can stay on the one-frame
     // camera reader even when WebView presents the tiny preview at 15 Hz.
     if((value.rotation||value.flip)&&!this.canOrient)break;
     this.last=performance.now();
     this.onFrame(this.last,value)
    }finally{value.close()}
    // A 1-frame queue bounds memory, not execution time. A slow
    // transform may finish with another read already resolved. Break
    // consecutive microtasks for socket, voice and encoder callbacks.
    // Never hold a frame across the yield, or poll on a healthy camera.
    if(this.reader!==reader)break;
    if(this.last-before>2){hot=0;batch=this.last}
    else if(++hot===1)batch=this.last;
    if(hot>=2&&(performance.now()-batch>=9||hot>=6)){
     hot=0;
     if(typeof globalThis.scheduler?.yield==='function')await globalThis.scheduler.yield();
     else await new Promise(resolve=>setTimeout(resolve,0))
    }
   }
  }catch{}finally{
   if(this.reader===reader)this.reader=this.processor=this.track=this.last=null;
   try{await reader.cancel()}catch{}
   try{reader.releaseLock()}catch{}
  }
 }
 active(t){
  // A slow JS task (such as initialising a game) can delay the read
  // continuation while Chromium already owns a camera frame. Let that
  // read finish and close its frame. A preview callback fills the gap
  // without canceling the producer or duplicating the camera track.
  // Allow sensor startup. Once producing, a gap longer than three
  // normal 30 Hz camera intervals is enough to let the video callback
  // fill in. Both sources share the exact same pacing and encoder queue.
  return !!this.reader&&(this.last==null?t-this.since<=350:t-this.last<=115)
 }
 // Only the owner requests a physical stop. First disable real camera
 // content and revoke JS delivery, then release the track at a read boundary.
 // Chromium can discard a frame in transit before reader.read() sees it
 // if track.stop() races a queued native pull. Bound a stalled read, even if the device mutes.
 stopTrack(track){
  if(!track)return;
  if(track!==this.track||!this.reader||!this.drained||track.readyState==='ended'){
   track.stop();return
  }
  const drained=this.drained;
  track.enabled=false;
  this.close();
  return new Promise(resolve=>{
   let timer;
   const stop=()=>{
    if(timer==null)return;
    clearTimeout(timer);timer=null;track.stop();resolve()
   };
   timer=setTimeout(stop,90);
   drained.then(stop,stop)
  })
 }
 close(){
  const reader=this.reader;
  this.drained=null;
  this.reader=this.processor=this.track=this.last=null;
  // The owner disables capture immediately. Drain a read already being
  // delivered first. Its identity check prevents any post-hangup send.
  if(reader)setTimeout(()=>{
   try{reader.cancel().catch(()=>{})}catch{}
  },250)
 }
}

export class FrameMeter{
 constructor(){this.t=[]}
 add(w,h,name){
  this.size=w+'×'+h;this.name=name;
  this.t.push(performance.now());
  if(this.t.length>160)this.t.splice(0,24)
 }
 read(label){
  const start=performance.now()-2000+.001;
  const n=this.t.reduce((a,t)=>a+(t>start),0);
  return n?label+' '+this.name+' · '+this.size+' · '+Math.round(n/2)+' 帧/秒':''
 }
}
