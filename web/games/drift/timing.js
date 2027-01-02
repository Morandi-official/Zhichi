// Aggregate only while the paired performance switch is enabled. The drawing
// endpoint measures JS submission, not GPU presentation or glass latency.
export class RaceTiming{
 constructor(){this.clear()}
 clear(){this.gap=0;this.late=0;this.bursts=0;this.stopped=0;this.samples=[];this.path=null}
 packet(now,racing,alternate,tick,previous,accepted){
   if(!racing){this.mainAt=this.tick=this.udpAt=this.tcpAt=undefined;return}
   const p=this.path??={gMainGap:0,gSkipN:0,gAltN:0,gHelpN:0,gOldN:0}
   if(alternate==='udp'){
     if(p.gUdpN==null)Object.assign(p,{gUdpN:0,gUdpWinN:0,gUdpHelpN:0,gUdpGap:0})
     p.gUdpN++
     if(accepted)p.gUdpWinN++
     if(accepted&&this.tcpAt!=null&&now-this.tcpAt>55)p.gUdpHelpN++
     if(this.udpAt!=null)p.gUdpGap=Math.min(60000,Math.max(p.gUdpGap,now-this.udpAt))
     this.udpAt=now
     return
   }
   this.tcpAt=now
   if(alternate){
     p.gAltN++
     if(accepted&&this.mainAt!=null&&now-this.mainAt>50)p.gHelpN++
     return
   }
   if(this.mainAt!=null){
     p.gMainGap=Math.max(p.gMainGap,now-this.mainAt)
     p.gSkipN+=Math.max(0,tick-this.tick-1)
   }
   if(tick<previous)p.gOldN++
   this.mainAt=now;this.tick=tick
 }
 probe(value){
   if(this.path)this.path.gPingMax=Math.max(this.path.gPingMax||0,value)
 }
 work(cost){
   if(this.path)this.path.gBusyMs=Math.max(this.path.gBusyMs||0,cost)
 }
 receive(now,driving){
   if(!driving){this.last=this.touch=this.draw=undefined;return}
   if(this.last!=null){
     const dt=now-this.last
     this.gap=Math.max(this.gap,dt)
     if(dt>50)this.late++
     if(dt>=0&&dt<3)this.bursts++
   }
   this.last=now
 }
 paint(end,waiting){
   if(this.draw!=null&&waiting)this.stopped+=Math.max(0,end-this.draw)
   this.draw=end
   if(this.touch==null)return
   if(!waiting&&end>=this.touch&&this.samples.length<512)this.samples.push(end-this.touch)
   this.touch=undefined
 }
 report(now){
   const n=this.samples.length
   const out={gSnapGap:Math.min(60000,this.gap),gLateN:this.late,gBurstN:this.bursts,gStopMs:Math.min(15000,this.stopped)}
   if(this.path){
     if(now!=null&&this.mainAt!=null)this.path.gMainGap=Math.max(this.path.gMainGap,now-this.mainAt)
     if(now!=null&&this.udpAt!=null)this.path.gUdpGap=Math.min(60000,Math.max(this.path.gUdpGap||0,now-this.udpAt))
     Object.assign(out,this.path)
   }
   if(n){
     const times=this.samples.sort((a,b)=>a-b)
     out.gInputN=n;out.gInputMs=times.reduce((a,b)=>a+b,0)/n
     out.gInputP95=times[Math.ceil(n*.95)-1];out.gInputMax=times[n-1]
   }
   for(const k of Object.keys(out))out[k]=Math.round(out[k]*10)/10
   this.clear()
   return out
 }
}
