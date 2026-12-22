// Android surface AVC -> independent room socket -> WebCodecs. Each packet is
// one complete Annex B access unit. Never decode a broken chain of references.
const HEADER=31, MAX=270*1024;
const rates=[24,30,45,60,90,120];
const clock=()=>performance.now();
const limit=v=>v>=120?120:v>=90?90:60;
function codecString(bytes){
 // Use the actual profile, compatibility flags and level from SPS.
 for(let i=2;i<bytes.length-4&&i<4096;i++){
  if(bytes[i]===1&&!bytes[i-1]&&!bytes[i-2]&&(bytes[i+1]&31)===7)
   return 'avc1.'+Array.from(bytes.subarray(i+2,i+5),b=>b.toString(16).padStart(2,'0')).join('')
 }
}
function unpack(s){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
 const raw=atob(s),b=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)b[i]=raw.charCodeAt(i);
 return b
}

// End-to-end receipts include both uplinks, decoding and the display's
// next animation frame. A long stable route is not itself congestion.
export class BrowsePace{
 constructor(max,time){
  this.max=limit(max);this.fps=60;this.floor=Infinity;
  this.recover=time+1400;this.downAt=-Infinity;this.good=this.over=0
 }
 pressure(t,call=false){
  this.good=this.over=0;// Call pressure already includes the transport's multi-second hold.
  // Don't double it when the last delayed audio packet is long gone.
  this.recover=t+(call?1500:2400);
  if(t-this.downAt>=700||call&&this.fps>30){
   this.downAt=t;
   this.fps=call?Math.min(this.fps,30):rates[Math.max(0,rates.indexOf(this.fps)-1)]
  }
  return this.fps
 }
 observe(t,rtt,renderSlow,call=false){
  this.floor=Math.min(this.floor+.25,rtt);
  const excess=rtt-this.floor;
  if(call||excess>110)return this.pressure(t,call);
  if(excess>42||renderSlow){
   this.good=0;
   if(++this.over>=3)return this.pressure(t)
  }else{
   this.over=Math.max(0,this.over-1);
   if(excess<26&&++this.good>=6&&t>=this.recover&&this.fps<this.max){
    this.fps=rates[rates.indexOf(this.fps)+1];this.recover=t+(this.fps<60?1100:1650);this.good=0
   }
  }
  return this.fps
 }
}

export class BrowseVideo {
 constructor(owner,hz){
  this.c=owner;this.hz=limit(hz);this.epoch=0;this.sent=new Map();
  this.peer=0;this.seq=0;this.start=0;this.nextOffer=0;
  this.keyAt=this.lastReport=-Infinity;this.notBefore=0;
  this.active=true;this.frameId=0;this.losses=0;
  if(!owner.host&&globalThis.VideoDecoder&&globalThis.EncodedVideoChunk){
   this.capable=true;this.announce()
  }
 }
 announce(){
  if(!this.capable||this.failed||this.c.mode!=='browse')return;
  this.nextOffer=clock()+1600;
  this.c.data('ready',{avc:1,hz:this.hz})
 }
 get enabled(){return this.active&&this.c.active&&this.c.detail&&this.c.mode==='browse'&&!this.c.hide&&!this.c.protected}
 busy(){return !!((this.c.phone?.urgent??this.c.phone?.congested)||this.c.link?.ws?.bufferedAmount>98304)}
 // A new generation on every resume prevents the two TLS connections
 // racing a privacy change, an activity transition or a pending decode.
 resume(){
  if(!this.c.host||this.epoch||!this.peer||!this.enabled||this.failed)return;
  const t=clock();
  this.epoch=this.c.avcSerial=(this.c.avcSerial||0)%0xfffffffe+1;
  this.pace=new BrowsePace(Math.min(this.hz,this.peer),t);
  if(this.busy())this.pace.pressure(t,true);
  this.start=this.lastAck=t;this.lastSent=this.timeoutAt=0;
  this.waitKey=true;this.actual=0;this.seq=0;this.keyAt=-Infinity;
  this.c.ack=this.c.uploaded='';
  this.c.refreshHost();this.setRate()
 }
 setRate(){
  if(this.epoch&&this.actual!==this.pace.fps){
   this.actual=this.pace.fps;
   this.c.call('stream',String(this.actual))
  }
 }
 pause(){
  if(this.epoch)this.c.call(this.c.host?'stream':'panel','0');
  this.epoch=0;this.sent.clear();this.dropDecoder();this.pending=null;
  this.waitKey=true;this.losses=0
 }
 close(){this.pause();this.active=false}
 fail(){
  if(!this.active||this.failed)return;
  this.failed=true;this.pause();
  if(this.c.host){this.c.ack=this.c.uploaded='';this.c.refreshHost()}
  else this.c.data('ready',{avc:0})
 }
 pulse(t){
  if(!this.enabled||this.failed)return;
  if(!this.epoch){
   if(!this.c.host&&t>=this.nextOffer)this.announce();
   return
  }
  if(this.c.host){
   if(this.busy()){this.pace.pressure(t,true);this.setRate()}
   if(this.c.stalled){this.lastAck=t;return}
   if(this.waitKey&&t-this.start>450)this.requestKey();
   if(t-this.lastAck>5000)return this.fail();
   if(t-this.lastAck>2150&&t>=this.timeoutAt){
    this.timeoutAt=t+900;this.requestKey();this.pace.pressure(t);this.setRate()
   }
  }else if(!this.c.waitSince){
   // Some WebViews accept a hardware session while the camera is active
   // but never return a frame or an error. Don't time out an idle page.
   if(this.decoder&&this.hardware&&this.decodeSince!=null&&t-this.decodeSince>850)this.retryDecoder();
   else if(t-this.lastShown>4200)this.fail()
  }
 }
 accept(d){
  if(!this.active||this.failed)return;
  if(d.kind==='ready'){
   if(d.avc===0){this.fail();return}
   if(d.avc!==1||![60,90,120].includes(d.hz))return;
   this.peer=d.hz;this.resume();return
  }
  if(!this.epoch||d.v!==this.epoch)return;
  if(d.key===1){
   this.requestKey();this.pace.pressure(clock(),this.busy());this.setRate();return
  }
  const sent=this.sent.get(d.n);
  if(sent==null)return;
  const t=clock();this.lastAck=t;
  this.sent.delete(d.n);
  this.pace.observe(t,t-sent,d.slow===1||!!this.c.phone?.congested&&this.pace.fps>60,this.busy()||d.call===1);this.setRate()
 }
 requestKey(){
  this.waitKey=true;
  const t=clock();if(t-this.keyAt<240)return;
  this.keyAt=t;
  if(this.c.host)this.c.call('keyFrame');
  else this.c.data('report',{v:this.epoch,key:1})
 }
 lag(){
  if(!this.epoch)return;
  this.pace.pressure(clock(),this.busy());this.setRate()
 }
 send(packet){
  const c=this.c,ws=c.pipe;
  if(!this.enabled||!this.epoch||!packet||c.stalled||ws?.readyState!==1)return;
  const [raw,key,w,h,hz,age,stamp]=packet;
  if(!key&&this.waitKey){this.requestKey();return}
  const t=clock(),local=Math.max(0,Math.min(500,Date.now()-stamp))+age;
  if(ws.bufferedAmount>49152||local>150||raw.length>MAX*4/3){
   this.lag();this.requestKey();return
  }
  if(local>60&&!key&&++this.losses>=3){this.lag();this.losses=0}
  if(local<=60)this.losses=0;
  const bytes=unpack(raw);
  if(bytes.length<5||bytes.length>MAX){this.requestKey();return}
  const out=new Uint8Array(HEADER+bytes.length),v=new DataView(out.buffer);
  out[0]=86;out.set(c.bytes,1);
  v.setUint32(17,this.epoch);v.setUint32(21,++this.seq);
  out[25]=key?1:0;v.setUint16(26,w);v.setUint16(28,h);out[30]=Math.min(120,hz);
  out.set(bytes,HEADER);
  this.waitKey=false;
  if(this.sent.size>=180)this.sent.delete(this.sent.keys().next().value);
  this.sent.set(this.seq,t-local);this.lastSent=t;ws.send(out);c.countScreen?.(w,h)
 }
 generation(epoch){
  if(this.c.host||!this.active||epoch===this.epoch)return;
  this.pause();
  if(!this.capable||this.failed||!Number.isInteger(epoch)||epoch<1||epoch>0xffffffff)return;
  this.epoch=epoch;this.lastShown=clock();this.c.lastImage=this.lastShown;
  this.seq=0;this.drawReady=false;this.keyAt=this.lastReport=-Infinity;this.skipped=this.drawn=0;
  this.c.call('panel','1')
 }
 dropDecoder(){
  const old=this.decoder;this.decoder=null;
  this.startup=null;this.decodeSince=null;
  if(old&&old.state!=='closed')old.close();
  if(this.frameId)cancelAnimationFrame(this.frameId);
  this.frameId=0;this.pending?.close();this.pending=null
 }
 decoderStatus(){
  if(!this.enabled||!this.epoch||this.c.host)return '';
  if(!this.decoder||this.waitKey)return 'H.264 等待关键帧';
  // WebCodecs exposes the requested policy, not the actual codec name.
  return this.hardware?'H.264 优先硬解':'H.264 自动解码'
 }
 openDecoder(config,chunks){
  this.config=config;
  this.hardware=clock()>=(this.retryHardwareAt||0);
  this.decodeSince=clock();
  this.startup={chunks,bytes:chunks.reduce((n,f)=>n+f.byteLength,0)};
  let d;
  try{
   d=this.decoder=new VideoDecoder({
    error:()=>{if(this.decoder===d)this.retryDecoder()},
    output:f=>{
     if(this.decoder!==d){f.close();return}
     this.decodeSince=null;this.startup=null;
     this.output(f)
    }
   });
   d.configure({...config,hardwareAcceleration:this.hardware?'prefer-hardware':'no-preference'});
   for(const frame of chunks){
    if(this.decoder!==d)return;
    d.decode(frame)
   }
  }catch{if(!d||this.decoder===d)this.retryDecoder()}
 }
 retryDecoder(){
  const hardware=this.hardware,first=this.startup,started=this.decodeSince;
  this.dropDecoder();
  if(!this.enabled||!this.epoch)return;
  if(!hardware)return this.fail();
  // One retry without forcing a hardware session. A working automatic
  // decoder stays open. Retry hardware only on a later cold start.
  this.retryHardwareAt=clock()+30000;
  if(first&&clock()-started<250&&!this.waitKey)this.openDecoder(this.config,first.chunks);
  else this.requestKey()
 }
 decode(buf){
  if(!this.enabled||!this.epoch||buf.byteLength<HEADER+5||buf.byteLength>HEADER+MAX)return;
  const b=new Uint8Array(buf),v=new DataView(buf);
  if(b[0]!==86||this.c.bytes.some((x,i)=>x!==b[1+i])||v.getUint32(17)!==this.epoch)return;
  const n=v.getUint32(21),key=b[25]===1,w=v.getUint16(26),h=v.getUint16(28);
  if(n<=this.seq||w<64||h<64||Math.max(w,h)>1920||Math.min(w,h)>1280||b[30]>120)return;
  if(!key&&(n!==this.seq+1||this.waitKey||!this.decoder)){
   if(!this.waitKey)this.dropDecoder();
   this.requestKey();return
  }
  // At 120 Hz the usual three-frame queue covers just 25 ms. Give
  // MediaCodec time to start without repeatedly tearing it down. Keep
  // a short contiguous IDR chain for one asynchronous configure retry.
  const first=this.startup;
  if(!key&&(first?first.chunks.length>=12||first.bytes+buf.byteLength>524288:this.decoder.decodeQueueSize>3)){
   this.requestKey();return
  }
  const data=b.subarray(HEADER);
  try{
   let config;
   if(key){
    const codec=codecString(data);
    if(!codec)return this.fail();
    const spec=codec+'-'+w+'x'+h;
    if(!this.decoder||this.spec!==spec){
     this.dropDecoder();this.spec=spec;
     config={codec,codedWidth:w,codedHeight:h,optimizeForLatency:true}
    }else if(this.decoder.decodeQueueSize>3){this.requestKey();return}
   }
   this.waitKey=false;this.seq=n;
   // The pipe delivers an owned ArrayBuffer. Transfer it where supported
   // to avoid copying the access unit again on the UI thread.
   const chunk=new EncodedVideoChunk({timestamp:n*10000,type:key?'key':'delta',data,transfer:[buf]});
   if(config)return this.openDecoder(config,[chunk]);
   if(first){
    if(key)this.startup={chunks:[chunk],bytes:chunk.byteLength};
    else{first.chunks.push(chunk);first.bytes+=chunk.byteLength}
   }
   if(this.decodeSince==null)this.decodeSince=clock();
   this.decoder.decode(chunk)
  }catch{this.retryDecoder()}
 }
 output(frame){
  if(!this.enabled||!this.epoch){frame.close();return}
  if(this.pending){this.pending.close();this.skipped++}
  this.pending=frame;
  // A decoded frame that missed vsync would otherwise spend almost an
  // entire extra refresh waiting for rAF. Submit immediately on a clear
  // lane. Bursts are still coalesced to one pending frame.
  if(!this.frameId){
   const elapsed=clock()-this.lastShown;
   if(this.drawReady&&elapsed>=820/this.hz)this.paint();
   else this.frameId=requestAnimationFrame(()=>this.paint())
  }
 }
 paint(){
  this.frameId=0;const f=this.pending;this.pending=null;
  if(!f)return;
  try{
   if(!this.enabled||!this.epoch)return;
   const c=this.c,s=c.canvas,w=f.displayWidth,h=f.displayHeight;
   if(!w||!h||w*h>2560*1440)return this.fail();
   if(s.width!==w||s.height!==h){s.width=w;s.height=h}
   const context=this.context||(this.context=s.getContext('2d',{alpha:false,desynchronized:true}));
   context.drawImage(f,0,0,w,h);this.drawReady=true;
   if(s.hidden){c.clearJpeg();s.hidden=false;c.spinner.hidden=true}
   const t=this.lastShown=c.lastImage=clock();
   // Don't rewrite the hidden DOM attribute every time the canvas
   // advances while video and call overlays share the compositor.
   if(c.waitSince||!c.hint?.hidden){c.waitSince=0;c.waitNote()}
   this.drawn++;c.countScreen?.(w,h);
   if(t-this.lastReport>=180){
    const slow=this.skipped>=2&&this.skipped>this.drawn*.30;
    c.data('report',{v:this.epoch,n:Math.round(f.timestamp/10000),slow:+(slow||!!c.phone?.congested&&this.drawn>13),call:+this.busy()});
    this.lastReport=t;this.drawn=this.skipped=0
   }
  }catch{this.fail()}
  finally{f.close()}
 }
}
