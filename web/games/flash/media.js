// The host plays one local movie. Binary packets travel only to the other
// seat, on the authenticated room's existing connection. Never queue a frame
// behind another on the encoder. Both video codecs can fall back to JPEG.
// A window exists only during a connected two-person session. Never
// retain inputs or frames. Exact sequence matches avoid timing the wrong
// command after snapshot coalescing, a skipped decode or a reconnect.
import {onPictureLoss} from '../../video-lane.js';
const bounded=(n,max=60000)=>Math.round(Math.min(max,Math.max(0,n))*10)/10;
export class GameStats{
 constructor(){
  this.drawAt=this.start=performance.now();
  this.ids=new Float64Array(128);
  this.times=new Float64Array(128);
  this.packets=new Float64Array(32);
  this.received=new Float64Array(32);
  // Keep picture timing independent of the server's game-state ACK.
  // No wall clock, button identity or image content crosses this boundary.
  this.commands=new Uint32Array(32);
  this.inputs=new Uint32Array(128);
  this.latencies=new Float64Array(512);
  this.clear()
 }
 clear(){
  this.draws=this.snaps=this.acks=this.ackTime=this.ackMax=this.gap=0;
  this.count=this.frames=this.bytes=this.timed=this.codecTime=0
 }
 paint(t){
  this.draws++;
  this.gap=Math.max(this.gap,t-this.drawAt);
  this.drawAt=t
 }
 input(q,paint=false,when=performance.now()){
  const i=q&127;
  this.ids[i]=q;this.times[i]=when;this.inputs[i]=paint?q:0
 }
 presented(q){
  const i=q&127;
  if(!q||this.inputs[i]!==q)return;
  this.inputs[i]=0;
  const ms=performance.now()-this.times[i];
  if(ms>=0)this.latencies[this.count++%this.latencies.length]=ms
 }
 snapshot(q,t){
  this.snaps++;
  const i=q&127;
  if(!(q>0)||this.ids[i]!==q)return;
  this.ids[i]=0;
  const ms=Math.max(0,t-this.times[i]);
  this.acks++;this.ackTime+=ms;this.ackMax=Math.max(this.ackMax,ms)
 }
 incoming(seq,size,q=0){
  const i=seq&31;
  this.packets[i]=seq;this.received[i]=performance.now();this.commands[i]=q;
  this.bytes+=size
 }
 decoded(seq,w,h,codec,hw){
  const i=seq&31;
  if(!seq||this.packets[i]!==seq)return;
  this.packets[i]=0;
  this.video(w,h,codec,hw,performance.now()-this.received[i]);
  return this.commands[i]
 }
 video(w,h,codec,hw,elapsed,bytes=0){
  this.frames++;this.bytes+=bytes;
  this.w=w;this.h=h;this.codec=codec;this.hw=hw?1:0;
  if(Number.isFinite(elapsed)&&elapsed>=0){
   this.timed++;this.codecTime+=elapsed
  }
 }
 sample({canvas,tx,rx,play}){
  const t=performance.now(),ms=t-this.start;
  if(ms<=0)return {};
  const rate=n=>bounded(1000*n/ms,360);
  const out={gDrawFps:rate(this.draws),gGapMs:bounded(Math.max(this.gap,t-this.drawAt))};
  if(play){
   out.gSnapFps=rate(this.snaps);
   if(this.count){
    const samples=this.latencies.slice(0,this.count).sort(),n=samples.length;
    out.gInputN=n;out.gInputMs=bounded(samples.reduce((a,b)=>a+b,0)/n);
    out.gInputP95=bounded(samples[Math.ceil(.95*n)-1]);out.gInputMax=bounded(samples[n-1])
   }
   if(this.acks){
    out.gAckMs=bounded(this.ackTime/this.acks);out.gAckMax=bounded(this.ackMax)
   }
  }
  const w=tx||rx?this.w:canvas?.width,h=tx||rx?this.h:canvas?.height;
  if(w>0&&h>0){out.gW=Math.min(w,8192);out.gH=Math.min(h,8192)}
  if(tx||rx){
   out[tx?'gTxFps':'gRxFps']=rate(this.frames);
   out.gKbps=bounded(this.bytes*8/ms,100000);
   // WebCodecs exposes the applied preference, not a hardware guarantee.
   if(this.frames){out.gCodec=this.codec;out.gHw=this.hw}
   if(this.timed)out[tx?'gEncodeMs':'gDecodeMs']=bounded(this.codecTime/this.timed)
  }
  this.start=t;this.clear();
  return out
 }
}
const LIMIT=98304;
const codec='vp8';
// Tagged Annex B in the existing F/3 and F/4 envelope. Neither this tag
// nor the Sand tag can be a valid VP8 key frame.
export const RABBIT_AVC=0x52415631;
// WebCodecs hardware is optional even on a fast SoC. Some Android
// drivers only accept a subset of the even-sized stages. Test the exact
// configuration and retain the automatic codec if probing fails.
async function accelerated(ctor,config){
 try{
  const probe=await ctor.isConfigSupported({...config,hardwareAcceleration:'prefer-hardware'});
  return probe.supported&&probe.config?.hardwareAcceleration==='prefer-hardware'
 }catch{return false}
}
const decoding={codec,optimizeForLatency:true};
// Blade refreshes its VP8 capability on every pad keepalive and
// services these retries. No timer can outlive the current match. After
// repeated driver failures leave enough time for the camera to settle.
const retrySteps=[1500,4000,10000,30000,60000],blankWindow=2400;
function deferVpRetry(link){
 const now=performance.now(),step=Math.min(link.backoff||0,retrySteps.length-1);
 link.retryFrom=now;link.retryAt=now+retrySteps[step];
 // Canvas toBlob is scheduled as idle work in some WebViews. If JPEG
 // cannot send any pictures, allow one early retry of a codec that
 // actually worked. A new attempt must earn that allowance again.
 link.blankAt=link.good>=4?now+blankWindow:0;
 link.backoff=step+1;link.good=0
}
function retryDue(link,now){
 return now>=link.retryAt||link.blankAt>0&&now>=link.blankAt
}
function noteVpSuccess(link){
 link.good=(link.good||0)+1;
 if(link.good===4)link.proven=true;
 if(link.good===60)link.backoff=0
}
function packet(round,type,seq,size){
 const bytes=new Uint8Array(size+8),head=new DataView(bytes.buffer);
 bytes[0]=70;bytes[1]=type;head.setUint16(2,round&65535);head.setUint32(4,seq);
 return bytes
}
const interactive=net=>!!net.act&&['blade','ice','box'].includes(net.game);
// Only a peer explicitly requesting paint feedback can receive the trailer.
// The local sequence (including the media-lane loss callback) stays untagged.
function picture(round,kind,seq,size,q){
 if(!q||size+12>LIMIT)return packet(round,kind,seq,size);
 const out=packet(round,kind,seq|0x80000000,size+4);
 new DataView(out.buffer).setUint32(8+size,q);
 return out
}
export class Uplink{
 constructor(net,W,H){
  this.net=net;this.width=W;this.height=H;this.seq=0;this.audioSeq=0;
  this.lost=seq=>{
   if(!this.closed&&this.vp&&seq>=this.lastSentKey)this.waitKey=this.wantKey=true
  };
  this.rabbit=net.game==='rabbit';
  // A spectator can re-negotiate on refresh too. Keep a late Ruffle
  // draw or one stalled encoder from locking playback into idle-time
  // JPEGs for the rest of the broadcast. Rabbit has a separate AVC path.
  this.retryVp=interactive(net)||net.game==='blade'||net.spectator===true&&!this.rabbit;
  this.avc=this.canScale=this.rabbit&&!!net.avc;
  this.compactUntil=0;this.slowFrames=0;this.staleFrames=0;
  this.ceiling=this.rabbit?25:net.board?60:net.game==='box'?50:30;
  this.healthy=0;this.blocked=0;this.pendingFrames=[];
  this.ice=H===550&&W===550;this.drops=0;this.waitKey=true;this.wantKey=true;this.due=0;this.sinceKey=0;this.jpegQuality=.79;this.busyUntil=0;this.recheck=0;
 }
 markInput(q){
  if(!Number.isInteger(q)||q<=0||q>0x7fffffff)return;
  this.input=q;this.inputAt=performance.now()
 }
 refresh(remote=false){
  this.wantKey=true;
  if(remote){
   const now=performance.now();
   // A single refresh also occurs on join. A burst during gameplay
   // indicates missing reference frames on the other player's link.
   if(this.seq>8&&now-(this.requestAt??-Infinity)<2000)this.busyUntil=now+6000;
   this.requestAt=now
  }
 }
 rate(calling,busy){
  // Raise detail only after low-delay real encodes and a quiet network.
  if(this.boost&&!busy){
   if(this.net.board)return calling?2600000:4650000;
   if(this.ceiling===50)return calling?1750000:2900000;
   if(this.width>=640)return calling?1520000:2350000;
   if(this.ice)return calling?1390000:2100000;
   return calling?1190000:1650000
  }
  if(this.net.board)return busy?880000:calling?1750000:2900000;
  if(busy)return 620000;
  // Preserve the pixel-art edges of the larger square stage. Keep
  // bandwidth headroom for calls; back off on either side's congestion.
  if(this.width>=640)return calling?1250000:1850000;
  if(this.ice)return calling?1120000:1660000;
  return calling?960000:1250000
 }
 codec(on){
  if(this.closed)return;
  if(this.retryVp)this.peerVP=on;
  if(this.failed){
   if(!this.retryVp||!on||!retryDue(this,performance.now())||this.net.pending()>32000)return;
   this.failed=false
  }
  if(!on){
   if(this.vp){try{this.vp.close()}catch{}this.vp=null}
   this.prefer=false;this.activeHW=false;this.boost=false;this.healthy=0;this.pendingFrames.length=0
   return
  }
  if(this.vp||!globalThis.VideoEncoder||!globalThis.VideoFrame)return;
  try{
   const vp=new VideoEncoder({
    output:chunk=>{
     if(this.closed||this.vp!==vp)return;
     const key=chunk.type==='key';
     const q=this.inputFrames?.get(chunk.timestamp);
     if(q)this.inputFrames.delete(chunk.timestamp);
     const elapsed=performance.now()-chunk.timestamp/1000;
     while(this.pendingFrames.length&&this.pendingFrames[0]<=chunk.timestamp)this.pendingFrames.shift();
     this.probed=false;
     if(elapsed>80){
      this.healthy=0;this.busyUntil=performance.now()+4000;
      // A late but valid reference is preferable to a loop of IDRs on a
      // busy mobile encoder. Bound the wait, then change codec once.
      if(this.canScale&&!this.avc&&(++this.slowFrames>=3||elapsed>250)){
       this.compactUntil=performance.now()+6000;
       if(this.config.width===this.width)this.recheck=0
      }
      // Never transmit a stale key either. It is usually the largest
      // packet and would block fresh video, input and call audio.
      if(elapsed>(this.rabbit?250:180)){
       this.waitKey=this.wantKey=true;
       if(this.retryVp){
        // Ruffle can hold the event loop during level loads. Several
        // late callbacks then run back-to-back. Never send their bytes.
        // Give a responsive driver a chance to submit a fresh key.
        const now=performance.now();
        if(!this.staleFrames)this.staleSince=now;
        this.paceUntil=now+900
       }
       // An overloaded software encoder may still be the only path
       // capable of meeting the next deadline. Test JPEG first below.
       if(++this.staleFrames>=3&&(!this.retryVp||this.activeHW&&performance.now()-this.staleSince>=600)){
        this.staleFrames=0;this.stalled()
       }
       return
      }
     }
     this.staleFrames=0;
     if(elapsed<=45)this.slowFrames=0;
     if(elapsed<=31)this.healthy++;
     else this.healthy=Math.max(0,this.healthy-3);
     const extra=this.avc?8:0;
     if(chunk.byteLength+8+extra>LIMIT||this.net.pending()>39000){
      this.waitKey=this.wantKey=true;this.busyUntil=performance.now()+4000;
      if(key&&chunk.byteLength+8+extra>LIMIT&&++this.drops>=3)this.stalled();
      return
     }
     if(key)this.drops=0;
     // encodeQueueSize can be zero with outputs still in flight.
     // A queued key request cannot repair missing references until
     // its bytes have actually been written to the connection.
     if(!key&&this.waitKey)return;
     const out=picture(this.net.round,key?3:4,++this.seq,chunk.byteLength+extra,q);
     if(this.avc){
      const v=new DataView(out.buffer);
      v.setUint32(8,RABBIT_AVC);v.setUint16(12,this.width);v.setUint16(14,this.height)
     }
     chunk.copyTo(out.subarray(8+extra,8+extra+chunk.byteLength));
     onPictureLoss(out,this.seq,this.lost);
     if(!this.net.write(out))this.waitKey=this.wantKey=true;
     else{
      if(key){this.waitKey=false;this.lastSentKey=this.seq}
      if(this.retryVp)noteVpSuccess(this);
      this.net.perf?.video(this.config.width,this.config.height,this.avc?1:2,this.activeHW,elapsed,out.byteLength)
     }
    },
    error:()=>{if(this.vp===vp)this.encoderError()}
   });
   this.vp=vp;this.waitKey=this.wantKey=true;this.probed=false;this.staleFrames=0;
   this.pendingFrames.length=0;
   this.configure(this.rate(this.net.calling?.(),performance.now()<this.busyUntil),this.rabbit?25:30);
   if(!this.avc&&!this.legacy&&VideoEncoder.isConfigSupported){
    accelerated(VideoEncoder,{...this.config,framerate:this.ceiling}).then(ok=>{
     if(this.vp===vp&&!this.closed)this.prefer=ok
    })
   }
  }catch{this.encoderError()}
 }
 disableAvc(){
  if(this.closed||!this.avc)return;
  this.codec(false);
  this.avc=false;this.compat=false;this.drops=0;this.recheck=0;this.due=0;
  this.codec(true)
 }
 stalled(){
  if(this.avc){this.disableAvc();return}
  if(this.activeHW){this.encoderError();return}
  this.fallback()
 }
 encoderError(){
  // Do not spend CPU on a second software AVC encoder beside the camera.
  if(this.avc){this.disableAvc();return}
  if(this.activeHW&&!this.closed){
   this.legacy=true;this.prefer=this.activeHW=false;
   try{this.vp?.close()}catch{}
   this.vp=null;this.codec(true);return
  }
  // Some older WebViews provide VP8 but reject constant bitrate mode.
  // Retry the original encoder before falling back to still images.
  if(!this.closed&&this.constant&&!this.compat){
   this.compat=true;
   try{this.vp?.close()}catch{}
   this.vp=null;this.codec(true);return
  }
  this.fallback()
 }
 fallback(){
  this.failed=true;try{this.vp?.close()}catch{}
  this.vp=null;this.pendingFrames.length=0;
  if(!this.closed&&this.retryVp)deferVpRetry(this)
 }
 configure(bitrate,framerate){
  this.constant=!!this.net.calling?.()&&!this.compat;
  const config={codec,width:this.width,height:this.height,bitrate,framerate,latencyMode:'realtime'};
  // Only a new viewer has explicitly opted into Rabbit negotiation.
  // WebCodecs scales directly on encode, without another canvas readback.
  if(this.compactUntil>performance.now()){
   config.width=512;config.height=320
  }
  if(this.avc){
   config.codec='avc1.42e01f';
   config.avc={format:'annexb'}
  }
  if(this.constant)config.bitrateMode='constant';
  this.activeHW=this.avc||!!this.prefer;
  if(this.activeHW)config.hardwareAcceleration='prefer-hardware';
  this.config=config;
  this.vp.configure(config);
  this.bitrate=bitrate;this.wantKey=true
 }
 canEncode(now){
  // encodeQueueSize stops counting work as soon as the driver accepts
  // it. Keep the oldest ticket until output or a codec restart, even if
  // the driver has silently dropped both frames. Allow a single probe.
  const pending=this.pendingFrames;
  if(pending.length){
   const age=now-pending[0]/1000;
   if(age>(this.avc?480:640)){
    this.stalled();return false
   }
   // Temporarily keep only one frame in flight after a missed
   // deadline. Permit a probe for drivers that require another input.
   if(this.retryVp&&now<this.paceUntil&&age<110)return false;
   if(pending.length===2&&!this.vp.encodeQueueSize&&!this.probed&&age>=180){
    this.probed=true;
    pending.pop()
   }
  }
  if(this.vp.encodeQueueSize>0||pending.length>=2){
   if(++this.blocked>=3)this.busyUntil=now+4000;
   return false
  }
  this.blocked=0;
  return true
 }
 dueNow(now,presented){
  // Real 30 Hz frames straddle either side of vsync. Allow a little
  // jitter without dropping every second frame or accumulating debt.
  const slack=presented?Math.min(12,360/(this.config?.framerate||30)):2;
  return !this.closed&&now>=this.due-slack
 }
 video(surface,now,rtt=0,presented=false){
  if(!this.dueNow(now,presented))return;
  // Only tag a fresh movie presentation, never a parent RAF polling a
  // previously submitted image. Repeat briefly in case of picture loss.
  const q=presented&&now>=this.inputAt&&now-this.inputAt<400?this.input:0;
  const queue=this.net.pending();
  // Shed video load first. Hold the lower rate after a backlog to keep
  // small bursts from continuously resetting the encoder.
  if(queue>24000||rtt>.17)this.busyUntil=now+4000;
  if(queue>32000||this.rabbit&&queue>16000)return;
  const pressure=!!this.net.pressured?.()||now<this.peerUntil;
  const busy=pressure||now<this.busyUntil,calling=!!this.net.calling?.();
  if(busy||calling!==this.lastCall){
   this.healthy=0;this.boost=false;this.since=now;this.lastCall=calling
  }
  if(!busy&&this.healthy>=36&&now-this.since>=1700)this.boost=true;
  // A busy main thread can starve toBlob for seconds. If this
  // session has delivered VP8 before, try it at most once per four
  // seconds while JPEG is also stalling. Do not probe unsupported APIs.
  if(this.retryVp&&this.failed&&this.proven&&!this.blankAt&&
    (now<this.slowJpegUntil||this.capturing&&now-this.jpegAt>250)){
   this.blankAt=this.retryFrom+4000
  }
  // A transient encoder fault should not force a whole round of JPEGs.
  // Retry only when this peer still advertises VP8, with the latest picture.
  if(this.failed&&this.peerVP&&retryDue(this,now))this.codec(true);
  const rate=this.rate(calling,busy);
  const fps=this.rabbit?25:this.boost&&presented&&!this.net.prefs?.fps30?this.ceiling:30;
  if(this.vp&&!this.canEncode(now))return;
  // One alternative frame after repeated missed deadlines. Keep VP8
  // alive until the alternative actually arrives in time and is sent.
  // This uses the same single in-flight JPEG slot as normal fallback.
  const probe=this.retryVp&&this.vp&&!this.activeHW&&!this.capturing&&
   this.staleFrames>=3&&now-this.staleSince>=600&&
   !(now<this.slowJpegUntil)&&!(now<this.nextProbe)?this.vp:null;
  if(this.vp&&!probe){
   const vp=this.vp;
   const resize=this.canScale&&((this.config.width!==this.width)!==(this.compactUntil>now));
   if(this.bitrate!==rate||this.config.framerate!==fps||resize||this.constant!==(calling&&!this.compat)||(!this.avc&&!!this.prefer!==this.activeHW)){
    if(now>=this.recheck||busy&&rate<this.bitrate){
     this.recheck=now+1350;
     try{this.configure(rate,fps)}catch{this.encoderError();return}
    }
   }
   const hz=1000/this.config.framerate;
   const key=this.wantKey||now-this.sinceKey>(this.rabbit?2200:1400);
   this.wantKey=false;
   if(key)this.sinceKey=now;
   let frame;
   try{
    frame=new VideoFrame(surface,{timestamp:Math.round(now*1000),alpha:'discard'});
    if(Number.isFinite(frame.timestamp)){
     this.pendingFrames.push(frame.timestamp);
     if(q){
      const tags=this.inputFrames||(this.inputFrames=new Map());
      if(tags.size>=8)tags.delete(tags.keys().next().value);
      tags.set(frame.timestamp,q)
     }
    }
    vp.encode(frame,{keyFrame:key});this.due=Math.max(now+hz*(presented?.55:.75),this.due+hz);return
   }catch{this.encoderError()}finally{frame?.close()}
  }
  if(this.capturing)return;
  this.capturing=true;
  if(this.retryVp||this.net.board)this.jpegAt=now;
  const period=1000/(this.rabbit?25:24);
  // A 30 Hz renderer may deliver the closest 24 Hz slot up to 33 ms late.
  if(probe)this.nextProbe=now+4000;
  else this.due=now>this.due+period?now+period:this.due+period;
  const seq=this.seq;
  const obsolete=()=>this.closed||this.retryVp&&this.seq!==seq||
   (probe?this.vp!==probe||!this.staleFrames:!!this.vp);
  const finish=async blob=>{
   try{
    if(obsolete())return;
    if((this.retryVp||this.net.board)&&performance.now()-now>180){
     this.slowJpegUntil=performance.now()+(this.net.board?4000:14000)
    }
    if(!blob)return;
    const budget=busy?190:calling?350:610;
    const target=budget*(busy?83:58);
    if(blob.size>target)this.jpegQuality=Math.max(.38,this.jpegQuality-.055);
    else if(blob.size<target*.83)this.jpegQuality=Math.min(.79,this.jpegQuality+.01);
    // A discarded frame consumes no wire time. Only pace JPEGs
    // actually queued, and recheck pressure after each async copy.
    const late=()=>performance.now()-now>(this.rabbit?250:180)||this.net.pending()>(this.rabbit?16000:27000);
    if(blob.size+8>LIMIT||late())return;
    const bytes=await blob.arrayBuffer();
    if(obsolete()||late())return;
    const out=picture(this.net.round,1,++this.seq,bytes.byteLength,q);
    out.set(new Uint8Array(bytes),8);
    if(this.net.write(out)){
     if(probe)this.fallback();
     if(this.blankAt)this.blankAt=performance.now()+blankWindow;
     if(this.retryVp)this.slowJpegUntil=0;
     this.due=Math.max(this.due,now+blob.size/budget);
     this.net.perf?.video(this.width,this.height,3,false,performance.now()-now,out.byteLength)
    }
   }catch{}finally{this.capturing=false}
  };
  try{surface.toBlob(finish,'image/jpeg',this.jpegQuality)}
  catch(error){this.capturing=false;if(!this.retryVp)throw error}
 }
 sound(mono,rate){
  if(this.closed||this.net.pending()>46000)return;
  const stride=rate>=32000?2:1,n=Math.floor(mono.length/stride);
  const out=packet(this.net.round,2,++this.audioSeq,2+2*n);
  const d=new DataView(out.buffer);d.setUint16(8,Math.round(rate/stride));
  let peak=0;
  for(let j=0,k=0;j<n;j++,k+=stride){
   const value=stride===2?(mono[k]+mono[k+1])*.5:mono[k];
   const val=Math.max(-32767,Math.min(32767,Math.round(value*32767)));
   peak|=val;d.setInt16(10+j*2,val,true)
  }
  if(peak)this.net.write(out)
 }
 close(){this.closed=true;this.fallback()}
}
export class Downlink{
 constructor(net,fx){
  this.net=net;this.fx=fx;this.need=true;this.seq=0;this.lastAt=0;
  // A solo spectator has a separate negotiation loop in GameViewer.
  this.interactive=interactive(net);
  if(this.interactive||net.spectator)this.decodeTickets=[];
  this.voices=new Set();this.playAt=0;
  if(!net.deferVP&&globalThis.VideoDecoder&&globalThis.EncodedVideoChunk){
   this.startDecoder();
   if(VideoDecoder.isConfigSupported)accelerated(VideoDecoder,decoding).then(ok=>{
    if(!this.closed&&this.decoder&&!this.retried)this.prefer=ok
   })
  }
 }
 // Mobile radios often deliver 4 consecutive pictures together. Bound
 // accepted work (including driver jobs invisible to decodeQueueSize)
 // and still admit a new independent key on a shorter recovery budget.
 fullDecoder(decoder,resync){
  const pending=Math.max(decoder?.decodeQueueSize||0,this.decodeTickets?.length||0);
  return pending>=(this.decodeTickets&&!resync?5:3)
 }
 missingReference(){
  if(!this.need&&this.decodeTickets?.length)this.tailUntil=performance.now()+90;
  this.refresh()
 }
 usable(timestamp){
  const jobs=this.decodeTickets;
  if(jobs){
   if(timestamp>this.seq*33333)return false;
   while(jobs.length&&jobs[0]<=timestamp)jobs.shift()
  }
  // The last intact predecessor is displayable briefly during recovery.
  // A new key supersedes all earlier pictures regardless of the deadline.
  if(this.still||timestamp<this.floor)return false;
  return !this.need||(
   timestamp===this.seq*33333&&performance.now()<this.tailUntil)
 }
 startDecoder(){
   try{
    const decoder=new VideoDecoder({
     output:frame=>{
      if(this.decoder!==decoder||!this.usable(frame.timestamp))frame.close();
      else{
       if(this.interactive){this.waiting=null;noteVpSuccess(this)}
       const q=this.net.perf?.decoded(Math.round(frame.timestamp/33333),frame.displayWidth,frame.displayHeight,2,this.activeHW);
       this.put(frame,q)
      }
     },
     error:()=>{if(this.decoder===decoder&&!this.closed)this.decoderError()}
    });
    this.decoder=decoder;
    if(this.decodeTickets){this.waiting=null;this.decodeTickets.length=0;this.tailUntil=0}
    this.decoder.configure(decoding)
   }catch{this.fallback()}
 }
 decoderError(){
  if(!this.activeHW){this.fallback();return}
  this.prefer=this.activeHW=false;this.retried=true;
  try{this.decoder?.close()}catch{}
  this.decoder=null;this.need=true;this.startDecoder();
  if(this.decoder)this.requestKey()
 }
 put(frame,q=0){
  if(this.closed){frame.close();return}
  this.image?.close();this.image=frame;this.imageQ=q;this.lastAt=performance.now();
  this.present?.(frame,this.lastAt)
 }
 fallback(){
  try{this.decoder?.close()}catch{}
  this.decoder=null;this.need=true;
  if(this.interactive&&!this.closed)deferVpRetry(this)
 }
 // A long network gap, app pause or missing reference is not a broken
 // decoder. Inspect actual VP8 submissions, never the age of a JPEG or
 // the last draw alone. Keep asking for a fresh key on the same stream.
 serviceInteractive(now,start){
  if(this.closed)return;
  if(!this.decoder){
   if(this.retryAt&&retryDue(this,now)){
    this.retryAt=0;this.startDecoder();
    if(this.decoder)this.requestKey()
   }
   return
  }
  if(now-(this.lastAt||start)<(this.lastAt?400:1250))return;
  if(this.waiting!=null&&now-this.waiting>1150&&now-this.submitted<450){
   this.decoderError();return
  }
  this.requestKey()
 }
 // The stall watchdog may run many times before a key finishes
 // decoding. It must not invalidate that frame on every display tick.
 requestKey(){
  const now=performance.now();
  if(now-(this.request??-Infinity)>340){this.net.sync();this.request=now}
 }
 refresh(){this.need=true;this.requestKey()}
 sound(view){
  const bus=this.fx.audio,c=bus?.ctx;
  if(this.fx.mem.mute||!c||c.state!=='running'||view.byteLength<12||view.byteLength>8202||view.byteLength%2)return;
  const rate=view.getUint16(8),n=(view.byteLength-10)/2;
  if(rate<8000||rate>64000||n/rate>.11||this.voices.size>=7)return;
  if(this.playAt>c.currentTime+.09)return;
  const buf=c.createBuffer(1,n,rate),data=buf.getChannelData(0);
  for(let k=0;k<n;k++)data[k]=view.getInt16(10+2*k,true)/32768;
  const source=c.createBufferSource();source.buffer=buf;
  // The guest receives a pre-fader mix. Use their own game fader,
  // without applying the background music duck a second time.
  source.connect(bus.monitor??bus.out);this.voices.add(source);
  source.onended=()=>{this.voices.delete(source);source.disconnect()};
  if(this.playAt<c.currentTime+.004)this.playAt=c.currentTime+.026;
  source.start(this.playAt);this.playAt+=buf.duration
 }
 // JPEG decoding is asynchronous. Bound the backlog to one newest
 // frame and never paint a stale decode after a switch back to VP8.
 validSize(w,h){
  if(this.net.board){
   const vertical=this.net.game==='air'||this.net.game==='sand';
   return w>=160&&w<=(vertical?720:1280)&&h>=120&&h<=(vertical?1000:720)&&(w>=h||vertical)&&!(w%2||h%2)
  }
  if(this.net.game==='rabbit')return w===720&&h===450||this.net.rabbitScale&&w===512&&h===320;
  return this.net.game==='papa'?w===700&&h===416:['box','slime'].includes(this.net.game)?w===640&&h===480:
   w===550&&(h===550||h===400)
 }
 stillFrame(data,seq){
  this.still=true;this.need=true;
  const job={data,seq};this.latest=job;
  if(this.decoding)return;
  this.decodeStill()
 }
 async decodeStill(){
  this.decoding=true;
  try{
   while(!this.closed&&this.latest){
    const job=this.latest;this.latest=null;this.activeJob=job;
    try{
     const pic=await createImageBitmap(new Blob([job.data],{type:'image/jpeg'}));
     if(this.activeJob===job&&this.still&&this.validSize(pic.width,pic.height)){
      if(this.blankAt)this.blankAt=performance.now()+blankWindow;
      const q=this.net.perf?.decoded(job.seq,pic.width,pic.height,3,false);
      this.put(pic,q)
     }
     else pic.close()
    }catch{}
    this.activeJob=null
   }
  }finally{this.decoding=false}
 }
 receive(bytes){
  if(this.closed||bytes.byteLength<=8||bytes.byteLength>LIMIT)return;
  const v=new DataView(bytes),kind=v.getUint8(1);
  if(v.getUint8(0)!==70||v.getUint16(2)!==(this.net.round&65535))return;
  if(kind===2){this.sound(v);return}
  if(!this.firstVideo)this.firstVideo=performance.now();
  const word=v.getUint32(4),tagged=word>>>31,seq=word&0x7fffffff;
  if(!seq||tagged&&(!this.interactive||bytes.byteLength<=12))return;
  const q=tagged?v.getUint32(bytes.byteLength-4):0;
  const data=new Uint8Array(bytes,8,bytes.byteLength-8-4*tagged);
  // During a media-lane switch an earlier frame can arrive over the
  // previous route after a fresh reference. A replaced host can also
  // start counting at 1 within this round. Permit a new independent
  // picture after one key-request interval without forward progress.
  if(this.interactive&&seq<=this.lastPicture&&(kind===4||performance.now()-this.pictureAt<400))return;
  if(kind===1||kind===3||kind===4)this.net.perf?.incoming(seq,bytes.byteLength,q);
  if(kind===1){
   if(this.interactive){
    if(seq<=this.lastPicture)this.activeJob=null;
    this.lastPicture=seq;this.pictureAt=performance.now()
   }
   this.stillFrame(data,seq);return
  }
  if(!this.decoder||kind!==3&&kind!==4)return;
  const key=kind===3;
  const resync=key&&(this.need||seq!==this.seq+1);
  const overloaded=this.fullDecoder(this.decoder,resync);
  if(overloaded)this.slowUntil=performance.now()+3200;
  if(!key&&(this.need||seq!==this.seq+1||overloaded)){
   this.missingReference();return
  }
  if(key){
   if(data.length<10||!this.validSize(v.getUint16(14,true)&16383,v.getUint16(16,true)&16383))return;
   const activate=!!this.prefer&&!this.activeHW;
   if(this.decodeTickets&&overloaded&&!this.decoder.reset){this.decoderError();return}
   const restart=this.interactive&&seq<=this.seq;
   if(restart)this.waiting=null;
   if(activate||restart||overloaded&&this.decoder.reset){
    try{
     this.decoder.reset?.();
     if(this.decodeTickets)this.decodeTickets.length=0;
     this.activeHW=!!this.prefer;
     this.decoder.configure(this.activeHW?{...decoding,hardwareAcceleration:'prefer-hardware'}:decoding)
    }catch{this.decoderError();return}
   }
   if(activate||this.need||overloaded||seq!==this.seq+1)this.floor=seq*33333;
   this.need=false;this.still=false;this.latest=this.activeJob=null;
  }
  this.seq=seq;
  if(this.decodeTickets){
   if(key)this.tailUntil=0;
   this.decodeTickets.push(seq*33333)
  }
  if(this.interactive){
   const now=performance.now();
   this.lastPicture=seq;this.pictureAt=now;
   if(this.waiting==null||now-this.submitted>=450)this.waiting=now;
   this.submitted=now
  }
  try{this.decoder.decode(new EncodedVideoChunk({type:key?'key':'delta',timestamp:seq*33333,data}))}catch{this.decoderError()}
 }
 close(){
  this.closed=true;this.present=this.latest=this.activeJob=null;this.fallback();this.image?.close();this.image=null;
  for(const a of this.voices){try{a.stop()}catch{}}
 }
}
