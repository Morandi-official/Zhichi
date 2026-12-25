"use strict";
function moveCamera(){
 let pitch=S(.12,.62,zoom),step=S(.28,.75,zoom),landing=S(.45,.98,zoom);
 branches.style.opacity=1-S(.018,.177,zoom);
 back.style.transform=pitch?'translate3d(0,'+(44*pitch)+'%,0)':'none';
 back.style.opacity=1-S(.27,.56,zoom);
 space.style.opacity=S(.29,.79,zoom);
 title.style.opacity=.98*(1-S(.01,.16,zoom)+S(.83,1,zoom));
}
function starDepth(c){
 if(!zoom)return;
 const rising=S(.10,.51,zoom),dive=S(.24,.9,zoom),settle=S(.54,1,zoom);
 const speed=S(.14,.42,zoom)*(1-S(.6,.91,zoom)),a=S(.1,.32,zoom);
 const cx=W*(.5+.067*sin(zoom*Math.PI*1.9)),cy=H*(.23+.275*dive);
 c.save();c.globalCompositeOperation='lighter';c.lineCap='round';
 // Ray depths in camera space. Recycle only the smallest, most distant
 // stars. A tap in flight retraces the exact route to the tree.
 for(let i=0;i<motes.length;i+=light?3:1){let [u,vv,d,b,f,j]=motes[i];
  let z=(d+12-1.84*dive-.94*forward-(clock*.009)%1)%1;
  let inv=1/(.094+z),az=u+(.039*sin(clock*.135+f*3)+.095*sin(.36*gal+.52*f))*settle,
    x=cx+az*W*.48*inv,y=cy+(vv+.167*rising-.167*dive)*H*.50*inv;
  if(x<-10||x>W+10||y<-10||y>H+10)continue;
  let r=(.18+.38*j+.21*b*b)*inv*clamp(min(W,H)/590,.8,1.64);
  let col=j<.58?'#c7dfff':j<.86?'#fff7dd':icy[v];
  c.globalAlpha=a*(.29+.57*b)*(.6+speed*.48)*S(1,.8,z)*S(0,.025,z)*(.74+.26*sin(clock*(.63+f)+92*f));
  if(speed&&r>.31){
    let tail=1-speed*min(.135,.02*inv);
    c.beginPath();c.moveTo(cx+(x-cx)*tail,cy+(y-cy)*tail);c.lineTo(x,y);
    c.lineWidth=min(1.5,r);c.strokeStyle=col;c.stroke()
  }
  dot(c,x,y,min(r,2.33),col);
  if(j>.896&&r>.69)halo(c,x,y,7*r,col,.53)
 }
 c.restore()
}
// The same lights seen from the lake. Project only the low part of the
// actual rotating light ribbon, with smaller horizontal fragments at distance.
function reflected(c,theta,fade){
 if(v!==1||fade<.002)return;
 const water=T+L*1.045,cs=cos(theta),sn=sin(theta);
 c.save();c.globalCompositeOperation='lighter';
 for(let i=0;i<pile.length;i+=200){
   let y=pile[i+1];if(y<.58||y>1.08)continue;
   let z=pile[i+2]*cs+pile[i]*sn;
   if(z<-.42)continue;
   let dy=(1.05-y)*.56*L;
   let x=M+(pile[i]*cs-pile[i+2]*sn)*R+(sin(dy*.41+clock*1.5)+sin(dy*1.7+clock*.55))*4;
   let yy=water+dy*(1+.077*sin(clock+dy*.24));
   let strength=clamp((y-.56)*1.93);
   c.fillStyle=(i%600)?'#81f6f5':'#bbe7ff';c.globalAlpha=fade*(.17+.11*sin(i+clock*.95))*strength;
   c.fillRect(x-2,yy,2.6+strength*6,.45+.59*strength)
 }
 c.restore()
}
