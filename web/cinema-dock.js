import {read,store} from './platform.js';

const clamp=(v,a,b)=>Math.min(Math.max(a,b),Math.max(a,v));
const ratio=(v,lo,hi)=>hi<=lo?0:clamp((v-lo)/(hi-lo),0,1);
const side=e=>e==='left'||e==='right'?e:'';

// Store only the user's preferred position. Moving the call preview, opening
// a wide menu or rotating the phone must not overwrite it.
export class CinemaDock {
 constructor(el,layout){
  this.el=el;this.layout=layout;
  const pos=read('cinemaDock');
  this.pos=Number.isFinite(pos?.x)&&Number.isFinite(pos?.y)?
   {x:clamp(pos.x,0,1),y:clamp(pos.y,0,1),edge:side(pos.edge)}:{x:0,y:1,edge:''};
  this.badge=el.querySelector('.bt-badge');
  const b=this.badge;
  b.addEventListener('contextmenu',e=>e.preventDefault());
  // Some WebViews drop click just after a swipe. Activate a stationary press
  // directly on release. Filter the synthesized click (which could otherwise
  // reach a newly opened end/share button) until the next physical press.
  el.addEventListener('pointerdown',e=>{if(e.isPrimary)this.blockUntil=0},true);
  el.addEventListener('click',e=>{
   if(e.detail&&performance.now()<this.blockUntil){
    e.preventDefault();e.stopPropagation()
   }
  },true);
  b.onpointerdown=e=>{
   if(this.drag||!e.isPrimary||e.button!==0)return;
   const r=el.getBoundingClientRect();
   this.drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,
    grab:e.clientX-r.left,top:e.clientY-r.top,width:r.width,edge:this.pos.edge};
   b.setPointerCapture(e.pointerId)
  };
  b.onpointermove=e=>this.move(e);
  b.onpointerup=e=>this.finish(e);
  b.onpointercancel=b.onlostpointercapture=e=>{if(e.pointerId===this.drag?.id)this.cancel()};
  this.resize()
 }
 resize(){
  if(this.drag)this.cancel();
  const css=getComputedStyle(this.el);
  const inset=k=>Math.max(0,parseFloat(css.getPropertyValue('--bt-'+k))||0,Number(window.duoSafeInsets?.[k])||0);
  const a=this.safe={left:inset('left'),right:inset('right'),top:inset('top'),bottom:inset('bottom')};
  this.el.style.setProperty('--bt-width',Math.max(40,innerWidth-a.left-a.right-26)+'px');
  this.el.style.setProperty('--bt-height',Math.max(48,innerHeight-a.top-a.bottom-26)+'px');
  this.edge(this.pos.edge)
 }
 edge(value){
  if(value)this.el.dataset.edge=value;
  else delete this.el.dataset.edge;
  this.badge.title=value?'点按展开，也可以向屏内拖出':'点按打开菜单，拖向左右边缘可收起';
  this.layout()
 }
 save(x,y,edge){
  this.pos={x,y,edge};store('cinemaDock',this.pos);this.edge(edge)
 }
 fold(){
  const left=this.pos.x<.5;
  this.save(left?0:1,this.pos.y,left?'left':'right')
 }
 tap(){
  if(this.drag)return false;
  if(!this.pos.edge)return true;
  this.save(this.pos.edge==='left'?0:1,this.pos.y,'');return false
 }
 move(e){
  const d=this.drag;
  if(!d||d.id!==e.pointerId)return;
  const dx=e.clientX-d.startX,dy=e.clientY-d.startY;
  if(!d.moved&&dx*dx+dy*dy<36)return;
  d.moved=true;d.x=e.clientX;d.y=e.clientY;
  if(d.edge&&(d.edge==='left'?dx:-dx)>16){
   d.edge='';this.edge('')
  }
  this.layout()
 }
 cancel(){
  this.drag=null;this.blockUntil=performance.now()+650;
  delete this.el.dataset.snap;
  this.edge(this.pos.edge)
 }
 finish(e){
  if(this.drag?.id!==e.pointerId)return;
  this.move(e);
  const moved=this.drag.moved;
  this.blockUntil=performance.now()+650;
  if(moved){
   const {x,y,left,right,top,bottom,snap}=this.bounds();
   this.save(snap?Number(snap==='right'):ratio(x,left,right),ratio(y,top,bottom),snap)
  }
  this.drag=null;delete this.el.dataset.snap;
  if(!moved)this.badge.click()
 }
 bounds(){
  // Measure in viewport CSS pixels, including any tablet zoom on the children.
  const {width:w,height:h}=this.el.getBoundingClientRect(),s=this.safe;
  const d=this.drag,pos=this.pos;
  const folded=!!this.el.dataset.edge,margin=folded?6:14;
  const left=s.left+margin,right=innerWidth-s.right-margin-w;
  const top=s.top+12,bottom=innerHeight-s.bottom-14-h;
  let x=left+pos.x*(right-left),y=top+pos.y*(bottom-top),snap='';
  if(d?.moved){
   // Keep the same end of a right-side tab under the finger as it unfolds.
   x=d.x-d.grab-(pos.edge==='right'?w-d.width:0);
   y=d.y-d.top;
   snap=d.edge||(x<=s.left+9?'left':x+w>=innerWidth-s.right-9?'right':'');
   if(d.edge)x=d.edge==='left'?left:right
  }
  return {x:clamp(x,left,right),y:clamp(y,top,bottom),w,h,left,right,top,bottom,snap}
 }
 place(mini){
  const {w,h,left,right,top,bottom,snap,...p}=this.bounds();
  let {x,y}=p;
  if(snap!== (this.el.dataset.snap||'')){
   if(snap)this.el.dataset.snap=snap;
   else delete this.el.dataset.snap
  }
  if(mini&&!this.drag?.moved){
   const fits=([u,v])=>u>=left&&u<=right&&v>=top&&v<=bottom&&
    (u+w<=mini.left-6||u>=mini.right+6||v+h<=mini.top-6||v>=mini.bottom+6);
   if(!fits([x,y])){
    const choices=[[x,mini.top-h-7],[x,mini.bottom+7]];
    if(!this.pos.edge)choices.push([mini.left-w-7,y],[mini.right+7,y]);
    const dist=([u,v])=>(x-u)**2+(y-v)**2;
    const best=choices.filter(fits).sort((a,b)=>dist(a)-dist(b))[0];
    if(best)[x,y]=best
   }
  }
  // No motion transition: native Glass must see the same rectangle as WebView
  // on every frame, including immediately after a menu/handle size change.
  const transform='translate3d('+x+'px,'+y+'px,0)';
  if(this.transform!==transform){this.transform=transform;this.el.style.transform=transform}
  return {left:x,top:y,right:x+w,bottom:y+h,width:w,height:h}
 }
}
