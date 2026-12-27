((localSide,requestedHz,syntheticHeight)=>{
 // A 16-bit clock plus orientation anchors and per-side checksum. Only
 // aggregate timing numbers leave the browser. No image data is retained.
 const colors=localSide?['#fccb70','#8f6fe8','#6551be']:['#3ec1a1','#fb9ca7','#834bc5'];
 const col=24,clock=()=>Math.floor(performance.timeOrigin+performance.now())&65535;
 const sum=(v,s)=>(v^(v>>4)^(v>>8)^(v>>12)^(s?13:3))&15;
 // Local loopback benchmark only. Replace the synthetic silent mic with sparse
// pulses. No hardware access, no recording, no export of audio samples.
const native = async ({audio})=>{
 if(!audio)throw Error("audio probe needs a synthetic audio track");
 const ctx=new AudioContext({latencyHint:'interactive',sampleRate:48000});
 await ctx.resume();
 const out=ctx.createMediaStreamDestination();
 const src=ctx.createOscillator(),env=ctx.createGain();
 src.frequency.value=870;env.gain.value=0;
 src.connect(env);env.connect(out);
 const start=ctx.currentTime+.2;
 for(let i=0;i<PROBE_DURATION;i++){
  const t=start+i;
  env.gain.setValueAtTime(0,t);
  env.gain.linearRampToValueAtTime(.3,t+.002);
  env.gain.setValueAtTime(.3,t+.055);
  env.gain.linearRampToValueAtTime(0,t+.058);
 }
 pulseTap(env,'tx');
 src.start();
 return out.stream
};
const stamps=window.stamps={tx:[],rx:[]};
function pulseTap(node,key){
 const ctx=node.context;
 const tap=ctx.createAnalyser();tap.fftSize=2048;
 node.connect(tap);
 const q=new Float32Array(tap.fftSize);
 let previous=-Infinity;
 function tick(){
  const t=performance.timeOrigin+performance.now();
  if(t-previous<720)return;
  tap.getFloatTimeDomainData(q);
  const pos=q.findIndex(v=>Math.abs(v)>.055);
  if(pos<=0)return;
  const at=t-1000*(q.length-pos)/ctx.sampleRate;
  if(at-previous<720)return;
  previous=at;
  stamps[key].push(Math.round(at*10)/10)
 }
 setInterval(tick,13)
}
const raw=AudioContext.prototype.createMediaStreamSource;
AudioContext.prototype.createMediaStreamSource=function(stream){
 const node=raw.call(this,stream);
 const track=stream.getAudioTracks()[0];
 if(window.pc?.getReceivers().some(r=>r.track===track))pulseTap(node,'rx');
 return node
};

 if(syntheticHeight)window.syntheticModes=[];
 window.drawMs=0;window.sampleMs=0;window.made=0;
 navigator.mediaDevices.getUserMedia=async constraints=>{
  if(!constraints.video)return native(constraints);
  const m=constraints.audio?await native({audio:constraints.audio,video:false}):new MediaStream();
  const cv=document.createElement('canvas');cv.width=640;cv.height=360;
  const g=cv.getContext('2d',{alpha:false});g.scale(.5,.5);
  const feed=cv.captureStream(0),[track]=feed.getVideoTracks();m.addTrack(track);
  let start=performance.now(),n=0,hz=requestedHz;
  if(syntheticHeight){
   // CanvasCaptureMediaStreamTrack does not model a camera's supported modes.
   // Simulate only this synthetic input. Let the app select capture constraints
   // and the actual browser handle all RTC encoding, congestion and decoding.
   const settings=track.getSettings.bind(track);
   const capabilities=track.getCapabilities.bind(track);
   track.getCapabilities=()=>({...capabilities(),
    width:{min:1,max:syntheticHeight*16/9},height:{min:1,max:syntheticHeight},
    frameRate:{min:1,max:requestedHz}});
   track.getSettings=()=>({...settings(),width:cv.width,height:cv.height,frameRate:hz});
   function configure(c){
    const height=Math.round(Math.min(syntheticHeight,c.height?.ideal||syntheticHeight));
    const width=Math.round(height*16/9);
    const fps=Math.min(requestedHz,c.frameRate?.max||requestedHz,c.frameRate?.ideal||requestedHz);
    if(height!==cv.height||width!==cv.width){
     cv.width=width;cv.height=height;
     g.setTransform(width/1280,0,0,height/720,0,0)
    }
    if(hz!==fps){hz=fps;start=performance.now();n=0}
    window.syntheticModes.push({at:performance.now(),width,height,hz})
   }
   track.applyConstraints=async(c={})=>configure(c);
   configure(constraints.video)
  }
  function draw(){
   if(track.readyState==='ended')return;
   const s=clock(),t=performance.now();
   g.fillStyle=colors[2];g.fillRect(0,0,1280,720);
   for(let i=0;i<7;i++){
    g.fillStyle=colors[i%3];g.beginPath();
    g.arc(154+(t*.11+i*100)%980,324+Math.sin(t*.001+i)*336,63,0,2*Math.PI);g.fill()
   }
   const packed=(1<<23)|(s<<6)|(sum(s,localSide)<<2)|1;
   for(let i=0;i<col;i++){
    g.fillStyle=(packed>>(23-i))&1?'white':'black';
    g.fillRect(160+i*40,306,40,108)
   }
   track.requestFrame();made++;drawMs+=performance.now()-t;
   n=Math.max(n+1,Math.floor((performance.now()-start)*hz/1000)+1);
   setTimeout(draw,Math.max(1,start+n*1000/hz-performance.now()))
  }
  draw();
  return m
 };
 window.visibleFrames=[];window.scans=window.failed=0;
 // Copy two native scanlines without scaling an entire
 // YUV video into an RGB canvas for each read. Never retain frames.
 window.watchClock=()=>{
  let previous,busy=false;
  const maxW=4096,buf=new Uint8Array(maxW*8),v=document.querySelector('#duocall .cw-remote');
   function show(node){
   if(!node||node.hidden||node.offsetWidth===0)return false;
   const css=getComputedStyle(node);return css.visibility==='visible'&&css.opacity!=='0'&&css.display!=='none'
  }
  async function read(){
   requestAnimationFrame(read);
   if(busy)return;
   busy=true;
   const sampleStart=performance.now();
   try{
    const src=show(v)?v:null;
    if(!src)return;
    let n,px,step,offset=0;
    if(src instanceof HTMLVideoElement){
     if(src.readyState<2||!src.videoWidth)return;
     const frame=new VideoFrame(src);
     try{
      const r=frame.visibleRect;
      if(!r||r.width<col*2||r.height<8||frame.codedWidth>maxW)return;
      if(['I420','I420A','I422','I444','NV12'].includes(frame.format))step=1;
      else if(['RGBA','RGBX','BGRA','BGRX'].includes(frame.format))step=4;
      else{scans++;failed++;return}
      n=r.width;
      const rect={x:0,y:(r.y+Math.floor(r.height/2))&~1,width:frame.codedWidth,height:2};
      const layout=await frame.copyTo(buf,{rect});
      px=buf;offset=layout[0].offset+step*r.x+(step===4?1:0)
     }finally{frame.close()}
    }else return;
    scans++;
    let word=0;
    for(let i=0;i<col;i++){
     const x=Math.floor(n*(.125+.75*(i+.5)/col));
     word=(word<<1)|+(px[step*x+offset]>127)
    }
    const s=(word>>6)&65535,dt=(clock()-s)&65535;
    if(word>>22!==2||(word&3)!==1||((word>>2)&15)!==sum(s,1-localSide)||dt>3000){failed++;return}
    if(previous===s)return;
    visibleFrames.push({at:performance.now(),src:'rtp',ms:dt});
    previous=s
   }catch{scans++;failed++}
   finally{sampleMs+=performance.now()-sampleStart;busy=false}
  }
  read()
 }
})(SIDE,REQUESTED_HZ,SYNTHETIC_HD)
