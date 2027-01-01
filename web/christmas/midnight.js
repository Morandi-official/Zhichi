"use strict";
// One performance per administrator-issued ID. Times are absolute, not a chain of one-second timers.
// No replay on a later New Year's Eve, and no touch data on the room channel.
window.newYearChime=function(root,onStart,onEnd){
 let epoch=Date.UTC(2026,11,31,16),id='original';
 const finish=8000;
 let active=false,watch=false,done=false,fading=false,ready=false;
 let timer,fadeTimer,node,sky,face,second,arc,pearl,clock,previous,focus;
 let width=0,height=0,lastScene=-1,lastT=-Infinity,wasReduced;
 const hands=Array.from({length:60},(_,i)=>'<path d="M150 9v'+(i%5?'4':'10')+'" transform="rotate('+i*6+' 150 150)" stroke-width="'+(i%5?'1':'2')+'"/>').join('');
 // Gilded openwork dial. The two wings, bezels and teardrops are drawn
 // once, only for this performance. Only the illuminated hand advances.
 function keepsake(){
  const glint='<path d="M0 -7 Q.4 -1 5.4 0 Q.4 1 0 7 Q-.4 1 -5.4 0 Q-.4 -1 0 -7" fill="#fffbe4" stroke="none"/>';
  const leaf=(angle,size)=>'<g transform="translate(150 150) rotate('+angle+') translate(0 -147) scale('+size+')">'+
   '<path d="M0 -8 L5 0 0 8 -5 0Z" fill="url(#ny-gem)" stroke="#ffecb1" stroke-width="1.25"/><path d="M0 -7 L0 0 -4 0Z" fill="#fff9ed"/>'+glint+'</g>';
  const half=`<path d="M153 -9 C169 0 175 -5 186 -3 C210 2 204 16 196 12 Q190 7 201 6 Q180 -3 162 10 Q185 0 196 21 Q176 13 162 23" fill="url(#ny-wing)" stroke-width="1.35"/>
   <path d="M156 -6 Q182 12 198 10 M167 -2Q181 -16 211 -8 Q194 -6 184 0 M204 10 Q226 7 236 25 Q217 17 201 23 M222 22Q263 15 279 62 C301 83 301 135 316 145 M223 24 Q267 44 268 75" stroke-width="1"/>
   <path d="M190 4 Q201 -13 215 -8 Q210 2 190 4 M213 14 Q235 3 238 12 Q229 20 213 14 M240 22 Q261 21 258 30 Q249 35 240 22" fill="url(#ny-foil)" stroke-width=".4"/>
   <path d="M234 25 C260 44 271 90 290 91 S317 115 300 121 Q289 123 291 115 Q294 109 299 115 M287 211 Q294 187 309 180 Q300 204 287 211 M264 249 Q255 277 214 285 Q189 288 177 298 C169 308 158 303 158 299" stroke-width="1.3"/>
   <path d="M150 290Q186 319 223 280 Q266 262 285 221 M160 299 Q179 320 211 295 M263 254Q273 241 278 246Q281 251 263 254 M223 288 Q243 278 244 285 Q242 292 223 288" stroke-width=".85"/>
   <g transform="translate(282 69)">${glint}</g><g transform="translate(222 288) scale(.72)">${glint}</g>
   <circle cx="211" cy="299" r="3" fill="url(#ny-pearl)" stroke-width=".6"/>
   <circle cx="265" cy="31" r="3.6" fill="url(#ny-pearl)" stroke-width=".6"/>`;
  return `<svg class="chime-jewel" aria-hidden="true" viewBox="0 0 300 300" fill="none" stroke="url(#ny-foil)" stroke-linecap="round" stroke-linejoin="round">
   <defs>
    <linearGradient id="ny-foil" x2="1" y2=".35"><stop stop-color="#f7bb8c"/><stop offset=".38" stop-color="#fff9cc"/><stop offset=".75" stop-color="#ffd294"/><stop offset="1" stop-color="#fff5d8"/></linearGradient>
    <linearGradient id="ny-gem" x2=".37" y2="1"><stop stop-color="#fff"/><stop offset=".42" stop-color="#a7edff"/><stop offset=".68" stop-color="#b7a5ff"/><stop offset="1" stop-color="#ff9fcf"/></linearGradient>
    <linearGradient id="ny-wing" x2=".3" y2="1"><stop stop-color="#ffd5ee" stop-opacity=".9"/><stop offset="1" stop-color="#ade7ff" stop-opacity=".18"/></linearGradient>
    <radialGradient id="ny-pearl" cx=".33" cy=".25" r=".8"><stop stop-color="white"/><stop offset=".34" stop-color="#fff1ee"/><stop offset=".76" stop-color="#e6a6ce"/><stop offset="1" stop-color="#ad96dd"/></radialGradient>
   </defs>
   ${half}<g transform="translate(300) scale(-1 1)">${half}</g>
   ${[30,60,90,120,150,210,240,270,300,330].map(i=>leaf(i,i%90?.74:1.38)).join('')}
   <g transform="translate(150 0)">
    <path d="M0 -27Q4 -11 21 1 Q8 2 0 25 Q-7 6 -21 1Q-4 -11 0 -27" stroke-width="1.25" fill="url(#ny-foil)"/>
    <path d="M0 -18L13 0 0 16 -13 0Z" fill="url(#ny-gem)" stroke="#aa748f"/>
    <path d="M0 -18L0 0 -13 0Z" fill="#fff9fd" stroke="none"/><path d="M0 0L13 0 0 16Z" fill="#ffc7ec" stroke="none"/>
    <g transform="scale(1.35)">${glint}</g>
   </g>
   <path d="M150 291V305" stroke="#ffdf99"/>
   <path d="M150 302 C150 306 135 318 150 324 C165 318 150 306 150 302Z" fill="url(#ny-gem)" stroke-width="1.4"/>
   <circle cx="150" cy="295" r="5.25" fill="url(#ny-pearl)" stroke-width="1"/>
   <g id="chime-orbit" stroke="none"><circle cx="150" cy="27" r="5.5" fill="url(#ny-pearl)"/><g transform="translate(150 27) scale(1.7)">${glint}</g></g>
  </svg>`
 }
 function wingedLight(side){
  const wing=`<path d="M0 2 C-10 -14 -25 -24 -45 -21 Q-31 -17 -31 -11 C-31 5 -19 13 0 2 M-2 4 C-26 8 -34 24 -16 25 C-6 25 -6 15 -2 4" fill="url(#ny-wing)" stroke="#ffeac5" stroke-width="1.15"/>
    <path d="M-3 2Q-14 -6 -35 -18 M-5 3Q-26 3 -26 -7 M-5 6Q-14 19 -23 20 M-1 1 Q-3 -12 -10 -10" fill="none" stroke="#fff8ca" stroke-width=".8"/><circle cx="-21" cy="-6" r="2.8" fill="#fff2e6"/>`;
  return '<div class="chime-fairy fairy-'+side+'"><svg viewBox="-48 -35 96 70" aria-hidden="true"><g>'+wing+'</g><g transform="scale(-1 1)">'+wing+'</g><path d="M0 -10 Q7 0 0 18 Q-7 0 0 -10" fill="#fffad6"/></svg></div>'
 }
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
    ${wingedLight("a")}${wingedLight("b")}
    <div class="chime-clock">
     <div class="chime-eyebrow">与 你 共 迎 新 岁</div>
     <div class="chime-dial">
      <svg viewBox="0 0 300 300" fill="none" stroke="#ffe4a4" aria-hidden="true">
       <circle cx="150" cy="150" r="148" stroke-width=".6" opacity=".65"/>
       <g opacity=".72">${hands}</g>
       <circle cx="150" cy="150" r="123" stroke-width="1" opacity=".35"/>
       <circle id="chime-hand" transform="rotate(-90 150 150)" cx="150" cy="150" r="123" stroke-width="2.8" stroke-linecap="round" stroke="#ffeab2" stroke-dasharray="772.832"/>
      </svg>
      ${keepsake()}
      <span id="chime-number" aria-live="off"></span>
     </div>
     <div class="chime-date">2026　✦　2027</div>
    </div>
    <div class="chime-wish" hidden>
     <div class="chime-eyebrow">2027</div>
     <div class="chime-brush">新年快乐</div>
     <p>岁岁有今朝，年年有小驰。</p>
    </div>
   </div>
   <div class="chime-tap" hidden>轻点画面，回到画卷</div>`;
  root.appendChild(node);
  face=node.querySelector('.chime-clock');
  second=node.querySelector('#chime-number');arc=node.querySelector('#chime-hand');
  pearl=node.querySelector('#chime-orbit');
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
  node=sky=face=second=arc=pearl=previous=focus=null;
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
   const left=(reduce?n*1000:-t)/10000;
   arc.style.strokeDashoffset=String(772.832*(1-left));
   pearl.setAttribute('transform','rotate('+360*left+' 150 150)')
  }else{
   if(!face.hidden){
    face.hidden=true;
    const wish=node.querySelector('.chime-wish');
    wish.style.setProperty('--since',-t+'ms');wish.hidden=false;
    node.setAttribute('aria-label','2027 新年快乐')
   }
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
  schedule(event){
   const next=event?.id??null;
   // Reconnects must not replay a dismissed wish. A replacement, even
   // with the same target, owns its own animation and dismissal state.
   if(next===id){arm();return}
   clear();id=next;epoch=event?.target??0;done=!event;
   arm()
  },
  active(value){active=value;if(!value)clear();else arm()},
  visibility:arm,
  visible:()=>!!node,
  back(){if(!node)return false;fade();return true}
 }
};
