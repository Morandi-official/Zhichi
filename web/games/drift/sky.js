import {distance,shoreline,reef,land} from './vista.js'
import {rand,TAU,clamp,conditions,bridge,tunnel} from './race.js'
import {rect,line,poly,dot,ellipse,grad,light,text,surface} from './paint.js'
const {abs,cos,sin,round,floor}=Math
export const H=249,Y=579,R=438
const signColors=['#44fbff','#ffb251','#fc56c7','#e8ccff']
function wheel(g,move,t){
   const neon=signColors,cx=305-move*.73,cy=169
   for(const s of [-1,1]){
     line(g,'#201843',11,cx,cy,cx+41*s,H)
     line(g,'#8d6ebd',2,cx,cy,cx+41*s,H)
   }
   light(g,cx,cy,109,'#8222e993')
   for(let j=0;j<2;j++){
     g.strokeStyle=j?'#f888f3':'#864de7';g.lineWidth=j?3:6;g.beginPath();g.arc(cx,cy,87-j*7,0,TAU);g.stroke()
   }
   for(let k=0;k<18;k++){
     const a=k*TAU/18+t*.126,x=cx+86*cos(a),y=cy+86*sin(a)
     line(g,'#e872ee85',2,cx,cy,x,y)
     const b=a+TAU/36
     line(g,neon[k%4],1.6,x,y,cx+67*cos(b),cy+67*sin(b),cx+86*cos(a+TAU/18),cy+86*sin(a+TAU/18))
     dot(g,cx+69*cos(b),cy+69*sin(b),1.7,'#fffaff')
     rect(g,x-6,y-4,12,10,'#21163a',3);rect(g,x-4,y-2,8,5,neon[k%4])
   }
   dot(g,cx,cy,13,'#0d0f2f');dot(g,cx,cy,11,'#7feaff')
   dot(g,cx,cy,7,'#7b48a4');dot(g,cx,cy,5,'#fffbdd')
   light(g,cx,cy,39,'#7feaffbd')
}
function rocks(g,x,y,w,h,c,side,lit){
 poly(g,c,x-w*.63,y,x-w*.53,y-h*.27,x-w*.32,y-h*.42,x-w*.29,y-h*.88,
   x-w*.21,y-h*.92,x-w*.16,y-h,x+w*.27,y-h,x+w*.33,y-h*.82,
   x+w*.39,y-h*.79,x+w*.42,y-h*.39,x+w*.67,y)
 poly(g,side,x-w*.63,y,x-w*.53,y-h*.27,x-w*.32,y-h*.42,x-w*.28,y-h*.88,
   x-w*.08,y-h*.87,x-w*.1,y-h*.23,x+w*.17,y)
 poly(g,lit,x-w*.19,y-h,x+w*.27,y-h,x+w*.31,y-h*.92,x-w*.21,y-h*.95)
 for(let j=0;j<3;j++){
   const v=y-h*(.39+.12*j)
   poly(g,side,x-w*.09,v,x+w*.37,v-h*.04,x+w*.36,v+h*.015,x-w*.09,v+h*.037)
 }
}
function yacht(g,x,y,k,gold){
 g.save();g.translate(x,y);g.scale(k,k)
 line(g,gold?'#ffd3868c':'#edffffb3',3,-75,6,-16,4,47,7,57,6)
 poly(g,gold?'#401b58':'#075f7e',-50,-14,53,-14,37,3,-36,3)
 poly(g,gold?'#f1c7bb':'#f8fdf7',-50,-14,53,-14,47,-9,-46,-9)
 for(let i=0;i<7;i++)rect(g,-32+10*i,-8,5,3,gold?'#ffc47a':'#93eaf7')
 rect(g,-2,-116,4,107,'#663559')
 poly(g,'#ee4253',0,-116,25,-113,0,-107)
 poly(g,grad(g,-111,91,gold?'#ffcf84':'#ffbea2',gold?'#ff726e':'#e53939'),-5,-109,-5,-20,-49,-21,-36,-61)
 line(g,'#f9dbc095',1.8,-30,-57,-8,-28)
 line(g,'#f9dbc0bf',1.8,-37,-48,-17,-27)
 poly(g,gold?'#fff2ce':'#f6ffff',4,-103,4,-19,57,-21)
 poly(g,gold?'#f77c52':'#22a3bf',4,-59,30,-59,37,-49,4,-49)
 g.restore()
}
function balloon(g,x,y,k,warm){
 g.save();g.translate(x,y);g.scale(k,k)
 for(const side of [-1,1])line(g,'#754467',1.45,side*23,9,side*7,50)
 rect(g,-8,46,16,11,'#833f40',2);rect(g,-9,46,18,4,'#ff9a58',2)
 for(let i=0;i<5;i++){
   const r=43-8*i,a=34-4*i
   g.beginPath();g.moveTo(r,-8)
   g.bezierCurveTo(r,-65,-r,-65,-r,-8)
   g.bezierCurveTo(-r,13,-a*.4,24,-a*.28,33)
   g.lineTo(a*.28,33);g.bezierCurveTo(a*.4,24,r,13,r,-8)
   g.fillStyle=i%2?grad(g,-52,84,'#fffbed','#fff6c6','#ffcb81'):
     warm?grad(g,-54,86,'#ffae7f',i<2?'#cf335e':'#ff6959','#a72338'):grad(g,-54,86,'#e8b2ef',i<2?'#7e58b9':'#af78de','#5f2e8f')
   g.fill()
 }
 ellipse(g,-18,-32,9,4,'#fffbe588')
 line(g,'#ffcc8d',2,-6,50,6,50)
 dot(g,0,40,2.5,'#ffff95')
 light(g,0,40,12,'#ff922398')
 rect(g,-10,31,20,4,'#b04352',2)
 g.restore()
}
function jelly(g,x,y,k,t,cyan){
 g.save();g.translate(x,y);g.scale(k,k)
 const c=cyan?'#79feff':'#d7acf5'
 light(g,0,0,84,c+'52')
 for(let j=0;j<6;j++){
   const px=(j-2.5)*12
   g.strokeStyle=c+(j%2?'b0':'70');g.lineWidth=3+j%3
   g.beginPath();g.moveTo(px,0)
   g.bezierCurveTo(px+28*sin(t+j),22,px-17*cos(t+j),43,px+14*sin(t*.86+j),75+sin(j*3.7)*15);g.stroke()
 }
 g.beginPath();g.moveTo(-49,0)
 g.bezierCurveTo(-46,-67,40,-59,49,0)
 g.quadraticCurveTo(23,12,0,9)
 g.quadraticCurveTo(-22,12,-49,0)
 g.fillStyle=grad(g,-44,54,c+'e8',c+'99',c+'66');g.fill()
 ellipse(g,0,0,48,10,c+'95');ellipse(g,-12,-28,13,5,'#e6ffffa8')
 for(let i=-3;i<=3;i++){
   const y=3-abs(i)
   dot(g,i*12,y*2-3,1.7+y*.4,'#f0ffffa8')
 }
 g.strokeStyle='#edffff88';g.lineWidth=1.8;g.beginPath()
 g.moveTo(-43,-5);g.bezierCurveTo(-37,-47,34,-46,41,-6);g.stroke()
 g.restore()
}
function ocean(g,seed,h,t){
 for(let j=0;j<5;j++){
   const x=120+j*298-h*238
   const y=196+32*rand(seed,77+j),a=t*.71+j*2.7
   poly(g,'#f1fff1',x-3,H,x-1,y,x+2,y,x+4,H)
   for(let k=0;k<3;k++){
     const w=a+k*TAU/3
     poly(g,'#fffaf3',x,y,x+34*cos(w),y+34*sin(w),x+9*cos(w+.46),y+9*sin(w+.46))
   }
   dot(g,x,y,3,'#3e96ab')
 }
 for(let i=0;i<6;i++){
   const x=810+sin(.28*t+i)*166+22*i-h*136,y=110+cos(.57*t+i)*23
   const f=sin(t*4+i*3)*9
   line(g,'#2c6e9d',2.5,x-11,y-f,x-3,y-2,x,y+3,x+4,y-3,x+10,y-f)
 }
}
function deep(g,seed,t){
 for(let j=0;j<16;j++){
   const x=(j*112+43*sin(t*.5+j)),m=rand(seed,j+11)*138
   poly(g,grad(g,0,221,'#d6ffff70','#41efff00'),x,0,x+34+m,0,x-99,236,x-164,236)
 }
 const x=898+192*sin(t*.33),y=121+12*sin(t*.84),a=sin(3.13*t)
 g.save();g.translate(x,y)
 // Broad manta silhouette and trailing barb visible above the glass.
 for(const s of [-1,1]){
   g.beginPath();g.moveTo(-58,0)
   g.bezierCurveTo(-46,-21*s,-7,-11*s,39,-(38+a*18)*s)
   g.quadraticCurveTo(18,-11*s,36,0)
   g.fillStyle='#07375ed8';g.fill()
   line(g,'#63cde777',2,-43,-9*s,-4,-17*s,25,-(27+a*12)*s)
   poly(g,'#07375ed8',-39,-10*s,-48,-11*s,-64,-14*s,-54,-6*s,-34,0)
 }
 g.strokeStyle='#10395f';g.lineWidth=2;g.beginPath();g.moveTo(24,0)
 g.bezierCurveTo(109,9*a,139,-6*a,167,a*4-9);g.stroke()
 g.restore()
 for(let j=0;j<33;j++){
   const x=(rand(seed,1007+j)*1500+t*36)%1500-100,y=51+rand(seed,984+j)*145
   const k=3+12*rand(seed,235+j)
   ellipse(g,x,y,k,k*.41,'#082b58a8')
   poly(g,'#082b58a8',x-k*.7,y,x-k*1.61,y-k*.42,x-k*1.61,y+k*.42)
 }
}
// Each strip is painted just once for this course. Only a narrow strip around
// the horizon needs alpha. The near shore pans ~2x as fast as the skyline.
// No downsampling to 1280 during a high density render, no cache for thumbnails.
function strip(g,cache,key,id,seed,shift,low,y,height,draw){
 let picture=cache?.[key]
 if(cache&&!picture){
   const scale=cache.density
   const img=surface(g,1664*scale,Math.ceil(height*scale))
   const ctx=img?.getContext('2d',{alpha:key==='coast'})
   if(ctx){
     ctx.scale(scale,img.height/height);ctx.translate(192,-y)
     draw(ctx,seed,id,low)
     cache[key]=picture=img
   }
 }
 if(picture)g.drawImage(picture,-192-shift,y,1664,height)
 else{
   g.save();g.translate(-shift,0)
   draw(g,seed,id,true)
   g.restore()
 }
}
export function backdrop(g,id,seed,h,t,d,cache,low=false){
 const {cover}=conditions(id,d)
 const water=id===5&&cover>0
 const shift=clamp(h*222,-190,190)
 // Stay below a 4096px texture. A recovered quality tier should not
 // inherit the softer skyline or roadside sprites of a smaller canvas.
 const density=low?1:clamp(Math.ceil((g.canvas?.width||1280)/640)/2,1,2.375)
 if(cache&&(cache.skySeed!==seed||cache.density!==density)){
   cache.skySeed=seed;cache.density=density
   cache.sky=cache.coast=cache.reef=cache.plants=null
 }
 if(!water||cover<1){
   rect(g,0,H-1,1280,721-H,land[id])
   strip(g,cache,'sky',id,seed,shift*.46,low,0,250,distance)
   strip(g,cache,'coast',id,seed,shift,low,72,332,shoreline)
 }
 if(id===2)wheel(g,shift,t)
 if(id===1){
   balloon(g,413-shift*.91+17*sin(t*.15),140+8*sin(.92*t),.77,true)
   balloon(g,815-shift*.71+29*cos(t*.13),121+10*sin(.73*t),.46,false)
 }
 if(id===4){
   for(let j=0;j<9;j++){
     const r=2.7+sin(t*2+j*11)*2.4
     const x=rand(seed,511+j)*1340-shift*.31,y=79+71*rand(seed,931+j)
     line(g,'#d9fffe',1,x-r,y,x+r,y)
     line(g,'#d9fffe',1,x,y-r,x,y+r)
   }
 }
 if(id===5){
   if(cover<1)ocean(g,seed,h,t)
   if(cover){
     g.save();g.globalAlpha*=cover
     strip(g,cache,'reef',id,seed,shift,low,0,440,reef)
     rect(g,0,439,1280,281,'#0b284e')
     deep(g,seed,t)
     jelly(g,1051-h*291+49*cos(t*.56),243+44*sin(t*.97),.94+.1*sin(t*1.64),t*1.7,false)
     jelly(g,148-h*167+41*sin(t*.42),280+26*cos(t*.78),.61+.1*sin(t*1.87),t*1.7+1,true)
     jelly(g,200-h*169+33*cos(t*.52),248+34*sin(t*.69),.35+.07*sin(t*1.61),t*1.7+3,true)
     for(let j=0;j<38;j++){
       const x=rand(seed,813+j)*1380-42+22*sin(t*1.54+j)
       const y=450-((rand(seed,689+j)*462+t*47)%470)
       const r=1.4+3*rand(seed,924+j)
       dot(g,x,y,r,'#b6eeff42');dot(g,x-r*.26,y-r*.35,r*.36,'#dfffff9f')
     }
     g.restore()
   }
 }
 if(id===0||id===5){
   for(let k=0;k<(water?0:low?19:41);k++){
     const x=rand(seed,318+k)*1430-104-h*91
     const y=H+2+195*rand(seed,782+k)**2
     rect(g,x+sin(t*.8+k)*11,y,12+rand(seed,k)*52,1.7,id===0?'#ffb69261':'#cbfff656')
   }
   if(!water){
     yacht(g,150-h*255+21*sin(t*.22),278+sin(t*1.65)*2,.62,id===0)
     yacht(g,1180-h*212+27*sin(t*.17),259+cos(t*1.3)*1.3,.38,id===0)
   }
 }
}
function palm(g,x,y,k,flip,green,variant,detail){
 g.save();g.translate(x,y);g.scale(k*flip,k)
 const shade=green?'#184254':'#2d1940',warm=green?'#be884f':'#c65a5f'
 const turn=variant?21:-12
 for(let j=0;j<17;j++){
   const offset=u=>sin(u*.159)*11+u*turn/16
   const u=offset(j),v=offset(j+1),w=13-j*.4,h=-12*j
   poly(g,shade,u-w,h,u+w*.76,h,v+w,h-14,v-w,h-14)
   poly(g,warm,u+w*.47,h,u+w*.76,h,v+w,h-14,v+w*.24,h-14)
   poly(g,green?'#73524f':'#6c2949',u-w,h,v-w,h-14,v+w*.47,h-10,u-w*.64,h-7)
 }
 g.translate(9+turn,-192)
 const shadeTip=green?'#04615b':'#301443'
 for(let j=0;j<8;j++){
   g.save();g.scale(j%2?1:-1,1)
   const span=96+rand(variant,j)*26
   g.rotate(floor(j/2)*.59-1.01+(j%2?.17:0))
   const blade=green?(j%3?'#20b767':'#07836e'):j%3?'#6d2362':'#993262'
   // Serrated fan of leaflets hung along a quadratic rib.
   const curve=u=>u*(u-1)*163+u*22
   const cuts=detail?14:7,edge=[],spine=[]
   for(let i=0;i<=cuts;i++){
     const t=i/cuts,w=sin(t*3.14)
     edge.push(t*span,curve(t)-9*w)
     spine.push(t*span,curve(t))
   }
   for(let i=cuts-1;i>0;i--){
     const t=i/cuts,w=sin(t*3.14)
     edge.push(t*span+6,curve(t)+26*w, t*span,curve(t)+w*(7+rand(j,i)*10))
   }
   poly(g,grad(g,-43,61,blade,shadeTip),...edge)
   line(g,green?'#b0df73':'#f4737eb5',1.8,...spine)
   g.restore()
 }
 for(const u of [-8,2,12]){
   ellipse(g,u,6+u*.29,7,9,shade)
   ellipse(g,u-2,3+u*.29,4,4,warm)
 }
 g.restore()
}
function sign(g,x,y,k,dir){
  g.save();g.translate(x,y);g.scale(k*dir,k)
  rect(g,-4,-85,8,86,'#331c46')
  rect(g,-37,-136,74,71,'#1d133d',8);rect(g,-34,-133,68,65,'#ffbb59',6)
  poly(g,'#301a46',-25,-125,-2,-125,25,-100,-2,-76,-25,-76,2,-100)
  g.restore()
}

function pine(g,x,y,k,seed,detail){
 g.save();g.translate(x,y);g.scale(k,k)
 rect(g,-7,-158,14,159,'#382444')
 rect(g,-6,-148,3,142,'#825979')
 ellipse(g,-4,-3,21,6,'#cae3ff')
 for(let i=0;i<5;i++){
   const w=83-i*14,h=-25-i*43,r=rand(seed,i+12)*8
   g.save();g.translate((i-2)*2,h);g.scale(w/78,.9+r*.02)
   const ice=grad(g,-67,78,'#eeffff','#abdafd','#6492cd')
   poly(g,'#173567',-83,9,-58,-19,-60,-30,0,-81,57,-32,68,-10,84,2,50,3,55,8,23,3,34,13,8,11,1,17,-26,9,-22,13,-54,3,-51,11)
   poly(g,'#2c628c',-72,3,-39,-30,-12,-24,-16,-4,24,-17,50,1,28,-5,6,7,-8,-4,-39,1,-31,-8)
   g.beginPath();g.moveTo(-80,1)
   g.bezierCurveTo(-68,-13,-65,-24,-45,-39)
   g.quadraticCurveTo(-18,-54,0,-84)
   g.quadraticCurveTo(13,-59,39,-39)
   g.bezierCurveTo(63,-24,61,-19,77,-6)
   g.quadraticCurveTo(82,5,53,-4)
   g.quadraticCurveTo(36,4,18,-6)
   g.quadraticCurveTo(10,15,-17,-6)
   g.quadraticCurveTo(-21,4,-53,-6)
   g.quadraticCurveTo(-61,4,-80,1)
   g.closePath();g.fillStyle=ice;g.fill()
   poly(g,'#ecffff',-73,-8,-51,-35,-32,-45,0,-84,27,-51,17,-54,42,-22,8,-39,-6,-20,-6,-32,-31,-19,-26,-30)
   poly(g,'#477abe8f',36,-32,64,-12,49,-16,59,-6,18,-19,11,-33,38,-21)
   if(detail)for(let j=0;j<12;j++){
     const u=rand(i*41+seed,j)*122-60,v=-rand(i,j)*21-4
     ellipse(g,u,v,rand(i,j+7)*3+1,1.1,'#ecfcffbd')
   }
   g.restore()
 }
 g.restore()
}
function blossoms(g,x,y,k,seed,detail){
 g.save();g.translate(x,y);g.scale(k,k)
 const bark='#542f4c',rim='#bf6869'
 poly(g,bark,-28,0,-11,-21,-6,-59,-30,-133,-12,-157,6,-55,2,-25,21,0)
 poly(g,rim,0,-11,1,-59,-13,-127,-3,-118,6,-57,3,-18,11,-5)
 const pink=['#ffb6ce','#ffa4c0','#ffa4b5','#ffbfdc'][seed]
 g.lineCap='round';g.lineJoin='round'
 for(const side of [-1,1]){
   const y=-61-rand(seed,31+side)*44
   line(g,bark,12,-6,y,side*42,y-21,side*63,y-65)
   line(g,rim,2.8,-9,y-2,side*41,y-26,side*59,y-63)
   line(g,bark,6,side*44,y-28,side*81,y-36,side*94,y-67)
   line(g,bark,5,side*43,y-24,side*34,y-76)
 }
 line(g,bark,9,-12,-109,12,-163,7,-222)
 const clumps=[[-86,-139,41],[74,-121,39],[-12,-158,54],[60,-182,49],[-60,-187,49],[5,-216,53],[-102,-111,24],[109,-149,27]]
 for(const [i,[x,h,r]] of clumps.entries()){
   const m=seed*451+17*i
   g.save();g.translate(x+rand(m,192)*17-8,h+rand(m,720)*36-18)
   g.scale(r/50,r/50)
   ellipse(g,0,0,46,34,'#c84179')
   for(let j=0;j<(detail?19:9);j++){
     const angle=rand(m,j)*TAU,u=cos(angle)*42,v=sin(angle)*29-5
     const radius=13+rand(m,j+100)*12
     ellipse(g,u,v,radius,radius*.72,v>3?'#d75483':'#f67e9e')
   }
   ellipse(g,-4,-9,49,30,grad(g,-40,64,pink,'#f97aa4','#dd467e'))
   for(let j=0;j<(detail?25:11);j++){
     const angle=rand(m,j*3)*TAU,u=cos(angle)*44,v=sin(angle)*21-14
     const radius=10+rand(m,j+121)*13
     ellipse(g,u,v,radius,radius*.74,v<-19?pink:'#fc91b0')
     if(j%3)ellipse(g,u-5,v-radius*.5,radius*.76,radius*.44,v<-11?'#ffdbdd':pink)
   }
   if(detail)for(let j=0;j<53;j++){
     const angle=rand(m,j+21)*TAU,radius=rand(m,j+73)*55
     const u=cos(angle)*radius,v=sin(angle)*radius*.65-8
     if(j%7){
       ellipse(g,u,v,2+rand(m,j)*2,1.9,j%3?'#ffe1df':'#c84d7caa')
     }else{
       for(let n=0;n<5;n++)dot(g,u+3.1*sin(n*TAU/5),v+3.1*cos(n*TAU/5),2.1,'#fff3eb')
       dot(g,u,v,1.55,'#fa955a')
     }
   }
   g.restore()
 }
 for(let j=0;j<15;j++){
   const x=rand(seed,98+j)*115-54
   ellipse(g,x,rand(seed,j)*6-3,2.75,1.75,'#ffb8c9')
 }
 g.restore()
}
function cactus(g,x,y,k,side,variant,detail){
 g.save();g.translate(x,y);g.scale(k*side,k)
 g.lineCap='round';g.lineJoin='round'
 const body=variant?'#206653':'#125960'
 const lit=variant?'#abcf66':'#7ac46c'
 const spine=(x,y,w,h)=>{
   for(let i=0;i<5;i++){
     const r=w-i*w*.17
     rect(g,x-w*.5,y,r,h,[body,'#208066','#46a868','#70bc65',lit][i],r/2)
   }
   line(g,'#1f776f',1.6,x-w*.19,y+9,x-w*.19,y+h-4)
   if(detail)for(let i=12;i<h-6;i+=11){
     for(let j=-1;j<=1;j++){
       const u=x+j*w*.36,v=y+i+(j===0?4:0)
       line(g,'#ecef9dbd',1.5,u,v,u+(j||1)*3,v-3)
     }
   }
 }
 for(const s of [-1,1]){
   const h=(s<0?-69:-97)+variant*s*8,end=s*(variant?54:44)
   line(g,body,23,0,h,end*.7,h,end,h-17,end,h-26)
   line(g,'#4fa962',14,0,h-4,end*.63,h-4,end-3,h-21)
   line(g,lit,4,0,h-9,end*.63,h-9,end-6,h-21)
   spine(end,h-59,23,46)
 }
 const height=variant?176:155
 spine(0,-height,34,height)
 for(const [u,v] of [[-4,-height],[-44-variant*10,-128-variant*8]]){
   for(let i=-2;i<3;i++)ellipse(g,u+i*4,v-6+2*abs(i),5,8,i%2?'#ff7355':'#f63f3c')
   ellipse(g,u,v-2,6,4,'#ffd656')
 }
 for(let i=-2;i<3;i++)poly(g,i%2?body:'#3dad66',-9,-1,i*22,-37+abs(i)*8,15,0)
 g.restore()
}
function archway(g,b,id,index){
 g.save();g.translate(b.x,b.y);g.scale(b.k,b.k)
 const ice=id===4,sea=id===5
 const c=ice?'#c7f6ff':sea?'#69ffff':index%2?'#ff61d4':'#51edff'
 const a=[-519,0,-515,-351,-384,-488,384,-488,515,-351,519,0]
 line(g,ice?'#21496b':sea?'#06304e':'#180f3f',39,...a)
 line(g,ice?'#579cc3':sea?'#197aa3':'#413c72',26,...a)
 line(g,c,8,...a)
 for(const s of [-1,1]){
   rect(g,s*508-24,-99,48,100,'#152035')
   rect(g,s*508-16,-89,32,74,c)
   rect(g,s*365-42,-508,84,32,'#1c2741',4)
   rect(g,s*365-36,-495,73,17,'#ecffff',4)
   if(b.k>.15){
     // Recessed cable trays and inspection lights along each tunnel rib.
     line(g,'#081434aa',4,s*503,-105,s*501,-347,s*381,-472,s*209,-472)
     for(let j=0;j<3;j++){
       const y=-156-76*j
       poly(g,'#121532',s*533,y-14,s*497,y-10,s*497,y+9,s*533,y+6)
       line(g,j===1?'#f6fbff':c,4,s*506,y,s*529,y-2)
     }
     light(g,s*365,-483,66,ice?'#c7f6ff70':sea?'#65eefc70':'#e7cbff66')
     line(g,c,3,s*309,-480,s*193,-480)
     if(ice)for(let j=0;j<5;j++){
       const x=s*(248+j*20)
       poly(g,'#c8f7ffa8',x-9,-474,x+9,-474,x,-446+15*sin(j+index))
     }
   }
 }
 g.restore()
}
function tower(g,b,id,index){
 g.save();g.translate(b.x,b.y);g.scale(b.k,b.k)
 const main=id===0?'#832b5a':id===1?'#9c432f':'#833529',edge=id===0?'#ff8c83':'#ffd693'
 for(const side of [-1,1]){
   const x=493*side
   poly(g,'#321d40',x-39,0,x-27,-623,x+27,-623,x+39,0)
   poly(g,main,x-32,0,x-24,-617,x+23,-617,x+24,0)
   line(g,edge,9,x-side*22,-612,x-side*22,-4)
   line(g,edge,5,x,-532,x-side*18,-130)
   if(b.k>.12){
     poly(g,'#310f344f',x-side*21,-517,x+side*13,-518,x+side*31,-4,x-side*8,-4)
     for(let j=0;j<4;j++){
       const y=-486+124*j
       rect(g,x-27,y,54,11,'#2d163d')
       rect(g,x-28,y,56,3,edge)
       line(g,edge+'73',3,x-side*16,y+11,x+side*19,y+57,x-side*16,y+112)
     }
     rect(g,x-41,-61,82,63,'#25203c',2)
     rect(g,x-39,-56,78,6,edge)
     rect(g,x-18,-655,36,7,'#291633')
     line(g,'#291633',4,x,-611,x,-668)
     dot(g,x,-667,5.3,'#fff4ca')
   }
   dot(g,x,-618,10,'#ff6145')
   light(g,x,-619,45,'#ff8f64bf')
 }
 rect(g,-501,-570,1002,56,main)
 rect(g,-501,-566,1003,9,edge)
 if(b.k>.095){
   rect(g,-475,-555,950,30,'#3314369c')
   g.beginPath()
   for(let x=-473;x<465;x+=47){
     g.moveTo(x,-527);g.lineTo(x+23.5,-553);g.lineTo(x+47,-527)
   }
   g.lineWidth=5;g.strokeStyle=edge+'90';g.stroke()
   line(g,edge,3,-480,-522,480,-522)
   for(let v=-2;v<=2;v++){
     rect(g,v*186-24,-519,48,9,'#351e41',2)
     rect(g,v*186-19,-515,38,6,'#fff7c3')
   }
 }
 for(const s of [-1,1]){
   poly(g,main,s*483,-536,s*300,-528,s*483,-354)
   line(g,edge,6,s*471,-350,s*296,-517)
 }
 g.restore()
}
function street(g,x,y,k,s,n){
 g.save();g.translate(x,y);g.scale(k*s,k)
 const c=n%2?'#ff83d9':'#39faff'
 poly(g,'#100f32',-8,0,-8,-238,6,-238,8,0)
 poly(g,'#21173b',-7,-218,-95,-255,-95,-244,8,-194)
 line(g,c,7,2,-226,-92,-251)
 light(g,-85,-243,52,c+'ad')
 if(k>.22){
   line(g,'#292458',4,-3,-189,-39,-235)
   line(g,'#deedff',3,-91,-247,-59,-239)
   poly(g,c+'11',-90,-241,-53,-231,13,-42,-218,-42)
   rect(g,-14,-49,29,50,'#171431',4)
   for(let j=0;j<3;j++)rect(g,-12,-39+8*j,24,4,c+'b8',1)
   line(g,c+'97',2,-5,-49,-3,-212)
 }
 if(n%3===0){
   rect(g,6,-200,38,136,'#0f113a',3)
   rect(g,8,-192,33,121,c,4)
   text(g,n%2?'风':'光',24,-161,28,'#170c3d')
   text(g,'街',24,-120,28,'#170c3d')
 }
 g.restore()
}
function meadow(g,x,y,k,a){
 g.save();g.translate(x,y);g.scale(k,k)
 poly(g,'#48834f',-77,0,-92,-13,-44,-4,-53,-23,-5,-4,3,-18,18,-8,45,-29,40,-9,75,-16,72,0)
 for(let j=0;j<7;j++){
   const px=136*rand(a,7+j)-68,py=-27*rand(a,27+j)-8
   line(g,'#33683b',3,px+4,-1,px,py)
   ellipse(g,px,py,7,5,j%2?'#fff5ab':'#fff3ef')
   dot(g,px,py-1,3,'#f5954b')
 }
 g.restore()
}
function plant(g,cache,id,n,x,y,k,side){
 const variant=abs(n)%(id===1?4:2)
 function draw(g,x,y,k,s,detail){
   if(id===4)pine(g,x,y,k,variant,detail)
   else if(id===1)blossoms(g,x,y,k,variant,detail)
   else if(id===3)cactus(g,x,y,k,s,variant,detail)
   else palm(g,x,y,k,s,id===5,variant,detail)
 }
 const width=id===3?160:id===4?216:368,height=id===3?224:368
 if(cache){
   if(!cache.plants)cache.plants=[]
   let pic=cache.plants[variant]
   if(!pic){
     const scale=cache.density||1
     pic=surface(g,width*scale,height*scale)
     const ctx=pic?.getContext('2d')
     if(ctx){
       ctx.scale(scale,scale);draw(ctx,width/2,height-10,1,1,true)
       cache.plants[variant]=pic
     }else pic=null
   }
   if(pic){
     g.save();g.translate(x,y);g.scale(k*side,k)
     g.drawImage(pic,-width/2,10-height,width,height);g.restore();return
   }
 }
 draw(g,x,y,k,side,false)
}
export function objects(g,id,n,b,seed,turn,cache){
 const d=n*16,covered=tunnel(id,d)>.17,cross=bridge(id,d)>.23
 if(covered){
   if(n%2===0)archway(g,b,id,n/2)
   return
 }
 if(cross&&n%8===0)tower(g,b,id,n)
 for(const v of [-1,1]){
   const a=rand(seed,783+n*5+v),x=b.x+v*b.w*(1.33+.43*a)
   const k=b.k*(.91+a*.77),near=x>-k*285&&x<1280+k*285
   if(abs(turn)>.49&&v*turn<0&&n%4===1){
     sign(g,b.x+v*b.w*1.135,b.y,b.k*.96,-v)
   }else if(!cross&&near){
     if(id===1||id===4||id===3&&n%3!==2||(id===0||id===5)&&(n+v)%3!==0)
       ellipse(g,x,b.y,k*81,k*13,id===4?'#276ea449':'#2d143740')
     if((id===0||id===5)&&(n+v)%3!==0)plant(g,cache,id,n,x,b.y,k,v)
     else if(id===1){
       if((n+v)%3!==0)plant(g,cache,id,n+v,x,b.y,k,v)
       if(k>.19)meadow(g,x,b.y,k,n+v)
     }
     else if(id===4)plant(g,cache,id,n,x,b.y,k,v)
     else if(id===2&&n%2===0)street(g,x,b.y,k,v,n/2+(v>0?1:0))
     else if(id===3&&n%3===1)plant(g,cache,id,n,x,b.y,k,v)
     else if(id===3&&n%3===0)rocks(g,x+v*b.w*.41,b.y,k*270,k*(300+123*a),'#c85429','#813044','#ff9951')
   }
   if(n%2===0&&!cross&&id!==2&&id!==4){
     const u=b.x+v*b.w*1.135
     rect(g,u-5*b.k,b.y-51*b.k,10*b.k,51*b.k,'#1e2038')
     rect(g,u-6*b.k,b.y-52*b.k,12*b.k,21*b.k,id===2?'#4afaff':'#ffe48c')
   }
 }
}
export function weather(g,id,wind,t,fast,lightweight){
 const small=lightweight?.56:1
 if(id===2&&wind.rain>.045){
   for(let k=0;k<144*small;k++){
     const x=rand(86,k)*1450,y=((rand(363,k)+t*(.85+rand(82,k)))*800)%800-70
     line(g,wind.rain>.53?'#b6dfff69':'#b6dfff40',k%3?1:1.74,x-y*.24,y,x-y*.24-7,y+27)
   }
 }else if((id===1||id===4)&&wind.cover<.5){
   const pink=id===1
   for(let k=0;k<(pink?39:91)*small;k++){
     const x=(rand(399,k)*1480+t*(61+rand(88,k)*164))%1480-90
     const y=46+(rand(66,k)*641+t*(57+77*rand(915,k)))%641
     const r=1+rand(92,k)*3.65
     if(pink){
       g.save();g.translate(x,y);g.rotate(k+t*2);ellipse(g,0,0,r*1.91,r*.81,'#ffd6ebd9');g.restore()
     }else dot(g,x,y,r*.74,'#eeffffc4')
   }
 }else if(id===3&&abs(wind.wind)>.21){
   const v=wind.wind>0?1:-1
   rect(g,0,0,1280,720,grad(g,90,590,'#ff943300','#ffaf5722','#ff9f4421'))
   for(let j=0;j<36*small;j++){
     const x=(rand(831,j)*1570+t*776)%1570,y=120+rand(504,j)*496+24*sin(t+j)
     line(g,'#ffe4bd7a',1+j%3,v<0?1280-x:x,y,(v<0?1280-x:x)-115*v,y+5)
   }
 }
 if(fast)for(let k=0;k<28*small;k++){
   const a=rand(552,k)*TAU,p=(t*1.34+rand(58,k))%1,r=356+p*391
   const x=640+cos(a)*r,y=345+sin(a)*r*.67
   line(g,'#85ffffa8',1.42+p*2,x,y,x+cos(a)*128,y+sin(a)*91)
 }
}
