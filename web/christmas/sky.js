"use strict";
// ESO photographic backplanes. Preserve the fine luminance detail in the raw
// 4000 px image. The surrounding stars stay independent of this distant plane.
const branches=document.getElementById('branches');
let motes=[],deepPlate=null,skyId=0;
function renderField(){
 let pic=deepPlate;if(!pic||!pic.complete||!pic.naturalWidth)return;
 const c=space.getContext('2d');
 c.save();c.setTransform(1,0,0,1,0,0);
 c.fillStyle=['#01050f','#010815','#0c0318'][v];
 c.fillRect(0,0,space.width,space.height);
 let s=space.width/W,t=space.height/H;
 c.setTransform(s*layerMag,0,0,t*layerMag,s*(layerX+M*(1-layerMag)),t*(layerY+H*.5*(1-layerMag)));
 let rnd=rng(8461+413*v),sw=pic.naturalWidth,sh=pic.naturalHeight,
 tilt=v===0?-Math.atan2(H*.79,W):v===1?-.13:.09;
 c.save();c.translate(M,H*.5);c.rotate(tilt);
 let w=v===0?Math.hypot(W,H)*1.058:max(W,H)*[1,1.10,1.12][v],h=w*sh/sw;
 c.imageSmoothingQuality="high";
 c.globalAlpha=[.81,.66,.71][v];
 c.drawImage(pic,-w*.5,-h*.5,w,h);
 if(v!==2){
  let g=c.createLinearGradient(0,-h*.5,0,h*.5);
  let ink=['#01050f','#010815'][v];
  g.addColorStop(0,ink);g.addColorStop(.26,ink+'31');g.addColorStop(.49,ink+'00');g.addColorStop(.75,ink+'44');g.addColorStop(1,ink);
  c.globalAlpha=1;c.fillStyle=g;c.fillRect(-w*.54,-h*.51,w*1.08,h*1.02)
 }
 c.restore();
 c.fillStyle=['#0c061c40','#0428434e','#1a052d55'][v];c.fillRect(0,0,W,H);
 c.globalCompositeOperation='lighter';
 const l=min(W,H);
 if(v===0){halo(c,M,H*.50,l*.79,'#703078',.29,.44,tilt); halo(c,M,H*.5,l*.42,'#ff984c',.31,.177,tilt)}
 if(v===1)halo(c,M,H*.47,l*.50,'#054d9a',.39,.84);
 if(v===2)halo(c,W*.66,H*.33,l*.56,'#721377',.32);
 // Stars finer than the far exposure, re-rasterised at the current camera scale.
 const shades=['#ffffff','#fff7cd','#91caff','#b6aeff','#e1f9ff'];
 const count=clamp(Math.ceil(W*H*.061),18000,97000);
 for(let i=0;i<count;i++){
  let x=rnd()*W,y=rnd()*H,r=rnd(),tint=rnd(),light=rnd();
  if(abs((x-M)*layerMag+layerX)>M+4||abs((y-H*.5)*layerMag+layerY)>H*.5+4)continue;
  let d=(.155+.47*r**7)*clamp(l/483,.83,1.33)/layerMag**.43;
  c.fillStyle=shades[tint*5|0];c.globalAlpha=.22+.73*light;
  c.fillRect(x,y,d,d)
 }
 c.restore()
}
function primeSpace(c,w,h,k){
 const far=new Image(),index=++skyId;
 far.onload=()=>{if(index===skyId)renderField()};
 deepPlate=far;far.src=plates[k+6];
 let rnd=rng(80192+v);
 motes=Array.from({length:840},()=>[rnd()*2-1,rnd()*2-1,rnd(),rnd(),rnd(),rnd()]);
}
