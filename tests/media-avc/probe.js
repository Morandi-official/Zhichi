// The compiled APK remains unmodified. Direct all signalling to the scratch
// server and force relay-only ICE through the closed in-process switch.
(({port,signal,preview,token,syntheticHeight})=>{
 window.WebSocket=class extends WebSocket {
  constructor(url,protocol){
   const path=new URL(url).pathname;
   if(!['/v1/play','/v1/day','/v1/browse'].includes(path))throw Error('Unexpected socket');
   super('ws://127.0.0.1:'+(path==='/v1/browse'?preview:signal)+path,protocol);
   if(path==='/v1/play')this.addEventListener('message',event=>{
    if(typeof event.data!=='string'||!event.data.includes('"report"'))return;
    const msg=JSON.parse(event.data),d=msg.d;
    if(msg.t==='cinema'&&d?.kind==='report'&&Number.isInteger(d.n))
     window.screenProbe.reports.push({at:performance.timeOrigin+performance.now(),seq:d.n,fps:d.fps})
   });
  }
 };
 window.Duo={
  landscape(){},edgeToEdge(){},buzz(){},gameRefresh(){},prepareCapture(){},
  capturePrompt:()=>false,callActive(){},cinemaReady:()=>true,xtReady:()=>true,
  cinema(id,k,v){
   if(k==='open')window.opened=true;
   if(k==='begin'){
    window.sid=id;
    if(!v.endsWith('guest'))setTimeout(()=>duoBT(id,'surface',true),1);
   }
   if(k==='end')setTimeout(()=>{duoVisibility(false)},1)
  }
 };
 if(syntheticHeight)window.Duo.cameraHighRate=()=>syntheticHeight;
 const channelEvents=[];
 window.RTCPeerConnection=class extends RTCPeerConnection{
  async setLocalDescription(o){
   await super.setLocalDescription(o);
   const flags=d=>(d?.sdp?.match(/^a=rtcp-fb:\d+ nack\r?$/gm)||[]).length
   channelEvents.push({kind:'sdp'+flags(this.localDescription)+'-'+flags(this.remoteDescription),at:performance.now()})
  }
  constructor(config={}){
   super({...config,iceTransportPolicy:'relay',iceServers:[{urls:'turn:127.0.0.1:'+port+'?transport=tcp',username:'test',credential:token}]});
   window.pc=this;
  }
  setConfiguration(config={}){
   const {iceServers}=this.getConfiguration();
   super.setConfiguration({...config,iceServers,iceTransportPolicy:'relay'});
  }
 };
 let prev=null,last;
 window.obs=[];
 window.observed=[];
 window.watch=()=>{
  let v=document.querySelector('#duocall .cw-remote');
  const seen=(t,m)=>{
   if(Number.isFinite(m.expectedDisplayTime)){
    const now=m.expectedDisplayTime,delta=now-last;
    const rec={at:performance.now(),frame:m.presentedFrames};
    if(delta>0)rec.gap=delta;
    if(m.receiveTime>0&&now>=m.receiveTime)rec.display=now-m.receiveTime;
    if(m.captureTime>0&&m.receiveTime>=m.captureTime&&now-m.captureTime<5000)rec.glass=now-m.captureTime;
    observed.push(rec);last=now
   }
   v.requestVideoFrameCallback(seen)
  };v.requestVideoFrameCallback(seen);
 };
 // No private IDs or ICE details are exported. Compute one-second counter deltas.
 window.measure=async()=>{
  const rep=await pc.getStats();
  const rows=Array.from(rep.values());
  const selected=(kind,tx=false)=>rows.filter(r=>r.type===(tx?'outbound-rtp':'inbound-rtp')&&r.kind===kind)
   .sort((a,b)=>(b.framesPerSecond||0)-(a.framesPerSecond||0))[0];
  const tx=selected('video',true),rx=selected('video'),audio=selected('audio');
  if(!tx||!rx)return;
  const src=rep.get(tx.mediaSourceId),t=performance.now(),pair=rep.get(rep.get(tx.transportId)?.selectedCandidatePairId);
  const nack=d=>(d?.sdp?.match(/^a=rtcp-fb:\d+ nack\r?$/gm)||[]).length;const info={on:nack(pc.localDescription),dcEvents:channelEvents.splice(0),
   at:t,state:pc.connectionState,local:rep.get(pair?.localCandidateId)?.candidateType,remote:rep.get(pair?.remoteCandidateId)?.candidateType,
   transport:rep.get(pair?.localCandidateId)?.relayProtocol,source:src?.framesPerSecond,tx:tx.framesPerSecond,rx:rx.framesPerSecond,txh:tx.frameHeight,rxh:rx.frameHeight,
   encode:tx.encoderImplementation,decode:rx.decoderImplementation,lim:tx.qualityLimitationReason,codec:rep.get(tx.codecId)?.mimeType,rtt:pair?.currentRoundTripTime*1000,
   av:pair?.availableOutgoingBitrate/1000,jitter:rx.jitter*1000,bufferTarget:pc.getReceivers().find(r=>r.track.kind==='video')?.jitterBufferTarget};
  if(syntheticHeight){
   const sender=pc.getSenders().find(s=>s.track?.kind==='video');
   const capture=sender?.track?.getSettings();
   info.captureH=capture?.height;
   info.captureHz=capture?.frameRate;
   info.maxSendHz=sender?.getParameters().encodings?.[0]?.maxFramerate;
  }
  if(prev){
   const delta=(x,key)=>x?.[key]-prev.get(x?.id)?.[key],fps=(x,key)=>delta(x,key)*1000/delta(x,'timestamp');
   const mean=(x,key,n)=>delta(x,key)*1000/delta(x,n);
   Object.assign(info,{srcFps:fps(src,'frames'),txFps:fps(tx,'framesSent'),rxFps:fps(rx,'framesDecoded'),
    kbps:fps(tx,'bytesSent')*.008,encMs:mean(tx,'totalEncodeTime','framesEncoded'),decMs:mean(rx,'totalDecodeTime','framesDecoded'),
    packetMs:mean(tx,'totalPacketSendDelay','packetsSent'),jbuf:mean(rx,'jitterBufferDelay','jitterBufferEmittedCount'),jtarget:mean(rx,'jitterBufferTargetDelay','jitterBufferEmittedCount'),
    jmin:mean(rx,'jitterBufferMinimumDelay','jitterBufferEmittedCount'),audioJbuf:mean(audio,'jitterBufferDelay','jitterBufferEmittedCount'),
    aIn:delta(audio,'packetsReceived'),aOut:delta(selected('audio',true),'packetsSent'),
    aConceal:delta(audio,'concealedSamples'),aSamples:delta(audio,'totalSamplesReceived'),
    aEmitted:delta(audio,'jitterBufferEmittedCount'),aEnergy:delta(audio,'totalAudioEnergy'),
    aSilent:delta(audio,'silentConcealedSamples'),aTarget:mean(audio,'jitterBufferTargetDelay','jitterBufferEmittedCount'),
    drop:delta(rx,'framesDropped'),lost:delta(rx,'packetsLost'),recv:delta(rx,'packetsReceived'),nack:delta(rx,'nackCount'),pli:delta(rx,'pliCount'),freeze:delta(rx,'freezeCount')});
  }
  for(const k in info)if(typeof info[k]==='number'&&!Number.isFinite(info[k]))info[k]=null;
  prev=rep;obs.push(info)
 };
})(__LOOP_CONFIG__)
