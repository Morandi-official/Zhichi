"use strict";
(()=>{
 const ny=document.getElementById('ny');
 const scenes=[
  {name:'雪桥烟火',title:'岁岁欢喜',image:'river',aspect:1.25,ax:.5,ay:.32,focus:[.5,.25,.06,.707],
   lines:['爆竹声中一岁除，','春风送暖入屠苏。'],author:'宋 · 王安石《元日》',
   note:['想和你站在桥上，等第一朵烟花。','愿新的一年，我仍能陪你看热闹，','也能在灯火散尽后，牵你回家。','往后的每一年，也都如此。'],effect:'轻点放烟花'},
  {name:'月照梅庭',title:'朝暮相伴',image:'moon',aspect:4/3,ax:.44,ay:.31,focus:[.57,.298,.058,.57],
   lines:['愿我如星君如月，','夜夜流光相皎洁。'],author:'宋 · 范成大《车遥遥篇》',
   note:['今夜的月光，落在了同一枝梅上。','愿我们相隔千里时，有话可说，','并肩坐着时，无话也觉得好。','往后的月圆月缺，都想与你共看。'],effect:'轻点唤流星'},
  {name:'江上初阳',title:'万事可期',image:'dawn',aspect:4/3,ax:.48,ay:.43,focus:[.55,.405,.067,.565],
   lines:['海日生残夜，','江春入旧年。'],author:'唐 · 王湾《次北固山下》',
   note:['新年的第一缕阳光，先替我抱抱你。','愿你有出发的勇气，也有歇脚的从容。','不必急着抵达，','这一江春色，我们慢慢看。'],effect:'轻点惊飞鸟'}
 ];
 const icons={
  back:'<path d="M15 5l-7 7 7 7"/>',
  clock:'<path d="M3.5 10A8.7 8.7 0 1 1 5 17M3 5.7V10h4.2M12 7v5l3 2"/>',
  hide:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M8 12h8"/>',
  show:'<path d="M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4"/>',
  close:'<path d="M6 6l12 12M6 18L18 6"/>',
  mail:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="m3 6 9 7 9-7M3 18l6-6m12 6-6-6"/><circle cx="12" cy="13" r="2.4" fill="currentColor"/>',
  right:'<path d="m9 6 6 6-6 6"/>',
  star:'<path d="M12 1Q13 11 23 12Q13 13 12 23Q11 13 1 12Q11 11 12 1Z" fill="currentColor" stroke="none"/>',
  zoom:'<path d="M4 10a8 8 0 1 1 2.5 8M4 5v5h5M9 12h6"/>'
 };
 const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
 const seal='<span class="ny-seal">元<br>旦</span>';
 const trim='<span class="ny-trim">'+icon('star')+' 2027 '+icon('star')+'</span>';
 ny.innerHTML=`
  <div id="ny-world" aria-label="新年画卷" role="img">
    ${scenes.map((s,i)=>'<img alt="" draggable="false" src="'+s.image+'.webp" class="ny-paint" fetchpriority="'+(i?'low':'high')+'">').join('')}
    <canvas id="ny-hd" aria-hidden="true"></canvas>
    <canvas id="ny-sky"></canvas>
  </div>
  <div class="ny-veil"></div>
  <header id="ny-top">
   <button aria-label="返回" id="ny-exit">${icon('back')}</button>
   <button aria-label="恢复原始大小" id="ny-reset" hidden>${icon('zoom')}</button>
   <button id="ny-history">${icon('clock')}时光漫步</button>
   <button id="ny-clean" aria-label="隐藏界面">${icon('hide')}</button>
  </header>
  <section id="ny-caption" aria-live="polite">
    <div id="ny-type"></div>
    <button id="ny-open">${icon('mail')}拆开新年笺</button>
  </section>
  <div id="ny-tip" aria-hidden="true"></div>
  <nav id="ny-tabs" aria-label="新年画卷">${scenes.map((s,i)=>'<button data-ny="'+i+'"><span style="background-image:url('+s.image+'.webp)"></span>'+s.name+'</button>').join('')}</nav>
  <div id="ny-overlay" hidden>
   <section id="ny-note" role="dialog" aria-modal="true" aria-label="新年笺" hidden>
    <div id="ny-letter-art"></div><div id="ny-message"></div>
    <button id="ny-note-close" aria-label="收起新年笺">${icon('close')}</button>
   </section>
   <section id="ny-memory" role="dialog" aria-modal="true" aria-label="时光漫步" hidden>
    <h2>时光漫步</h2><button id="ny-history-close" aria-label="收起时光漫步">${icon('close')}</button>
    <button id="ny-xmas"><span><b>26年圣诞节</b><small>星愿圣诞</small></span>${icon('right')}</button>
   </section>
  </div>`;
 const $=s=>ny.querySelector('#ny-'+s),imgs=ny.querySelectorAll('.ny-paint'),tabs=ny.querySelectorAll('[data-ny]');
 const sky=new FestivalSky($('sky'));
 const hd=window.FestivalPaint?.($('hd')),people=window.FestivalVisitors?.($('sky'));
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let scene=-1,active=false,guest=false,api={},card=-1,clean=false;
 let w=0,h=0,geo,zoom=1,dx=0,dy=0,loop=0,serial=0,t0=0,px=.5,py=.3;
 let time=0,stamp=0,bias=0,remote=false,tipTimer,wasFocused;
 const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 const touches=new Map();
 let gesture=null,lastTap=null;
 const chime=window.newYearChime(ny,()=>{
  touches.clear();gesture=null;lastTap=null;clearTimeout(tipTimer);
  $('tip').classList.remove('ny-visible')
 },applyInert);
 function layout(){
  if(scene<0||!w||!h)return;
  const s=scenes[scene],a=s.aspect;
  // Crop once at the painting's focal point. The moon, reflection path and
  // landscape all share this transform, including after an orientation change.
  const iw=Math.max(w,h*a),ih=iw/a,left=(w-iw)*(w<h?s.ax:.5),top=(h-ih)*s.ay;

  const [x,y,r,water]=s.focus;
  geo={iw,ih,left,top,x:left+x*iw,y:top+y*ih,radius:r*ih,water:top+water*ih}
 }
 function view(m,x,y){
  const z=clamp(m,1,4),b=(z-1)*.5;
  zoom=z;dx=clamp(x,-b,b);dy=clamp(y,-b,b);
  if(active&&w&&h&&geo){
   const {iw,ih,left,top}=geo,img=imgs[scene];
   const box={w,h,z,iw:iw*z,ih:ih*z,left:left*z+((1-z)*.5+dx)*w,top:top*z+((1-z)*.5+dy)*h};
   Object.assign(img.style,{width:box.iw+'px',height:box.ih+'px',left:box.left+'px',top:box.top+'px'});
   hd?.view(img,box);people?.view(scene,box);sky.project(z,dx,dy);
   if(reduce.matches)draw()
  }
  $('reset').hidden=zoom<=1||guest;ny.classList.toggle('ny-magnify',zoom>1)
 }
 function resize(){
  if(!active)return;
  w=ny.clientWidth;h=ny.clientHeight;
  if(!w||!h)return;
  layout();sky.resize(w,h);view(zoom,dx,dy);touches.clear();gesture=null;draw()
 }
 function draw(){
  if(active&&geo&&!document.hidden)sky.draw(time,scene,geo,reduce.matches)
 }
 function frame(now){
  loop=0;
  if(!active||document.hidden)return;
  if(stamp){
   const dt=Math.max(0,(now-stamp)/1000);
   // Gradual clock discipline for small corrections, hard seek on resume.
   const adjust=clamp(bias,-.1*dt,.1*dt);
   time+=dt+adjust;bias-=adjust
  }
  stamp=now;
  if(!reduce.matches||serial&&time-t0<8)draw();
  chime.frame(w,h,scene,reduce.matches);
  loop=requestAnimationFrame(frame)
 }
 function animate(){
  cancelAnimationFrame(loop);loop=0;stamp=0;
  if(active&&!document.hidden){draw();loop=requestAnimationFrame(frame)}
  else {touches.clear();gesture=null;lastTap=null}
 }
 function tip(){
  clearTimeout(tipTimer);const el=$('tip');
  el.textContent=scenes[scene].effect+' · 双指缩放';
  el.classList.add('ny-visible');tipTimer=setTimeout(()=>el.classList.remove('ny-visible'),3500)
 }
 function select(i){
  if(i===scene)return;
  scene=i;ny.dataset.sky=String(i);
  const s=scenes[i];
  sky.clear();serial=0;lastTap=null;layout();view(1,0,0);
  imgs.forEach((img,j)=>img.classList.toggle('ny-current',i===j));
  tabs.forEach((el,j)=>el.setAttribute('aria-pressed',String(i===j)));
  $('world').setAttribute('aria-label',s.name+'，'+s.effect+'，双指缩放');
  $('type').innerHTML='<div class="ny-verse">'+trim+'<h1>'+s.title+seal+'</h1><p>'+s.lines.join('<br>')+'</p><small>'+s.author+'</small></div>';
  $('letter-art').style.backgroundImage='url('+s.image+'.webp)';
  $('message').innerHTML=trim+'<h2>'+s.title+seal+'</h2><p>'+s.lines.join('<br>')+'</p><small>'+s.author+'</small><i></i><div>'+s.note.map(v=>'<span>'+v+'</span>').join('')+'</div><footer>二〇二七年 · 元旦</footer>';
  if(active){tip();draw()}
 }
 function controls(off){
  if(off===clean)return;
  clean=off;ny.classList.toggle('ny-clear',off);
  $('clean').innerHTML=icon(off?'show':'hide');
  $('clean').setAttribute('aria-label',off?'显示界面':'隐藏界面')
 }
 function applyInert(){
  for(const n of ['top','tabs','caption','world'])$(n).inert=card!==-1
 }
 function layer(id){
  if(id===card)return;
  if(card===-1)wasFocused=document.activeElement;
  card=id;touches.clear();gesture=null;
  $('note').hidden=id!==0;$('memory').hidden=id!==1;$('overlay').hidden=id===-1;
  if(!chime.visible())applyInert();
  if(!guest){
   if(id===-1)wasFocused?.focus?.({preventScroll:true});
   else $(id===1?'xmas':'note-close').focus({preventScroll:true})
  }
 }
 function dismiss(){
  if(chime.back())return true;
  if(!active||guest)return false;
  if(card!==-1)layer(-1);
  else if(zoom>1)view(1,0,0);
  else if(clean)controls(false);
  else return false;
  api.change();return true
 }
 function act(fn){
  return e=>{if(!active||guest)return;fn(e);api.change()}
 }
 $('exit').onclick=()=>api.exit();
 $('clean').onclick=act(()=>controls(!clean));
 $('reset').onclick=act(()=>view(1,0,0));
 $('open').onclick=act(()=>layer(0));
 $('history').onclick=act(()=>layer(1));
 $('xmas').onclick=act(()=>{layer(-1);api.archive()});
 $('history-close').onclick=$('note-close').onclick=act(()=>layer(-1));
 $('overlay').onclick=act(e=>{if(e.target===$('overlay'))layer(-1)});
 tabs.forEach((b,i)=>b.onclick=act(()=>select(i)));
 function point(e){
  return {x:e.clientX,y:e.clientY}
 }
 function pivot(){
  const [a,b=a]=touches.values();
  return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,d:Math.max(2,Math.hypot(a.x-b.x,a.y-b.y))}
 }
 // Compare input samples, not handler arrival times. A delayed GPU frame
 // can stretch a real double tap or deliver two independent taps together.
 function inputTime(e){
  return Number.isFinite(e.timeStamp)&&e.timeStamp>=0?e.timeStamp:performance.now()
 }
 function begin(tap=false,when=0){
  gesture=touches.size?{...pivot(),z:zoom,dx,dy,tap,when}:null
 }
 const world=$('world');
 world.onpointerdown=e=>{
  if(guest||!active||card!==-1||touches.size>=2||e.button>0)return;
  world.setPointerCapture(e.pointerId);touches.set(e.pointerId,point(e));
  if(touches.size>1)lastTap=null;
  begin(touches.size===1,inputTime(e))
 };
 world.onpointermove=e=>{
  if(!gesture||!touches.has(e.pointerId))return;
  touches.set(e.pointerId,point(e));
  const p=pivot(),g=gesture,x=p.x-g.x,y=p.y-g.y;
  if(g.tap&&Math.hypot(x,y)<7)return;
  g.tap=false;
  const z=clamp(g.z*p.d/g.d,1,4),k=1-z/g.z;
  view(z,g.dx+x/w+k*(g.x/w-.5-g.dx),g.dy+y/h+k*(g.y/h-.5-g.dy));
  if(zoom>1||g.z>1)api.change()
 };
 world.onpointerup=e=>{
  if(!gesture||!touches.delete(e.pointerId))return;
  const now=inputTime(e),g=gesture;
  if(g.tap&&now>=g.when&&now-g.when<600){
   if(lastTap&&now>=lastTap.t&&now-lastTap.t<300&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<22){
    if(zoom>1)view(1,0,0);else view(2.1,(.5-e.clientX/w)*1.1,(.5-e.clientY/h)*1.1);
    lastTap=null
   }else{
    lastTap={t:now,...point(e)};
    px=clamp(.5+(e.clientX/w-.5-dx)/zoom,0,1);py=clamp(.5+(e.clientY/h-.5-dy)/zoom,0,1);
    serial=serial%999999+1;t0=time;
    sky.flash(px,py,t0,serial);draw()
   }
   api.change()
  }else if(touches.size===0&&zoom===1&&g.z===1&&Math.abs(e.clientX-g.x)>w*.18&&Math.abs(e.clientY-g.y)<h*.16){
   select((scene+(e.clientX>g.x?2:1))%3);api.change()
  }
  begin()
 };
 world.onlostpointercapture=world.onpointercancel=e=>{if(touches.delete(e.pointerId)){lastTap=null;begin()}};
 world.onwheel=e=>{
  if(guest||!active||card!==-1)return;
  e.preventDefault();
  const z=clamp(zoom*Math.exp(-e.deltaY*.0015),1,4),k=1-z/zoom;
  view(z,dx+k*(e.clientX/w-.5-dx),dy+k*(e.clientY/h-.5-dy));api.change()
 };
 addEventListener('keydown',e=>{
  if(chime.visible()){if(e.key==='Escape')chime.back();e.preventDefault();return}
  if(!active||guest)return;
  if(e.key==='Escape'){if(!dismiss())api.exit();e.preventDefault()}
  if(card<0&&['ArrowLeft','ArrowRight'].includes(e.key)){
   select((scene+(e.key==='ArrowRight'?1:2))%3);api.change();e.preventDefault()
  }
 });
 addEventListener('resize',resize);
 document.addEventListener('visibilitychange',()=>{chime.visibility();animate()});
 reduce.addEventListener?.('change',animate);
 select(0);
 window.newYear={
  bind(f){api=f},
  setClock:chime.setClock,
  setChime:chime.schedule,
  active(value){
   active=value;chime.active(value);
   if(active){resize();tip()}else{
    clearTimeout(tipTimer);sky.suspend();hd?.suspend();people?.suspend()
   }
   animate()
  },
  insets(s){
   for(const edge of ['left','right','top','bottom'])ny.style.setProperty('--ny-'+edge,Math.max(0,Number(s?.[edge])||0)+'px')
  },
  role(role){
   guest=role==='guest';remote=false;bias=0;touches.clear();gesture=null;
   ny.classList.toggle('ny-guest',guest);ny.classList.toggle('ny-paired',role!=='solo');
   ny.querySelectorAll('button').forEach(b=>b.disabled=guest&&b.id!=='ny-exit');
   view(zoom,dx,dy)
  },
  camera:()=>[scene,+(card===0),+(card===0),zoom,dx,dy,serial,t0,px,py,time,+clean,card],
  dismissLayer:dismiss,
  follow(c,age){
   if(!active||!guest)return;
   const target=c[10]+Math.min(1200,Math.max(0,age||0))/1000;
   if(!remote||Math.abs(target-time)>.25){time=target;stamp=0;bias=0}
   else bias=target-time;
   remote=true;select(c[0]);controls(!!c[11]);layer(c[12]===0||c[12]===1?c[12]:-1);
   if(c[3]!==zoom||c[4]!==dx||c[5]!==dy)view(c[3],c[4],c[5]);
   if(c[6]!==serial||c[7]!==t0){
    serial=c[6];t0=c[7];px=c[8];py=c[9];
    if(serial&&time-t0<8)sky.flash(px,py,t0,serial)
   }
   if(reduce.matches)draw()
  }
 }
})();
