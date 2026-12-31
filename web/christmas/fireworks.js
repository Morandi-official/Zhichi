"use strict";
// The two phones evaluate the same event seeds against the shared clock. All
// particles are analytic, so losing a frame or joining late needs no replay.
window.FestivalSky = function(canvas) {
 const ctx=canvas.getContext('2d',{alpha:true}),tau=Math.PI*2;
 const {sin,cos,pow,exp,abs,min,max}=Math;
 const clamp=x=>min(1,max(0,x)),fract=x=>x-Math.floor(x);
 const random=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const rand=random(20270101),sprites=new Map();
 const gold='#ffbe55',pearl='#ffedd1',pink='#ff6176',ice='#80dcff',lilac='#dbacff';
 function glow(color,x,y,r,a){
  if(a<.012||x<left-r||x>right+r||y<top-r||y>bottom+r)return;
  let s=sprites.get(color);
  if(!s){
   s=document.createElement('canvas');s.width=s.height=96;
   const g=s.getContext('2d'),fade=g.createRadialGradient(48,48,0,48,48,48);
   for(const [k,c] of [[0,'#fff'],[.09,color],[.24,color+'95'],[.55,color+'30'],[1,color+'00']])fade.addColorStop(k,c);
   g.fillStyle=fade;g.fillRect(0,0,96,96);sprites.set(color,s)
  }
  ctx.globalAlpha=clamp(a);ctx.drawImage(s,x-r,y-r,r*2,r*2)
 }
 function line(c,a,d,x,y,u,v){
  if(a<.014)return;
  if(d>0 && ((x<left-d&&u<left-d)||(x>right+d&&u>right+d)||
     (y<top-d&&v<top-d)||(y>bottom+d&&v>bottom+d)))return;
  ctx.globalAlpha=clamp(a);ctx.strokeStyle=c;ctx.lineWidth=d;
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke()
 }
 const dust=Array.from({length:240},()=>[rand(),rand(),rand(),rand()*tau,rand()]);
 const shells=Array.from({length:8},(_,j)=>Array.from({length:180},(_,i)=>{
  // Perspective projection of a hollow chrysanthemum, a willow or crossed rings.
  const az=i*2.399963+rand()*.06,z=rand()*2-1,rad=Math.sqrt(1-z*z),u=cos(az),v=sin(az);
  const ring=j%3===1&&i%3!==0,k=ring?(i%2?.76:1):rad*(.76+rand()*.32)*(i%6===0?.46:1);
  return [u*k,ring?v*k*(i%2?.76:.42)+u*.35:v*k,z,rand()*.74+.81,rand()*tau,rand()]
 }));
 let w=0,h=0,unit=1,scale=1,water=0,axis=0,moonY=0,simple=false;
 let bursts=[],quality=1,last=0,slow=0,healthy=0;
 let zoom=1,panX=0,panY=0,left=0,right=0,top=0,bottom=0;
 function project(z,x,y){
  zoom=z;panX=((1-z)*.5+x)*w;panY=((1-z)*.5+y)*h;
  left=-panX/z;top=-panY/z;right=left+w/z;bottom=top+h/z
 }
 function size(){
  // Fixed physical viewport even at 4x. Reproject before rasterization;
  // never allocate a 4w x 4h bitmap or stretch a low-res particle texture.
  const d=min(devicePixelRatio||1,Math.sqrt(8400000/(w*h)),4096/max(w,h));
  const width=Math.round(w*d),height=Math.round(h*d);
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  ctx.setTransform(width/w,0,0,height/h,0,0);
  unit=min(w,h);scale=min(1.8,max(.78,unit/410));ctx.lineCap='round'
 }
 function flash(x,y,t,id){
  bursts.push({x,y,t,id});if(bursts.length>6)bursts.shift()
 }
 function ripple(t,x,c,amount,span){
  if(water>=h||amount<.04)return;
  for(let i=0;i<59;i++){
   let [u,v,r,f]=dust[i],l=.01+u*u*.99,y=water+(h-water)*l;
   let dx=span*(v-.5)*(.2+l*1.7)+sin(y*.81+t*2)*scale*3,half=span*(.025+.13*r)*(.4+l);
   line(c,(.23+.21*sin(f+2.8*t))*amount,scale*(.55+l),x+dx-half,y,x+dx+half,y+.1)
  }
 }
 function bloom(x,y,r,t,id,touch){
  const kind=Math.abs(id)%8;
  const c=[gold,pink,ice,gold,pink,lilac,gold,ice][kind],c2=[pearl,gold,lilac,pink,pearl,pearl,gold,pearl][kind];
  if(t<0){
   if(t<-.76)return;
   const v=-t/.76,dy=max(unit*.12,h*.46-y),rx=x-v*unit*.07,ry=y+dy*v*v;
   for(let i=0;i<15;i++){
    const a=v+i*.015;glow(gold,x-a*unit*.07+sin(i*19)*i*.12,y+dy*a*a,(5-i*.21)*scale,1-i/15)
   }
   glow(pearl,rx,ry,12*scale,.9);return
  }
  if(t>2.84)return;
  const dt=1-exp(-2.25*t),trail=.052+.10*dt,dt0=1-exp(-2.25*max(0,t-trail));
  const willow=kind%3===0;
  glow(c,x,y,r*(.71+dt),.29*exp(-2*t));glow(pearl,x,y,r*.75,exp(-10*t));
  ripple(t,x,c,.7*clamp(1-t*.55),r*1.28);
  let n=touch?180:143;
  if((quality<1&&zoom<1.5)||bursts.length>2)n=105;
  const rays=shells[kind],gravity=willow?.175:.112;
  for(let i=0;i<n;i++){
   const [u,v,z,length,phase,shade]=rays[i],life=length*(willow?1.66:1.26);
   if(t>life)continue;
   const m=dt*r/(1-z*dt*.2),m0=dt0*r/(1-z*dt0*.2),gravityY=gravity*r;
   const px=x+m*u+t*t*r*.019,py=y+m*v+gravityY*t*t;
   const flicker=.74+.26*cos(phase+t*(14+shade*12)),a=clamp((life-t)*2.4)*flicker;
   const color=shade>.61?c2:c;
   const width=(.62+shade*.82)*scale/pow(zoom,.32);
   line(color,a*.91,width,px,py,x+m0*u+t*t*r*.019,y+m0*v+gravityY*(t-trail)**2);
   glow(color,px,py,width*3.65,a);
   if(zoom>1.25){
    // A tapered hot core and a finer fading tail become visible on close-up.
    const core=a*clamp((zoom-1.25)*.8);
    line(pearl,core*.86,width*.38,px,py,px+(m0-m)*u*.38,py+((m0-m)*v+gravityY*trail*(trail-2*t))*.38)
   }
   if(i%3===1&&t>.15&&t<1.9){
    // A cooling tail with three points on the same ballistic path, so the
    // trails never slide sideways at low refresh rates.
    for(let j=1;j<=3;j++){
     const q=max(0,t-trail*j),u0=max(0,q-trail);
     let b=1-exp(-2.25*q),d=1-exp(-2.25*u0);
     b=b*r/(1-z*b*.2);d=d*r/(1-z*d*.2);
     line(color,(.53-.144*j)*a,width*.78,
      x+u*b+q*q*r*.019,y+v*b+gravityY*q*q,x+u*d+u0*u0*r*.019,y+v*d+gravityY*u0*u0);
     if(willow&&j===3)glow(gold,x+u*d+u0*u0*r*.019,y+v*d+gravityY*u0*u0,width*2.4,a*.6)
    }
   }
   if(i%4===0&&t>.12){
    let d=max(.01,t-.16-shade*.14),b=(1-exp(-2.25*d))*r;
    glow(pearl,x+u*b/(1-z*b/r*.2),y+v*b/(1-z*b/r*.2)+d*d*gravityY,width*2.7,a*.68)
   }
  }
 }
 function lanterns(t){
  // Paper lanterns are painted at depth, most are just points of fire.
  for(let i=0;i<14;i++){
   const [u,v,z,f]=dust[i+31],phase=fract(v+t*(.027+.019*z)),a=clamp(phase*8)*clamp((1-phase)*4);
   const x=w*(.21+u*.52+phase*.12+.016*sin(t*.69+f)),y=h*(.453-.34*phase);
   const size=(.36+z*z*.96)*scale;
   if(x<left-size*15||x>right+size*15||y<top-size*15||y>bottom+size*15)continue;
   glow(gold,x,y,size*14,a*(.48+.075*sin(t*9+f)));
   ctx.save();ctx.translate(x,y);ctx.rotate(.135*sin(t*1.6+f));ctx.scale(size,size);
   ctx.globalAlpha=a*.89;ctx.fillStyle='#de4a20';
   ctx.beginPath();ctx.moveTo(-1.91,3);ctx.lineTo(-2.76,-2.2);
   ctx.quadraticCurveTo(-2.89,-4.6,0,-4.6);ctx.quadraticCurveTo(2.89,-4.6,2.76,-2.2);
   ctx.lineTo(1.91,3);ctx.closePath();ctx.fill();
   ctx.fillStyle='#ffb949';ctx.fillRect(-1.62,-2,3.24,4.5);
   ctx.fillStyle='#fff2ba';ctx.fillRect(-1.17,.11,2.34,2.39);
   if(zoom>1.3){
    ctx.fillStyle='#9f331d';ctx.fillRect(-1.84,2.67,3.68,.38);
    ctx.fillStyle='#fff1ae';ctx.fillRect(-1.91,-3.35,3.82,.22);
    ctx.fillStyle='#ff8621';ctx.fillRect(-.17,3,.34,1.48)
   }
   ctx.restore()
  }
 }
 function meteor(x,y,r,u){
  if(u<0||u>1.8)return;
  const fade=sin(Math.PI*u/1.8),q=u-.64;
  let px=x-q*r*.81,py=y+q*r*.44;
  for(let i=0;i<25;i++){
   const k=1-i/25;
   line(ice,k*k*.76*fade,scale*(.42+k*1.19),px,py,px+r*.014,py-r*.0076);
   if(i%3===0)glow(lilac,px,py,5*scale,k*.42*fade);
   px+=r*.014;py-=r*.0076
  }
  glow(pearl,x-q*r*.81,y+q*r*.44,15*scale,fade)
 }
 function blossom(x,y,rot,s,a){
  ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.scale(s,s*(.63+.32*cos(rot*2)));
  ctx.fillStyle='#9c3051';ctx.globalAlpha=a*.5;ctx.beginPath();
  ctx.moveTo(-3.6,.2);ctx.bezierCurveTo(-2,-6,5,-5,4,0);ctx.bezierCurveTo(4,5,-1,4,-3.6,.2);
  ctx.fill();ctx.translate(-.4,-1.4);ctx.fillStyle=sin(rot)>.1?'#ffc5bb':'#f18b97';ctx.globalAlpha=a;ctx.fill();
  if(zoom>1.35){
   ctx.strokeStyle='#fff7d6';ctx.lineWidth=.29;ctx.globalAlpha=a*.86;
   ctx.beginPath();ctx.moveTo(-3.4,.1);ctx.quadraticCurveTo(-1.6,-3.8,2,-2.6);ctx.stroke();
   ctx.strokeStyle='#c55a69';ctx.beginPath();ctx.moveTo(-3.1,.15);ctx.quadraticCurveTo(.3,1,2.85,-.72);ctx.stroke()
  }
  ctx.restore()
 }
 function birds(t,x,y,count,seed){
  // Two wings fold at the wrists with a small phase lag. Each bird has its
  // own glide interval, depth and upstroke, and banks toward the light.
  const r=random(seed);
  for(let i=0;i<count;i++){
   const d=r(),period=3.4+r()*2.8,sign=i%2?1:-1,phi=r()*tau;
   const u=t-i*.038;if(u<0)continue;
   const fade=clamp(u*1.6)*clamp((8-u)*.7);
   const vx=unit*(.10+.041*d),s=scale*(.45+d*.58)*(1+u*.08);
   const bx=x+vx*u-sign*i*unit*.015+sin(phi+u)*unit*.025;
   const by=y-unit*(.058*u+.008*i*sign+.035*sin(phi+u*.72)+.095*d);
   if(bx>w+30||by<-40)continue;
   const beat=u*period+phi,lift=.7+.5*sin(phi+.97*u),bend=sin(beat)*lift;
   ctx.save();ctx.translate(bx,by);ctx.rotate(-.17+.14*sin(1.38*u+phi));ctx.scale(s,s);
   ctx.globalAlpha=.92*fade;ctx.fillStyle='#644042';
   ctx.beginPath();ctx.ellipse(.4,0,3,.87,-.1,0,tau);ctx.fill();
   for(const side of [-1,1]){
    const wing=side*(9-2.3*abs(bend)),tip=sin(beat-.71)*lift*8;
    ctx.beginPath();ctx.moveTo(1,.1);
    ctx.quadraticCurveTo(wing*.5,bend*6-2,wing,tip-.9);
    ctx.quadraticCurveTo(wing*.62,tip+1,-.8,.88);ctx.fill();
    // Wing coordinates are local, outside the world-space line culler.
    ctx.globalAlpha=fade*.88;ctx.strokeStyle='#ffebc2';ctx.lineWidth=.58;
    ctx.beginPath();ctx.moveTo(wing*.52,bend*4-1.15);ctx.lineTo(wing,tip-.9);ctx.stroke()
   }
   ctx.restore()
  }
 }
 function draw(t,scene,geo,reduced){
  if(!w||!h)return;
  simple=reduced;
  // Only count sustained foreground jank, never an app switch or archive visit.
  if(last>0&&t>last&&t-last<.18&&!simple){
   const delta=t-last;
   slow=max(0,slow+(delta>.038?1:-.55));
   if(slow>22&&quality===1){quality=.74;slow=healthy=0}
   else if(quality<1){
    healthy=delta<.027?healthy+1:max(0,healthy-3);
    if(healthy>=90){quality=1;slow=healthy=0}
   }
  }
  last=t;
  ctx.resetTransform();ctx.clearRect(0,0,canvas.width,canvas.height);
  const sx=canvas.width/w,sy=canvas.height/h;
  ctx.setTransform(sx*zoom,0,0,sy*zoom,panX*sx,panY*sy);
  water=geo.water;axis=geo.x;moonY=geo.y;
  const radius=min(w*.24,h*.184),glint=scale*1.1;
  ctx.globalCompositeOperation='lighter';
  if(scene===0){
   lanterns(t);
   for(let j=0;j<3;j++){
    const period=4.83,a=(simple?[.55,1.32,3.1][j]:t+[.23,3.96,2.12][j]);
    const n=Math.floor((a+.76)/period),phase=a-n*period;
    if(phase>2.84)continue;
    const u=[.36,.69,.54][j]+sin(n*37+j)*.075;
    bloom(w*u,h*[.236,.211,.25][j],radius*[1.10,.83,.64][j],phase,(n*3+[0,1,6][j])%8,false)
   }
  }else{
   if(scene===1)meteor(w*.35,h*.21,unit*.7,t%7.8);
   glow(scene===1?ice:gold,axis,moonY,geo.radius*(2.6+.12*sin(t)),.24);
   ripple(t,axis,scene===1?pearl:gold,.68,unit*.32)
  }
  const n=quality===1?156:96;
  for(let i=0;i<n;i++){
   const [u,v,z,f,p]=dust[i],a=.52+.42*sin(f+t*(.91+z));
   if(i%3===0&&scene!==2){
    let x=u*w,y=v*h*.38;
    glow(pearl,x,y,(1.4+z*3)*scale,a*.8);
    if(a>.82&&i%9===0){
     let m=(a-.82)*glint*38;
     line(pearl,.65,.7,x-m,y,x+m,y);line(pearl,.65,.7,x,y-m*1.35,x,y+m*1.35)
    }
   }else{
    const x=fract(u+t*(.005+.006*z)+.03*sin(f+t*.49))*w;
    const y=fract(v+t*(.019+.037*z)*(scene===2||p<.26?-1:1))*h;
    glow(scene===2||p<.26?gold:pearl,x,y,(1.6+3*z*z)*scale,a*(.26+z*.52))
   }
  }
  bursts=bursts.filter(b=>t-b.t<8);
  for(const b of bursts){
   let a=t-b.t;if(a<0)continue;
   if(!scene)bloom(b.x*w,b.y*h,radius,a,b.id+2,true);
   else if(a<1.8){
    if(scene===1)meteor(b.x*w,b.y*h,unit*.8,a+.27);
    for(let j=0;j<47;j++){
     const [u,v,z,f]=dust[j],r=radius*(.5+v)*(1-exp(-a*2));
     glow(j%3||scene===2?gold:ice,b.x*w+cos(f)*r,b.y*h+sin(f)*r-z*a*42,glint*(3+u*5),(1-a/1.8)**2)
    }
   }
  }
  ctx.globalCompositeOperation='source-over';
  if(scene===1){
   for(let i=0;i<26;i++){
    const [u,v,z,f]=dust[i],x=w*fract(u+.024*t+.054*sin(f+t*.7)),y=h*fract(v+t*(.027+z*.044));
    blossom(x,y,f+t*(.84+z),(.32+z*z*1.21)*scale,.44+z*.49)
   }
   for(const b of bursts){
    const a=t-b.t;if(a<0||a>3.9)continue;
    for(let j=0;j<19;j++){
     let [u,v,z,f]=dust[j],r=radius*(.51+v)*(1-exp(-a*2));
     blossom(b.x*w+cos(f)*r+a*a*6,b.y*h+sin(f)*r+24*a*a,u+a*z*5,scale*(.6+z),clamp(2-a*.52))
    }
   }
  }
  if(scene===2){
   birds((t+1.34)%6.6,w*.13,h*.442,9,17);
   for(const b of bursts)birds(t-b.t,w*b.x,h*b.y,7,b.id+10)
  }
  ctx.globalAlpha=1
 }
 return {draw,flash,project,clear(){bursts=[];slow=last=healthy=0;quality=1},
  resize(width,height){w=width;h=height;if(w&&h){size();project(1,0,0)}},
  suspend(){last=0;canvas.width=canvas.height=1}
 }
};
