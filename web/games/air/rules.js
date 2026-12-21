// 720 × 1000. Server and practice share a fixed 30 Hz simulation. All
// targeting, damage, drops and card offers are decided here, never in draw().
export const STAGES=8;
export const CARDS=[
 ['火力改装','主炮及侧炮伤害提高 30%'],
 ['极速机炮','机炮射速提高 26%'],
 ['侧翼齐射','两侧各追加 25% 火力'],
 ['追踪火箭','每 1.2 秒发射一枚追踪弹'],
 ['钨钢穿甲','子弹多穿透一架，威力加 12%'],
 ['强力磁铁','吸取范围多 85，双发多 5 秒'],
 ['重型装甲','耐久上限加 2，立即修复 2 点'],
 ['轰炸编队','每关多一枚炸弹，威力加 35%'],
 ['机动护盾','受击无敌多 0.6 秒并消除附近敌弹'],
 ['连锁闪击','击落后对最近敌机追加 1.5 点伤害'],
 ['交叉火力','每关开场获得 7 秒双发'],
 ['紧急增压','每击落 10 架获得 5 秒双发']
].map(([name,desc])=>({name,desc}));
const scores=[100,500,1500,10000],radius=[18,31,49,84],height=[15,34,66,96];
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const near=(a,b,r)=>(a.x-b.x)**2+(a.y-b.y)**2<=r*r;
const random=s=>(s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0)/4294967296;
const less=(t,dt)=>Math.max(0,t-dt);
const round=Math.round;
const secs=t=>round(t*100)/100;
const flight=n=>30+n;
function pilot(x){
 return {x,y:805,tx:x,ty:805,hp:5,max:5,inv:2,double:0,bombs:1,score:0,kills:0,combo:0,
  comboTime:0,down:0,rescue:0,levels:Array(CARDS.length).fill(0),cards:[],pick:-1,
  trigger:0,rocket:.6,lock:0}
}
export function create(seed,solo=false){
 return {seed:seed>>>0,rng:seed>>>0,solo:solo===true,stage:1,phase:'fly',time:0,elapsed:0,left:flight(1),
  p:solo===true?[pilot(360)]:[pilot(245),pilot(475)],enemies:[],shots:[],drops:[],events:[],
  serial:0,spawn:.1,group:0,supply:5,supplies:0,result:null}
}
export function bot(){return null}
// Identical movement for server authority and immediate local prediction.
export function predict(p,x,y,dt){
 const dx=clamp(x,34,686)-p.x,dy=clamp(y,105,927)-p.y;
 const d=Math.hypot(dx,dy),f=d?Math.min(1,dt*1380/d):0;
 return {x:p.x+dx*f,y:p.y+dy*f}
}
function event(s,obj,k,i,n){
 if(s.events.length>=16)s.events.shift();
 s.events.push({id:++s.serial,x:round(obj.x),y:round(obj.y),k,i,n,ttl:.46})
}
export function input(s,i,a){
 if(s.result||(i!==0&&i!==1)||!s.p[i]||!a)return;
 const p=s.p[i];
 if(s.phase==='pick'){
  if(a.stage===s.stage&&p.pick===-1&&Number.isInteger(a.pick)&&a.pick>=0&&a.pick<3)p.pick=a.pick;
  return
 }
 if(p.hp<=0)return;
 if(Number.isFinite(a.x)&&Number.isFinite(a.y)){
  p.tx=clamp(a.x,34,686);p.ty=clamp(a.y,105,927)
 }
 if(a.bomb===1&&p.bombs>0&&!p.lock){
  p.bombs--;p.lock=.7;p.inv=Math.max(p.inv,1.1);
  s.shots=s.shots.filter(b=>b.i!==2);
  for(const e of s.enemies)if(e.y>-height[e.k]){
   damage(e,e.k===3?13*(1+.35*p.levels[7]):e.hp,i)
  }
  event(s,p,'bomb',i,p.bombs)
 }
}
function end(s,win){
 const score=s.p.map(p=>p.score);
 s.result={winner:win?'both':'loss',score:[score[0],score[1]||0],
  text:(win?'八关全胜':s.left<=0?'首领突围':'止步第 '+s.stage+' 关')+' · 共击落 '+s.p.reduce((n,p)=>n+p.kills,0)+' 架'}
}
function clear(s){
 s.shots=[];s.enemies=[];s.drops=[];
 if(s.stage===STAGES){end(s,true);return}
 s.phase='pick';s.left=16;
 for(const p of s.p){
  // One weapon is always offered. No duplicates, no maxed cards.
  const pool=p.levels.flatMap((n,id)=>n<3?[id]:[]),weapon=pool.filter(id=>id<=4);
  const choose=a=>a[Math.floor(random(s)*a.length)];
  p.cards=[choose(weapon)];
  while(p.cards.length<3)p.cards.push(choose(pool.filter(id=>!p.cards.includes(id))));
  const j=Math.floor(random(s)*3);
  [p.cards[0],p.cards[j]]=[p.cards[j],p.cards[0]];
  p.pick=-1
 }
}
function next(s){
 s.stage++;s.phase='fly';s.elapsed=0;s.left=flight(s.stage);
 s.spawn=.2;s.group=0;s.supply=5;s.supplies=0;s.events=[];
 s.p.forEach((p,i)=>{
  const id=p.cards[p.pick<0?0:p.pick];
  p.levels[id]++;
  p.cards=[];p.pick=-1;
  p.max=5+2*p.levels[6];p.hp=Math.min(p.max,Math.max(2,p.hp+1)+(id===6?2:0));
  p.x=p.tx=s.solo?360:i?475:245;p.y=p.ty=805;
  p.bombs=Math.min(6,p.bombs+p.levels[7]);p.double=Math.max(p.double,p.levels[10]*7);
  p.inv=2;p.rescue=p.down=p.lock=p.trigger=0;p.rocket=.45;
  event(s,p,'up',i,id)
 })
}
function enemy(s,k,x,y,style){
 const n=s.stage,solo=s.solo;
 // Original small/medium/heavy durability. Later sorties add escorts
 // and tougher armor without slowing down first-stage combat.
 const hp=k===3?round((30+n*12+n*n*.85+(n%4?0:24))*(solo?1:1.68)):
  !k?1:round((k===1?5:15)*(1+.11*(n-1)));
 s.enemies.push({id:++s.serial,k,x,y,hp,max:hp,hit:0,home:x,age:0,style,gun:1+random(s)*.6,volley:0,
  speed:([216,144,72,0][k]*(1+.063*(n-1)))*(.92+.2*random(s))})
}
function wave(s){
 // Alternating diving lines, chevrons and escorts leave room to dodge.
 const n=s.stage,g=s.group++,count=g%3===0?3:g%3===1?2:1;
 const k=g%10===7?2:g%4===2?1:0;
 const x=100+random(s)*520;
 enemy(s,k,x,-height[k],g%3);
 for(let j=1;j<count;j++){
  const d=j===1?(x<360?1:-1):(x<360&&x<160?2:x>560?-2:x<360?-1:1);
  enemy(s,0,x+d*72,-height[k]-54, g%3)
 }
 s.spawn+=Math.max(.42,1.02-.052*n-(s.solo?0:.11))*(.86+.28*random(s))
}
function supply(s){
 const k=[0,1,0,2,1][s.supplies++%5];
 s.drops.push({id:++s.serial,k,x:85+random(s)*550,y:-28,vy:165});
 s.supply+=6.3+random(s)*1.2
}
function shot(s,i,k,x,y,vx,vy,damage,pierce=0){
 if(s.shots.length>=144)return;
 s.shots.push({id:++s.serial,i,k,x,y,vx,vy,damage,pierce,life:i===2?6:1.6,seen:null})
}
function fire(s,p,i,dt){
 const l=p.levels;
 p.trigger-=dt;p.rocket-=dt;
 if(p.trigger<=0){
  p.trigger+=.15/(1+.26*l[1]);
  const power=(1+.08*(s.stage-1))*(1+.30*l[0]+.12*l[4]);
  if(p.double)for(const side of [-1,1])shot(s,i,1,p.x+side*16,p.y-28,0,-990,power,l[4]);
  else shot(s,i,l[0]?1:0,p.x,p.y-36,0,-990,power,l[4]);
  if(l[2])for(const side of [-1,1])shot(s,i,1,p.x+side*28,p.y-14,side*65,-900,power*.25*l[2],l[4])
 }
 if(l[3]&&p.rocket<=0){
  p.rocket=1.2;
  for(let j=0;j<l[3];j++)shot(s,i,2,p.x+24*(j-(l[3]-1)/2),p.y-15,0,-800,3.2+s.stage*.2)
 }
}
function volley(s,e){
 const n=s.stage,boss=e.k===3,wave=e.volley++;
 const count=boss?3+2*Math.floor((n-1)/3):e.k===2?3:1;
 const target=s.p[wave%s.p.length],aim=Math.atan2(target.x-e.x,Math.max(180,target.y-e.y));
 const center=boss&&wave%2?Math.sin(e.age*2)*.36:clamp(aim,-.77,.77);
 const speed=150+12*n+(boss?27:0);
 for(let j=0;j<count;j++){
  const a=center+(j-(count-1)/2)*(boss?.22:.28);
  shot(s,2,3,e.x,e.y+height[e.k]*.64,speed*Math.sin(a),speed*Math.cos(a),1)
 }
 e.gun=boss?1.14-.047*n:1.8
}
function hurt(s,p,i){
 if(p.hp<=0||p.inv)return;
 p.hp--;p.combo=p.comboTime=0;p.inv=1.65+p.levels[8]*.6;
 if(p.levels[8])for(const b of s.shots)if(b.i===2&&near(p,b,125+65*p.levels[8]))b.life=0;
 if(!p.hp){p.down=10;p.double=0;p.inv=0}
 event(s,p,'hit',i,p.hp)
}
function damage(e,hp,i){
 if(e.hp<=0)return;
 e.hp-=hp;e.hit=.09;
 if(e.hp<=0)e.killer=i
}
function enemies(s,dt){
 for(const e of s.enemies){
  if(e.hp<=0)continue;
  e.age+=dt;e.hit=less(e.hit,dt);e.gun-=dt;
  if(e.k===3){
   e.x=360+235*Math.sin(e.age*(.64+.044*s.stage));
   e.y=Math.min(-113+185*e.age,165+22*Math.sin(e.age*1.6));
  }else{
   e.y+=e.speed*dt;
   e.x=clamp(e.home+Math.sin(e.age*(1+e.style*.42))*[0,46,87][e.style],26,694)
  }
  if(e.gun<=0&&e.y>85&&e.y<680&&(e.k>=2||e.k===1&&s.stage>1))volley(s,e);
  s.p.forEach((p,i)=>{
   if(e.hp>0&&p.hp>0&&!p.inv&&((p.x-e.x)/(radius[e.k]+13))**2+((p.y-e.y)/(height[e.k]+13))**2<=1){
    hurt(s,p,i);
    if(e.k!==3)damage(e,e.hp,i)
   }
  })
 }
}
function nearest(s,at,r){
 let best=null,d=r*r;
 for(const e of s.enemies)if(e.hp>0&&e.y>=0&&e.y<1000){
  const q=(at.x-e.x)**2+(at.y-e.y)**2;
  if(q<d){best=e;d=q}
 }
 return best
}
function projectiles(s,dt){
 for(const b of s.shots){
  if(b.life<=0)continue;
  if(b.k===2){
   const target=nearest(s,b,1300);
   if(target){
    const f=800/Math.max(1,Math.hypot(target.x-b.x,target.y-b.y));
    b.vx=(target.x-b.x)*f;b.vy=(target.y-b.y)*f
   }
  }
  b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;
  if(b.i===2){
   for(let i=0;i<s.p.length;i++){
    const p=s.p[i];
    if(p.hp>0&&near(p,b,20)){hurt(s,p,i);b.life=0;break}
   }
  }else{
   for(const e of s.enemies){
    if(e.hp<=0||Math.abs(b.x-e.x)>radius[e.k]+5||Math.abs(b.y-e.y)>height[e.k]+6||b.seen?.includes(e.id))continue;
    damage(e,b.damage,b.i);
    if(!b.pierce){b.life=0;break}
    b.pierce--;(b.seen??=[]).push(e.id)
   }
  }
 }
 s.shots=s.shots.filter(b=>b.life>0&&b.x>-10&&b.x<730&&b.y>-36&&b.y<1020)
}
function resolve(s){
 // Chain damage can kill an earlier entry, so process each death once.
 let boss=false;
 for(let e;(e=s.enemies.find(x=>x.hp<=0&&!x.awarded));){
  e.awarded=true;
  const i=e.killer,p=s.p[i];
  p.kills++;p.score+=scores[e.k];p.combo++;p.comboTime=2.8;
  event(s,e,'kill',i,e.k);
  if(p.combo%10===0){p.score+=500;event(s,p,'combo',i,p.combo)}
  if(p.kills%10===0&&p.levels[11])p.double=Math.min(40,p.double+5*p.levels[11]);
  if(p.levels[9]){
   const target=nearest(s,e,260);
   if(target)damage(target,1.5*p.levels[9],i)
  }
  if(e.k===3)boss=true
 }
 s.enemies=s.enemies.filter(e=>e.hp>0&&e.y<1000+height[e.k]);
 if(boss)clear(s)
}
function pickups(s,dt){
 for(const d of s.drops){
  let seat=-1,dist=Infinity;
  s.p.forEach((p,i)=>{
   const r=Math.hypot(p.x-d.x,p.y-d.y);
   if(p.hp>0&&r<dist&&r<88+85*p.levels[5]){dist=r;seat=i}
  });
  if(seat<0){d.y+=d.vy*dt;continue}
  const p=s.p[seat];
  if(dist>44){
   const f=Math.min(1,dt*830/dist);
   d.x+=(p.x-d.x)*f;d.y+=(p.y-d.y)*f;continue
  }
  if(!d.k)p.double=Math.min(40,p.double+15+5*p.levels[5]);
  if(d.k===1)p.bombs=Math.min(6,p.bombs+1);
  if(d.k===2)p.hp=Math.min(p.max,p.hp+2);
  event(s,d,'drop',seat,d.k);p.score+=100;d.y=1100
 }
 s.drops=s.drops.filter(d=>d.y<1040)
}
function pilots(s,dt){
 s.p.forEach((p,i)=>{
  if(!p.hp){
   const partner=s.p[1-i];
   p.down=less(p.down,dt);
   if(partner?.hp>0&&near(partner,p,110))p.rescue=Math.min(1,p.rescue+dt/1.35);
   else p.rescue=less(p.rescue,dt*.45);
   if(p.rescue<1&&p.down)return;
   if(p.rescue>=1){
    partner.score+=1000;partner.double=Math.min(40,partner.double+5);partner.inv=Math.max(1.5,partner.inv);
    event(s,partner,'rescue',1-i,i)
   }
   p.hp=p.rescue>=1?3:2;p.down=p.rescue=0;p.inv=2.4;p.tx=p.x;p.ty=p.y
  }
  p.inv=less(p.inv,dt);p.double=less(p.double,dt);p.lock=less(p.lock,dt);
  p.comboTime=less(p.comboTime,dt);if(!p.comboTime)p.combo=0;
  const pos=predict(p,p.tx,p.ty,dt);
  p.x=pos.x;p.y=pos.y;
  fire(s,p,i,dt)
 })
}
export function step(s,dt){
 if(s.result)return;
 s.left=less(s.left,dt);
 if(s.phase==='pick'){
  if(!s.left||s.p.every(p=>p.pick!==-1))next(s);
  return
 }
 s.time+=dt;s.elapsed+=dt;
 s.events=s.events.filter(e=>(e.ttl-=dt)>0);
 if(s.phase==='fly'&&!s.left){
  s.phase='boss';s.left=s.stage%4?24:30;s.elapsed=0;
  enemy(s,3,360,-113,0)
 }
 if(s.phase==='fly'){
  s.spawn-=dt;s.supply-=dt;
  if(s.spawn<=0)wave(s);
  if(s.supply<=0)supply(s)
 }
 pilots(s,dt);pickups(s,dt);enemies(s,dt);projectiles(s,dt);
 if(s.p.every(p=>!p.hp)){end(s,false);return}
 resolve(s);
 if(!s.left&&s.phase==='boss'&&!s.result)end(s,false)
}
// Keep all clocks, interpolation anchors, card decks and entity identities
// stable across snapshots. Do not send target positions or internal state.
const point=({id,x,y,k})=>({id,x:round(x),y:round(y),k});
export function view(s){
 return {seed:s.seed,phase:s.phase,stage:s.stage,time:secs(s.time),left:secs(s.left),solo:s.solo,
  p:s.p.map(p=>({x:round(p.x),y:round(p.y),hp:p.hp,max:p.max,inv:secs(p.inv),double:secs(p.double),
   bombs:p.bombs,score:p.score,kills:p.kills,combo:p.combo,down:secs(p.down),rescue:secs(p.rescue),
   levels:p.levels.slice(),cards:p.cards.slice(),pick:p.pick})),
  enemies:s.enemies.map(e=>({...point(e),hp:Math.max(0,Math.ceil(e.hp)),max:e.max,hit:secs(e.hit)})),
  shots:s.shots.map(b=>({...point(b),i:b.i})),drops:s.drops.map(point),
  events:s.events.map(({id,x,y,k,i,n})=>({id,x,y,k,i,n})),result:s.result}
}
