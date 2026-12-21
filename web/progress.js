import {read,store} from './platform.js';
import {catalog} from './catalog.js';
function loadProgress(){
 const d={xp:0,history:[],games:{},recent:[],badges:[],...read('life',{})};
 // The original profile inferred six avatar unlocks from game-specific wins.
 // Remember those awards before projecting the profile onto the current games.
 // Do not touch standalone saves, lifetime XP, online totals or earned medals.
 const owns=new Set(d.avatars||[]);
 const won=id=>d.games[id]?.wins>0;
 for(const [id,keys] of [[11,['beat']],[12,['kitchen']],[13,['rift']],[14,['lantern']],[15,['isles']],[18,['crates','links']]]){
   if(keys.every(won))owns.add(id)
 }
 if(d.duels>0)owns.add(10);
 if(d.games.drift?.wins>=3)owns.add(15);
 // Awards unlocked by participating in retired games remain available.
 if(d.games.conquest?.count>0)owns.add(14);
 if(d.games.sky?.count>0)owns.add(11);
 if(d.games.bastion?.count>0)owns.add(12);
 if(won('sky'))owns.add(16);
 if(won('bastion'))owns.add(17);
 if(won('sky')&&won('bastion'))owns.add(18);
 d.avatars=Array.from(owns);
 d.bond??={seconds:0,days:0,by:{},recent:[]};
 const has=k=>Object.hasOwn(catalog,k);
 d.games=Object.fromEntries(Object.entries(d.games).filter(([k])=>has(k)));
 d.history=d.history.filter(h=>h&&has(h.id));
 d.recent=d.recent.filter(ref=>typeof ref==='string'&&has(ref.split('-').at(-1)));
 if(d.last&&!d.recent.includes(d.last.ref))delete d.last;
 return d;
}
const data=loadProgress();
const level=x=>Math.floor((Math.sqrt(9+x*.1)-3)/2)+1;
const xpAt=l=>40*(l-1)*(l+2);
export const life=()=>({...data,level:level(data.xp),need:xpAt(level(data.xp)+1),base:xpAt(level(data.xp))});
const variety=d=>Object.keys(d.bond.by).length;
export const badges=[
 ['初次相逢','和伙伴一起度过第一分钟','people',d=>d.online>0||d.bond.seconds>=60],
 ['合拍搭档','与伙伴一起玩满 10 分钟','heart',d=>Object.entries(d.bond.by).reduce((n,[k,v])=>n+(['watch','call'].includes(k)?0:v),0)>=600],
 ['游乐达人','一起体验四种活动','game',d=>variety(d)>=4],
 ['如约而至','在三个不同的日子相聚','cup',d=>d.bond.days>=3],
 ['掌间星海','与伙伴累计相伴一小时','star',d=>d.bond.seconds>=3600],
 ['远方来信','一起看或单独通话满 5 分钟','compass',d=>(d.bond.by.watch||0)+(d.bond.by.call||0)>=300],
 ['长久陪伴','在十个不同的日子相聚','crown',d=>d.bond.days>=10],
 ['星光满载','收获 2000 颗星光','bolt',d=>d.xp>=2000]
];
const masks=[
 ['浪花水手','和伙伴相伴一分钟',d=>d.online>0||d.bond.seconds>=60],
 ['星星队长','累计获得 160 颗星光',d=>d.xp>=160],
 ['林间骑士','一起体验两种活动',d=>variety(d)>=2],
 ['金羽乐手','一起玩双刃战士满 1 分钟',d=>d.bond.by.blade>=60],
 ['柴犬主厨','一起玩坏蛋冰淇淋满 1 分钟',d=>d.bond.by.ice>=60],
 ['月影蝶','完成一局漂移竞速',d=>d.games.drift?.count>0],
 ['灯丸','一起玩飞机大战满 1 分钟',d=>d.bond.by.air>=60],
 ['蓝湾信使','一起玩漂移竞速满 5 分钟',d=>d.bond.by.drift>=300],
 ['青空飞龙','与伙伴相伴 20 分钟',d=>d.bond.seconds>=1200],
 ['晨曦狮王','在两个不同的日子相聚',d=>d.bond.days>=2],
 ['谜语法师','一起体验三种活动',d=>variety(d)>=3],
 ['花冠兔','集齐八枚旅程徽章',d=>d.badges.length>=badges.length]
];
export const trophies=()=>masks.map(([name,hint,test],j)=>({id:8+j,name,hint,open:data.avatars.includes(8+j)||!!test(data)}));
function award(){
 const medals=[];
 badges.forEach((a,j)=>{if(!data.badges.includes(j)&&a[3](data)){data.badges.push(j);medals.push(j)}});
 return medals
}

// Only one foreground activity per second. No names, room codes or media IDs.
export function activity(s,hidden,cinema,calling){
 const r=s.room;
 if(hidden||s.net!=='online'||!r||r.solo||!r.players[0]?.online||!r.players[1]?.online)return '';
 if(r.phase==='play'&&!r.paused&&!r.outcome&&Object.hasOwn(catalog,r.game))return r.game;
 // While browsing only the host has an Android surface. Wait for a
 // decoded preview on the guest (or its acknowledgement on the host).
 const shared=cinema.mode==='browse'?(cinema.host?cinema.ack:cinema.shown):
   cinema.mode==='player'&&cinema.surface;
 if(cinema.active&&shared&&!cinema.local&&!cinema.hide&&!cinema.protected)return 'watch';
 return calling?'call':''
}
let previous='',since=0,dirty=0;
export function together(kind='',now=performance.now(),date=new Date()){
 if(previous!==kind||now<since||now-since>3500){
  if(dirty){store('life',data);dirty=0}
  since=now;previous=kind;return
 }
 if(!kind||now-since<1000)return;
 const n=Math.floor((now-since)/1000),b=data.bond;
 since+=n*1000;
 const day=date.getFullYear()+'-'+(date.getMonth()+1)+'-'+date.getDate();
 if(b.last!==day){b.days++;b.last=day}
 b.by[kind]=(b.by[kind]||0)+n;
 let row=b.recent.find(r=>r.day===day&&r.id===kind);
 if(!row)row={day,id:kind,seconds:0};
 if(row!==b.recent[0])b.recent=[row,...b.recent.filter(r=>r!==row)].slice(0,8);
 row.seconds+=n;
 data.xp+=4*(Math.floor((b.seconds+n)/60)-Math.floor(b.seconds/60));
 b.seconds+=n;dirty+=n;
 if(award().length||dirty>=12){store('life',data);dirty=0}
}
export function record(game,room,practice){
 const {code,round}=room;
 if(!room.outcome)return null;
 const ref=(practice?'solo-':'net-')+code+'-'+round+'-'+game.id;
 if(data.recent.includes(ref))return data.last?.ref===ref?data.last:null;
 const before=trophies(),old=level(data.xp);
 const slot=data.games[game.id]||{count:0};
 const xp=(practice?12:28)+(slot.count?0:12);
 slot.count++;data.games[game.id]=slot;
 if(!practice)data.online=(data.online||0)+1;
 data.xp+=xp;
 const medals=award();
 data.recent=[ref,...data.recent].slice(0,32);
 const unlocked=trophies().filter((q,j)=>q.open&&!before[j].open).map(q=>q.id);
 data.last={ref,xp,unlocked,newLevel:level(data.xp)>old?level(data.xp):null,medals};
 store('life',data);return data.last;
}
