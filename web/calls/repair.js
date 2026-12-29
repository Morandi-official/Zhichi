// Observe the browser's native repair capability without changing any SDP.
// Even a previously lossless link can start dropping video mid-call.
export function negotiatedRepair(pc){
 try{
  const feedback=sdp=>{
   const video=sdp.split(/(?=^m=)/m).filter(m=>m.startsWith('m=video '));
   if(video.length!==1||/^m=video 0 /.test(video[0]))return;
   return [...video[0].matchAll(/^a=rtcp-fb:(\d+|\*) nack\r?$/gm)].map(m=>m[1])
  };
  const l=feedback(pc.localDescription?.sdp),r=feedback(pc.remoteDescription?.sdp);
  if(l&&r)return l.some(t=>r.includes(t)||r.includes('*')||t==='*'&&r.length)
 }catch{}
}

// A low video queue can leave the face well ahead of the voice. Use the
// actual audio buffer as a bounded hint, not a constant wait or a sender
// clock. Never delay audio. Ignore stale/cross-track samples and suppress
// small fluctuations. The receiver still controls its minimum playout.
export function alignPlayout(s,audio,now,video,roundTrip,element){
 const r=s.videoReceiver;
 if(!r||!s.peer.video)return;
 const prev=s.audioWindow;
 s.audioWindow=null;
 if(!audio)return;
 const {jitterBufferDelay:d,jitterBufferEmittedCount:n,ssrc}=audio;
 if(!Number.isFinite(d)||!Number.isFinite(n)||d<0||n<0)return;
 s.audioWindow={d,n,ssrc,now};
 if(!prev||ssrc!==prev.ssrc||now-prev.now<600||now-prev.now>4500||n<=prev.n||d<prev.d)return;
 const audioMs=1000*(d-prev.d)/(n-prev.n);
 if(!Number.isFinite(audioMs)||audioMs>600)return;
 // Chromium can deliver 60 decoded frames but discard late frames
 // before composition. Only spend extra slack when a fast, low-RTT
 // stream actually misses display deadlines across consecutive windows.
 const high=video?.framesPerSecond>=50&&roundTrip>0&&roundTrip<.065;
 const last=s.renderWindow;
 s.renderWindow=null;
 let extra=0;
 if(high&&element?.getVideoPlaybackQuality)try{
  const {totalVideoFrames:n,droppedVideoFrames:lost}=element.getVideoPlaybackQuality();
  const w=s.renderWindow={n,lost,now,rx:video.ssrc,receiver:r,late:0,until:0};
  if(last&&last.receiver===r&&last.rx===video.ssrc&&now-last.now>=600&&now-last.now<=4500&&
     n>last.n+25&&lost>=last.lost&&lost-last.lost<=n-last.n){
   w.late=(lost-last.lost)>(n-last.n)*.025?last.late+1:0;
   w.until=w.late>=2?now+9000:last.until;
   // Allow up to 60 ms total video buffering, independently of (and
   // never added to) the bounded lip-sync correction below.
   if(now<w.until)extra=60
  }
 }catch{}
 const wanted=Math.round(Math.min(115,Math.max(extra,audioMs)));
 const prior=s.asked||0;
 if(Math.abs(prior-wanted)<=12)return;
 const ms=prior+Math.max(-20,Math.min(30,wanted-prior));
 try{
  if('jitterBufferTarget' in r)r.jitterBufferTarget=ms;
  else if('playoutDelayHint' in r)r.playoutDelayHint=ms/1000;
  else return;
  s.asked=ms
 }catch{}
}
