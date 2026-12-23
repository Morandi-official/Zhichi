// The three clips from the local APK share one small sheet. Reuse each
// joint's affine transform instead of decoding a full-screen frame sequence.
let rig,loading;
async function load(){
 const image=new Image();
 image.src='art/beachRig.png';
 await image.decode();
 if(!image.naturalWidth)return;
 const response=await fetch('art/beachRig.json');
 if(!response.ok)throw new Error('未能载入海滩动画');
 const actors=await response.json();
 for(const actor of Object.values(actors)){
  actor.pose=actor.bones.map(()=>new Float64Array(6));
  for(const slot of actor.regions)slot.angle*=Math.PI/180
 }
 rig={image,...actors}
}

// Both actors use the same (.25,0,.75,1) ease in addition to linear and
// stepped segments. Solve the time coordinate with three Newton iterations.
function ease(t){
 let u=t;
 for(let i=0;i<3;i++)u-=(u*(.75+u*(.75-.5*u))-t)/(.75+1.5*u*(1-u));
 return u*u*(3-2*u)
}
function sample(keys,t,field,base=0){
 if(!keys||t<(keys[0].time||0))return base;
 let n=1;
 while(n<keys.length&&t>=keys[n].time)n++;
 const a=keys[n-1],v=a[field]??base;
 if(n===keys.length||a.curve==='stepped')return v;
 const b=keys[n],start=a.time||0,u=(t-start)/(b.time-start);
 return v+((b[field]??base)-v)*(a.curve?ease(u):u)
}
function pose(actor,clip,time){
 const t=time%1.3333,keys=actor.clips[clip],bones=actor.bones,world=actor.pose;
 for(let i=0;i<bones.length;i++){
  const bone=bones[i],key=keys[i],m=world[i],p=world[bone.parent];
  const x=bone.x+sample(key?.translate,t,'x'),y=bone.y+sample(key?.translate,t,'y');
  const r=(bone.angle+sample(key?.rotate,t,'angle'))*Math.PI/180;
  const sx=sample(key?.scale,t,'x',1),sy=sample(key?.scale,t,'y',1);
  const a=Math.cos(r)*sx,b=Math.sin(r)*sx,c=-Math.sin(r)*sy,d=Math.cos(r)*sy;
  if(!p){
   m[0]=a;m[1]=b;m[2]=c;m[3]=d;m[4]=x;m[5]=y;continue
  }
  m[0]=p[0]*a+p[2]*b;m[1]=p[1]*a+p[3]*b;
  m[2]=p[0]*c+p[2]*d;m[3]=p[1]*c+p[3]*d;
  m[4]=p[0]*x+p[2]*y+p[4];m[5]=p[1]*x+p[3]*y+p[5]
 }
}
function draw(c,actor,clip,time){
 pose(actor,clip,time);
 for(const slot of actor.regions){
  const [u,v,w,h]=slot.region,m=actor.pose[slot.bone];
  c.save();
  if(actor===rig.pailHero&&slot.bone===1){
   // Only the pail body is skinned. Its rim follows the head with ~99%
   // weight, the foot with ~12%. An affine shear keeps that base planted
   // without seams between triangles. Eyes and brows have their own tracks.
   const head=actor.pose[2],joint=actor.bones[2];
   const dx=head[4]-m[4]-joint.x,dy=head[5]-m[5]-joint.y;
   c.transform(1,0,-.87*dx/h,1+.87*dy/h,-w/2+.99*dx,-174.12-.99*dy)
  }else{
   // Local scene coordinates are Y-up. Mirror at the joint, not the bitmap.
   c.transform(m[0],-m[1],-m[2],m[3],m[4],-m[5]);
   c.translate(slot.x,-slot.y);c.rotate(-slot.angle);c.translate(-w/2,-h/2)
  }
  c.drawImage(rig.image,u,v,w,h,0,0,w,h);
  c.restore()
 }
}

export function mascot(view,cy,time){
 const {c,icon}=view;
 if(!rig){
  if(!loading)loading=load().catch(()=>console.warn('海滩动画暂不可用'));
  icon('pailHero',375,cy,181,219);
  return
 }
 c.save();c.translate(375,cy+64);
 draw(c,rig.pailHero,'tonzi',time/1000);
 c.restore()
}

// Walk in from one edge, watch the player for a few seconds, scuttle back.
// The route stays clear of the stage numbers and controls even at 4:3.
const visits=new WeakMap();
export function visitor(view,H,time,minY){
 if(!rig)return;
 const t=time/1000;
 let trip=visits.get(view);
 if(!trip||t<trip.last||t-trip.last>.55||t>trip.end){
  const first=!trip||t<trip.last||t-trip.last>.55;
  const start=t+(first ? .8 : 2.1)+Math.random()*(first ? .6 : 3.1);
  const travel=2.15+Math.random()*.52,wait=2.6+Math.random()*1.35;
  trip={start,travel,wait,end:start+2*travel+wait,side:Math.random()<.5?-1:1,
   inset:206+Math.random()*56,depth:.149+Math.random()*.19};
  visits.set(view,trip)
 }
 trip.last=t;
 if(t<trip.start)return;
 const {start,travel,side,inset,depth}=trip;
 const u=Math.min(1,(t-start)/travel,(trip.end-t)/travel);
 const scale=.45+(depth-.15)*.48,x=side===1?750:0;
 const y=Math.max(H*depth,minY);
 const c=view.c;
 c.save();c.translate(x+side*(76-(76+inset)*u),y+55*scale);
 c.scale(scale,scale);
 draw(c,rig.crab,u===1?'daiji':'pxie',t-start);
 c.restore()
}
