import assert from 'node:assert/strict';
import {create,input,step,bot,view,predict,CARDS,STAGES} from '../web/games/air/rules.js';
import {SnapWriter,SnapReader} from '../web/wire.js';
const dt=1/30;
function advance(s,t){for(let i=0;i<t;i++)step(s,dt)}
assert.equal(CARDS.length,12);
assert.equal(STAGES,8);
assert.equal(bot(),null);
const solo=create(1,true),a=create(2);
assert.equal(solo.p.length,1);assert.equal(a.p.length,2);
input(solo,1,{bomb:1});input(solo,0,{x:Infinity,y:240});
input(solo,0,{x:1e30,y:200});
const point=predict(solo.p[0],1e30,200,dt);
step(solo,dt);
assert.equal(solo.p[0].x,point.x);assert.equal(solo.p[0].y,point.y);
assert.equal(solo.shots.length,1);
advance(solo,22);assert.equal(solo.p[0].x,686);assert.equal(solo.p[0].y,200);
// An actual drop changes ammunition. Bombs consume a charge once and clear hostile fire.
const p=a.p[0];
a.drops.push({id:555,k:0,x:p.x,y:p.y,vy:165},{id:556,k:1,x:p.x,y:p.y,vy:165});
step(a,dt);assert(p.double>14&&p.bombs===2);
advance(a,4);assert.equal(a.shots.filter(x=>!x.i&&x.k===1).length,2);
a.shots.push({i:2});input(a,0,{bomb:1});input(a,0,{bomb:1});
assert.equal(p.bombs,1);assert(!a.shots.some(x=>x.i===2));
// Take a lethal hit and rescue by flying over the wreck, without simulating a round reset.
p.hp=1;p.inv=0;
function hit(s,p){
 s.shots.push({id:++s.serial,i:2,k:3,x:p.x,y:p.y,vx:0,vy:0,life:1});
 step(s,dt)
}
hit(a,p);assert.equal(p.hp,0);assert(p.down>9);assert(!a.result);
input(a,1,{x:p.x,y:p.y});advance(a,50);
assert.equal(p.hp,3);assert(p.inv>0&&a.p[1].double>0&&a.p[1].score>=1000);
assert(a.events.some(e=>e.k==='rescue'));
solo.p[0].hp=1;solo.p[0].inv=0;hit(solo,solo.p[0]);
assert.equal(solo.result.winner,'loss');
const idle=create(88);advance(idle,30*660);assert.equal(idle.result.winner,'loss');
const stalled=create(44,true);
stalled.left=dt;step(stalled,dt);assert.equal(stalled.phase,'boss');
stalled.left=dt;step(stalled,dt);assert.equal(stalled.result.winner,'loss');
// Stress the busiest legal weapon combination. A lost delta must cause
// one resync request, then a full snapshot restores the current positions.
{
 const s=create(10),writer=new SnapWriter(),reader=new SnapReader();
 s.stage=8;
 for(const p of s.p){
  p.levels[1]=3;p.levels[2]=1;p.levels[3]=3;
  p.double=40;p.inv=40
 }
 let requests=0,total=0,peak=0;
 for(let tick=0;tick<900;tick++){
  step(s,dt);
  const body=JSON.stringify(view(s)),wire=writer.write(body,1,tick,0,tick===5);
  total+=wire.length;peak=Math.max(peak,body.length);
  if(tick===2)continue;
  const snap=reader.read(JSON.parse(wire),()=>requests++);
  if(tick===3||tick===4)assert.equal(snap,null);
  else assert.equal(JSON.stringify(snap.s),body)
 }
 assert.equal(requests,1);
 assert(peak<15000&&total/900<5000);
 console.log('Maxed fire rate, double guns, side guns, missiles: peak',peak,'mean packet',Math.round(total/900))
}

// Each pilot moves only by submitted target points. Let the simulation
// generate all eight bosses, collect supplies and resolve its own collisions.
function run(seed,practice,hz){
 const dt=1/hz;
 const s=create(seed,practice);
 const writer=new SnapWriter(),reader=new SnapReader();
 let tick=0,bytes=0,count=0,peak=0,picks=0;
 for(;tick<660*hz&&!s.result;tick++){
  if(s.phase==='pick'){
   picks++;
   const prev=s.time;
   assert(!s.shots.length&&!s.enemies.length);
   for(let i=0;i<s.p.length;i++){
    const p=s.p[i];
    assert.equal(new Set(p.cards).size,3);assert(p.cards.every(id=>CARDS[id]&&p.levels[id]<3));
    for(const pick of [-1,3,.8,'0'])input(s,i,{pick,stage:s.stage});
    input(s,i,{pick:0,stage:s.stage-1});
    assert.equal(p.pick,-1);
    const pick=p.cards.findIndex(id=>id<=4);
    if(s.stage===2&&i===0)continue; // time out once for auto-selection
    input(s,i,{pick,stage:s.stage});
    input(s,i,{pick:(pick+1)%3,stage:s.stage});
    assert.equal(p.pick,pick);
    if(i===0&&!practice){
     for(let j=0;j<hz/10;j++){step(s,dt);tick++}
     assert.equal(s.phase,'pick')
    }
   }
   while(s.phase==='pick'&&tick<660*hz){step(s,dt);tick++}
   assert.equal(s.time,prev);
   for(const p of s.p){
    assert.equal(p.levels.reduce((a,n)=>a+n),picks);
    assert(p.levels.every(n=>n>=0&&n<=3))
   }
  }
  if(tick%(4*hz/30)===0)s.p.forEach((p,i)=>{
   const target=s.enemies.find(e=>e.k===3)||s.drops.find(d=>d.y>550)||
    s.enemies.filter(e=>e.y<715).sort((a,b)=>b.y-a.y)[i];
   input(s,i,{x:target?.x??(i?460:300),y:760+40*i});
   if(p.hp<3&&s.shots.some(b=>b.i===2&&Math.hypot(b.x-p.x,b.y-p.y)<96))input(s,i,{bomb:1})
  });
  step(s,dt);
  if(tick%(6*hz/30)===0){
   const v=view(s),body=JSON.stringify(v),wire=writer.write(body,1,tick,0);
   assert(body.length<60000);
   assert.equal(JSON.stringify(reader.read(JSON.parse(wire)).s),body);
   peak=Math.max(peak,body.length);bytes+=wire.length;count++
  }
 }
 assert.equal(s.result?.winner,'both');assert.equal(s.stage,STAGES);
 assert(tick<hz*600);assert.equal(picks,STAGES-1);
 assert(peak<15000);assert(bytes/count<4000);
 console.log(hz+' Hz',practice?'solo':'duo',tick,'ticks, peak snapshot',peak,'bytes, mean sampled packet',Math.round(bytes/count));
 return s.result
}
for(const hz of [30,60])for(const solo of [true,false])run(13,solo,hz);
console.log('Air OK: movement, drops, bomb, rescue, combat, timeout, draft locks, solo and co-op victory');
