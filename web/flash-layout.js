import {icon} from './platform.js';
import {cabinet} from './games/flash/cabinet.js';
import {isTablet} from './games/flash/tablet.js';
import {layout,paint,overprint,press,reset} from './games/flash/pad.js';
import {stickLevel,stickSize,controlKey,corners,customPositions,freeControl,moveControl,scaleControl} from './games/flash/custom.js';

// This preview has its own pad, audio state and editable copy of the
// preferences. No trial inputs can reach a running movie or the network.
export function arrangeFlash(root,id,initial,session,save){
 const panel=cabinet[id],fx={mem:{},solo:session?.solo??true},pic=new Image();
 root.style.setProperty('--fa-ink',panel?.tint||'#76e7ff');
 root.setAttribute('aria-modal','true');
 root.innerHTML=`<div class="fa-box">
  <canvas class="fa-board" tabindex="0" aria-label="拖动按键调整位置，也可用方向键微调，加减键缩放"></canvas>
  <section class="fa-tools">
   <div class="fa-head"><h2>${icon('game',21)}按键布局</h2>
    <button class="fa-try" aria-pressed="false">试手感</button></div>
   <div class="fa-options" role="group" aria-label="选择按键"></div>
   <div class="fa-size">
    <button class="fa-less" aria-label="缩小按键">−</button>
    <input class="fa-range" aria-label="按键大小" type="range" min="60" max="160" step="1">
    <button class="fa-more" aria-label="放大按键">+</button>
    <output></output>
   </div>
   <p class="fa-tip" role="status"></p>
   <div class="fa-footer">
    <button data-action="close">取消</button>
    <button class="fa-reset">${icon('redo',16)}恢复默认</button>
    <button class="fa-save">保存</button>
   </div>
  </section>
 </div>`;
 const find=s=>root.querySelector(s),box=find('.fa-box'),board=find('canvas'),ctx=board.getContext('2d');
 const tools=find('.fa-tools'),options=find('.fa-options'),trial=find('.fa-try'),tip=find('.fa-tip');
 const slider=find('.fa-range'),out=find('output'),less=find('.fa-less'),more=find('.fa-more');
 let draft=initial,l,turn,W,H,zoom,buttons,selected='stick',drag=null,testing=false,issue='';
 const current=()=>buttons.find(b=>controlKey(l,b)===selected);
 const actual=()=>100*current().r/current().baseR;
 const percent=()=>selected==='stick'?stickLevel(actual()):Math.round(actual());
 const warning='位置重叠了，请把按键移开';
 function tabs(){
  for(const b of buttons){
   const tab=document.createElement('button');
   tab.textContent=b.text;tab.dataset.control=controlKey(l,b);
   tab.onclick=()=>{
    if(drag||testing)return;
    selected=tab.dataset.control;issue='';render()
   };
   options.append(tab)
  }
  options.classList.toggle('two',buttons.length===4)
 }
 // The movie is a legal placement area too. Hide tools during a drag,
 // then choose a dock clear of the selected control after release.
 function dock(){
  const s=H/720,a=current(),{left,right,top,bottom}=l.safe;
  const w=tools.offsetWidth*zoom/2,h=tools.offsetHeight*zoom/2;
  const x0=left*s+w+5,x1=W-right*s-w-5,y0=top*s+h+5,y1=H-bottom*s-h-5;
  const xs=[(x0+x1)/2,x0,x1],ys=testing?[y0,y1,(y0+y1)/2]:[(y0+y1)/2,y0,y1];
  let cost=Infinity;
  for(const x of xs)for(const y of ys){
   let score=0;
   for(const b of buttons){
    const distance=Math.hypot(Math.max(0,Math.abs(b.x*s-x)-w),Math.max(0,Math.abs(b.y*s-y)-h));
    const cover=Math.max(0,(b.r+10)*s-distance);
    if(cover)score+=cover+(b===a&&!testing?10000:0)
   }
   if(score>=cost)continue;
   cost=score;tools.style.left=x+'px';tools.style.top=y+'px';
   if(!cost)return
  }
 }
 function circle(x,y,r){ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI)}
 function draw(){
  paint(ctx,id,fx,l,{host:true,latency:0,sound:!fx.mem.mute});
  if(pic.naturalWidth)ctx.drawImage(pic,l.x,l.y,l.w,l.h);
  ctx.fillStyle=testing?'#06091e55':'#06091e94';ctx.fillRect(0,0,l.L,720);
  ctx.save();
  for(const [i,b] of corners(l).entries()){
   circle(b.x,b.y,b.r);ctx.fillStyle='#11192bbd';ctx.fill();
   ctx.strokeStyle='#e0e8ff66';ctx.lineWidth=2;ctx.stroke();
   ctx.fillStyle='#e0e8ffcc';ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.font='bold 27px sans-serif';ctx.fillText(i?(fx.solo?'观战':'聊天'):'菜单',b.x,b.y,62)
  }
  ctx.restore();
  overprint(ctx,l,fx,!testing);
  if(testing)return;
  const b=current(),r=b.r*(l.ice&&b.k===16?1.16:1)+8;
  ctx.strokeStyle=ctx.fillStyle=issue?'#ff8480':'#fff8c4';
  ctx.lineWidth=4;circle(b.x,b.y,r);ctx.stroke();
  for(let n=0;n<4;n++){
   const angle=(n+.5)*Math.PI/2;
   circle(b.x+r*Math.cos(angle),b.y+r*Math.sin(angle),6);ctx.fill()
  }
 }
 function render(redock=true){
  draw();
  const pct=percent(),min=selected==='stick'?0:60;
  slider.min=min;slider.max=min+100;
  slider.value=pct;out.textContent=pct+'%';
  slider.style.setProperty('--fill',(pct-min)+'%');
  slider.setAttribute('aria-valuetext',current().text+' '+pct+'%');
  less.disabled=pct<=min;more.disabled=pct>=min+100;
  for(const tab of options.children)tab.setAttribute('aria-pressed',tab.dataset.control===selected);
  tools.classList.toggle('testing',testing);
  trial.setAttribute('aria-pressed',testing);
  trial.textContent=testing?'继续调整':'试手感';
  tip.textContent=issue||(selected==='stick'?'50% 为默认大小，拖动可调整位置':'拖动改位置，双指或滑杆调大小');
  tip.classList.toggle('bad',!!issue);
  if(redock)dock()
 }
 function resize(){
  const w=root.clientWidth,h=root.clientHeight;
  if(!w||!h)return;
  turn=h>w&&!isTablet();W=turn?h:w;H=turn?w:h;
  box.style.width=W+'px';box.style.height=H+'px';box.classList.toggle('turned',turn);
  board.width=Math.round(W*720/H);board.height=720;
  const safe={},raw=session?.fx.safe||window.duoSafeInsets||{};
  const keys=['left','top','right','bottom'];
  keys.forEach((key,i)=>{
   const from=turn&&!session?keys[(i+1)%4]:key;
   safe[key]=(raw[from]||0)*720/(session?.H||H)
  });
  l=panel?panel.fit(board.width,720,safe,draft):layout(id,board.width,720,safe,draft);
  buttons=[l.stick,...l.buttons];
  if(!options.children.length)tabs();
  zoom=Math.min(2.85,Math.max(1,(l.tablet?Math.min(W,H):H)/580));
  const width=Math.min(344,Math.max(216,W*.38/zoom),(W-(l.safe.left+l.safe.right)*H/720-10)/zoom);
  const height=(H*(1-(l.safe.top+l.safe.bottom)/720)-10)/zoom;
  tools.style.setProperty('--fa-zoom',zoom);
  tools.style.setProperty('--fa-width',width+'px');
  tools.style.maxHeight=height+'px';
  tools.classList.toggle('small',width<264||height<300);
  tools.classList.remove('moving');
  reset(fx);drag=null;issue='';render()
 }
 function point(e){
  const b=board.getBoundingClientRect();
  return turn?[(e.clientY-b.top)*l.L/b.height,(b.right-e.clientX)*720/b.width]:
    [(e.clientX-b.left)*l.L/b.width,(e.clientY-b.top)*720/b.height]
 }
 function test(e,type){
  const [x,y]=point(e),ev={id:e.pointerId,type,x,y};
  const result=panel?panel.touch(fx,l,ev):press(id,fx,l,ev);
  if(result==='sound')fx.mem.mute=!fx.mem.mute;
  draw()
 }
 function hit(x,y){
  let best=Infinity,found;
  for(const b of buttons){
   const dx=Math.abs(x-b.x),dy=Math.abs(y-b.y);
   const d=l.ice&&b.k===16?Math.max(dx,dy,(dx+dy)*.625):Math.hypot(dx,dy);
   if(d<b.r+11&&d/b.r<best){found=b;best=d/b.r}
  }
  return found
 }
 board.onpointerdown=e=>{
  if(e.button!==0)return;
  const pid=e.pointerId,[x,y]=point(e);
  if(testing){board.setPointerCapture(pid);test(e,'down');return}
  if(drag){
   if(drag.pinch||issue)return;
   const distance=Math.hypot(drag.x-x,drag.y-y);
   if(distance<16)return;
   board.setPointerCapture(pid);
   drag.pinch={pid,x,y,distance,size:actual(),before:{...current()}};
   tools.classList.add('moving');return
  }
  const b=hit(x,y);if(!b)return;
  board.setPointerCapture(pid);
  selected=controlKey(l,b);issue='';
  drag={pid,x,y,dx:x-b.x,dy:y-b.y,before:{...b}};render(false)
 };
 board.onpointermove=e=>{
  if(testing){if(board.hasPointerCapture(e.pointerId))test(e,'move');return}
  if(!drag)return;
  const {pid,pinch}=drag,[x,y]=point(e),b=current();
  if(pid===e.pointerId){drag.x=x;drag.y=y}
  else if(pinch?.pid===e.pointerId){pinch.x=x;pinch.y=y}
  else return;
  tools.classList.add('moving');
  if(pinch){
   const d=Math.hypot(drag.x-pinch.x,drag.y-pinch.y);
   Object.assign(b,pinch.before);
   issue=scaleControl(l,b,Math.round(pinch.size*d/pinch.distance))?'':warning
  }else{
   moveControl(l,b,x-drag.dx,y-drag.dy);
   issue=freeControl(l,b)?'':warning
  }
  draw()
 };
 board.onpointerup=board.onpointercancel=board.onlostpointercapture=e=>{
  const up=e.type==='pointerup';
  if(testing){test(e,up?'up':'cancel');return}
  if(!drag||drag.pid!==e.pointerId&&drag.pinch?.pid!==e.pointerId)return;
  if(up)board.onpointermove(e);
  if(!up||issue)Object.assign(current(),drag.before);
  else draft=customPositions(l);
  drag=null;tools.classList.remove('moving');render()
 };
 function scale(value,redock=true){
  if(testing||drag)return;
  issue=scaleControl(l,current(),selected==='stick'?stickSize(value):value)?'':warning;
  if(!issue)draft=customPositions(l);
  render(redock)
 }
 slider.oninput=()=>scale(+slider.value,false);
 slider.onchange=dock;
 less.onclick=()=>scale(percent()-5);
 more.onclick=()=>scale(percent()+5);
 trial.onclick=()=>{
  if(drag)return;
  testing=!testing;reset(fx);issue='';render()
 };
 find('.fa-reset').onclick=()=>{
  if(drag)return;
  selected='stick';draft=null;testing=false;resize()
 };
 find('.fa-save').onclick=()=>{if(!drag&&!testing)save(draft)};
 root.onkeydown=e=>{
  if(e.key==='Tab'){
   const focus=[...root.querySelectorAll('canvas,button:not(:disabled),input')].filter(a=>a.offsetWidth);
   const i=focus.indexOf(document.activeElement);
   e.preventDefault();focus[(i+(e.shiftKey?-1:1)+focus.length)%focus.length].focus();return
  }
  if(testing||drag||e.target===slider||e.metaKey||e.ctrlKey||e.altKey)return;
  const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(Object.hasOwn(arrows,e.key)){
   const b=current(),before={...b},[dx,dy]=arrows[e.key],step=e.shiftKey?16:3;
   moveControl(l,b,b.x+dx*step,b.y+dy*step);
   issue=freeControl(l,b)?'':warning;
   if(issue)Object.assign(b,before);else draft=customPositions(l);
   render()
  }else if(['+','=','-'].includes(e.key))scale(percent()+(e.key==='-'?-5:5));
  else return;
  e.preventDefault();e.stopPropagation()
 };
 pic.onload=()=>{if(l&&root.isConnected)draw()};pic.src='previews/'+id+'-2.webp';
 resize();board.focus({preventScroll:true});
 return resize
}
