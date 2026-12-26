// bMode 3 uses two independent players. Only account for intervals observed
// on this device. A deliberate pause or background gap is not a rebuffer.
// This class knows no media identifier and never forwards a value to a peer.
export class PlaybackMeter {
 constructor(){this.reset()}
 reset(){
  this.run=this.blocked=this.measured=this.frames=this.skips=this.drops=0;
  this.format=null
 }
 advance(at){
  const dt=at-this.at;
  if(dt>0&&dt<=600){
   if(this.running)this.run+=dt;
   else if(this.waiting)this.blocked+=dt
  }
  this.at=at
 }
 update(p,at,raw){
  this.advance(at);
  this.running=p.play&&p.ready&&p.running;
  this.waiting=p.play&&!this.running;
  this.source=p.live?3:p.cached?2:1;
  if(!this.running||!Array.isArray(raw)||raw.length!==8||!raw.every(Number.isSafeInteger))return;
  const [w,h,tenths,hw,elapsed,frames,skips,drops]=raw;
  if(w<1||h<1||w>8192||h>8192||tenths<0||tenths>4800||![0,2,3].includes(hw)||
     elapsed<400||elapsed>1200||frames<0||frames>600||skips<0||drops<0||skips>65535||drops>65535)return;
  this.format={w,h,tenths,hw};
  this.measured+=elapsed;this.frames+=frames;this.skips+=skips;this.drops+=drops
 }
 write(out,t){
  this.advance(t);
  out.bSource=this.source;
  out.bRunMs=Math.min(15000,Math.round(this.run));
  out.bBufferMs=Math.min(15000-out.bRunMs,Math.round(this.blocked));
  if(this.format){
   const {w,h,tenths,hw}=this.format;
   // Last selected track format, independently measured Media3 render
   // submissions per second and decoder counter deltas. Not display FPS.
   out.bW=w;out.bH=h;out.bHw=hw;
   if(tenths)out.bSrcFps=tenths/10;
   out.bFps=Math.min(480,Math.round(this.frames*10000/this.measured)/10);
   out.bDropN=Math.min(65535,this.drops);out.bSkipN=Math.min(65535,this.skips)
  }
  this.reset()
 }
}
export const stalled=p=>!p.ready||!!p.play&&!p.running;
