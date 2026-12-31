import assert from 'node:assert/strict'
import game from '../web/games/drift.js'
import {tracks,raceLength,raceOrder,conditions} from '../web/games/drift/race.js'

const dt=1/60
function fixture(id,cup=false,seed=3277){
 const s=game.create(seed,4)
 assert.equal(s.p.length,4)
 for(const key of ['vote','cup','pit'])assert.equal(s[key].length,2)
 const start=structuredClone(s)
 for(const i of [2,3,-1,'1'])game.input(s,i,{k:'vote',v:0})
 assert.deepEqual(s,start)
 for(let i=0;i<2;i++){
   game.input(s,i,{k:'cup',v:cup})
   game.input(s,i,{k:'vote',v:id})
 }
 for(let n=0;s.phase!=='race'&&n<320;n++)game.step(s,dt)
 assert.equal(s.phase,'race');assert.equal(s.length,raceLength(id,4))
 assert.equal(new Set(s.p.map(p=>p.x)).size,4)
 return s
}
function tick(s){
 for(let i=0;i<2;i++)game.input(s,i,game.bot(s,i,dt))
 game.step(s,dt)
}
function finishAt(s,i,remaining){
 const car=s.p[i]
 Object.assign(car,{v:55,x:0,d:s.length-remaining,next:999})
}
assert.equal(game.create(2).p.length,2)
assert.equal(game.create(2,3).p.length,2)
for(const [id,d,key] of [[0,4100,'cross'],[1,4300,'cross'],[2,5100,'cover'],[3,4400,'cross'],[4,5100,'ice'],[5,4800,'cover']]){
 assert.equal(conditions(id,d)[key],1)
}
{
 const s=fixture(2)
 const orig=structuredClone(s.p)
 for(const i of [2,3])game.input(s,i,{k:'turn',v:1,slide:true})
 assert.deepEqual(orig,s.p)
 finishAt(s,2,.4);game.step(s,dt)
 assert.ok(s.finish[2]);assert.equal(s.left,null);assert.equal(s.result,null)
 finishAt(s,3,.1);game.step(s,dt)
 assert.ok(s.finish[3]);assert.equal(s.left,null);assert.equal(s.result,null)
 finishAt(s,1,.18);game.step(s,dt)
 assert.ok(s.left>14.9)
 const stopped=structuredClone(s.p[1])
 game.input(s,1,{k:'turn',v:1})
 for(let n=0;n<910&&!s.result;n++)game.step(s,dt)
 assert.deepEqual(s.p[1],stopped);assert.equal(s.finish[0],0)
 assert.deepEqual(s.result.order,[2,3,1,0]);assert.equal(s.result.winner,2)
 assert.ok(Math.abs(s.clock-s.finish[1]-15)<.00001)
}
{
 const s=fixture(0)
 finishAt(s,1,.1);finishAt(s,0,.68)
 game.step(s,dt)
 assert.equal(s.result.winner,1);assert.equal(s.result.score[0],s.result.score[1])
 assert.ok(s.result.times[0]>s.result.times[1])
 const t=fixture(1);t.clock=t.limit-.002
 game.step(t,dt);assert.ok(t.result)
}
let largest=0,aiFirst=0
for(let id=0;id<tracks.length;id++){
 const wins=[0,0,0,0],N=16
 let seconds=0
 for(let seed=1;seed<=N;seed++){
   const s=fixture(id,false,seed*999031)
   for(let n=0;!s.result&&n<11400;n++){
     tick(s)
     if(n%240===0)largest=Math.max(largest,JSON.stringify(game.view(s)).length)
   }
   assert.ok(s.result&&s.clock<=s.limit)
   assert.deepEqual(s.result.order,raceOrder(s,true))
   assert.ok(s.finish[0]&&s.finish[1])
   assert.ok(s.p.every(p=>p.d<=s.length&&p.items>0&&p.next>tracks[id].length/76))
   wins[s.result.winner]++
   seconds+=s.clock
 }
 aiFirst+=wins[2]+wins[3]
 console.log(tracks[id].name,raceLength(id,4)+'m',Math.round(seconds/N)+'s',wins)
}
assert.ok(largest<2000&&aiFirst>=12&&aiFirst<72)
for(let id=0;id<tracks.length;id++){
 const s=fixture(id,true,id*439+220111)
 let last=0,stops=0
 for(let n=0;!s.result&&n<39000;n++){
   tick(s)
   if(s.phase==='break'&&last!==s.stage+1){
     last=s.stage+1;stops++
     assert.deepEqual(s.pit,[-1,-1])
     assert.ok(s.times.every(t=>t>0))
   }
 }
 assert.equal(stops,2);assert.equal(s.stage,2)
 assert.ok(s.t<660);assert.ok(new Set(s.series).size===3)
 assert.ok(s.p.every(p=>p.kit&7&&p.kit&56))
 assert.deepEqual(s.result.order,raceOrder(s,true))
 const frozen=structuredClone(s)
 tick(s);assert.deepEqual(s,frozen)
 console.log('cup',id,Math.round(s.t)+'s',s.result.order)
}
console.log('PASS 96 four-car races, 6 cups, AI wins',aiFirst,'peak snapshot',largest)
