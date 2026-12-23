import {Uplink,Downlink} from './games/flash/media.js';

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

export class BoardCaster{
 constructor(net,session){
  this.net=net;
  this.session=session;
  this.vp=!!net.vp;
  this.portrait=net.game==='air'||net.game==='sand';
  // An invitation can be accepted while the embedded renderer is loading.
  // Postpone codec creation until we know the first nonzero canvas size.
  const {canvas}=session;
  const [w,h]=canvas?.width&&canvas.height?sizeOf(canvas,this.vp,false,this.portrait):[0,0];
  this.up=new Uplink({
   board:true,round:net.round,
   calling:()=>net.calling?.(),pressured:()=>net.pressured?.(),
   pending:()=>net.pending(),write:bytes=>net.write(bytes)
  },w,h);
  if(w)this.up.codec(this.vp)
 }
 refresh(vp){
  if(this.closed)return;
  if(vp!=null)this.vp=!!vp;
  if(this.up.width)this.up.codec(this.vp);
  this.up.refresh(true);
  this.up.due=0
 }
 // Called by the running game immediately after a complete board draw.
 // Avoid both a second animation loop and GPU copies for frames we'd drop.
 afterDraw(time){
  if(this.closed)return;
  const up=this.up,src=this.session.canvas;
  up.net.perf?.paint(time);
  if(!src?.width||!src.height||time<up.due-(up.vp?12:2)||up.vp?.encodeQueueSize||(!up.vp&&up.capturing))return;
  if(!up.width){
   [up.width,up.height]=sizeOf(src,this.vp,false,this.portrait);
   up.codec(this.vp)
  }
  const q=this.net.pending();
  if(q>24000||this.net.pressured?.())up.busyUntil=Math.max(up.busyUntil,time+4000);
  if(q>32000)return;
  const busy=time<up.busyUntil;
  const [w,h]=sizeOf(src,!!up.vp,busy,this.portrait);
  if(w!==up.width||h!==up.height){
   // Keep the audio path, sequence numbers and stream ID across resizes.
   const restart=!!up.vp;
   if(restart)up.codec(false);
   up.width=w;up.height=h;
   if(restart)up.codec(true);
   up.refresh()
  }
  let surface=src;
  if(src.width!==w||src.height!==h){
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
  up.video(surface,time,0,!!up.vp)
 }
 close(){
  if(this.closed)return;
  this.closed=true;
  this.up.close();
  this.up.net=null;
  if(this.scaled)this.scaled.width=this.scaled.height=0;
  this.ctx=this.scaled=this.session=this.net=null
 }
}

const STALL=1600;

export class GameViewer extends Downlink{
 constructor(net,canvas,desk){
  const board=net.board??['air','drift','sand'].includes(net.game);
  const link={
   board,game:net.game,round:net.round,sync:()=>net.sync(this.supported()),
   ready:()=>net.ready(),stall:()=>net.stall()
  };
  // SoundDesk creates its bus lazily and may replace it on resume.
  super(link,{mem:{mute:false},get audio(){return desk?.bus}});
  this.hear=net.hear;
  this.canvas=canvas;
  this.ctx=canvas.getContext('2d',{alpha:false,desynchronized:true})||canvas.getContext('2d');
  this.status='waiting';
  this.opened=performance.now();
  this.timer=setTimeout(()=>this.watch(),STALL)
 }
 sound(data){
  if(this.hear){this.hear();this.hear=null}
  super.sound(data)
 }
 supported(){return this.decoder&&!this.closed?1:0}
 receive(bytes){
  if(this.closed||!(bytes instanceof ArrayBuffer))return;
  if(bytes.byteLength>=9&&bytes.byteLength<=98304){
   const v=new DataView(bytes);
   if(v.getUint8(0)===70&&v.getUint16(2)===(this.net.round&65535)&&[3,4].includes(v.getUint8(1))){
    this.lastVP=performance.now()
   }
  }
  super.receive(bytes)
 }
 // Paint the newest decoded frame directly. Release the decoder's surface
 // immediately; the viewer never simulates or accepts game input.
 put(frame){
  try{
   if(this.closed||!this.ctx)return;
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
 watch(){
  if(this.closed)return;
  const now=performance.now(),gap=now-(this.lastAt||this.opened);
  if(gap>=STALL){
   if(this.status!=='stalled'){
    this.status='stalled';
    this.net.stall()
   }
   if(this.closed)return;
   // A broken decoder can still appear configured. Only disable VP8 when
   // packets keep arriving but the decoder cannot produce a picture.
   if(this.decoder&&gap>4400&&now-this.lastVP<STALL)this.fallback();
   else this.requestKey()
  }
  if(!this.closed)this.timer=setTimeout(()=>this.watch(),gap>=STALL?720:Math.max(1,STALL-gap))
 }
 close(){
  if(this.closed)return;
  clearTimeout(this.timer);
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
