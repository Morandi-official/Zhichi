// A continuous mono render path for the WSS fallback. Keep the DSP
// independent of the UI thread. Older WebViews use the same two classes
// with a ScriptProcessor instead of scheduling 50 separate sources/sec.
export class VoiceCapture{
 constructor(hz,send){
  this.size=Math.round(hz/50);
  this.send=send;this.packet=new Float32Array(this.size);this.used=0
 }
 take(channel){
  if(!channel)return;
  for(let i=0;i<channel.length;i++){
   this.packet[this.used++]=channel[i];
   if(this.used===this.size){
    this.send(this.packet);
    this.packet=new Float32Array(this.size);this.used=0
   }
  }
 }
}

export class VoiceBuffer{
 constructor(hz){
  this.ring=new Float32Array(Math.ceil(hz*.25));
  this.ms=hz/1000;this.target=50;
  this.pos=this.end=this.last=this.fade=this.steady=0;
  this.playing=false
 }
 push(packet,seq){
  if(!packet.length||packet.length>this.ring.length/2)return;
  // Packets on the same WebSocket are ordered. A gap means the relay
  // shed a packet: join at the existing tail without a full-scale pop.
  const gap=this.seq!=null&&seq!==((this.seq+1)>>>0);
  this.seq=seq;
  const ring=this.ring,cap=ring.length;
  const blend=gap&&this.pos<this.end?Math.round(3*this.ms):0;
  const prior=blend?ring[(this.end-1)%cap]:0;
  for(let i=0;i<packet.length;i++){
   const s=packet[i];
   ring[this.end++%cap]=i<blend?prior+(s-prior)*(i+1)/blend:s
  }
  if(this.end-this.pos>this.ms*160){
   // Drop stale audio on large TCP bursts. Crossfade at the new cursor.
   this.pos=this.end-Math.round(this.ms*(this.target+10));
   this.fade=Math.round(this.ms*4);this.from=this.last
  }
 }
 render(out){
  if(!this.playing){
   if(this.end-this.pos<this.ms*this.target){out.fill(0);return}
   this.playing=true;this.fade=Math.round(this.ms*4);this.from=0
  }
  const ring=this.ring,cap=ring.length;
  const depth=(this.end-this.pos)/this.ms;
  // Allow for 20 ms packetization. Correct only persistent excess/deficit
  // with a small clock adjustment instead of cutting a whole syllable.
  const step=depth>this.target+32?1.012:depth<this.target-29 ? .992 : 1;
  for(let i=0;i<out.length;i++){
   const left=this.end-this.pos;
   if(left<=0){
    out.fill(0,i);this.pos=this.end;this.playing=false;this.last=0;
    this.target=Math.min(95,this.target+15);this.steady=0;
    return
   }
   const a=Math.floor(this.pos),first=ring[a%cap];
   let value=first;
   if(a+1<this.end)value+=(ring[(a+1)%cap]-first)*(this.pos-a);
   if(left<4*this.ms)value*=left/(4*this.ms);
   if(this.fade)value+=(this.from-value)*this.fade--/Math.round(this.ms*4);
   out[i]=this.last=value;
   this.pos+=step
  }
  this.steady+=out.length;
  if(this.steady>this.ms*5000){
   this.target=Math.max(50,this.target-5);this.steady=0
  }
 }
}

if(typeof AudioWorkletProcessor!=='undefined'){
 class DuoVoice extends AudioWorkletProcessor{
  constructor(){
   super();
   this.sink=new VoiceBuffer(sampleRate);
   this.mic=new VoiceCapture(sampleRate,pcm=>{
    this.port.postMessage({pcm,at:currentTime},[pcm.buffer])
   });
   this.port.onmessage=({data})=>{
    if(data===null){this.closed=true;return}
    this.sink.push(data.pcm,data.seq)
   }
  }
  process(inputs,outputs){
   if(this.closed)return false;
   this.mic.take(inputs[0][0]);
   this.sink.render(outputs[0][0]);
   return true
  }
 }
 registerProcessor('duo-voice',DuoVoice)
}
