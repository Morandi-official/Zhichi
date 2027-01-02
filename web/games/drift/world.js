import {remoteBlend} from '../air/remote.js'
import {route,tracks,clamp,TAU,bridge,tunnel,marker,gateFor,conditions,level} from './race.js'
import {paint,grad,rect,poly,line,dot,ellipse,chip,text,light,coupe,item,gate} from './paint.js'
import {H,Y,R,backdrop,objects,weather} from './sky.js'
import {fork,starTrail} from './arches.js'
import {surfaceInk,sheen,safetyRail,verge,timingLine,panels} from './asphalt.js'
const {PI,abs,sin,cos,max,min,floor}=Math
const roadTones=[
 ['#ff5376','#ffd6a6','#fff1cf'],
 ['#ff577b','#fff0e4','#fff6dc'],
 ['#ff54bf','#30e7fa','#afe2ff'],
 ['#e14c23','#ffdea0','#ffd68a'],
 ['#5086de','#e3f9ff','#cffffa'],
 ['#ffbd4c','#f8f3ce','#efffff']
]
// Project strips on a world-anchored grid. Lane dashes travel with the track
// at all frame rates. Batching consecutive strips also avoids bright seams in
// low-resolution Canvas implementations at the junction of two quads.
function road(g,id,p,seed,point,low,length){
 const colors=roadTones[id],sea=id===5,night=id===2,snow=id===4
 const points=[]
 let visibleL=-1e6,visibleR=1e6
 for(let d=p.d-8,z=-8;z<458;){
   const b=point(z)
   b.at=d;b.bridge=bridge(id,d);b.inside=tunnel(id,d)>.17
   b.lo=visibleL;b.hi=visibleR
   if(b.inside){
     visibleL=clamp(b.x-b.w*1.178,visibleL,visibleR)
     visibleR=clamp(b.x+b.w*1.178,visibleL,visibleR)
   }
   b.outside=b.bridge<.23&&!b.inside;b.width=1.9+.13*sin(d*.039)
   b.rumble=floor(d/6)&1;b.stripe=floor(d/8)&1
   if(snow)b.ice=conditions(id,d).ice>.24
   points.push(b)
   const step=z<68?2:z<168?4:z<260?8:12
   d=step*(floor(d/step)+1);z=d-p.d
 }
 const last=points.length-1
 function ribbon(c,l,r,enabled,lh=0,rh=lh,follow=0){
   g.beginPath()
   for(let i=0;i<last;){
     if(enabled&&!enabled(points[i])){i++;continue}
     const start=i
     while(i<last&&(!enabled||enabled(points[i])))i++
     for(let n=start;n<=i;n++){
       const b=points[n],off=follow*(b.width-1.9),x=clamp(b.x+b.w*(l-off),b.lo,b.hi),y=b.y-b.k*lh
       if(n===start)g.moveTo(x,y);else g.lineTo(x,y)
     }
     for(let n=i;n>=start;n--){
       const b=points[n]
       g.lineTo(clamp(b.x+b.w*(r+follow*(b.width-1.9)),b.lo,b.hi),b.y-b.k*rh)
     }
     g.closePath()
   }
   g.fillStyle=c;g.fill()
 }
 const outside=b=>b.outside,tube=b=>b.inside,cross=b=>b.bridge>=.23
 const ground=(r,c,follow=false)=>ribbon(c,-r,r,outside,0,0,Number(follow))
 if(id===0||sea){
   ground(1.99,sea?'#c3ffff':'#ffadd1',true)
   ground(1.9,sea?'#ffdfa0':'#cf6c83',true)
   ground(1.49,sea?'#7fc183':'#75345f')
 }else if(id===1){
   ground(1.57,'#94cc65');ground(1.22,'#fae4a6')
 }else if(night){
   ground(2.05,'#14122e');ground(1.93,'#39345a')
   if(!low)for(const s of [-1,1])ribbon('#fb3ccf',1.91*s,1.93*s,outside)
 }else if(id===3){
   ground(1.69,'#fa9d55');ground(1.29,'#ffb06c')
 }
 if(!low)for(let j=0;j<last;j++){
   const a=points[j],b=points[j+1]
   if(a.outside&&a.stripe)rect(g,0,b.y,1280,a.y-b.y+.3,'#260d3c0a')
 }
 ribbon(surfaceInk(g,id),-1.15,1.15)
 const anyTunnel=points.some(tube),anyBridge=points.some(cross)
 if(anyTunnel)ribbon(surfaceInk(g,id,true),-1.15,1.15,tube)
 ribbon('#1006270f',-.94,.94,b=>b.stripe)
 sheen(g,id,points,ribbon,low,seed)
 // Merge distant lane dashes to a soft line before they become too
 // short to sample. Keep full contrast in the immediate braking area.
 const lane=colors[2]
 const dash=low?lane:grad(g,279,50,lane+'00',lane)
 const distant=low?null:grad(g,279,50,lane+'85',lane+'00')
 for(const s of [-1,1]){
   // Inset sawtooth kerb and crisp carriageway lines with a dark keyline.
   ribbon(colors[1],.991*s,1.085*s)
   ribbon(colors[0],.991*s,1.085*s,b=>b.rumble)
   ribbon(colors[2],.956*s,.971*s)
   if(!low){
     ribbon('#24142f54',1.064*s,1.086*s)
     ribbon('#fffcec6f',.998*s,1.012*s)
     ribbon('#2419336b',.326*s,.347*s,b=>b.rumble&&b.z<86)
     ribbon(distant,.325*s,.342*s,b=>b.z>36)
     ribbon('#ffffff85',.980*s,.984*s)
     if(!night&&!snow)ribbon('#ffebda90',1.165*s,1.176*s,b=>b.outside&&b.stripe)
   }
   ribbon(dash,.325*s,.342*s,b=>b.rumble&&(low||b.z<204))
 }
 if(length)timingLine(g,point,p.d,length,low)
 if(!low)verge(g,id,points,seed,ribbon)
 // Bridge and tunnel trim are above the tarmac. Draw into the distance
 // first so the inside of the next bend can disappear behind the near wall.
 if(anyTunnel){
   ribbon(sea?'#004a804a':snow?'#182e54':'#1f1845',-.89,.89,tube,490)
   for(const s of [-1,1]){
     ribbon(sea?'#31e8ffc8':'#d7c8ff',.54*s,.63*s,b=>b.inside&&b.stripe,488)
     ribbon(sea?'#0aa0d132':snow?'#1a4d79':'#211c43',1.178*s,1.178*s,tube,37,405)
     ribbon(sea?'#004a8e40':'#17152e',1.178*s,.88*s,tube,401,490)
     if(!low){
       const c=sea?'#1dd7f8':snow?'#92caff':'#c987eb'
       ribbon(c+'38',1.178*s,1.178*s,tube,62,116)
       ribbon(c+'78',1.178*s,1.178*s,b=>b.inside&&b.rumble,67,78)
       ribbon(c+'50',1.178*s,.92*s,b=>b.inside&&b.rumble,384,465)
       ribbon(c+'3f',.29*s,.38*s,tube,489)
     }
     for(const h of [94,337])ribbon(sea?'#68faff':snow?'#bfdfff':s<0?'#f479ea':'#7beafe',
       1.178*s,1.178*s,tube,h,h+7)
   }
   if(!low)panels(g,id,points)
 }
 if(anyTunnel||anyBridge||snow||night)for(const s of [-1,1]){
   const inner=1.083*s,outer=1.15*s
   const rail=night||snow?null:b=>b.inside||cross(b)
   ribbon(anyBridge?'#38293c':'#192037',inner,outer,rail,0,40)
   ribbon(colors[2],inner,outer,rail,41)
   if(anyTunnel)ribbon(sea?'#8afcff':'#9677f0',inner,outer,tube,41)
   if(anyBridge){
     const cable=b=>45+b.bridge*(82+411*((b.at%128/64-1)**2))
     for(let j=last-1;j>=0;j--){
       const a=points[j+1],b=points[j]
       if(!cross(b))continue
       const x=a.x+a.w*1.126*s,y=b.x+b.w*1.126*s,u=a.y-a.k*cable(a),v=b.y-b.k*cable(b)
       if(!low&&b.z<108){
         line(g,'#51203e',max(1.2,9*b.k),x,u,y,v)
         line(g,'#fffbc8',max(1,4*b.k),x,u-2*a.k,y,v-2*b.k)
       }
       line(g,id===0?'#fe9d89':'#f8c37b',max(.9,5*b.k),x,u,y,v)
       if(floor(a.at/8)!==floor(b.at/8))line(g,'#351d46',max(.8,b.k*3),y,v,y,b.y-40*b.k)
     }
   }
 }
 if(!low&&(anyTunnel||anyBridge||snow||night))safetyRail(g,id,points,ribbon,cross)
}
function strip(g,m,point,d,ramp,low){
 const c=ramp?'#52dcff':'#ffb944',body=ramp?'#1854b7':'#da631f'
 const at=(t,x)=>{const p=point(m.d-d+t);return [p.x+(m.x+x)*p.w,p.y-p.k*(ramp?t*3:0)]}
 // Inlaid rails, embossed pads and reflective corner studs frame the
 // original markings without changing the footprint of a pickup.
 const detailed=!low&&m.d-d<85
 const ink=detailed?grad(g,at(11,0)[1],at(0,0)[1]-at(11,0)[1],ramp?'#19b6fa':'#ffac34',body,ramp?'#193b86':'#b94126'):body
 if(detailed)poly(g,'#100f36d0',...at(-.35,-.30),...at(-.35,.30),...at(11,.30),...at(11,-.30))
 poly(g,ink,...at(0,-.285),...at(0,.285),...at(11,.285),...at(11,-.285))
 for(const s of [-1,1]){
   poly(g,c,...at(0,s*.28),...at(0,s*.25),...at(11,s*.25),...at(11,s*.28))
   if(detailed){
     poly(g,'#fffae1e0',...at(0,s*.253),...at(0,s*.261),...at(11,s*.261),...at(11,s*.253))
     for(let j=0;j<4;j++){
       const t=.4+j*3.2
       poly(g,'#1d184b',...at(t,.278*s),...at(t,.254*s),...at(t+.37,.254*s),...at(t+.37,.278*s))
     }
   }
 }
 for(let j=0;j<3;j++){
   const a=j*3+.65
   if(detailed)poly(g,'#31173a78',...at(a-.25,-.21),...at(a+1.36,0),...at(a-.25,.21),...at(a,.21),...at(a+1.61,0),...at(a,-.21))
   poly(g,'#fffcde',...at(a,-.21),...at(a+1.61,0),...at(a,.21),
     ...at(a+1.11,.21),...at(a+2.73,0),...at(a+1.11,-.21))
 }
}
const lift=p=>sin(PI*clamp(p.air/1.45,0,1))
function vehicle(g,x,y,k,p,seat,t,id,quiet,far=false,low=false){
 const airborne=lift(p)
 const yaw=clamp(p.dx*.39+p.turn*(p.slide?.42:.17))
 const boost=p.dash||p.boost||p.star
 g.save();g.translate(x,y);g.scale(k,k)
 ellipse(g,0,0,131,24,'#070b208a')
 ellipse(g,0,-4,112,16,'#07091cb8')
 if(!quiet&&!far){
   const smoke=p.slide||p.rough||abs(p.dx)>.7
   if(airborne<.14&&smoke)for(const s of [-1,1]){
     const u=p.dx*104
     poly(g,'#11152590',s*94-14,6,s*94+14,6,s*124+26-u,151,s*124-21-u,151)
     for(let j=0;j<7;j++){
       const a=(t*2+j/7)%1
       dot(g,s*(92+a*47)-a*u,a*117,11+a*34,p.rough?'#ffac7354':id===2?'#9ad7ff55':'#dfd8ff4d')
     }
   }
   if(p.slip||boost)for(const s of [-1,1]){
     poly(g,p.slip?'#41ffd655':'#179fff8a',s*86,-17,s*118,-16,s*175-p.dx*76,154,s*113-p.dx*57,130)
   }
   if(p.impact>.28)for(let n=0;n<22;n++){
     const a=TAU*n/22,b=1-p.impact/.57
     line(g,'#ffca64',3,cos(a)*(118+278*b),-53+sin(a)*(86+236*b),
       cos(a)*(128+299*b),-53+sin(a)*(93+264*b))
   }
 }
 if(id===2&&!far)for(const s of [-1,1]){
   g.save();g.translate(78*s,13);g.scale(.65,1.83);light(g,0,12,67,'#ff2b777e');g.restore()
 }
 if(p.star>0)starTrail(g,p,t,airborne*97,quiet,low||far)
 const bump=quiet?0:(p.rough?sin(t*85)*4:cos(t*33)*min(1,p.v/40))
 coupe(g,0,-airborne*97+bump,1+airborne*.037,seat,yaw,boost,p.slide,p.impact,t,id,level(p),p.kit,far,!low&&k>.58)
 g.restore()
}
// Sample the gap rather than absolute mileage: the camera is attached to
// our own car, which still responds immediately to steering and boost.
function blend(s,fx){
 const old=fx.prev
 if(fx.solo||s.result||s.phase!=='race'||old?.phase!=='race'||old.stage!==s.stage)return fx.alpha
 return remoteBlend(fx,s.clock,old.clock)
}
export function rivalPose(s,seat,fx,p,other,slot=1-seat,f=blend(s,fx)){
 const old=fx.prev
 if(f===fx.alpha||!old?.p[slot]||!s.p[slot])return other
 const a=old.p[slot],b=s.p[slot]
 const gap=a.d-old.p[seat].d,end=b.d-s.p[seat].d
 return {...other,x:a.x+(b.x-a.x)*f,dx:a.dx+(b.dx-a.dx)*f,
  v:a.v+(b.v-a.v)*f,d:p.d+gap+(end-gap)*f}
}
// Keep the human marker legible first. At long range AI tags become small
// number plates. If cars line up, suppress the more distant AI tag.
function badges(g,markers,reserved){
 const used=[]
 markers.sort((a,b)=>(a.slot>1)-(b.slot>1)||a.z-b.z)
 for(const m of markers){
   const {slot}=m,human=slot<2,far=!human&&m.z>46,c=paint[slot]
   const w=human?102:far?38:112,h=far?24:34,x=clamp(m.x,w/2+24,1256-w/2)
   // Keep the fork glyphs readable when a rival is just beyond the gate.
   let y=m.y
   for(const a of reserved){
     if(abs(a.x-x)<a.w+w/2&&y<a.y+a.h&&y+h+12>a.y-a.h)y=a.y-a.h-h-12
   }
   if(y<156)continue
   if(used.some(n=>abs(n.x-x)<(n.w+w)/2+6&&abs(n.y-y)<n.h+12))continue
   used.push({x,y,w,h})
   chip(g,x-w/2,y,w,h,'#0d162edf',c,far?6:9)
   if(!human&&!far){
     text(g,'AI',x-29,y+17,18,c,'center','italic 900')
     text(g,slot===2?'追风':'星芒',x+12,y+17,20,'#fcfeff')
   }else text(g,human?'对手':String(slot+1),x,y+h/2,far?17:21,far?c:'#fcfeff')
   poly(g,c,x-8,y+h+2,x+8,y+h+2,x,y+h+10)
 }
}
export function scene(g,s,seat,fx,p,other,rivals=[],sampled=false){
 const preview=rivals===true // existing course thumbnails
 const id=s.id,rd=route(s.seed,id),length=s.length??tracks[id].length,d=p.d,env=conditions(id,d)
 const low=fx.quality==='low'||preview,quiet=fx.reduceMotion||preview
 const t=quiet?0:fx.now,origin=rd.x(d),dx=rd.dx(d+4)
 const lens=quiet?18:18-min(1,(p.boost+p.dash)*2)*1.43
 // A slight physical rise on the mountain road. The projected vertical
 // displacement stays below the slope toward the horizon to avoid foldover.
 const hills=id===1?34:id===3?21:9
 const horizonOffset=sin(d*.017)
 const point=z=>{
   const k=lens/(z+lens),delta=rd.x(d+z)-origin-z*dx
   return {x:640+(delta*53-p.x*258)*k,y:H+(Y-H+hills*(sin((d+z)*.017)-horizonOffset))*k,z,k,w:R*k}
 }
 let cache
 if(!preview){
   if(fx.mem.routeArt?.id!==id)fx.mem.routeArt={id}
   cache=fx.mem.routeArt
 }
 backdrop(g,id,s.seed,dx,t,d,cache,low)
 road(g,id,p,s.seed,point,low,preview?0:length)
 const draw=[],markers=[],reserved=[]
 for(let n=floor(d/16);n<=(d+280)/16;n++){
   const z=n*16-d
   if(z<-6)continue
   const b=point(z)
   draw.push([z,()=>objects(g,id,n,b,s.seed,rd.bend(n*16+7),cache)])
 }
 if(!preview){
   // The snapshot can advance next before the interpolated axle reaches
   // a gate. Keep the previous arch for the short pass underneath it.
   for(let n=p.next-1;n<p.next+4;n++){
     const m=gateFor(s,n)||(n>=p.next&&marker(s.seed,id,n))
     if(!m||m.d>=length-34)continue
     const z=m.d-d
     if(m.kind==='gate'){
       if(z>-9&&z<=231)draw.push([z,(l,r)=>fork(g,m,point,z,t,low,reserved,l,r)])
       continue
     }
     if(z<0||z>231)continue
     const b=point(z)
     if(m.kind==='pad'||m.kind==='ramp')draw.push([z,()=>strip(g,m,point,d,m.kind==='ramp',low)])
     else draw.push([z,()=>item(g,m.kind,b.x+b.w*m.x,b.y,b.k,t)])
   }
   if(length-d<262){
     const z=max(-2,length-d),b=point(z)
     draw.push([z,()=>gate(g,b.x,b.y,b.k)])
   }
   // Read the delivery clock only once. All three remote cars then move
   // on the same timeline even on the first packet after jitter or resume.
   const f=sampled?fx.alpha:blend(s,fx)
   function queueCar(car,slot){
     // Results freeze at the line. Let the rendered car coast into the
     // run-off instead of parking several overlapping bodies at the gate.
     const since=s.finish?.[slot]?max(0,s.clock-s.finish[slot]):0
     if(since>=1.6)return
     const q=rivalPose(s,seat,fx,p,car,slot,f),gap=q.d-d+since*(48-7*since)
     if(gap< -4.5||gap>=226)return
     const b=point(gap),x=b.x+b.w*q.x,far=b.k<(low?.42:.235)
     if(x+167*b.k<0||x-167*b.k>1280)return
     draw.push([gap,(l=0,r=1280)=>{
       if(x+167*b.k<l||x-167*b.k>r)return
       // The car being passed leaves through the bottom of the camera.
       // Fade a close overlap instead of covering the player's controls.
       const separation=max((gap-1.6)/1.1,(abs(p.x-q.x)-.32)/.21)
       const opacity=min((gap+4.5)/2,(1.6-since)*2,.42+.58*clamp(separation,0,1))
       if(opacity<1){g.save();g.globalAlpha*=opacity}
       vehicle(g,x,b.y,b.k,q,slot,t,id,quiet,far,low)
       if(opacity<1)g.restore()
       if(gap< -2.5||since>1.1||x<l||x>r)return
       const offset=slot>1&&gap>46?36:46
       const y=s.phase==='grid'?319:max(160,b.y-(146+97*lift(q))*b.k-offset)
       markers.push({slot,x,y,z:gap})
     }])
   }
   // Stable depth ties on the starting line favour the two human cars.
   for(let i=0;i<rivals.length;i++)queueCar(rivals[i],i+2)
   queueCar(other,1-seat)
 }
 draw.sort((a,b)=>b[0]-a[0])
 // At a tunnel hairpin the road may be visible farther ahead in screen
 // space even though the inside wall is closer. Clip every distant arch
 // and pickup to the corridor visible from the driver's current position.
 if(id===2||id===4||id===5){
   let l=0,r=1280,z=0
   for(let j=draw.length-1;j>=0;j--){
     const item=draw[j]
     while(z<item[0]-1){
       if(tunnel(id,d+z)>.17){
         const c=point(z)
         l=max(l,c.x-c.w*1.2);r=min(r,c.x+c.w*1.2)
       }
       z+=4
     }
     item[2]=l;item[3]=r
   }
 }
 for(const [,render,l,r] of draw){
   if(l>0||r<1280){
     if(r<=l)continue
     g.save();g.beginPath();g.rect(l,0,r-l,720);g.clip();render(l,r);g.restore()
   }else render()
 }
 if(!preview){
   vehicle(g,640+p.x*(R-258),Y,1.07,p,seat,t,id,quiet,false,low)
   badges(g,markers,reserved)
 }
 if(!quiet)weather(g,id,env,t,p.boost||p.dash,low)
 if(p.impact>.26&&!preview)rect(g,0,0,1280,720,'#ff303029')
}
