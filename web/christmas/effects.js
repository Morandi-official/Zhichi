"use strict";
function topper(c,x,y,r){
 const cols=v===0?['#fffbe9','#ffdd7b','#ffb73d','#fff6a1','#ff8e14']:v===1?['#ffffff','#a8fafe','#4ebeee','#ddffff','#90aeff']:['#ffffff','#ffe5ac','#ff9274','#fff3ea','#ff91b0'];
 c.save();c.translate(x,y);
 c.globalCompositeOperation='lighter';
 halo(c,0,0,r*3.05,acc[v],.42+.09*cos(1.7*clock));
 halo(c,0,0,r*1.24,icy[v],.76);
 glint(c,0,0,r*1.98,icy[v],.12+.065*sin(clock));
 c.globalCompositeOperation='source-over';c.rotate(sin(clock)*.046);
 let n=v===1?8:5,xy=[];
 for(let j=0;j<2*n;j++){
  let a=Math.PI*j/n-Math.PI*.5,r0=r*(j%2?(v===1?.32:.445):(v===1&&j%4===2?.66:1));
  xy.push([r0*cos(a),r0*sin(a)])
 }
 for(let j=0;j<2*n;j++){
  let [x1,y1]=xy[j],[x2,y2]=xy[(j+1)%(2*n)];
  c.beginPath();c.moveTo(0,0);c.lineTo(x1,y1);c.lineTo(x2,y2);c.closePath();
  let g=c.createLinearGradient(0,0,x1+x2,y1+y2);g.addColorStop(0,cols[0]);g.addColorStop(.28,cols[(j+2)%5]);g.addColorStop(.84,cols[j%2?2:1]);c.fillStyle=g;c.fill();
  c.strokeStyle='#fff8d999';c.lineWidth=.6;c.stroke()
 }
 c.globalCompositeOperation='lighter';
 halo(c,0,0,r*.67,icy[v],.89);glint(c,0,-r,r*.35,'#ffffff',.87);c.restore()
}
let balls=new Map();
function jewel(col){
 const key=v+col;
 if(balls.has(key))return balls.get(key);
 let cv=C('canvas');cv.width=cv.height=100;let c=cv.getContext('2d');c.translate(50,50);
 halo(c,0,0,50,col,.49);
 let g=c.createRadialGradient(-11,-15,1,0,1,32);
 g.addColorStop(0,'#fff');g.addColorStop(.08,'#fff9cf');g.addColorStop(.27,col);g.addColorStop(.65,col);g.addColorStop(.91,v===0?'#8c340d':v===1?'#5065ac':'#db5987');g.addColorStop(1,'#ffffbf');
 c.fillStyle=g;
 if(!v){
  c.fillStyle='#e6a632';c.fillRect(-9,-37,18,12);dot(c,0,0,31,g);
  c.strokeStyle='#ffed9599';c.lineWidth=2.3;c.beginPath();c.ellipse(0,-3,30,9,-.23,0,Math.PI);c.stroke();dot(c,-10,-16,4.8,'#fff')
 }else if(v===1){
   c.strokeStyle='#f8feff';c.lineWidth=2.2;c.shadowColor=col;c.shadowBlur=6;
   for(let i=0;i<6;i++){c.rotate(Math.PI/3);c.beginPath();c.moveTo(0,0);c.lineTo(0,-37);c.moveTo(-10,-29);c.lineTo(0,-19);c.lineTo(10,-29);c.stroke()}
   glint(c,0,0,17,col)
 }else{
   for(let i=0;i<5;i++){c.rotate(TAU/5);c.fillStyle=g;c.beginPath();c.ellipse(0,-14,9,16,0,0,TAU);c.fill()}dot(c,0,0,5,'#fff8ba')
 }
 balls.set(key,cv);return cv
}
const constellations=[
 ['仙后座',[[0,.51],[.21,.81],[.47,.39],[.78,.64],[1,.14]]],
 ['北斗七星',[[0,.17],[.2,.23],[.32,.42],[.56,.49],[.62,.81],[.91,.83],[1,.45],[.56,.49]]],
 ['猎户座',[[.13,.13],[.81,.24],[.63,.48],[.47,.53],[.32,.58],[.13,.13],[.32,.58],[.18,.9],[.73,.98],[.63,.48]]],
 ['北冕座',[[0,.22],[.06,.48],[.28,.72],[.54,.78],[.77,.61],[.92,.4],[1,.09]]],
 ['天琴座',[[.13,.04],[.25,.35],[.68,.45],[.89,.9],[.45,.81],[.25,.35]]]
];
function patterns(){
 const tall=W/H<.81;
 const set=tall?[[.257,.267,.223,.12],[.726,.591,.37,-.22],[.171,.68,.18,.58],[.63,.8,.213,-.7],[.771,.219,.149,.31]]:[[.134,.419,.197,.31],[.598,.796,.232,-.48],[.307,.22,.164,.2],[.856,.59,.182,-.74],[.662,.157,.144,.37]];
 return set.map(([x,y,s,r],i)=>[x*W,y*H,min(W,H)*s,i,r])
}
function drawSpace(c,p){
 if(p<=0)return;
 c.save();c.globalCompositeOperation='lighter';c.globalAlpha=p;
 halo(c,M,H*.505,min(W,H)*.22,icy[v],.32+.014*sin(clock),.33,Tilt);
 for(let [x,y,r] of groups)halo(c,x,y,r*.95,icy[v],.19,.57);
 for(let [x,y,m,i,tilt] of patterns()){
  const stars=constellations[i][1],pulse=(.5+.5*cos(clock*.739+i*2.5))**3;
  c.save();c.translate(x+sin(clock*.115+i*4)*W*.006,y+cos(clock*.08+i)*H*.004);c.rotate(tilt);
  c.lineWidth=clamp(m*.0069,.49,1.14);c.strokeStyle='#b4d8ff';c.globalAlpha=p*(.075+.22*pulse);
  c.beginPath();
  stars.forEach(([a,b],j)=>c.lineTo((a-.5)*m,(b-.5)*m*.75));c.stroke();
  stars.forEach(([a,b],j)=>{
   if(stars.findIndex(k=>k[0]===a&&k[1]===b)!==j)return;
   let q=(a-.5)*m,o=(b-.5)*m*.75,k=(.5+.5*sin(clock*1.38+j*7+i))**3,r=(j%3===1?1.56:1.07)*(.83+.43*k)*clamp(H/900,.84,1.43);
   c.globalAlpha=p*(.55+.32*pulse+.13*k);halo(c,q,o,6*r,'#cae1ff',.54);dot(c,q,o,r,'#fffdf6');
   if(j%3===1)glint(c,q,o,3.9*r,'#e7f6ff',.19+.3*k)
  });
  c.restore()
 }
 c.restore()
}

function atmosphere(c,theta,dt){
 c.resetTransform();c.clearRect(0,0,front.width,front.height);viewTransform(c);
 detail(c);starDepth(c);
 let a=1-S(.025,.213,zoom),sz=clamp(min(W,H)/445,.73,1.38);
 c.save();c.globalCompositeOperation='lighter';
 for(let s of field){
  let k=(.5+.5*sin(s.phase+clock*(s.d*2+.66)))**3,x=s.x*W,y=s.y*H;
  if(y>H*.67&&zoom<.37)continue;
  y=((y/H+.44*S(.12,.62,zoom))%1)*H;
  let r=(1.3+4*k)*s.size*sz;
  glint(c,x,y,r*.85,icy[v],.19+k*.44,s.phase*.08);
  if(r>3)halo(c,x,y,r*1.5,icy[v],.18)
 }
 if(clock>nextComet&&!reduce.matches){
  let dir=seeded()>.24?-1:1,x=(.25+seeded()*.55)*W+dir*W*-.25;
  meteors.push([clock,x,H*(seeded()*.27-.04),dir,.46+seeded()*.36,.92+seeded()*.38]);nextComet=clock+3+seeded()*3.75
 }
 meteors=meteors.filter(([s])=>clock-s<1.45);
 for(let [s,x,y,o,m,l] of meteors){
  let t=(clock-s)/l;if(t>=1)continue;
  let d=t*max(W*.38,min(H*.56,W*.78)),r=min(W,H)*.37;
  c.save();c.translate(x+d*o,y+d*m);c.rotate(Math.atan2(m,o));
  c.globalAlpha=S(0,.17,t)*(1-S(.55,1,t));let g=c.createLinearGradient(-r,0,0,0);
  g.addColorStop(0,'#99bafe00');g.addColorStop(.72,'#aadfff72');g.addColorStop(1,'#fffde5');
  c.fillStyle=g;c.beginPath();c.moveTo(-r,0);c.lineTo(0,-sz);c.lineTo(0,sz);c.fill();
  halo(c,0,0,14*sz,icy[v],.62);dot(c,0,0,1.68*sz,'#fff');
  for(let i=0;i<11;i++)dot(c,-r*((t+i*.7)%1)*.6,sin(13*i)*2.4,.48*sz,'#ffedda');
  c.restore()
 }
 c.restore();
 if(a>.002){
  c.save();c.globalAlpha=a;
  reflected(c,theta,a);
  let ca=cos(theta),sa=sin(theta);
  function proj(x,y,z){let u=z*ca+x*sa;return [M+(x*ca-z*sa)*R*(1+.055*u),Y+L*((y-.49)*(1+.055*u)+.034*u),u]}
  for(let [x,y,z,d,col,s] of baubles){
   let [u,w,f]=proj(x,y,z);if(f<0)continue;
   let r=L*d*(1+f*.18)*1.25;
   c.globalAlpha=a*S(0,.15,f);c.drawImage(jewel(col),u-r,w-r,r*2,r*2)
  }
  c.globalCompositeOperation='lighter';
  for(let [x,y,z,ph,col] of gems){
   let [u,w,f]=proj(x,y,z);if(f<-.06)continue;
   let b=(sin(clock*2.4+TAU*ph)*.5+.5)**5;
   let r=(.53+b*.89)*sz;
   c.globalAlpha=a*S(-.08,.155,f);
   halo(c,u,w,r*11,'#'+col,.34);glint(c,u,w,r*4.8,'#fffadc',.74,ph*.7)
  }
  c.restore();
  c.save();c.globalAlpha=a;topper(c,M,T,L*(.051+.0017*sin(2*clock)));
  c.globalCompositeOperation='lighter';
  for(let s of flurries){
    let tw=sin(s.phase+clock*.8),r=(.58+s.d*s.d*1.16)*sz;
    let x=W*s.x+tw*19,y=((s.y+clock*(.009+s.d*.027)*(v===2?-1:1))%1+1)%1*H;
    c.globalAlpha=a*(.19+.28*s.d+.1*tw);dot(c,x,y,r,v===2?'#ffbab0':'#e2f7ff');
    if(s.d>.82)halo(c,x,y,r*3,icy[v],.4)
  }
  c.restore()
 }
 drawSpace(c,S(.67,.976,zoom));
 if(typeof maskOrbit==="function")maskOrbit(c);
 if(zoom>0&&zoom<1){
  c.save();c.globalCompositeOperation='lighter';
  let q=S(0,.12,zoom)*(1-S(.12,.56,zoom));
  halo(c,M,Y,q*H*.30+1,icy[v],q*.29);halo(c,M,Y,.41*W,icy[v],q*.23,.018);
  c.restore()
 }
}
