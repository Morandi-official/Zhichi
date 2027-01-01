import {AndroidRtc,nativeSupported} from './android-rtc.js';
import {alignPlayout,negotiatedRepair} from './repair.js';
import {startCamera,sourceSample,backoff,observeRtc,assessCamera,preferHD,highGame,wanted,sending,fastModes} from './rate.js';
import {paceCamera,reduced} from './rtc-pace.js';
import {key,native,read,store} from '../platform.js';
import {outputLevel} from './volume.js';
import {CallView} from './view.js';
import {CallStats,primaryVideo} from './stats.js';
import {SmoothMeter} from './smooth.js';
import {CallRelay,profiles,capabilities} from './relay.js';

const info=s=>({video:!!s.camera,mute:!!s.muted,cam60:1,...capabilities()});
function notifyCamera(s){
 native?.cameraActive?.(!!s.camera);
 if(s.camera)native?.cameraBudget?.(s.sendFps===60?60:30)
}
function samplePower(s,now){
 if(!s.thermalAt||now>=s.thermalAt){
  s.hot=!!native?.powerLimited?.();s.thermalAt=now+3000
 }
}
// Keep the wire and stored codes stable across releases. The two
// intermediate tiers remain available to the congestion controller.
function selectedTier(){
 const old=read('callQuality',0);
 if(old===1||old===3){store('callQuality',old+1);return old+1}
 return [0,2,4,5].includes(old)?old:0
}
function captureHeight(s){
 if(s.tier===2||(!s.tier&&s.playing&&!s.gameHD))return 360;
 if(s.hot)return s.playing?360:540;
 if(s.tier===4||s.captureLimited||reduced(s)||preferHD(s,performance.now())||
    !s.tier&&(s.playing?!highGame(s,performance.now()):s.warming))return 720;
 if((s.phase==='talk'||s.phase==='incoming')&&!s.peer.fhd||s.relay&&!s.relay.fullHD)return 720;
 return 1080
}
const face=(front,height,fps=30)=>({facingMode:{ideal:front?'user':'environment'},
 width:{ideal:height*16/9},height:{ideal:height},frameRate:{ideal:fps,max:fps},
 advanced:[...(fps===60?[{frameRate:{min:58}}]:[]),{frameRate:{min:30}},{frameRate:{min:24}}]});
// The user setting is a ceiling. Don't advertise 1080p or waste encoder
// bandwidth when the camera delivered 720p or the peer lacks support.
function ceiling(s,dims){
 let cap=s.tier?s.tier-1:s.playing?(highGame(s,performance.now())?4:s.gameHD?3:1):4;
 if(cap===4&&(preferHD(s,performance.now())||reduced(s)||!s.peer.fhd||s.relay&&!s.relay.fullHD))cap=3;
 if(dims?.width&&dims.height){
  const short=Math.min(dims.width,dims.height);
  while(cap>0&&profiles[cap].height>short)cap--
 }
 return cap
}
// A brief G-only burst should not prevent the independent camera encoder
// from finishing its one in-flight frame. Calling this per capture is cheap.
function relayPressure(link,s){
 if(!link.pressured)return false;
 const lanes=link.lanes;
 return !s.playing||!lanes?.G?.live||!lanes.C?.live||lanes.C.busy||
  link.ws?.bufferedAmount>32000||s.gameBusyAt!=null&&performance.now()-s.gameBusyAt>=1400
}
const audio={echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1};
// The gain remains a local fader. Both direct and relayed speech then
// share rumble removal and a soft knee for peaks that would clip on a
// phone speaker when mixed with game or movie playback.
function speechOutput(ctx){
 const gain=ctx.createGain();
 const hp=ctx.createBiquadFilter();hp.type='highpass';
 hp.frequency.value=72;hp.Q.value=.707;
 const peak=ctx.createWaveShaper(),curve=new Float32Array(2049);
 for(let i=0;i<curve.length;i++){
  const x=i/1024-1,a=Math.abs(x);
  curve[i]=Math.sign(x)*(a<=.65?a:.65+.24*Math.tanh((a-.65)/.24))
 }
 peak.curve=curve;gain.connect(hp);hp.connect(peak);peak.connect(ctx.destination);
 return gain
}
function hangup(track){if(track){track.onended=null;track.stop()}}
function stopCamera(s){
 const camera=s.camera,reader=s.relay?.capture;
 if(!camera)return;
 camera.onended=null;
 if(reader?.stopTrack)return reader.stopTrack(camera);
 camera.stop()
}
const reason={busy:'对方正在通话，请稍后再试',offline:'伙伴不在线',unsupported:'搭档暂时无法接听',timeout:'对方未接听',consent:'请在房间内手动发起通话'};
function getTracks(mic,video){
 native?.prepareCapture?.(mic,!!video);
 return navigator.mediaDevices.getUserMedia({audio:mic?audio:false,video})
}
// Prefer Android's interactive AVC path in both offer and answer. Reorder
// only the receiver's advertised codecs, retaining RTX, FEC and all other
// formats. WebRTC still chooses the common set and owns the SDP.
function preferAvc(t){
 if(!native||!t.setCodecPreferences)return;
 try{
  const send=RTCRtpSender.getCapabilities('video').codecs;
  const receive=RTCRtpReceiver.getCapabilities('video').codecs;
  const profile=c=>{
   const fmt=c.sdpFmtpLine||'';
   if(!/^video\/h264$/i.test(c.mimeType)||!/(?:^|;)\s*packetization-mode=1\s*(?:;|$)/i.test(fmt))return '';
   // The last byte is a negotiated level, not a profile.
   return /(?:^|;)\s*profile-level-id=([\da-f]{4})/i.exec(fmt)?.[1].toLowerCase()||'42e0'
  };
  const local=new Set(send.map(profile).filter(Boolean));
  const preferred=[],rest=[];
  for(const c of receive)(local.has(profile(c))?preferred:rest).push(c);
  // Use the highest mutually advertised level first (1080p60 requires
  // 4.2). Preserve every original entry and leave SDP ownership to RTC.
  const level=c=>parseInt(/profile-level-id=[\da-f]{4}([\da-f]{2})/i.exec(c.sdpFmtpLine)?.[1]||'1f',16);
  const common=c=>Math.min(level(c),Math.max(...send.filter(x=>profile(x)===profile(c)).map(level)));
  if(preferred.length)t.setCodecPreferences([...preferred.sort((a,b)=>common(b)-common(a)),...rest])
 }catch{} // Some WebViews expose capabilities but reject preferences.
}
// Neither a codec name nor WebRTC's efficiency flag proves hardware use.
// Present only reported fields, never an estimated rate or requested cap.
function rtcLine(report,stat,out){
 const codec=report.get?.(stat.codecId)?.mimeType?.split('/')[1];
 const impl=out?stat.encoderImplementation:stat.decoderImplementation;
 const efficient=out?stat.powerEfficientEncoder:stat.powerEfficientDecoder;
 const fps=stat.framesPerSecond,parts=[];
 if(codec&&/^[a-z0-9.-]{1,16}$/i.test(codec))parts.push(/^h264$/i.test(codec)?'H.264':codec);
 if(impl)parts.push(String(impl).replace(/[^a-z0-9 ():._+-]/gi,'').trim().slice(0,52));
 if(typeof efficient==='boolean')parts.push(efficient?'高能效':'非高能效');
 if(Number.isFinite(fps)&&fps>=0)parts.push(Math.round(fps)+' 帧/秒');
 const line=parts.filter(Boolean).join(' · ');
 return line?(out?'发送 ':'接收 ')+line:''
}
export class Phone{
 constructor(link,room,notice,mix,foreground){
  this.link=link;this.room=room;this.notice=notice;this.mix=mix;this.foreground=foreground;
  this.view=new CallView(cmd=>this.action(cmd))
 }
 peer(){const r=this.room();return r&&!r.solo?r.players[1-r.seat]:null}
 sync(r=this.room()){
  const s=this.s;
  if(!s)return;
  if(!r||r.solo||r.code!==s.code||!r.players[1-r.seat]?.online){this.finish('通话已结束');return}
  const play=['count','play'].includes(r.phase);
  const changed=s.playing!==play&&s.phase==='talk';
  if(changed){s.mini=true;s.details=false;s.gameHD=false;s.clearSince=null;s.retryHD=0}
  s.playing=play;s.game=r.game;
  if(changed)this.tune(s);
  this.draw()
 }
 // BT, XT and Unity can temporarily detach the WebView while the same
 // Android activity is foreground. Follow the same owner as app visibility.
 get visible(){return this.foreground?.()??!document.hidden}
 get ready(){return this.s?.phase==='talk'}
 // The room-level owner enables counters only while a pair is syncing.
 // Clear both directions immediately at an opt-out or a path transition.
 get perfActive(){return !!this._perfActive}
 set perfActive(value){
  this._perfActive=value===true;
  if(this.s)this.syncPerf(this.s)
 }
 syncPerf(s){
  if(s.android){s.android.configure();return}
  const room=this.perfActive&&this.ready&&s.connected&&this.room();
  const on=room&&!room.solo&&room.code===s.code&&room.players[1-room.seat]?.online&&(s.camera||s.peer.video);
  if(!on)s.perf=null;
  else if(!s.perf||s.relay&&s.relay.perf!==s.perf)s.perf=new CallStats();
  if(s.relay)s.relay.perf=s.perf;
  else if(s.pc&&this.view?.remote)this.insetState(s)
 }
 perfSample(){
  const s=this.s;
  if(!s||!this.perfActive)return {};
  this.syncPerf(s);
  if(s.android)return s.android.sample();
  return s.perf?.sample(s,performance.now(),this.congested)||{}
 }
 get rtcSummary(){
  const s=this.s,r=s?.rtcSample;
  if(!s?.connected||!s.pc||!r||performance.now()-r.at>5000)return '';
  return [s.camera===r.camera&&r.send,s.peer.video&&r.receive].filter(Boolean).join('，')
 }
 // Screen sharing reads this first, so a burst on the preview socket
 // can be reduced before it forces the camera down a level.
 get urgent(){
  const s=this.s,now=performance.now();
  return this.ready&&(s.hot||now<s.relay?.audioLagUntil||now<s.peerLagUntil||now<s.rtcSpeechUntil||!!s.backedUp)
 }
 get congested(){
  const s=this.s,now=performance.now();
  return this.ready&&(now<s.slowUntil||now<s.relay?.slowUntil||now<s.holdUntil||
   now<s.relay?.audioLagUntil||now<s.peerLagUntil||now<s.rtcBusyUntil||now<s.rtcSpeechUntil||!!s.backedUp)
 }
 send(s,op,data={}){
  return this.s===s&&this.link.send('call',{op,id:s.id,data})
 }
 // Count only actual remote presentation callbacks in the inset. Preserve
 // the snapshot while reading settings, not the time spent in the dialog.
 insetState(s){
  const video=s.phase==='talk'&&s.peer.video;
  if(!video)s.insetSnapshot='';
  if(video&&s.mini){
   if(!s.insetMeter){s.insetMeter=new SmoothMeter();s.insetSnapshot=''}
  }else if(s.insetMeter){
   if(video)s.insetSnapshot=s.insetMeter.read();
   s.insetMeter=null
  }
  const v=this.view.remote,pc=s.pc;
  if(!pc||!video||(!s.insetMeter&&!s.perf)){this.stopInset(s);return}
  if(s.insetFrame||!v?.requestVideoFrameCallback)return;
  const next=(t,meta)=>{
   if(this.s!==s||s.pc!==pc||s.insetFrame!==next)return;
   s.insetMeter?.add(t);s.perf?.display(meta);
   try{s.insetID=v.requestVideoFrameCallback(next)}catch{this.stopInset(s)}
  };
  s.insetFrame=next;
  try{s.insetID=v.requestVideoFrameCallback(next)}catch{this.stopInset(s)}
 }
 stopInset(s){
  if(!s.insetFrame)return;
  s.insetFrame=null;
  try{this.view.remote.cancelVideoFrameCallback?.(s.insetID)}catch{}
  s.insetID=null
 }
 videoPath(s){
  if(s.android)return s.details&&!s.mini?s.android.describe():'';
  return s.details&&!s.mini?
   [s.relay?.summary?.()||this.rtcSummary,s.insetSnapshot].filter(Boolean).join('\n'):''
 }
 draw(){
  const s=this.s;
  if(s){this.insetState(s);s.videoPath=this.videoPath(s)}
  this.view.draw(s);s?.android?.place()
 }
 open(incoming){
  const peer=this.peer(),r=this.room();
  if(!peer?.online){if(!incoming)this.notice('请先等伙伴进入房间');return}
  if(this.s){this.s.mini=false;this.draw();return}
  const tier=selectedTier();
  const s=this.s={phase:incoming?'incoming':'prepare',id:incoming?.id||key().slice(0,16),name:peer.name,code:r.code,game:r.game,playing:['play','count'].includes(r.phase),
   peer:incoming?.data||{},front:true,caller:!incoming,quality:2,tier,warming:true,since:performance.now(),candidates:[]};
  s.timer=setTimeout(()=>this.expire(s),incoming?45000:40000);
  if(!incoming)this.request(s);
  else this.draw()
 }
 expire(s){if(this.s===s&&!this.ready)this.finish('通话邀请已超时',true)}
 async request(s){
  const answering=!s.caller;
  const engine=nativeSupported();
  if(!engine&&!navigator.mediaDevices?.getUserMedia){this.finish('请更新 Android 系统 WebView 后重试',true);return}
  s.phase='prepare';this.draw();
  try{
   if(engine){
    s.android=new AndroidRtc(this,s);
    await s.android.permit();
    if(this.s!==s)return;
    if(!this.visible||this.room()?.code!==s.code||!this.peer()?.online)throw Error('closed');
    s.camera=true
   }else{
    s.ctx=new AudioContext({latencyHint:'interactive'});
    s.ctx.resume().catch(()=>{});
    const input=await getTracks(true,face(true,s.captureHeight=captureHeight(s)));
    if(this.s!==s){input.getTracks().forEach(hangup);return}
    s.mic=input.getAudioTracks()[0];s.camera=input.getVideoTracks()[0];
    if(!s.mic||!s.camera||!this.visible||this.room()?.code!==s.code||!this.peer()?.online)throw Error('capture');
    s.mic.onended=()=>{if(this.s===s)this.finish('麦克风已断开',true)};
    this.preview(s);
   }
   // Calls never grant screen access, even to a legacy peer.
   const data=info(s);
   if(!this.send(s,answering?'accept':'invite',data))throw Error('offline');
   if(answering)this.connect(s);
   else {
    clearTimeout(s.timer);
    s.phase='wait';s.timer=setTimeout(()=>this.expire(s),46000);this.draw()
   }
  }catch{
   if(this.s!==s)return;
   this.finish('视频通话未开启，请检查相机、麦克风权限和网络',true)
  }
 }
 preview(s){
  const video=this.view.me;
  // Capability queries run only after getUserMedia has granted a track.
  startCamera(s,native);s.captureFps=30;
  if(s.phase==='talk')notifyCamera(s);
  s.relay?.source(s.camera);
  if(s.camera){
   // Camera motion should survive resolution adaptation. This is a
   // WebRTC preference, never a change to the game clock.
   try{if('contentHint' in s.camera)s.camera.contentHint='motion'}catch{}
   video.srcObject=new MediaStream([s.camera]);video.play().catch(()=>{});
   s.camera.onended=()=>{if(this.s===s)this.video(s,false)}
  }else video.srcObject=null
 }
 // The relay can shed mode messages while the receiver is congested.
 // Repeat only a changed status, using the latest state, on the existing
 // tuning interval. Nothing is queued across calls or camera switches.
 announce(s){
  this.send(s,'mode',info(s));
  s.repeatMode=performance.now()+1300;s.modeRetries=2
 }
 async video(s,on,flip=false){
  if(s.android){
   if(s.android.switching)return;
   if(flip)s.front=!s.front;
   if(flip||!on){s.fastMotion=false;s.motionActive=false;s.motionOffered=false}
   s.camera=on;notifyCamera(s);
   s.android.configure();this.announce(s);this.draw();return
  }
  if(s.changing||s.webStarting)return;
  s.changing=true;
  const released=stopCamera(s);s.camera=null;
  s.relay?.resetVideo();
  s.perf=null;this.syncPerf(s);
  this.preview(s);this.send(s,'mode',info(s));this.draw();
  if(flip)s.front=!s.front;
  try{
   if(on){
    if(released){await released;if(this.s!==s)return}
    const input=await getTracks(false,face(s.front,s.captureHeight=captureHeight(s)));
    if(this.s!==s){input.getTracks().forEach(hangup);return}
    s.camera=input.getVideoTracks()[0];
    this.preview(s)
   }
   if(s.sender&&s.pc)await s.sender.replaceTrack(s.camera||null)
  }catch{
   if(this.s!==s)return;
   if(s.camera&&s.pc)this.fallback(s);
   else this.notice('摄像头不可用，语音仍可使用')
  }finally{
   if(this.s===s){
    s.changing=false;this.announce(s);this.draw();this.tune(s,true)
   }
  }
 }
 playback(){
  const s=this.s;
  if(s?.android){s.android.configure();return}
  if(!s?.ctx||!s.output||s.ctx.state==='closed')return;
  s.output.gain.setTargetAtTime(s.quiet?0:outputLevel('call'),s.ctx.currentTime,.009)
 }
 action(cmd){
  const s=this.s;if(!s)return;
  switch(cmd){
   case 'video':
    if(s.phase==='incoming')this.request(s);return;
   case 'reject':this.send(s,'decline');this.finish();return;
   case 'end':this.finish('',true);return;
   case 'close':if(!this.ready){this.finish('',true);return}s.mini=true;s.details=false;break;
   case 'expand':s.mini=false;break;
   case 'more':if(!this.ready||s.mini)return;s.details=!s.details;break;
   case 'mic':
    if(!this.ready)return;
    s.muted=!s.muted;
    if(s.android)s.android.configure();else if(s.mic)s.mic.enabled=!s.muted;
    this.announce(s);break;
   case 'listen':s.quiet=!s.quiet;this.playback();break;
   case 'camera':case 'flip':if(this.ready)this.video(s,cmd==='flip'||!s.camera,cmd==='flip');return;
   default:
    if(!/^tier[02456]$/.test(cmd))return;
    if(cmd==='tier6'){
     if(!(s.android&&!s.android.switching&&s.front&&s.motionOffered&&s.camera&&this.ready))return;
     if(this.urgent||performance.now()<s.slowUntil||s.playing&&this.link?.lanes?.G?.busy){
      this.notice('当前负载较高，请稍后再试高速前摄');this.draw();return
     }
    }
    s.captureLimited=false;s.encoderPressure=s.captureStable=null;
    // Extra camera surfaces are opt-in for this call only. Retain the saved
    // normal quality for the next call and clear the opt-in on camera flip.
    s.fastMotion=cmd==='tier6';
    if(!s.fastMotion)s.motionActive=false;
    s.tier=s.fastMotion?4:Number(cmd[4]);
    if(!s.fastMotion)store('callQuality',s.tier);
    if(this.ready)this.tune(s,true)
  }
  this.draw()
 }
 async event({op,id,data}){
  const s=this.s;
  if(op==='invite'){
   if(data?.video!==true){this.link.send('call',{op:'decline',id,data:{reason:'unsupported'}});return}
   if(this.s){this.link.send('call',{op:'decline',id,data:{reason:'busy'}});return}
   this.open({id,data});if(this.s)this.mix('ring');return
  }
  if(!s||s.id!==id)return;
  if(op==='end'||op==='decline'){this.finish(reason[data.reason]||(op==='decline'?'对方未接听':'通话已结束'));return}
  if(op==='accept'&&s.phase==='wait'&&s.caller){
   if(data?.video!==true)return this.finish('请对方用视频接听',true);
   s.peer=data;this.connect(s);return
  }
  if(!this.ready)return;
  if(op==='mode'){
   if(data.noAvc===true)s.relay?.disableAvc();
   if(data.noFHD===true&&s.relay?.fullHD){
    // Peer cannot decode our stream. Its own camera can still send FHD.
    s.relay.noFHD=true;s.relay.resetVideo();this.tune(s,true)
   }
   if(data.audioLag===true)s.peerLagUntil=performance.now()+3200;
   if(data.requestKey===true)s.relay?.requestKey();
   if(data.slow===true&&s.camera){
    const now=performance.now(),fresh=!(s.slowUntil>now);
    s.slowUntil=now+(s.playing?5100:1750);
    if(fresh)this.tune(s)
   }
   if(data.noVP===true&&s.peer.vp){s.peer.vp=false;s.relay?.resetVideo()}
   else if(data.vpBusy===true)s.relay?.suspendVP()
   if(data.noOpus===true)s.peer.opus=false;
   // Transport feedback must not replace the on-screen controls mid-touch.
   if(typeof data.video!=='boolean')return;
   if(s.peer.video===data.video&&!!s.peer.mute===!!data.mute)return;
   const change=s.peer.video!==data.video;
   s.peer.video=data.video;s.peer.mute=!!data.mute;
   if(change){s.perf=null;this.syncPerf(s)}
   if(!s.peer.video){s.picture=false;s.relay?.resetPicture()}
   else if(s.android?.seen||s.pc&&this.view.remote.readyState>=2)s.picture=true;
   this.draw();return
  }
  if(op==='fallback'){this.fallback(s,false);return}
  if(s.android){
   if(!s.android.switching&&(op==='ice'||op==='offer'&&!s.caller||op==='answer'&&s.caller))
    s.android.write(op,data);
   return
  }
  const pc=s.pc;if(!pc)return;
  try{
   if(op==='ice'){
    if(pc.remoteDescription)await pc.addIceCandidate(data);
    else if(s.candidates.length<64)s.candidates.push(data);
    return
   }
   if((op==='offer'&&!s.caller)||(op==='answer'&&s.caller)){
    await pc.setRemoteDescription({type:op,sdp:data.sdp});
    if(this.s!==s||pc!==s.pc)return;
    while(s.candidates.length)await pc.addIceCandidate(s.candidates.shift()).catch(()=>{});
    if(!s.caller){
     const tr=pc.getTransceivers();
     for(const t of tr){
      t.direction='sendrecv';
      if(t.receiver.track.kind==='video'){preferAvc(t);s.sender=t.sender;await t.sender.replaceTrack(s.camera||null)}
      else await t.sender.replaceTrack(s.mic)
     }
     await pc.setLocalDescription(await pc.createAnswer());
     this.send(s,'answer',pc.localDescription.toJSON())
    }
    this.tune(s,true)
   }
  }catch{if(op!=='ice')this.fallback(s)}
 }
 connect(s){
  clearTimeout(s.timer);
  if(!s.android){s.output=speechOutput(s.ctx);s.output.gain.value=outputLevel('call')}
  s.phase='talk';s.since=performance.now();s.mini=true;
  this.mix(true);native?.callActive?.(true);notifyCamera(s);this.draw();
  if(s.android){
   // The first start must already reflect thermal and power-saver limits.
   // A configure right after start would tear down the opening Camera2 session.
   samplePower(s,performance.now());
   s.android.connect()
  }
  this.tune(s,true);s.tick=setInterval(()=>this.tune(s),1000);
  if(s.android)return;
  this.rtc(s).catch(()=>this.fallback(s))
 }
 async rtc(s){
  // Room-provided ICE only. Retain the encrypted relay for older servers.
  const pc=s.pc=new RTCPeerConnection({iceServers:this.link?.iceServers||[],bundlePolicy:'max-bundle'});
  const v=this.view.remote;
  const stream=new MediaStream();v.muted=true;v.srcObject=stream;
  this.insetState(s);
  pc.ontrack=e=>{
   if(s.pc!==pc)return;
   if(e.track.kind==='audio'){
    try{
     s.direct?.disconnect();
     s.direct=s.ctx.createMediaStreamSource(new MediaStream([e.track]));
     s.direct.connect(s.output)
    }catch{this.fallback(s)}
   }
   // Remove the previous minimum wait on good video links. These values
   // are hints only. Real decoder delay is measured via getStats.
   try{
    const r=e.receiver,ms=e.track.kind==='video'?0:20;
    if(e.track.kind==='video'){s.videoReceiver=r;s.asked=0;s.audioWindow=null}
    if(r&&'jitterBufferTarget' in r)r.jitterBufferTarget=ms;
    else if(r&&'playoutDelayHint' in r)r.playoutDelayHint=ms/1000
   }catch{}
   // Chromium needs an attached, muted playout sink even with Web Audio.
   stream.addTrack(e.track);
   e.track.onunmute=()=>{if(s.pc===pc&&e.track.kind==='video'){s.picture=true;this.draw()}};
   v.play().catch(()=>{})
  };
  const changed=()=>{
   if(s.pc!==pc||s!==this.s)return;
   const life=pc.connectionState||pc.iceConnectionState;
   if(life==='failed'||life==='closed'){this.fallback(s);return}
   const ok=['connected','completed'].includes(life);
   if(ok&&!s.connected){s.repair=negotiatedRepair(pc);s.connected=true;clearTimeout(s.deadline);this.tune(s,true)}
   if(life==='disconnected'&&s.connected){s.connected=false;this.syncPerf(s);s.deadline=setTimeout(()=>this.fallback(s),1800)}
  };
  pc.onconnectionstatechange=pc.oniceconnectionstatechange=changed;
  pc.onicecandidate=e=>{if(e.candidate&&pc===s.pc)this.send(s,'ice',e.candidate.toJSON())};
  s.deadline=setTimeout(()=>this.fallback(s),4300);
  if(s.caller){
   pc.addTransceiver(s.mic,{direction:'sendrecv'});
   const video=pc.addTransceiver(s.camera||'video',{direction:'sendrecv'});
   preferAvc(video);s.sender=video.sender;
   await pc.setLocalDescription(await pc.createOffer());
   if(s.pc===pc)this.send(s,'offer',pc.localDescription.toJSON())
  }
 }
 // The peer has already made the irreversible switch to the room's
 // encrypted relay. Do not start another offer, and do not call
 // getUserMedia until Android has released the original camera and mic.
 async webRelay(s){
  if(this.s!==s||!this.ready||s.webStarting)return;
  const video=!!s.camera;
  s.webStarting=true;s.picture=false;s.camera=null;s.connected=false;
  try{
   s.ctx=new AudioContext({latencyHint:'interactive'});
   s.ctx.resume().catch(()=>{});
   s.output=speechOutput(s.ctx);s.output.gain.value=s.quiet?0:outputLevel('call');
   const input=await navigator.mediaDevices.getUserMedia({audio,video:video?face(s.front,720):false});
   if(this.s!==s){input.getTracks().forEach(hangup);return}
   s.mic=input.getAudioTracks()[0];s.camera=input.getVideoTracks()[0];
   if(!s.mic||!this.visible)throw Error('capture');
   s.mic.enabled=!s.muted;
   s.mic.onended=()=>{if(this.s===s)this.finish('麦克风已断开',true)};
   this.preview(s);
   s.webStarting=false;
   this.fallback(s,false)
  }catch{if(this.s===s)this.finish('设备未能恢复通话，请重新连接',true)}
 }
 fallback(s,notify=true){
  if(s!==this.s||s.relay||!this.ready||s.webStarting)return;
  if(s.android){s.android.transfer(notify);return}
  clearTimeout(s.deadline);
  this.stopInset(s);
  const pc=s.pc;s.pc=null;s.sender=null;pc?.close();
  s.videoReceiver=s.audioWindow=null;
  s.direct?.disconnect();s.direct=null;this.view.remote.srcObject=null;s.connected=true;s.picture=false;
  if(notify)this.send(s,'fallback');
  const relay=s.relay=new CallRelay({
   id:s.id,ctx:s.ctx,output:s.output,cap:s.peer,mic:s.mic,local:this.view.me,remote:this.view.canvas,
   fast:()=>s.sendFps===60,rejectFast:()=>backoff(s,performance.now(),true),
   stagger:!s.caller,small:()=>!!s.mini,camera:()=>!!s.camera,quality:()=>s.quality,listening:()=>!s.quiet,playing:()=>s.playing,
   queued:()=>this.link.mediaPending?.('C')??this.link.ws?.bufferedAmount??Infinity,
   voiceQueue:()=>this.link.ws?.bufferedAmount??Infinity,
   pressured:()=>this.urgent||relayPressure(this.link,s),
   send:bytes=>this.s===s&&this.link.media(bytes),
   requestKey:()=>{
    const now=performance.now(),repeated=now-s.lastRequest<1900;
    s.lastRequest=now;
    this.feedback(s,true,repeated)
   },
   fail:k=>{
    if(this.s!==s)return;
    if(k==='audio')this.finish('当前设备无法转接语音',true);
    else if(k==='vpBusy')this.send(s,'mode',{vpBusy:true});
    else this.send(s,'mode',k==='avc'?{noAvc:true}:k==='vp'?{noVP:true}:k==='fhd'?{noFHD:true}:{noOpus:true})
   },
   // The sender also needs audio feedback while sharing a game. Without
   // this, modem queues can starve speech without filling bufferedAmount.
   audioLag:()=>{if(s.peer.fhd)this.send(s,'mode',{audioLag:true})},
   paintInset:()=>{if(this.s===s)s.insetMeter?.add()},
   painted:()=>{if(this.s===s&&!s.picture){s.picture=true;this.draw()}}
  });
  try{relay.start();this.draw();this.tune(s,true)}catch{this.finish('当前设备无法转接通话',true)}
 }
 receive(bytes){this.s?.relay?.receive(bytes)}
 feedback(s,requestKey,slow){
  const now=performance.now();
  if(!s.peer.video||this.s!==s)return;
  const data={};
  if(requestKey)data.requestKey=true;
  if(slow&&now>=(s.nextSlow||0)){data.slow=true;s.nextSlow=now+3800}
  if(data.slow||requestKey)this.send(s,'mode',data)
 }
 // Only a settings change, a camera swap, or entering/leaving a game
 // should reconfigure capture. Adapt bitrate without restarting the camera.
 resizeCamera(s){
  const camera=s.camera,height=captureHeight(s);
  const fps=wanted(s,height,performance.now());
  if(!camera?.applyConstraints||s.changing||s.resizing||
     s.captureHeight===height&&(s.captureFps||30)===fps)return;
  const from=s.captureHeight;
  s.captureHeight=height;s.captureFps=fps;
  s.resizing=true;
  const finish=()=>{
   if(this.s!==s)return;
   s.resizing=false;
   if(camera===s.camera&&s.tier&&!s.captureLimited)s.lastTier=null;
   if(camera===s.camera&&!s.tier&&from===720&&height===1080)s.raiseAt=0;
   this.tune(s,true)
  };
  const fail=()=>{
   if(camera===s.camera&&fps===60)backoff(s,performance.now(),true);
   finish()
  };
  const request=face(s.front,height,fps);
  // A warm 720p track can satisfy *ideal* FHD by keeping the current
  // format. Require the tested mode for this one promotion only. A
  // rejection leaves the live track intact and resets its ceiling.
  if(s.motion?.probingFHD&&height===1080&&fps===60){
   request.width.min=request.height.min=1080;
   request.frameRate.min=58;
  }
  try{camera.applyConstraints(request).then(finish,fail)}
  catch{fail()}
 }
 async inspectRTC(s,now){
  const sender=s.sender,pc=s.pc;
  if(!s.connected||!pc||(!s.camera&&!s.peer.video)||s.inspecting||now<s.nextStats)return;
  s.inspecting=true;s.nextStats=now+1200;
  // Let WebRTC manage its own bitrate. Sustained CPU or upload pressure
  // is an early signal to back off the independent browsing channel.
  const camera=s.camera,perf=s.perf;
  try{
   // One local snapshot for both directions, including receive-only calls.
   const report=await (pc.getStats?pc.getStats():sender?.getStats?.());
   if(!report||this.s!==s||s.pc!==pc||s.sender!==sender||s.camera!==camera)return;
   let limited=false,voiceRisk=false,roundTrip;
   const selected=primaryVideo(report,!pc.getStats),videoOut=camera&&selected.tx;
   const sourceFps=sourceSample(s,report,videoOut,now);
   const sample={at:now,camera};let audioIn;
   report.forEach(stat=>{
    if(stat.type==='transport'){
     const t=report.get?.(stat.selectedCandidatePairId)?.currentRoundTripTime;
     const pair=report.get?.(stat.selectedCandidatePairId);
     if(pair)sample.turn=[pair.localCandidateId,pair.remoteCandidateId].some(id=>report.get?.(id)?.candidateType==='relay');
     if(Number.isFinite(t)&&t>0)roundTrip=t
    }
    if((stat.kind||stat.mediaType)==='audio'){
     if(stat.type==='inbound-rtp')audioIn=stat;
     if(stat.type==='inbound-rtp'&&stat.jitter>.075||
        stat.type==='remote-inbound-rtp'&&(stat.jitter>.075||stat.fractionLost>.055))
       voiceRisk=true;
     return
    }
   });
   if(videoOut){
    limited=['cpu','bandwidth'].includes(videoOut.qualityLimitationReason);
    sample.send=rtcLine(report,videoOut,true)
   }
   if(s.peer.video&&selected.rx)sample.receive=rtcLine(report,selected.rx,false);
   s.rtcSample=sample;
   if(limited&&s.rtcLimited)s.rtcBusyUntil=performance.now()+3000;
   s.rtcLimited=limited;
   // WebRTC bandwidth adaptation is normal. Give audio priority when
   // there is actual late speech or rising transport delay, not whenever
   // a video sender reports a bitrate restriction.
   if(roundTrip){
    s.bestTrip=Math.min((s.bestTrip??Infinity)+.003,roundTrip);
    if(roundTrip>s.bestTrip+.16&&roundTrip>.24)voiceRisk=true
   }
   alignPlayout(s,audioIn,now);
   paceCamera(s,videoOut,now,voiceRisk,sourceFps);
   observeRtc(s,videoOut,now);
   if(videoOut?.qualityLimitationReason==='cpu')s.cpuUntil=now+4500;
   if(voiceRisk)s.rtcSpeechUntil=performance.now()+3100;
   if(perf&&s.perf===perf)perf.rtc(report,now,s,selected,sourceFps)
  }catch{}finally{s.inspecting=false}
 }
 tune(s,force=false){
  if(s!==this.s)return;
  const now=performance.now();
  samplePower(s,now);
  this.syncPerf(s);
  const queue=s.relay?
   (this.link.mediaPending?.('C')??this.link.ws?.bufferedAmount??0):0;
  if(s.modeRetries&&!s.changing&&now>=s.repeatMode&&(this.link.ws?.bufferedAmount??0)<8192){
   if(this.send(s,'mode',info(s)))s.modeRetries--;
   s.repeatMode=now+3200
  }
  // WebRTC has its own media congestion controller. The room socket's
  // absolute RTT (or one large screenshot in its queue) says nothing
  // about available camera bandwidth. Only sustained stalls count on
  // the relay. While gaming, keep the stricter input/voice safeguards.
  const game=!!s.playing,transport=!!s.relay&&!game;
  if(s.android){
   s.android.configure();
   s.videoPath=this.videoPath(s);this.view.update(s);s.android.place();
   return
  }
  if(s.webStarting)return;
  const high=transport&&queue>32768;
  const backedUp=s.backedUp=high&&s.queueHigh;
  s.queueHigh=high;
  const cameraBusy=!!(s.relay&&this.link.lanes?.C?.busy);
  const pressure=cameraBusy||now<s.slowUntil||now<s.relay?.slowUntil;
  // A stall on G alone does not prove either video-call transport is
  // blocked. This applies to both independent RTC and a live camera lane.
  const lanes=this.link.lanes;
  const isolated=!!(lanes?.G?.live&&(s.relay?lanes.C?.live:s.pc));
  const gameBacklog=game&&this.link.pressured;
  const emergency=gameBacklog&&(!isolated||this.urgent||(this.link.ws?.bufferedAmount||0)>32000);
  const severe=game&&(emergency||queue>32000||now<s.slowUntil);
  // Local codec load or a pair of late speech packets is a reason to
  // ease the upload. Reserve the emergency tier for real link pressure.
  const busy=game?severe||queue>14000||pressure||now<s.peerLagUntil:backedUp||pressure;
  if(emergency)this.feedback(s,false,true);
  // Do not rebuild camera tracks for a single picture burst. Sustained
  // game pressure still trims the encoder, and the existing voice, control
  // and camera overload signals still take effect on the first poll.
  const separateBacklog=isolated&&gameBacklog&&!busy&&!this.urgent;
  if(!separateBacklog)s.gameBusyAt=null;
  else s.gameBusyAt??=now;
  const trimGame=separateBacklog&&now-s.gameBusyAt>=1400;
  // Start games conservatively. Earn the 720p ceiling only after an
  // uninterrupted interval with clean audio, input and hardware headroom.
  if(game&&!s.tier&&s.camera&&s.connected){
   // A bandwidth flag at the initial 450 kb/s cap can persist even
   // on an uncongested route. Require calm media and audio receipts.
   const stable=isolated&&s.cadence?.camera===s.camera&&s.cadence.game===s.playing&&
    !(now<s.cpuUntil)&&!(now<s.holdUntil)&&!this.urgent&&!(now<s.slowUntil);
   const bad=s.hot||busy||(!stable&&this.congested)||queue>8192||now<s.relay?.easeUntil||
    !s.peer.fhd||!!s.relay&&!(s.relay.videoHD??s.relay.fullHD);
   if(bad){
    s.clearSince=null;
    if(s.gameHD){s.gameHD=false;s.retryHD=now+24000}
   }else if(separateBacklog){
    s.clearSince=null
   }else{
    if(s.clearSince==null)s.clearSince=now;
    if(now-s.clearSince>=(s.motion?.limit>=720?3500:8000)&&now>=(s.retryHD||0))s.gameHD=true
   }
  }else{s.clearSince=null;s.gameHD=false}
  // Don't run two 1080p camera pipelines before the link and codecs
  // have proved they can maintain 720p. Avoid a costly resize per tick.
  if(s.warming&&!game&&!s.tier&&s.connected&&s.peer.fhd&&s.quality>=3&&
     now>=s.raiseAt&&!busy&&!high&&!this.congested)s.warming=false;
  // When the relay cannot even encode 720p, converting a full HD
  // sensor frame for a 360/540p output just competes with screen decode.
  // Require repeated local encoder saturation, not link jitter. Maintain
  // a 30 Hz source and leave healthy 1080p sessions completely alone.
  const full=transport&&s.camera&&s.connected&&!s.hot&&s.peer.fhd&&s.relay.fullHD&&(!s.tier||s.tier===5);
  if(!full){
   s.captureLimited=false;s.encoderPressure=s.captureStable=null
  }else if(!s.captureLimited){
   const overload=s.captureHeight===1080&&s.quality<=2&&now<s.relay.easeUntil;
   if(!overload)s.encoderPressure=null;
   else if(s.encoderPressure==null)s.encoderPressure=now;
   else if(now-s.encoderPressure>=1800){
    s.captureLimited=true;s.captureStable=s.encoderPressure=null
   }
  }else if(s.quality<3||busy||high||now<s.relay.easeUntil||this.congested){
   s.captureStable=null
  }else if(s.captureStable==null)s.captureStable=now;
  else if(now-s.captureStable>=4800){
   s.captureLimited=false;s.captureStable=null
  }
  assessCamera(s,now,busy||this.urgent||now<s.cpuUntil||now<s.relay?.easeUntil);
  this.resizeCamera(s);
  this.inspectRTC(s,now);
  const dims=s.camera?.getSettings?.();
  const cap=Math.min(ceiling(s,dims),s.hot?game?1:2:4);
  const chosen=s.tier&&s.tier!==s.lastTier;
  s.lastTier=s.tier;
  // An isolated picture stall can compete for uplink capacity, but
  // signals and speech still flow. Trim resolution one step, without
  // repeatedly telling the other camera to switch to emergency mode.
  const softCap=trimGame?Math.min(2,cap):separateBacklog?Math.min(s.quality,cap):cap;
  let q=Math.min(softCap,s.quality);
  if(busy){
   if(severe)q=0;
   else if(now>=(s.reduceAt||0)){
    // Don't repeatedly rebuild a high-resolution camera encoder every
    // few seconds if that same tier just saturated twice. Keep the good
    // tier and probe again later, letting voice and scrolling recover.
    if(transport&&q>=3){
     if(s.failedTier===q&&now-s.failedAt<13000){
      s.retryTier=q;s.retryAt=now+10500
     }
     s.failedTier=q;s.failedAt=now
    }
    q=Math.max(0,q-1);s.reduceAt=now+(game?1500:1900)
   }
   s.raiseAt=s.holdUntil=now+(game?3200:1800)
  }else{
   if(chosen&&now>=(s.holdUntil||0))q=softCap;
   else if(!s.tier&&game&&s.gameHD&&s.motion?.limit>=720&&q<3&&softCap>=3&&now>=(s.holdUntil||0))q=3;
   else if(!high&&now>=s.raiseAt&&!(transport&&q+1===s.retryTier&&now<s.retryAt))q=Math.min(softCap,q+1);
   if(s.raiseAt==null||q!==s.quality||!high&&now>=s.raiseAt)
    s.raiseAt=now+(game&&!s.tier?5000:q===3?4200:2400)
  }
  const nextFps=sending(s,q,now,dims);
  if(force||q!==s.quality||s.sendFps!==nextFps){
   if(s.camera&&s.sendFps!==nextFps)native?.cameraBudget?.(nextFps);
   s.requestedFps=q>0&&!s.hot?nextFps:profiles[q].fps;
   s.quality=q;s.sendFps=nextFps;
   const v=s.sender,plan=nextFps===60?fastModes[profiles[q].height]:profiles[q];
   if(v&&s.camera){
    try{
     const p=v.getParameters();
     if(p.encodings?.length){
      const a=p.encodings[0];
      const scale=Math.max(1,Math.min(dims?.width||720,dims?.height||720)/plan.height);
      const fps=s.requestedFps;
      // Allow movement and dark scenes to use 30 Hz at 360p on a
      // direct link, without increasing relay or emergency budgets.
      const rate=isolated&&q===1&&!busy&&!this.urgent?620000:plan.rate;
      if(a.maxBitrate!==rate||a.maxFramerate!==fps||a.scaleResolutionDownBy!==scale){
       const epoch=s.paramEpoch=(s.paramEpoch||0)+1;
       const assign=enc=>Object.assign(enc,{maxBitrate:rate,maxFramerate:fps,scaleResolutionDownBy:scale});
       assign(a);
       const rejected=()=>{
        if(this.s===s&&s.sender===v&&epoch===s.paramEpoch&&nextFps===60)backoff(s,performance.now(),true)
       };
       const retry=()=>{
        if(this.s!==s||s.sender!==v||epoch!==s.paramEpoch)return;
        // Older WebViews may reject the preference. Read a fresh
        // transaction ID and keep the requested resolution/bitrate caps.
        try{
         const next=v.getParameters();
         if(!next.encodings?.length)return;
         assign(next.encodings[0]);v.setParameters(next).catch(rejected)
        }catch{rejected()}
       };
       try{
        p.degradationPreference='maintain-framerate';
        v.setParameters(p).catch(retry)
       }catch{retry()}
      }
     }
    }catch{}
   }
  }
  s.videoPath=this.videoPath(s);
  this.view.update(s)
 }
 finish(text,notify=false){
  const s=this.s;if(!s)return;
  if(notify)this.send(s,s.phase==='incoming'?'decline':'end');
  this.s=null;
  if(s.android){s.android.close();s.android=null;s.camera=null}
  this.syncPerf(s);
  this.stopInset(s);s.insetMeter=null;s.insetSnapshot='';
  clearTimeout(s.deadline);clearTimeout(s.timer);clearInterval(s.tick);
  const pc=s.pc;s.pc=null;pc?.close();
  hangup(s.mic);stopCamera(s);s.relay?.close();
  s.ctx?.close().catch(()=>{});
  this.draw();this.mix(false);native?.callActive?.(false);
  if(text)this.notice(text)
 }
}
