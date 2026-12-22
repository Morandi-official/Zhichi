// Media relay for peers behind incompatible NATs. Every packet is bound to
// the accepted two-seat invitation by the server and by the receiving client.
// Header C, kind, session[8], sequence[4], width/rate[2], height/samples[2].
import {VoiceBuffer,VoiceCapture} from './audio-worklet.js';
const VP='vp8',MAX=98304,HEADER=18;
export const profiles=[
 {height:180,fps:12,rate:170000},
 {height:360,fps:20,rate:450000},
 {height:540,fps:24,rate:880000},
 {height:720,fps:25,rate:1680000},
 {height:1080,fps:30,rate:3250000}
];
export function capabilities(){
 return {
  vp:!!(globalThis.VideoDecoder&&globalThis.EncodedVideoChunk),
  wide:true,fhd:true,
  opus:!!(globalThis.AudioDecoder&&globalThis.EncodedAudioChunk)
 }
}
function fits(w,h,full){
 const edge=full?1920:1280,short=full?1080:720;
 return w>0&&h>0&&w<=edge&&h<=edge&&w*h<=edge*short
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
  this.sheet=document.createElement('canvas');
  this.g=this.sheet.getContext('2d',{alpha:false});
  this.paint=opts.remote.getContext('2d',{alpha:false});
  this.up=new VoiceConverter();this.down=new VoiceConverter();this.started=false;
 }
 start(){
  if(this.started||this.done)return;
  this.started=true;
  this.record().catch(()=>{if(!this.done)this.o.fail('audio')});
  this.live=setInterval(()=>this.draw(performance.now()),16);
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
     if(c.currentTime-data.at<.14)this.speech(data.pcm,c.sampleRate)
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
  if(this.o.queued()>(this.o.playing?.()?46000:220*1024))return;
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
  this.ve=null;this.wait=null;this.jobs.length=0;
  this.nextKey=0;this.due=0;this.blockDeltas=true;
  safeClose(ve)
 }
 requestKey(){
  const now=performance.now();
  if(this.done||!this.o.camera()||this.noVP||!this.o.cap.vp||now<this.forceAt)return;
  this.forceAt=now+500;this.nextKey=0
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
  this.due=Math.max(this.due,now+(this.blockDeltas?350:110));
  this.blockDeltas=true;this.nextKey=0
 }
 get fullHD(){
  return this.o.cap.fhd===true&&!!this.o.cap.vp&&!this.noVP&&!this.noFHD&&
   !!(globalThis.VideoEncoder&&globalThis.VideoFrame)
 }
 videoError(full){
  // Some devices expose VP8 only up to 720p. Preserve the working
  // hardware path on failure instead of jumping straight to JPEGs.
  if(full)this.noFHD=true;
  else this.noVP=true;
  this.resetVideo()
 }
 draw(now){
  const v=this.o.local;
  if(this.done||now<this.due||!v.videoWidth||!v.videoHeight||!this.o.camera()||this.wait)return;
  // Nothing was encoded yet. Skipping this camera capture does not break
  // the reference chain or warrant another large key frame.
  const playing=this.o.playing?.();
  if(this.o.queued()>(playing?5200:32768)){this.pressure(now);this.due=now+70;return}
  const vp=!this.noVP&&this.o.cap.vp&&globalThis.VideoEncoder&&globalThis.VideoFrame;
  const short=Math.min(v.videoWidth,v.videoHeight);
  const full=this.o.quality()===4&&this.fullHD&&short>=1080;
  const p=profiles[full?4:Math.min(3,this.o.quality())];
  const factor=Math.min(1,p.height/short,(full?1920:1280)/Math.max(v.videoWidth,v.videoHeight));
  const w=Math.max(2,Math.floor(v.videoWidth*factor/2)*2),h=Math.max(2,Math.floor(v.videoHeight*factor/2)*2);
  const resized=w!==this.sheet.width||h!==this.sheet.height;
  if(this.ve&&(resized||!vp||this.plan!==p))this.resetVideo();
  if(resized){this.sheet.width=w;this.sheet.height=h}
  // encodeQueueSize excludes jobs that are already inside a codec.
  // Bound those too. A stalled encoder shouldn't build a queue of old faces.
  if(this.ve&&(this.ve.encodeQueueSize>0||this.jobs.length>=2)){
   this.pressure(now);
   if(now*1000-this.jobs[0]<850000){this.due=now+40;return}
   this.resetVideo()
  }
  const gap=1000/(vp?p.fps:Math.min(10,p.fps));
  this.due=Math.max(this.due+gap,now+gap*.65);
  if(vp){
   let frame;
   try{
    if(!this.ve){
     const ve=this.ve=new VideoEncoder({output:chunk=>{
      if(this.done||this.ve!==ve||!this.o.camera()||!this.o.cap.vp)return;
      const completed=this.jobs.indexOf(chunk.timestamp);
      this.jobs.splice(0,Math.max(1,completed+1));
      const key=chunk.type==='key';
      // A queued delta may finish after a replacement key was submitted.
      // Only a successful key *write* restores the remote reference.
      if(!key&&this.blockDeltas)return;
      if(this.o.queued()>(this.o.playing?.()?8200:124*1024))return this.lost();
      const data=this.out(key?3:4,chunk.byteLength,w,h);
      if(!data){
       // Detailed key pictures can exceed the wire bound.
       // Retrying them forever at 350ms intervals would never trip
       // the shorter queue-stall window. Reduce one tier on a repeat.
       if(key){
        const now=performance.now();
        if(this.largeAt!=null&&now-this.largeAt<1500)this.slowUntil=now+1550;
        this.largeAt=now
       }
       return this.lost()
      }
      chunk.copyTo(data.subarray(HEADER));
      if(!this.o.send(data))return this.lost();
      if(key){this.largeAt=null;this.blockDeltas=false}
     },error:()=>{if(!this.done&&this.ve===ve)this.videoError(full)}});
     this.plan=p;
     ve.configure({codec:VP,width:w,height:h,bitrate:p.rate,framerate:p.fps,latencyMode:'realtime'})
    }
    const key=now>=this.nextKey;
    if(key)this.nextKey=now+1300;
    const timestamp=Math.round(now*1000);
    // Preserve the camera's YUV frame and let the encoder scale it.
    // Avoid a full canvas conversion on every frame. Keep the canvas
    // path for rotation, different aspect ratios and older WebViews.
    if(Math.abs(w*v.videoHeight-h*v.videoWidth)<=v.videoWidth*2){
     try{
      frame=new VideoFrame(v,{timestamp});
      if(frame.rotation||frame.flip||frame.displayWidth!==v.videoWidth||frame.displayHeight!==v.videoHeight){
       frame.close();frame=null
      }
     }catch{frame=null}
    }
    if(!frame){
     this.g.drawImage(v,0,0,w,h);
     frame=new VideoFrame(this.sheet,{timestamp})
    }
    this.jobs.push(timestamp);
    this.ve.encode(frame,{keyFrame:key});return
   }catch{this.videoError(full);return}finally{frame?.close()}
  }
  this.g.drawImage(v,0,0,w,h);
  const job=this.wait={};
  const stale=()=>this.wait!==job||this.done||!this.o.camera();
  this.sheet.toBlob(async blob=>{
   try{
    if(!blob||stale())return;
    this.due=Math.max(this.due,now+blob.size*8000/p.rate);
    const limit=this.o.playing?.()?8200:32768;
    if(blob.size+HEADER>MAX){
     this.jpeg=Math.max(.36,(this.jpeg??.68)-.12);
     this.due=performance.now()+100;
     return this.pressure(performance.now())
    }
    if(blob.size<MAX*.48)this.jpeg=Math.min(.68,(this.jpeg??.68)+.02);
    if(this.o.queued()>limit)return this.pressure(performance.now());
    const buffer=await blob.arrayBuffer();
    if(stale()||this.o.queued()>limit)return;
    const data=this.out(1,buffer.byteLength,w,h);data.set(new Uint8Array(buffer),HEADER);this.o.send(data)
   }catch{}finally{if(this.wait===job)this.wait=null}
  },'image/jpeg',this.jpeg??.68)
 }
 play(float,hz,seq){
  const c=this.o.ctx;
  if(this.done||c.state!=='running'||!this.o.listening())return;
  const pcm=this.down.convert(float,hz,c.sampleRate);
  if(this.processor?.port)this.processor.port.postMessage({pcm,seq},[pcm.buffer]);
  else this.sink?.push(pcm,seq)
 }
 show(frame){
  try{
   if(this.done)return;
   const w=frame.displayWidth||frame.width,h=frame.displayHeight||frame.height;
   if(!fits(w,h,this.o.cap.fhd===true))return;
   const c=this.o.remote;
   if(c.width!==w||c.height!==h){c.width=w;c.height=h}
   this.paint.drawImage(frame,0,0,w,h);this.o.painted()
  }finally{frame.close()}
 }
 resetPicture(){
  const vd=this.vd;
  this.vd=null;this.decoding=null;this.need=true;
  safeClose(vd)
 }
 missing(){
  this.need=true;
  const now=performance.now();
  if(now<this.askAt)return;
  this.askAt=now+550;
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
   createImageBitmap(new Blob([data],{type:'image/jpeg'}),{resizeWidth:w,resizeHeight:h})
    .then(pic=>this.decoding===job?this.show(pic):pic.close()).catch(()=>{})
    .finally(()=>{if(this.decoding===job)this.decoding=null});
   return
  }
  if(kind!==3&&kind!==4)return;
  if(this.noVD){
   if(performance.now()>=(this.retryVideoAt||0)){
    this.retryVideoAt=performance.now()+1800;this.o.fail('vp')
   }
   return
  }
  if(kind===3){
   if(data.length<10||(v.getUint16(HEADER+6,true)&16383)!==w||(v.getUint16(HEADER+8,true)&16383)!==h)return this.missing();
   if(this.vd?.decodeQueueSize>2||this.vd&&(this.decodeWidth!==w||this.decodeHeight!==h))this.resetPicture();
   this.decodeWidth=w;this.decodeHeight=h;
   this.decoding=null;
   if(this.need||this.last+1!==seq)this.minPTS=seq*40000;
   this.need=false
  }else if(this.need||this.last+1!==seq||this.vd?.decodeQueueSize>2||this.decodeWidth!==w||this.decodeHeight!==h)return this.missing();
  this.last=seq;
  const fail=()=>{
   this.resetPicture();
   if(full){this.noFullDecode=true;this.retryFullAt=performance.now()+1800;this.o.fail('fhd')}
   else{this.noVD=true;this.retryVideoAt=performance.now()+1800;this.o.fail('vp')}
  };
  try{
   if(!this.vd){
    const vd=this.vd=new VideoDecoder({output:frame=>{
     if(this.done||this.vd!==vd||this.need||frame.timestamp<this.minPTS)frame.close();
     else this.show(frame)
    },error:()=>{if(!this.done&&this.vd===vd)fail()}});
    vd.configure({codec:VP,optimizeForLatency:true})
   }
   this.vd.decode(new EncodedVideoChunk({type:kind===3?'key':'delta',timestamp:seq*40000,data}))
  }catch{fail()}
 }
 close(){
  this.done=true;clearInterval(this.live);
  this.detach();
  this.resetVideo();this.resetPicture();
  for(const codec of [this.ae,this.ad])safeClose(codec);
 }
}
