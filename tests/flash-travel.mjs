import assert from 'node:assert/strict';
import {layout,press,positions,scaleMax,sizeControl} from '../web/games/flash/pad.js';
import {customPositions,scaleControl,stickSize,stickLevel} from '../web/games/flash/custom.js';
import {cabinet} from '../web/games/flash/cabinet.js';

for(const game of ['blade','ice','box','papa','slime']){
 for(const [w,h] of [[844,390],[1280,720],[2400,1080],[3000,2120],[2800,1260]]){
  for(const safe of [{},{left:.033*w,top:.02*h,bottom:.018*h}]){
   const make=c=>cabinet[game]?.fit(w,h,safe,c)||layout(game,w,h,safe,c);
   const blade=game==='blade',base=make(),max=blade?scaleMax(base,3):160;
   assert.equal(stickLevel(100,max),50);
   const rs=[];
   for(const value of [0,25,50,75,100]){
    const l=make(),pct=stickSize(value,max);
    assert(blade?sizeControl(l,3,pct):scaleControl(l,l.stick,pct),[game,w,value]);
    const saved=blade?positions(l):customPositions(l);
    const restored=make(JSON.parse(JSON.stringify(saved)));
    const s=restored.stick;
    assert(Math.abs(s.r-l.stick.r)<.01);
    assert.equal(stickLevel(100*s.r/base.stick.r,max),value);
    assert(s.y+s.r<720&&s.x>=s.r-1e-4);
    assert(!rs.length||s.r>rs.at(-1));
    rs.push(s.r)
   }
   assert.equal(rs[2],base.stick.r);
   const fx={mem:{}},stick=base.stick;
   const move=(type,dx)=> {
    const e={type,id:7,x:(stick.x+dx)*base.unit,y:stick.y*base.unit};
    return base.panel?base.panel.touch(fx,base,e):press(game,fx,base,e)
   };
   move('down',0);
   const p=fx.mem.pad,origin={...(p.floating||stick)};
   move('move',18);assert.equal(p.mask,8);
   move('move',stick.r*.375);assert(Math.abs(p.dx-.5)<.01);
   move('move',stick.r*.75);assert(Math.abs(p.dx-1)<.01);
   move('move',stick.r*1.7);
   assert.deepEqual(p.floating||stick,origin);
   move('move',0);assert.equal(p.mask,0);
   move('move',-23);assert.equal(p.mask,4);
   move('cancel',-23);assert.equal(p.mask,0)
  }
 }
}
console.log('Stick travel: 5 games, 50 phone / tablet geometries, 250 save cycles, 50% default, small flicks and long strokes OK');
