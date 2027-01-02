// Android surface AVC -> independent room socket -> WebCodecs. Each packet is
// one complete Annex B access unit. Never decode a broken chain of references.
const HEADER=31, MAX=270*1024;
const rates=[24,30,45,60,90,120];
const retryWait=[3000,12000,30000];
const clock=()=>performance.now();
const limit=v=>v>=120?120:v>=90?90:60;
function codecString(bytes){
 // Use the actual profile, compatibility flags and level from SPS.
 for(let i=2;i<bytes.length-4&&i<4096;i++){
  if(bytes[i]===1&&!bytes[i-1]&&!bytes[i-2]&&(bytes[i+1]&31)===7)
   return 'avc1.'+Array.from(bytes.subarray(i+2,i+5),b=>b.toString(16).padStart(2,'0')).join('')
 }
}
function bridgeAllowed(){
 return globalThis.location?.origin==='https://appassets.androidplatform.net'&&
  typeof AbortController==='function'&&typeof fetch==='function'
}
function makePacket(s){
 if(s instanceof Uint8Array){
  if(s.length<5||s.length>MAX)return;
  const out=new Uint8Array(HEADER+s.length);
  out.set(s,HEADER);return out
 }
 // Android supplies padded, unwrapped Base64. Write the payload straight
 // into the socket packet on WebViews with the typed-array decoder.
 if(s.length%4)return;
 const size=s.length/4*3-(s.endsWith('==')?2:s.endsWith('=')?1:0);
 if(size<5||size>MAX)return;
 const out=new Uint8Array(HEADER+size);
 try{
  if(out.setFromBase64){
   const result=out.subarray(HEADER).setFromBase64(s);
   if(result.read!==s.length||result.written!==size)return
  }else{
   const raw=atob(s);
   if(raw.length!==size)return;
   for(let i=0;i<size;i++)out[HEADER+i]=raw.charCodeAt(i)
  }
  return out
 }catch{}
}

// End-to-end receipts include both uplinks, decoding and the display's
// next animation frame. A long stable route is not itself congestion.
export class BrowsePace{
 constructor(max,time){
  this.max=limit(max);this.fps=60;this.floor=Infinity;
  this.cut=0;this.cutAt=-Infinity;this.cool=this.variable=0;
  this.excess=0;this.lastUp=this.hold=-Infinity;
  this.receipt=this.promoted=this.squeeze=this.warm=this.retryFPS=-Infinity;
  this.reserve=false;this.recover=time+1400;this.downAt=this.repairAt=-Infinity;this.good=this.over=0
 }
 pressure(t,call=false){
  this.good=this.over=this.cool=this.variable=0;
  this.cut=Math.max(this.cut,call?2:1);this.cutAt=t;
  // Call pressure already includes the transport's multi-second hold.
  // Don't double it when the last delayed audio packet is long gone.
  this.recover=t+(call?1500:this.fps<=60?1100:2400);
  if(t-this.downAt>=700||call&&this.fps>30){
   this.downAt=t;
   this.fps=call?Math.min(this.fps,30):rates[Math.max(0,rates.indexOf(this.fps)-1)]
  }
  return this.fps
 }
 repair(t,call){
  // A single lost reference can also be a decoder startup hiccup.
  // Stop probing until healthy receipts return. Repeated loss is pressure.
  this.good=0;
  if(call||t-this.repairAt<1100)this.pressure(t,call);
  this.repairAt=t
 }
 observe(t,rtt,renderSlow,call=false,camera=false,painted=0){
  this.floor=Math.min(this.floor+.25,rtt);
  const excess=rtt-this.floor;
  // A receipt includes the host capture and a vsync on the other
  // screen, in addition to two independent mobile links. On a variable
  // route lower the bit budget first, leaving the encoder/client warm.
  // A climbing queue and two elevated receipts just after a rate
  // increase both indicate that the new rate did not fit. Give back
  // bytes immediately, then leave time to drain. A sudden increase in
  // receipt latency during motion can justify lowering the byte budget
  // before changing frame rate. Ignore slopes across reading pauses.
  const previous=this.excess;
  this.excess=excess;
  const step=t-this.receipt;
  this.receipt=t;
  const rising=step>=65&&step<500&&painted>=5&&excess>82&&excess-previous>Math.max(42,step*.27);
  if(!call&&(rising||previous>50&&excess>80&&(excess>previous+18||t-this.lastUp<1300))){
   // A jump after promotion is a reason to return to the prior byte
   // budget. Do not repeat the same failed probe on every scroll.
   const repeat=t-this.squeeze<10000;
   // A failed return from 45 to 60 Hz on the lowest byte allowance
   // benefits from a longer hold. Leave unrelated tiers independent.
   if(this.cut===3&&this.fps===60&&t-this.promoted<1800){
    this.retryFPS=t+(t-this.retryFPS<8000?14500:6800)
   }
   this.squeeze=t;
   this.cut=Math.max(this.cut,excess>90||rising?3:2);
   this.cutAt=t;this.hold=t+(repeat?6900:3550);
   this.warm=this.lastUp=-Infinity;this.cool=0
  }
  // Native RTC keeps this signal set for its own recovery window. At
  // a healthy 60 Hz an encoder-limited call still needs bandwidth, even
  // when the dedicated picture socket shows no queue. Do not bake this
  // temporary reservation into the picture path's congestion history.
  this.reserve=camera;
  if(call||excess>235)return this.pressure(t,call);
  // Mild WebRTC adaptation is common with a live camera. Give it
  // bitrate headroom, but let sustained scrolling recover towards 60.
  if(camera&&!this.cut&&this.fps<60){this.cut=1;this.cutAt=t}
  // A variable return path can oscillate around the minimum without
  // losing motion. Allow a controlled detail probe in that case.
  const delivering=this.cut>1&&painted>=18&&!renderSlow&&excess<78;
  const jitter=excess>48&&!delivering;
  this.variable=jitter?Math.min(6,this.variable+1):Math.max(0,this.variable-1);
  if(jitter){
   this.cool=0;
   if(this.variable>=2&&t-this.cutAt>=900){
    const ceiling=excess>110?3:2;
    if(this.cut<ceiling){this.cut++;this.cutAt=t}
   }
  }else if(this.cut>(camera?1:0)&&painted>=5&&(excess<36||delivering)&&!renderSlow){
   if(++this.cool>=5&&t-this.cutAt>=(t<this.warm?515:1700)&&t>=this.hold){
    this.cut--;this.cool=0;this.lastUp=this.cutAt=t
   }
  }else this.cool=0;
  // Still shed work for genuinely backed-up radios, costly displays,
  // sustained key loss and voice pressure. Camera startup alone is only
  // a reason to avoid probing above 60.
  if(excess>115||renderSlow||(camera||jitter)&&this.fps>60){
   this.good=0;
   this.over+=excess>175?2:1;
   if(this.over>=3)return this.pressure(t)
  }else{
   this.over=Math.max(0,this.over-1);
   // The source deliberately idles between scrolls. Short motion bursts
   // with healthy feedback can recover to 60 even after a long pause.
   // Above 60 require sustained delivery and full image quality.
   const headroom=this.fps<60?painted>=(camera?8:6)&&excess<48:
     !this.cut&&!camera&&painted>=this.fps*.75&&excess<26;
   if(!headroom||this.fps===45&&t<this.retryFPS)this.good=0;
   else if(++this.good>=(this.fps<60?4:6)&&t>=this.recover&&this.fps<this.max){
    this.promoted=t;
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
  this.decoding=new Map();this.retries=0;this.proven=false;
  if(!owner.host&&globalThis.VideoDecoder&&globalThis.EncodedVideoChunk){
   this.capable=true;this.announce()
  }
 }
 announce(){
  if(!this.capable||this.failed||!this.enabled)return;
  this.nextOffer=clock()+1600;
  if((this.proven||this.rejected)&&this.busy())return;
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
  // Keep the tablet's resolution and frame clock, but probe in bytes
  // before consuming a full HD uplink at the start of a shared call.
  if(this.c.phone?.ready){
   this.pace.cut=3;this.pace.cutAt=t;this.pace.warm=t+2800
  }
  if(this.busy())this.pace.pressure(t,true);
  this.start=this.lastAck=t;this.lastSent=this.timeoutAt=this.receipts=0;
  this.confirmedFrameAt=-Infinity;
  this.acknowledged=false;this.wakeUntil=this.probeAt=0;this.ackSeq=this.lastIdr=this.lossSeq=0;
  this.waitKey=true;this.actualCut=0;this.actual=0;this.seq=0;this.keyAt=-Infinity;
  this.c.ack=this.c.uploaded='';
  this.c.refreshHost();this.setRate();
  if(!this.binaryBlocked&&bridgeAllowed())this.c.call('binary','1')
 }
 setRate(){
  if(this.epoch&&this.actual!==this.pace.fps){
   this.actual=this.pace.fps;
   this.c.call('stream',String(this.actual))
  }
  if(!this.epoch)return;
  const cut=this.pace.cut||(this.pace.reserve?1:0);
  if(this.actualCut!==cut){
   this.actualCut=cut;
   this.c.call('bandwidth',String(this.actualCut))
  }
 }
 pause(){
  this.cancelReads();this.binaryHealthy=0;
  if(this.epoch)this.c.call(this.c.host?'stream':'panel','0');
  this.cancelRepair();
  this.epoch=0;this.sent.clear();this.dropDecoder();this.pending=null;
  this.waitKey=true;this.losses=0;this.tail=null
 }
 close(){this.pause();this.active=false}
 // A hardware session can be briefly unavailable while the call changes
 // camera. Keep JPEG working while the peer negotiates a fresh generation.
 // A device that never supported AVC must not loop through failed starts.
 fail(recoverable=this.proven){
  if(!this.active||this.failed||!this.epoch)return;
  this.failed=true;this.recoverable=recoverable;
  this.rejected=this.epoch;this.pause();
  if(this.c.host){
   this.retryAt=recoverable&&this.retries<retryWait.length?clock()+retryWait[this.retries]:Infinity;
   this.c.ack=this.c.uploaded='';this.c.refreshHost()
  }else this.decline()
 }
 decline(){
  this.nextDecline=clock()+1300;
  this.c.data('ready',{avc:0,v:this.rejected,retry:+this.recoverable})
 }
 pulse(t){
  if(!this.enabled||this.failed)return;
  if(!this.epoch){
   if(!this.c.host&&t>=this.nextOffer)this.announce();
   return
  }
  if(this.c.host){
   if(this.busy()){this.pace.pressure(t,true);this.setRate()}
   if(this.c.stalled){this.lastAck=t;this.binaryHealthy=0;return}
   if(this.binaryBlocked&&this.binaryRetryAt)this.retryBinary(t);
   if(this.waitKey&&t-this.start>450)this.requestKey();
   // A failed initial codec negotiation can fall back. Silence after
   // proven presentation is a different event: recover on a fresh IDR.
   if(t-this.lastAck>5000&&(!this.acknowledged||t-this.lastSent>5000))return this.fail(this.proven||this.seq>0);
   if(t-this.lastAck>2150&&t>=this.timeoutAt){
    this.timeoutAt=t+900;this.requestKey();this.pace.pressure(t);this.setRate()
   }
  }else if(!this.c.waitSince){
   // Some WebViews accept a hardware session while the camera is active
   // but never return a frame or an error. Don't time out an idle page.
   if(this.decoder&&(this.hardware||this.decoding.size>=12)&&this.decodeSince!=null&&t-this.decodeSince>850)this.retryDecoder();
   else if(t-this.lastShown>4200){
    if(!this.drawReady)this.fail(true);
    else if(t>=(this.nextRefresh||0)){this.nextRefresh=t+900;this.requestKey()}
   }
  }
 }
 accept(d){
  if(!this.active)return;
  if(d.kind==='ready'){
   if(d.avc===0){
    if(d.v==null||d.v===this.epoch)this.fail(d.retry===1);
    return
   }
   if(d.avc!==1||![60,90,120].includes(d.hz))return;
   // Only a new offer can restart capture. No retry timers can outlive
   // this pipe, bypass an explicit pause or resurrect an old activity.
   if(this.failed){
    if(!this.enabled||this.c.stalled||this.busy()||clock()<this.retryAt)return;
    this.failed=false;this.retries++
   }
   this.peer=d.hz;this.resume();return
  }
  if(!this.epoch||d.v!==this.epoch)return;
  if(d.key===1){
   // The relay's loss hint can overtake the guest's report for the
   // very same gap. A newer key already sent is itself the repair.
   // Don't fence its deltas for another 240ms or count a second loss.
   // Local decoder failures and timed retries have no gap sequence.
   const t=clock();
   if(Number.isSafeInteger(d.n)&&d.n>0&&d.n<=this.seq&&(
      d.n<=this.ackSeq||this.waitKey&&t-this.keyAt<240||
      d.n<this.lastIdr&&t-this.sent.get(this.lastIdr)<240))return;
   this.requestKey();this.pace.repair(t,this.busy());this.setRate();return
  }
  const sent=this.sent.get(d.n);
  if(sent==null||d.n<=this.ackSeq)return;
  this.ackSeq=d.n;
  const t=clock();
  // Late receipts from before a blackout must not re-open the floodgate.
  if(t-sent<=Math.max(700,Math.min(1350,this.pace.floor+470))||!this.acknowledged){
   const refresh=this.probeAt&&this.waitKey&&d.n===this.lastIdr;
   this.confirmedFrameAt=sent;
   this.lastAck=t;this.proven=this.acknowledged=true;this.wakeUntil=this.probeAt=0;
   // Suppression may have skipped the very last scroll position. Rebuild
   // that reference on proof of recovery, even if no new paint is due.
   if(refresh)this.requestKey();
   if(++this.receipts>=8&&t-this.start>=30000)this.retries=0
  }
  this.sent.delete(d.n);
  this.c.perfReceipt?.(t-sent);
  this.pace.observe(t,t-sent,d.slow===1,this.busy()||d.call===1,
   d.camera===1||!!this.c.phone?.congested,Number.isFinite(d.fps)?d.fps:0);this.setRate()
 }
 lost(hint){
  if(!this.enabled||!this.epoch||!this.c.host||this.c.stalled||this.waitKey)return;
  const lost=/^lost\/(\d{1,10})\/(\d{1,10})$/.exec(hint);
  if(!lost||+lost[1]!==this.epoch)return;
  const n=+lost[2];
  if(n<=this.lossSeq||n<=this.ackSeq||n<this.lastIdr||!this.sent.has(n))return;
  this.lossSeq=n;
  this.pace.repair(clock(),this.busy());
  this.setRate();this.requestKey()
 }
 cancelRepair(){
  if(this.repairTimer!=null){clearTimeout(this.repairTimer);this.repairTimer=null}
 }
 requestKey(gap){
  if(!this.c.host){this.outAt=null;if(this.pending)this.discardPending()}
  this.waitKey=true;
  const t=clock(),delay=240-(t-this.keyAt);
  // If the very first frame after a repair also gets lost, don't rely
  // on the next delta arriving (a scroll can stop on exactly that frame).
  if(this.c.host&&t<this.probeAt)return;
  if(delay>0){
   if(this.repairTimer==null){
    const epoch=this.epoch;
    this.repairTimer=setTimeout(()=>{
     this.repairTimer=null;
     if(epoch===this.epoch&&this.enabled&&this.waitKey)this.requestKey()
    },Math.ceil(delay))
   }
   return
  }
  this.cancelRepair();this.keyAt=t;
  if(this.c.host)this.c.call('keyFrame');
  else this.c.data('report',{v:this.epoch,key:1,...(gap?{n:gap}:{})})
 }
 lag(){
  if(!this.epoch)return;
  this.pace.pressure(clock(),this.busy());this.setRate()
 }
 // Large frames take a one-use, same-origin path. Small deltas still
 // arrive inline. Drain in native callback order even if fetch races a
 // delta or earlier fetch. No read survives an epoch or a privacy pause.
 cancelReads(){
  const q=this.reads;
  this.reads=null;
  for(const row of q||[]){
   clearTimeout(row.timer);row.abort?.abort()
  }
 }
 // A single delayed local GET should not force large Base64 conversions
 // for an entire viewing session. After healthy confirmed delivery, permit
 // one new attempt per pipe, without rebuilding the encoder or key chain.
 retryBinary(t){
  if(!this.binaryBlocked||!this.binaryRetryAt||this.binaryRetried||!this.epoch||
     !this.enabled||!this.c.host||this.c.stalled||this.busy()||this.c.phone?.congested||
     this.c.pipe?.readyState!==1||this.c.pipe.bufferedAmount>16384||this.waitKey||
     this.actual<60||this.actualCut||!this.acknowledged||this.receipts<8||
     t-this.lastAck>550||t-this.lastSent>550||!bridgeAllowed()){
   this.binaryHealthy=0;return
  }
  if(!this.binaryHealthy)this.binaryHealthy=t;
  if(t<this.binaryRetryAt||t-this.binaryHealthy<1500)return;
  this.binaryRetried=true;this.binaryRetryAt=0;
  this.binaryBlocked=false;this.c.call('binary','1')
 }
 readFailed(q,recoverable=false){
  if(q!==this.reads)return;
  this.cancelReads();
  const first=!this.binaryBlocked;
  if(first){
   this.binaryBlocked=true;this.binaryHealthy=0;
   this.binaryRetryAt=recoverable&&!this.binaryRetried?clock()+8000:0
  }
  if(!this.epoch||!this.enabled||!this.c.host)return;
  if(first)this.c.call('binary','0');
  this.requestKey()
 }
 ingest(packet,binary=false){
  if(!this.enabled||!this.epoch||!this.c.host||this.c.stalled)return;
  if(!binary&&!this.reads?.length)return this.send(packet);
  const q=this.reads||(this.reads=[]);
  if(q.length>=3)return this.readFailed(q,true);
  const row={packet,ready:!binary};
  q.push(row);
  if(binary)this.readFrame(q,row)
 }
 async readFrame(q,row){
  try{
   const key=row.packet[0];
   if(!bridgeAllowed()||this.binaryBlocked||typeof key!=='string'||!(/^[a-f0-9]{32}$/).test(key))
    return this.readFailed(q);
   row.abort=new AbortController();
   row.timer=setTimeout(()=>this.readFailed(q,true),72);
   const r=await fetch('/ui/_duo_frame/'+key,{mode:'same-origin',credentials:'omit',redirect:'error',
    cache:'no-store',referrerPolicy:'no-referrer',signal:row.abort.signal});
   if(this.reads!==q)return;
   if(!r.ok)return this.readFailed(q,r.status===410);
   const raw=new Uint8Array(await r.arrayBuffer());
   if(this.reads!==q)return;
   if(raw.length<5||raw.length>MAX||raw[0]||raw[1]||!(raw[2]===1||!raw[2]&&raw[3]===1))
    return this.readFailed(q);
   clearTimeout(row.timer);
   row.packet=[raw,...row.packet.slice(1)];row.ready=true;
   while(this.reads===q&&q[0]?.ready)this.send(q.shift().packet)
  }catch{this.readFailed(q,true)}
 }
 send(packet){
  const c=this.c,ws=c.pipe;
  if(!this.enabled||!this.epoch||!packet||c.stalled||ws?.readyState!==1)return;
  const [raw,key,w,h,hz,age,stamp]=packet;
  // The native socket buffer can empty long before the phone radio or
  // the receiver. Proof of presentation normally comes every 180 ms.
  // On a sustained outage send sparse key probes only. Never queue a
  // missing delta for replay. Silence on a static page is harmless.
  const at=clock();
  const budget=Math.min(1000,Math.max(540,this.pace.floor+360));
  // The viewer sends a receipt only while drawing. A short last swipe
  // can finish between reports. Allow one round trip for a new receipt
  // in this case too, without acknowledging a frame we haven't heard
  // about. Never extend it on a second pause or during voice pressure.
  if(this.acknowledged&&!this.waitKey&&!this.probeAt&&!this.wakeUntil&&at-this.lastSent>180){
   const tail=this.lastSent-this.confirmedFrameAt<=180&&
    this.seq-this.ackSeq<=Math.ceil(this.actual*.18)&&!this.busy()&&ws.bufferedAmount<=4096;
   if(this.seq===this.ackSeq||tail)this.wakeUntil=at+Math.min(budget,this.pace.floor+210)
  }
  let probe=false;
  if(this.acknowledged&&at>=this.wakeUntil&&at-this.lastAck>budget&&this.seq-this.ackSeq>3){
   if(at<this.probeAt){this.waitKey=true;return}
   if(!key){this.requestKey();return}
   probe=true
  }
  if(!key&&this.waitKey){this.requestKey();return}
  const t=clock(),local=Math.max(0,Math.min(500,Date.now()-stamp))+age;
  const queued=ws.bufferedAmount,tail=this.tail;
  // A large IDR can still be draining when the next small reference
  // arrives. Discarding that reference would trigger another large IDR.
  // Keep the ordinary 48 KiB limit for sustained queues, slow links and
  // voice pressure. Permit at most 24 KiB of deltas for 40 ms only when
  // the total queue (including this frame) is demonstrably shrinking.
  const binary=raw instanceof Uint8Array,bytes=HEADER+(binary?raw.length:raw.length/4*3);
  const draining=queued>49152&&tail&&!key&&t>tail.at&&t-tail.at<=40&&
   local<=45&&queued<=98304&&tail.extra+bytes<=24576&&queued+bytes<=tail.left&&
   (queued+bytes)*(t-tail.at)<=(tail.initial+tail.extra-queued)*60&&!this.busy();
  this.tail=null;
  if(queued>49152&&!draining||local>150||bytes>MAX+HEADER){
   this.lag();this.requestKey();return
  }
  if(local>60&&!key&&++this.losses>=3){this.lag();this.losses=0}
  if(local<=60)this.losses=0;
  const out=makePacket(raw);
  if(!out){this.requestKey();return}
  const v=new DataView(out.buffer);
  out[0]=86;out.set(c.bytes,1);
  v.setUint32(17,this.epoch);v.setUint32(21,++this.seq);
  out[25]=key?1:0;v.setUint16(26,w);v.setUint16(28,h);out[30]=Math.min(120,hz);
  this.cancelRepair();this.waitKey=false;
  if(this.sent.size>=180)this.sent.delete(this.sent.keys().next().value);
  if(key)this.lastIdr=this.seq;
  // A stale, oversize or invalid key never reached the socket. Charging it
  // would block a usable replacement through the whole recovery interval.
  if(probe)this.probeAt=t+750;
  this.sent.set(this.seq,t-local);this.lastSent=t;ws.send(out);
  if(key&&out.length>49152&&queued<16384)
   this.tail={at:t,initial:queued+out.length,left:queued+out.length,extra:0};
  else if(draining){
   tail.left=queued+out.length;tail.extra+=out.length;this.tail=tail
  }
  c.countScreen?.(w,h,out.length-HEADER,local);
  c.perfCapture?.(hz,local-age,binary)
 }
 generation(epoch){
  if(this.c.host||!this.enabled||!Number.isInteger(epoch)||epoch<0||epoch>0xffffffff)return;
  // The control queue can discard our first decline. Repeat it only on
  // a heartbeat for the rejected generation. Never replay that decoder.
  if(this.rejected&&epoch===this.rejected){
   if(this.failed&&clock()>=this.nextDecline)this.decline();
   return
  }
  if(this.failed&&this.recoverable){
   this.failed=false;this.nextOffer=0
  }
  if(epoch===this.epoch)return;
  this.pause();
  if(!this.capable||this.failed||!epoch)return;
  this.epoch=epoch;this.lastShown=clock();this.c.lastImage=this.lastShown;
  this.seq=this.minPTS=this.nextRefresh=0;this.drawReady=false;this.drawStarted=null;this.keyAt=this.lastReport=-Infinity;this.skipped=this.drawn=0;
  this.c.call('panel','1')
 }
 dropDecoder(){
  const old=this.decoder;this.decoder=null;
  this.repairPTS=0;
  this.directSince=null;this.directCount=this.paintHold=0;
  this.startup=null;this.decodeSince=this.outAt=null;this.decoding.clear();
  if(old&&old.state!=='closed')old.close();
  this.discardPending()
 }
 discardPending(){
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
  for(const frame of chunks)this.decoding.set(frame.timestamp,this.decodeSince);
  this.startup={chunks,bytes:chunks.reduce((n,f)=>n+f.byteLength,0)};
  let d;
  try{
   d=this.decoder=new VideoDecoder({
    error:()=>{if(this.decoder===d)this.retryDecoder()},
    output:f=>{
     if(this.decoder!==d){f.close();return}
     // WebCodecs removes a chunk from decodeQueueSize as soon as the
     // driver accepts it. Keep tracking it until a frame actually exits.
     const submitted=this.decoding.get(f.timestamp);
     for(const pts of this.decoding.keys()){
      if(pts>f.timestamp)break;
      this.decoding.delete(pts)
     }
     this.decodeSince=this.decoding.values().next().value??null;
     if(f.timestamp<this.minPTS){f.close();return}
     if(this.waitKey){
      // A repair fences all future deltas, but the most recent *already*
      // submitted picture was decoded from an intact chain. Give that
      // picture one chance to bridge the round trip. Never report it as
      // recovery or retain it until a future compositor tick.
      if(this.repairPTS!==f.timestamp||submitted==null||clock()-submitted>80||
         !this.c.phone?.ready||this.busy()||!this.enabled||!this.epoch){f.close();return}
      this.repairPTS=0;
      this.discardPending();this.pending=f;this.paint(true);
      return
     }
     const t=clock();
     this.outGap=this.outAt==null?0:t-this.outAt;
     this.outDelay=submitted!=null&&t<=submitted+110?t-submitted:Infinity;
     this.outAt=t;this.outDepth=this.decoding.size;
     this.startup=null;this.output(f)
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
  if(b[0]!==86||v.getUint32(17)!==this.epoch)return;
  for(let i=0;i<16;i++)if(b[i+1]!==this.c.bytes[i])return;
  const n=v.getUint32(21),key=b[25]===1,w=v.getUint16(26),h=v.getUint16(28);
  if(n<=this.seq||w<64||h<64||Math.max(w,h)>1920||Math.min(w,h)>1280||b[30]>120)return;
  this.c.perfArrival?.(n,buf.byteLength-HEADER);
  if(!key&&(n!==this.seq+1||this.waitKey||!this.decoder))return this.requestKey(n);
  // At 120 Hz the usual three-frame queue covers just 25 ms. Give
  // MediaCodec time to start without repeatedly tearing it down. Keep
  // a short contiguous IDR chain for one asynchronous configure retry.
  const first=this.startup;
  // Budget by time. Four waiting access units at 120 Hz represent a
  // normal 33 ms radio burst, not a broken prediction chain. Never let
  // the extra high-rate allowance keep a genuinely slow decoder blocked.
  const depth=this.decoder?.decodeQueueSize||0;
  const limit=b[30]>=90?4:3;
  const t=clock(),age=this.decodeSince==null?0:t-this.decodeSince;
  // Pipeline latency isn't a stall when outputs advance at the input
  // cadence. Do not force a fresh IDR for every frame in that case.
  // Preserve the original 80 ms guard on silence, a lone output after
  // a stall or a growing queue. Allow one arrival to cross an output
  // boundary (e.g. five to six in flight at 60 Hz), never a backlog.
  const hz=Math.max(24,b[30]),gap=Math.max(22,1800/hz);
  const flowing=depth<=1&&this.outAt!=null&&t-this.outAt<gap&&this.outGap<gap&&
   this.outDelay!==Infinity&&t<=this.decodeSince+110&&age<=this.outDelay+10&&
   this.decoding.size<=this.outDepth+1&&
   this.decoding.size<Math.min(12,Math.ceil(hz*.11));
  const full=this.decoding.size>=12;
  // Only one picture has actually reached the driver. A short burst
  // still queued on the WebCodecs side can drain on its own. Avoid a
  // round trip for an IDR while output is recent and references intact.
  // Do not grant this allowance for driver-internal or untracked work.
  const draining=!first&&depth>0&&depth<=5&&this.decoding.size===depth+1&&
   age<=142&&this.outAt!=null&&t-this.outAt<100;
  const expired=!draining&&(depth>3&&age>45||!first&&(full||this.decoding.size>=3&&age>80&&!flowing));
  const late=depth>limit&&!draining||expired;
  // A new IDR resets the replay list but not the queue in the driver.
  // Do not let a stream of repair IDRs sidestep the startup bound.
  if(first&&full||!key&&(first?first.bytes+buf.byteLength>524288:late)){
   // WebCodecs may show zero queued inputs while the driver still holds
   // several valid pictures. Keep only a timestamp, never another frame.
   // Neither the 80 ms guard nor the key request waits for this output.
   if(!first&&!key&&depth===0&&age<=110&&this.decoding.size<=6&&
      this.drawReady&&this.hardware&&this.streamRate===60&&this.c.phone?.ready&&
      !this.busy()&&t>=this.paintHold&&this.decoding.has(this.seq*10000))
    this.repairPTS=this.seq*10000;
   this.requestKey();return
  }
  const data=b.subarray(HEADER);
  try{
   let config;
   if(key){
    const codec=codecString(data);
    if(!codec)return this.fail(false);
    const spec=codec+'-'+w+'x'+h;
    // An arriving IDR is itself the recovery point. If the old
    // hardware queue is stuck, drop that generation, not the new IDR.
    if(!this.decoder||this.spec!==spec||expired&&!first){
     this.dropDecoder();this.spec=spec;
     config={codec,codedWidth:w,codedHeight:h,optimizeForLatency:true}
    }else if(late){this.requestKey();return}
    // An IDR on the same stream is independently decodable. Keep the
    // hardware session warm across a gap, but fence every old output.
    if(this.waitKey||n!==this.seq+1)this.minPTS=n*10000
   }
   if(key){this.cancelRepair();this.repairPTS=0}
   this.waitKey=false;this.seq=n;this.streamRate=hz;
   // The pipe delivers an owned ArrayBuffer. Transfer it where supported
   // to avoid copying the access unit again on the UI thread.
   const chunk=new EncodedVideoChunk({timestamp:n*10000,type:key?'key':'delta',data,transfer:[buf]});
   if(config)return this.openDecoder(config,[chunk]);
   if(first){
    if(key)this.startup={chunks:[chunk],bytes:chunk.byteLength};
    else{first.chunks.push(chunk);first.bytes+=chunk.byteLength}
   }
   const queuedAt=clock();
   if(this.decodeSince==null)this.decodeSince=queuedAt;
   this.decoding.set(chunk.timestamp,queuedAt);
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
  // Measure start-to-start. Measuring from the end of drawImage charged
  // its YUV conversion time twice (4 ms + 13.7 ms already misses 60Hz).
  // Coalesce bursts, especially if the previous draw used most of a tick.
  const now=clock(),period=1000/this.hz;
  const elapsed=now-(this.drawStarted??this.lastShown);
  // On a call the compositor may run at 60 Hz even when Android advertises
  // a 120 Hz panel. Don't wait a second time for a fresh 60 Hz output. The
  // automatic decoder fallback, an expensive paint and urgent voice/thermal
  // pressure keep the usual coalescer. No extra queues or retained frames.
  const direct=this.streamRate===60&&this.hardware&&this.outDelay<=80&&
   this.c.phone?.ready&&!this.busy()&&now>=this.paintHold;
  let submit=this.drawReady&&elapsed>=.6*period&&now-this.lastShown>=.20*period;
  if(direct){
   // A driver can drain many old buffers together after a radio stall.
   // Bound catch-up to three submissions per period, coalesce the rest.
   if(this.directSince==null||now-this.directSince>=1000/60){
    this.directSince=now;this.directCount=0
   }
   submit=++this.directCount<=3
  }
  if(submit){
   // The display callback can be late behind a camera conversion. Do
   // not keep the new decoded frame waiting behind that missed callback.
   if(this.frameId)cancelAnimationFrame(this.frameId);
   this.paint()
  }else if(!this.frameId)this.frameId=requestAnimationFrame(()=>this.paint())
 }
 paint(lastComplete=false){
  this.frameId=0;const f=this.pending;this.pending=null;
  if(!f)return;
  try{
   if(!this.enabled||!this.epoch||(this.waitKey&&!lastComplete)||f.timestamp<this.minPTS)return;
   const c=this.c,s=c.canvas,w=f.displayWidth,h=f.displayHeight;
   if(!w||!h||w*h>2560*1440)return this.fail(false);
   if(s.width!==w||s.height!==h){s.width=w;s.height=h}
   const context=this.context||(this.context=s.getContext('2d',{alpha:false,desynchronized:true}));
   this.drawStarted=clock();
   context.drawImage(f,0,0,w,h);this.proven=this.drawReady=true;
   // A fallback JPEG may still be decoding while the old AVC canvas is
   // visible. Its late onload must not hide the new generation.
   if(s.hidden||c.url){c.clearJpeg();s.hidden=false;c.spinner.hidden=true}
   const t=this.lastShown=c.lastImage=clock();
   if(t-this.drawStarted>12)this.paintHold=t+250;
   // Don't rewrite the hidden DOM attribute every time the canvas
   // advances while video and call overlays share the compositor.
   if(c.waitSince||!c.hint?.hidden){c.waitSince=0;c.waitNote()}
   c.countScreen?.(w,h,0,null,Math.round(f.timestamp/10000));
   if(lastComplete)return;
   this.drawn++;
   // A receipt references a complete displayed frame. Only increase its
   // frequency while the screen is changing, never while idle.
   if(t-this.lastReport>=(this.drawn>=3?95:180)){
    const slow=this.skipped>=2&&this.skipped>this.drawn*.30;
    const fps=Math.round(1000*this.drawn/(t-this.lastReport));
    c.data('report',{v:this.epoch,n:Math.round(f.timestamp/10000),slow:+slow,
     fps,camera:+!!c.phone?.congested,call:+this.busy()});
    this.lastReport=t;this.drawn=this.skipped=0
   }
  }catch{this.fail()}
  finally{f.close()}
 }
}
