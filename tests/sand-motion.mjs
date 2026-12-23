// Run with node tests/sand-motion.mjs [path to the compiled sand assets].
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {mascot,visitor} from '../web/sand/beach.js';
import {strict as assert} from 'node:assert';
import {Sand,orient} from '../web/sand/grains.js';
import {flight,layout,onShelf,pressAmount,softPress} from '../web/sand/motion.js';
const dir=process.argv[2]||'lab/assets/sand';
const levels=JSON.parse(readFileSync(join(dir,'levels/0.json'))).map(orient);
for(const H of [1334,1470,1536,1624,1695]){
 for(const level of levels){
  const g=new Sand(level);
  const l=layout(H,g);
  for(const b of g.pending.filter(b=>b.row+b.wide<=5)){
   const s=onShelf(l,b,true,0);
   assert(s.x>=s.w/2&&s.x+s.w/2<=750);
   assert(s.y>s.h/2+l.track+70);
   assert(s.y+s.h/2<H-120)
  }
  const first=g.q[0][0];
  if(g.reason(first))continue;
  assert(g.place(first));
  const b=g.belt[0];
  const initial=flight(l,g,b,first);
  if(level.id===1){
   assert.equal(g.flightTicks,24);
   assert.equal(first.qty,4600);
   assert.deepEqual(g.pending.map(v=>v.qty),[1100,600,100]);
   assert(initial.w>114&&initial.h>128);
  }
  let y=initial.y,squash=false;
  for(let i=0;i<g.flightTicks+10;i++){
   const a=flight(l,g,b,first);
   assert(Number.isFinite(a.x)&&Number.isFinite(a.y)&&a.w>0&&a.h>0);
   if(i<g.flightTicks)assert.equal(g.total,g.remaining);
   if(i>g.flightTicks&&a.h<96)squash=true;
   y=Math.min(y,a.y);g.step()
  }
  assert(y<l.track-40&&squash)
 }
}
assert.equal(pressAmount({at:50},140),1);
assert(pressAmount({at:0,up:true},90)<0);
assert.equal(pressAmount({at:0,up:true},300),0);
let ops=0,balance=0;
const context={save(){balance++},restore(){balance--},translate(){},scale(x,y){assert(x>0&&y>0&&x!==y);ops++}};
softPress(context,{at:0,id:'x'},90,'x',100,70,()=>assert.equal(balance,1));
softPress(context,{at:0,id:'x'},90,'y',45,70,()=>assert.equal(balance,0));
assert.equal(ops,1);assert.equal(balance,0);
console.log('Flight, touchdown, grain gating, layout and button spring passed');
const meta=JSON.parse(readFileSync(join(dir,'art/beachRig.json'),'utf8'));
let loaded=0;
globalThis.Image=class {naturalWidth=512;decode(){assert.equal(this.src,'art/beachRig.png');return Promise.resolve()}};
globalThis.fetch=async path=>{assert.equal(path,'art/beachRig.json');loaded++;return {ok:true,json:()=>meta}};
const noop=()=>{};let calls=0,depth=0,x0,low=Infinity,high=-Infinity;
const c={save(){depth++},restore(){assert(--depth>=0)},drawImage(image,u,v,w,h){assert(u>=0&&v>=0&&u+w<=512&&v+h<=506);calls++},
 translate(x,y){assert(Number.isFinite(x)&&Number.isFinite(y));if(depth===1)x0=x},
 rotate(a){assert(Number.isFinite(a))},scale(s){assert(s>.35&&s<.6)},
 transform(a,b,c,d,x,y){assert([a,b,c,d,x,y].every(Number.isFinite));if(uindex===1){low=Math.min(low,y);high=Math.max(high,y)}uindex++}};
let uindex=0;
const view={c,icon:noop};mascot(view,824,0);await new Promise(r=>setTimeout(r,0));
for(let i=0;i<400;i++){
 uindex=0;calls=0;mascot(view,824,i*10);assert.equal(calls,6);assert.equal(depth,0);
}
assert(high-low>25&&high-low<27);assert.equal(loaded,1);
for(const dir of [0,.99]){
 const v={c};Math.random=()=>dir;
 let seen=false,off=false,arrivals=0,previous;
 for(let i=0;i<=1200;i++){
  calls=0;visitor(v,1624,i*17,242);assert.equal(depth,0);
  if(!calls){if(seen)off=true;continue}
  assert.equal(calls,18);
  if(previous!==undefined&&!off)assert(Math.abs(previous-x0)<3,'walk must be continuous');
  if(off||!seen)arrivals++;
  seen=true;off=false;previous=x0;
  assert(dir>.5?x0>=480:x0<=270)
 }
 assert(arrivals>=2)
}
console.log('40-frame body loop: travel', (high-low).toFixed(2),'px; 6 bucket + 18 crab layers; both entries, idle, exit and re-entry passed');
