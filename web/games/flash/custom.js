// Both the editor and gameplay use a 720-high surface. Keep object
// identities intact: ice also addresses its buttons via action/pause/sound.
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const controls=l=>[l.stick,...l.buttons];
export const controlKey=(l,b)=>b===l.stick?'stick':String(b.k);

// The stick uses a comfort slider: 50 is the enlarged neutral preset.
// Button labels remain true scale percentages. Saved layouts keep ratios.
export function stickSize(value,max=160){
 const t=clamp(value,0,100)-50;
 return 100+t*(t<0?40:max-100)/50
}
export function stickLevel(percent,max=160){
 return clamp(Math.round(50+50*(percent-100)/(percent<100?40:Math.max(1,max-100))),0,100)
}
export function customPositions(l){
 const items={};
 for(const b of controls(l))
  items[controlKey(l,b)]=[b.x/l.L,b.y/720,clamp(b.r/b.baseR,.6,1.6)];
 return {v:3,items}
}

// Reserve the two app buttons (menu and chat/spectate). Their physical
// diameter is capped at 48 CSS pixels, 11.8% of height on a phone.
export function corners(l){
 const {left=0,right=0,top=0}=l.safe||{},r=43*(l.tablet?l.scale:1),y=top+9+r;
 return [{x:left+.01*l.L+r,y,r},{x:l.L-right-.01*l.L-r,y,r}]
}
function bounds(l,b){
 const {left=0,right=0,top=0,bottom=0}=l.safe||{},r=b.r+2;
 return [left+r,l.L-right-r,top+r,720-bottom-r]
}
export function moveControl(l,b,x,y){
 const [x0,x1,y0,y1]=bounds(l,b);
 b.x=clamp(x,x0,x1);b.y=clamp(y,y0,y1)
}
const reach=(l,b)=>l.ice&&b.k===16?b.r*1.16:b.r;
export function freeControl(l,b){
 const r=reach(l,b);
 return [...controls(l),...corners(l)].every(a=>a===b||Math.hypot(a.x-b.x,a.y-b.y)>=reach(l,a)+r+1)
}

// Find the closest legal centre. At an optimum the centre either sits
// on one exclusion circle, or at the intersection of two constraints.
// This also repairs a saved layout after a change of aspect ratio.
function place(l,b,x,y,others){
 const [x0,x1,y0,y1]=bounds(l,b);
 if(x0>x1||y0>y1)return false;
 const blocks=others.map(a=>({x:a.x,y:a.y,r:reach(l,a)+reach(l,b)+2}));
 let best=Infinity;
 function offer(cx,cy){
  if(cx<x0||cy<y0||cx>x1||cy>y1)return;
  const d=(x-cx)**2+(y-cy)**2;
  if(d>=best||blocks.some(a=>Math.hypot(cx-a.x,cy-a.y)<a.r-1e-5))return;
  best=d;b.x=cx;b.y=cy
 }
 offer(clamp(x,x0,x1),clamp(y,y0,y1));
 if(best<Infinity)return true;
 for(const [i,a] of blocks.entries()){
  const angle=Math.atan2(y-a.y,x-a.x);
  offer(a.x+Math.cos(angle)*a.r,a.y+Math.sin(angle)*a.r);
  for(const xx of [x0,x1]){
   const dy=Math.sqrt(a.r*a.r-(xx-a.x)**2);
   if(dy>=0){offer(xx,a.y-dy);offer(xx,a.y+dy)}
  }
  for(const yy of [y0,y1]){
   const dx=Math.sqrt(a.r*a.r-(yy-a.y)**2);
   if(dx>=0){offer(a.x-dx,yy);offer(a.x+dx,yy)}
  }
  for(let j=0;j<i;j++){
   const o=blocks[j],dx=o.x-a.x,dy=o.y-a.y,d=Math.hypot(dx,dy);
   if(!d||d>a.r+o.r||d<Math.abs(a.r-o.r))continue;
   const t=(d*d+a.r*a.r-o.r*o.r)/(2*d*d),h=Math.sqrt(Math.max(0,(a.r/d)**2-t*t));
   const cx=a.x+dx*t,cy=a.y+dy*t;
   offer(cx-dy*h,cy+dx*h);offer(cx+dy*h,cy-dx*h)
  }
 }
 return best<Infinity
}

export function scaleControl(l,b,percent){
 const old=b.r;
 b.r=b.baseR*clamp(percent/100,.6,1.6);
 if(place(l,b,b.x,b.y,[...corners(l),...controls(l).filter(a=>a!==b)]))return true;
 b.r=old;return false
}

export function applyCustom(l,custom){
 // Keep the centre reachable and the ring clear of the screen edges.
 // Allow the translucent edge to overlap the movie on narrow tablets.
 const s=l.stick;
 if(!l.tablet)s.r=Math.min(l.ice?188:186,s.r*1.6,213*(720-l.safe.top-l.safe.bottom)/720);
 s.y=Math.min(s.y,720-l.safe.bottom-s.r-10);
 const buttons=controls(l),items=custom?.v===3?custom.items:null;
 const defaults=buttons.map(b=>({x:b.x,y:b.y,r:b.r}));
 for(const b of buttons){
  b.baseR=b.r;
  const p=items?.[controlKey(l,b)];
  if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite))continue;
  b.x=clamp(p[0],0,1)*l.L;b.y=clamp(p[1],0,1)*720;b.r*=clamp(p[2],.6,1.6)
 }
 // Place larger controls first so small icons cannot block them on a
 // narrow display. Repaired positions never overwrite the stored preset.
 const placed=corners(l);
 for(const b of [...buttons].sort((a,b)=>b.r-a.r)){
  if(!place(l,b,b.x,b.y,placed)){
   b.r=b.baseR*.6;
   if(!place(l,b,b.x,b.y,placed)){
    buttons.forEach((a,i)=>Object.assign(a,defaults[i]));
    break
   }
  }
  placed.push(b)
 }
 return l
}
