// node tests/sand-daily.mjs
import assert from 'node:assert/strict';
import {daily,readDaily} from '../web/sand/daily.js';
import {prices,bundles,supplies} from '../web/sand/prices.js';

let now=new Date(2026,11,20,23,59,58,500).getTime();
Date.now=()=>now;
const fresh=readDaily();
assert.deepEqual(fresh, {day:Date.UTC(2026,11,20)/86400000,cycle:0,sold:0});
for(const bad of [null,'',{}, {cycle:-1},{cycle:20},{sold:64},{sold:-1},{sold:'8'},{day:fresh.day+1}]){
 assert.deepEqual(readDaily(bad&&{...fresh,...bad}),fresh)
}
assert.deepEqual(readDaily({...fresh,price:0}),fresh);

let state,writes,notice,target;
const setup=()=>{state={coins:3500,items:[0,0,0],energy:3,unlimited:0,refillAt:now+900000,daily:readDaily()};writes=[];notice=target=''};
function screen(H=1334){
 const hits={},areas=[],text=[];
 function bounds(x,y,w,h){
  assert.ok(x>=0&&x+w<=750&&y>=140&&y+h<=H-206,'outside daily shop bounds')
 }
 function touch(id,x,y,w,h,fn){
  bounds(x-w/2,y-h/2,w,h);
  for(const a of areas)assert.ok(Math.abs(x-a.x)>=(w+a.w)/2||Math.abs(y-a.y)>=(h+a.h)/2,'overlapping buttons');
  areas.push({x,y,w,h});hits[id]=fn
 }
 const view={
  press:(id,x,y,draw)=>draw(),
  rect:bounds,txt:s=>text.push(String(s)),icon:(name,x,y,w,h=w)=>bounds(x-w/2,y-h/2,w,h),
  button:(id,x,y,w,h,label,run)=>touch(id,x,y,w+5,h+8,run)
 };
 daily({view,H,state,touch,now,shop:()=>target='shop',gift:()=>target='gift',hint:s=>notice=s,
  sound:{play(){}},persist:()=>writes.push(JSON.parse(JSON.stringify(state))),
  refreshEnergy:()=>state.unlimited>now,
  charge(cost){
   if(state.coins<cost)return false;
   state.coins-=cost;return true
  }
 });
 return {hits,text}
}
setup();
const first=screen();
assert.equal(Object.keys(first.hits).length,9);
assert.ok(first.text.includes('00:00:02'));
assert.ok(first.text.includes('原价 200')&&first.text.includes('100'));
first.hits.regular();assert.equal(target,'shop');
first.hits.redeem();assert.equal(target,'gift');
first.hits.deal3();first.hits.deal3();
assert.deepEqual(state.items,[0,1,0]);assert.equal(state.coins,3400);
assert.equal(writes.length,1);assert.equal(writes[0].daily.sold,8);
state=writes[0];state.daily=readDaily(state.daily);
assert.equal(screen().hits.deal3,undefined);
const reopened=screen(1695);
reopened.hits.deal0();reopened.hits.deal1();reopened.hits.deal2();reopened.hits.deal4();reopened.hits.deal5();
assert.equal(state.coins,3400-bundles[1]-supplies[1]-supplies[0]-prices[2]-bundles[0]);
assert.deepEqual(state.items,[3,4,1]);assert.equal(state.energy,5);assert.equal(state.refillAt,0);
assert.equal(state.unlimited,now+600000);assert.equal(state.daily.sold,63);
assert.deepEqual(Object.keys(screen().hits),['reroll','regular','redeem']);

// Insufficient funds, full inventory or stamina must never mark a card sold.
setup();
state.coins=39;screen().hits.reroll();screen().hits.deal3();
assert.equal(state.coins,39);assert.equal(state.daily.sold,0);assert.equal(writes.length,0);
state.coins=3500;state.energy=5;state.items[1]=99998;
screen().hits.deal2();assert.equal(notice,'体力已满');
screen().hits.deal0();assert.equal(notice,'道具已满');
assert.equal(state.coins,3500);assert.equal(writes.length,0);
state.unlimited=now+40000;
const old=screen().hits;
old.deal1();assert.equal(state.unlimited,now+640000);
old.reroll();old.reroll();old.deal4();
assert.equal(state.coins,3500-supplies[1]-40);assert.equal(state.daily.sold,0);
assert.equal(writes.length,2);assert.equal(writes.at(-1).daily.cycle,1);
assert.deepEqual(state.items,[0,99998,0]);

// Do not charge yesterday's or tomorrow's price for a tap spanning midnight.
const pending=screen().hits;
now+=1600;
pending.deal3();pending.reroll();
assert.equal(writes.length,2);
const tomorrow=screen();
assert.equal(state.daily.cycle,2);assert.equal(state.daily.sold,0);
assert.equal(writes.length,3);assert.ok(tomorrow.text.includes('24:00:00'));
assert.deepEqual(readDaily({...state.daily,sold:31},now+3*86400000),{day:fresh.day+4,cycle:5,sold:0});
for(let cycle=0;cycle<20;cycle++){
 setup();state.daily.cycle=cycle;
 for(const H of [1334,1500,1695])assert.equal(Object.keys(screen(H).hits).length,9);
 const batch=screen(),amounts=batch.text.filter(t=>/^\d+$/.test(t)&&Number(t)>5).map(Number);
 assert.equal(amounts.length,7);
 state.coins=10000;
 for(let i=0;i<6;i++){
  const balance=state.coins;batch.hits['deal'+i]();
  assert.equal(balance-state.coins,amounts[i])
 }
 assert.equal(state.daily.sold,63);assert.equal(writes.length,6);
 batch.hits.reroll();assert.equal(state.daily.cycle,(cycle+1)%20)
}
console.log('Daily shop passed: offers, pricing, capacity, restocks, offline saves, midnight and layout.');
