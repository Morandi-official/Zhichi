import assert from 'node:assert/strict';
import {cabinet} from '../web/games/flash/cabinet.js';
import {customPositions,moveControl,scaleControl,freeControl,stickLevel,stickSize} from '../web/games/flash/custom.js';
import {reset} from '../web/games/flash/pad.js';
import {load} from './bridge-fixture.mjs';

const close=(a,b)=>assert(Math.abs(a-b)<.001,`${a} != ${b}`);
const at=(l,k)=>l.buttons.find(b=>b.k===k);
const anchors=[[.74,.76,1.21],[.89,.52,.88],[.7,.30,1.14]];
function preset(c){
 const items={stick:[.29,.585,1.18],sound:[.2,.18,1.21],128:[.81,.13,.82]};
 c.labels.forEach(([,k],i)=>items[k]=anchors[i]);
 return JSON.parse(JSON.stringify({v:3,items}))
}
function player(l,host){
 const pad={touches:new Map(),mask:0,host},fx={mem:{pad}};
 const send=(type,id,x,y)=>l.panel.touch(fx,l,{id,type,x:x*l.unit,y:y*l.unit});
 const tap=(type,id,b)=>send(type,id,b.x,b.y);
 return {pad,fx,send,tap}
}

for(const c of Object.values(cabinet)){
 for(const [W,H] of [[844,390],[873,402],[1280,720],[3000,2120]]){
  const safe={left:W*.026,right:W*.01,top:H*.019,bottom:H*.028};
  const plain=c.fit(W,H,safe),saved=preset(c),copy=JSON.stringify(saved);
  assert.equal(stickLevel(100*plain.stick.r/plain.stick.baseR),50);
  assert(plain.stick.r>100);
  const l=c.fit(W,H,safe,saved);
  for(const key of ['x','y','w','h'])close(l[key],plain[key]);
  for(const a of [l.stick,...l.buttons]){
   const [x,y,s]=saved.items[a.k||'stick'];
   close(a.x,x*l.L);close(a.y,y*720);
   close(a.r,s*(a.k?at(plain,a.k):plain.stick).r);
   assert(a.x-a.r>=safe.left/l.unit&&a.x+a.r<=(W-safe.right)/l.unit);
   assert(a.y-a.r>=safe.top/l.unit&&a.y+a.r<=(H-safe.bottom)/l.unit)
  }
  assert.equal(JSON.stringify(saved),copy);
  assert.deepEqual(c.fit(W,H,safe).buttons,plain.buttons);
  // Exercise the same resize and save path as the editor. Verify that all
  // buttons, including pause and sound, keep their own scale and position.
  for(const level of [0,50,100]){
   const draft=c.fit(W,H,safe);
   const size=b=>b.k?[60,100,160][level/50]:stickSize(level);
   for(const b of [draft.stick,...draft.buttons])assert(scaleControl(draft,b,size(b)));
   const loaded=c.fit(W,H,safe,JSON.parse(JSON.stringify(customPositions(draft))));
   for(const b of [loaded.stick,...loaded.buttons]){
    const original=b.k?at(draft,b.k):draft.stick;
    close(b.r,b.baseR*size(b)/100);
    if(!b.k)assert.equal(stickLevel(100*b.r/b.baseR),level);
    close(b.x,original.x);close(b.y,original.y);
    assert(freeControl(loaded,b))
   }
  }
  const moved=c.fit(W,H,safe);
  moveControl(moved,moved.stick,moved.L*.44,320);
  assert(freeControl(moved,moved.stick));
  const applied=c.fit(W,H,safe,customPositions(moved));
  close(applied.stick.x,moved.L*.44);close(applied.stick.y,320);
  for(const host of [true,false]){
   const {tap,send,fx,pad}=player(l,host);
   assert.equal(tap('down',91,at(l,'sound')),'sound');
   assert.equal(tap('down',92,at(l,128)),host?128:undefined);
   tap('up',92,at(l,128));
   for(const [,k] of c.labels){
    assert.equal(tap('down',1,at(l,k)),k);
    assert.equal(tap('up',1,at(l,k)),0)
   }
   // Stationary menu taps on the left edge still reach the movie.
   const edge=l.x/l.unit+9;
   assert.equal(send('down',1,edge,360),'defer');
   assert.equal(send('up',1,edge,360),'tap');
   assert.equal(send('down',1,edge,360),'defer');
   assert.equal(send('cancel',1,edge,360),undefined);
   // Drag far beyond the rim. A second finger cannot move or steal the center.
   const x=l.stick.x+7,y=l.stick.y-5;
   send('down',1,x,y);
   close(pad.floating.x,x);close(pad.floating.y,y);close(pad.floating.r,l.stick.r);
   const start={...pad.floating};
   assert.equal(send('move',1,l.L-10,y),8);
   send('down',2,x-10,y);send('up',2,x-10,y);
   assert.equal(send('move',1,x+45,y),undefined);
   assert.deepEqual(pad.floating,start);
   assert.equal(send('move',1,x,y),0);
   const diagonal=c.id==='box'?6:4;
   assert.equal(send('move',1,x-60,y+60),diagonal);
   const action=c.id==='box'?16:1;
   assert.equal(tap('down',3,at(l,action)),action===16?22:5);
   assert.equal(tap('cancel',3,at(l,action)),diagonal);
   assert.equal(send('up',1,x-60,y+60),0);
   assert.equal(pad.floating,null);
   send('down',5,13,682);
   assert.equal(send('move',5,107,600),c.id==='box'?9:8);
   tap('down',6,at(l,16));
   reset(fx);
   assert.equal(pad.touches.size,0);
   assert.equal(pad.floating,null);assert.equal(pad.mask,0)
  }
 }
 // Pass the customized button masks to the actual keyboard bridge.
 const l=c.fit(1600,720,{},preset(c));
 const expected=c.id==='box'?[
  {16:'Slash',32:'Period',64:'Comma',128:'KeyP'},
  {16:'Space',32:'KeyE',64:'KeyQ'}
 ]:[{1:'ArrowUp',2:'ArrowDown',16:'Space',128:'KeyP'}];
 const bridge=await load(c.id);
 let time=0;
 for(const [seat,keys] of expected.entries()){
  const {tap}=player(l,!seat);
  for(const [key,code] of Object.entries(keys)){
   const a=at(l,+key);
   bridge.pad(seat,tap('down',1,a));
   assert.deepEqual(bridge.events.at(-1).slice(1),['keydown',code]);
   bridge.advance(time+=100);
   bridge.pad(seat,tap('up',1,a));
   assert.deepEqual(bridge.events.at(-1).slice(1),['keyup',code]);
   bridge.advance(time+=80)
  }
 }
}
for(const c of [cabinet.slime,cabinet.papa]){
 const l=c.fit(844,390,{},preset(c)),{tap,send,pad}=player(l,true);
 const {x,y}=l.stick;
 const move=(dx,dy)=>send('move',1,x+dx,y+dy);
 const press=(k,type)=>tap(type,2,at(l,k));
 tap('down',1,l.stick);
 // Diagonal running must not spend a jump or shed collected slime.
 assert.equal(move(70,-72),8);
 assert.equal(move(70,70),undefined);
 for(let i=0;i<5;i++){
  assert.equal(press(1,'down'),9);
  assert.equal(press(1,'up'),8)
 }
 assert.equal(press(2,'down'),10);
 assert.equal(press(2,'up'),8);
 if(c===cabinet.slime){
  assert.equal(at(l,2).text,'压扁');
  assert.equal(at(l,16).text,'恢复');
  assert.equal(move(0,-90),0);
  assert.equal(move(0,90),undefined);
  assert.equal(pad.dy,0);
  assert.equal(move(-50,140),4)
 }else{
  // Vertical travel still climbs ladders and picks up items. Releasing
  // a dedicated jump must clear Up even with the left thumb held high.
  assert.equal(move(7,85),2);
  assert.equal(move(-7,-85),1);
  press(1,'down');assert.equal(press(1,'up'),0);
  assert.equal(move(-8,-90),undefined);
  assert.equal(press(1,'down'),1);
  assert.equal(press(1,'up'),0);
  assert.equal(move(70,-70),8);
  assert.equal(move(0,-90),1)
 }
 tap('up',1,l.stick);assert.equal(pad.mask,0)
}
console.log('Cabinet layouts: custom sizing, both seats, switch weapons, slime growth, ladder and jump taps OK');
