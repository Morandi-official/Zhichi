// A lane transports pictures only. Keep independent flow control for the
// two cameras and the game, and never queue an encoded image for a retry.
const received=new Uint8Array([1]);
const clock=()=>performance.now();
// Local annotation only. The lane copies a sequence and a callback into
// the FIFO, never the compressed picture. A close discards all callbacks.
const recovery=new WeakMap();
export function onPictureLoss(packet,seq,retry){
 recovery.set(packet,{seq,retry})
}
export function pictureKind(bytes){
 if(bytes[0]===70&&bytes[1]!==2)return 'G';
 if(bytes[0]===67&&bytes[1]!==2&&bytes[1]!==5)return 'C';
}
export class VideoLane{
 constructor(owner,ticket){
  this.owner=owner;this.control=owner.ws;this.kind=ticket[0];
  this.flight=[];this.bytes=0;this.floor=Infinity;
  this.busyUntil=this.rise=0;this.opened=clock();
  const w=this.socket=owner.openBrowse();
  w.binaryType='arraybuffer';
  w.onopen=()=>this.valid()?w.send(ticket):this.close();
  w.onclose=w.onerror=()=>this.close();
  w.onmessage=({data})=>{
   if(!this.valid())return this.close();
   if(!this.live&&data==='ready'){this.live=true;return}
   if(!this.live||!(data instanceof ArrayBuffer))return this.close();
   const b=new Uint8Array(data);
   if(b.length===1){
    const q=this.flight.shift();
    if(!q||!(b[0]===1||b[0]===2))return this.close();
    this.bytes-=q.size;
    // 2 explicitly means the server did not forward this picture. Ask
    // this encoder for a fresh reference without waiting a second RTT.
    if(b[0]===2&&q.loss)q.loss.retry(q.loss.seq);
    const now=clock(),elapsed=now-q.at;
    this.floor=Math.min(this.floor+.2,elapsed);
    const extra=elapsed-this.floor;
    this.rise=extra>60?this.rise+1:Math.max(0,this.rise-1);
    if(extra>135||this.rise>=3||b[0]===2){
     this.busyUntil=now+(b[0]===2?1600:950);this.rise=0
    }
    return
   }
   if(b.length<=8||b.length>98304||pictureKind(b)!==this.kind)return this.close();
   // Acknowledge delivery, not presentation. A stuck consumer is bounded
   // independently at the decoder. Old control connections cannot deliver.
   if(w.readyState===1)w.send(received);
   this.owner.ev.media?.(data)
  }
 }
 valid(){
  return this.owner.ws===this.control&&this.control?.readyState===1&&
   !this.owner.hidden&&this.owner.lanes[this.kind]===this
 }
 close(){
  if(this.owner.lanes[this.kind]===this)delete this.owner.lanes[this.kind];
  this.live=false;this.flight.length=0;this.bytes=0;
  const w=this.socket;
  w.onopen=w.onmessage=w.onclose=w.onerror=null;
  if(w.readyState<2)w.close()
 }
 get busy(){return clock()<this.busyUntil}
 get pending(){
  if(!this.live||this.socket.readyState!==1)return Infinity;
  const q=this.flight[0],t=clock();
  if(q&&(this.flight.length>=24||this.bytes>=240*1024||
      t-q.at>Math.min(460,Math.max(175,this.floor+120)))){
   this.busyUntil=t+1500;
   return Infinity
  }
  return this.socket.bufferedAmount
 }
 check(){
  if(!this.live&&clock()-this.opened>9000||this.flight.length&&clock()-this.flight[0].at>2300)this.close()
 }
 send(b){
  if(!this.valid()||b.length>98304||this.pending>32768||this.bytes+b.length>272*1024)return false;
  const now=clock();
  this.socket.send(b);
  this.flight.push({size:b.length,at:now,loss:recovery.get(b)});this.bytes+=b.length;
  return true
 }
}
