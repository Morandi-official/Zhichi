// Direct music pictures reuse the same Annex B decoder, reference recovery
// and latest-frame compositor as BT. Track selection stays in CarFollower.
import {BrowseVideo} from './browse-video.js';

export class CarVideo {
 constructor(room){
  this.room=room;this.queued=[];this.next=0;this.last=-Infinity;
  this.canvas=document.createElement('canvas');this.canvas.hidden=true;
  this.canvas.setAttribute('aria-hidden','true');
  room.view.append(this.canvas);
  const bytes=new Uint8Array(room.sid.match(/../g).map(x=>parseInt(x,16)));
  this.adapter={
   active:true,host:false,detail:true,mode:'browse',bytes,canvas:this.canvas,
   get phone(){return room.party?.phone},
   call(){},clearJpeg(){},spinner:{hidden:true},hint:{hidden:true},
   countScreen:()=>{
    if(!this.valid())return;
    this.last=room.lastFrame=performance.now();room.image.hidden=true;
   },
   data:(type,d)=>{
    if(!this.valid())return;
    if(type==='report')this.feedback(d.key?-1:d.n,!!d.slow||this.pressure());
    if(type==='ready'&&d.avc===0){
     if(!d.retry||this.retried)return this.stop();
     this.retried=true;this.retryAt=performance.now()+3000;
    }
   }
  };
  this.decoder=new BrowseVideo(this.adapter,60);
 }
 valid(){return !this.stopped&&this.room.live&&this.room.valid(false)}
 pressure(){
  const phone=this.room.party.phone;
  return !!phone?.urgent
 }
 feedback(n,slow){
  if(!this.valid())return;
  this.next=performance.now()+470;
  this.room.api('motion',{sid:this.room.sid,n,slow})
 }
 tick(){
  if(!this.valid())return;
  const now=performance.now();
  if(this.retryAt){
   if(now<this.retryAt)return;
   this.retryAt=0;this.decoder.close();this.decoder=new BrowseVideo(this.adapter,60);
   this.feedback(-1,false)
  }
  if(this.decoder?.decodeSince!=null&&now-this.decoder.decodeSince>800){
   this.decoder.retryDecoder()
  }
  if(now>=this.next)this.feedback(0,this.pressure())
 }
 jpeg(){
  if(this.valid()&&performance.now()-this.last<1100)return false;
  this.canvas.hidden=true;this.room.image.hidden=false;
  return true
 }
 stop(){
  if(this.stopped)return;
  this.stopped=true;this.adapter.active=false;
  this.decoder?.close();
  this.canvas.hidden=true;this.room.image.hidden=false;
  for(const r of this.queued){clearTimeout(r.timer);r.abort.abort()}
  this.queued.length=0
 }
 read({key,sid}={}){
  if(this.retryAt||!this.valid()||sid!==this.room.sid||!/^[a-f0-9]{32}$/.test(key))return;
  // Intercepted local GETs can finish out of order. Retain only a few
  // in-flight references, expire them independently, never sort by arrival.
  if(this.queued.length>=5){
   const expired=this.queued.shift();
   clearTimeout(expired.timer);expired.abort.abort();
   this.decoder.requestKey()
  }
  const r={at:performance.now(),abort:new AbortController()};
  this.queued.push(r);
  const done=data=>{
   if(!this.valid()||r.done||!this.queued.includes(r))return;
   r.done=true;r.data=data;clearTimeout(r.timer);
   while(this.queued[0]?.done&&this.valid()){
    const item=this.queued.shift();
    if(!item.data||performance.now()-item.at>100)this.decoder.requestKey();
    else this.consume(item.data)
   }
  };
  r.timer=setTimeout(()=>{r.abort.abort();done(null)},95);
  fetch('/ui/_duo_frame/'+key,{mode:'same-origin',cache:'no-store',credentials:'omit',
   redirect:'error',signal:r.abort.signal})
   .then(res=>res.ok?res.arrayBuffer():null).then(done,()=>done(null))
 }
 consume(buf){
  if(!this.valid()||!(buf instanceof ArrayBuffer)||buf.byteLength<36||buf.byteLength>98304)return;
  const b=new Uint8Array(buf),view=new DataView(buf);
  if(b[0]!==86||!this.adapter.bytes.every((v,i)=>b[i+1]===v))return;
  const epoch=view.getUint32(17);
  if(!epoch)return;
  if(epoch!==this.decoder.epoch){
   if(b[25]!==1){this.decoder.requestKey();return}
   this.decoder.generation(epoch)
  }
  this.decoder.decode(buf)
 }
}
