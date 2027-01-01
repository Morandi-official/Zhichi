// Deterministic rules only. No rendering loop, clock sampling or devices.
import assert from 'node:assert/strict'
import {create,step,view,input,bot,tracks,marker,gateFor,raceLength,STAR,FINALE,conditions} from '../web/games/drift/race.js'
const dt=1/30
function start(id=0,count=4,cup=false,seed=8091){
 const s=create(seed,count,true)
 for(let i=0;i<2;i++){
   input(s,i,{k:'cup',v:cup});input(s,i,{k:'vote',v:id})
 }
 for(let n=0;n<150&&s.phase!=='race';n++)step(s,dt)
 assert.equal(s.phase,'race');assert.equal(s.gates,1)
 assert.equal(s.length,raceLength(id,count,true))
 return s
}
function markers(s){
 const a=[]
 for(let n=1;n<s.length/76;n++){
   const m=gateFor(s,n)
   if(m)a.push({...m,n})
 }
 return a
}
for(const count of [2,4]){
 const s=create(335,count)
 assert.equal(gateFor(s,4),null);assert.equal(s.gates,undefined)
 for(let id=0;id<tracks.length;id++){
   for(const seed of [0,42,94341,0xffffffff]){
     const s=start(id,count,false,seed),a=markers(s)
     assert.ok(s.length>raceLength(id,count)*1.2)
     assert.equal(a.length,count===2?9:12)
     assert.deepEqual(a,markers(view(s)))
     assert.ok(a.at(-1).d<s.length-FINALE)
     for(const [j,m] of a.entries()){
       assert.equal(m.index,j%3)
       assert.equal(m.d,marker(seed>>>0,id,m.n).d)
       if(j%3)assert.equal(m.cyan,-a[j-1].cyan)
     }
   }
 }
}
for(const [i,d,key] of [[0,5690,'cross'],[1,5860,'cross'],[2,6490,'cover'],[3,5810,'cross'],[4,6570,'ice'],[5,6330,'cover']])
 assert.equal(conditions(i,d)[key],1)
{
 const s=start(),[a,b]=s.p,doors=markers(s)
 function enter(j,x,y=0){
   const m=doors[j]
   for(const [i,p] of [a,b].entries())Object.assign(p,{x:(i?y:x)*m.cyan,v:47,d:m.d-.4,next:m.n,dx:0,dash:0})
   step(s,dt);assert.equal(a.next,m.n+1)
 }
 a.energy=0
 enter(0,.52,-.52)
 assert.ok(a.energy>=36&&a.energy<37);assert.equal(a.gate,1)
 assert.equal(b.gate,2);assert.ok(b.dash>1)
 assert.equal(a.stars,1);assert.equal(b.stars,1)
 step(s,dt);assert.equal(a.stars,1)
 enter(1,0);assert.equal(a.stars,1)
 enter(2,-.52);assert.equal(a.stars,2);assert.equal(a.star,0)
 input(s,0,{k:'gate',v:3});assert.equal(a.stars,2)
 enter(3,.52);assert.equal(a.star,STAR);assert.equal(b.star,0)
 let n=a.next
 while(gateFor(s,n)||marker(s.seed,s.id,n).kind!=='cone')n++
 const m=marker(s.seed,s.id,n)
 for(const p of [a,b])Object.assign(p,{d:m.d-.3,v:47,x:m.x,dx:0,next:n})
 step(s,dt);assert.equal(a.hits,0);assert.equal(b.hits,1)
 a.next=999
 for(let i=0;i<98;i++)step(s,dt)
 assert.equal(a.star,0)
 enter(4,.52);assert.equal(a.stars,4);assert.equal(a.star,0)
}
{
 const s=start(1),[a,b]=s.p
 for(const p of [a,b])Object.assign(p,{v:44,x:0,next:999,energy:0})
 a.d=s.length-FINALE;b.d=a.d-100
 step(s,dt)
 assert.ok(Math.abs(a.energy-2*b.energy)<1e-6)
}
for(const count of [2,4]){
 const s=start(3,count,true)
 for(let n=0;n<3;n++){
   assert.equal(s.p[0].stars,0)
   for(let i=0;i<count;i++)Object.assign(s.p[i],{d:s.length-.4-i*.35,v:55-i,next:999,stars:4,perfect:i+2})
   step(s,dt)
   if(n<2){
     assert.equal(s.phase,'break')
     assert.equal(view(s).highlights,undefined)
     for(let i=0;i<2;i++)input(s,i,{k:'pit',stage:n,v:3*n+i})
     for(let j=0;j<180&&s.phase!=='race';j++)step(s,dt)
     assert.equal(s.phase,'race')
   }
 }
 assert.equal(s.result.winner,0)
 assert.deepEqual(s.result.highlights[0],{perfect:6,gates:12,stars:3})
 assert.deepEqual(s.result.highlights[1],{perfect:9,gates:12,stars:3})
}
function run(id,count,modern){
 const s=create(985734+id,count,modern)
 for(let i=0;i<2;i++)input(s,i,{k:'vote',v:id})
 for(let n=0;n<8000&&!s.result;n++){
   for(let i=0;i<2;i++)input(s,i,bot(s,i,dt))
   step(s,dt)
 }
 assert(s.result&&s.clock<(s.limit??126))
 if(modern){
   assert(s.p.every(p=>p.stars>0&&p.stars<=(count===2?9:12)))
   if(count===4)assert.ok(s.finish[0]&&s.finish[1])
 }
 return s
}
for(let i=0;i<tracks.length;i++){
 const old=run(i,4,false),s=run(i,4,true)
 assert.ok(s.clock>old.clock*1.08)
 console.log(tracks[i].name,Math.round(old.clock),'→',Math.round(s.clock),'seconds (game time), gates',s.p.map(p=>p.stars))
}
run(0,2,true)
console.log('PASS forks, HUD state, recovery, boosts, protection, finale, practice and 3-stage results')
