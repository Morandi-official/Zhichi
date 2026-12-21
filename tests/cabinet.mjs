import assert from 'node:assert/strict';
import {cabinet} from '../web/games/flash/cabinet.js';

// Work in the same virtual points as the actual canvas. Verify phone
// cut-outs and the nearly square 3000x2120 tablet in both host roles.
for(const [w,h] of [[844,390],[873,402],[3000,2120],[1280,720]]){
 for(const [name,c] of Object.entries(cabinet)){
  const safe={left:32,right:6};
  const l=c.fit(w,h,safe),{unit,stick,buttons}=l;
  assert(Math.abs(l.w/l.h-c.width/c.height)<1e-5);
  assert(l.y>=-.01&&l.h+l.y<=h+.01);
  for(const {x,y,r,k} of buttons){
   assert(x-r>=safe.left/unit && x+r<=(w-safe.right)/unit);
   assert(y-r>=0&&y+r<=720);
   assert((x+r)*unit<=l.x || (x-r)*unit>=l.x+l.w);
   for(const b of buttons)if(b.k!==k)assert(Math.hypot(x-b.x,y-b.y)>r+b.r);
  }
  for(const host of [true,false]){
   const pad={touches:new Map(),mask:0,host};
   const fx={mem:{pad}};
   const send=(type,id,p)=>c.touch(fx,l,{id,type,x:unit*p.x,y:unit*p.y});
   const at=k=>buttons.find(b=>b.k===k);
   assert.equal(send('down',0,at(128)),host?128:undefined);
   send('up',0,at(128));
   assert.equal(send('down',0,at('sound')),'sound');
   const dir={x:stick.x+stick.r*.6,y:stick.y+stick.r*.6};
   assert.equal(send('down',1,dir),10);
   const act=name==='box'?16:1;
   assert.equal(send('down',2,at(act)),name==='box'?26:9);
   assert.equal(send('cancel',2,at(act)),10);
   assert.equal(send('up',1,dir),0);
   assert.equal(pad.touches.size,0);
  }
 }
}
console.log('Cabinet: aspect, safe areas, touch isolation, diagonals, pause and cancel OK');
