// Synthetic Android browser probe. All media stays on the phone. Do not
// request camera/microphone, touch app data or connect to the room service.
import {CallRelay,capabilities} from './web/calls/relay.js';
import {BoardCaster} from './web/spectate-media.js';
import {Downlink} from './web/games/flash/media.js';

const $=id=>document.getElementById(id),now=()=>performance.now();
const round=x=>Math.round(x*10)/10;
function pattern(w,h){
 const c=document.createElement('canvas'),g=c.getContext('2d',{alpha:false});
 c.width=w;c.height=h;
 return {canvas:c,paint(i){
   g.fillStyle='#112235';g.fillRect(0,0,w,h);
   for(let n=0;n<48;n++){
    g.fillStyle=['#357ece','#2b9e96','#eed7a6','#86448b'][n%4];
    const x=(n*283+i*(2+n%8))%(w+160)-160,y=n*167%h;
    g.fillRect(x,y,85+n%5*15,30+n%8*10)
   }
   g.fillStyle='#fff';g.font='52px sans-serif';g.fillText(String(i),25,70)
 }}
}
function meter(){
 let count=0,bytes=0,prev=0,gaps=[],times=[],width=0,height=0,mode=0,seq=0;
 const map=new Map();
 const quantile=(a,p)=>round(a.slice().sort((a,b)=>a-b)[Math.max(0,Math.ceil(a.length*p)-1)]||0);
 return {
  emitted(id){seq=id},
  record(w,h,codec,kb,at){
   bytes+=kb;mode=codec;width=w;height=h;
   map.set(seq,at);
   if(map.size>60)map.delete(map.keys().next().value)
  },
  present(id){
   let time=now();
   if(prev)gaps.push(time-prev);
   prev=time;count++;
   if(map.has(id)){times.push(time-map.get(id));map.delete(id)}
  },
  reset(){count=bytes=prev=0;gaps=[];times=[];map.clear()},
  report(ms){return {fps:round(count*1000/ms),kbps:round(bytes*8/ms),w:width,h:height,codec:mode,
   p50:quantile(times,.50),p95:quantile(times,.95),gap95:quantile(gaps,.95),maxGap:quantile(gaps,1),samples:times.length}}
 }
}
async function test(){
 const camera=pattern(1920,1080),game=pattern(1280,720),video=$('local'),out=$('board').getContext('2d',{alpha:false});
 const c=meter(),g=meter(),stream=camera.canvas.captureStream(30);
 const [track]=stream.getVideoTracks();
 const timers=new Set();
 let relay,cast,viewer,raf,closed=false,queue=0,active=false;
 const release=()=>{
  if(closed)return;
  closed=true;cancelAnimationFrame(raf);
  for(const t of timers)clearTimeout(t);
  track.stop();video.srcObject=null;
  relay?.close();cast?.close();viewer?.close()
 };
 const delay=(cb,ms)=>{let t=setTimeout(()=>{timers.delete(t);if(!closed)cb()},ms);timers.add(t)};
 // 16 Mbps shared uplink and 18 ms one-way propagation. Actual JS scheduling,
 // encode, decode and frame delivery still run on this device's clock.
 let free=0;
 const send=(v,call)=>{
  if(closed||queue>128*1024)return false;
  const data=v instanceof ArrayBuffer?v:v.buffer.slice(v.byteOffset,v.byteOffset+v.byteLength);
  const id=new DataView(data).getUint32(call?10:4);
  (call?c:g).emitted(id);
  queue+=data.byteLength;
  const t=now();free=Math.max(t,free)+data.byteLength/2000;
  delay(()=>queue-=data.byteLength,free-t);
  delay(()=>call?relay.receive(data):viewer.receive(data),free-t+18);
  return true
 };
 try{
  video.srcObject=stream;camera.paint(0);await video.play();
  relay=new CallRelay({id:'b25ca8fced0146da',cap:{...capabilities(),video:true},local:video,remote:$('camera'),
    camera:()=>true,playing:()=>active,queued:()=>queue,quality:()=>4,send:v=>send(v,true),
    painted(){},requestKey(){relay.requestKey()},fail(reason){if(reason==='avc')relay.disableAvc()}});
  relay.record=async()=>{}; // no audio tracks in this test
  relay.perf={queued(){},sent(w,h,k,hw,bytes,at){c.record(w,h,k,bytes,at)},decoded(id){c.present(id)}};
  const net={game:'drift',round:1,board:true,vp:true,pending:()=>queue,calling:()=>true,write:v=>send(v,false),sync(){cast.refresh()}};
  viewer=new Downlink(net,{mem:{mute:true}});
  viewer.present=img=>out.drawImage(img,0,0,640,360);
  viewer.net.perf={incoming(){},decoded(id){g.present(id)}};
  cast=new BoardCaster(net,game);
  cast.up.net.perf={paint(){},video(w,h,k,hw,ms,bytes){g.record(w,h,k,bytes,now()-ms)}};
  relay.start();
  let last=-1,gameFrame=-1,invalid=false;
  const draw=t=>{
   if(closed)return;
   if(document.hidden){invalid=true;release();return}
   const i=Math.floor(t*.03),j=Math.floor(t*.06);
   if(i!==last){camera.paint(i);last=i}
   if(active&&j!==gameFrame){game.paint(j);gameFrame=j;cast.afterDraw(t)}
   raf=requestAnimationFrame(draw)
  };
  raf=requestAnimationFrame(draw);
  const result=[];
  for(const dual of [false,true]){
   active=dual;
   $('label').textContent=dual?'正在测试通话和观战并发':'正在测试通话';
   await new Promise(r=>setTimeout(r,2500));
   if(invalid)throw Error('hidden');
   c.reset();g.reset();const since=now();
   await new Promise(r=>setTimeout(r,8000));
   if(invalid)throw Error('hidden');
   const ms=now()-since;result.push(c.report(ms));
   if(dual)result.push(g.report(ms))
  }
  return result
 }finally{release()}
}
async function main(){
 let data;
 try{
  data=await test();
  $('label').textContent='测试结束 · 下方为本机解码输出帧率';
  $('scores').textContent=data.map((x,i)=>['通话','并发通话','并发观战'][i]+' '+x.fps+' fps').join(' ・ ')
 }catch(e){
  data={failed:1};$('label').textContent='测试未完成，请保持页面在前台';
 }
 await fetch('./result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
}
main();
