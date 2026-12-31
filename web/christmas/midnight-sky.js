"use strict";
// Everything in this sky is evaluated from seconds since the chime. No simulated
// particle state or frame counters to catch up after sleep, resizing or joining.
(()=>{
 const {abs,cos,sin,min,max,exp,sqrt,PI,floor}=Math;
 const turn=PI*2,clamp=x=>min(1,max(0,x));
 const honey='#ffbd49',ivory='#fff1bd',rose='#ff7581',ice='#80dfff',peach='#ffa077',iris='#dfacff';
 const palettes=[[honey,ivory,rose,ice],[honey,ivory,ice,iris],[honey,ivory,peach,rose]];
 let seed=20270101;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const motes=Array.from({length:204},()=>({
  x:random(),y:random(),theta:turn*random(),speed:random(),depth:random()
 }));
 // Distribute the pearls of each chrysanthemum on a hollow sphere. The
 // alternating shells eject a second, smaller core or a heart of red stars.
 const rays=Array.from({length:8},(_,j)=>Array.from({length:118},(_,i)=>{
  const phi=i*2.39996323+j*1.574+.05*random(),v=sin(phi),u=cos(phi);
  const z=random()*2-1,s=sqrt(1-z*z),k=(i%4===0?.55:1)*(.88+.16*random())*s;
  const heart=j===6&&i%4!==0;
  return {
   x:heart?v*v*v:u*k,
   y:heart?(-13*u+5*cos(phi*2)+2*cos(phi*3)+cos(phi*4)-2)/16:v*k,
   z:heart?z*.2:z,phase:random()*turn,life:1.23+random()*.93,
   weight:.6+.82*random(),tone:i%5===0?1:(i%4===0?0:2)
  }
 }));
 // Time, anchor, radius in short-screen units, shape, palette index.
 // Keep the middle of both phone and tablet canvases open for the greeting.
 const show=[
  [0,.5,.5,.65,0,0],[.37,.21,.25,.22,1,2],[.68,.77,.19,.255,2,3],
  [1.42,.10,.60,.16,3,0],[1.68,.91,.66,.18,4,2],
  [2.27,.48,.19,.155,6,2],[2.91,.82,.32,.205,5,0],
  [3.33,.16,.28,.26,7,3],[3.94,.72,.74,.155,2,2],
  [4.38,.13,.67,.195,1,0],[4.92,.89,.40,.215,5,3],
  [5.31,.28,.22,.21,7,2],[5.59,.72,.18,.22,3,0],
  [5.91,.51,.27,.212,0,0]
 ];
 // Pre-rasterise hot cores and four-point glints. No per-particle gradients,
 // filters or readbacks from the phone's compositor.
 function sprite(color,star=false){
  const image=document.createElement('canvas');
  image.width=image.height=64;
  const c=image.getContext('2d'),g=c.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'#ffffed');g.addColorStop(.094,'#fffee7');
  g.addColorStop(.168,color);g.addColorStop(.32,color+'88');
  g.addColorStop(.61,color+'22');g.addColorStop(1,color+'00');
  c.fillStyle=g;c.fillRect(0,0,64,64);
  if(star){
   c.fillStyle='#fffde3';c.beginPath();c.moveTo(32,0);
   c.quadraticCurveTo(34,30,56,32);c.quadraticCurveTo(34,34,32,64);
   c.quadraticCurveTo(30,34,8,32);c.quadraticCurveTo(30,30,32,0);c.fill()
  }
  return image
 }
 window.MidnightSky=class MidnightSky{
  constructor(canvas){
   this.canvas=canvas;this.c=canvas.getContext('2d',{alpha:true});
   this.glows=new Map();this.star=null;this.w=0;this.h=0
  }
  resize(w,h){
   this.w=w;this.h=h;
   if(!(w>0&&h>0)||!this.c)return;
   const scale=min(window.devicePixelRatio||1,sqrt(8400000/(w*h)),4096/max(w,h));
   const width=max(1,floor(w*scale)),height=max(1,floor(h*scale));
   if(this.canvas.width!==width||this.canvas.height!==height){
    this.canvas.width=width;this.canvas.height=height
   }
   this.c.setTransform(width/w,0,0,height/h,0,0);
   this.c.lineCap='round';this.c.globalCompositeOperation='lighter';
   this.unit=min(w,h);this.s=max(.77,min(2.45,this.unit/395))
  }
  glow(color,x,y,r,alpha,star=false){
   if(alpha<.015||x<-r||x>this.w+r||y<-r||y>this.h+r)return;
   let image=this.glows.get(color);
   if(star)image=this.star??=sprite(honey,true);
   else if(!image){image=sprite(color);this.glows.set(color,image)}
   this.c.globalAlpha=min(1,alpha);
   this.c.drawImage(image,x-r,y-r,r*2,r*2)
  }
  // Two streams of stardust vortex inwards, accelerating on the final beat.
  countdown(t){
   const {c,w,h,s,unit}=this,beat=t-floor(t),rush=clamp(t+1),cx=w*.5,cy=h*.5;
   const pull=1-.8*rush*rush,rotation=t*.46+1.4*rush*rush;
   const g=clamp((10+t)*2.6);
   for(let i=0;i<motes.length;i++){
    const m=motes[i],p=m.x+t*(.14+m.speed*.18),u=p-floor(p),v=1-u;
    const r=(.238+.71*v*v)*pull+.076*m.y;
    const angle=rotation+u*2.34+(i%3)*turn/3+m.depth*.6+.23*sin(m.theta+t);
    const xx=unit+(w-unit)*v,yy=unit+(h-unit)*v;
    const x=cx+cos(angle)*r*xx,y=cy+sin(angle)*r*yy;
    const light=g*sin(u*PI)*(.65+.35*m.depth);
    const tone=i%4?honey:ivory;
    if(i%7===0){
     const arc=.27+.16*m.speed,radial=.062+.19*v;
     c.strokeStyle=tone;c.lineWidth=(.52+m.depth*.66)*s;
     for(let j=0;j<3;j++){
      const a=angle-arc*j/3,b=a-arc/3,k=r+radial*j/3;
      c.globalAlpha=light*(.61-.22*j);
      c.beginPath();c.moveTo(cx+cos(a)*k*xx,cy+sin(a)*k*yy);
      c.lineTo(cx+cos(b)*(k+radial/3)*xx,cy+sin(b)*(k+radial/3)*yy);c.stroke()
     }
    }
    this.glow(tone,x,y,s*(i%13===0?10:2.8+m.depth*3.7),light,i%13===0)
   }
   this.glow(honey,cx,cy,unit*(.22+.17*beat),.23*g*(1-beat)**2+.37*rush*rush)
  }
  shell(event,t){
   const age=t-event[0];
   if(age<-.68||age>2.16)return;
   const {c,w,h,unit,s,palette}=this;
   const x=w*event[1],y=h*event[2],r=event[3]*unit,kind=event[4],color=palette[event[5]];
   if(age<0){
    // Shooting stars curve up towards the place of ignition, with their
    // tail made of progressively earlier points on the same parabola.
    const height=min(unit*.53,h*.87-y),slope=(.5-event[1])*unit*.32;
    for(let i=0;i<18;i++){
     const p=-age/.68+i*.018;
     if(p>1)break;
     this.glow(i?honey:ivory,x+p*slope,y+height*p*p,s*(i===0?11:5-i*.19),
      clamp((1-p)*6)*(1-i/18))
    }
    return
   }
   const first=!event[0],drift=kind===6?.069:.163;
   const g=r*drift,accel=first?3.42:2.46;
   const now=1-exp(-age*accel),tail=max(0,age-.18),prev=1-exp(-tail*accel);
   const past=max(0,age-.37),older=1-exp(-past*accel);
   this.glow(color,x,y,r*(.6+now*.8),.32*exp(-age*2.7));
   this.glow(ivory,x,y,r*.51,.65*exp(-age*7));
   const stars=rays[kind],count=first||kind===6?stars.length:86;
   for(let i=0;i<count;i++){
    const a=stars[i];
    if(a.life<=age)continue;
    const d=r*now/(1-a.z*now*.21),x1=x+a.x*d,y1=y+a.y*d+g*age*age;
    const dx=(x1-.5*w)/w,dy=(y1-.5*h)/h;
    const clearance=clamp((dx*dx*6.8+dy*dy*19-.43)*1.85);
    const intensity=clamp((a.life-age)*2.6)*(.8+.2*cos(a.phase+age*10))
      *(.18+.82*clearance);
    const hue=a.tone===2?color:palette[a.tone],thickness=a.weight*s;
    const d0=r*prev/(1-a.z*prev*.21),x0=x+a.x*d0,y0=y+a.y*d0+g*tail*tail;
    c.strokeStyle=hue;c.lineWidth=thickness;c.globalAlpha=intensity*.88;
    c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke();
    if(tail>0&&i%3!==0){
     const ds=r*older/(1-a.z*older*.21);
     c.lineWidth=thickness*.65;c.globalAlpha=intensity*.34;
     c.beginPath();c.moveTo(x0,y0);c.lineTo(x+a.x*ds,y+a.y*ds+g*past*past);c.stroke()
    }
    if(first&&i%2===0){
     // Detached, cooling gold sparks drift down the wake of the chime.
     const lag=.16+abs(a.z)*.24,at=age-lag;
     if(at>0){
      const f=1-exp(-at*accel),m=f*r/(1-a.z*f*.21);
      this.glow(honey,x+a.x*m,y+a.y*m+g*(at*at+at*lag),
       thickness*3.8,intensity*clamp(at*5)*.82)
     }
    }
    const twinkle=i%11===0&&age>.34;
    this.glow(hue,x1,y1,thickness*(twinkle?7.6:first?6.1:4.15),intensity,twinkle)
   }
  }
  draw(t,scene,reduce){
   const {c,w,h,s}=this;
   if(!c||!w||!h)return;
   c.clearRect(0,0,w,h);
   if(t < -10||!Number.isFinite(t))return;
   this.palette=palettes[scene]||palettes[0];t=min(12,t);
   const now=reduce?0:t;
   for(let i=0;i<motes.length;i++){
    const a=motes[i],q=a.y-now*.028*(a.speed+.25);
    const x=w*a.x+sin(a.theta+now)*s*9,y=h*(q-floor(q));
    const outside=clamp(abs(x/w-.5)*2+abs(y/h-.5)*4-.42);
    const light=(.56+.37*sin(a.theta+now*(1.1+a.speed)))*outside;
    const glint=i%13===0;
    this.glow(i%5?honey:this.palette[3],x,y,(glint?9:2+3.4*a.depth)*s,light,glint)
   }
   if(!reduce){
    if(t<0)this.countdown(t);
    else for(const shot of show)this.shell(shot,t)
   }
   c.globalAlpha=1
  }
  dispose(){
   this.glows.clear();this.star=null;this.w=this.h=0;
   this.canvas.width=this.canvas.height=1
  }
 }
})();
