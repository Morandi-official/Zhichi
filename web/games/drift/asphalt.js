// Surface treatment. Every mark is measured in road space, not in screen
// pixels. Reusing the bend samples used for the kerbs keeps the perspective
// locked even in a drift. Only the nearest metres get the fine details.
import {rand,clamp} from './race.js'
import {grad,poly,line} from './paint.js'
const {floor}=Math
const macadam=[
 ['#ed8c89','#723857','#412c4a','#241d37'],
 ['#f3d7ca','#85859b','#555c72','#3e455f'],
 ['#a787eb','#473977','#242449','#141632'],
 ['#ffb76b','#a76244','#663f40','#3b2835'],
 ['#95dedf','#536c99','#344166','#253356'],
 ['#89e7ec','#598db1','#2d5974','#243b56']
]
const ice=['#c1fcff','#7fc7ef','#568dbd','#365f93']
const cave=['#263664','#1e264d','#141f40','#14132e']
const gallery=['#3fcfe5','#226f97','#103457','#121c3d']
const cast=['#ff8a60','#ffe2e4','#cb70ff','#ffa657','#6effee','#82fffa']
export function surfaceInk(g,id,inside=false){
 const c=inside?(id===5?gallery:cave):macadam[id]
 return grad(g,252,420,...c)
}

// Flecks of aggregate, rubber dust and occasional broken glints. Two paths
// for the whole foreground, with detail falling away before the horizon.
function aggregate(g,points,seed){
 for(let pass=0;pass<2;pass++){
   g.beginPath()
   for(let i=1;i<points.length;i++){
     const a=points[i]
     if(a.z>36)break
     const b=points[i+1],n=32*floor(a.at/2)+512*pass
     for(let j=0;j<10;j++){
       const u=rand(seed,n+3*j),v=rand(seed,n+3*j+1),w=rand(seed,n+3*j+2)
       const z=(u*2-1)*.965
       const x=a.x+(b.x-a.x)*v+z*(a.w+(b.w-a.w)*v)
       const y=a.y+(b.y-a.y)*v
       const k=(a.k+(b.k-a.k)*v)*(.85+w*w*3.6)
       g.moveTo(x-k,y);g.lineTo(x+k*.8,y-k*.52)
       g.lineTo(x+k*1.6,y+k*.16);g.lineTo(x,y+.59*k)
     }
   }
   g.fillStyle=pass?'#f6efff21':'#07082a36';g.fill()
 }
}

// The lane markings remain over the top of the reflections, including in
// tunnels. The horizon glow follows visibility, without hiding the next gate.
export function sheen(g,id,points,ribbon,low,seed){
 const night=id===2,snow=id===4,sea=id===5
 if(snow)ribbon(grad(g,250,434,...ice),-.987,.987,b=>b.ice)
 if(low){
   if(night||sea)for(const s of [-1,1])
     ribbon(night&&s<0?'#ff51ad22':'#3cdeff24',.6*s,.91*s)
   return
 }
 // Staggered scuffs at the tyres' contact lines. Thin infill separates
 // rubber from the specular sheen. The strips join continuously on corners.
 const tint=cast[id]
 const glitter=grad(g,270,386,tint+'38',tint+'19',tint+'03')
 for(const s of [-1,1]){
   ribbon('#110c2a20',.114*s,.219*s)
   ribbon('#0c10251a',.544*s,.63*s)
   ribbon('#17113215',.71*s,.803*s)
   ribbon(glitter,.22*s,.286*s)
   ribbon(glitter,.805*s,.95*s)
   ribbon('#fff9e31b',.90*s,.918*s,b=>b.rumble&&b.z<74)
   ribbon('#0809294a',.931*s,.992*s)
 }
 // Repeat every other bay of the covered aqueduct rather than changing
 // colour between adjoining facets. Rain reflects the neon on each side.
 if(night||sea||snow){
   for(const s of [-1,1]){
     const c=night?(s<0?'#ff4eac':'#37efff'):snow?'#bbf9ff':'#50feff'
     const lit=b=>night||b.inside||b.ice
     ribbon(grad(g,271,400,c+'54',c+'21',c+'09'),.42*s,.912*s,lit)
     ribbon(c+'26',.647*s,.78*s,b=>lit(b)&&b.stripe)
     ribbon(c+'33',.81*s,.84*s,b=>lit(b)&&b.stripe)
   }
 }
 aggregate(g,points,seed)
 const opacity=g.globalAlpha
 // A short run of deterministically painted roadside details. The shape of
 // the car's lane remains clean even in the more elaborate scenes.
 for(let i=1;i<points.length;i++){
   const a=points[i]
   if(a.z>54)break
   if(a.at%4!==0)continue
   if(a.z>38)g.globalAlpha=opacity*(54-a.z)/16
   const n=floor(a.at/4),k=a.k
   const side=n&1?1:-1,ox=a.x+a.w*side*.76,y=a.y
   const q=rand(seed,n)
   if(a.ice){
     // Long, faceted ice fractures, with light catching the broken lip.
     const x=ox+side*k*(q*47-24)
     g.save();g.translate(x,y);g.scale(k*side*(.51+q*.55),k*(n%3?.71:-.95))
     poly(g,'#8eecff40',45,-18,13,-11,-32,7,-114,9,-99,14,-181,33,-133,12,-48,2)
     line(g,'#c4fffcaa',1.8,52,-19,16,-14,-38,6,-123,10,-99,14,-175,32)
     line(g,'#bff9ff77',1.1,-32,6,-72,2,-119,-12,-158,-15)
     g.restore()
   }else if(night||a.inside){
     const c=night?(side<0?'#ff60ba':'#47dcff'):sea?'#62fbff':'#92c2ff'
     // Tapered, fragmented pools of light in the worn surface.
     const x=ox+side*k*(q*36-39)
     g.save();g.translate(x,y);g.scale(k*side*(.65+q*.63),k*(.69+q*.7))
     poly(g,c+'22',6,-31,51,-21,31,-9,53,-4,13,15,-39,11,-2,-1,-44,-7)
     g.beginPath()
     for(let j=0;j<8;j++){
       const u=rand(seed+71*n,j)*61-31,h=(j-4)*4,r=9+16*rand(seed*n,j)
       g.moveTo(u-r,h);g.lineTo(u+2*r,h+2);g.lineTo(u,h+3)
     }
     g.fillStyle=c+'75';g.fill()
     g.restore()
   }else if(a.outside&&id===1){
     // Petals collected at the shoulder, a few scattered inwards.
     g.beginPath()
     for(let j=0;j<9;j++){
       const x=ox+k*side*(rand(seed+91*n,j)*157-36)
       const h=y+32*k*(rand(seed+n,j)-.5),r=k*(3+j%5)
       g.moveTo(x-r,h)
       g.quadraticCurveTo(x,h-r,x+r*1.45,h)
       g.quadraticCurveTo(x+.3*r,h+r*.65,x-r,h)
     }
     g.fillStyle=n%3?'#ffe1eacc':'#ff9abac9';g.fill()
   }else if(a.outside&&(id===3||sea||id===0)){
     // Wind-blown sand. The free edge breaks in small overlapping facets.
     const x=a.x+side*a.w*(1.161+q*.119)
     g.save();g.translate(x,y);g.scale(k*side*(.65+q*.56),k*(.45+q))
     poly(g,id===3?'#ffcb8878':'#ffe2a55c',0,0,144,-15,81,-4,168,3,104,7,0,5)
     poly(g,'#67233838',0,11,61,7,117,18,41,11)
     if(id===3){
       const w=17+q*11
       g.translate(35+q*69,7)
       poly(g,'#89373470',-w,0,w,2,1.8*w,7,-1,6)
       poly(g,'#a84432',-w,0,-.23*w,-.57*w,w,-.23*w,.73*w,.13*w)
       poly(g,'#ffdc98',-w,0,-.23*w,-.57*w,.75*w,-.29*w,0,-.25*w)
     }
     g.restore()
   }
 }
 g.globalAlpha=opacity
}

// Short roadside barriers and bolt-on side reflectors. Keep a transparent
// gap between the guard beam and its base so the verge still reads.
export function safetyRail(g,id,points,ribbon,cross){
 const sea=id===5,night=id===2,snow=id===4
 const metal=snow?'#7ca1cf':night?'#493f78':sea?'#27749b':id===3?'#a44239':'#81415c'
 const full=night||snow
 for(const s of [-1,1]){
   const on=full?null:b=>b.inside||cross(b)
   const glow=sea?'#66fffd':snow?'#95faff':night?(s<0?'#ff70bd':'#48faff'):'#ffb673'
   const x=s*1.084
   ribbon(metal,x,x,on,7,25)
   ribbon(glow,x,x,on,21,24)
   ribbon('#03052675',x,x,on,28,34)
   ribbon(glow+'99',x,x,b=>(full||b.inside||cross(b))&&b.rumble,30,34)
   for(let i=1;i<points.length;i++){
     const b=points[i]
     if(b.z>68)break
     if(b.at%8!==0||(!full&&!b.inside&&!cross(b)))continue
     const k=b.k,u=b.x+x*b.w,v=b.y
     if(u< -20||u>1300||u<b.lo||u>b.hi)continue
     g.fillStyle='#151432'
     g.fillRect(u-6*k,v-48*k,12*k,45*k)
     g.fillStyle=glow
     g.fillRect(u-4*k,v-47*k,8*k,15*k)
     g.fillStyle='#fff5f1'
     g.fillRect(u-4*k,v-47*k,8*k,4*k)
   }
 }
}

// Shadows and dressing are anchored to the actual tower and verge object
// positions (16 m). Paint them after the road markings and under the rails.
export function verge(g,id,points,seed,ribbon){
 const city=id===2,snow=id===4,coast=id===0||id===5
 const palette=[
   ['#58224e','#be5370','#ff9d8e'],
   ['#53894d','#9fce52','#ffe69b'],
   ['#272648','#373963','#66618a'],
   ['#993538','#e9653f','#ffce7c'],
   ['#77acda','#cadcf9','#f9ffff'],
   ['#087e75','#5bb45e','#d2ed87']
 ][id]
 if(city){
   for(const s of [-1,1]){
     ribbon('#130d3c85',s*1.16,s*1.47,b=>b.outside)
     ribbon('#66669f',s*1.185,s*1.207,b=>b.outside)
     ribbon('#3a365fcc',s*1.14,s*1.945,b=>b.outside&&b.stripe)
     ribbon(s<0?'#f571e7a0':'#68e8ffa0',s*1.856,s*1.881,b=>b.outside&&b.stripe)
   }
 }
 for(let i=1;i<points.length;i++){
   const b=points[i]
   if(b.z>78)break
   if(b.at%16!==0||b.inside)continue
   const n=b.at/16
   if(!b.outside){
     if(n%8!==0)continue
     // The overhead beam throws a diagonal band across the full deck.
     const a=points[i-1]
     poly(g,'#260f363f',b.x-b.w*1.08,b.y,b.x+b.w*1.08,b.y,
          a.x+a.w*1.08,a.y,a.x-a.w*1.08,a.y)
     poly(g,'#1d102c31',b.x+b.w*.68,b.y,b.x+b.w*.95,b.y,
          a.x+a.w*.72,a.y,a.x+a.w*.45,a.y)
     continue
   }
   for(const v of [-1,1]){
     const a=rand(seed,783+n*5+v)
     const sx=b.x+v*b.w*(1.33+.43*a),sy=b.y
     if(sx< -375*b.k||sx>1280+375*b.k||sx<b.lo||sx>b.hi)continue
     const r=b.k*(.91+a*.77)
     g.save();g.translate(sx,sy);g.scale(r,r)
     if(city){
       if(n%2===0){
         const c=(n/2+(v>0?1:0))%2?'#ff3aaf':'#53ecff'
         poly(g,c+'38',-15,-1,13,2,100*v-17,49,95*v+20,56,60*v,12)
         poly(g,c+'67',-10,-2,5,0,83*v,44,67*v,42)
       }
     }else if(snow){
       poly(g,'#4564b13c',-35,2,-111,14,-91,13,-136,27,-118,23,-181,35,-161,27,-215,31,-122,12,-148,13,-24,-3)
       poly(g,palette[1],-132,11,-77,-1,-35,5,48,-5,102,3,128,12,40,7,-16,19)
       poly(g,palette[2],-111,9,-67,-3,-24,2,47,-7,103,2,54,-1,6,9,-19,9)
     }else if(coast&&(n+v)%3!==0){
       // Long palm shadows have several separated fronds.
       g.save()
       if(v<0)g.scale(.33,.78)
       g.beginPath()
       g.moveTo(4,1);g.lineTo(-98,17);g.lineTo(-201,25);g.lineTo(-92,9);g.lineTo(-3,-2)
       for(let j=-3;j<=3;j++){
         const dx=-111+19*j,dy=9*j
         g.moveTo(-168,21);g.quadraticCurveTo(-237,dy+11,-195+dx,dy+28)
         g.quadraticCurveTo(-232,dy+24,-168,24)
       }
       g.fillStyle=id===0?'#220d3764':'#13516b47';g.fill();g.restore()
     }else if(id===1){
       // Soft bunches of dappled shade next to the flowering trees.
       g.beginPath()
       for(let j=0;j<10;j++){
         const x=rand(seed+41*n,j)*169-206,y=rand(seed+21*n,j)*36-9
         g.moveTo(x+36,y);g.ellipse(x,y,35,8,-.09,0,6.284)
       }
       g.fillStyle='#39255635';g.fill()
     }
     if(!city&&!snow){
       // Short, staggered flecks of rock or grass on each verge.
       for(let j=0;j<3;j++){
         const x=rand(seed+n,j+v)*177-77,h=12+rand(seed+n,11+j)*11
         poly(g,palette[j],x-20,h,x-10,h-4,x+9,h-5,x+38,h+1,x-11,h+3)
       }
     }
     g.restore()
   }
 }
}

// Paint the start box and the timing stripe directly on the deck. Sampling
// each row in world space keeps the finish aligned with the scoring line.
export function timingLine(g,point,d,length,low){
 const start=d<19
 if(!start&&length-d>76)return
 const z=start?10-d:length-d
 if(z< -8)return
 const a=point(z-.88),b=point(z),c=point(z+.88)
 const width=.95
 poly(g,'#10172d',a.x-width*a.w,a.y,a.x+width*a.w,a.y,c.x+width*c.w,c.y,c.x-width*c.w,c.y)
 const count=low?16:24
 g.fillStyle=start?'#e4f4ffdc':'#fff3d7'
 g.beginPath()
 for(let j=0;j<count;j++){
   const front=j%2?a:b,back=j%2?b:c
   const u=(2*j/count-1)*width,v=(2*(j+1)/count-1)*width
   g.moveTo(front.x+u*front.w,front.y);g.lineTo(front.x+v*front.w,front.y)
   g.lineTo(back.x+v*back.w,back.y);g.lineTo(back.x+u*back.w,back.y)
   g.closePath()
 }
 g.fill()
 for(const edge of [a,c])line(g,'#fff2d4',3*edge.k,edge.x-width*edge.w,edge.y,edge.x+width*edge.w,edge.y)
}

// Recessed glass bays. Both skins are projected from the same clipped
// tunnel edges as the wall, including at a portal on the inside of a bend.
export function panels(g,id,points){
 const sea=id===5,frost=id===4
 for(const side of [-1,1]){
   const c=sea?'#bffeff':frost?'#c5ecff':side<0?'#ff82e6':'#72ddff'
   const x=b=>clamp(b.x+b.w*1.178*side,b.lo,b.hi)
   for(let j=0;j<2;j++){
     g.beginPath()
     for(let i=1;i<points.length;i++){
       const a=points[i]
       if(a.z>72)break
       if(!a.inside||a.at%8!==0)continue
       const b=points[i+2]
       if(!b.inside)continue
       const u=x(a),v=x(b)
       if((v-u)*side>=-1)continue
       if(j===0){
         g.moveTo(u,a.y-300*a.k)
         g.lineTo(u,a.y-176*a.k)
         g.lineTo(v,b.y-121*b.k)
         g.lineTo(v,b.y-311*b.k)
       }else{
         const w=.71*u+.29*v
         g.moveTo(u,a.y-177*a.k)
         g.lineTo(w,a.y-150*a.k)
         g.lineTo(v,b.y-310*b.k)
         g.lineTo(.78*v+.22*u,b.y-309*b.k)
         if(!sea){
           g.moveTo(u,a.y-300*a.k)
           g.lineTo(v,b.y-311*b.k)
           g.lineTo(v,b.y-305*b.k)
           g.lineTo(u,a.y-294*a.k)
         }
       }
     }
     g.fillStyle=j?c+(sea?'17':frost?'39':'2a'):sea?'#0049791a':'#0a124468'
     g.fill()
   }
 }
}
