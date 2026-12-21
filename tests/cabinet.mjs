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
   // The enlarged stick may extend over the movie on the right.
   // A direct tap on its left rim still operates the direction ring.
   const dir={x:stick.x-stick.r*.6,y:stick.y+stick.r*.6};
   const diagonal=name==='box'?6:4;
   assert.equal(send('down',1,dir),diagonal);
   const act=name==='box'?16:1;
   assert.equal(send('down',2,at(act)),name==='box'?22:5);
   assert.equal(send('cancel',2,at(act)),diagonal);
   assert.equal(send('up',1,dir),0);
   assert.equal(pad.touches.size,0);
   // Range is measured from touchdown, with no drift near the edge.
   send('down',3,stick);
   const move=(dx,dy)=>send('move',3,{x:stick.x+dx,y:stick.y+dy});
   assert.equal(move(2,0),undefined);
   assert.equal(move(.375*stick.r,0),8);
   assert(Math.abs(pad.dx-.5)<1e-5);
   move(.75*stick.r,0);
   assert(Math.abs(pad.dx-1)<1e-5);
   move(2*stick.r,0);
   assert.equal(pad.dx,1);
   assert(Math.abs(pad.floating.x-stick.x)<1e-5);
   assert.equal(send('cancel',3,stick),0);
   assert.equal(pad.floating,null);
   // A tap over the movie always lands on its menu. A drag, including
   // an ignored vertical Slime motion, must never click that menu.
   const menu={x:l.x/unit+4,y:stick.y};
   assert.equal(send('down',4,menu),'defer');
   assert.equal(send('up',4,menu),'tap');
   assert.equal(send('down',5,menu),'defer');
   send('move',5,{x:menu.x,y:menu.y-55});
   assert.notEqual(send('up',5,menu),'tap')
  }
 }
}
// The enlarged idle rim lies over the movie. Verify the translucent
// rendering, full cap travel and that only the host sees Pause.
for(const host of [true,false]){
 const c=cabinet.box,l=c.fit(844,390,{}),s=l.stick;
 const arcs=[],labels=[],translations=[],noop=()=>{};
 const ctx={
  globalAlpha:1,save:noop,restore:noop,scale:noop,rotate:noop,
  translate:(x,y)=>translations.push([x,y]),strokeText:noop,
  beginPath:noop,moveTo:noop,lineTo:noop,stroke:noop,fill:noop,fillRect:noop,
  createLinearGradient:()=>({addColorStop:noop}),
  arc(x,y,r){arcs.push({x,y,r,alpha:this.globalAlpha})},
  fillText(text){labels.push(text)}
 };
 const pad={host,mask:8,dx:1,dy:0},fx={mem:{}};
 c.paint(ctx,l,pad,{host},fx);
 c.controls(ctx,l,pad,fx);
 assert(arcs.some(a=>a.r===s.r&&a.alpha<1));
 assert.deepEqual(translations[0],[s.x,s.y]);
 assert(arcs.some(a=>a.r===s.r*.32&&a.x===.7*s.r&&a.y===0));
 assert(labels.includes(host?'房主 · 一号位':'搭档 · 二号位'));
 assert.equal(labels.includes('暂停'),host);
 assert(labels.includes('下一武器')&&labels.includes('上一武器'))
}
console.log('Cabinet: safe areas, long stick travel, fixed origins, menu taps, pause and cancel OK');
