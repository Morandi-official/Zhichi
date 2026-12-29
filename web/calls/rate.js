// Camera2 advertises a ceiling for ordinary sessions. WebView can expose
// fewer modes, and a 60 Hz setting is not evidence of 60 encoded frames.
export const fastModes={
 720:{height:720,fps:60,rate:3100000},
 1080:{height:1080,fps:60,rate:6200000}
};
export function startCamera(s,native){
 const track=s.camera;
 s.motion=null;s.sendFps=0;
 if(!track)return;
 let hw=0,max,settings,caps;
 try{settings=track.getSettings?.()}catch{}
 // facingMode is an ideal constraint. A browser may silently select a
 // different camera. Use its actual direction and dimensions if available.
 const mode=settings?.facingMode,live=settings?.frameRate;
 const front=mode==='user'||mode==='environment'?mode==='user':!!s.front;
 try{hw=native?.cameraHighRate?.(front)||0}catch{}
 try{caps=track.getCapabilities?.();max=caps?.frameRate?.max}catch{}
 const short=Math.min(settings?.width,settings?.height);
 const height=short>0?short:s.captureHeight;
 const active=height>=1080?1080:height>=720?720:0;
 // Some browsers expose a generic max of 30 even on a high-speed sensor.
 // Their limits must also be respected. An already active 60 Hz track can
 // override incomplete vendor tables for its current size.
 // A generic capability is not guaranteed at every resolution. Only
 // probe FHD on an actual FHD source without a known native ceiling.
 // Rejected modes are demoted by resizeCamera/sending for this lens.
 const probe=max>=58&&active===1080?1080:max>=58?720:0;
 const limit=live>=58&&active?active:
   hw<0||max>0&&max<58?0:hw===1080||hw===720?hw:probe;
 // Keep initial ceilings distinct from temporary thermal/encoder backoff.
 // 0 unknown, 1 unavailable in a normal session, 2 up to 720p, 3 up to 1080p.
 const lens=hw===1080?3:hw===720?2:hw<0?1:0;
 const webMax=Number.isFinite(max)&&max>0&&max<=480?max:undefined;
 // A 720p warm start otherwise becomes a permanent ceiling on WebRTC
 // clients with no native camera table. Reserve at most one joint probe
 // and require a real 720p60 stream before it is allowed.
 const x=caps?.width?.max,y=caps?.height?.max;
 const canProbe=hw===0&&limit===720&&webMax>=58&&Math.max(x,y)>=1920&&Math.min(x,y)>=1080;
 s.motion={track,limit,lens,webMax,canProbe,hdUntil:0,pauseUntil:0,bad:0,trial:0,steady:0,misses:{720:0,1080:0}};
}
// getSettings().frameRate can keep reporting 30 when a camera actually
// supplies 15. Only the sender's own video source can distinguish this from
// frames dropped by the encoder. Never select a different track by position.
export function sourceSample(s,report,out,now){
 const r=s.motion;
 if(!r||r.track!==s.camera)return;
 const previous=r.source;
 r.source=null;
 if(s.resizing||s.changing||s.relay||!out||out.active===false||out.mediaSourceId==null||
    s.camera.enabled===false||s.camera.muted||s.camera.readyState==='ended')return;
 const source=report?.get?.(out.mediaSourceId);
 if(source?.type!=='media-source'||(source.kind||source.mediaType)!=='video'||
    source.trackIdentifier&&s.camera.id&&source.trackIdentifier!==s.camera.id)return;
 const key=out.ssrc??out.id,stamp=source.timestamp??now,frames=source.frames;
 r.source={id:out.mediaSourceId,key,stamp,frames,now,height:s.captureHeight,fps:s.captureFps};
 if(!previous||previous.id!==out.mediaSourceId||previous.key!==key||
    previous.height!==s.captureHeight||previous.fps!==s.captureFps||
    !windowOK(now-previous.now)||!windowOK(stamp-previous.stamp))return;
 let fps=source.framesPerSecond;
 if(Number.isSafeInteger(frames)&&Number.isSafeInteger(previous.frames))
  fps=(frames-previous.frames)*1000/(stamp-previous.stamp);
 if(Number.isFinite(fps)&&fps>=0&&fps<=120)return fps
}
function windowOK(ms){return ms>=650&&ms<=5000}
export function backoff(s,now,unavailable=false){
 const r=s.motion;
 if(!r||r.track!==s.camera)return;
 // A marginal encoder can alternate between 720p60 and unsustainable
 // 1080p60 every 35 s. Retain independent failure histories. A healthy
 // 720p session is not proof that the larger mode has recovered.
 const h=s.captureHeight>=1080?1080:720;
 const hold=Math.min(180000,(h===1080?35000:30000)*2**r.misses[h]);
 r.misses[h]=Math.min(3,r.misses[h]+1);
 if(unavailable){
  // Give a previously *measured* fast mode one retry per camera after a
  // slot conflict. A phone which has only delivered 30 gets no retries.
  r.retry=!r.retried&&r.proven>=h&&r.limit>=h?{h,at:now+210000}:null
 }
 if(h===1080){
  r.hdUntil=now+(unavailable?90000:hold);
  if(unavailable)r.limit=Math.min(720,r.limit);
 }else{
  r.pauseUntil=now+hold;
  if(unavailable)r.limit=0
 }
 if(h===1080&&unavailable)r.canProbe=false;
 r.trial=r.bad=r.steady=0;r.prev=null;r.promoted=false;r.rejected=null
}
export function observeCamera(s,now,frames,limit){
 const r=s.motion;
 if(!r||r.track!==s.camera||s.sendFps!==60||s.resizing)return;
 const slow=limit==='cpu'||limit==='software'||(Number.isFinite(frames)&&frames<43);
 if(!slow&&frames>=51&&limit!=='bandwidth'){
  const h=s.captureHeight>=1080?1080:720;
  if(!r.steady||r.steadyHeight!==h){r.steady=now;r.steadyHeight=h}
  r.lastGood=now;
  if(now-r.steady>=20000){
   r.misses[h]=0;
   r.proven=Math.max(h,r.proven||0)
  }
  r.bad=0;
  return
 }
 r.steady=0;
 if(now-r.trial<1600)return;
 if(slow&&++r.bad>=2)backoff(s,now,limit==='software');
 if(!slow)r.bad=0
}
export function observeRtc(s,out,now){
 const r=s.motion;
 if(!r||r.track!==s.camera||s.sendFps!==60||s.resizing)return;
 if(!out||out.active===false){r.prev=null;r.steady=r.bad=0;return}
 const key=out.ssrc??out.id,n=out.framesSent??out.framesEncoded,stamp=out.timestamp??now;
 const last=r.prev;
 const sent=out.framesSent!=null;
 r.prev={key,n,now,stamp,sent};
 if(!last||key!==last.key||sent!==last.sent||!windowOK(now-last.now)||!windowOK(stamp-last.stamp)||n<last.n){
  r.steady=r.bad=0;return
 }
 const fps=n>=last.n?(n-last.n)*1000/(stamp-last.stamp):out.framesPerSecond;
 const software=/^(libvpx|OpenH264|libaom|c2\.android\.|OMX\.google\.|Software)/i.test(out.encoderImplementation||'');
 // Software is not itself overload. Let delivered frames prove capacity
 // and keep the CPU, thermal, bandwidth and stale-report safeguards.
 // If counters are unavailable retain the conservative software default.
 const measured=Number.isFinite(fps)&&fps>=0&&fps<=120;
 observeCamera(s,now,measured?fps:undefined,software&&!measured?'software':out.qualityLimitationReason)
 if(r.canProbe&&r.limit===720&&r.steady&&now-r.steady>=12000&&r.steadyHeight===720&&
    !s.relay&&!s.hot&&!s.warming&&(!s.tier||s.tier===5)&&s.peer?.fhd&&
    (!s.playing||s.gameHD)&&s.quality===3&&out.qualityLimitationReason==='none'&&
    Math.min(out.frameWidth,out.frameHeight)>=720&&measured&&fps>=55&&now>=r.pauseUntil){
  r.limit=1080;r.canProbe=false;r.probingFHD=true
 }
}
export function assessCamera(s,now,pressure){
 const r=s.motion;
 if(!r||r.track!==s.camera)return;
 // Hold the promotion through the asynchronous track resize. Lowering
 // sendFps while resizing must not undo the upgrade on the next poll.
 if(!s.gameHD)r.promoted=false;
 else if(highGame(s,now))r.promoted=true;
 if(s.hot||pressure){
  r.pauseUntil=Math.max(r.pauseUntil,now+(s.hot?15000:5500));
  r.trial=r.bad=r.steady=0;r.prev=null;r.promoted=false;r.rejected=null
 }else if(r.retry&&now>=r.retry.at&&now>=r.pauseUntil&&!s.resizing){
  r.limit=r.retry.h;r.retry=null;r.retried=true
 }
 if(s.relay&&s.sendFps===60){
  const n=s.relay.fastSent||0,last=r.prev;
  if(!last||now-last.now>=1250){
   r.prev={n,now};
   if(last&&now-last.now<=4500)observeCamera(s,now,(n-last.n)*1000/(now-last.now))
  }
 }
}
export function preferHD(s,now){
 const r=s.motion;
 return r&&r.track===s.camera&&(now<r.hdUntil||(!s.tier&&r.limit===720))
}
export function highGame(s,now){
 const r=s.motion;
 return !!(s.gameHD&&r?.limit===1080&&(r.promoted||r.steady&&now-r.lastGood<=5000&&now-r.steady>=12000)&&now>=r.hdUntil)
}
export function wanted(s,h,now){
 const r=s.motion;
 if(h<720||!r||r.track!==s.camera||s.hot||r.limit<h||now<r.pauseUntil||
    h===1080&&now<r.hdUntil)return 30;
 if(s.relay){
  const supported=h===1080?s.relay.fullHD:s.relay.videoHD??s.relay.fullHD;
  if(!supported||s.peer?.cam60!==1||!s.peer.camAvc||!globalThis.VideoEncoder?.isConfigSupported)return 30
 }
 return 60
}
export function sending(s,quality,now,dims){
 const h=quality===4?1080:720;
 if(quality<3||s.captureFps!==60||s.resizing||wanted(s,h,now)!==60)return 30;
 const r=s.motion;
 // A browser is allowed to satisfy ideal resolution constraints at a
 // smaller size. Do not repeatedly promote a silently rejected size.
 const undersized=r.probingFHD&&s.captureHeight===1080&&dims?.width>0&&dims.height>0&&
  Math.min(dims.width,dims.height)<1080;
 if(undersized||dims?.frameRate>0&&dims.frameRate<50){
  r.rejected??=now;
  if(now-r.rejected>1900)backoff(s,now,true);
  return 30
 }
 r.rejected=null;
 if(s.sendFps!==60||!r.trial){
  r.trial=now;r.bad=r.steady=0;r.prev=null
 }
 return 60
}
