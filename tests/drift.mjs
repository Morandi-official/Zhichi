import game from '../web/games/drift.js'
import {tracks,route,conditions,marker,BOOST,LIMIT,READY,credits,level,has} from '../web/games/drift/race.js'
import assert from 'node:assert/strict'
const dt=1/30
function tick(s,n=1,bots=false){
 for(let j=0;j<n;j++){
   if(bots)for(let i=0;i<2;i++){
     const a=game.bot(s,i,dt)
     if(a){
       assert(JSON.stringify(a).length<=640)
       game.input(s,i,a)
     }
   }
   game.step(s,dt)
 }
}
function fixture(id,cup=false,seed=4001,other=id){
 const s=game.create(seed)
 for(let i=0;i<2;i++){
   game.input(s,i,{k:'cup',v:cup});game.input(s,i,{k:'vote',v:i===0?id:other})
 }
 assert(s.grace>0)
 tick(s,45);assert.equal(s.phase,'grid')
 tick(s,90);assert.equal(s.phase,'race')
 return s
}
function rejects(s,bad){
 const before=JSON.stringify(s)
 for(const a of [...bad,undefined,false,[],{},null,3,'turn'])game.input(s,1,a)
 assert.equal(JSON.stringify(s),before)
}
assert.equal(game.landscape,true)
assert.equal(tracks.length,6)
{
 const s=game.create(42)
 rejects(s,[{k:'vote',v:NaN},{k:'vote',v:'1'},{k:'vote',v:1.1},{k:'vote',v:-1},
   {k:'vote',v:6},{k:'cup',v:'yes'},{k:'cup',v:1},{k:'boost'},{k:'turn',v:1}])
 const fx={now:.08,mem:{},seat:0,buzz(){},sound(){}}
 for(let k=0;k<6;k++){
   const action=game.touch(game.view(s,0),{type:'down',id:1,x:182+372*(k%3),y:k<3?166:456},fx)
   assert.deepEqual(action,{k:'vote',v:k})
   game.input(s,0,action)
 }
 game.input(s,0,game.touch(game.view(s,0),{type:'down',id:2,x:455,y:614},fx))
 for(let j=0;j<72;j++){
   game.input(s,1,game.bot(s,1,dt))
   tick(s)
 }
 assert.equal(s.phase,'grid');assert.equal(s.id,5);assert.equal(s.series.length,3)
 assert.equal(new Set(s.series).size,3)
}
{
 const s=game.create(39)
 game.input(s,0,{k:'cup',v:true})
 game.input(s,0,{k:'vote',v:4});game.input(s,1,{k:'vote',v:1})
 tick(s,61)
 assert.equal(s.phase,'pick')
 game.input(s,1,{k:'cup',v:true});tick(s,42)
 assert(s.series.length===3&&s.series.includes(1)&&s.series.includes(4))
}
{
 const s=game.create(138)
 game.input(s,1,{k:'cup',v:true})
 game.input(s,1,{k:'vote',v:3})
 tick(s,601)
 assert.equal(s.phase,'grid');assert.deepEqual(s.series,[3])
}
{
 const s=fixture(3),p=s.p[0]
 rejects(s,[{k:'turn',v:3},{k:'turn',v:'1'},{k:'turn',v:NaN},{k:'turn',v:-1,slide:1},
   {k:'turn',v:1,stage:1},{k:'cup',v:true},{k:'vote',v:4},{k:'boost'}])
 const fx={now:1,mem:{},seat:0,buzz(){},sound(){}}
 const send=(type,id,x=284,y=581)=>{
   const snap=game.view(s,0),before=JSON.stringify(snap)
   const a=game.touch(snap,{type,x,y,id},fx)
   assert.equal(JSON.stringify(snap),before)
   game.input(s,0,a)
   return a
 }
 send('down',8,110);assert.equal(p.turn,-1)
 send('down',9,285);assert.equal(p.turn,1)
 send('up',9);assert.equal(p.turn,-1)
 send('down',9,284);send('up',8);assert.equal(p.turn,1)
 send('up',9);tick(s,8);assert.equal(p.turn,0)
 let u=p.x
 send('down',1);send('up',1);tick(s,7)
 assert(p.x>u);assert.equal(p.turn,0)
 send('down',2);tick(s,30);assert.equal(p.turn,0)
 send('up',2)
 send('down',3,112);send('down',4,962,603)
 for(let n=1;n<72;n++){
   fx.now+=dt
   if(n%6===0)game.input(s,0,game.pulse(game.view(s,0),fx))
   tick(s);assert.equal(p.turn,-1);assert(p.slide)
 }
 send('move',3,198);assert.equal(p.turn,0);assert(p.slide)
 send('move',3,242);assert(p.turn>0&&p.turn<1);assert(p.slide)
 send('cancel',4);assert(!p.slide)
 send('cancel',3);tick(s,5);assert.equal(p.turn,0)
 assert.equal(game.pulse(game.view(s,0),fx),undefined)
 p.energy=100
 send('down',5,1141,578);assert.equal(p.energy,0);assert.equal(p.boost,BOOST)
 game.input(s,0,{k:'boost'});assert.equal(p.bursts,1)
}
{
 const s=fixture(0),p=s.p[0],rd=route(s.seed,0)
 let d=140
 while(d<1900&&Math.abs(rd.bend(d))<.5)d++
 assert(d<1900);p.d=d;p.v=51;p.bank=READY-.01
 game.input(s,0,{k:'turn',v:Math.sign(rd.bend(d)),slide:true})
 tick(s);assert(p.bank>READY);game.input(s,0,{k:'turn',v:0,slide:false})
 tick(s);assert.equal(p.perfect,1);assert(p.dash>0);assert.equal(p.bank,0)
}
for(let id=0;id<tracks.length;id++){
 for(let n=1;n<=3;n++){
   const s=fixture(id),p=s.p[1],m=marker(s.seed,id,n)
   p.d=m.d-.43;p.x=m.x;p.v=54;p.next=n;p.energy=11
   tick(s);assert.equal(p.next,n+1)
   if(n===2){assert.equal(p.hits,1);assert(p.v<40)}
   if(n===3){assert.equal(p.items,1);assert(p.energy>=35)}
   if(n===1){
     assert(p.dash>0);assert.equal(p.pads,1)
     assert.equal(p.last,id===1?'ramp':id===5?'loop':'pad')
     if(id===1)assert(p.air>1)
     if(id===5)assert(p.energy>=28)
   }
 }
}
assert(conditions(2,200).rain>0&&conditions(2,800).rain===0)
assert(Math.abs(conditions(3,826).wind)>.2)
assert(conditions(4,800).ice>.8)
assert(conditions(5,1200).cover>.9)
{
 const s=fixture(0)
 s.clock=LIMIT-dt*.5;s.p[0].d=121;s.p[1].d=120
 tick(s);assert.equal(s.result.winner,0)
}
{
 const s=fixture(0)
 for(const p of s.p){p.d=tracks[s.id].length-.4;p.v=55}
 tick(s);assert.equal(s.result.winner,'draw')
}
{
 const s=fixture(2,true,1632,4)
 assert(s.series.includes(2)&&s.series.includes(4)&&new Set(s.series).size===3)
 const ordered=s.series.slice()
 let pauses=0
 for(let n=0;n<14500&&!s.result;n++){
   const phase=s.phase
   tick(s,1,true)
   if(s.phase==='break'&&phase!=='break'){
     pauses++
     const total=s.total.slice()
     rejects(s,[{k:'turn',v:1},{k:'boost'},{k:'cup',v:false},
        {k:'pit',v:s.stage*3-1,stage:s.stage},{k:'pit',v:s.stage*3+3,stage:s.stage},
        {k:'pit',v:s.stage*3+1,stage:s.stage-1}])
     const current=s.stage
     const fx={seat:0,mem:{},now:s.t,buzz(){},sound(){}}
     const action=game.touch(game.view(s,0),{type:'down',id:2,x:500,y:444},fx)
     assert.equal(action.v,current*3+1)
     game.input(s,0,action)
     tick(s,65,true)
     const botChoice=s.pit[1];assert(botChoice>=0)
     tick(s,61)
     assert(has(s.p[0],action.v));assert(has(s.p[1],botChoice))
     if(current===1)assert(has(s.p[0],1))
     assert.equal(level(s.p[0]),1)
     assert.deepEqual(s.total,total)
     assert.equal(s.phase,'grid')
     assert.equal(s.p[0].d,0);assert.equal(s.id,ordered[pauses])
     game.input(s,1,{k:'turn',v:1,stage:pauses-1})
     assert.equal(s.p[1].turn,0)
   }
 }
 assert(s.result&&s.t<460);assert.equal(pauses,2)
 assert.deepEqual(s.result.score,s.total.map(Math.round))
 const frozen=JSON.stringify(s);tick(s,5,true)
 assert.equal(JSON.stringify(s),frozen)
}
{
 const s=game.create(43)
 for(let i=0;i<2;i++)game.input(s,i,{k:'cup',v:true})
 for(let n=0;!s.result&&n<15000;n++){
   game.input(s,0,{k:'turn',v:1});game.input(s,1,{k:'turn',v:-1})
   tick(s)
 }
 assert(s.result&&s.t<445)
 assert(has(s.p[0],0)&&has(s.p[0],3))
}
{
 const s=fixture(2),p=s.p[0]
 p.items=1;p.pads=2;p.perfect=1
 assert.equal(credits(p),5);assert.equal(level(p),1)
 p.d=601;assert.equal(level(p),2)
 p.items=33;assert.equal(level(p),4)
 p.kit=1;p.energy=100
 game.input(s,0,{k:'boost'});assert.equal(p.boost,3)
 p.kit|=4
 const m=marker(s.seed,s.id,2)
 p.next=2;p.d=m.d-.32;p.x=m.x;p.v=51
 tick(s);assert.equal(p.hits,1);assert(p.boost>2.9);assert(p.v>41)
 const q=s.p[1]
 q.kit=8
 const b=marker(s.seed,s.id,3)
 q.next=3;q.d=b.d-.3;q.x=b.x;q.v=51;q.energy=0
 tick(s);assert(q.energy>=36)
 p.kit|=16;p.x=q.x=0;p.d=q.d-58
 tick(s);assert(p.slip)
}
let totalWins=[0,0,0]
for(let id=0;id<tracks.length;id++){
 const N=18,wins=[0,0,0]
 let seconds=0,gap=0,boosts=0,pads=0,perfect=0,peak=0
 for(let seed=1;seed<=N;seed++){
   const s=fixture(id,false,999031*seed)
   for(let n=0;!s.result&&n<3900;n++){
     tick(s,1,true)
     if(n%120===0)peak=Math.max(peak,JSON.stringify(game.view(s,1)).length)
   }
   assert(s.result&&s.t<140)
   const winner=s.result.winner==='draw'?2:s.result.winner
   wins[winner]++;totalWins[winner]++
   seconds+=s.clock;gap+=Math.abs(s.p[0].d-s.p[1].d)
   for(const p of s.p){
     assert(Math.abs(p.x)<=1.18&&p.d<=tracks[id].length&&Number.isFinite(p.v))
     boosts+=p.bursts;pads+=p.pads;perfect+=p.perfect
   }
 }
 assert(peak<1300&&seconds/N<93)
 assert(Math.min(wins[0],wins[1])>=3)
 assert(boosts>4*N&&pads>3*N&&perfect>N)
 console.log(tracks[id].name,{wins,seconds:+(seconds/N).toFixed(2),gap:Math.round(gap/N),peak})
}
assert(Math.min(...totalWins.slice(0,2))>35)
console.log('Drift controls, votes, 108 single races, three-stage cup and timeout passed',totalWins)
