"use strict";
const plates=["w0.webp", "w1.webp", "w2.webp", "p0.webp", "p1.webp", "p2.webp", "publicationjpg1920.jpg", "publicationjpg0907.jpg", "publicationjpg1031.jpg"];
let requestId=0,cachedScene=null;
function scenery(c,w,h,k){
 const vertical=w/h<.917,index=k+(vertical?3:0),req=++requestId;
 function render(pic){
  if(req!==requestId)return;
  cachedScene={pic,index};
  let dw=pic.naturalWidth,dh=pic.naturalHeight,ratio=Math.max(w/dw,h/dh),sw=w/ratio,sh=h/ratio,
  ground=(vertical?[.85,.888,.95]:[.823,.883,.951])[k], sy=clamp(dh*ground-sh*.789,0,dh-sh);
  // Maintain the scale of the terrain; let the upper sky take up the available space.
  let top=min(h*.30,max(0,ground*dh-sy-.789*sh)*ratio);
  c.save();
  c.drawImage(pic,(dw-sw)/2,sy+top/ratio,sw,sh-top/ratio,0,0,w,h-top);
  let shade=c.createLinearGradient(0,0,0,h-top);
  shade.addColorStop(0,'rgba(0,5,17,.21)');shade.addColorStop(.27,'rgba(0,5,17,0)');
  shade.addColorStop(.76,'rgba(1,7,15,.025)');shade.addColorStop(.9,'rgba(0,6,19,.28)');shade.addColorStop(.999,'#000512');
  c.fillStyle=shade;c.fillRect(0,0,w,h);
  let groundY=T+L*1.027;
  halo(c,M,groundY,R*1.31,'#000512',.92,.143);
  c.save();c.globalCompositeOperation='lighter';
  halo(c,M,groundY,R*1.46,acc[k],k===1?.42:.33,.165);
  halo(c,M,groundY-L*.21,R*.99,acc[k],.14,.93);
  if(k===1){
    halo(c,M,groundY+.063*h,R*.72,'#57def0',.38,.54);
    let r=rng(18043);
    for(let i=0;i<315;i++){
      let d=r(),x=(r()+r()-1)*R*(.41+d*.33);
      c.globalAlpha=r()*.61*(1-d)**2;c.fillStyle=i%4?'#7ed8fa':'#9becda';
      c.fillRect(M+x,groundY+.19*h*d,r()*.088*R+.6,.5+r()*.75)
    }
  }
  c.restore();c.restore();world.dataset.ready=index;
 }
 if(cachedScene&&cachedScene.index===index){render(cachedScene.pic);return}
 let pic=new Image();pic.onload=()=>render(pic);pic.src=plates[index]
}
