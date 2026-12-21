// node tests/blade-utility.mjs
import assert from 'node:assert/strict';
import {layout,positions,press,sizeControl,fitUtility} from '../web/games/flash/pad.js';

for(const [w,h] of [[844,390],[1280,720],[1024,768],[2400,1080],[2800,1260]]){
 for(const safe of [{},{left:w*.035,top:h*.02,right:w*.013}]){
  const make=p=>layout('blade',w,h,safe,p);
  const before=positions(make()),old={v:2,keys:before.keys,stick:before.stick};
  const l=make(old);
  assert.deepEqual(l.pause,make().pause);assert.deepEqual(l.sound,make().sound);
  const original=positions(l);
  for(const n of [60,80,100,125,160]){
   assert(fitUtility(l,4,l.zone.start+80,345));
   assert(fitUtility(l,5,l.zone.end-60,310));
   assert(sizeControl(l,4,n));assert(sizeControl(l,5,n));
   const saved=positions(l),restored=make(JSON.parse(JSON.stringify(saved)));
   assert.equal(saved.v,2);assert.deepEqual(saved.keys,original.keys);
   assert.deepEqual(saved.stick,original.stick);
   for(const key of ['pause','sound']){
    const b=restored[key],fx={mem:{}};
    assert(Math.hypot(l[key].x-b.x,l[key].y-b.y)<.001);
    assert(Math.abs(b.r-make()[key].r*n/100)<.001);
    const hit=type=>press('blade',fx,restored,{id:1,x:b.x*l.unit,y:b.y*l.unit,type});
    hit('move');fx.mem.pad.host=true;
    assert.equal(hit('down'),b.k);
    if(key==='pause')assert.equal(hit('up'),0);
   }
   for(const a of restored.action){
    const fx={mem:{}},evt={id:2,x:a.x*l.unit,y:a.y*l.unit};
    press('blade',fx,restored,{...evt,type:'move'});fx.mem.pad.host=true;
    assert.equal(press('blade',fx,restored,{...evt,type:'down'}),a.k)
   }
  }
 }
}
console.log('Blade utilities OK: v2 compatibility, 50 move/scale round trips, all action targets preserved');
