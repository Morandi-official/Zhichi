import {layout,flight,arc,onShelf,softPress,pitch,gate,gateBounds} from './motion.js';
import {GrainTrail,pourTicks} from './pail.js';
import {prices,bundles,supplies,revive,clearCoins} from './prices.js';
import {daily,readDaily} from './daily.js';
import {hub,gear,chapterSize,scrollLimit} from './home.js';
import {giftWindow} from './gifts.js';
import {Sand,colors,orient,primaryRows} from './grains.js';
import {paint,round,miniature,theme,ink,cream,tools,icons} from './studio.js';
const pages=100,perPage=25,last=pages*perPage,refillMs=15*60*1000;
// The drawing gate and the physics step must agree. Rounded 60/120 Hz
// timestamps can arrive a fraction early. Carry that fraction forward
// instead of redrawing the same simulation state on every display tick.
const stepMs=1000/60,dueMs=stepMs-.8;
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
 return {shared:1,starter:2,stage:first<=last?first:Math.max(11,clamp(s?.stage)),won,
  daily:readDaily(s?.daily),sound:s?.sound!==false,music:s?.music!==false,vibrate:s?.vibrate!==false,
  mail:(Array.isArray(s?.mail)?s.mail:[]).filter(id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)),
  giftDevice:/^[a-f0-9]{32}$/.test(s?.giftDevice)?s.giftDevice:'',
  gifts:(Array.isArray(s?.gifts)?s.gifts:[]).filter(id=>typeof id==='string'&&/^\d{3,4}$/.test(id)).slice(0,4096),
  energy:clamp(s?.energy,5,5),refillAt:clamp(s?.refillAt,Number.MAX_SAFE_INTEGER),
  unlimited:clamp(s?.unlimited,Number.MAX_SAFE_INTEGER),
  coins:clamp(s?.coins,9999999,window.sandControl?.startingCoins),streak:clamp(s?.streak),items:tools.map((_,i)=>clamp(s?.items?.[i],99999,3))}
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
 let g,view,H,side,x,y,track,rows,rowHeight,foot,bg,geometry,pressed,merges=[],finishing=[];
 const origins=new WeakMap(),trails=new WeakMap();
 const press=(id,x,y,draw)=>softPress(view.c,pressed,time,id,x,y,draw);
 function measure(){
  if(g)({side,x,y,track,rows,foot,rowHeight}=geometry=layout(H,g))
 }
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
 let units=1,lastDeal=-1000,message='',until=0,time=0,particles=[],earned=0,replay=false,winTime=0,hits=[],signature='';
 function grant({id,coins,items,tickets}){
  if(held||closed||loading||dialog||tickets!==0||typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))return false;
  if(state.mail.includes(id))return true;
  if(!Number.isSafeInteger(coins)||clamp(coins,99999)!==coins||state.coins+coins>9999999||!Array.isArray(items)||items.length!==3||
   state.items.some((n,i)=>!Number.isSafeInteger(items[i])||clamp(items[i],99)!==items[i]||n+items[i]>99999))return false;
  const oldItems=state.items;
  state.coins+=coins;state.items=oldItems.map((n,i)=>n+items[i]);state.mail.push(id);
  try{
   persist();
   if(!window.sandControl?.saveError){changed=true;return true}
  }catch{}
  state.coins-=coins;state.items=oldItems;state.mail.pop();
  return false
 }
 function persist(){localStorage.setItem('album',JSON.stringify({...state,won:[...state.won]}))}
 function hint(s,duration=1700){message=s;until=time+duration;changed=true}
 function touch(id,x,y,w,h,run){hits.push({id,x,y,w,h,run})}
 function resize(){
  const h=Math.round(750*canvas.clientHeight/Math.max(1,canvas.clientWidth));
  if(!h||H===h)return;
  H=canvas.height=Math.max(1334,Math.min(1695,h));canvas.width=750;
  view=paint(canvas,touch,press);measure();changed=true
 }
 function win(){
  until=0;winTime=time;
  replay=state.won.has(g.level.id);
  if(!replay){
   state.won.add(g.level.id);state.streak++;
   const first=firstUncleared(state.won);
   state.stage=first<=last?first:11
  }else if(state.won.size===last&&g.level.id===state.stage)state.stage=state.stage===last?11:state.stage+1;
  if(paid){
   refreshEnergy();state.energy=Math.min(5,state.energy+1);paid=false;
   if(state.energy===5)state.refillAt=0
  }
  earned=Math.min(clearCoins,9999999-state.coins);
  state.coins+=earned;persist();
  sound.play('win');tool=-1;panel='win';
  for(let i=0;i<82;i++)particles.push({x:375,y:H*.51,vx:(Math.random()-.5)*850,vy:-330-Math.random()*850,
   t:0,life:1+Math.random(),size:7+Math.random()*9,color:colors[i%11],party:true})
 }
 function sparkle(a){
  if(!a||a.x<gate||a.x>750-gate)return;
  for(let i=0;i<9;i++)particles.push({x:a.x,y:a.y-11,spark:true,vx:Math.cos(i*2.4)*103,
   vy:Math.sin(i*2.4)*104-120,t:0,life:.29,size:10+i%4,color:'#fff397'})
 }
 function effect(type,b,n,columns){
  if(state.vibrate&&(type==='send'||type==='win'))globalThis.navigator?.vibrate?.(type==='send'?10:42);
  if(type==='send')origins.set(b,{...n,fired:g.tick});
  if(type==='triple')for(const source of n){
   if(source===b)continue;
   trails.delete(source);
   const from=flight(geometry,g,source,origins.get(source));
   if(!from)continue;
   const leave=Math.min(1,source.age/g.flightTicks);
   const mask=gateBounds(from,leave);
   if(mask.right>mask.left&&mask.alpha)
    merges.push({from,leave,dy:from.y-geometry.track,to:b,tick:g.tick,b:source})
  }
  if(type==='win')return win();
  if(type==='stuck'){panel='stuck';tool=-1;sound.play('lose');return}
  if(type==='sand'){
   sound.play('xisha');
   let trail=trails.get(b);
   if(!trail)trails.set(b,trail=new GrainTrail());
   trail.collect(g.tick,n,columns);
   return
  }
  if(type==='done'&&b.slot!=null){
   // The slot is free immediately. Keep the last cup on its carrier only
   // for the falling grains, always shorter than a new throw into that slot.
   if(trails.get(b)?.pending(g.tick))finishing.push({b,tick:g.tick});
   else sparkle(flight(geometry,g,b,origins.get(b)))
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
   g=next;measure();merges=[];finishing=[];bg=level.bg;home=showHome;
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
 function scene(){
  const {c,rect,icon,txt,board,button,linear,pail}=view;
  if(home){
   const now=Date.now();
   hub({view,H,time,touch,state,tab,scroll,now,select,settings,shop,energyShop,refreshEnergy,
    count:collected(),openChapter,start:()=>start(state.stage),album:()=>gallery(pageOf(Math.max(1,collected()))),
    gift,guide,market:()=>{
     daily({view,H,state,touch,hint,charge,persist,sound,refreshEnergy,shop,gift,now})
    }});
   return
  }
  const {press}=view;
  const l=geometry;
  icon('bg'+bg,375,H/2,750,Math.max(1680,H));
  view.conveyorBed(track,g.phase,pitch);
  const width=(side+34)*1.128;
  icon('ding'+bg,375,y-width*.176,width,width*.513);
  board(g,x,y,side);
  // Leave the top of the field visible and keep all legacy actions reachable.
  gear(view,touch,settings,y-55);
  press('shop',108,32,()=>{
   rect(19,13,159,44,22,'#fff6dc');icon('coin',41,33,55);
   txt(state.coins,110,36,28,'#af5929',null,102)
  });
  touch('shop',103,34,196,68,shop);
  press('album',679,y-57,()=>{
   rect(622,y-84,114,55,28,'#214d6dbd');txt('图鉴',679,y-55,27,'white',null)
  });
  touch('album',679,y-57,134,76,()=>gallery(pageOf(g.level.id)));
  rect(262,y-94,226,60,28,'#fffdf9');
  txt((g.level.hard?'挑战 ':'关卡 ')+g.level.id,375,y-72,30,'#352737',null,200);
  rect(210,y-63,330,34,17,'#fff');
  rect(215,y-58,320,24,12,'#75b2cf');
  const amount=g.total-g.remaining,prog=amount/g.total;
  if(prog)rect(215,y-58,Math.max(9,320*prog),24,12,'#ffbb2d');
  rect(275,y-23,206,47,24,'#2e203976');
  txt('✦',273,y,56,'#ffe73e','#c96520');
  txt(amount,386,y+1,35,'#fff','#756b79',145);
  const lift=[],carried=[];
  function beltHit(a,b,bounds){
   const {left,right}=bounds;
   if(right>left&&bounds.alpha>.05)
    touch('belt'+b.id,(left+right)/2,a.y,right-left,a.h,()=>pick(b,false))
  }
  function cast(a,b,bounds,active=true,opacity=1){
   const {x:px,y:py,w,h,tilt,roll}=a;
   const {left,right,edge,alpha}=bounds;
   if(right<=left||!alpha)return;
   c.save();
   if(edge&&Math.min(px,750-px)<edge+w*.7){
    // The metal side covers stay in front of the moving belt. Incoming
    // sand and numbers pass under exactly the same edge as the shell.
    c.beginPath();c.rect(edge,0,750-2*edge,H);c.clip()
   }
   c.globalAlpha=alpha*opacity;
   if(active&&tool===2)rect(px-w/2,py-h/2,w,h,30,'#fff899');
   if(roll){c.translate(px,py);c.rotate(roll);c.translate(-px,-py)}
   const trail=trails.get(b),pending=trail?.pending(g.tick);
   pail(pending?{...b,qty:b.qty+pending}:b,px,py,w,h,true,tilt,1);
   if(trail){
    c.globalAlpha=alpha*opacity;
    trail.draw(c,l,a,g.tick,colors[b.color])
   }
   c.restore()
  }
  // Project shadows before drawing any bodies. A rapid second throw
  // should never darken the first cup, the controls, or the labels.
  for(const b of g.belt){
   const a=flight(l,g,b,origins.get(b));
   if(!a)continue;
   const air=b.age<g.flightTicks,bounds=gateBounds(a,b.age/g.flightTicks);
   if(bounds.right<=bounds.left||!bounds.alpha)continue;
   const {x:px,w,h,arch,ground}=a;
   c.save();
   if(bounds.edge&&Math.min(px,750-px)<bounds.edge+w*.72+12){
    c.beginPath();c.rect(bounds.edge,0,750-2*bounds.edge,H);c.clip()
   }
   c.globalAlpha=(.27-.16*arch)*bounds.alpha;
   c.fillStyle='#392306';c.beginPath();
   c.ellipse(px-6-arch*16,ground+h*.39,w*(.43-.09*arch),h*(.14+.09*arch),-.13,0,2*Math.PI);
   c.fill();c.restore();
   (air?lift:carried).push([a,b,bounds]);
   if(!air||tool!==2)beltHit(a,b,bounds)
  }
  for(const [a,b,bounds] of carried)cast(a,b,bounds);
  for(let i=finishing.length-1;i>=0;i--){
   const {b,tick}=finishing[i],age=g.tick-tick;
   const a=flight(l,g,b,origins.get(b),b.age+age);
   if(!a||age>pourTicks+3){
    finishing.splice(i,1);
    sparkle(a);continue
   }
   cast(a,b,gateBounds(a,1),false,Math.min(1,(pourTicks+4-age)/4))
  }
  icon('capacity',99,track+76,138,71);
  txt(g.used+'/'+g.slots,99,track+75,34,'white','#903e24',96);
  if(!g.space)txt('已满',211,track+65,24,'#fff8e4','#703928');
  if(g.pending.length>4)txt('余 '+g.pending.length+' 桶',560,track+64,23,'white','#624026',164);
  const list=[],links=new Map();
  // Back to front gives the front lip priority over a partly obscured row.
  for(const q of g.q)for(const b of q){
   if(b.row+b.wide>primaryRows)break;
   if(q!==g.q[b.col])continue;
   const ready=tool===0||!g.reason(b);
   const p=onShelf(l,b,ready,g.tick);
   list.push({b,p,ready});
   if(b.tag>=101&&b.tag<=106){
    const other=links.get(b.tag);
    if(other){
     c.save();c.translate((p.x+other.x)/2,(p.y+other.y)/2);
     c.rotate(Math.atan2(p.y-other.y,p.x-other.x));
     icon('lianjieqi',0,0,Math.hypot(p.x-other.x,p.y-other.y),47);c.restore()
    }
    links.set(b.tag,p)
   }
  }
  list.sort((a,b)=>b.b.row-a.b.row);
  for(const {b,p,ready} of list){
   const id=b.row===0?'pot'+b.col:'queued'+b.id;
   const {x:px,y:py,w,h}=p;
   press(id,px,py,()=>{
    if(tool===0){
     c.save();c.beginPath();c.ellipse(px,py+h*.34,w*.61,h*.32,0,0,2*Math.PI);
     c.strokeStyle='#fff86e';c.lineWidth=7;c.stroke();c.restore()
    }
    pail(b,px,py,w,h,ready)
   });
   touch(id,px,l.first+l.rowHeight*(b.row+(b.wide-1)*.5),l.cell*b.wide-2,Math.min(l.rowHeight*b.wide,h+12),()=>pick(b,true))
  }
  if(!g.pending.length&&g.status==='play'&&!lift.length)txt('最后的彩沙正在入桶…',375,(rows+foot)/2,31);
  else if(g.level.id===1&&g.moves===0){
   const p=list[0].p;
   icon('help',p.x+87+8*Math.sin(time/200),p.y-31+7*Math.sin(time/200),151,77);
   txt('轻点彩桶，接住同色的沙子',375,l.first+l.size*1.09,30,'#854025','#ffefac')
  }
  // When two throws cross, the one closer to the player is in front.
  if(lift.length>1)lift.sort((a,b)=>a[0].ground-b[0].ground);
  for(const [a,b,bounds] of lift){
   cast(a,b,bounds);
   if(tool===2)beltHit(a,b,bounds)
  }
  if(merges.length)merges=merges.filter(m=>g.tick-m.tick<g.flightTicks&&g.belt.includes(m.to));
  for(const merge of merges){
   const to=flight(l,g,merge.to,origins.get(merge.to));
   if(!to)continue;
   const u=(g.tick-merge.tick)/g.flightTicks;
   // The target is already in flight. A second lift would pass through
   // the board frame. Uncover the old cup only after it clears its gate.
   merge.from.y=track+merge.dy;
   const a=arc(merge.from,to,u,0);
   cast(a,merge.b,gateBounds(a,Math.max(u,(1-u)*merge.leave)),false,1-u*u)
  }
  const base=H-91;
  for(let i=0;i<3;i++){
   const px=105+169*i;
   press('tool'+i,px,base,()=>{
   if(i===tool)rect(px-69,base-62,138,144,46,'#fff4afd6');
   icon(icons[i]+bg,px,base,109);
   rect(px+24,base-57,52,42,21,'#ff7254');txt(state.items[i]||'+',px+50,base-35,25,'white',null);
   txt(i===tool?'取消':tools[i],px,base+59,27);
   });touch('tool'+i,px,base+7,148,141,()=>use(i))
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
  const u=Math.min(1,(time-openedAt)/240);
  if(u<1){
   const scale=1-.072*Math.cos(u*7)*(1-u)**2;
   c.translate(375,mid);c.scale(scale,scale);c.translate(-375,-mid)
  }
  function card(h,title){
   rect(34,mid-h/2+10,682,h,55,'#264d88');
   rect(34,mid-h/2,682,h,55,cream);
   rect(44,mid-h/2+10,662,h-20,47,'#fffcf4');
   txt(title,375,mid-h/2+74,46,'#24427c',null)
  }
  if(panel==='settings'){
   card(824,'设置');
   const reason=window.frameElement?.dataset?.sandReason;
   txt('兼容模式'+(/^S[1-4]\d$/.test(reason)?' · '+reason:''),375,mid+382,22,'#697085',null);
   for(const [i,[key,art,title]] of [['music','music','音乐'],['sound','sfx','音效'],['vibrate','vibrate','振动']].entries()){
    const x=184+i*191,on=state[key];
    view.press(key,x,mid-138,()=>{
    icon(art+(on?'On':'Off'),x,mid-162,142,144);
    txt(title+' · '+(on?'开':'关'),x,mid-57,27,on?'#234878':'#78869c',null);
    });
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
   txt(units===1?'购买后道具会加入当前背包':'三件装每份比单买三次省下半件的金币',375,mid+259,25,ink,null);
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
   txt(replay?'重玩奖励  +'+earned+' 金币':'金币 +'+earned+'    ·    连续通关 '+state.streak+' 次',375,mid+165,32,'#995522',null);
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
 let winning,lastPanel,openedAt=0;
 function render(){
  hits=[];scene();
  if(lastPanel!==panel){openedAt=time;lastPanel=panel}
  if(panel&&!(home&&panel===tab)){view.c.save();modal();view.c.restore()}
  if(time<until)tip(message);
  for(const p of particles){
   const t=p.t;
   if(!p.party&&panel)continue;
   const c=view.c;
   c.fillStyle=p.color;
   if(p.spark){
    const u=1-t/p.life,x=p.x+p.vx*t,y=p.y+p.vy*t,s=u*p.size;
    c.fillRect(x-s,y-2,2*s,4);c.fillRect(x-2,y-s,4,2*s)
   }else c.fillRect(p.x+p.vx*t,p.y+p.vy*t+910*t*t,p.size,p.size*1.65)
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
  const [px,py]=point(e);
  const hit=hits.slice().reverse().find(h=>Math.abs(px-h.x)<=h.w/2&&Math.abs(py-h.y)<=h.h/2);
  if(!hit)return;
  pressed={at:time,id:hit.id};changed=true;
  drag={px,py,panel,scroll,daily:state.daily,moved:false,hit}
 });
 canvas.addEventListener('pointermove',e=>{
  if(!drag||!e.isPrimary||held||panel!==drag.panel)return;
  const [px,py]=point(e),dy=drag.py-py;
  if(Math.abs(px-drag.px)>32||Math.abs(dy)>28){drag.moved=true;pressed=null;changed=true}
  if(panel==='collection'&&drag.py>210&&drag.py<H-189){
   if(Math.abs(dy)>12)drag.moved=true;
   if(drag.moved){scroll=Math.max(0,Math.min(scrollLimit(H),drag.scroll+dy));changed=true}
   return
  }

 });
 canvas.addEventListener('pointercancel',e=>{if(e.isPrimary!==false){pressed=drag=null;changed=true}});
 canvas.addEventListener('pointerup',e=>{
  if(!drag||!e.isPrimary)return;
  const d=drag;drag=null;
  if(pressed)pressed={...pressed,at:time,up:true};
  changed=true;
  const [px,py]=point(e);
  if(Math.abs(px-d.px)>40||Math.abs(py-d.py)>35)return;
  if(d.moved||closed||held||loading||panel!==d.panel||d.panel==='daily'&&state.daily!==d.daily)return;
  // Use the original press target. A belt may have advanced by release.
  Promise.resolve(d.hit.run()).catch(err=>{console.error(err);hint('读取失败，请重新打开游戏')})
 });
 function frame(now){
  if(closed)return;
  requestAnimationFrame(frame);
  if(held||loading){previous=0;return}
  if(previous&&now-previous+(panel?0:acc)<dueMs&&!changed)return;
  const elapsed=previous?Math.min(100,now-previous):0;
  previous=now;time+=elapsed;
  if(pressed){
   changed=true;
   if(pressed.up&&time-pressed.at>=300)pressed=null
  }
  if((panel==='home'&&!dialog)||time-openedAt<265)changed=true;
  if(!panel){
   acc+=elapsed;
   while(acc>=dueMs){g.step();acc-=stepMs}
   changed=true
  }
  if(message&&time>=until){message='';changed=true}
  if(particles.length&&(!panel||panel==='win')){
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
 resize();await start(state.stage,true);
 window.addEventListener('resize',resize);
 window.sandGame={grant,pause(){held=true;drag=pressed=null},resume(){held=false;previous=0;changed=true},isPaused(){return held}};
 window.sandDirector={on(_,f){afterFrame=f},off(){afterFrame=null;closed=true;dialog?.remove()}};
 window.sandAfterDraw='frame';
 window.dispatchEvent(new Event('sand-ready'));requestAnimationFrame(frame)
}
