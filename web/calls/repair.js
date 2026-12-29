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
export function alignPlayout(s,audio,now,video,roundTrip){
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
 // At 60 Hz an otherwise clean path can miss display deadlines when
 // Chromium sees a near-zero target. Leave about two refreshes for
 // scheduling on low-RTT paths only. Do not grow the voice budget.
 const high=video?.framesPerSecond>=50&&roundTrip>0&&roundTrip<.065;
 const wanted=Math.round(Math.min(115,Math.max(high?38:0,audioMs)));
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
