import assert from 'node:assert/strict';
import {assist,cancelFlavour,flavourTap} from '../web/games/flash/menus.js';

// Deterministic timers. Simulate the movie's one pointer, including the
// 64 ms hover and 90 ms press used by web/flash/bridge.js.
const native={setTimeout,clearTimeout},timers=new Map();
let clock=0,seq=0;
globalThis.setTimeout=(fn,delay)=>{
 const token=++seq;
 timers.set(token,{at:clock+delay,fn});
 return token
};
globalThis.clearTimeout=token=>timers.delete(token);
function advance(ms){
 const until=clock+ms;
 for(;;){
  const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
  if(!next||next[1].at>until)break;
  timers.delete(next[0]);
  clock=Math.max(clock,next[1].at);next[1].fn()
 }
 clock=until
}
function scene(){
 const taps=[],delivered=[];
 let cursor=0,down=false;
 const movie={tap(x,y){
  assert(!down,'pointer moved before release');
  const id=++cursor;
  taps.push([x,y]);
  setTimeout(()=>{
   if(id!==cursor)return;
   down=true;
   delivered.push([x,y]);
   setTimeout(()=>{down=false},90)
  },64)
 }};
 return {menu:'flavour',movie,taps,delivered}
}
const left=[102,155,207],right=[343,396,448];
try{
 for(const first of [0,1])for(let a=0;a<3;a++)for(let b=0;b<3;b++){
  if(a===b)continue;
  const pair=[[left[a],175],[right[b],175]],m=scene();
  const p=pair[first],q=pair[1-first];
  assert(flavourTap(m,...p));
  for(let i=0;i<8;i++)assert(flavourTap(m,...p));
  assert(flavourTap(m,...q));
  for(let i=0;i<8;i++)assert(flavourTap(m,...q));
  advance(160);assert.deepEqual(m.taps,[p]);
  advance(100);assert.deepEqual(m.delivered,[p,q]);
  advance(200);assert.equal(timers.size,0);
  assert.deepEqual(m.taps,[p,q])
 }
 {
  // A blocked flavour may be selected again after the cooldown.
  const m=scene();
  flavourTap(m,343,175);flavourTap(m,396,175);
  advance(420);assert.deepEqual(m.delivered,[[343,175]]);
  flavourTap(m,396,175);advance(420);assert.deepEqual(m.delivered,[[343,175],[396,175]]);
 }
 {
  const m=scene();
  flavourTap(m,343,175);flavourTap(m,155,175);
  clock+=300; // main thread stalled before either press timer ran
  advance(500);assert.deepEqual(m.delivered,[[343,175],[155,175]])
 }
 for(const stop of [m=>m.done=true,m=>m.frozen=true,m=>m.movie=scene().movie,
                    m=>m.menu='levels',m=>cancelFlavour(m),m=>assert(!flavourTap(m,275,456))]){
  const m=scene();
  flavourTap(m,155,175);flavourTap(m,448,175);
  advance(80);stop(m);advance(400);
  assert.equal(m.taps.length,1);assert.equal(timers.size,0)
 }
 {
  // Even if the same selection screen returns before the timer fires,
  // assist() must have cleared the click from the previous visit.
  const m=scene();
  flavourTap(m,102,175);flavourTap(m,396,175);
  m.test={drawImage(){},getImageData:()=>({data:new Uint8Array(12*12*4)})};
  m.refs=[['levels',new Uint8Array(12*12*3)]];
  assist('ice',m,{},clock,false);
  assert.equal(m.menu,'levels');
  assert(!flavourTap(m,448,175));
  m.menu='flavour';advance(500);
  assert.deepEqual(m.delivered,[[102,175]]);
  assert(!flavourTap(m,277,185));assert(!flavourTap(m,396,375));
  assert(!m.flavourQueue);assert.equal(timers.size,0)
 }
 console.log('Ice flavour selection: both orders, one pointer, duplicates, cancellation and menu changes OK')
}finally{Object.assign(globalThis,native)}
