import {onPictureLoss} from './video-lane.js';
import {codecFromSps,hardware} from './calls/hardware.js';
import {Uplink,Downlink,RABBIT_AVC} from './games/flash/media.js';

// Keep the original aspect ratio. Only extreme ratios or undersized sources
// need padding to meet the decoder's minimum dimensions.
function sizeOf(canvas,vp,busy,portrait=false){
 const maxW=Math.min(portrait?720:1280,vp?(busy?960:1280):(busy?640:854));
 const vertical=canvas.height>canvas.width;
 const maxH=vertical?(vp?(busy?720:1000):(busy?520:640)):vp?(busy?540:720):(busy?360:480);
 const scale=Math.min(1,maxW/canvas.width,maxH/canvas.height);
 const h=Math.max(120,2*Math.round(canvas.height*scale/2));
 return [Math.max(160,2*Math.round(canvas.width*scale/2)),h]
}

const boardRetry=[1500,4000,10000,30000];
export class BoardCaster{
 constructor(net,session){
  this.net=net;
  this.session=session;
  this.vp=!!net.vp;
  this.portrait=net.game==='air'||net.game==='sand';
  this.start(session.canvas)
 }
 // Switching between the two embedded games replaces the canvas, not
 // the surrounding session. A hidden canvas may never return its last
 // encode or toBlob callback. Retire its entire queue before measuring
 // load on the new canvas, even if both canvases have the same size.
 start(canvas,retry=false){
  const previous=this.up,net=this.net;
  previous?.close();
  this.canvas=canvas;this.retryAt=this.delivered=this.recovered=0;
  this.prevDraw=-Infinity;
  if(!retry)this.retries=this.nextStill=this.noStillUntil=0;
  // Invitation during initial load: wait for nonzero dimensions.
  const [w,h]=canvas?.width&&canvas.height?sizeOf(canvas,this.vp,false,this.portrait):[0,0];
  this.up=new Uplink({
   board:true,round:net.round,
   calling:()=>net.calling?.(),pressured:()=>net.pressured?.(),
   pending:()=>net.pending(),write:bytes=>{
    if(this.closed||this.canvas!==this.session.canvas||!net.write(bytes))return false;
    if((bytes[1]===3||bytes[1]===4)&&++this.delivered===60)this.retries=0;
    return true
   }
  },w,h);
  if(previous){
   this.up.seq=previous.seq;this.up.audioSeq=previous.audioSeq;
   this.up.net.perf=previous.net.perf
  }
  if(w)this.up.codec(this.vp)
 }
 refresh(vp){
  if(this.closed)return;
  if(vp!=null)this.vp=!!vp;
  if(this.session.canvas!==this.canvas){this.start(this.session.canvas);return}
  if(this.up.width)this.up.codec(this.vp);
  this.up.refresh(true);
  this.up.due=0
 }
 // Last resort for an overloaded WebGL board: if VP8 has stopped AND
 // toBlob is stuck waiting for idle time, send a small current image.
 // Limit main-thread work separately from the frame freshness deadline.
 // A slow readback must not turn into a loop blocking the call or input.
 still(surface,time){
  const up=this.up,net=up.net,prefix='data:image/jpeg;base64,';
  this.nextStill=time+(this.net.calling?.()?540:340);
  const start=performance.now();
  if(start-time>175||net.pending()>14000)return;
  try{
   const data=surface.toDataURL('image/jpeg',.67);
   if(!data.startsWith(prefix)||data.length>64000)return;
   const raw=atob(data.slice(prefix.length));
   if(!raw.length)return;
   const out=new Uint8Array(raw.length+8),view=new DataView(out.buffer);
   out[0]=70;out[1]=1;view.setUint16(2,net.round);
   for(let i=0;i<raw.length;i++)out[i+8]=raw.charCodeAt(i);
   const elapsed=performance.now()-time;
   if(elapsed>180||net.pending()>14000)return;
   view.setUint32(4,++up.seq);
   if(net.write(out))net.perf?.video(up.width,up.height,3,false,elapsed,out.byteLength)
  }catch{this.noStillUntil=Infinity}
  finally{
   const cost=performance.now()-start;
   if(cost>10)this.noStillUntil=Math.max(this.noStillUntil,time+(cost>20?5000:1200))
  }
 }
 // Called by the running game immediately after a complete board draw.
 // Avoid both a second animation loop and GPU copies for frames we'd drop.
 afterDraw(time){
  if(this.closed)return;
  const src=this.session.canvas;
  if(!src?.width||!src.height)return;
  // The RAF timestamp predates drawing. Measure the actual completed
  // surface, still including every copy and encode in its freshness limit.
  time=Math.max(time,performance.now());
  if(src!==this.canvas){
   if(!this.canvas&&!this.up.width)this.canvas=src;
   else this.start(src)
  }
  // A busy browser may starve both a software codec and idle-time JPEG
  // callbacks. Probe only on a fresh board draw with room to send a key.
  if(this.up.failed&&this.vp&&this.retries<boardRetry.length){
   if(!this.retryAt)this.retryAt=time+boardRetry[this.retries];
   // A single long task raises the congestion flag for up to eight
   // seconds. Once the game is drawing steadily again, do not keep
   // a starving JPEG stream locked there solely on this old signal.
   // Never bypass voice priority or a congested media socket.
   this.recovered=time-this.prevDraw<60?Math.min(8,this.recovered+1):0;
   this.prevDraw=time;
   const queued=this.net.pending();
   const fresh=this.recovered===8&&queued<6000&&
    !this.net.calling?.()&&(time<this.up.slowJpegUntil||
     this.up.capturing&&time-this.up.jpegAt>350);
   if(time>=this.retryAt&&queued<24000&&(!this.net.pressured?.()||fresh)){
    this.retries++;this.start(src,true)
   }
  }
  const up=this.up;
  up.net.perf?.paint(time);
  if(!up.dueNow(time,!!up.vp))return;
  // WebView may never schedule an idle toBlob callback under continuous
  // drawing. A pending socket or healthy hardware encoder always wins.
  const starved=!up.vp&&(time<up.slowJpegUntil||up.capturing&&time-up.jpegAt>350);
  const still=starved&&time>=this.noStillUntil;
  if(still?time<this.nextStill:!up.vp&&up.capturing)return;
  if(!up.width){
   [up.width,up.height]=sizeOf(src,this.vp,false,this.portrait);
   up.codec(this.vp)
  }
  const q=this.net.pending();
  if(q>24000||this.net.pressured?.())up.busyUntil=Math.max(up.busyUntil,time+4000);
  if(q>(still?14000:32000)||up.vp&&!up.canEncode(time))return;
  const busy=still||time<up.busyUntil;
  let [w,h]=sizeOf(src,!!up.vp,busy,this.portrait);
  if(still&&w*h>205000){
   const scale=Math.sqrt(204800/(w*h));
   w=Math.max(160,2*Math.floor(w*scale/2));h=Math.max(120,2*Math.floor(h*scale/2))
  }
  if(w!==up.width||h!==up.height){
   // Keep the audio path, sequence numbers and stream ID across resizes.
   const restart=!!up.vp;
   if(restart)up.codec(false);
   up.width=w;up.height=h;
   if(restart)up.codec(true);
   up.refresh()
  }
  let surface=src;
  // Let the encoder handle small adjustments to a nearly exact WebGL
  // stage. Large downscales and letterboxing still use the small canvas.
  const direct=up.vp&&this.net.game==='sand'&&src.height<=h*1.15&&
   Math.abs(src.width/src.height-w/h)<.006;
  if(still||(src.width!==w||src.height!==h)&&!direct){
   const c=this.scaled??=document.createElement('canvas');
   if(c.width!==w||c.height!==h){c.width=w;c.height=h}
   const ctx=this.ctx??=c.getContext('2d',{alpha:false});
   if(!ctx)return;
   const scale=Math.min(w/src.width,h/src.height);
   const dw=Math.round(src.width*scale),dh=Math.round(src.height*scale);
   const pad=w-dw>1||h-dh>1;
   if(pad){
    ctx.fillStyle='#000';
    ctx.fillRect(0,0,w,h)
   }
   ctx.imageSmoothingEnabled=true;
   ctx.drawImage(src,pad?Math.floor((w-dw)/2):0,pad?Math.floor((h-dh)/2):0,pad?dw:w,pad?dh:h);
   surface=c
  }
  if(still&&surface===this.scaled&&w*h<=205000&&surface.toDataURL){
   this.still(surface,time);return
  }
  up.video(surface,time,0,!!up.vp)
 }
 close(){
  if(this.closed)return;
  this.closed=true;
  this.up.close();
  this.up.net=null;
  if(this.scaled)this.scaled.width=this.scaled.height=0;
  this.ctx=this.scaled=this.canvas=this.session=this.net=null
 }
}

// Sand-only F/3 (key) and F/4 (delta) use a tag before Annex B, width and
// height. This tag cannot be a VP8 key frame (wrong sync code). Keep F/1
// JPEG on devices without WebCodecs, after decoder failure, or if an older
// viewer keeps asking for keys. No extra socket or game state on the guest.
const SAND_AVC=0x53415631,MAX_FRAME=98304;
function fitsSand(w,h){
 return Number.isInteger(w)&&Number.isInteger(h)&&w>=160&&w<=720&&h>=120&&h<=1000&&!(w%2||h%2)
}
export class NativeSandCaster {
 constructor(net,sand,live){
  this.nativeSand=true;
  this.sand=sand;
  this.up={net};
  this.live=live;
  this.seq=0;this.refreshes=0;
  this.avc=!!net.vp;
  this.lost=seq=>{
   if(this.closed||!this.avc||this.waitKey||seq<this.lastSentKey)return;
   this.waitKey=true;
   this.sand.codec(true)
  };
  sand.shareVideo((data,w,h,ms,kind)=>this.frame(data,w,h,ms,kind));
  sand.codec(this.avc)
 }
 refresh(vp){
  if(this.closed)return;
  // A decoder can accept configure() and then never deliver a frame.
  // A single gap requires an IDR, not permanent fallback.
  const now=performance.now();
  if(this.lastAVC&&now-this.lastAVC<2400){
   this.refreshes=now-this.requested<2300?this.refreshes+1:1;
   this.requested=now
  }
  if(vp===0||this.refreshes>=3)this.avc=false;
  this.sand.codec(this.avc)
 }
 frame(data,w,h,ms,kind){
  if(this.closed||!this.live()||!fitsSand(w,h))return false;
  const binary=kind==='K'||kind==='D';
  if(binary?!(data instanceof Uint8Array):typeof data!=='string')return false;
  const key=binary?kind==='K':data.startsWith('K:'),avc=binary||key||data.startsWith('D:');
  if(avc&&!this.avc)return false;
  const net=this.up.net,head=avc?16:8,pending=net.pending();
  // A dropped P packet invalidates every delta after it. Request an IDR
  // without making the viewer wait for a timeout or decode broken frames.
  if(avc&&(pending>27000||this.waitKey&&!key)){
   if(!this.waitKey)this.sand.codec(true);
   this.waitKey=true;return false
  }
  if(pending>27000||data.length>2+Math.ceil((MAX_FRAME-head)/3)*4)return false;
  let bytes=data;
  if(!binary)try{
   const encoded=avc?data.slice(2):data;
   if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(encoded);
   else{
    const raw=atob(encoded);bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
   }
  }catch{return false}
  if(bytes.length+head>MAX_FRAME||bytes.length<4)return false;
  if(avc){
   if(bytes[0]||bytes[1]||!(bytes[2]===1||!bytes[2]&&bytes[3]===1))return false
  }else if(bytes[0]!==255||bytes[1]!==216)return false;
  const out=new Uint8Array(head+bytes.length),v=new DataView(out.buffer);
  out[0]=70;out[1]=avc?(key?3:4):1;
  v.setUint16(2,net.round&65535);v.setUint32(4,++this.seq);
  if(avc){
   v.setUint32(8,SAND_AVC);v.setUint16(12,w);v.setUint16(14,h);
   onPictureLoss(out,this.seq,this.lost);
   this.lastAVC=performance.now()
  }
  out.set(bytes,head);
  if(!net.write(out)){
   if(avc){this.waitKey=true;this.sand.codec(true)}
   return false
  }
  if(key){this.waitKey=false;this.lastSentKey=this.seq}
  net.perf?.video(w,h,avc?1:3,avc,ms,out.byteLength);
  return pending<14000&&!net.pressured?.()
 }
 close(){
  if(this.closed)return;
  this.closed=true;
  this.sand.shareVideo(null);
  this.sand=this.live=this.up.net=null
 }
}

const STALL=1600;

export class GameViewer extends Downlink{
 constructor(net,canvas,desk){
  const board=net.board??['air','drift','sand'].includes(net.game);
  const link={
   board,spectator:true,game:net.game,round:net.round,deferVP:net.game==='rabbit'&&!!net.avc,
   rabbitScale:net.game==='rabbit'&&!!net.avc,
   // A decoder error may race a pause, when refresh messages are muted.
   // Repeat the downgrade on resume and subsequent key requests.
   sync:(vp,avc)=>net.sync(vp??this.supported(),net.game==='rabbit'&&this.avcFailed?0:avc),
   ready:()=>net.ready(),stall:()=>net.stall()
  };
  // SoundDesk creates its bus lazily and may replace it on resume.
  super(link,{mem:{mute:false},get audio(){return desk?.bus}});
  this.hear=net.hear;
  this.canvas=canvas;
  this.ctx=canvas.getContext('2d',{alpha:false,desynchronized:true})||canvas.getContext('2d');
  this.status='waiting';
  this.opened=performance.now();
  this.stallMs=net.game==='rabbit'?600:STALL;
  this.timer=setTimeout(()=>this.watch(),this.stallMs)
 }
 sound(data){
  if(this.hear){this.hear();this.hear=null}
  super.sound(data)
 }
 supported(){return !this.closed&&(this.decoder||this.avc||this.net.deferVP&&!this.avcFailed||this.avcAuto&&!this.avcFailed)?1:0}
 enableVP(){
  this.net.deferVP=false;
  this.closeAVC();this.activeHW=false;this.need=true;
  if(!this.decoder&&globalThis.VideoDecoder&&globalThis.EncodedVideoChunk)this.startDecoder()
 }
 closeAVC(){
  const old=this.avc;this.avc=null;
  try{old?.close()}catch{}
 }
 failAVC(){
  if(this.closed)return;
  this.closeAVC();
  this.need=true;
  if(this.net.game==='rabbit'){
   this.avcFailed=true;
   this.enableVP();
   this.net.sync(this.decoder?1:0,0);
   return
  }
  if(this.avcHW)this.avcAuto=true;
  else this.avcFailed=true;
  this.net.sync(this.avcFailed?0:1)
 }
 receiveAVC(v,key,now){
  const w=v.getUint16(12),h=v.getUint16(14),seq=v.getUint32(4);
  if(this.avcFailed||!(this.net.game==='rabbit'?this.validSize(w,h):fitsSand(w,h)))return;
  this.net.perf?.incoming(seq,v.byteLength);
  const bytes=new Uint8Array(v.buffer,16);
  const busy=this.fullDecoder(this.avc,key&&(this.need||seq!==this.seq+1));
  if(!key&&(!this.avc||this.need||busy||seq!==this.seq+1||w!==this.aw||h!==this.ah)){
   this.missingReference();return
  }
  if(key){
   const spec=codecFromSps(bytes);
   if(!spec){if(this.net.deferVP)this.failAVC();else this.refresh();return}
   if(!this.avc||this.spec!==spec||this.aw!==w||this.ah!==h||busy){
    // Release VP8 and stale still-frame jobs before claiming another codec.
    super.fallback();this.closeAVC();this.decodeTickets.length=0;
    this.latest=this.activeJob=null;
    this.avcHW=!this.avcAuto;
    this.aw=w;this.ah=h;this.spec=spec;
    try{
     const decoder=this.avc=new VideoDecoder({
      output:frame=>{
       if(this.closed||this.avc!==decoder||!this.usable(frame.timestamp)||
          frame.displayWidth!==w||frame.displayHeight!==h){frame.close();return}
       this.net.perf?.decoded(Math.round(frame.timestamp/33333),w,h,1,this.avcHW);
       this.put(frame)
      },
      error:()=>{if(this.avc===decoder)this.failAVC()}
     });
     decoder.configure({codec:spec,codedWidth:w,codedHeight:h,optimizeForLatency:true,
      ...(this.avcHW?{hardwareAcceleration:hardware}:{})})
    }catch{this.failAVC();return}
   }
   this.need=false;this.still=false;this.tailUntil=0;this.floor=seq*33333
  }
  this.incoming('avc',now);this.seq=seq;this.decodeTickets.push(seq*33333);
  try{
   this.avc.decode(new EncodedVideoChunk({type:key?'key':'delta',timestamp:seq*33333,data:bytes}))
  }catch{this.failAVC()}
 }
 receive(bytes){
  if(this.closed||!(bytes instanceof ArrayBuffer))return;
  if(bytes.byteLength>=9&&bytes.byteLength<=98304){
   const v=new DataView(bytes);
   if(v.getUint8(0)!==70||v.getUint16(2)!==(this.net.round&65535))return;
   const kind=v.getUint8(1);
   if(kind===3||kind===4){
    if(v.byteLength>20){
     const tag=v.getUint32(8);
     if(this.net.game==='rabbit'&&tag===RABBIT_AVC){
      if(this.net.deferVP)this.receiveAVC(v,kind===3,performance.now());
      return
     }
     if(this.net.game==='sand'&&tag===SAND_AVC){
      this.receiveAVC(v,kind===3,performance.now());return
     }
    }
    if(kind===3&&(this.net.game==='sand'||this.net.deferVP)&&!this.decoder&&v.byteLength>=18&&
       this.validSize(v.getUint16(14,true)&16383,v.getUint16(16,true)&16383)){
     // A codec change can occur without leaving the spectator room.
     this.enableVP();
     if(!this.decoder)this.net.sync(0)
    }
    this.incoming('vp',performance.now())
   }else if(kind===1&&this.avc)this.closeAVC()
  }
  super.receive(bytes)
 }
 // Paint the newest decoded frame directly. Release the decoder's surface
 // immediately; the viewer never simulates or accepts game input.
 put(frame){
  try{
   if(this.closed||!this.ctx)return;
   // On a burst, skip redundant GPU uploads inside one display
   // interval. Always paint the last picture in a decoded run.
   if(this.status==='ready'&&frame.timestamp<this.seq*33333&&
      performance.now()-this.lastAt<6)return;
   const w=frame.displayWidth||frame.width,h=frame.displayHeight||frame.height;
   if(!this.validSize(w,h))return;
   if(this.canvas.width!==w||this.canvas.height!==h){
    this.canvas.width=w;this.canvas.height=h
   }
   this.ctx.drawImage(frame,0,0,w,h)
  }finally{frame.close()}
  this.lastAt=performance.now();
  this.net.perf?.paint(this.lastAt);
  if(this.status!=='ready'){
   this.status='ready';
   this.net.ready()
  }
 }
 fallback(){
  const had=!!this.decoder;
  super.fallback();
  if(had&&!this.closed&&this.canvas)this.net.sync(0)
 }
 // Time spent loading a different scene or waiting on a paused host
 // says nothing about the decoder. Start its watchdog with fresh input.
 incoming(kind,now){
  if(kind!==this.inputKind||now-this.inputAt>=STALL)this.inputStart=now;
  this.inputKind=kind;this.inputAt=now
 }
 watch(){
  if(this.closed)return;
  const now=performance.now(),gap=now-(this.lastAt||this.opened);
  if(gap>=this.stallMs){
   if(this.status!=='stalled'){
    this.status='stalled';
    this.net.stall()
   }
   if(this.closed)return;
   // A broken decoder can still appear configured. Only disable VP8 when
   // packets keep arriving but the decoder cannot produce a picture.
   const blocked=now-this.inputAt<STALL?Math.min(gap,now-this.inputStart):0;
   if(this.avc&&this.inputKind==='avc'&&blocked>(this.net.deferVP?1200:2900))this.failAVC();
   else if(this.decoder&&this.inputKind==='vp'&&blocked>(this.net.game==='rabbit'?1800:4400))this.fallback();
   else this.requestKey()
  }
  if(!this.closed)this.timer=setTimeout(()=>this.watch(),gap>=this.stallMs?Math.min(720,this.stallMs):Math.max(1,this.stallMs-gap))
 }
 close(){
  if(this.closed)return;
  clearTimeout(this.timer);this.closeAVC();
  super.close();
  for(const voice of this.voices){
   voice.onended=null;
   try{voice.disconnect()}catch{}
  }
  this.voices.clear();
  this.ctx?.clearRect(0,0,this.canvas.width,this.canvas.height);
  this.canvas=this.ctx=this.fx=this.net=null
 }
}
