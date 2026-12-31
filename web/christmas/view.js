"use strict";
// A scene-space camera. WebGL reprojects every vertex, while the far planes
// are rasterised for the current field of view, not an upscaled screenshot.
let mag=1,panX=0,panY=0,layerMag=1,layerX=0,layerY=0,bakeTimer=0,tapTimer=0;
let suppressPhoto=0;
let presses=new Map(),gesture=null;
const restore=$('#resetZoom'),byline=$('#credit');
const credits=['ESO/Nogueras-Lara et al.','ESO','ESO'];
const skyNames=['金色银心','冰蓝星环','绯红星海'];
function viewTransform(c){
 let s=c.canvas.width/W,b=c.canvas.height/H;
 c.setTransform(s*mag,0,0,b*mag,s*(panX+M*(1-mag)),b*(panY+H*.5*(1-mag)))
}
function opticsUpdate(){
 const enlarged=mag>1.005,rel=mag/layerMag,
       x=panX-layerX*rel,y=panY-layerY*rel,
       move=(x,y,m)=>'translate3d('+x+'px,'+y+'px,0) scale('+m+')';
 branches.style.transform=space.style.transform=move(x,y,rel);
 pane.style.transform=move(panX,panY,mag);
 if(zoom===0)back.style.transform=move(panX,panY,mag);
 restore.hidden=!enlarged;
 if(!tapTimer&&atRest()&&enlarged!==world.classList.contains('inspect'))act.textContent=enlarged?'拖动细看 · 双击复原':(way?(goal>.3?'下滑远眺 · 轻点返回':'上滑穿越星系 · 轻点返回'):'轻触绽放 · 双指缩放');
 if(enlarged&&restore.dataset.scale!==mag.toFixed(1)){restore.dataset.scale=mag.toFixed(1);restore.textContent=restore.dataset.scale+'×  复原'}
 world.classList.toggle('inspect',enlarged);
}
function bake(){
 clearTimeout(bakeTimer);
 if(layerMag===mag&&layerX===panX&&layerY===panY)return;
 layerMag=mag;layerX=panX;layerY=panY;
 if(zoom<1||mag===1){
 const c=branches.getContext('2d');
 c.resetTransform();c.clearRect(0,0,branches.width,branches.height);c.save();
 viewTransform(c);fillShape(c,W,H,v);c.restore();
 }
 if(zoom>0||mag===1)renderField();opticsUpdate()
}
function moveLens(m,x=0,y=0,final=false){
 mag=clamp(m,1,5);
 if(mag<1.006)mag=1;
 panX=clamp(x,-M*(mag-1),M*(mag-1));panY=clamp(y,-H*(mag-1)*.5,H*(mag-1)*.5);
 opticsUpdate();clearTimeout(bakeTimer);
 if(final)bake();else bakeTimer=setTimeout(bake,164)
}
function fit(){
 clearTimeout(tapTimer);tapTimer=0;shift=0;
 moveLens(1,0,0,true)
}
function magnify(at,now,ratio,start){
 let m=clamp(start.m*ratio,1,5),r=m/start.m;
 moveLens(m,now.x-M-(at.x-M-start.x)*r,now.y-H/2-(at.y-H/2-start.y)*r)
}
function finger(e){return {x:e.clientX,y:e.clientY}}
function mid(){
 const [a,b]=[...presses.values()];
 return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,dist:max(1,Math.hypot(a.x-b.x,a.y-b.y))}
}
function atRest(){return zoom===way}
function hand(a,busy){return {a,m:mag,x:panX,y:panY,last:a,ts:performance.now(),changed:busy}}
function tapScene(){
 if(duetRole==='guest')return;
 if(!menu.hidden){showMenu(false);return}
 if(mag===1){reveal(!way);return}
 if(tapTimer){fit();return}
 tapTimer=setTimeout(()=>{fit();reveal(!way)},360)
}
function gestures(){
 restore.onclick=fit;
 const target=e=>duetRole!=='guest'&&(e.target===hit||e.target.closest('.photo'));
 world.addEventListener('pointerdown',e=>{
  if((e.pointerType==='mouse'&&e.button!==0)||!target(e)||presses.size>=2)return;
  if(!menu.hidden){showMenu(false);return}
  presses.set(e.pointerId,finger(e));
  shift=0;
  if(presses.size===2){
   suppressPhoto=Infinity;
   if(!atRest()){gesture=null;return}
   clearTimeout(tapTimer);tapTimer=0;
   for(let id of presses.keys())try{hit.setPointerCapture(id)}catch{}
   gesture=hand(mid(),true);return
  }
  if(e.target!==hit){gesture=null;return}
  hit.setPointerCapture(e.pointerId);
  gesture=hand(finger(e),false)
 },true);
 world.addEventListener('pointermove',e=>{
  if(!presses.has(e.pointerId))return;
  let a=finger(e);presses.set(e.pointerId,a);
  const g=gesture;if(!g)return;
  if(presses.size===2){
   if(atRest()){let m=mid();magnify(g.a,m,m.dist/g.a.dist,g)}
   return
  }
  if(Math.hypot(a.x-g.a.x,a.y-g.a.y)>7)g.changed=true;
  if(!g.changed)return;
  clearTimeout(tapTimer);tapTimer=0;
  if(g.m>1){moveLens(g.m,g.x+a.x-g.a.x,g.y+a.y-g.a.y);return}
  advance((g.last.y-a.y)/(.65*H));
  let val=2.6*(a.x-g.last.x)/max(210,R*2),ms=performance.now();
  rot+=val;gal+=val*5;shift=clamp(val*1000/max(16,ms-g.ts),-2.5,2.5);g.ts=ms;g.last=a
 },true);
 function end(e){
  if(!presses.delete(e.pointerId))return;
  if(presses.size){gesture=hand([...presses.values()][0],true);return}
  if(suppressPhoto===Infinity)suppressPhoto=performance.now()+250;
  let click=gesture&&!gesture.changed&&e.type==='pointerup';
  gesture=null;if(click)tapScene();
  else if(mag!==layerMag||panX!==layerX||panY!==layerY){clearTimeout(bakeTimer);bakeTimer=setTimeout(bake,42)}
 }
 for(let event of ['pointerup','pointercancel'])window.addEventListener(event,end,true);
 window.addEventListener('blur',()=>{presses.clear();gesture=null;suppressPhoto=0;clearTimeout(tapTimer);tapTimer=0});
 world.addEventListener('wheel',e=>{
  if(!target(e)||!atRest())return;
  e.preventDefault();const a=finger(e);
  magnify(a,a,exp(-clamp(e.deltaY*(e.deltaMode===1?14:1),-620,620)*.0027),hand(a,true))
 },{passive:false});
 hit.onclick=e=>{if(e.detail===0)tapScene()};
 window.addEventListener('keydown',e=>{
  if(!winterActive||duetRole==='guest'||document.querySelector('dialog[open]'))return;
  if(e.key==='0')fit();
  if(e.key==='+'||e.key==='=')moveLens(mag*1.28,panX,panY);
  if(e.key==='-')moveLens(mag/1.28,panX,panY);
  if(e.key==='ArrowUp')advance(.21);if(e.key==='ArrowDown')advance(-.21)
 })
}
