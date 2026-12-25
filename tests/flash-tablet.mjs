import assert from 'node:assert/strict';
import {layout,press,positions} from '../web/games/flash/pad.js';
import {cabinet} from '../web/games/flash/cabinet.js';
import {river} from '../web/games/flash/river.js';
import {customPositions,corners} from '../web/games/flash/custom.js';
import {isTablet} from '../web/games/flash/tablet.js';
import {touch} from '../web/games/flash/screen.js';

// Application viewport is in CSS dp, unlike the internal movie surface.
globalThis.innerWidth=2400;globalThis.innerHeight=390;
assert(!isTablet());
assert(!layout('ice',2400,1080,{}).tablet);
globalThis.document={documentElement:{classList:{contains:name=>name==='tablet'}}};
assert(isTablet());
delete globalThis.document;

let checks=0;
for(const [u,v] of [[1500,1060],[1200,848],[1024,768],[1280,800],[900,900],[960,600],[1200,600]]){
 for(const [width,height] of [[u,v],[v,u]]){
  globalThis.innerWidth=width;globalThis.innerHeight=height;
  assert(isTablet());
  const f=Math.min(width/1280,height/720),W=Math.round(width/f),H=Math.round(height/f);
  for(const inset of [0,24]){
   const safe={left:inset/f,right:0,top:inset/f,bottom:inset/f};
   for(const id of ['blade','ice','box','slime','papa']){
    const cabinetGame=cabinet[id];
    const fit=p=>cabinetGame?cabinetGame.fit(W,H,safe,p):layout(id,W,H,safe,p);
    const l=fit();
    const tag=[id,width,height,inset].join('/');
    const ratio=cabinetGame?cabinetGame.width/cabinetGame.height:id==='ice'?1:550/400;
    assert(l.tablet&&Math.abs(l.w/l.h-ratio)<1e-5,tag);
    assert(l.x>=safe.left-1e-5&&l.y>=safe.top-1e-5&&
      l.x+l.w<=W-safe.right+1e-5&&l.y+l.h<=H-safe.bottom+1e-5,tag);
    assert(Math.abs(l.w-(W-safe.left-safe.right))<1e-5||
      Math.abs(l.h-(H-safe.bottom-safe.top))<1e-5,tag);
    const list=b=>[b.stick,...(b.buttons||[...b.action,b.pause,b.sound])];
    const saved=id==='blade'?positions(l):customPositions(l);
    const again=list(fit(JSON.parse(JSON.stringify(saved))));
    const keys=list(l);
    for(const [i,key] of keys.entries()){
     const {x,y,r}=key;
     assert(x-r>=l.safe.left-1e-5&&x+r<=l.L-l.safe.right+1e-5&&
       y-r>=l.safe.top-1e-5&&y+r<=720-l.safe.bottom+1e-5,tag);
     assert(Math.hypot(x-again[i].x,y-again[i].y)<.01,tag+' saved control '+key.k);
     for(const b of [...corners(l),...keys.slice(i+1)])
      assert(Math.hypot(x-b.x,y-b.y)>=r+b.r-1e-5,tag+' control '+key.k);
     if(l.dock)assert((y-r)*l.unit>=l.y+l.h-1e-5,tag+' control above dock');
    }
    for(const host of [true,false]){
     const fx={mem:{pad:{mask:0,host,touches:new Map()}}};
     const send=(type,key,p=1,dx=0)=>{
      const e={type,id:p,x:(key.x+dx)*l.unit,y:key.y*l.unit};
      return cabinetGame?cabinetGame.touch(fx,l,e):press(id,fx,l,e)
     };
     send('down',l.stick);
     send('move',l.stick,1,l.stick.r*.6);
     assert.equal(fx.mem.pad.mask,8,tag);
     send('down',l.action[0],2);
     assert.equal(fx.mem.pad.mask,8|l.action[0].k,tag);
     send('cancel',l.action[0],2);
     send('cancel',l.stick);
     assert.equal(fx.mem.pad.mask,0,tag);
     assert.equal(send('down',l.sound),'sound',tag)
    }
    if(id==='ice'){
     const m={layout:l,start:1,width:550,height:550,host:false,loaded:true};
     const fx={mem:m,net:{game:'ice'}};
     const e={type:'down',id:1,x:l.x+l.w*448/550,y:l.y+l.h*175/550};
     assert.equal(touch(id,{},e,fx).k,131,tag+' guest selection')
    }
    checks++
   }
   const l=river.fit(W,H,safe);
   assert(Math.abs(l.w/l.h-1.6)<1e-6);
   if(height>width)assert(Math.abs(l.w-W)<1e-5);
   if(l.stacked){
    assert(l.top+38*l.unit<l.y&&l.rail-40*l.unit>l.y+l.h);
    assert(l.lock.x-l.lock.w/2>l.x+525*l.scale+32*l.unit);
    assert(l.rail+35*l.unit<H-safe.bottom)
   }
   checks++
  }
 }
}
console.log('Tablet Flash: '+checks+' layouts, full stage, controls, saved layouts, guest selection and phone isolation OK')
