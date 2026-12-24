// Local only, aggregate per-device byte pacing with per-TCP recovery.
import net from 'node:net';
import {once} from 'node:events';
export function radioPath(main){
 const sockets=new Set(),addr='127.0.0.1',now=()=>performance.now();
 let start=0;
function direction(ms,mbps){
 // Each sender has one shared upstream pipe, independent of the number
 // of sockets. Every socket must preserve ordering even when recovering.
 let next=0,held=0;
 return (src,dst)=>{
  let deadline=0;
  src.on('data',b=>{
   const t=now(),elapsed=t-start;
   const capacity=typeof mbps==='number'?mbps:mbps(elapsed);
   next=Math.max(next,t)+b.length*.008/capacity;
   const radio=ms+2*Math.sin(elapsed/70);
   if(start&&b.length>6800&&elapsed>=held*6600+3100){
    ++held;deadline=next+radio+205
   }
   deadline=Math.max(deadline,next+radio);
   const time=deadline;
   // Cap the number of pending timers by coalescing a burst.
   out.push([time,b]);
   if(out.length===1)setTimeout(drain,Math.max(1,Math.ceil(time-t)));
   function drain(){
    if(dst.destroyed){out.length=0;return}
    const limit=now()+.5;
    while(out.length&&out[0][0]<=limit)dst.write(out.shift()[1]);
    if(out.length)setTimeout(drain,Math.max(1,Math.ceil(out[0][0]-now())))
   }
  });
  const out=[];
 }
}
async function proxy(ms,up,down){
 const forward=direction(ms,up),back=direction(ms,down);
 const srv=net.createServer(a=>{
  const b=net.connect(main.srv.address().port,addr);
  for(const s of [a,b]){
   sockets.add(s);s.setNoDelay();
   s.on('error',()=>s.destroy());s.on('close',()=>{
    sockets.delete(s);a.destroy();b.destroy()
   })
  }
  forward(a,b);back(b,a)
 });
 srv.listen(0,addr);await once(srv,'listening');return srv
}

 return {proxy,begin(){start=now()},end(){start=0},
  close(){for(const s of sockets)s.destroy()}}
}
