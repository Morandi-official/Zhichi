// The beam feet and painted approach track the same lane-space capture
// bounds as the race. No screen-space registration even in a banked turn.
import {poly,line,ellipse,grad,light,bolt,arrow} from './paint.js'
import {R} from './sky.js'

const charge=['#24eaff','#e0ffff','#0085b8','#113761']
const thrust=['#ffac36','#fff9c2','#f05c16','#702947']
const {min,max,sin}=Math
const beam=.37*R
const outline=[-beam,1,-beam,-218,-beam+57,-289,beam-57,-289,beam,-218,beam,1]

function approach(g,point,z,lane,[tint,white,body],low){
 // Clip the near end before projecting. Each marking grows past the
 // camera as it disappears, rather than flipping over the horizon.
 const at=(dz,x)=>{
   const b=point(max(-6,z+dz))
   return [b.x+b.w*(lane+x),b.y]
 }
 poly(g,tint+'33',...at(-14,-.37),...at(0,-.37),...at(0,.37),...at(-14,.37))
 for(const k of [-1,1]){
   poly(g,tint+'cd',...at(-15,k*.37),...at(-15,k*.35),...at(0,k*.35),...at(0,k*.37))
 }
 poly(g,body,...at(-.8,-.37),...at(-.8,.37),...at(.56,.37),...at(.56,-.37))
 poly(g,white,...at(-.26,-.37),...at(-.26,.37),...at(.06,.37),...at(.06,-.37))
 if(!low)for(const d of [-13,-9,-5]){
   if(z+d<-8)continue
   poly(g,tint+'dd',...at(d,-.225),...at(d+1.6,0),...at(d,.225),...at(d+1,.225),...at(d+2.65,0),...at(d+1,-.225))
 }
}
function crest(g,electric,[tint,white,body,dark],large,scale){
 g.save();g.translate(0,-294)
 if(large)light(g,0,0,167,tint+'85')
 // Keep the glyph clear at distance. The crown also marks the portal
 // when the camera cannot yet see where the light columns meet the road.
 g.scale(scale,scale)
 const shield=[-88,0,-49,-71,49,-71,88,0,49,71,-49,71]
 poly(g,dark,...shield)
 line(g,white,7,...shield,-88,0)
 if(large){
   poly(g,grad(g,-66,132,body,dark),-77,0,-44,-63,44,-63,77,0,44,63,-44,63)
   poly(g,'#ffffff25',-77,0,-44,-63,44,-63,60,-33,-68,17)
   line(g,tint,4,-70,12,-41,59,41,59,70,12)
 }
 if(electric)bolt(g,0,-4,2.47,'#f7ffff')
 else{
   g.rotate(-Math.PI/2)
   arrow(g,-17,0,1.9,tint)
   arrow(g,19,0,1.9,'#ffffea')
 }
 g.restore()
}
export function fork(g,m,point,z,t,low,reserved,left=0,right=1280){
 const b=point(z),large=!low&&b.k>.24
 const opacity=min(1,(z+9)/9,(232-z)/26)
 const scale=1+.23*max(0,min(1,(.44-b.k)*3.2))
 for(const side of [-1,1]){
   const electric=m.cyan===side,lane=side*.52
   const colors=electric?charge:thrust,[tint,white,body,dark]=colors
   g.save();g.globalAlpha*=opacity
   if(z<93&&z>-5)approach(g,point,z,lane,colors,low)
   g.translate(b.x+b.w*lane,b.y);g.scale(b.k,b.k);g.lineJoin='bevel'
   if(large){
     poly(g,grad(g,-289,290,tint+'76',tint+'06',tint+'24'),...outline)
     line(g,tint+'4a',49,...outline)
     // A narrow rear rib, following the same road-centre projection.
     const rear=point(z+1.8)
     g.save();g.translate((rear.x-b.x+(rear.w-b.w)*lane)/b.k,(rear.y-b.y)/b.k)
     g.scale(rear.k/b.k,rear.k/b.k);line(g,body+'a0',17,...outline);g.restore()
   }
   line(g,dark,large?24:34,...outline)
   line(g,tint,large?17:24,...outline)
   line(g,white,large?6:9,...outline)
   if(large)for(const sign of [-1,1]){
     const x=beam*sign
     ellipse(g,x,0,36,6,tint+'cb')
     light(g,x,-4,59,tint+'be')
     line(g,white,9,x,-25,x,-53)
     const h=-116+sin(t*4)*12
     for(let j=0;j<2;j++){
       const y=h-j*28
       poly(g,white,x-15,y,x,y-17,x+15,y,x+15,y+9,x,y-8,x-15,y+9)
     }
   }
   crest(g,electric,colors,large,scale)
   const x=b.x+b.w*lane
   if(opacity>.5&&x>=left&&x<=right)reserved.push({x,y:b.y-294*b.k,w:92*scale*b.k,h:75*scale*b.k})
   g.restore()
 }
}

// Draw behind the chassis; a subdued ribbon remains in reduced motion mode.
export function starTrail(g,p,t,lift,quiet,simple){
 g.save();g.translate(0,-lift)
 g.globalAlpha*=min(1,p.star*3)
 for(const s of [-1,1]){
   const x=111*s,end=x+61*s-p.dx*57
   poly(g,'#ffc34773',x-s*29,-47,x+s*11,-39,end+s*57,142,end-s*24,130)
   poly(g,'#fff8b8cc',x-s*4,-38,x+s*8,-32,end,144)
   if(simple)continue
   light(g,x,-10,79,'#ffdd6596')
   if(quiet)continue
   for(let i=0;i<6;i++){
     const f=(t*1.2+i/6+(s+1)*.13)%1
     const cx=x+s*(22+(i*17)%49)+f*(end-x),cy=f*175-85
     const r=sin(f*Math.PI)*(i%2?7:13)
     poly(g,i%2?'#ffcc56':'#fffed7',cx,cy-r*1.5,cx+r*.26,cy-r*.25,cx+r,cy,cx+r*.26,cy+r*.25,
       cx,cy+r*1.5,cx-r*.26,cy+r*.25,cx-r,cy,cx-r*.26,cy-r*.25)
   }
 }
 g.restore()
}
