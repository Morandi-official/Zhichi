"use strict";
const menu=$('#themePanel'),title=$('#heading'),act=$('#act'),hit=$('#hit');
function reveal(to){
 if(mag>1)fit();way=to?1:0;
 act.textContent=way?'上滑穿越星系 · 轻点返回':'轻触绽放 · 双指缩放';
 hit.ariaLabel=act.textContent;
}
let isSky=false;
function words(){
 if((zoom>.5)===isSky)return;
 isSky=zoom>.5;
 byline.hidden=!isSky;byline.textContent='星空影像 · '+credits[v]+' · CC BY 4.0';
 $('#heading b').textContent=isSky?'Starlight Memories':'Merry Christmas';
 $('#heading small').textContent=isSky?skyNames[v]:'星愿圣诞';
}
let lastStamp,raf,shift=0,light=0,slowSamples=0,animD=1;
function motionResolution(){
 // Only moving particles lower fill rate on persistently slow GPUs. Photos,
 // the sky exposure, branches, foreground text and touch bounds stay native.
 animD=light?min(D,sqrt((light===2?145000:1150000)/(W*H))):D;
 front.width=stage.width=Math.round(W*animD);
 front.height=stage.height=Math.round(H*animD)
}
function letterOpen(){return duetRole==='solo'&&post.open()}
// A software compositor can keep the camera readback waiting behind
// consecutive particle passes. Judge raw animation callbacks, not the
// spacing we deliberately introduce when the GPU is overloaded.
let motionStamp=0,severe=0,coolFrame=0,healthySince=0;
function motionReady(ms){
 const gap=motionStamp?ms-motionStamp:0;
 motionStamp=ms;
 if(light===2){
  if(!gap||gap>45)healthySince=0;
  else if(!healthySince)healthySince=ms;
  else if(ms-healthySince>=4000){
   light=1;severe=0;healthySince=0;motionResolution();return true
  }
  return ms>=coolFrame
 }
 if(light===1){
  if(gap>65)healthySince=0;
  else if(!healthySince)healthySince=ms;
  else if(ms-healthySince>=4000){
   light=0;slowSamples=0;healthySince=0;motionResolution()
  }
 }
 severe=clamp(severe+(gap>250?2:gap>145?1:-1),0,4);
 if(severe===4){light=2;healthySince=0;motionResolution()}
 return true
}
function tick(ms){
 if(!winterActive||document.hidden)return;
 if(!motionReady(ms)){raf=requestAnimationFrame(tick);return}
 const elapsed=lastStamp?clamp((ms-lastStamp)/1000,0,.4):0,dt=min(.095,elapsed);
 lastStamp=ms;
 if(letterOpen()){raf=requestAnimationFrame(tick);return}
 if(!light){
   slowSamples=clamp(slowSamples+(elapsed>.065?1:-1),0,7);
   if(slowSamples===7){light=1;motionResolution()}
 }
 const red=reduce.matches;
 if(!red)clock+=dt;
 if(duetRole!=='guest'&&zoom!==way){
  zoom=clamp(zoom+elapsed*(way?1:-1)/(red?.22:way?4.55:3.32));
  prog=S(0,1,zoom);moveCamera();words();

 }
 if(!red||zoom!==way||shift){
  shift*=exp(-dt*5);if(abs(shift)<.0002)shift=0;
  rot+=shift*dt;
 }
 coast(dt);followTick(dt);
 const theta=rot+clock*[.088,.151,.094][v];
 paintGPU(theta);atmosphere(ctx,theta,dt);place(zoom);post.update(elapsed*1000);
 if(light===2)coolFrame=performance.now()+105;
 raf=requestAnimationFrame(tick)
}
function setup(){
 const oldW=W,oldH=H; W=world.clientWidth;H=world.clientHeight;
 if(!W||!H)return;
 if(oldW&&oldH){panX*=W/oldW;panY*=H/oldH}
 M=W*.5;D=min(devicePixelRatio||1,3,sqrt(6750000/(W*H)));
 R=min(W*.39,H*.247);L=H*(H<610?.594:W/H<.8&&H<780?.508:.544);
 T=H*.779-L;Y=T+.49*L;
 geometry();layerMag=1;layerX=layerY=0;presses.clear();gesture=null;suppressPhoto=0;
 const skyD=min(3,max(1.5,D),sqrt(6990000/(W*H)));
 motionResolution();
 background(surface(back,W,H,D),W,H,v);fillShape(surface(branches,W,H,D),W,H,v);primeSpace(surface(space,W,H,skyD),W,H,v);
 moveCamera();
 flags();cosmos();moveLens(mag,panX,panY,mag!==1);
}
function themeChange(n){
 showMenu(false);v=n;document.body.dataset.v=v;$('#theme span').textContent=names[v];
 document.title=names[v]+' · 星愿圣诞';
 [...menu.children].forEach((b,i)=>b.setAttribute('aria-current',String(i===v)));
 isSky=zoom<=.5;words();mag=1;panX=panY=forward=goal=0;rot=shift=0;build();upload();setup();place(zoom);
}
function showMenu(yes){menu.hidden=!yes;$('#theme').setAttribute('aria-expanded',String(yes))}
function makeMenu(){
 for(let i=0;i<3;i++){
  let b=C('button');
  b.innerHTML='<img alt="" src="data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="'+['#132d50','#12485e','#4c2554'][i]+'"/><g fill="'+acc[i]+'"><path d="m32 3 1.9 6.1 6.1 2-6.1 2-2 6.1-2-6.1-6.1-2 6.1-2Z"/><circle cx="10" cy="18" r="1.7"/><circle cx="53" cy="32" r="2"/></g><path d="M32 19Q13 35 37 30T29 42T34 54T16 55" stroke="'+acc[i]+'" fill="none" stroke-width="2.3"/><path d="M32 19 11 54H54Z" fill="'+icy[i]+'" opacity=".45"/></svg>')+'"><i>'+('ABC'[i])+'</i>'+names[i];
  b.onclick=()=>{if(i!==v)themeChange(i);else showMenu(false)};menu.appendChild(b)
 }
}
$('#theme').onclick=()=>showMenu(menu.hidden);
document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!e.target.closest('#theme,#themePanel,#hit'))showMenu(false)});
act.onclick=()=>reveal(!way);
function hide(flag){document.body.classList.toggle('clean',flag);$('#showUI').hidden=!flag;showMenu(false)}
$('#clean').onclick=()=>hide(true);$('#showUI').onclick=()=>hide(false);
$('#full').hidden=!document.fullscreenEnabled&&!document.webkitFullscreenEnabled;
$('#full').onclick=async()=>{try{
 if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
 else await (document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen).call(document.documentElement)
 }catch{hide(true)}};
document.addEventListener('keydown',e=>{
 if(!winterActive||document.querySelector('dialog[open]'))return;
 if(e.key==='Escape'){
  // Returning activates the New Year window listener in this same event.
  e.preventDefault();e.stopPropagation();if(!dismissLayer())onCommand('exit');return
 }
 if(duetRole==='guest')return;
 if(['a','b','c'].includes(e.key.toLowerCase()))themeChange('abc'.indexOf(e.key.toLowerCase()));
 if(e.key===' '&&e.target===document.body){e.preventDefault();reveal(!way)}
});
let resizeTimer;
window.addEventListener('resize',()=>{if(!winterActive)return;clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(W!==world.clientWidth||H!==world.clientHeight)setup()},125)});
document.addEventListener('visibilitychange',()=>{lastStamp=motionStamp=severe=healthySince=coolFrame=0;if(!winterActive||document.hidden){cancelAnimationFrame(raf)}else{cancelAnimationFrame(raf);raf=requestAnimationFrame(tick)}});
function init(){
 try{setupGPU()}catch(e){
  console.warn('低功耗绘制模式');
  let replacement=C('canvas');stage.replaceWith(replacement);replacement.id='shader';stage=replacement;cpu=stage.getContext('2d');gl=null
 }
 makeMenu();gestures();themeChange(v)
}
// Keep this archive mounted so uploaded files survive a round trip. No
// gestures, delayed zoom rasterisation or flight ticks outside the archive.
let winterReady=false;
function winterMode(on,scene=v){
 if(winterActive===on)return;
 winterActive=on;
 lastStamp=motionStamp=severe=healthySince=coolFrame=0;
 cancelAnimationFrame(raf);
 if(!on){
  clearTimeout(resizeTimer);clearTimeout(bakeTimer);clearTimeout(tapTimer);
  tapTimer=shift=suppressPhoto=0;presses.clear();gesture=null;
  post.close();viewer.close();edit.close();hide(false);
  return
 }
 if(!winterReady){v=scene;init();winterReady=true}
 else if(v!==scene)themeChange(scene);
 else{
  document.title=names[v]+' · 星愿圣诞';
  if(W!==world.clientWidth||H!==world.clientHeight)setup();
  else bake()
 }
 tick(performance.now())
}
