import assert from 'node:assert/strict';
globalThis.window={};
globalThis.CanvasRenderingContext2D=class{};
const saved=new Map();
globalThis.localStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
saved.set('duo_life',JSON.stringify({
 xp:135,duels:1,badges:[3],history:[{id:'sky'},{id:'drift'},{id:'bastion'}],
 recent:['net-OLD-1-sky','net-OLD-2-drift','net-OLD-3-bastion'],games:{sky:{count:1,wins:1},bastion:{count:1,wins:1},drift:{count:3,wins:3},kitchen:{count:1,wins:1}}
}));
const {life,trophies,together,activity,record}=await import('../web/progress.js');
assert.deepEqual(life().badges,[3]);assert.equal(life().xp,135);
assert.deepEqual(Object.keys(life().games),['drift']);
assert.deepEqual(life().history,[{id:'drift'}]);
assert.deepEqual(life().recent,['net-OLD-2-drift']);
// Retired games no longer appear in history, but their old unlocks must survive.
for(const id of [10,11,12,15,16,17,18])assert(trophies().find(x=>x.id===id).open);
const players=[{online:true},{online:true}],room={game:'blade',phase:'play',players};
const state={room,net:'online'},cinema={active:true,surface:true,local:false,mode:'player'};
assert.equal(activity(state,false,cinema,true),'blade');
assert.equal(activity(state,true,cinema,true),'');
room.paused=true;
assert.equal(activity(state,false,{},false),'');
room.phase='lobby';
assert.equal(activity(state,false,cinema,true),'watch');
const browsing={active:true,mode:'browse'};
assert.equal(activity(state,false,browsing,false),'');
assert.equal(activity(state,false,{...browsing,shown:'pic'},true),'watch');
assert.equal(activity(state,false,{...browsing,host:true,ack:'pic'},true),'watch');
assert.equal(activity(state,false,{...browsing,host:true,hide:true,ack:'pic'},false),'');
for(const prop of ['local','hide','protected'])assert.equal(activity(state,false,{...cinema,[prop]:true},false),'');
assert.equal(activity(state,false,{},true),'call');
players[1].online=false;
assert.equal(activity(state,false,cinema,true),'');
players[1].online=true;
assert.equal(activity({...state,net:'offline'},false,cinema,true),'');
assert.equal(activity({...state,room:{...room,solo:true}},false,cinema,true),'');
let now=0;
const run=(k,n,day=12)=>{for(let i=0;i<=n;i++)together(k,now+=1000,new Date(2026,11,day))};
run('blade',16);run('watch',20);run('call',24);
assert.equal(life().bond.seconds,60);
assert.equal(life().xp,139);assert.equal(life().bond.days,1);
assert(life().badges.includes(0));
now+=1000000;run('call',0);assert.equal(life().bond.seconds,60);
run('ice',10,13);together('',now);
const b=JSON.parse(saved.get('duo_life')).bond;
assert.equal(b.days,2);
assert.equal(b.seconds,70);
assert.deepEqual(b.by,{blade:16,watch:20,call:24,ice:10});
assert.equal(b.recent[0].id,'ice');
const one=(round,winner,score)=>record({id:'drift'},{seat:1,code:'ABC',round,outcome:{winner,score}},false);
const win=one(1,1,[0,90]),loss=one(2,0,[30,0]);
assert.equal(win.xp,loss.xp);
assert.equal(win.xp,28);
const xp=life().xp;
one(2,0,[30,0]);assert.equal(life().xp,xp);
// New players unlock the same two avatars through companionship alone.
saved.clear();
const fresh=await import('../web/progress.js?fresh');
for(const [game,id] of [['blade',11],['ice',12]]){
  const open=()=>fresh.trophies().find(x=>x.id===id).open;
  for(let i=0;i<=59;i++)fresh.together(game,now+=1000);
  assert(!open());
  fresh.together(game,now+=1000);
  assert(open());
}
console.log('Local companion time, activity exclusivity, legacy awards, equal XP and duplicate outcomes passed.');
