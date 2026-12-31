"use strict";
// The silhouettes and the visible gaps in each balustrade are registered to
// the original plates, not to a particular aspect ratio or zoom level.
window.FestivalVisitors=function(skyCanvas){
 const layer=document.createElement('canvas');
 layer.id='ny-visitors';
 layer.setAttribute('aria-hidden','true');
 layer.style.cssText='position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;visibility:hidden';
 const c=layer.getContext('2d');
 if(!c)return null;
 skyCanvas.before(layer);
 const panels=skyCanvas.parentElement.querySelectorAll('.ny-paint');
 const atlas=new Image();
 let current=-1,box=null,painted=-1,fade;
 const scenes=[
  // Mother and child climbing between the snowy bridge lamps.
  {area:[500,547,38,46],sprite:[83,32,442,563],at:[502.1,547.3,32.2,41],
   shade:'#11204b49',mask(){
    c.moveTo(500,547);c.lineTo(538,547);c.lineTo(538,562.9);
    c.quadraticCurveTo(521,568.5,500,578.4);c.closePath();
    c.moveTo(507.8,583.9);c.lineTo(507.8,588.1);
    c.quadraticCurveTo(522,581.7,534.6,577.5);c.lineTo(534.6,572);
    c.quadraticCurveTo(519.5,578.1,507.8,583.9);c.closePath()
   }},
  // Lantern-lit pavilion. Keep both rails, the near posts and the thin
  // spindles in front of the couple, even at the maximum magnification.
  {area:[555,595,40,56],sprite:[86,640,427,605],at:[557.1,596.8,35.6,50.4],
   shade:'#0c2d5042',mask(){
    c.rect(555,595,40,35.25);
    c.rect(557.1,633,13.1,3.85);c.rect(573,633,16,3.85);
    for(const x of [557.1,560.3,564.1,573,577.6,581.4,585.1])c.rect(x,638.3,2.7,7.1);
    c.rect(568,638.3,2.2,7.1)
   }},
  // The sailor's hand closes around the middle stay. Its upper section
  // continues into the painted rigging; the gunwale hides the forward boot.
  {area:[668,654,24,53],sprite:[818,620,295,629],at:[672.55,665.1,17.25,36.78],
   shade:'#ffbb6510',mask(){
    c.moveTo(668,654);c.lineTo(692,654);c.lineTo(692,689);
    c.quadraticCurveTo(690,700.8,668,707);c.closePath()
   }}
 ];
 function render(scene,p,density){
  const [x,y,w,h]=p.area;
  layer.width=Math.ceil(w*density);layer.height=Math.ceil(h*density);
  c.setTransform(layer.width/w,0,0,layer.height/h,-x*layer.width/w,-y*layer.height/h);
  c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.save();c.beginPath();p.mask();c.clip();
  if(scene===2){
   c.save();c.translate(679.2,700.15);c.scale(8.5,1.6);
   const shadow=c.createRadialGradient(0,0,0,0,0,1);
   shadow.addColorStop(0,'#391811cc');shadow.addColorStop(.58,'#391811a6');shadow.addColorStop(1,'#39181100');
   c.fillStyle=shadow;c.fillRect(-1,-1,2,2);c.restore();
   const rope=c.createLinearGradient(0,655.3,0,666.1);
   rope.addColorStop(0,'#71412800');rope.addColorStop(1,'#714128ba');
   c.lineWidth=.55;c.strokeStyle=rope;c.beginPath();
   c.moveTo(681.53,655.3);c.lineTo(682.5,666.1);c.stroke()
  }
  c.drawImage(atlas,...p.sprite,...p.at);
  c.globalCompositeOperation='source-atop';
  c.fillStyle=p.shade;c.fillRect(x,y,w,h);
  c.restore();painted=scene
 }
 function sync(){
  const p=scenes[current],panel=panels[current];
  if(!p||!box||!atlas.naturalWidth||panel&&!panel.naturalWidth)return;
  const {iw,ih,left,top,w,h}=box;
  const sx=iw/(current?1448:1402),sy=ih/(current?1086:1122);
  const [x,y,a,b]=p.area,l=left+x*sx,t=top+y*sy;
  if(l>w||t>h||l+a*sx<0||t+b*sy<0){
   layer.style.visibility='hidden';return
  }
  // Bucket resolution to avoid reallocations while pinching. Panning only
  // moves the small composited sprite and never repaints the landscape.
  const d=Math.max(sx,sy)*(window.devicePixelRatio||1);
  const density=d<=2?2:d<=4?4:d<=8?8:16;
  const enter=painted!==current;
  if(enter||layer.width!==a*density)render(current,p,density);
  layer.style.transform='translate3d('+l+'px,'+t+'px,0) scale('+a*sx/layer.width+','+b*sy/layer.height+')';
  layer.style.visibility='visible';
  if(enter&&layer.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   fade=layer.animate([{opacity:0},{opacity:1}],{duration:800,easing:'cubic-bezier(.17,.53,.54,1)'})
  }
 }
 for(const panel of panels)panel.addEventListener('load',sync);
 atlas.onload=sync;atlas.decoding='async';atlas.src='visitors.webp';
 return {
  view(scene,next){
   if(scene!==current){fade?.cancel();layer.style.visibility='hidden';painted=-1}
   current=scene;box=next;sync()
  },
  suspend(){
   fade?.cancel();layer.style.visibility='hidden';
   current=painted=-1;box=null;layer.width=layer.height=1
  }
 }
};
