// Inject synthetic, time-stamped H.264 access units at the unmodified
// WebView entry point. Do not inspect BT content, real users or credentials.
((captureMs)=>{
 const now=()=>performance.timeOrigin+performance.now();
 const avc=window.screenProbe={
   tx:[],draw:[],read:[],modes:[],requests:[],reports:[],bad:0,attempts:0,scans:0,active:false
 };
 let clip,hz=0,cut=0,pressure=false,force=true,cursor=0,due=0,timer,generation=0;
 let carried=0,current=null;
 function data(i,rate){
  const unit=clip.frames[i];
  // Include x264 payload and valid Annex-B filler NALs, so packet sizes
  // track the native controller's changing bandwidth requests. Filler is
  // NOT a quality model. Display decoding, timing and references are real.
  let normal=Math.min(12000000,Math.max(2200000,400000+rate*96000));
  if(rate>=60){
   if(Math.max(clip.width,clip.height)>1664)normal+=950000;
   normal=Math.min(12000000,Math.max(normal,Math.floor(clip.width*clip.height*rate/16)));
  }
  const pct=[100,78,59,43][cut];
  const bits=Math.min(normal,Math.max(1400000,Math.floor(normal/100)*pct));
  carried+=bits/8/rate-unit.length;
  const pad=Math.min(100000,Math.floor(carried));
  if(pad<6)return btoa(unit);
  carried-=pad;
  return btoa(unit+'\x00\x00\x00\x01\x0c'+'\xff'.repeat(pad-6)+'\x80')
 }
 function capture(){
  clearTimeout(timer);
  if(!clip||!hz||!avc.active)return;
  const rate=pressure?Math.min(hz,30):hz;
  const t=now();
  if(force&&cursor%clip.gop)cursor=(cursor+clip.gop-cursor%clip.gop)%clip.frames.length;
  const index=cursor,key=index%clip.gop===0;
  force=false;
  cursor=(cursor+1)%clip.frames.length;
  const event={at:t,index,key,rate,cut},id=generation,payload=data(index,rate);
  const emit=()=>{
   if(!avc.active||!hz||generation!==id)return;
   avc.attempts++;
   current=event;
   try{
    duoBT(sid,'avc',[payload,key,clip.width,clip.height,rate,Math.round(now()-t),Date.now()])
   }finally{current=null}
  };
  if(captureMs)setTimeout(emit,captureMs);else emit();
  due=Math.max(due+1000/rate,t+1000/rate-5);
  timer=setTimeout(capture,Math.max(1,due-now()))
 }
 window.loadScroll=source=>{
  clip={...source,frames:source.frames.map(f=>atob(f))};
  return clip.frames.length
 };
 window.scrollStart=()=>{
  if(!clip||!hz)throw Error('missing AVC source or capture request');
  avc.active=true;force=true;due=now();capture()
 };
 window.scrollStop=()=>{
  clearTimeout(timer);generation++;avc.active=false
 };
 const Base=window.WebSocket;
 window.WebSocket=class extends Base{
  send(bytes){
   if(current&&bytes instanceof Uint8Array&&bytes[0]===86&&bytes.byteLength>=36){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    avc.tx.push({...current,send:now(),epoch:v.getUint32(17),seq:v.getUint32(21),size:bytes.length});
   }
   return super.send(bytes)
  }
 };
 const original=Duo.cinema;
 Duo.browseHz=()=>60;
 Duo.cinema=function(id,k,v){
  if(k==='stream'){
   const previous=hz;
   hz=avc.hz=Number(v);
   if(!hz){clearTimeout(timer);generation++;force=true}
   else if(!previous&&avc.active){due=now();timer=setTimeout(capture,1)}
  }else if(k==='keyFrame'){force=true;avc.requests.push(now())}
  else if(k==='bandwidth')cut=Number(v);
  else if(k==='pressure')pressure=v==='1';
  else if(k==='end')scrollStop();
  if(k==='stream'||k==='bandwidth'||k==='pressure')avc.modes.push({at:now(),hz,cut,pressure});
  return original.apply(this,arguments)
 };
 // A decoder callback or draw call alone may be superseded before the
 // next compositor frame. Count at most one observed guest canvas per rAF.
 const raw=CanvasRenderingContext2D.prototype.drawImage;
 let last,seen;
 CanvasRenderingContext2D.prototype.drawImage=function(src,...args){
  const result=raw.call(this,src,...args);
  if(src instanceof VideoFrame&&this.canvas.classList.contains('bt-video')){
   const seq=src.timestamp/10000;
   last={canvas:this.canvas,ctx:this,seq};
   avc.draw.push({at:now(),seq})
  }
  return result
 };
 window.watchScroll=()=>{
  function sample(){
   requestAnimationFrame(sample);
   if(!last||seen===last)return;
   const {canvas,ctx,seq}=last;
   if(canvas.hidden||!canvas.isConnected||!canvas.offsetWidth||!canvas.offsetHeight||
      getComputedStyle(canvas).visibility!=='visible'||getComputedStyle(canvas).opacity==='0')return;
   const start=now();
   const pixels=ctx.getImageData(0,14,256,1).data;
   let raw=0;
   for(let k=0;k<16;k++)if(pixels[(k*16+8)*4]>128)raw|=1<<k;
   const index=raw>>8;
   avc.scans++;seen=last;
   if((index^0xa7)!==(raw&255)){avc.bad++;return}
   avc.read.push({at:now(),seq,index,readMs:now()-start})
  }
  sample()
 };
})(__CAPTURE_MS__)
