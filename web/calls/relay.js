// Media relay for peers behind incompatible NATs. Every packet is bound to
// the accepted two-seat invitation by the server and by the receiving client.
// Header C, kind, session[8], sequence[4], width/rate[2], height/samples[2].
const VP='vp8',MAX=98304,HEADER=18;
export const profiles=[
 {height:180,fps:12,rate:170000},
 {height:360,fps:18,rate:430000},
 {height:540,fps:22,rate:780000},
 {height:720,fps:25,rate:1340000}
];
export function capabilities(){
 return {
  vp:!!(globalThis.VideoDecoder&&globalThis.EncodedVideoChunk),
  opus:!!(globalThis.AudioDecoder&&globalThis.EncodedAudioChunk)
 }
}
function safeClose(o){try{o?.close()}catch{}}
export class CallRelay{
 constructor(opts){
  this.o=opts;
  this.key=Uint8Array.from(opts.id.match(/../g),s=>parseInt(s,16));
  this.seq=0;this.audio=0;this.time=0;this.due=0;this.nextKey=0;this.last=0;this.need=true;
  this.blockDeltas=true;this.slowUntil=0;this.jobs=[];
  this.sheet=document.createElement('canvas');
  this.g=this.sheet.getContext('2d',{alpha:false});
  this.paint=opts.remote.getContext('2d',{alpha:false});
  this.voices=new Set();this.started=false;
 }
 start(){
  if(this.started||this.done)return;
  this.started=true;
  this.record();
  this.live=setInterval(()=>this.draw(performance.now()),20);
 }
 out(kind,size,x,y){
  if(this.done||size+HEADER>MAX)return null;
  const bytes=new Uint8Array(size+HEADER),v=new DataView(bytes.buffer);
  bytes.set([67,kind]);bytes.set(this.key,2);
  v.setUint32(10,kind===2||kind===5?++this.audio:++this.seq);
  v.setUint16(14,x);v.setUint16(16,y);
  return bytes
 }
 record(){
  const c=this.o.ctx;
  const source=this.mic=c.createMediaStreamSource(new MediaStream([this.o.mic]));
  const processor=this.processor=c.createScriptProcessor(1024,1,1);
  const hz=c.sampleRate,step=hz/16000;
  let offset=0,n=0,pcm=new Float32Array(320);
  processor.onaudioprocess=e=>{
   if(this.done||!this.o.mic.enabled){n=0;return}
   const channel=e.inputBuffer.getChannelData(0);
   while(offset<channel.length){
    pcm[n++]=channel[Math.floor(offset)];offset+=step;
    if(n===320){this.speech(pcm);n=0}
   }
   offset-=channel.length
  };
  source.connect(processor);processor.connect(c.destination)
 }
 speech(pcm){
  if(this.o.queued()>46000)return;
  if(!this.noOpus&&this.o.cap.opus&&globalThis.AudioEncoder&&globalThis.AudioData){
   let frame;
   try{
    if(!this.ae){
     this.ae=new AudioEncoder({output:chunk=>{
      if(this.done||!this.o.mic.enabled||this.noOpus||!this.o.cap.opus)return;
      const data=this.out(5,chunk.byteLength,16000,320);
      if(data){chunk.copyTo(data.subarray(HEADER));this.o.send(data)}
     },error:()=>{this.noOpus=true}});
     this.ae.configure({codec:'opus',sampleRate:16000,numberOfChannels:1,bitrate:26000})
    }
    if(this.ae.encodeQueueSize>3)return;
    frame=new AudioData({format:'f32',numberOfFrames:320,numberOfChannels:1,sampleRate:16000,timestamp:this.time,data:pcm});
    this.time+=20000;this.ae.encode(frame);
    return
   }catch{this.noOpus=true}finally{frame?.close()}
  }
  const data=this.out(2,640,16000,320);
  if(!data)return;
  const view=new DataView(data.buffer);
  for(let i=0;i<320;i++)view.setInt16(HEADER+i*2,Math.max(-32767,Math.min(32767,pcm[i]*32767)),true);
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
  if(now-this.skippedAt<450)this.slowUntil=now+3100;
  this.skippedAt=now
 }
 lost(){
  const now=performance.now();
  this.pressure(now);
  this.due=Math.max(this.due,now+(this.blockDeltas?350:110));
  this.blockDeltas=true;this.nextKey=0
 }
 draw(now){
  const v=this.o.local;
  if(this.done||now<this.due||!v.videoWidth||!v.videoHeight||!this.o.camera()||this.wait)return;
  // Nothing was encoded yet. Skipping this camera capture does not break
  // the reference chain or warrant another large key frame.
  const playing=this.o.playing?.();
  if(this.o.queued()>(playing?5200:12500)){this.pressure(now);this.due=now+70;return}
  const p=profiles[this.o.quality()];
  const vp=!this.noVP&&this.o.cap.vp&&globalThis.VideoEncoder&&globalThis.VideoFrame;
  const short=Math.min(v.videoWidth,v.videoHeight);
  const factor=Math.min(1,Math.min(p.height,vp?720:360)/short,1280/Math.max(v.videoWidth,v.videoHeight));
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
  this.g.drawImage(v,0,0,w,h);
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
      if(this.o.queued()>(this.o.playing?.()?8200:22000))return this.lost();
      const data=this.out(key?3:4,chunk.byteLength,w,h);
      if(!data)return this.lost();
      chunk.copyTo(data.subarray(HEADER));
      if(!this.o.send(data))return this.lost();
      if(key)this.blockDeltas=false
     },error:()=>{if(!this.done&&this.ve===ve){this.noVP=true;this.resetVideo()}}});
     this.plan=p;
     ve.configure({codec:VP,width:w,height:h,bitrate:p.rate,framerate:p.fps,latencyMode:'realtime'})
    }
    const key=now>=this.nextKey;
    if(key)this.nextKey=now+1300;
    const timestamp=Math.round(now*1000);
    this.jobs.push(timestamp);
    frame=new VideoFrame(this.sheet,{timestamp});
    this.ve.encode(frame,{keyFrame:key});return
   }catch{this.noVP=true;this.resetVideo()}finally{frame?.close()}
  }
  const job=this.wait={};
  const stale=()=>this.wait!==job||this.done||!this.o.camera();
  this.sheet.toBlob(async blob=>{
   try{
    if(!blob||stale())return;
    this.due=Math.max(this.due,now+blob.size*8000/p.rate);
    const limit=this.o.playing?.()?8200:14000;
    if(blob.size+HEADER>MAX||this.o.queued()>limit)return this.pressure(performance.now());
    const buffer=await blob.arrayBuffer();
    if(stale()||this.o.queued()>limit)return;
    const data=this.out(1,buffer.byteLength,w,h);data.set(new Uint8Array(buffer),HEADER);this.o.send(data)
   }catch{}finally{if(this.wait===job)this.wait=null}
  },'image/jpeg',.58)
 }
 play(float,hz){
  const c=this.o.ctx;
  if(this.done||c.state!=='running'||!this.o.listening()||this.voices.size>9||this.at>c.currentTime+.14)return;
  const buf=c.createBuffer(1,float.length,hz);buf.copyToChannel(float,0);
  const node=c.createBufferSource();node.buffer=buf;node.connect(this.o.output);
  this.voices.add(node);node.onended=()=>{node.disconnect();this.voices.delete(node)};
  if(!this.at||this.at<c.currentTime+.002)this.at=c.currentTime+.038;
  node.start(this.at);this.at+=buf.duration
 }
 show(frame){
  try{
   if(this.done)return;
   const w=frame.displayWidth||frame.width,h=frame.displayHeight||frame.height;
   if(w>1280||h>1280||w*h>1280*720)return;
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
   if(w!==16000||h!==320)return;
   if(kind===2){
    if(data.length!==640)return;
    const pcm=new Float32Array(320);
    for(let i=0;i<320;i++)pcm[i]=v.getInt16(HEADER+2*i,true)/32768;
    this.play(pcm,w);return
   }
   if(data.length>1275||this.noAD)return;
   const fail=()=>{this.noAD=true;this.o.fail('opus')};
   try{
    if(!this.ad){
     this.ad=new AudioDecoder({output:frame=>{
      try{
       if(!this.done&&frame.numberOfFrames<=5760){
        const pcm=new Float32Array(frame.numberOfFrames);
        frame.copyTo(pcm,{planeIndex:0,format:'f32-planar'});this.play(pcm,frame.sampleRate)
       }
      }finally{frame.close()}
     },error:fail});
     this.ad.configure({codec:'opus',sampleRate:16000,numberOfChannels:1})
    }
    if(this.ad.decodeQueueSize<5)this.ad.decode(new EncodedAudioChunk({type:'key',timestamp:seq*20000,data}))
   }catch{fail()}
   return
  }
  if(this.o.cap.video===false||!w||!h||w>1280||h>1280||w*h>1280*720)return;
  if(kind===1){
   if(this.decoding||data[0]!==255||data[1]!==216)return;
   if(this.vd)this.resetPicture();
   const job=this.decoding={};
   createImageBitmap(new Blob([data],{type:'image/jpeg'}),{resizeWidth:w,resizeHeight:h})
    .then(pic=>this.decoding===job?this.show(pic):pic.close()).catch(()=>{})
    .finally(()=>{if(this.decoding===job)this.decoding=null});
   return
  }
  if((kind!==3&&kind!==4)||this.noVD)return;
  if(kind===3){
   if(data.length<10||(v.getUint16(HEADER+6,true)&16383)!==w||(v.getUint16(HEADER+8,true)&16383)!==h)return this.missing();
   if(this.vd?.decodeQueueSize>2)this.resetPicture();
   this.decoding=null;
   if(this.need||this.last+1!==seq)this.minPTS=seq*40000;
   this.need=false
  }else if(this.need||this.last+1!==seq||this.vd?.decodeQueueSize>2)return this.missing();
  this.last=seq;
  const fail=()=>{this.resetPicture();this.noVD=true;this.o.fail('vp')};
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
  if(this.processor){this.processor.onaudioprocess=null;this.processor.disconnect();this.mic.disconnect()}
  this.resetVideo();this.resetPicture();
  for(const codec of [this.ae,this.ad])safeClose(codec);
  for(const sound of this.voices){try{sound.stop()}catch{}}
 }
}
