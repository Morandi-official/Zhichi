// The supplied film has two distinct mouse inputs. _xmouse moves the main
// log, but an actual mouse press locks the second one and spends energy.
// Never emulate a mouse click for a move, a finger lift, or a rail tap.
import {isTablet} from './tablet.js';
const low=207,high=525; // Banks 157 and 575, half the ordinary log width 50.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const menuY={16:372,23:383,30:377};
function fit(W,H,safe={}){
 const u=Math.min(H/720,W/1280);
 const physical=k=>clamp(safe?.cutout?.[k]||0,0,(k==='left'||k==='right'?W:H)*.25);
 const inset=k=>Math.max(physical(k),clamp(safe?.[k]||0,0,(k==='left'||k==='right'?W:H)*.25));
 const a=inset('left'),b=W-inset('right'),t=inset('top'),d=H-inset('bottom');
 const L=physical('left'),R=W-physical('right'),T=physical('top'),B=H-physical('bottom');
 // Fit once, using only real obstructions. The player can see through a
 // system gesture strip, but a button there would be difficult to press.
 const scale=Math.min((R-L)/720,(B-T)/450);
 const w=720*scale,h=450*scale;
 const x=clamp((W-w)*.5,L,R-w);
 const dock=d-T-h>=76*u;
 // Portrait tablets have enough room for a separate top navigation row and
 // a larger thumb rail. Centre the film and its controls as one unit.
 const stacked=isTablet()&&d-t-h>=350*u;
 const y=stacked?t+(d-t-h-92*u)*.5:dock?T:clamp((H-h)*.5,T,B-h);
 const rail=stacked?y+h+119*u:dock?(y+h+d)*.5:d-51*u;
 if(stacked){
  const size=Math.min((b-a)/848,1.55*u);
  return {x,y,w,h,unit:size,panel:this,W,H,scale,rail,dock,wings:false,
   menu:a+57*size,invite:b-57*size,top:y-64*size,
   lock:{x:b-84*size,y:rail,w:134*size},sound:{x:a+61*size,y:rail},stacked}
 }
 // Wide phones have two side gutters. On near-16:10 devices without
 // gutters keep the app buttons below the score/lives and off the logs.
 const left=x-a,right=b-x-w;
 const wings=!dock&&Math.min(left,right)>=102*u;
 const top=dock?rail:Math.max(t+54*u,wings?0:y+h*.18);
 const menu=a+(wings?clamp(left/2,52*u,114*u):54*u);
 const invite=b-(wings?clamp(right/2,52*u,114*u):54*u);
 const sx=dock?a+158*u:menu;
 const lw=dock?136*u:clamp(right-12*u,112*u,172*u);
 const lx=dock?b-200*u:Math.min(invite,b-lw/2-12*u);
 // No dedicated row on phones. Align the small thumb with the real log.
 return {x,y,w,h,unit:u,panel:this,W,H,scale,rail,dock,wings,menu,invite,top,
  lock:{x:lx,y:rail,w:lw},sound:{x:sx,y:rail}}
}

function placeButtons(arena,l){
 if(!arena)return;
 for(const [name,cx] of [['menu',l.menu],['emote',l.invite]]){
  const button=arena.querySelector('.round.'+name);
  if(!button)continue;
  // The arena can be rotated by CSS. Percentages stay in game coordinates.
  const size=(l.stacked?76:l.dock?64:80)*l.unit;
  Object.assign(button.style,{
   left:100*(cx-size/2)/l.W+'%',right:'auto',top:100*(l.top-size/2)/l.H+'%',
   width:100*size/l.W+'%',height:100*size/l.H+'%'
  })
 }
}
function state(fx,p){
 const scene=fx.mem.movie?.riverScene?.()||0;
 if(p.scene!==scene){
  p.scene=scene;p.aim=360;p.mask=0;
  p.touches.clear()
 }
 return scene
}
function touch(fx,l,e){
 const m=fx.mem,p=m.pad??={touches:new Map(),mask:0};
 const scene=state(fx,p),movie=m.movie;
 if(!m.host||!m.loaded||!movie)return 'defer';
 const {x,y,scale:k,unit:u}=l;
 const X=(e.x-x)/k,Y=(e.y-y)/k;
 const down=e.type==='down',up=e.type==='up',cancel=e.type==='cancel';
 let item=p.touches.get(e.id);
 if(down){
  if(item)return 'defer';
  const owns=kind=>[...p.touches.values()].some(t=>t.kind===kind);
  if(Math.hypot(e.x-l.sound.x,e.y-l.sound.y)<49*u)return 'sound';
  if(scene===29){
   if(Math.abs(e.x-l.lock.x)<l.lock.w/2+8*u&&Math.abs(e.y-l.lock.y)<46*u){
    if(!owns('lock')){
     p.touches.set(e.id,{kind:'lock'});p.mask=1;
     movie.riverHold(true);fx.buzz?.(6)
    }
    return 'defer'
   }
   const stage=X>=0&&X<=720&&Y>=0&&Y<=450;
   const rail=Math.abs(e.y-l.rail)<=58*u&&X>=low-100&&X<=high+100;
   if(!stage&&!rail||owns('move'))return 'defer';
   item={kind:'move'};p.touches.set(e.id,item)
  }else if(menuY[scene]&&!owns('menu')&&Math.abs(X-360)<=92&&Math.abs(Y-menuY[scene])<=28){
   // Slightly enlarge only the target's immediate vicinity. Always
   // deliver the click to its original centre, never to a new scene.
   p.touches.set(e.id,{kind:'menu',x:e.x,y:e.y});return 'defer'
  }
 }
 if(!item)return 'defer';
 if(cancel||up)p.touches.delete(e.id);
 if(item.kind==='menu'){
  if(Math.hypot(e.x-item.x,e.y-item.y)>18*u)item.dragged=true;
  if(up&&!item.dragged)movie.tap(360,menuY[scene])
 }else if(item.kind==='lock'){
  if(up||cancel){
   p.mask=0;movie.riverHold(false)
  }
 }else if(!up&&!cancel&&Number.isFinite(X)){
  // Pointer capture keeps a drag alive beyond all four edges. Ignore
  // potentially stale lift coordinates and retain the last valid aim.
  const next=clamp(Math.round(X),low,high);
  if(down||next!==p.aim){p.aim=next;movie.riverMove(next)}
 }
 return 'defer'
}

function oval(c,x,y,rx,ry,color,angle=0){
 c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,angle,0,2*Math.PI);c.fill()
}
function pill(c,x,y,w,h,color){
 const r=h/2;
 c.fillStyle=color;c.beginPath();
 c.arc(x+(w-h)/2,y,r,-Math.PI/2,Math.PI/2);
 c.arc(x-(w-h)/2,y,r,Math.PI/2,Math.PI*1.5);c.closePath();c.fill()
}
function scenery(c,l){
 const {x,y,w,h,W,H,unit:u}=l;
 const g=c.createLinearGradient(0,0,0,H);
 g.addColorStop(0,'#132c40');g.addColorStop(.56,'#25515d');g.addColorStop(1,'#10293a');
 c.fillStyle=g;c.fillRect(0,0,W,H);
 // Low-contrast banks, reflections and fireflies stay off the broadcast.
 for(const side of [0,1]){
  const edge=Math.max(0,side?W-x-w:x);
  c.save();if(side){c.translate(W,0);c.scale(-1,1)}
  for(let j=0;j<3;j++){
   const top=H*(.45+j*.1);
   c.fillStyle=['#244a59','#1d404f','#183948'][j];c.beginPath();
   c.moveTo(0,H);c.lineTo(0,top-85*u);
   c.bezierCurveTo(edge*.37,top-116*u,edge*.4,top+35*u,edge+10*u,top);
   c.lineTo(edge+10*u,H);c.fill()
  }
  for(let i=0;i<21;i++){
   const t=1+i+side*23,a=edge*(.5+.44*Math.sin(t*3.77)),b=H*(.18+.56*(t*1.618%1));
   const r=u*(1.4+1.5*Math.cos(t*2)**2);
   oval(c,a,b,r*3,r*3,'#ffeeb60c');oval(c,a,b,r,r,i%3?'#f9d68999':'#f9e6a6')
  }
  for(let i=0;i<9;i++){
   const a=edge*(.5+.4*Math.sin(i*5.71)),b=H*(.74+.08*(i*1.618%1));
   oval(c,a,b,edge*(.05+.1*(i%3)/2),1.4*u,'#8edfc122')
  }
  c.restore()
 }
 c.fillStyle='#183948';c.fillRect(x,H*.64,w,H*.36);
 c.fillStyle='#0a1c2e';c.fillRect(x-6*u,y-6*u,w+12*u,h+12*u);
 c.strokeStyle='#ebcf91';c.lineWidth=2.5*u;
 c.strokeRect(x-3*u,y-3*u,w+6*u,h+6*u)
}
function paint(c,l,p){
 // One cached backdrop per current size. The actual film remains the
 // sole live source used by Ruffle and by the guest encoder.
 if(p.background?.layout!==l&&globalThis.document?.createElement){
  const img=document.createElement('canvas');
  img.width=l.W;img.height=l.H;scenery(img.getContext('2d'),l);
  p.background={layout:l,img}
 }
 if(p.background)c.drawImage(p.background.img,0,0);
 else scenery(c,l)
}
function controls(c,l,p,fx){
 const scene=state(fx,p),u=l.unit;
 const cy=l.rail/u,sx=l.sound.x/u,lock=l.lock.x/u,at=x=>(l.x+x*l.scale)/u;
 c.save();c.scale(u,u);c.lineCap='round';c.lineJoin='round';
 const floating=!l.dock&&!l.wings;
 oval(c,sx,cy,32,32,floating?'#122938b0':'#ffffff1c');
 c.fillStyle=c.strokeStyle='#fff0c9';c.lineWidth=4;
 c.beginPath();c.moveTo(sx-16,cy-6);c.lineTo(sx-9,cy-6);
 c.lineTo(sx+1,cy-15);c.lineTo(sx+1,cy+15);
 c.lineTo(sx-9,cy+6);c.lineTo(sx-16,cy+6);c.fill();
 if(fx.mem.mute){
  c.beginPath();c.moveTo(sx+9,cy-5);c.lineTo(sx+19,cy+5);
  c.moveTo(sx+9,cy+5);c.lineTo(sx+19,cy-5);c.stroke()
 }else for(const r of [9,17]){
  c.beginPath();c.arc(sx+3,cy,r,-.75,.75);c.stroke()
 }
 c.font='600 26px sans-serif';c.textAlign='center';c.textBaseline='middle';
 if(scene!==29){
  if(scene&&l.dock){
   c.fillStyle='#f7e9c9';
   c.fillText('左右滑动接兔子   ·   按住定板固定第二根木板',at(360),cy,630)
  }
  c.restore();return
 }
 const left=at(low),right=at(high),mid=(left+right)/2;
 // The lower water reflection remains visible through the overlay. Its
 // visual height is independent of the much larger finger target.
 const slider=l.dock?cy:cy+14;
 const thumb=at(p.aim);
 pill(c,mid,slider,right-left+72,l.dock?46:26,l.dock?'#0a2230':'#112b3a77');
 pill(c,mid,slider,right-left+5,5,l.dock?'#92b8b9':'#ffffffbf');
 pill(c,thumb,slider+2,64,34,'#8d582eab');
 pill(c,thumb,slider-1,64,33,'#ffe3a2');
 c.strokeStyle='#9d642c';c.lineWidth=3;c.beginPath();
 for(const d of [-1,0,1]){
  c.moveTo(thumb+8*d,slider-7);c.lineTo(thumb+8*d,slider+5)
 }
 c.stroke();
 const width=l.lock.w/u;
 pill(c,lock,cy+3,width,62,'#0a2230ac');
 pill(c,lock,cy,width,61,p.mask?'#9af5e7':'#fdd68c');
 c.strokeStyle=c.fillStyle=p.mask?'#124d50':'#623b1e';c.lineWidth=3;
 if(width>=132)for(let a=0;a<6;a++){
  c.save();c.translate(lock-36,cy);c.rotate(a*Math.PI/3);c.beginPath();
  c.moveTo(0,0);c.lineTo(0,15);c.moveTo(-4,11);c.lineTo(0,7);c.lineTo(4,11);
  c.stroke();c.restore()
 }
 c.font='bold 28px sans-serif';c.fillText('定板',lock+(width>=132?18:0),cy+1);c.restore()
}
export const river={id:'rabbit',width:720,height:450,fit,placeButtons,paint,controls,touch};
