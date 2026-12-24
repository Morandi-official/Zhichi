// Run with node tests/sand-motion.mjs [path to the compiled sand assets].
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {mascot,visitor} from '../web/sand/beach.js';
import {strict as assert} from 'node:assert';
import {Sand,orient,trackTravel} from '../web/sand/grains.js';
import {flight,gate,gateBounds,layout,onShelf,pitch,pressAmount,softPress} from '../web/sand/motion.js';
import {GrainTrail,opening,pourTicks} from '../web/sand/pail.js';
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

// At this particular phase, the fifth carrier is approaching the right
// return tunnel. Filling the final spot used to switch the predicted end
// from one edge of the screen to the other on the *same simulation tick*.
const rack={...levels[0],init:6,max:8,map:'ABCDEF'.split('').map((c,i)=>c.repeat(i<5?1100:900)).join(''),
 rows:[Array.from({length:6},(_,i)=>[i,10,0,0])]};
for(const height of [1334,1534,1695]){
 const g=new Sand(rack),l=layout(height,g);
 g.phase=.45;
 const row=g.q.map(q=>q[0]);
 for(const b of row.slice(0,5))assert(g.place(b));
 const b=g.belt[4];
 assert.equal(b.slot,5);
 for(let i=0;i<14;i++)g.step();
 const before=flight(l,g,b,row[4]);
 assert(g.place(row[5]));
 const after=flight(l,g,b,row[4]);
 assert(Math.abs(after.x-before.x)<1,'a second throw cannot teleport the first');
 let prev=after;
 for(let i=0;i<40;i++){
  g.step();
  const a=flight(l,g,b,row[4]);
  if(a){
   const bounds=gateBounds(a,b.age/g.flightTicks);
   if(b.age>=g.flightTicks){
    assert.equal(bounds.edge,gate);
    assert(bounds.left>=gate&&bounds.right<=750-gate);
   }
   if(bounds.right>bounds.left&&bounds.alpha>.06&&prev){
    const last=gateBounds(prev,(b.age-1)/g.flightTicks);
    if(last.right>last.left&&last.alpha>.06)
     assert(Math.abs(a.x-prev.x)<pitch*.5,'jump while the shell is visible')
   }
  }
  prev=a
 }
}

// Sweep both throw durations, all return-loop lengths and both pot sizes.
// Even a jump from the slowest to the fastest active rate mid-flight
// must not cross the visible play area in one step.
for(const tracks of [6,7,8])for(const wide of [1,2])for(const id of [1,2]){
 const g=new Sand({...rack,id,init:tracks}),l=layout(1534,g);
 for(let phase=0;phase<100;phase++)for(const col of [0,4]){
  g.phase=phase/100;
  const slot=tracks-wide,b={slot,wide,launch:g.offset(slot,wide),age:0};
  let previous;
  for(;b.age<=g.flightTicks+5;b.age++){
   const a=flight(l,g,b,{col,wide,row:0});
   const mask=a&&gateBounds(a,b.age/g.flightTicks);
   const visible=mask&&mask.alpha>.05&&mask.right>mask.left;
   if(previous&&visible)assert(Math.abs(previous.x-a.x)<pitch*.48,'visible seam jump');
   previous=visible?a:null;
   g.phase+=trackTravel(b.age<phase%g.flightTicks?1.7:3.2)
  }
 }
}

// Include a 2x2 bucket, an ordinary bucket and a winged bucket dispatched
// from a lower shelf. The board frame ends 22 units below the field.
for(const height of [1334,1458,1536,1624,1695]){
 for(const [wide,row] of [[1,0],[2,0],[1,4]]){
  const g=new Sand({...rack,rows:Array(5).fill(rack.rows[0])}),l=layout(height,g);
  const start={col:0,row,wide,tag:row?5:0};
  const b={wide,slot:2,launch:g.offset(2,wide),age:0};
  for(;b.age<=g.flightTicks+6;b.age++){
   const a=flight(l,g,b,start);
   const top=a.y-a.h*.5-Math.abs(Math.sin(a.roll))*a.w*.5;
   assert(top>=l.y+l.side+22,'pot should clear the painting');
   if(b.age>=g.flightTicks){
    assert(Math.abs(a.y+a.h*.5-(l.track-21+97*.5))<.01,'foot drifted during squash')
   }
  }
 }
}

// Exercise the same pose as the actual fill mask. The catcher can move
// or resize while the grains travel; the last frame must still land inside.
for(const wide of [1,2]){
 const trail=new GrainTrail();
 const columns=new Uint8Array([31,30,28,22,20,18,11]);
 trail.collect(1,7,columns);
 columns.fill(0); // the game reuses the detection buffer
 for(let i=0;i<=pourTicks+1;i++){
  const l=layout(i<3?1334:1695,new Sand(rack));
  const a={x:380+i*4,y:l.track-21,w:wide===1?85:157,h:94+i*.5,tilt:.35};
  const drops=[];
  const c={fillRect(x,y,w,h){if(this.fillStyle==='sand')drops.push({x:x+w/2,y:y+h/2,r:w/2})}};
  trail.draw(c,l,a,i+1,'sand');
  assert.equal(trail.pending(i+1),i<pourTicks?7:0);
  assert.equal(drops.length,i<=pourTicks?3:0);
  if(!i){
   const sources=drops.map(d=>Math.floor((d.x-l.x)*80/l.side));
   assert.deepEqual(sources,[31,22,11]);
  }
  if(i===pourTicks){
   const m=opening(a);
   for(const d of drops)
    assert(((Math.abs(d.x-m.x)+d.r)/m.rx)**2+((Math.abs(d.y-m.y)+d.r)/m.ry)**2<1)
  }
 }
 for(let i=20;i<2000;i++){
  trail.collect(i,7,columns);
  assert.equal(trail.pending(i),7*Math.min(pourTicks,i-19))
 }
}
console.log('Conveyor interception, occlusion, edge clearance, moving mouth and final grains passed');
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
