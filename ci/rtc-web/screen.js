// Synthetic screen producer only. No Android camera, MediaCodec or remote
// network. Exercise actual WebCodecs, receiver parser, recovery and painting.
import {BrowseVideo} from './browse-video.js'
function source(replay){
 const width=1920,height=1080,size=width*height
 const config={codec:'avc1.42E02A',width,height,bitrate:8000000,framerate:60,
  latencyMode:'realtime',avc:{format:'annexb'}}
 const buffer=new Uint8Array(size*1.5)
 // Scroll a synthetic tiled feed with distinct luminance and chroma.
 const stride=width*height,rows=height*2,texture=new Uint8Array(rows*width)
 for(let y=0;y<rows;y++)for(let x=0;x<width;x++){
  const card=((x/384)|0)+5*((y/360)|0),dx=x%384,dy=y%360
  texture[y*width+x]=dx<12||dy<12?32:dy<254?62+((card*17+(dx+dy>>2))%160):
    dy%32<10&&dx<320-(card%5)*25?210:54
 }
 for(let y=0;y<height/2;y++)for(let x=0;x<width/2;x++){
  buffer[size+y*width/2+x]=90+((x/192|0)*37%90)
  buffer[size*1.25+y*width/2+x]=176-((x/192|0)*23%90)
 }
 let id=0,force=true,skip=0,seq=0
 onmessage=e=>{if(e.data==='refresh')force=true}
 const gop=[]
 let next=0
 function send(chunk,at){
  const payload=new Uint8Array(31+chunk.byteLength),v=new DataView(payload.buffer)
  payload[0]=86;v.setUint32(17,1);v.setUint32(21,++seq);payload[25]=+(chunk.type==='key')
  v.setUint16(26,width);v.setUint16(28,height);payload[30]=60
  chunk.copyTo(payload.subarray(31))
  postMessage({payload:payload.buffer,seq,skip,at},[payload.buffer])
 }
 // Loop only the independent AVC fixture. Its packet-to-paint time
 // intentionally excludes production of this prerecorded source.
 const encoder=new VideoEncoder({error:e=>postMessage({error:e.name}),output:chunk=>{
  if(replay){
   gop.push(chunk)
   if(gop.length===180){encoder.close();start=performance.now();frame()}
  }else send(chunk,chunk.timestamp/1000)
 }})
 encoder.configure(config)
 let start=performance.now()
 function frame(){
  if(!replay&&encoder.state!=='configured')return
  const now=performance.now()
  if(now<start+id*1000/60-.3)return setTimeout(frame,Math.max(1,start+id*1000/60-now))
  const current=Math.max(id,Math.floor((now-start)*.06))
  skip+=current-id;id=current+1
  if(replay&&gop.length===180){
   if(force)next=0
   send(gop[next],performance.timeOrigin+now)
   next=(next+1)%180;force=false
  }else if(encoder.encodeQueueSize>1)skip++
  else{
   const y=(id*6)%height
   buffer.set(texture.subarray(y*width,y*width+stride))
   const input=new VideoFrame(buffer,{timestamp:Math.round((performance.timeOrigin+now)*1000),format:'I420',codedWidth:width,codedHeight:height})
   encoder.encode(input,{keyFrame:force||id%120===0});force=false;input.close()
   if(replay&&++next===180){id=skip=next=0;force=true;encoder.flush().catch(()=>{});return}
  }
  setTimeout(frame,Math.max(1,start+id*1000/60-performance.now()))
 }
 frame()
}
export function startScreen(replay=false){
 const url=URL.createObjectURL(new Blob(['('+source.toString()+')('+JSON.stringify(replay)+')'],{type:'text/javascript'}))
 const worker=new Worker(url),canvas=document.createElement('canvas')
 canvas.style='width:100%;position:absolute;top:0;left:0'
 document.body.prepend(canvas)
 const timing=new Map(),log={seen:0,skipped:0,repairs:0,paint:[],delivery:[],error:null}
 const c={active:true,host:false,detail:true,mode:'browse',phone:window.phone,
  canvas,bytes:new Uint8Array(16),hint:{hidden:true},call(){},clearJpeg(){},waitNote(){},
  data(op,msg){if(msg?.key){log.repairs++;worker.postMessage('refresh')}},
  countScreen(w,h,_,local,n){
   const sample=timing.get(n),at=sample?.[0]
   if(w!==1920||h!==1080||!at){log.error='sizeOrTimestamp';return}
   log.paint.push([performance.now(),performance.timeOrigin+performance.now()-at,performance.now()-sample[1]])
  }}
 const decoder=new BrowseVideo(c,60)
 decoder.generation(1)
 worker.onmessage=({data})=>{
  if(data.error){log.error=data.error;return}
  log.seen++;log.skipped=data.skip
  const now=performance.now()
  log.delivery.push([now,performance.timeOrigin+now-data.at])
  timing.set(data.seq,[data.at,now]);timing.delete(data.seq-64)
  decoder.decode(data.payload)
  if(decoder.failed)log.error='decoder'
 }
 worker.onerror=()=>{log.error='worker'}
 return {log,stop(){worker.terminate();URL.revokeObjectURL(url);decoder.close()}}
}
