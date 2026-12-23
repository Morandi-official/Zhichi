import {Sand,colors,orient} from './grains.js';
import {paint,round,miniature,theme,ink,cream,prices,tools,icons} from './studio.js';
const pages=100,perPage=25,last=pages*perPage;
const clamp=(x,n=last,d=0)=>Number.isSafeInteger(x)&&x>=0&&x<=n?x:d;
const pageOf=id=>Math.floor((id-1)/perPage);
function read(){
 let s;
 try{s=JSON.parse(localStorage.getItem('album'))}catch{}
 return {stage:clamp(s?.stage)||1,won:new Set((Array.isArray(s?.won)?s.won:[]).filter(id=>clamp(id))),
  coins:clamp(s?.coins,9999999,240),streak:clamp(s?.streak),items:tools.map((_,i)=>clamp(s?.items?.[i],99999,3))}
}
function audio(){
 const sounds=new Map(),lastPlayed=new Map();
 let context,output;
 try{
  context=new AudioContext();output=context.createGain();output.gain.value=.5;output.connect(context.destination);
  for(const key of ['click_tongzi','unlock','ice_cube','win','lose','xisha','wancheng','hc']){
   fetch('art/'+key+'.wav').then(r=>r.arrayBuffer()).then(a=>context.decodeAudioData(a))
    .then(buf=>sounds.set(key,buf)).catch(()=>{})
  }
 }catch{}
 return {
  resume(){if(context?.state==='suspended')context.resume().catch(()=>{})},
  play(name,rate=1){
   const buf=sounds.get(name);if(!buf)return;
   const now=context.currentTime;
   if(now-(lastPlayed.get(name)??-2)<(name==='xisha'?.32:.06))return;
   lastPlayed.set(name,now);
   const v=context.createBufferSource(),gain=context.createGain();
   v.buffer=buf;v.playbackRate.value=rate;gain.gain.value=name==='xisha'?.19:.6;
   v.connect(gain);gain.connect(output);v.start()
  }
 }
}
export async function boot(){
 const canvas=document.getElementById('GameCanvas'),state=read(),sound=audio();
 canvas.setAttribute('aria-label','沙画消消消');document.title='沙画消消消';
 let g,view,H,side,x,y,track,rows,rowHeight,foot,bg;
 let held=false,closed=false,afterFrame=null,acc=0,previous=0,frames=0,changed=true;
 let panel='',tool=-1,loading=false,page=0,album=[],currentPage=-1,levels;
 let units=1,lastDeal=-1000,message='',until=0,time=0,particles=[],earned=0,winTime=0,scroll=0,hits=[],signature='';
 function persist(){localStorage.setItem('album',JSON.stringify({...state,won:[...state.won]}))}
 function hint(s,duration=1700){message=s;until=time+duration;changed=true}
 function touch(id,x,y,w,h,run){hits.push({id,x,y,w,h,run})}
 function resize(){
  const h=Math.round(750*canvas.clientHeight/Math.max(1,canvas.clientWidth));
  if(!h||H===h)return;
  H=canvas.height=Math.max(1334,Math.min(1695,h));canvas.width=750;
  view=paint(canvas,touch);side=Math.min(640,Math.floor((H-790)/8)*8);
  x=(750-side)/2;y=152;track=y+side+91;rows=track+92;foot=H-155;
  rowHeight=Math.min(131,Math.floor((foot-rows)/3));changed=true
 }
 function win(){
  earned=until=0;winTime=time;
  if(!state.won.has(g.level.id)){
   state.won.add(g.level.id);state.streak++;
   earned=(g.level.hard?50:25)*(state.streak>=6?3:state.streak>=3?2:1);
   state.stage=Math.min(last,g.level.id+1)
  }else earned=g.level.hard?15:5;
  state.coins=Math.min(9999999,state.coins+earned);persist();
  sound.play('win');tool=-1;panel='win';
  for(let i=0;i<82;i++)particles.push({x:375,y:H*.51,vx:(Math.random()-.5)*850,vy:-330-Math.random()*850,
   t:0,life:1+Math.random(),size:7+Math.random()*9,color:colors[i%11],party:true})
 }
 function effect(type,b,n){
  if(type==='win')return win();
  if(type==='stuck'){panel='stuck';tool=-1;sound.play('lose');return}
  if(type==='sand'){
   sound.play('xisha');
   if(particles.length<95)for(let i=0;i<Math.min(3,n);i++)particles.push({
    x:x+g.pos(b)*side+(Math.random()-.5)*54,y:y+side-7,vx:115,vy:225,
    t:0,life:.215,size:5+Math.random()*5,color:colors[b.color]});
   return
  }
  if(type==='done'&&g.combo>1)hint(g.combo+' 连击！',900);
  if(type==='triple')hint('同色合成 · 加速收集');
  if(type==='key')hint('金锁已打开');
  const key={open:'ice_cube',send:'click_tongzi',done:'wancheng',triple:'hc',key:'unlock'}[type];
  if(key)sound.play(key,type==='done'?1+Math.min(.35,.07*g.combo):1)
 }
 async function load(p){
  if(currentPage===p)return levels;
  const r=await fetch('levels/'+p+'.json');
  if(!r.ok)throw Error('读取图鉴失败');
  levels=(await r.json()).map(orient);currentPage=p;return levels
 }
 async function start(id){
  if(loading)return;
  loading=true;
  try{
   const level=(await load(pageOf(id)))[(id-1)%perPage];
   await theme(level.bg);
   g=new Sand(level,effect);bg=level.bg;
   state.stage=id;persist();
   panel='';tool=-1;particles=[];until=acc=scroll=0;previous=0;changed=true;
   const guide={2:'同色小桶同时上带，三个合成一个',6:'先送出钥匙桶，就能打开金锁',9:'问号桶来到第一排就会显色',
    13:'每送出一桶，冰块计数减一',18:'移开彩桶，让木箱倒数到零',26:'连桶一起出发，记得留出空位'};
   if(guide[id]&&!state.won.has(id))hint(guide[id],3200)
  }finally{loading=false}
 }
 async function gallery(p){
  if(loading)return;
  loading=true;
  try{
   album=(await load(p)).map(level=>({level,art:miniature(level)}));
   page=p;panel='album';tool=-1;until=0;changed=true
  }finally{loading=false}
 }
 function back(){panel=g.status==='play'?'':g.status;tool=-1;until=0}
 function restart(){
  if(!state.won.has(g.level.id)&&g.moves)state.streak=0;
  return start(g.level.id)
 }
 function shop(){panel='shop';units=1;tool=-1;until=0}
 function cost(i){return prices[i]*(units===3?2.5:1)}
 function charge(coins){
  if(time-lastDeal<450)return false;
  if(state.coins<coins){hint('还差 '+(coins-state.coins)+' 金币，通关或重玩可获得');return false}
  lastDeal=time;state.coins-=coins;return true
 }
 function buy(i,shown){
  if(panel!=='shop'||units!==shown)return;
  if(state.items[i]+units>99999)return hint('道具已满');
  if(!charge(cost(i)))return;
  state.items[i]+=units;persist();sound.play('unlock');hint(tools[i]+'道具 +'+units,1000)
 }
 function use(i){
  if(tool===i){tool=-1;until=0;return}
  if(!state.items[i])return shop();
  if(i===1){
   tool=-1;
   if(!g.shuffle())return hint('至少需要两个可打乱的普通桶');
   state.items[i]--;persist();sound.play('hc');hint('彩桶已重新排列');return
  }
  if(i===0&&!g.pending.length)return hint('没有待出发的彩桶');
  if(i===2&&!g.belt.length)return hint('先送一个彩桶上传送带');
  tool=i;until=0
 }
 function pick(b,lower){
  if(tool!==-1){
   if(lower!==(tool===0))return hint(tool===0?'选择下方待出发的桶':'选择传送带上的桶');
   const i=tool;
   // force can finish the level synchronously. Include the consumed item
   // in win's single save, or restore it if the selected bucket went away.
   if(state.items[i]<=0){tool=-1;return}
   state.items[i]--;
   if(!g.force(b,lower)){state.items[i]++;return}
   if(panel!=='win')persist();
   tool=-1;until=0
  }else if(lower){
   const reason=g.reason(b);
   if(reason)hint(reason);else{g.place(b);scroll=0}
  }
 }
 function rescueCost(){
  return g.slots<g.level.max?(g.slots===g.level.init?60:100):190
 }
 function rescue(){
  if(panel!=='stuck'||g.status!=='stuck'||(!g.pending.length&&!g.belt.length)||!charge(rescueCost()))return;
  g.status='play';g.idle=0;panel='';
  if(g.slots<g.level.max){g.slots++;persist();hint('传送带增加了一个空位');return}
  const pot=g.belt.slice().sort((a,b)=>a.qty-b.qty)[0];
  if(!g.force(pot||g.pending[0],!pot)){
   state.coins+=rescueCost();panel=g.status='stuck';return
  }
  if(g.status!=='win'){persist();hint('已帮你装满一桶')}
 }
 function scene(){
  const {c,rect,icon,txt,board,button,linear,pail}=view;
  icon('bg'+bg,375,H/2,750,H);
  rect(0,0,750,183,0,linear(0,183,'#1647823d','#16478200'));
  rect(24,26,170,62,31,'#192f5ebf');icon('coin',51,56,65);
  txt(state.coins,117,58,29,'white',null,90);txt('+',183,55,34,'#fff4a3');
  touch('shop',111,54,184,90,shop);
  button('album',649,55,148,60,'图鉴',()=>gallery(pageOf(g.level.id)),'ice',30);
  icon('ding'+bg,375,43,290,149);
  txt('第 '+g.level.id+' 关  ·  '+g.level.name,375,112,33,cream,ink,372);
  if(g.level.hard){rect(39,94,106,41,20,'#bc3970');txt('挑战',92,113,24,'white',null)}
  board(g,x,y,side);
  const prog=1-g.remaining/g.total;
  rect(x-4,y+side+10,side+8,16,8,ink);
  if(prog>0)rect(x,y+side+13,side*prog,10,5,'#86fca3');
  rect(9,track-41,732,102,43,'#16345e');
  rect(16,track-32,718,80,36,'#5e82a8');
  rect(24,track-26,702,68,32,'#33496d');
  c.save();round(c,24,track-26,702,68,32);c.clip();
  for(let i=-1;i<9;i++){
   const xx=24+(i+g.phase%1)*87.75;
   rect(xx-6,track-26,4,68,2,'#182b4f');
   c.beginPath();c.moveTo(xx+27,track-10);c.lineTo(xx+47,track+7);c.lineTo(xx+27,track+24);
   c.lineWidth=12;c.strokeStyle='#53719c';c.stroke()
  }
  c.restore();
  for(const b of g.belt){
   const w=85*b.wide,px=26+698*g.pos(b),h=83*Math.min(1,.58+b.age*.065);
   for(const by of [px,px-698,px+698]){
    if(by+w/2<24||by-w/2>726)continue;
    if(tool===2)rect(by-w/2,track-47,w,88,28,'#fff89a');
    pail(b,by,track-6,w,h);touch('belt'+b.id,by,track-6,w,93,()=>pick(b,false))
   }
  }
  const depth=Math.max(...g.q.map(q=>q.length)),long=depth>3;
  rect(long?135:228,track+49,long?480:294,47,23,ink);
  txt('传送带  '+g.used+' / '+g.slots+(long?'   ·   余 '+g.pending.length+' 桶  ↕ 上下滑动':''),375,track+73,24,cream,null);
  const count=g.q.length,cell=660/count;
  scroll=Math.min(scroll,Math.max(0,Math.max(...g.q.map(q=>q.length))-3));
  rect(26,rows+4,698,foot-rows-1,40,'#2546804a');
  c.save();round(c,26,rows+4,698,foot-rows-1,40);c.clip();
  const list=[],links=new Map();
  for(let col=0;col<count;col++){
   const q=g.q[col];
   for(let j=scroll;j<scroll+4&&j<q.length;j++){
    const b=q[j];if(col!==b.col)continue;
    const px=45+cell*(col+b.wide/2),py=rows+(j-scroll+.55)*rowHeight;
    const current=tool===0||b.tag===5||(!j&&!b.need&&b.tag!==1);
    list.push({b,px,py,j,current});
    if(b.tag>=101&&b.tag<=106){
     const other=links.get(b.tag);
     if(other){
      c.save();c.translate((px+other.px)/2,(py+other.py)/2);
      c.rotate(Math.atan2(py-other.py,px-other.px));
      icon('lianjieqi',0,0,Math.hypot(px-other.px,py-other.py),47);c.restore()
     }
     links.set(b.tag,{px,py})
    }
   }
  }
  for(const {b,px,py,j,current} of list){
   const h=rowHeight*(current?.99:.86),w=Math.min(h*1.11,cell*.95)*b.wide;
   if(current)rect(px-cell*b.wide*.466,py-rowHeight*.45,cell*b.wide*.932,rowHeight*.9,30,tool===0?'#fff6b6':'#ffffff98');
   pail(b,px,py,w,h,current);
   if(py<foot)touch(j===0?'pot'+b.col:'queued'+b.id,px,py,cell*b.wide-2,rowHeight,()=>pick(b,true))
  }
  c.restore();
  if(!g.pending.length&&g.status==='play')txt('最后的彩沙正在入桶…',375,(rows+foot)/2,31);
  else if(g.level.id===1&&g.moves===0)txt('轻点彩桶，接住同色的沙子',375,rows+rowHeight*1.86,31);
  const base=H-91;
  for(let i=0;i<3;i++){
   const px=105+169*i;
   if(i===tool)rect(px-69,base-62,138,144,46,'#fff4afd6');
   icon(icons[i]+bg,px,base,109);
   rect(px+24,base-57,52,42,21,'#ff7254');txt(state.items[i]||'+',px+50,base-35,25,'white',null);
   txt(i===tool?'取消':tools[i],px,base+59,27);touch('tool'+i,px,base+7,148,141,()=>use(i))
  }
  button('retry',632,base+3,142,72,'重来',()=>{if(g.moves)panel='retry';else return restart()},'ice');
  if(tool!==-1&&time>=until)tip(tool===0?'点击下方任意彩桶消除':'点击传送带上的桶吸满')
 }
 function tip(s){
  const w=Math.min(710,Math.max(180,30*s.length+60));
  view.rect(375-w/2,y+side*.66-34,w,68,30,'#0a2048e8');
  view.txt(s,375,y+side*.66,29,'white',null,w-20)
 }
 function modal(){
  const {c,rect,txt,icon,button}=view;
  const mid=H/2;
  hits=[];rect(0,0,750,H,0,'#0f214ca6');
  function card(h,title){
   rect(34,mid-h/2+10,682,h,55,'#264d88');
   rect(34,mid-h/2,682,h,55,cream);
   rect(44,mid-h/2+10,662,h-20,47,'#fffcf4');
   txt(title,375,mid-h/2+74,46,'#24427c',null)
  }
  if(panel==='album'){
   card(1090,'沙画图鉴');
   txt('已收集 '+state.won.size+' / 2,500    ·    点选沙画开始挑战',375,mid-405,26,ink,null);
   for(let i=0;i<album.length;i++){
    const {level,art}=album[i],id=level.id,won=state.won.has(id);
    const px=125+(i%5)*125,py=mid-315+Math.floor(i/5)*138;
    rect(px-56,py-55,112,130,19,id===g.level.id?'#ffbd38':won?'#90edb0':'#dbeafb');
    c.save();round(c,px-47,py-47,94,88,12);c.clip();c.imageSmoothingEnabled=false;
    c.drawImage(art,px-47,py-47,94,94);c.restore();
    txt((won?'✓ ':'')+id,px,py+57,23,level.hard?'#ba3062':ink,null);
    touch('level'+id,px,py+10,119,134,()=>start(id))
   }
   const by=mid+355;
   for(const n of [-10,-1,1,10]){
    const p=Math.max(0,Math.min(pages-1,page+n));
    button('page'+n,375+Math.sign(n)*(Math.abs(n)===10?246:136),by,96,65,
     Math.abs(n)===10?(n>0?'+10':'−10'):(n>0?'›':'‹'),()=>gallery(p),p===page?'ice':'blue',Math.abs(n)===10?26:45)
   }
   txt((page+1)+' / 100',375,by,26,ink,null);
   button('back',375,mid+467,280,79,'返回游戏',back);
   return
  }
  if(panel==='shop'){
   const shown=units;
   card(828,'道具商店');icon('coin',126,mid-262,52);txt(state.coins,222,mid-261,33,ink,null,132);
   button('units',496,mid-263,328,74,units===1?'单件  /  切换三件装':'三件装  /  切换单件',()=>{units=4-units;until=0},'ice',25);
   for(let i=0;i<3;i++){
    const py=mid-138+i*144;
    rect(69,py-66,612,132,27,'#e9f3ff');icon(icons[i]+bg,145,py,110);
    txt(tools[i]+'  × '+state.items[i],333,py-25,32,ink,null);
    txt(['移除一个待出发的桶','重新排列普通桶','吸满一个移动的桶'][i],334,py+25,23,'#386091',null,244);
    button('buy'+i,565,py,167,77,cost(i)+' 金币',()=>buy(i,shown),state.coins>=cost(i)?'gold':'ice',27)
   }
   txt(units===1?'首通 25 或 50 金币，重玩也有奖励':'三件装每份比单买三次省下半件的金币',375,mid+259,25,ink,null);
   button('back',375,mid+338,258,76,'返回游戏',back);
   return
  }
  if(panel==='win'){
   card(828,g.level.name+' · 已完成');
   const a=310+Math.min(1,(time-winTime)/250)*38;
   rect(375-a/2-7,mid-250-7,a+14,a+14,25,'#ffcc42');
   c.save();round(c,375-a/2,mid-250,a,a,18);c.clip();c.imageSmoothingEnabled=false;
   c.drawImage(winning,375-a/2,mid-250,a,a);c.restore();
   txt(earned<25?'重玩奖励  +'+earned+' 金币':'金币 +'+earned+'    ·    连续通关 '+state.streak+' 次',375,mid+165,32,'#995522',null);
   txt('最高 '+g.best+' 连击    ·    已收集 '+state.won.size+' 幅',375,mid+228,27,ink,null);
   const next=g.level.id<last?g.level.id+1:Array.from({length:last},(_,i)=>i+1).find(id=>!state.won.has(id));
   button('album',211,mid+331,232,88,'图鉴',()=>gallery(pageOf(g.level.id)),'ice');
   button('next',504,mid+331,299,88,next?'下一关':'再玩一次',()=>start(next||1),'green',36);
   return
  }
  const stuck=panel==='stuck';
  card(505,stuck?'暂时没有空位':'重新开始本关？');
  txt(stuck?'持有 '+state.coins+' 金币，重新挑战免费':'本关的彩桶会回到初始位置。',375,mid-78,29,ink,null);
  if(stuck){
   button('rescue',375,mid+53,480,92,(g.slots<g.level.max?'本关加一格':'装满一桶复活')+' · '+rescueCost()+' 金币',rescue,state.coins>=rescueCost()?'green':'ice',31);
   button('retry',375,mid+168,250,72,'重新挑战',restart,'ice')
  }else{
   button('back',375,mid+53,454,92,'继续玩',back,'green',33);
   button('confirm',375,mid+168,250,72,'重新开始',restart,'ice')
  }
 }
 let winning;
 function render(){
  hits=[];scene();
  if(panel)modal();
  if(time<until)tip(message);
  for(const p of particles){
   const t=p.t;
   if(!p.party&&panel)continue;
   view.c.fillStyle=p.color;
   view.c.fillRect(p.x+p.vx*t,p.y+p.vy*t+(p.party?910:0)*t*t,p.size,p.size*(p.party?1.65:1))
  }
  const stamp=[g.level.id,g.moves,g.status,panel,page,H,scroll].join('|');
  if(stamp!==signature){
   signature=stamp;
   Object.assign(canvas.dataset,{stage:g.level.id,status:g.status,panel,
    hits:JSON.stringify(Object.fromEntries(hits.map(t=>[t.id,[t.x,t.y]])))})
  }
  canvas.dataset.frames=++frames;afterFrame?.()
 }
 let drag=null;
 const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*750/r.width,(e.clientY-r.top)*H/r.height]};
 canvas.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||held||loading||closed)return;
  sound.resume();canvas.setPointerCapture(e.pointerId);
  const [px,py]=point(e);drag={px,py,scroll,panel,moved:false}
 });
 canvas.addEventListener('pointermove',e=>{
  if(!drag||!e.isPrimary||drag.panel||drag.py<rows||drag.py>foot||held)return;
  const dy=drag.py-point(e)[1];
  if(Math.abs(dy)>30){
   drag.moved=true;
   scroll=Math.max(0,Math.min(Math.max(...g.q.map(q=>q.length))-3,drag.scroll+Math.round(dy/rowHeight)))
  }
 });
 canvas.addEventListener('pointercancel',()=>drag=null);
 canvas.addEventListener('pointerup',e=>{
  if(!drag||!e.isPrimary)return;
  const d=drag;drag=null;
  if(d.moved||closed||held||loading||panel!==d.panel)return;
  for(let i=hits.length-1;i>=0;i--){
   const hit=hits[i];
   if(Math.abs(d.px-hit.x)>hit.w/2||Math.abs(d.py-hit.y)>hit.h/2)continue;
   changed=true;
   Promise.resolve(hit.run()).catch(err=>{console.error(err);hint('读取失败，请重新打开游戏')});
   break
  }
 });
 function frame(now){
  if(closed)return;
  requestAnimationFrame(frame);
  if(held||loading){previous=0;return}
  if(previous&&now-previous+acc<15&&!changed)return;
  const elapsed=previous?Math.min(100,now-previous):0;
  previous=now;time+=elapsed;
  if(!panel){
   acc+=elapsed;
   while(acc>=1000/60){g.step();acc-=1000/60}
   changed=true
  }
  if(message&&time>=until){message='';changed=true}
  if(particles.length){
   for(const p of particles)p.t+=elapsed/1000;
   particles=particles.filter(p=>p.t<p.life);changed=true
  }
  if(changed||now-lastSent>400){
   changed=false;lastSent=now;
   if(panel==='win'&&winLevel!==g.level){winning=miniature(g.level);winLevel=g.level}
   render()
  }
 }
 let winLevel=null,lastSent=0;
 resize();await start(state.stage);
 window.addEventListener('resize',resize);
 window.sandGame={pause(){held=true;drag=null},resume(){held=false;previous=0;changed=true},isPaused(){return held}};
 window.sandDirector={on(_,f){afterFrame=f},off(){afterFrame=null;closed=true}};
 window.sandAfterDraw='frame';
 window.dispatchEvent(new Event('sand-ready'));requestAnimationFrame(frame)
}
