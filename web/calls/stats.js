// Numeric summaries only. No media, ICE addresses, device labels, codec
// implementation strings, stream identifiers or RTC reports are exported.
const good=x=>Number.isFinite(x)&&x>=0;
function set(o,k,x,scale=1){
 if(good(x)&&Number.isFinite(x*scale))o[k]=Math.round(x*scale)/scale
}
// An efficiency rating, a MediaCodec wrapper and codec support aren't
// evidence of a hardware session. Only use explicit implementation names.
function acceleration(name){
 if(typeof name!=='string')return 0;
 if(/^(?:libvpx|libaom|OpenH264|libdav1d|dav1d|FFmpeg|libgav1|Software(?:Video)?(?:Encoder|Decoder)?)(?:\b|$)/i.test(name))return 3;
 if(/^(?:OMX\.google\.|c2\.android\.)/i.test(name))return 3;
 if(/^(?:c2|OMX)\.(?:mtk|qcom|qti|exynos|amlogic|hisi)\.(?!.*(?:software|\bsw\b)).*(?:enc|dec)/i.test(name))return 2;
 return /^Hardware(?:Video)?(?:Encoder|Decoder)?(?:\b|$)/i.test(name)?2:0
}
const codecs={h264:1,vp8:2,jpeg:3,vp9:4,av1:5,h265:6,hevc:6};
// Select the same primary video stream for adaptation, UI and reporting.
// RTX/FEC may have its own RTP stats object listed after the actual video.
// Prefer a stream with current frames to a retired SSRC with more bytes.
export function primaryVideo(report,senderOnly=false){
 const selected={},rank={};
 report.forEach(stat=>{
  const tx=stat.type==='outbound-rtp';
  if(!tx&&stat.type!=='inbound-rtp'||stat.active===false)return;
  const kind=stat.kind||stat.mediaType;
  if(kind?kind!=='video':!senderOnly||!tx)return;
  const codec=report.get?.(stat.codecId)?.mimeType;
  if(/\/(?:rtx|red|ulpfec|flexfec)/i.test(codec||''))return;
  const key=tx?'tx':'rx',bytes=tx?'bytesSent':'bytesReceived';
  const score=(stat.framesPerSecond>0?4:0)+(stat.frameWidth>0?2:0)+
   ((tx?stat.framesEncoded:stat.framesDecoded)>0?1:0);
  if(!selected[key]||score>rank[key]||score===rank[key]&&(stat[bytes]||0)>(selected[key][bytes]||0)){
   selected[key]=stat;rank[key]=score
  }
 });
 return selected
}
function rtcStream(report,stat,out,prev,now){
 // A codec renegotiation or track replacement may swap counters. Keep
 // identity only in the local previous sample, never on the wire.
 const ssrc=stat.ssrc??stat.id;
 if(ssrc!==prev?.ssrc)prev=null;
 const p=out?'cTx':'cRx',v={};
 const frames=out?stat.framesEncoded:stat.framesDecoded;
 const bytes=out?stat.bytesSent:stat.bytesReceived;
 const jb=stat.jitterBufferDelay,emitted=stat.jitterBufferEmittedCount;
 const duration=out?stat.totalEncodeTime:stat.totalDecodeTime;
 const target=stat.jitterBufferTargetDelay,min=stat.jitterBufferMinimumDelay;
 const sendDelay=stat.totalPacketSendDelay,packets=stat.packetsSent;
 const lost=stat.packetsLost,received=stat.packetsReceived;
 const time=good(stat.timestamp)?stat.timestamp:now;
 const mime=report.get?.(stat.codecId)?.mimeType;
 const codec=typeof mime==='string'?codecs[mime.toLowerCase().split('/')[1]]:0;
 set(v,p+'Codec',Number.isInteger(codec)?codec:0);
 set(v,p+'Hw',acceleration(out?stat.encoderImplementation:stat.decoderImplementation));
 set(v,p+'W',stat.frameWidth);set(v,p+'H',stat.frameHeight);
 set(v,p+'Fps',stat.framesPerSecond,10);
 if(out&&['none','cpu','bandwidth','other'].includes(stat.qualityLimitationReason))
  v.cLimit=['none','cpu','bandwidth','other'].indexOf(stat.qualityLimitationReason);
 if(!out&&good(stat.jitter))set(v,'cJitter',stat.jitter*1000);
 if(prev&&time>prev.time&&time-prev.time<=5000){
  const dt=time-prev.time,n=frames-prev.frames;
  if(good(frames)&&good(prev.frames)&&!(p+'Fps' in v))set(v,p+'Fps',1000*n/dt,10);
  if(good(bytes)&&good(prev.bytes))set(v,p+'Kbps',(bytes-prev.bytes)*8/dt);
  if(n>0&&good(prev.frames)&&good(prev.duration)&&good(duration))set(v,p+'Ms',(duration-prev.duration)*1000/n);
  if(!out&&good(jb)&&good(prev.jb)&&emitted>prev.emitted)
   set(v,'cJbuf',(jb-prev.jb)*1000/(emitted-prev.emitted));
  if(out&&packets>prev.packets&&good(prev.sendDelay))set(v,'cQMs',(sendDelay-prev.sendDelay)*1000/(packets-prev.packets),10);
  if(!out&&emitted>prev.emitted){
   if(good(prev.target))set(v,'cJgoal',(target-prev.target)*1000/(emitted-prev.emitted));
   if(good(prev.min))set(v,'cJmin',(min-prev.min)*1000/(emitted-prev.emitted))
  }
  const gap=lost-prev.lost,ok=received-prev.received;
  if(!out&&gap>=0&&ok>=0&&gap+ok>0)set(v,'cLost',1000*gap/(gap+ok))
 }
 return {v,frames,bytes,duration,lost,received,time,jb,emitted,ssrc,min,target,sendDelay,packets}
}
function stream(){return {frames:0,bytes:0,total:0,timed:0}}
function add(s,w,h,codec,preferred,bytes,ms){
 s.frames++;s.bytes+=bytes;s.w=w;s.h=h;s.codec=codec;s.hw=preferred?1:0;
 if(good(ms)){s.total+=ms;s.timed++}
}
function read(s,p,elapsed,v){
 if(elapsed>=500){
  set(v,p+'Fps',s.frames*1000/elapsed,10);
  set(v,p+'Kbps',s.bytes*8/elapsed)
 }
 if(s.frames){
  set(v,p+'W',s.w);set(v,p+'H',s.h);
  set(v,p+'Codec',s.codec);set(v,p+'Hw',s.hw);
  if(s.timed)set(v,p+'Ms',s.total/s.timed)
 }
}

// Local-only camera callback counters. getSettings().frameRate reports
// the negotiated camera rate and can stay at 30 while preview callbacks
// fall to 15. Keep the last complete measurement for the settings view.
class CaptureMeter{
 constructor(){this.reset()}
 reset(){this.count=this.pace=this.busy=this.queue=0}
 input(t,kind){
  if(this.kind!==kind||t-this.start>3800){
   this.kind=kind;this.reset();this.start=t;this.last=null
  }
  if(t-this.start>=1800){
   this.last={kind,at:t,fps:this.count*1000/(t-this.start),pace:this.pace,busy:this.busy,queue:this.queue};
   this.reset();this.start=t
  }
  this.count++
 }
 skip(reason){this[reason]++}
 read(){
  const s=this.last;
  if(!s||performance.now()-s.at>3800)return '';
  return s.kind+'回调 '+s.fps.toFixed(1)+' 帧/秒 · 跳帧（限频 '+s.pace+'，编码 '+s.busy+'，网络 '+s.queue+'）'
 }
}

export class CallStats{
 constructor(now=performance.now()){
  this.started=this.since=now;
  this.tx=stream();this.rx=stream();this.capture=new CaptureMeter();
  // Relay has at most a few frames in flight. Match decoder output to
  // input by local slot, never by subtracting unrelated device clocks.
  this.pending=new Float64Array(8*3);
  this.latency=new Float32Array(1024);
  this.count=this.total=this.delay=this.frames=0
 }
 // WebRTC estimates remote capture timestamps on the receiver's own
 // performance timeline using RTCP sender reports. Avoid RTT/2 or pairing
 // unrelated device clocks when an older WebView omits those fields.
 display(meta){
  const end=meta?.expectedDisplayTime,start=meta?.captureTime,recv=meta?.receiveTime;
  if(!good(end))return;
  if(good(recv)&&recv>0&&end>=recv&&end-recv<10000){
   this.delay+=end-recv;this.frames++
  }
  if(!good(start)||start===0||start>end||end-start>=10000||recv>0&&start>recv)return;
  this.latency[this.count++%this.latency.length]=end-start;
  this.total+=end-start
 }
 captureSummary(){return this.capture.read()}
 sent(w,h,codec,preferred,bytes,at){
  if(at>=this.started)add(this.tx,w,h,codec,preferred,bytes,performance.now()-at)
 }
 queued(seq,bytes){
  const i=(seq&7)*3;
  this.pending[i]=seq;this.pending[i+1]=bytes;this.pending[i+2]=performance.now()
 }
 decoded(seq,w,h,codec,preferred){
  const i=(seq&7)*3;
  if(this.pending[i]!==seq||!this.pending[i+1])return;
  add(this.rx,w,h,codec,preferred,this.pending[i+1],performance.now()-this.pending[i+2]);
  this.pending[i+1]=0
 }
 rtc(report,now,s,video=primaryVideo(report),sourceFps){
  const cur={at:now};
  report.forEach(stat=>{
   if(stat.type==='inbound-rtp'&&(stat.kind||stat.mediaType)==='audio'){
    const prev=this.last?.audio;
    const {jitterBufferDelay:delay,jitterBufferEmittedCount:count}=stat;
    cur.audio={ssrc:stat.ssrc,delay,count};
    if(prev&&stat.ssrc===prev.ssrc&&count>prev.count&&now-this.last.at<=5000)
     set(cur,'audioMs',1000*(delay-prev.delay)/(count-prev.count))
   }
   if(stat.type==='transport'){
    const pair=report.get?.(stat.selectedCandidatePairId),rtt=pair?.currentRoundTripTime;
    const local=report.get?.(pair?.localCandidateId)?.candidateType;
    const remote=report.get?.(pair?.remoteCandidateId)?.candidateType;
    if(local==='relay'||remote==='relay')cur.ice=2;
    else if(local&&remote)cur.ice=1;
    if(good(rtt))set(cur,'rtt',rtt*1000)
   }
   if(stat.type==='remote-inbound-rtp'&&(stat.kind||stat.mediaType)==='video'&&
      !('rtt' in cur)&&good(stat.roundTripTime))set(cur,'rtt',stat.roundTripTime*1000)
  });
  if(s.camera&&video.tx){
   cur.tx=rtcStream(report,video.tx,true,this.last?.tx,now);
   set(cur.tx.v,'cSrcFps',sourceFps,10)
  }
  if(s.peer.video&&video.rx){
   const r=video.rx;
   cur.rx=rtcStream(report,r,false,this.last?.rx,now);
   cur.feedback={cNackN:r.nackCount,cPliN:r.pliCount,cFreezeN:r.freezeCount};
   const prev=this.last;
   if(prev?.feedback&&cur.rx.ssrc===prev.rx.ssrc&&now-prev.at<=5000){
    this.events??={};
    for(const [k,n] of Object.entries(cur.feedback)){
     if(good(n)&&good(prev.feedback[k])&&n>=prev.feedback[k])
      this.events[k]=(this.events[k]||0)+n-prev.feedback[k]
    }
   }
  }
  this.last=cur
 }
 sample(s,now,load){
  const out={cPath:s.relay?2:1,cHot:+!!s.hot,cLoad:+!!load};
  if(s.camera){
   set(out,'cTier',s.tier);
   if(s.motion?.track===s.camera){
    set(out,'cCap60',s.motion.limit);
    set(out,'cLens60',s.motion.lens);
    set(out,'cWebMax',s.motion.webMax,10);
    set(out,'cWantFps',s.relay?s.relay.plan?.fps??s.sendFps:s.requestedFps??s.sendFps)
   }
   const dims=s.camera.getSettings?.();
   set(out,'cCamW',dims?.width);set(out,'cCamH',dims?.height);set(out,'cCamFps',dims?.frameRate,10)
  }
  if(s.relay){
   if(s.camera)read(this.tx,'cTx',now-this.since,out);
   if(s.peer.video)read(this.rx,'cRx',now-this.since,out);
   this.tx=stream();this.rx=stream()
  }else if(this.last&&now-this.last.at<=5000){
   if(s.camera)Object.assign(out,this.last.tx?.v);
   if(s.peer.video)Object.assign(out,this.last.rx?.v);
   set(out,'cAJbuf',this.last.audioMs);
   if(s.peer.video){
    Object.assign(out,this.events);
    if(typeof s.repair==='boolean')out.cRepair=+s.repair
   }
   set(out,'cRtt',this.last.rtt);set(out,'cIce',this.last.ice)
  }
  this.events=null;
  if(!s.relay&&s.peer.video){
   if(this.frames)set(out,'cDispMs',this.delay/this.frames);
   if(this.count){
    const sorted=this.latency.subarray(0,Math.min(this.count,this.latency.length)).sort();
    set(out,'cGlass',this.total/this.count);
    set(out,'cGlass95',sorted[Math.ceil(sorted.length*.95)-1])
   }
  }
  this.count=this.total=this.delay=this.frames=0;
  if(s.mini&&s.peer.video){
   const view=s.insetMeter?.stats(now,this.since);
   if(view){
    set(out,'cViewFps',view.fps,10);set(out,'cViewP95',view.p95);set(out,'cViewMax',view.max)
   }
  }
  this.since=now;
  return out
 }
}
