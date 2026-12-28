// The host shares an allowlisted subtree, not necessarily the entire display.
// Compute everything in guest CSS pixels. Changing framing never requests a
// different capture or draws a second copy of the decoded image.
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
export function framing(w,h,vw,vh){
 if(![w,h,vw,vh].every(v=>Number.isFinite(v)&&v>0))return null;
 const fit=Math.min(vw/w,vh/h),fill=Math.max(vw/w,vh/h);
 return {vw,vh,barX:Math.max(0,(vw-w*fit)/2),barY:Math.max(0,(vh-h*fit)/2),
  extraX:Math.max(0,w*fill-vw),extraY:Math.max(0,h*fill-vh),zoom:fill/fit}
}
export class BrowseViewport{
 constructor(owner){
  this.owner=owner;
  for(const node of [owner.image,owner.canvas]){
   node.draggable=false;
   node.oncontextmenu=e=>e.preventDefault();
   node.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||node.hidden||this.owner.surface||!this.box)return;
    this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:this.left,top:this.top,at:e.timeStamp};
    node.setPointerCapture(e.pointerId)
   };
   node.onpointermove=e=>this.move(e);
   node.onpointercancel=node.onlostpointercapture=e=>{
    if(this.drag?.id===e.pointerId)this.drag=this.tap=null
   };
   node.onpointerup=e=>{
    if(this.drag?.id!==e.pointerId)return;
    this.move(e);
    const d=this.drag,old=this.tap;this.drag=this.tap=null;
    if(d.moved||e.timeStamp-d.at>325)return;
    if(old&&e.timeStamp-old.at<340&&Math.hypot(d.x-old.x,d.y-old.y)<40)
     this.toggle(d.x,d.y);
    else this.tap={x:d.x,y:d.y,at:e.timeStamp}
   }
  }
 }
 get zoomed(){return !!(this.fill&&this.box)}
 source(w,h){
  if(w===this.w&&h===this.h)return;
  // A zoom that was useful in portrait can cut off most of the other
  // device after a turn. Fit the entire new frame on either end rotating.
  if(this.box&&(w>h)!==(this.w>this.h))this.fill=false;
  this.w=w;this.h=h;
  this.resize()
 }
 resize(){
  const old=this.box,box=this.box=framing(this.w,this.h,innerWidth,innerHeight);
  if(old&&box&&(old.vw>old.vh)!==(box.vw>box.vh))this.fill=false;
  this.drag=this.tap=null;
  if(!box||box.zoom<1.015)this.fill=false;
  this.left=this.top=.5;this.apply()
 }
 reset(){
  if(!this.box)return;
  this.w=this.h=0;this.resize()
 }
 move(e){
  const d=this.drag,b=this.box;
  if(!b||!d||d.id!==e.pointerId)return;
  const dx=e.clientX-d.x,dy=e.clientY-d.y;
  if(!d.moved&&dx*dx+dy*dy<36)return;
  d.moved=true;
  if(!this.fill)return;
  if(b.extraX>1)this.left=clamp(d.left-dx/b.extraX,0,1);
  if(b.extraY>1)this.top=clamp(d.top-dy/b.extraY,0,1);
  this.position()
 }
 toggle(x,y){
  const b=this.box;
  if(!b||b.zoom<1.015)return;
  this.fill=!this.fill;
  // Preserve the point under the fingertip. In cover mode object-position
  // is a fraction of the overflow rather than of the viewport.
  const anchor=(p,gap,extra)=>extra>1?clamp(((p-gap)*b.zoom-p)/extra,0,1):.5;
  this.left=anchor(x??b.vw/2,b.barX,b.extraX);
  this.top=anchor(y??b.vh/2,b.barY,b.extraY);
  this.apply()
 }
 position(){
  this.owner.el.style.setProperty('--bt-pan',this.fill?this.left*100+'% '+this.top*100+'%':'50% 50%')
 }
 apply(){
  const c=this.owner,b=this.box;
  c.el.classList.toggle('bt-fill',this.zoomed);
  this.position();
  const root=c.phone.view.root;
  const safe=Math.max(9,Number(window.duoSafeInsets?.right||0)+6);
  const space=!this.fill&&b&&b.vw>b.vh?Math.floor(b.barX-safe-6):0;
  root.classList.toggle('cw-browse-side',space>=94);
  if(space>=94)root.style.setProperty('--cw-room',Math.min(space,Math.max(120,b.vh*.18))+'px');
  else root.style.removeProperty('--cw-room');
  c.showMeter();c.layout()
 }
}
