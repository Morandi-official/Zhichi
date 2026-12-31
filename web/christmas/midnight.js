"use strict";
// One live performance. Times are absolute, not a chain of one-second timers.
// No replay on a later New Year's Eve, and no touch data on the room channel.
window.newYearChime=function(root,onStart,onEnd){
 const epoch=Date.UTC(2026,11,31,16),finish=8000;
 let active=false,watch=false,done=false,fading=false,ready=false;
 let timer,fadeTimer,node,sky,face,second,arc,clock,previous,focus;
 let width=0,height=0,lastScene=-1,lastT=-Infinity,wasReduced;
 const hands=Array.from({length:60},(_,i)=>'<path d="M150 9v'+(i%5?'4':'10')+'" transform="rotate('+i*6+' 150 150)" stroke-width="'+(i%5?'1':'2')+'"/>').join('');
 const blessings=['岁岁有今朝，年年有你。','愿星月常相照，你我常相伴。','愿新岁山河明朗，前路有你。'];
 function elapsed(){
  const stamp=clock?.();
  return (Number.isFinite(stamp)?stamp:Date.now())-epoch
 }
 function mount(){
  node=document.createElement('div');
  node.id='ny-midnight';
  node.setAttribute('role','dialog');node.setAttribute('aria-modal','true');
  node.setAttribute('aria-label','跨年时刻');
  node.tabIndex=-1;
  node.innerHTML=`
   <canvas aria-hidden="true"></canvas>
   <div class="chime-content">
    <div class="chime-clock">
     <div class="chime-eyebrow">与 你 共 迎 新 岁</div>
     <div class="chime-dial">
      <svg viewBox="0 0 300 300" fill="none" stroke="#ffe4a4" aria-hidden="true">
       <circle cx="150" cy="150" r="148" stroke-width=".6" opacity=".65"/>
       <g opacity=".72">${hands}</g>
       <circle cx="150" cy="150" r="123" stroke-width="1" opacity=".35"/>
       <circle id="chime-hand" transform="rotate(-90 150 150)" cx="150" cy="150" r="123" stroke-width="2.8" stroke-linecap="round" stroke="#ffeab2" stroke-dasharray="772.832"/>
      </svg>
      <span id="chime-number" aria-live="off"></span>
     </div>
     <div class="chime-date">2026　✦　2027</div>
    </div>
    <div class="chime-wish" hidden>
     <div class="chime-eyebrow">2027</div>
     <div class="chime-brush">新年快乐</div>
     <p></p>
    </div>
   </div>
   <div class="chime-tap" hidden>轻点画面，回到画卷</div>`;
  root.appendChild(node);
  face=node.querySelector('.chime-clock');
  second=node.querySelector('#chime-number');arc=node.querySelector('#chime-hand');
  sky=new MidnightSky(node.querySelector('canvas'));
  previous=[...root.children].filter(child=>child!==node&&!child.inert);
  focus=document.activeElement;
  for(const child of previous)child.inert=true;
  root.classList.add('ny-chiming');
  onStart();node.focus({preventScroll:true});
  node.onclick=e=>{e.stopPropagation();if(ready)fade()};
  node.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(ready)fade()}}
 }
 function clear(){
  clearTimeout(timer);clearTimeout(fadeTimer);watch=false;
  if(!node)return;
  sky.dispose();node.remove();
  for(const child of previous)child.inert=false;
  root.classList.remove('ny-chiming');onEnd();
  if(active&&focus?.isConnected)focus.focus?.({preventScroll:true});
  node=sky=face=second=arc=previous=focus=null;
  fading=ready=false;width=height=0;lastScene=-1;lastT=-Infinity
 }
 function fade(){
  if(fading||!node)return;
  done=true;fading=true;watch=false;
  node.classList.add('chime-out');root.classList.remove('ny-chiming');
  fadeTimer=setTimeout(clear,wasReduced?0:720)
 }
 function arm(){
  clearTimeout(timer);watch=false;
  if(!active||document.hidden||done)return;
  const t=elapsed();
  if(t < -11500){
   if(node)clear();
   // Re-check after a clock correction, without polling on every frame.
   timer=setTimeout(arm,Math.min(60000,-t-10500))
  }else if(t<finish||node)watch=true
 }
 function frame(w,h,scene,reduce){
  if(!watch||!w||!h)return;
  const raw=elapsed();
  if(raw < -10000&&!node){if(raw < -11500)arm();return}
  if(raw>=finish&&!node){watch=false;return}
  if(raw>=600000){done=true;clear();return}
  if(!node)mount();
  // A new time sample must never repeat a number or restart the fireworks.
  const t=Math.max(raw,lastT),resize=width!==w||height!==h;
  if(resize){width=w;height=h;sky.resize(w,h)}
  if(t<0){
   const n=Math.ceil(-t/1000);
   if(second.textContent!==String(n)){
    second.textContent=String(n);node.setAttribute('aria-label','新年倒计时 '+n+' 秒');
    if(!reduce&&second.animate)second.animate([
     {opacity:.42,transform:'scale(1.25)',filter:'blur(3px)'},
     {opacity:1,transform:'scale(1)',filter:'blur(0px)',offset:.34},
     {opacity:1,transform:'scale(.96)',filter:'blur(0px)'}
    ],{duration:940,delay:-(n*1000+t),easing:'ease-out',fill:'forwards'})
   }
   arc.style.strokeDashoffset=String(772.832*(1+(reduce?-n*1000:t)/10000))
  }else{
   if(!face.hidden){
    face.hidden=true;
    const wish=node.querySelector('.chime-wish');
    wish.style.setProperty('--since',-t+'ms');wish.hidden=false;
    node.setAttribute('aria-label','2027 新年快乐')
   }
   if(lastT<0||scene!==lastScene)node.querySelector('.chime-wish p').textContent=blessings[scene];
   if(!ready&&t>=finish){
    ready=true;node.querySelector('.chime-tap').hidden=false;
    node.setAttribute('aria-label','新年快乐，轻点画面回到画卷')
   }
  }
  if(resize||scene!==lastScene||reduce!==wasReduced||(!reduce&&lastT<12000))
   sky.draw(Math.min(t/1000,12),scene,reduce);
  wasReduced=reduce;lastT=t;lastScene=scene
 }
 return {
  frame,
  setClock(fn){clock=fn;arm()},
  active(value){active=value;if(!value)clear();else arm()},
  visibility:arm,
  visible:()=>!!node,
  back(){if(!node)return false;fade();return true}
 }
};
