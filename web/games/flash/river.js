// The supplied film has two distinct mouse inputs. _xmouse moves the main
// log, but an actual mouse press locks the second one and spends energy.
// Never emulate a mouse click for a move, a finger lift, or a rail tap.
const low=207,high=525; // Banks 157 and 575, half the ordinary log width 50.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const menuY={16:372,23:383,30:377};
function fit(W,H,safe={}){
 const u=Math.min(H/720,W/1280);
 const inset=k=>clamp(safe?.[k]||0,0,125*u);
 const a=inset('left'),b=W-inset('right'),t=inset('top'),d=H-inset('bottom');
 // Reserve both top corners for the app menu and spectate button. Keep
 // the native aspect ratio even on the 3000×2120 tablet and on rotation.
 const scale=Math.min((b-a-2*101*u)/720,(d-t-120*u)/450);
 const w=720*scale,h=450*scale,x=(a+b-w)/2,y=(t+d-102*u-h)/2;
 const rail=(y+h+d)/2;
 return {x,y,w,h,unit:u,panel:this,W,H,scale,rail,
  lock:{x:b-132*u,y:rail},sound:{x:a+82*u,y:rail}}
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
   if(Math.abs(e.x-l.lock.x)<109*u&&Math.abs(e.y-l.lock.y)<51*u){
    if(!owns('lock')){
     p.touches.set(e.id,{kind:'lock'});p.mask=1;
     movie.riverHold(true);fx.buzz?.(6)
    }
    return 'defer'
   }
   const stage=X>=0&&X<=720&&Y>=0&&Y<=450;
   const rail=e.y>=y+l.h&&e.y<=l.rail+65*u&&X>=low-100&&X<=high+100;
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
  const edge=side?W-x-w:x;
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
 oval(c,sx,cy,36,36,'#ffffff13');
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
  if(scene){
   c.fillStyle='#f7e9c9';
   c.fillText('左右滑动接兔子   ·   按住定板固定第二根木板',at(360),cy,735)
  }
  c.restore();return
 }
 const left=at(low),right=at(high),mid=(left+right)/2;
 pill(c,mid,cy,right-left+96,66,'#0a2230');
 pill(c,mid,cy,right-left+12,8,'#80a6a6');
 for(const s of [-1,1]){
  const x=(s<0?left:right)+s*68;
  c.strokeStyle='#d8ebd1';c.lineWidth=4;c.beginPath();
  c.moveTo(x-s*10,cy-12);c.lineTo(x,cy);c.lineTo(x-s*10,cy+12);c.stroke()
 }
 const thumb=at(p.aim);
 pill(c,thumb,cy,90,48,'#edb25b');pill(c,thumb,cy-3,90,43,'#ffe6aa');
 c.strokeStyle='#a86c39';c.lineWidth=4;c.beginPath();
 for(const d of [-1,0,1]){
  c.moveTo(thumb+10*d,cy-10);c.lineTo(thumb+10*d,cy+4)
 }
 c.stroke();
 pill(c,lock,cy+5,186,78,'#0a2230');
 pill(c,lock,cy,186,76,p.mask?'#9af5e7':'#fdd68c');
 c.strokeStyle=c.fillStyle=p.mask?'#124d50':'#623b1e';c.lineWidth=3;
 for(let a=0;a<6;a++){
  c.save();c.translate(lock-45,cy);c.rotate(a*Math.PI/3);c.beginPath();
  c.moveTo(0,0);c.lineTo(0,18);c.moveTo(-5,14);c.lineTo(0,9);c.lineTo(5,14);
  c.stroke();c.restore()
 }
 c.font='bold 30px sans-serif';c.fillText('定板',lock+18,cy+1);c.restore()
}
export const river={id:'rabbit',width:720,height:450,fit,paint,controls,touch};
