import {stickSize,stickLevel} from './custom.js';
import {isTablet} from './tablet.js';
import {layout,paint,overprint,fitAction,fitStick,fitUtility,alignUtilities,positions,fits,press,reset,scaleMax,sizeControl} from './pad.js';

// All positions are in the same 720-high coordinates used during play.
// The editor owns its draft, including any neighbouring buttons moved
// to make space for a larger one. Cancel never writes preferences.
export function arrange(root,initial,session,save){
 const find=s=>root.querySelector(s),board=find('canvas'),box=find('.ba-box');
 const tools=find('.ba-tools'),tip=find('.ba-tip'),ctx=board.getContext('2d');
 const slider=find('.ba-range'),out=find('output'),trial=find('.ba-try');
 const less=find('.ba-less'),more=find('.ba-more'),tabs=[...root.querySelectorAll('[data-control]')];
 const fx={mem:{},solo:session?.solo??true},backdrop=new Image();
 let draft=initial,drag=null,l,turn,invalid=false,testing=false,selected=3,sound=true;
 const control=i=>i===3?l.stick:i===4?l.pause:i===5?l.sound:l.action[i];
 const actual=()=>control(selected).r*100/l.base[selected].r;
 const percent=()=>selected===3?stickLevel(actual(),scaleMax(l,3)):Math.round(actual());
 const warn='按键太近，请拉开距离';
 const config=()=>({action:l.action.slice(),stick:l.stick,pause:l.pause,sound:l.sound});
 function zone(x,y,w,h,focus){
  ctx.fillStyle=focus?'#ffcb681c':'#f9d48209';ctx.fillRect(x,y,w,h);
  ctx.setLineDash([8,8]);ctx.strokeStyle=focus?'#fbd58f':'#edd2b285';ctx.lineWidth=2;
  ctx.strokeRect(x,y,w,h);ctx.setLineDash([])
 }
 function render(){
  if(!l)return;
  const {zone:z}=l;
  paint(ctx,'blade',fx,l,{host:true,latency:0,sound});
  if(backdrop.naturalWidth)ctx.drawImage(backdrop,l.x,l.y,l.w,l.h);
  ctx.fillStyle='#09071888';ctx.fillRect(0,0,board.width,board.height);
  if(!testing){
   const leftTop=selected===5?l.top:z.joyTop,rightTop=selected===4?l.top:z.top;
   zone(z.left+3,leftTop,z.end-z.left-4,z.bottom-leftTop,selected===3||selected===5);
   zone(z.start,rightTop,z.right-z.start-2,z.bottom-rightTop,selected<3||selected===4)
  }
  overprint(ctx,l,fx,!testing);
  if(!testing){
   const a=control(selected);
   ctx.beginPath();ctx.arc(a.x,a.y,a.r+8,0,2*Math.PI);ctx.lineWidth=4;
   ctx.strokeStyle=invalid?'#ff7a7e':'#ffeca1';ctx.stroke();
   ctx.fillStyle=ctx.strokeStyle;
   for(let n=0;n<4;n++){
    const angle=(n+.5)*Math.PI/2;
    ctx.beginPath();ctx.arc(a.x+(a.r+8)*Math.cos(angle),a.y+(a.r+8)*Math.sin(angle),6,0,2*Math.PI);ctx.fill()
   }
  }
  const value=percent(),min=selected===3?0:60,max=selected===3?100:scaleMax(l,selected);
  for(const tab of tabs)tab.setAttribute('aria-pressed',+tab.dataset.control===selected);
  slider.min=min;slider.max=max;slider.value=value;slider.setAttribute('aria-valuetext',value+'%');
  slider.style.setProperty('--fill',100*(value-min)/(max-min)+'%');
  out.textContent=value+'%';less.disabled=value<=min;more.disabled=value>=max;
  tip.textContent=invalid?warn:testing?'按住左侧试摇杆，同时点按右侧按键':
    selected===3?'50% 为默认大小，实战落指固定中心':'拖动调整位置，双指或滑杆调大小';
  tip.classList.toggle('bad',invalid);
  tools.classList.toggle('testing',testing);
  trial.setAttribute('aria-pressed',testing);
  trial.textContent=testing?'继续调整':'试手感'
 }
 function resize(){
  const w=root.clientWidth,h=root.clientHeight;
  turn=h>w&&!isTablet();
  const W=turn?h:w,H=turn?w:h;
  if(!W||!H)return;
  box.style.width=W+'px';box.style.height=H+'px';
  box.classList.toggle('ba-turned',turn);box.classList.toggle('small',W<680||H<310);
  board.width=Math.round(W*720/H);board.height=720;
  const safe=session?.fx.safe||(isTablet()?window.duoSafeInsets:null),scaled={};
  if(safe)for(const k of ['left','top','right','bottom'])scaled[k]=(safe[k]||0)*720/(session?.H||H);
  l=layout('blade',board.width,720,scaled,draft);
  tools.style.top=l.tablet&&l.dock?100*(l.y+l.h/2)/720+'%':'';
  reset(fx);drag=null;invalid=false;render()
 }
 function point(e){
  const b=board.getBoundingClientRect();
  return turn?[(e.clientY-b.top)*l.L/b.height,(b.right-e.clientX)*720/b.width]:
   [(e.clientX-b.left)*l.L/b.width,(e.clientY-b.top)*720/b.height]
 }
 function test(e,type){
  const [x,y]=point(e);
  if(press('blade',fx,l,{id:e.pointerId,type,x,y})==='sound')sound=!sound;
  render()
 }
 function adjust(value){
  if(drag||testing)return;
  invalid=!sizeControl(l,selected,selected===3?stickSize(+value,scaleMax(l,3)):+value);
  if(!invalid)draft=positions(l);
  render()
 }
 board.onpointerdown=e=>{
  const id=e.pointerId,[x,y]=point(e);
  if(testing){board.setPointerCapture(id);test(e,'down');return}
  if(drag){
   if(drag.pinch||invalid)return;
   const distance=Math.hypot(drag.x-x,drag.y-y);
   if(distance<14)return;
   board.setPointerCapture(id);
   drag.pinch={id,x,y,distance,size:actual(),before:config()};return
  }
  const i=[4,5,3,0,1,2].find(i=>{
   const a=control(i);return Math.hypot(x-a.x,y-a.y)<a.r+7
  });
  if(i===undefined)return;
  board.setPointerCapture(id);selected=i;invalid=false;
  const a=control(i);
  drag={id,x,y,dx:x-a.x,dy:y-a.y,before:config()};render()
 };
 board.onpointermove=e=>{
  if(testing){if(board.hasPointerCapture(e.pointerId))test(e,'move');return}
  if(!drag)return;
  const {id,pinch}=drag,[x,y]=point(e);
  if(id===e.pointerId){drag.x=x;drag.y=y}
  else if(pinch?.id===e.pointerId){pinch.x=x;pinch.y=y}
  else return;
  if(pinch){
   const length=Math.hypot(drag.x-pinch.x,drag.y-pinch.y);
   Object.assign(l,pinch.before);
   invalid=!sizeControl(l,selected,Math.round(length*pinch.size/pinch.distance))
  }else{
   const a=control(selected),cx=x-drag.dx,cy=y-drag.dy;
   if(selected>=4)invalid=!fitUtility(l,selected,cx,cy);
   else{
    if(selected===3)l.stick=fitStick(l,a,cx,cy);
    else l.action[selected]=fitAction(l,a,cx,cy);
    invalid=!fits(l.action);
    if(!invalid)alignUtilities(l)
   }
  }
  render()
 };
 board.onpointerup=board.onpointercancel=board.onlostpointercapture=e=>{
  const up=e.type==='pointerup';
  if(testing){test(e,up?'up':'cancel');return}
  if(!drag||drag.id!==e.pointerId&&drag.pinch?.id!==e.pointerId)return;
  if(up)board.onpointermove(e);
  if(invalid||!up)Object.assign(l,drag.before);
  else draft=positions(l);
  drag=null;invalid=false;render()
 };
 for(const tab of tabs)tab.onclick=()=>{
  if(drag)return;
  selected=+tab.dataset.control;invalid=false;render()
 };
 slider.oninput=()=>adjust(slider.value);
 less.onclick=()=>adjust(percent()-5);
 more.onclick=()=>adjust(percent()+5);
 trial.onclick=()=>{if(!drag){testing=!testing;reset(fx);invalid=false;render()}};
 find('.ba-reset').onclick=()=>{draft=null;testing=false;selected=3;resize()};
 find('.ba-save').onclick=()=>{if(!drag)save(draft)};
 backdrop.onload=render;backdrop.src='previews/blade-2.webp';
 resize();
 return resize
}
