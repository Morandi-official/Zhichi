// Exercise the actual game engine against the built level packs.
// Run with node tests/sand-grains.mjs GAME_DIR
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Sand, blank, colors, orient} from '../web/sand/grains.js';

const dir=process.argv[2]||'lab/assets/sand';
const pack=i=>JSON.parse(readFileSync(join(dir,'levels',i+'.json'),'utf8')).map(orient);
const stage=n=>pack(Math.floor((n-1)/25))[(n-1)%25];
assert.equal(colors.length,18);
assert(blank>=colors.length);
const total=a=>a.reduce((n,x)=>n+x,0);
function balance(g){
 // A giant is shared by two queue columns. Count each bucket only once.
 const pots=new Set(g.q.flat());
 assert.equal(pots.size,g.pending.length);
 for(const b of g.pending)assert(pots.has(b));
 const physical=new Int32Array(colors.length),needed=new Int32Array(colors.length);
 for(const c of g.grid)if(c!==blank)physical[c]++;
 assert(g.cursor>=0&&g.cursor<=g.reserve.length);
 let consumed=0;
 for(let i=0;i<g.reserve.length;i++){
  const c=g.reserve[i];
  if(c===blank)consumed++;
  else{assert(c<colors.length&&i>=g.heads[i%80]);physical[c]++}
 }
 assert.equal(consumed,g.cursor);
 for(const b of [...pots,...g.belt]){
  assert(b.qty>0&&Number.isInteger(b.qty));
  needed[b.color]+=b.qty
 }
 for(let i=0;i<needed.length;i++)needed[i]+=g.residue[i];
 assert.deepEqual(physical,needed,'pigment mismatch at '+g.level.id+' tick '+g.tick);
 assert.equal(total(physical),g.remaining);
 const slots=new Set();
 for(const b of g.belt){
  assert(!pots.has(b));
  assert(b.slot>=0&&b.slot<8);
  assert(g.pos(b)>=0&&g.pos(b)<1);
  for(let i=0;i<b.wide;i++){
   const j=(b.slot+i)%8;
   assert(!slots.has(j),'overlapping belt slots');slots.add(j)
  }
 }
 assert.equal(slots.size,g.used);
 assert(g.used<=g.slots&&g.slots<=g.level.max)
}
function won(g){
 assert.equal(g.status,'win','stage '+g.level.id);
 assert.equal(g.remaining,0);assert.equal(g.pending.length+g.belt.length,0);
 assert.equal(g.cursor,g.reserve.length);
 assert(g.grid.every(x=>x===blank));
 const time=g.tick;g.step();assert.equal(g.tick,time)
}

// Round-robin refill order is independent of the order in which the
// columns empty. The last row of this reserve has only 40 entries.
const stripe={id:1,init:4,max:4,scale:10,map:'A'.repeat(6400),extra:'ABCD',
 rows:[[[0,645,0,0],[1,5,0,0],[2,5,0,0],[3,5,0,0]]]};
{
 const g=new Sand(stripe);
 assert.deepEqual([g.next(50),g.next(50),g.next(50)],[1,2,blank]);
 assert.deepEqual([g.next(0),g.next(0),g.next(0),g.next(0)],[0,1,3,blank]);
 assert.deepEqual([g.next(79),g.next(79),g.next(79)],[1,3,blank]);
 assert.equal(g.cursor,7)
}
{
 // Removing all B grains from the reserve creates holes in two rows.
 // Force-clear the field next. Newly exposed C and D should refill exactly
 // their own lanes and complete normally, with no phantom or missing sand.
 const g=new Sand(stripe);
 assert(g.force(g.q[1][0],true));balance(g);
 assert(g.force(g.q[0][0],true));balance(g);
 assert.equal(g.cursor,100);
 g.step();balance(g);
 for(let x=0;x<80;x++)assert.equal(g.grid[x],x>=20&&x<70?2:3);
 assert.equal(g.cursor,180);
 assert(g.place(g.q[2][0]));assert(g.place(g.q[3][0]));
 for(let i=0;i<900&&g.status==='play';i++)g.step();
 won(g);balance(g)
}
{
 const g=new Sand(stage(1)),a=g.grid;
 a.fill(blank);
 // Bottom blockers force mirror-image diagonal motion. A free grain at
 // the top can descend exactly one cell. Edge columns cannot wrap around.
 a[79*80+10]=a[79*80+69]=3;a[78*80+10]=1;a[78*80+69]=2;a[20]=4;
 a[79*80]=a[79*80+1]=a[79*80+78]=a[79*80+79]=5;
 a[78*80]=a[78*80+79]=6;
 assert(g.drop());
 assert.equal(a[79*80+11],1);assert.equal(a[79*80+68],2);
 assert.equal(a[80+20],4);assert.equal(a[160+20],blank);
 assert.equal(a[78*80],6);assert.equal(a[78*80+79],6);
 assert.equal(a[0],blank)
}
{
 const g=new Sand(stripe);
 assert(g.place(g.q[0][0]));
 const b=g.belt[0];b.slot=3;b.age=7;
 g.step();
 const x=Math.floor(g.pos(b)*80);
 assert.equal(g.total-g.remaining,7);
 for(let i=0;i<6;i++)assert.equal(g.grid[79*80+x-i],blank);
 assert.equal(g.grid[79*80+x-6],0);assert.equal(g.grid[79*80+x+1],0);
 assert.equal(g.grid[78*80+x],blank);
 balance(g)
}
{
 const g=new Sand(stripe);
 assert(g.place(g.q[0][0]));
 const b=g.belt[0];b.slot=3;b.age=7;
 g.grid.fill(1);g.grid[74*80+35]=0;g.grid[73*80+35]=0;
 g.step();
 assert.equal(g.total-g.remaining,1);
 assert.equal(g.grid[74*80+35],blank);assert.equal(g.grid[73*80+35],0)
}
// Outside the banana tutorial the temporary reach covers the bottom
// 20 rows and reaches 20 columns to the left until the first second ends.
for(const [age,count] of [[58,1],[59,0]]){
 const g=new Sand({...stripe,id:2});
 assert(g.place(g.q[0][0]));
 const b=g.belt[0];b.slot=3;b.age=age;
 g.grid.fill(1);
 g.grid[60*80+15]=0;g.grid[60*80+14]=0;g.grid[59*80+15]=0;
 g.step();assert.equal(g.total-g.remaining,count);
 assert.equal(g.grid[60*80+14],0);assert.equal(g.grid[59*80+15],0)
}
console.log('Sand reference: per-column refill, prop holes, gravity and absorption OK');

// Structural playthrough. Pick a legal front, then use the conveyor prop to
// immediately settle its grains. This checks every queue but does not claim
// every stage can be played optimally or without props.
let placements=0,giants=0,links=0,flights=0,levels=0;
for(let i=0;i<100;i++){
 const batch=pack(i);
 assert.equal(batch.length,25);
 for(const level of batch){
  assert.equal(level.id,++levels);
  const g=new Sand(level);
  balance(g);
  assert.equal(g.remaining,6400+level.extra.length*50);
  assert.equal(g.grid.length,6400);
  const initial=g.pending.length,initialResidue=total(g.residue);
  assert.equal(initialResidue,level.id===196?5:0);
  let placed=0;
  while(g.pending.length){
   const b=g.pending.find(b=>!g.reason(b));
   assert(b,'blocked empty belt at '+level.id);
   const group=g.group(b),n=group.length;
   if(n>1)links++;
   if(b.wide===2)giants++;
   if(b.tag===5)flights++;
   const weight=total(group.map(x=>x.qty));
   const before=g.remaining;
   assert(g.place(b));
   assert(!group.some(x=>g.pending.includes(x)));
   assert.equal(total(g.belt.map(x=>x.qty)),weight);
   assert(g.used>0&&g.space>=0);
   while(g.belt.length)assert(g.force(g.belt[0],false));
   assert.equal(before-g.remaining,weight+(g.status==='win'?initialResidue:0));
   placed+=n;placements++
  }
  assert.equal(placed,initial);
  won(g)
 }
}
assert.equal(levels,2500);
assert.equal(links,689);assert.equal(giants,56);assert.equal(flights,107);
console.log('Sand queues:',levels,'stages,',placements,'placements,',links,'links,',giants,'giants,',flights,'winged pots OK');

// Prioritise colours visible at the sand line. This exercises the tutorial,
// refill, lock/key and connector stages with no inventory or forced removal.
for(const [n,interval] of [[1,12],[2,16],[6,12],[26,30]]){
 let sand=0,wins=0;
 const g=new Sand(stage(n),(event,b,amount)=>{
  if(event==='sand')sand+=amount;
  if(event==='win')wins++
 });
 for(let t=0;t<12000&&g.status==='play';t++){
  if(t%interval===0&&n===6){
   // Deliberately open the right lane before releasing the key on the left.
   const b=g.pending.find(b=>b.col===3&&!g.reason(b))||g.pending.find(b=>!g.reason(b));
   if(b)assert(g.place(b))
  }else if(t%interval===0){
   const s=new Uint16Array(18);
   for(let k=76*80;k<6400;k++)if(g.grid[k]!==blank)s[g.grid[k]]++;
   const b=g.pending.filter(b=>!g.reason(b)).sort((a,b)=>s[b.color]-s[a.color])[0];
   if(b&&(s[b.color]||g.space>=3||!g.belt.length||g.idle>1))assert(g.place(b))
  }
  g.step();
  if(t%100===0)balance(g)
 }
 assert.equal(wins,1);assert.equal(sand,g.total);won(g);
 console.log('Sand natural completion',n,'ticks',g.tick,'grains',sand)
}

// Type 0 is ordinary, 2 is hidden until it reaches the front. Keys can
// release locks below the first row. Ice and crates count pots moved.
{
 const g=new Sand(stage(9)),covered=g.q[2][1];
 assert.equal(covered.tag,2);
 assert(!g.place(covered));assert(g.place(g.q[2][0]));
 assert.equal(covered.tag,0);assert(g.place(covered));balance(g)
}
{
 const g=new Sand(stage(6)),lock=g.q[0][1],key=g.q[2][1];
 assert.equal(lock.tag,1);assert.equal(key.tag,501);
 assert(g.place(g.q[0][0]));assert(!g.place(lock));
 assert(g.place(g.q[2][0]));assert(g.place(key));
 assert.equal(lock.tag,0);assert(g.place(lock));balance(g)
}
for(const [n,tag] of [[13,3],[18,4]]){
 const g=new Sand(stage(n)),iced=g.q[0][1];
 assert.equal(iced.tag,tag);assert.equal(iced.need,5);
 for(const col of [0,1,2,3,1]){
  assert(!g.place(iced));
  const before=iced.need;assert(g.place(g.q[col][0]));
  assert.equal(iced.need,before-1)
 }
 assert.equal(iced.tag,0);assert(g.place(iced));balance(g)
}
{
 const g=new Sand(stage(2201)),fly=g.q[0][2],front=g.q[0][0];
 assert.equal(fly.tag,5);assert(g.place(fly));assert.equal(g.q[0][0],front);balance(g)
}
for(const [n,size] of [[26,2],[173,3],[188,4]]){
 const g=new Sand(stage(n)),link=g.q[0][0];
 const group=g.group(link);
 assert.equal(group.length,size);
 g.slots=size-1;
 assert(!g.place(link));assert.equal(g.moves,0);
 g.slots=size;
 assert(g.place(link));assert.equal(g.moves,size);
 assert(!g.place(link));
 if(n===173){assert.equal(g.used,1);assert(g.belt[0].power)}
 balance(g)
}
{
 const g=new Sand(stage(2003)),b=g.q[0][0];
 assert.equal(b,g.q[1][0]);assert.equal(b.qty,2400);assert.equal(b.wide,2);
 g.slots=1;assert(!g.place(b));
 g.slots=2;assert(g.place(b));assert.equal(g.used,2);
 assert(!g.q[1].includes(b));assert(!g.q[0].includes(b));
 assert(g.force(g.belt[0],false));balance(g)
}
{
 const g=new Sand(stage(2192)),first=g.q[0][0],second=g.q[0][1];
 assert.equal(first.wide,2);assert.equal(second.wide,2);
 assert(!g.place(second));
 assert(g.place(first));assert(g.place(second));assert.equal(g.used,4);
 balance(g)
}
{
 // Fill six alternating positions before a large bucket. The simulator
 // should regroup the slots to fit a contiguous pair without overlap.
 const singles=Array.from({length:6},(_,i)=>[i,80,0,0]);
 const giant=[6,39,601,0];
 const g=new Sand({id:5,init:8,max:8,scale:10,map:'ABCDEFGG'.split('').map(c=>c.repeat(800)).join(''),
  extra:'',rows:[singles.slice(0,4),[...singles.slice(4),giant,giant],[[6,2,0,0],[6,2,0,0],giant,giant]]});
 for(const col of [0,1,2,3,0,1])assert(g.place(g.q[col][0]));
 g.belt.forEach((b,i)=>b.slot=[0,1,3,4,6,7][i]);
 const wide=g.q[2][0];assert.equal(wide.wide,2);
 assert(g.place(wide));assert.equal(g.used,8);balance(g)
}
{
 const g=new Sand(stage(2));
 for(const col of [0,1,2])assert(g.place(g.q[col][0]));
 assert.equal(g.used,1);assert(g.belt[0].power);assert.equal(g.belt[0].qty,2000);
 const old=g.belt[0],waiting=g.q[0][1];
 assert(!g.force(waiting,false));assert(!g.force(old,true));
 assert(g.force(old,false));assert(!g.force(old,false));
 assert(g.force(waiting,true));assert(!g.force(waiting,true));balance(g)
}

// Wrong colour with a full belt must surface a recoverable stuck state.
{
 const g=new Sand({id:1,init:1,max:2,scale:10,map:'A'.repeat(3200)+'B'.repeat(3200),
  extra:'',rows:[[[0,320,0,0],[1,320,0,0]]]});
 assert(g.place(g.q[0][0]));
 for(let i=0;i<900&&g.status==='play';i++)g.step();
 assert.equal(g.status,'stuck');assert(!g.place(g.q[1][0]));
 const t=g.tick;g.step();assert.equal(g.tick,t);
 g.status='play';g.slots++;assert(g.place(g.q[1][0]));
 for(let i=0;i<3000&&g.status==='play';i++)g.step();
 won(g)
}

// Repeatable stress sequences mix legal moves, delayed taps, lower and
// upper removals, reshuffles, slot expansions and partial reserve rows.
let seed=1709;
const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
const choose=a=>a[random(a.length)];
for(const n of [2,3,6,9,13,18,26,173,188,196,1348,1713,2003,2017,2201,2500]){
 const data=stage(n),g=new Sand(data);
 assert.deepEqual(g.reserve,new Sand(data).reserve);
 for(let i=0;i<180&&g.status!=='win';i++){
  if(g.status==='stuck'){
   g.status='play';
   if(g.slots<g.level.max)g.slots++;
   else if(g.belt.length)assert(g.force(choose(g.belt),false))
  }
  const options=g.pending.filter(x=>!g.reason(x));
  assert.equal(g.canMove(),!!options.length);
  const action=random(10);
  if(action===0){
   const frozen=g.pending.filter(b=>b.need||![0,2,5].includes(b.tag));
   const expected=JSON.stringify(frozen);g.shuffle();
   assert.equal(JSON.stringify(frozen),expected)
  }else if(action===1&&g.pending.length)assert(g.force(choose(g.pending),true));
  else if(options.length)assert(g.place(choose(options)));
  else if(g.belt.length)assert(g.force(choose(g.belt),false));
  const frames=random(35);
  for(let z=0;z<frames;z++)g.step();
  balance(g)
 }
 won(g)
}
console.log('Sand mechanics: gates, groups, merge, hidden, rescue, tools and mixed simulations OK');
