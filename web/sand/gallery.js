import {prices,bundles,supplies,revive} from './prices.js';
import {daily,readDaily} from './daily.js';
import {hub,gear,chapterSize,scrollLimit} from './home.js';
import {giftWindow} from './gifts.js';
import {Sand,colors,orient,primaryRows,trackPitch} from './grains.js';
import {paint,round,miniature,theme,ink,cream,tools,icons} from './studio.js';
const pages=100,perPage=25,last=pages*perPage,refillMs=15*60*1000;
const clock=ms=>{
 const n=Math.max(0,Math.ceil(ms/1000));
 return Math.floor(n/60)+'分'+String(n%60).padStart(2,'0')+'秒'
};
const clamp=(x,n=last,d=0)=>Number.isSafeInteger(x)&&x>=0&&x<=n?x:d;
const pageOf=id=>Math.floor((id-1)/perPage);
// Old albums may contain isolated wins because early builds allowed skipping.
// Keep the collection and wallet, but advance only over a continuous run.
function firstUncleared(won){
 let n=1;
 while(n<=last&&won.has(n))n++;
 return n
}
function read(){
 let s;
 try{s=JSON.parse(localStorage.getItem('album'))}catch{}
 const won=new Set((Array.isArray(s?.won)?s.won:[]).filter(id=>clamp(id)));
 const first=firstUncleared(won);
 return {shared:1,stage:first<=last?first:Math.max(11,clamp(s?.stage)),won,
  daily:readDaily(s?.daily),sound:s?.sound!==false,music:s?.music!==false,vibrate:s?.vibrate!==false,
  giftDevice:/^[a-f0-9]{32}$/.test(s?.giftDevice)?s.giftDevice:'',
  gifts:(Array.isArray(s?.gifts)?s.gifts:[]).filter(id=>typeof id==='string'&&/^\d{3,4}$/.test(id)).slice(0,4096),
  energy:clamp(s?.energy,5,5),refillAt:clamp(s?.refillAt,Number.MAX_SAFE_INTEGER),
  unlimited:clamp(s?.unlimited,Number.MAX_SAFE_INTEGER),
  coins:clamp(s?.coins,9999999,520),streak:clamp(s?.streak),items:tools.map((_,i)=>clamp(s?.items?.[i],99999,3))}
}
function audio(state){
 const sounds=new Map(),lastPlayed=new Map();
 let context,output,track,trackName,started=false;
 const songs=new Map();
 try{
  context=new AudioContext();output=context.createGain();output.gain.value=.5;output.connect(context.destination);
  for(const key of ['click_tongzi','unlock','ice_cube','win','lose','xisha','wancheng','hc']){
   fetch('art/'+key+'.wav').then(r=>r.arrayBuffer()).then(a=>context.decodeAudioData(a))
    .then(buf=>sounds.set(key,buf)).catch(()=>{})
  }
 }catch{}
 // Music shares the game audio bus and spectator mix, never the call bus.
 function music(home){
  if(!context||!started||context.state==='closed')return;
  const name=state.music?(home?'bgm1':'bgm2'):'';
  if(trackName===name)return;
  trackName=name;
  if(track){track.stop();track=null}
  if(!name)return;
  if(!songs.has(name))songs.set(name,fetch('sound/'+name+'.ogg').then(r=>r.arrayBuffer())
    .then(a=>context.decodeAudioData(a)));
  songs.get(name).then(buffer=>{
   if(track||trackName!==name||context.state==='closed')return;
   track=context.createBufferSource();track.loop=true;track.buffer=buffer;
   const volume=context.createGain();volume.gain.value=.33;
   track.connect(volume);volume.connect(output);track.start()
  }).catch(()=>{songs.delete(name);if(trackName===name)trackName=null})
 }
 return {
  resume(home){
   if(context?.state==='suspended')context.resume().catch(()=>{});
   started=true;music(home)
  },
  music,
  play(name,rate=1){
   if(!state.sound)return;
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
 const canvas=document.getElementById('GameCanvas'),state=read(),sound=audio(state);
 canvas.setAttribute('aria-label','沙画消消消');document.title='沙画消消消';
 let g,view,H,side,x,y,track,rows,rowHeight,foot,bg;
 let dialog=null,home=false,paid=false,shopFrom='',energyFrom='';
 let tab='home',scroll=0,concedeFrom='',guideFrom='',chapter=-1;
 function refreshEnergy(){
  const now=Date.now();
  if(state.energy===5)state.refillAt=0;
  else{
   if(!state.refillAt||state.refillAt>now+refillMs)state.refillAt=now+refillMs;
   if(state.refillAt<=now){
    const n=1+Math.floor((now-state.refillAt)/refillMs);
    state.energy=Math.min(5,state.energy+n);
    state.refillAt=state.energy<5?state.refillAt+n*refillMs:0
   }
  }
  return state.unlimited>now
 }
 function energyLabel(){
  return refreshEnergy()?'无限体力 · '+clock(state.unlimited-Date.now()):'体力 '+state.energy+' / 5'
 }
 function energyShop(){
  if(panel==='energy')return;
  energyFrom=panel;panel='energy';tool=-1;until=0
 }
 function supply(minutes,price){
  if(panel!=='energy')return;
  refreshEnergy();
  if(!minutes&&state.energy===5)return hint('体力已满');
  if(!charge(price))return;
  if(minutes)state.unlimited=Math.max(Date.now(),state.unlimited)+minutes*60000;
  else{state.energy=5;state.refillAt=0}
  persist();sound.play('unlock');panel=energyFrom;
  hint(minutes?'获得 '+minutes+' 分钟无限体力':'体力已恢复')
 }
 let held=false,closed=false,afterFrame=null,acc=0,previous=0,frames=0,changed=true;
 let panel='',tool=-1,loading=false,page=0,album=[],currentPage=-1,levels;
 let units=1,lastDeal=-1000,message='',until=0,time=0,particles=[],earned=0,winTime=0,hits=[],signature='';
 function persist(){localStorage.setItem('album',JSON.stringify({...state,won:[...state.won]}))}
 function hint(s,duration=1700){message=s;until=time+duration;changed=true}
 function touch(id,x,y,w,h,run){hits.push({id,x,y,w,h,run})}
 function resize(){
  const h=Math.round(750*canvas.clientHeight/Math.max(1,canvas.clientWidth));
  if(!h||H===h)return;
  H=canvas.height=Math.max(1334,Math.min(1695,h));canvas.width=750;
  view=paint(canvas,touch);side=Math.min(640,Math.floor((H-200)*.45/8)*8);
  x=(750-side)/2;y=155;track=y+side+86;rows=track+108;foot=H-151;
  rowHeight=Math.floor((foot-rows-6)/primaryRows);changed=true
 }
 function win(){
  earned=until=0;winTime=time;
  if(!state.won.has(g.level.id)){
   state.won.add(g.level.id);state.streak++;
   earned=(g.level.hard?50:25)*(state.streak>=6?3:state.streak>=3?2:1);
   const first=firstUncleared(state.won);
   state.stage=first<=last?first:11
  }else{
   earned=g.level.hard?15:5;
   if(state.won.size===last&&g.level.id===state.stage)state.stage=state.stage===last?11:state.stage+1
  }
  if(paid){
   refreshEnergy();state.energy=Math.min(5,state.energy+1);paid=false;
   if(state.energy===5)state.refillAt=0
  }
  state.coins=Math.min(9999999,state.coins+earned);persist();
  sound.play('win');tool=-1;panel='win';
  for(let i=0;i<82;i++)particles.push({x:375,y:H*.51,vx:(Math.random()-.5)*850,vy:-330-Math.random()*850,
   t:0,life:1+Math.random(),size:7+Math.random()*9,color:colors[i%11],party:true})
 }
 function effect(type,b,n){
  if(state.vibrate&&(type==='send'||type==='win'))globalThis.navigator?.vibrate?.(type==='send'?10:42);
  if(type==='win')return win();
  if(type==='stuck'){panel='stuck';tool=-1;sound.play('lose');return}
  if(type==='sand'){
   sound.play('xisha');
   if(particles.length<95)for(let i=0;i<Math.min(3,n);i++)particles.push({
    x:x+(g.column(b)+.5)*side/80+(Math.random()-.5)*54,y:y+side-7,vx:115,vy:225,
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
 function unlocked(id){
  return clamp(id)>0&&(state.won.size===last||id<=state.stage)
 }
 async function start(id,opening=false){
  if(loading)return;
  if(!unlocked(id))return hint('先完成第 '+state.stage+' 关');
  loading=true;
  try{
   const level=(await load(pageOf(id)))[(id-1)%perPage];
   await theme(level.bg);
   const unlimited=refreshEnergy(),charged=collected()>=2&&!unlimited;
   const showHome=opening;
   if(!showHome&&charged&&!state.energy){
    if(g&&bg!==level.bg)await theme(bg);
    energyShop();changed=true;return
   }
   const next=new Sand(level,effect);
   paid=charged&&!showHome;
   if(paid){
    if(state.energy===5)state.refillAt=Date.now()+refillMs;
    state.energy--
   }
   g=next;bg=level.bg;home=showHome;
   tab='home';scroll=0;chapter=-1;sound.music(home);
   persist();
   panel=home?'home':'';tool=-1;particles=[];until=acc=0;previous=0;changed=true;
   if(home)return;
   const guide={2:'同色小桶同时上带，三个合成一个',6:'先送出钥匙桶，就能打开金锁',9:'问号桶来到第一排就会显色',
    13:'每送出一桶，冰块计数减一',18:'移开彩桶，让木箱倒数到零',26:'连桶一起出发，记得留出空位'};
   if(guide[id]&&!state.won.has(id))hint(guide[id],3200)
  }finally{loading=false}
 }
 function collected(){return state.won.size===last?last:state.stage-1}
 const chapterPages=chapterSize/perPage;
 function albumFirst(){return chapter<0?0:chapter*chapterPages}
 function albumLast(){
  const end=pageOf(Math.max(1,collected()));
  return chapter<0?end:Math.max(albumFirst(),Math.min(end,albumFirst()+chapterPages-1))
 }
 function select(next){tab=panel=next;scroll=0;chapter=-1;until=0}
 function openChapter(index){
  if(collected()<index*chapterSize)return hint('再收集 '+(index*chapterSize-collected())+' 幅作品解锁');
  chapter=index;return gallery(albumFirst())
 }
 async function gallery(p){
  if(loading)return;
  loading=true;
  p=Math.max(albumFirst(),Math.min(albumLast(),p));
  try{
   // Don't even rasterise a future picture. A locked slot has only a number.
   album=(await load(p)).map(({id,...level})=>({id,
    art:id<=collected()&&state.won.has(id)?miniature(level):null,hard:level.hard}));
   page=p;panel='album';tool=-1;until=0;changed=true
  }finally{loading=false}
 }
 function back(){panel=home?tab:g.status==='play'?'':g.status;tool=-1;until=0}
 function restart(){
  if(!g.moves&&g.status==='play')return back();
  if(!state.won.has(g.level.id)&&g.moves)state.streak=0;
  return start(g.level.id)
 }
 function gift(){
  if(dialog||!['home','daily','shop'].includes(panel))return;
  dialog=giftWindow(state,persist,()=>!closed,ok=>{
   dialog=null;changed=true;
   if(ok)sound.play('unlock')
  })
 }
 function shop(){if(panel==='shop')return;shopFrom=panel;panel='shop';units=1;tool=-1;until=0}
 function cost(i){return (units===3?bundles:prices)[i]}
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
  if(lower&&b.since!=null&&g.tick-b.since<15)return;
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
   if(reason)hint(reason);else g.place(b)
  }
 }
 function rescueCost(){
  return g.slots<g.level.max?(g.slots===g.level.init?120:prices[1]):revive
 }
 function rescue(){
  if(panel!=='stuck'||g.status!=='stuck'||(!g.pending.length&&!g.belt.length)||!charge(rescueCost()))return;
  g.status='play';g.idle=0;panel='';
  if(g.expand()){persist();hint('传送带增加了一个空位');return}
  const pot=g.belt.slice().sort((a,b)=>a.qty-b.qty)[0];
  if(!g.force(pot||g.pending[0],!pot)){
   state.coins+=rescueCost();panel=g.status='stuck';return
  }
  if(g.status!=='win'){persist();hint('已帮你装满一桶')}
 }
 function settings(){
  if(panel&&panel!=='home')return;
  panel='settings';tool=-1;until=0
 }
 function guide(){guideFrom=panel;panel='guide';until=0}
 function concede(){
  if(home||!['settings','stuck'].includes(panel))return;
  concedeFrom=panel;panel='concede';until=0
 }
 function giveUp(){
  if(panel!=='concede')return;
  // One attempt was already paid for on entry. A loss never debits again.
  if(!state.won.has(g.level.id))state.streak=0;
  paid=false;panel='lost';particles=[];persist();sound.play('lose')
 }
 function toHome(){return start(state.stage,true)}
 function classic(){
  if(dialog||loading||held||window.sandControl?.saveError)return hint('请先检查存储空间');
  window.sandControl?.classic?.()
 }
 function scene(){
  const {c,rect,icon,txt,board,button,linear,pail}=view;
  if(home){
   const now=Date.now();
   hub({view,H,touch,state,tab,scroll,now,select,settings,shop,energyShop,refreshEnergy,
    count:collected(),openChapter,start:()=>start(state.stage),album:()=>gallery(pageOf(Math.max(1,collected()))),
    classic,gift,guide,market:()=>{
     daily({view,H,state,touch,hint,charge,persist,sound,refreshEnergy,shop,gift,now})
    }});
   return
  }
  icon('bg'+bg,375,H/2,750,H);
  rect(0,0,750,183,0,linear(0,183,'#1647823d','#16478200'));
  gear(view,touch,settings);
  rect(127,26,170,62,31,'#192f5ebf');icon('coin',151,56,65);
  txt(state.coins,216,58,29,'white',null,90);txt('+',279,55,34,'#fff4a3');
  touch('shop',210,54,186,90,shop);
  button('album',649,55,148,60,'图鉴',()=>gallery(pageOf(g.level.id)),'ice',30);
  button('classic',440,55,219,60,'经典 100 关',classic,'gold',30);
  txt('第 '+g.level.id+' 关  ·  '+g.level.name,375,113,32,cream,ink,372);
  if(g.level.hard){rect(39,94,106,41,20,'#bc3970');txt('挑战',92,113,24,'white',null)}
  view.conveyorBed(track,g.phase,702*trackPitch);
  board(g,x,y,side);
  const prog=1-g.remaining/g.total;
  rect(x+32,y+side+24,side-64,13,7,'#5e456787');
  if(prog>0)rect(x+35,y+side+26,(side-70)*prog,9,5,'#88fbb1');
  c.save();round(c,14,track-56,722,106,22);c.clip();
  for(const b of g.belt){
   const t=g.pos(b);
   if(t===null)continue;
   const w=b.wide===2?168:100,px=24+702*t,h=85*Math.min(1,.58+b.age*.065);
   if(tool===2)rect(px-w/2,track-47,w,88,28,'#fff89a');
   pail(b,px,track-6,w,h);touch('belt'+b.id,px,track-6,w,93,()=>pick(b,false))
  }
  c.restore();
  icon('capacity',103,track+68,138,71);
  txt(g.used+'/'+g.slots,101,track+68,32,'white','#903e24',96);
  if(!g.space)txt('已满',211,track+65,24,'#fff8e4','#703928');
  if(g.pending.length>4)txt('余 '+g.pending.length+' 桶',566,track+65,23,'white','#43304e',160);
  const count=g.q.length,cell=Math.min(660/count,Math.max(114,rowHeight*1.24));
  rect(26,rows+4,698,foot-rows-1,40,'#2546804a');
  c.save();round(c,26,rows+4,698,foot-rows-1,40);c.clip();
  const list=[],links=new Map();
  for(let col=0;col<count;col++){
   const q=g.q[col];
   for(const b of q){
    const j=b.row;
    if(j+b.wide>primaryRows)break;
    if(col!==b.col)continue;
    const px=375+cell*(col+b.wide/2-count/2),py=rows+5+(j+b.wide/2)*rowHeight;
    const drift=b.since==null?0:b.shift*rowHeight*Math.max(0,1-(g.tick-b.since)/15)**2;
    const current=tool===0||!g.reason(b);
    list.push({b,px,py,j,current,drift});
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
  for(const {b,px,py,j,current,drift} of list){
   const h=rowHeight*(current?.99:.86)*b.wide,w=Math.min(h*1.11,cell*.95*b.wide);
   if(current)rect(px-cell*b.wide*.466,py+drift-rowHeight*b.wide*.45,cell*b.wide*.932,rowHeight*b.wide*.9,25,tool===0?'#fff6b6':'#ffffff98');
   pail(b,px,py+drift,w,h,current);
   touch(j===0?'pot'+b.col:'queued'+b.id,px,py,cell*b.wide-2,rowHeight*b.wide,()=>pick(b,true))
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
  if(panel==='settings'){
   card(824,'设置');
   for(const [i,[key,art,title]] of [['music','music','音乐'],['sound','sfx','音效'],['vibrate','vibrate','振动']].entries()){
    const x=184+i*191,on=state[key];
    icon(art+(on?'On':'Off'),x,mid-162,142,144);
    txt(title+' · '+(on?'开':'关'),x,mid-57,27,on?'#234878':'#78869c',null);
    touch(key,x,mid-138,182,213,()=>{
     state[key]=!state[key];persist();
     if(key==='music')sound.music(home);
     if(key==='sound')sound.play('click_tongzi');
     if(key==='vibrate'&&state.vibrate)globalThis.navigator?.vibrate?.(35)
    })
   }
   button('guide',375,mid+56,388,78,'玩法说明',guide,'ice',32);
   if(!home)button('concede',375,mid+166,388,79,'认输',concede,'gold',34);
   else txt('每 15 分钟恢复 1 点体力',375,mid+170,27,ink,null);
   button('back',375,mid+295,448,102,home?'返回主页':'继续游戏',back,'green',39);
   return
  }
  if(panel==='guide'){
   card(926,'玩法说明');
   for(const [i,[key,title,body]] of [
    ['pailHero','接住同色彩沙','点最前排的小桶，装满后自动离开。'],
    ['suo','观察机关','钥匙开锁，送桶化冰，连桶一起走。'],
    ['refresh','留意传送带','同色三桶可合成，带满可以用道具。'],
    ['health','体力与认输','前两关免费，此后开局扣 1 点，胜利返还。'],
    ['tabBook','收藏与重玩','通关点亮沙画，已点亮的作品可以重玩。']
   ].entries()){
    const y=mid-252+123*i;
    icon(key,142,y,82,key==='suo'||key==='pailHero'?99:86);
    txt(title,425,y-23,31,'#255dac',null);
    txt(body,425,y+24,23,ink,null,471)
   }
   button('back',375,mid+365,368,88,'知道了',()=>{panel=guideFrom},'green',34);
   return
  }
  if(panel==='concede'){
   card(577,'确认认输？');
   txt('第 '+g.level.id+' 关将从头开始',375,mid-95,33,ink,null,580);
   txt(paid?'本次体力不返还，认输不会额外扣除体力':'本次认输不会扣除体力',375,mid-32,26,'#5c7092',null);
   txt(!state.won.has(g.level.id)&&state.streak?'当前 '+state.streak+' 次连胜将中断':'已收藏的沙画和通关记录都会保留',375,mid+24,27,'#9c5b2d',null);
   button('back',216,mid+158,255,97,'取消',()=>{panel=concedeFrom},'ice',33);
   button('confirm',524,mid+158,277,97,'确认认输',giveUp,'gold',33);
   return
  }
  if(panel==='lost'){
   card(690,'本次挑战结束');
   icon('pailHero',375,mid-82,127,154);
   txt('第 '+g.level.id+' 关  ·  '+g.level.name,375,mid+59,35,ink,null,566);
   txt(energyLabel(),375,mid+122,26,'#607598',null);
   button('home',227,mid+232,267,98,'主页',toHome,'blue',38);
   button('retry',530,mid+232,268,98,'再试一次',()=>start(g.level.id),'green',34);
   return
  }
  if(panel==='album'){
   card(1090,'沙画图鉴');
   txt('已收集 '+collected()+' / 2,500    ·    '+(collected()?'点选已通关的沙画重玩':'通关后点亮第一幅沙画'),375,mid-405,26,ink,null);
   for(let i=0;i<album.length;i++){
    const {id,art,hard}=album[i];
    const px=125+(i%5)*125,py=mid-315+Math.floor(i/5)*138;
    if(!art){
     rect(px-56,py-55,112,130,19,'#e6edf6');
     // Only unlocked artwork enters the canvas or the hit list for play.
     c.save();c.strokeStyle='#91a7bf';c.lineWidth=7;c.beginPath();
     c.arc(px,py-10,13,Math.PI,0);c.stroke();c.restore();
     rect(px-22,py-10,44,34,8,'#91a7bf');
     rect(px-3,py,6,14,3,'#eef4fc');
     txt(id,px,py+53,23,'#617a97',null);
     touch('locked'+id,px,py+10,119,134,()=>hint('完成第 '+state.stage+' 关后解锁新沙画'));
     continue
    }
    rect(px-56,py-55,112,130,19,id===state.stage?'#ffbd38':'#90edb0');
    c.save();round(c,px-47,py-47,94,88,12);c.clip();c.imageSmoothingEnabled=false;
    c.drawImage(art,px-47,py-47,94,94);c.restore();
    txt('✓ '+id,px,py+57,23,hard?'#ba3062':ink,null);
    touch('level'+id,px,py+10,119,134,()=>{if(panel==='album'&&id<=collected()&&state.won.has(id))return start(id)})
   }
   const by=mid+355;
   for(const n of [-10,-1,1,10]){
    const p=Math.max(albumFirst(),Math.min(albumLast(),page+n));
    if(p===page||Math.abs(n)===10&&Math.abs(p-page)<10)continue;
    button('page'+n,375+Math.sign(n)*(Math.abs(n)===10?246:136),by,96,65,
     Math.abs(n)===10?(n>0?'+10':'−10'):(n>0?'›':'‹'),()=>gallery(p),p===page?'ice':'blue',Math.abs(n)===10?26:45)
   }
   txt(albumLast()>albumFirst()?(page+1-albumFirst())+' / '+(albumLast()+1-albumFirst()):'每页收集 25 幅沙画',375,by,26,ink,null);
   const resume=home||g.status==='win'||state.stage!==g.level.id;
   button('back',resume?207:375,mid+467,resume?270:340,79,home?(tab==='collection'?'返回收藏':'返回主页'):g.status==='win'?'返回结算':resume?'返回游戏':'继续第 '+state.stage+' 关',back,resume?'ice':'green',31);
   if(resume)button('resume',518,mid+467,295,79,'继续第 '+state.stage+' 关',()=>start(state.stage),'green',31);
   return
  }
  if(panel==='shop'){
   const shown=units;
   card(938,'道具商店');icon('coin',126,mid-262,52);txt(state.coins,222,mid-261,33,ink,null,132);
   button('units',496,mid-263,328,74,units===1?'单件  /  切换三件装':'三件装  /  切换单件',()=>{units=4-units;until=0},'ice',25);
   for(let i=0;i<3;i++){
    const py=mid-138+i*144;
    rect(69,py-66,612,132,27,'#e9f3ff');icon(icons[i]+bg,145,py,110);
    txt(tools[i]+'  × '+state.items[i],333,py-25,32,ink,null);
    txt(['移除一个待出发的桶','重新排列普通桶','吸满一个移动的桶'][i],334,py+25,23,'#386091',null,244);
    button('buy'+i,565,py,167,77,cost(i)+' 金币',()=>buy(i,shown),state.coins>=cost(i)?'gold':'ice',27)
   }
   txt(units===1?'主线与经典只共用金币和磁铁':'三件装每份比单买三次省下半件的金币',375,mid+259,25,ink,null);
   button('back',158,mid+365,166,80,'返回',()=>{panel=shopFrom;until=0},'ice',29);
   button('energy',345,mid+365,164,80,'体力',energyShop,'blue',29);
   button('gift',564,mid+365,230,80,'福利兑换',gift,'green',29);
   return
  }
  if(panel==='energy'){
   card(900,'体力补给');
   txt(energyLabel()+'    ·    '+state.coins+' 金币',375,mid-276,31,ink,null,560);
   txt(state.energy<5?clock(state.refillAt-Date.now())+' 后恢复 1 点':'每 15 分钟恢复 1 点，最多 5 点',375,mid-216,26,'#45699a',null);
   for(const [i,[duration,cost]] of supplies.map((cost,i)=>[i*10,cost]).entries()){
    const y=mid-117+100*i;
    txt(duration?duration+' 分钟无限体力':'补满体力',238,y,30,ink,null,294);
    button('energy'+duration,536,y,200,72,cost+' 金币',()=>supply(duration,cost),state.coins>=cost?'gold':'ice',28)
   }
   txt('进入挑战扣 1 点，过关返还 1 点',375,mid+262,24,ink,null);
   button('back',375,mid+355,260,77,'返回',()=>{panel=energyFrom;until=0},'ice');
   return
  }
  if(panel==='win'){
   card(828,g.level.name+' · 已完成');
   const a=310+Math.min(1,(time-winTime)/250)*38;
   rect(375-a/2-7,mid-250-7,a+14,a+14,25,'#ffcc42');
   c.save();round(c,375-a/2,mid-250,a,a,18);c.clip();c.imageSmoothingEnabled=false;
   c.drawImage(winning,375-a/2,mid-250,a,a);c.restore();
   txt(earned<25?'重玩奖励  +'+earned+' 金币':'金币 +'+earned+'    ·    连续通关 '+state.streak+' 次',375,mid+165,32,'#995522',null);
   txt('最高 '+g.best+' 连击    ·    已收集 '+collected()+' 幅',375,mid+228,27,ink,null);
   const next=state.stage;
   button('home',154,mid+331,152,88,'主页',toHome,'blue');
   button('album',332,mid+331,152,88,'图鉴',()=>gallery(pageOf(g.level.id)),'ice');
   button('next',551,mid+331,241,88,next===g.level.id+1?'下一关':'继续第 '+next+' 关',()=>start(next),'green',32);
   return
  }
  const stuck=panel==='stuck';
  card(505,stuck?'暂时没有空位':'重新开始本关？');
  txt(stuck?'持有 '+state.coins+' 金币，'+(collected()<2?'本关重试免费':energyLabel()):collected()<2?'本关的彩桶会回到初始位置。':energyLabel()+'，重试将重新布置彩桶。',375,mid-78,29,ink,null);
  if(stuck){
   button('rescue',375,mid+53,480,92,(g.slots<g.level.max?'本关加一格':'装满一桶复活')+' · '+rescueCost()+' 金币',rescue,state.coins>=rescueCost()?'green':'ice',31);
   button('concede',233,mid+168,221,72,'认输',concede,'gold');
   button('retry',509,mid+168,238,72,'重新挑战',restart,'ice')
  }else{
   button('back',375,mid+53,454,92,'继续玩',back,'green',33);
   button('confirm',375,mid+168,250,72,'重新开始',restart,'ice')
  }
 }
 let winning;
 function render(){
  hits=[];scene();
  if(panel&&!(home&&panel===tab))modal();
  if(time<until)tip(message);
  for(const p of particles){
   const t=p.t;
   if(!p.party&&panel)continue;
   view.c.fillStyle=p.color;
   view.c.fillRect(p.x+p.vx*t,p.y+p.vy*t+(p.party?910:0)*t*t,p.size,p.size*(p.party?1.65:1))
  }
  const stamp=[g.level.id,g.moves,g.used,g.slots,g.status,panel,page,H,scroll,state.daily.sold,state.daily.cycle].join('|');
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
  if(!e.isPrimary||held||loading||closed||dialog||panel!==canvas.dataset.panel)return;
  sound.resume(home);canvas.setPointerCapture(e.pointerId);
  const [px,py]=point(e);drag={px,py,panel,scroll,daily:state.daily,moved:false}
 });
 canvas.addEventListener('pointermove',e=>{
  if(!drag||!e.isPrimary||held||panel!==drag.panel)return;
  const dy=drag.py-point(e)[1];
  if(panel==='collection'&&drag.py>210&&drag.py<H-189){
   if(Math.abs(dy)>12)drag.moved=true;
   if(drag.moved){scroll=Math.max(0,Math.min(scrollLimit(H),drag.scroll+dy));changed=true}
   return
  }
  if(!panel&&drag.py>=rows&&drag.py<foot&&Math.abs(dy)>30)drag.moved=true
 });
 canvas.addEventListener('pointercancel',()=>drag=null);
 canvas.addEventListener('pointerup',e=>{
  if(!drag||!e.isPrimary)return;
  const d=drag;drag=null;
  if(d.moved||closed||held||loading||panel!==d.panel||d.panel==='daily'&&state.daily!==d.daily)return;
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
 if(window.sandControl)window.sandControl.bindWorld?.(wallet=>{
  state.coins=wallet.coins;state.items=wallet.items;changed=true
 });
 resize();await start(state.stage,true);
 window.addEventListener('resize',resize);
 window.sandGame={pause(){held=true;drag=null},resume(){held=false;previous=0;changed=true},isPaused(){return held}};
 window.sandDirector={on(_,f){afterFrame=f},off(){afterFrame=null;closed=true;dialog?.remove()}};
 window.sandAfterDraw='frame';
 window.dispatchEvent(new Event('sand-ready'));requestAnimationFrame(frame)
}
