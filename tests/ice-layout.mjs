// node tests/ice-layout.mjs — no movie, DOM or network required.
import assert from 'node:assert/strict';
import {layout,press,reset,overprint} from '../web/games/flash/pad.js';
import {customPositions,freeControl} from '../web/games/flash/custom.js';
import {touch} from '../web/games/flash/screen.js';

const custom={v:3,items:{
 stick:[.34,.63,1.15],16:[.64,.68,.78],64:[.63,.24,1.4],sound:[.37,.23,.8]
}};
const close=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} != ${b}`);
const event=(l,a,type='down',dx=0,dy=0,id=1)=>({
 type,id,x:(a.x+a.r*dx)*l.unit,y:(a.y+a.r*dy)*l.unit
});
for(const [w,h] of [[844,390],[1280,720],[2400,1080],[2800,1260],[1024,768]]){
 for(const safe of [{},{left:w*.03,right:w*.02,top:h*.015,bottom:h*.02}]){
  const base=layout('ice',w,h,safe),saved=customPositions(layout('ice',w,h,safe,custom));
  const l=layout('ice',w,h,safe,JSON.parse(JSON.stringify(saved)));
  assert.deepEqual([l.x,l.y,l.w,l.h],[base.x,base.y,base.w,base.h]);
  const s=l.stick,b=l.action[0];
  assert.equal(l.buttons[0],b);
  assert.equal(l.buttons[1],l.pause);
  assert.equal(l.buttons[2],l.sound);
  for(const [i,a] of [s,...l.buttons].entries()){
   const [x,y,r]=custom.items[a.k||'stick'];
   close(a.x,x*l.L);close(a.y,y*720);
   close(a.r,r*[base.stick,...base.buttons][i].r);
   assert.ok(a.text&&freeControl(l,a));
  }
  const fx={mem:{}};
  const hit=(...args)=>press('ice',fx,l,event(l,...args));
  // A guest cannot pause the shared movie. Sound is local for both players.
  assert.equal(hit(l.pause),undefined);
  assert.equal(hit(l.sound),'sound');
  fx.mem.pad.host=true;
  assert.equal(hit(l.pause,'down',.95),64);
  assert.equal(hit(l.pause,'up'),0);
  assert.equal(hit(l.sound,'down',0,.95),'sound');
  assert.equal(hit(l.sound,'down',0,1.25),undefined);
  // A thumb held over the movie must not leak a click through the controls.
  assert.equal(hit(s),'defer');
  assert.equal(hit(s,'down',.8,0,2),'defer');
  assert.equal(hit(s,'move',.11),8);
  assert.equal(hit(b,'down',.76,.76,2),24);
  assert.equal(hit(s,'move',-.15),20);
  assert.equal(hit(b,'cancel',0,0,2),4);
  assert.equal(hit(s,'up'),0);
  assert.equal(hit(s,'down',0,-.5),1);
  assert.equal(hit(s,'move',0,.5),2);
  reset(fx);
  assert.equal(fx.mem.pad.mask,0);
  assert.equal(fx.mem.pad.touches.size,0);
  // Keep the extra reach on the default pad outside the movie.
  assert.equal(press('ice',fx,base,event(base,base.stick,'down',0,-1.15)),1);
  reset(fx)
 }
}
{
 // Mirror both hands. Enlarging the stick must not make its initial
 // dead zone larger than the original 151-unit stick's.
 const l=layout('ice',2400,1080,{}, {v:3,items:{
  stick:[.82,.6,1.6],16:[.15,.63,.6],sound:[.88,.17,1.6],64:[.12,.17,.6]
 }});
 const fx={mem:{}},s=l.stick,a=l.action[0];
 close(s.r,188*1.6);close(a.r,136*.6);
 assert.equal(press('ice',fx,l,event(l,s,'down',16/s.r)),8);
 assert.equal(press('ice',fx,l,event(l,a,'down',0,0,2)),24);
 assert.equal(press('ice',fx,l,event(l,s,'up')),16);
 assert.equal(press('ice',fx,l,event(l,a,'up',0,0,2)),0);
 assert.equal(press('ice',fx,l,event(l,l.sound)),'sound');
}
{
 const l=layout('ice',1280,720,{},custom),taps=[],pads=[],mutes=[];
 const movie={wake(){},tap:(x,y)=>taps.push([x,y]),pad:(player,k)=>pads.push(k),mute:v=>mutes.push(v)};
 const fx={mem:{host:true,movie,start:1,width:550,height:550,layout:l}};
 const send=(...args)=>touch('ice',{},event(l,...args),fx);
 send(l.stick);send(l.stick,'move',-.14);send(l.stick,'up');
 send(l.action[0]);send(l.action[0],'down',0,0,2);
 send(l.action[0],'up');send(l.action[0],'up',0,0,2);
 send(l.sound);
 assert.deepEqual(pads,[4,0,16,0]);assert.deepEqual(mutes,[true]);
 assert.deepEqual(taps,[]);
 send({x:l.L/2,y:360,r:1});
 assert.deepEqual(taps,[[275,275]]);
}
{
 // Record the actual post-movie translations, including a live editor move.
 globalThis.Path2D=class {};
 const l=layout('ice',1280,720,{},custom),fx={mem:{}},drawn=[];
 const c=new Proxy({translate:(x,y)=>drawn.push([x,y]),createLinearGradient:()=>({addColorStop(){}})},
  {get:(obj,key)=>obj[key]??(()=>{})});
 overprint(c,l,fx,true);
 for(const a of [l.stick,...l.buttons])assert.ok(drawn.some(([x,y])=>a.x===x&&a.y===y));
 drawn.length=0;
 l.buttons[0].x-=42;l.buttons[0].r*=.8;
 overprint(c,l,fx,true);
 assert.ok(drawn.some(([x,y])=>l.action[0].x===x&&l.action[0].y===y));
 assert.equal(press('ice',fx,l,event(l,l.action[0])),16);
 delete globalThis.Path2D
}
console.log('Ice layouts OK: 10 geometries, four controls, live edits, simultaneous input, host/guest and movie taps');
