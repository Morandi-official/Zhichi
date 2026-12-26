// WebRTC can reserve a full retransmission round trip after repeated NACKs
// even if all media arrives. Negotiate a shorter path only after observing
// both receivers. Keep key-frame requests, congestion control and FEC.
const media=sdp=>typeof sdp==='string'?sdp.split(/(?=^m=)/m):[];
const plain=/^a=rtcp-fb:(\d+) nack\r?$/gm;
function video(sdp){
 const all=media(sdp).filter(m=>m.startsWith('m=video '));
 return all.length===1?all[0]:''
}
export function codecTable(sdp){
 return video(sdp).split(/\r?\n/).filter(l=>/^(?:m=video |a=rtpmap:|a=rtcp-fb:)/.test(l)).join('\n')
}
export function feedback(sdp){
 return [...video(sdp).matchAll(plain)].map(m=>m[1])
}
// Only restore feedback advertised for the same payload and codec by this
// WebView at call setup. A later offer can remap payload numbers.
export function repairDescription(desc,enable,original,offer){
 const {type,sdp}=desc,m=video(sdp);
 if(!m)return desc;
 let next=m;
 if(!enable)next=m.replace(/^a=rtcp-fb:\d+ nack\r?\n/gm,'');
 else{
  const first=video(original),remote=offer?feedback(offer):null;
  for(const pt of feedback(first)){
   if(remote&&!remote.includes(pt))continue;
   const codec=m.split(/\r?\n/).find(l=>l.startsWith('a=rtpmap:'+pt+' '));
   if(!codec||!first.split(/\r?\n/).includes(codec))continue;
   const line='a=rtcp-fb:'+pt+' nack';
   if(next.split(/\r?\n/).includes(line))continue;
   const before=line+' pli';
   if(!next.split(/\r?\n/).includes(before))continue;
   next=next.replace(before,line+(m.includes('\r\n')?'\r\n':'\n')+before)
  }
 }
 return m===next?desc:{type,sdp:sdp.replace(m,()=>next)}
}

// One probe and at most one return to repair per call. Adaptation uses
// local counters independently of optional diagnostic reporting.
export class RepairWatch{
 reset(){this.last=null;this.safe=0;this.high=0;this.bad=0}
 constructor(){this.reset()}
 sample(r,a,now,rtt,risk){
  const prev=this.last;
  if(!r||!Number.isFinite(r.packetsLost)||!Number.isFinite(r.packetsReceived)){
   this.reset();return -1
  }
  const {ssrc,packetsLost:loss,packetsReceived:n,nackCount:nack,pliCount:pli,freezeCount:freeze,
   jitterBufferDelay:delay,jitterBufferEmittedCount:count}=r;
  const cur={ssrc,loss,n,nack,pli,freeze,delay,count,now,ad:a?.jitterBufferDelay,ac:a?.jitterBufferEmittedCount};
  if(!prev||ssrc!==prev.ssrc||now-prev.now>4500||now<=prev.now||n<prev.n){
   this.reset();this.last=cur;return 0
  }
  this.last=cur;
  const lost=loss-prev.loss,packets=n-prev.n;
  const broken=pli>prev.pli||freeze>prev.freeze||packets&&count===prev.count;
  const bad=lost>=2||lost>0&&broken||risk||r.jitter>.075||!packets;
  this.bad=bad||lost>0||broken?this.bad+1:0;
  if(bad||this.bad>=2){
   this.safe=this.high=0;return -1
  }
  if(this.bad||!(rtt>0&&rtt<.235)||!(count>prev.count)||packets<8){
   this.safe=this.high=0;return 0
  }
  const v=1000*(delay-prev.delay)/(count-prev.count);
  const audio=cur.ac>prev.ac?1000*(cur.ad-prev.ad)/(cur.ac-prev.ac):NaN;
  this.safe+=now-prev.now;
  // A high buffer shared with the microphone is not avoidable video lag.
  const waiting=v>115&&audio>=0&&v>audio+35;
  this.high=((this.high<<1)|Number(waiting&&nack>prev.nack))&15;
  if(this.safe<(loss>0?30000:7500))return 0;
  return waiting&&(this.high&(this.high-1))?2:1
 }
}

// A low video queue can leave the face well ahead of the voice. Use the
// actual audio buffer as a bounded hint, not a constant wait or a sender
// clock. Never delay audio. Ignore stale/cross-track samples and suppress
// small fluctuations. The receiver still controls its minimum playout.
export function alignPlayout(s,audio,now){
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
 const wanted=Math.round(Math.min(115,Math.max(0,audioMs)));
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
