// Exercise an actual held touch from both devices. Only the source of
// the movie status messages is simulated. The movie sees key events.
import assert from 'node:assert/strict';
import {load} from './bridge-fixture.mjs';
import {layout} from '../web/games/flash/pad.js';
import {cabinet} from '../web/games/flash/cabinet.js';
import {touch} from '../web/games/flash/screen.js';

for(const kind of [1,2]){
 const movie=await load('blade');
 const seats=[0,1].map(i=>{
  const l=layout('blade',844,390),b=l.action[2];
  const fx={mem:{layout:l,movie:i?null:movie,host:!i,start:1,statue:kind,downlink:i?{decoder:true}:null}};
  movie.trace('unstatuefyness '+(i+1)+' '+kind);
  assert.equal(movie.statue(i),kind);
  return (type)=>{
   fx.mem.statue=movie.statue(i);
   const msg=touch('blade',{}, {id:1,type,x:b.x*l.unit,y:b.y*l.unit},fx);
   if(msg){
    assert.equal(i,1);assert([384,256].includes(msg.k));
    movie.pad(1,msg.k&191);
   }
  }
 });
 for(const e of seats)e('down');
 movie.advance(300);
 movie.pad(1,128); // network refresh must not restart the alternation
 movie.advance(660);
 for(const [i,codes] of [['0',['ArrowLeft','ArrowRight']],['1',['KeyA','KeyD']]]){
  assert.deepEqual(movie.events.filter(([,k,c])=>codes.includes(c)&&k==='keydown').map(e=>e[2]),Array(4).fill(codes).flat());
  movie.trace('unstatuefyness '+(+i+1)+' 0')
 }
 movie.advance(674);
 movie.pad(1,128);movie.advance(1160);
 for(const e of seats){e('move');e('up')}
 movie.advance(1500);
 assert.equal(movie.events.length,32);
 assert.equal(movie.events.filter(e=>e[1]==='keyup').length,16);
 assert.equal(movie.statue(0)+movie.statue(1),0);
 movie.trace('unstatuefyness 1 1');movie.pad(0,128);movie.advance(1600);movie.freeze(true);
 const n=movie.events.length;movie.advance(2010);assert.equal(n,movie.events.length);
 assert.equal(movie.events.at(-1)[1],'keyup');
 movie.freeze(false);movie.clearStatues();
 assert.equal(movie.statue(0),0)
}
{
 const m=await load('ice');
 for(const s of ['hint1','hint2','hint3','hint4','help','paused','failed','complete','1p_win','2p_win','draw']){
  m.trace('popupType '+s);
  assert.equal(m.popup(),s);
  m.trace('popupType unrelated');assert.equal(m.popup(),s);
  m.trace('popupType close');assert.equal(m.popup(),'')
 }
 m.pad(0,16);m.pad(1,16);m.advance(90);m.pad(0,0);m.pad(1,0);
 assert.deepEqual(m.events.map(e=>e[2]),['Space','KeyF','Space','KeyF'])
}
{
 const m=await load('box');
 m.pad(1,16);m.advance(12);m.rawKey('Space',true);
 m.advance(140);m.rawKey('Space',false);assert.equal(m.events.length,1);
 m.pad(1,0);assert.deepEqual(m.events.at(-1),[140,'keyup','Space']);
 m.rawKey('Slash',true);m.pad(0,16);m.advance(260);
 m.pad(0,0);assert.equal(m.events.length,3);
 m.rawKey('Slash',false);assert.deepEqual(m.events.at(-1),[260,'keyup','Slash'])
}
// Both seats must survive a tap between two 25 Hz polls. Reversals
// and cancellation on interruptions stay immediate.
{
 const m=await load('box');
 m.pad(0,4);m.pad(1,8);m.advance(6);m.pad(0,0);m.pad(1,0);
 m.advance(40);
 assert.deepEqual(m.events,[[0,'keydown','ArrowLeft'],[0,'keydown','KeyD']]);
 m.advance(42);assert.deepEqual(m.events.slice(-2),[[42,'keyup','ArrowLeft'],[42,'keyup','KeyD']]);
 m.pad(1,4);m.advance(48);m.pad(1,8);m.advance(55);m.pad(1,0,true);
 assert.deepEqual(m.events.slice(-4),[[42,'keydown','KeyA'],[48,'keyup','KeyA'],[48,'keydown','KeyD'],[55,'keyup','KeyD']])
}
// Boxhead practice may still be a two-character match inside the SWF.
// Hold the stick while pressing each face and check the player's entire
// set of key events, including releases and guest packets with decoder bit.
for(const solo of [true,false]){
 const m=await load('box',solo);
 const seats=(solo?[true]:[true,false]).map(host=>{
  const l=cabinet.box.fit(844,390,{});
  const fx={solo,net:{game:'box'},mem:{layout:l,host,start:1,movie:host?m:null,downlink:host?null:{decoder:true}}};
  return (type,k)=>{
   const b=k?l.buttons.find(b=>b.k===k):l.stick;
   const msg=touch('box',{}, {id:k+1,type,x:b.x*l.unit,y:(b.y+(k?0:.8*b.r))*l.unit},fx);
   if(host)assert.equal(msg,undefined);
   else{
    assert(msg.k&256);
    m.pad(1,msg.k&127)
   }
  }
 });
 const log=[];
 let now=0;
 for(const k of [16,32,64]){
  const keys={0:['ArrowDown','KeyS'],16:['Slash','Space'],32:['Period','KeyE'],64:['Comma','KeyQ']};
  for(const type of ['down','up']){
   for(const bit of (type==='down'?[0,k]:[k,0]))for(const [side,press] of seats.entries()){
    press(type,bit);log.push([now,'key'+type,keys[bit][side]])
   }
   m.advance(now+=100)
  }
 }
 assert.deepEqual(m.events,log)
}
{
 const m=await load('box');
 // Actual CInput order. KEY_PAUSE ends a table. A subsequent single-map
 // trace means that Space is a second fire button for player one.
 const names=['UP','DOWN','LEFT','RIGHT','FIRE','NEXT_WEAPON','PREV_WEAPON'];
 const defaults=[38,40,37,39,191,190,188,87,83,65,68,32,69,81];
 const report=(keys,single=false)=>{
  keys.forEach((n,i)=>m.trace('KEY_'+names[i%7]+(i<7?'':'2')+'P'+n));
  m.trace('KEY_PAUSEP80');
  if(single)m.trace('box:1p')
 };
 m.pad(1,17);m.advance(4);m.pad(1,0); // two delayed keyups
 report(defaults,true);
 assert.equal(m.events.length,2); // no reentry into AVM1
 await Promise.resolve();
 assert.deepEqual(m.events.splice(0),[[0,'keydown','KeyW'],[0,'keydown','Space'],[4,'keyup','KeyW'],[4,'keyup','Space']]);
 m.pad(1,127);m.advance(90);m.pad(1,0);
 assert.deepEqual(m.events,[]);
 m.pad(0,16);m.advance(170);m.pad(0,0);
 assert.deepEqual(m.events.splice(0),[[90,'keydown','Slash'],[170,'keyup','Slash']]);
 // Ignore incomplete registrations, illegal codes and duplicate bindings.
 const invalid=[999,40,80].map(n=>[n,...defaults.slice(1)]);
 for(const keys of [defaults.slice(0,13),...invalid]){
  report(keys);await Promise.resolve();
  m.pad(1,16);m.pad(1,0);
  assert.deepEqual(m.events,[])
 }
 const saved=[73,75,74,76,32,97,98,87,83,65,68,191,69,81];
 report(saved);
 assert.equal(m.hostKey('Slash'),'Slash');
 await Promise.resolve();
 assert.equal(m.hostKey('Slash'),'Space');
 assert.equal(m.hostKey('Period'),'Numpad1');
 assert.equal(m.hostKey('ArrowUp'),'KeyI');
 assert.equal(m.hostKey('KeyD'),null);
 assert.equal(m.hostKey('Digit1'),'Digit1');
 m.pad(0,49);m.pad(1,49);m.advance(270);m.pad(0,0);m.pad(1,0);
 const expected=['KeyI','Space','Numpad1','KeyW','Slash','KeyE'];
 assert.deepEqual(m.events,[...expected.map(code=>[170,'keydown',code]),...expected.map(code=>[270,'keyup',code])]);
 report(defaults);await Promise.resolve();
 assert.equal(m.hostKey('Slash'),'Slash');
 assert.equal(m.hostKey('Space'),null)
}
for(const id of ['papa','slime']){
 const m=await load(id);
 m.pad(0,1);m.advance(10);m.pad(0,0);
 m.advance(21);m.pad(0,1);m.advance(70);m.pad(0,0);m.advance(180);
 assert.deepEqual(m.events.map(e=>e[1]),['keydown','keyup','keydown','keyup'])
}
console.log('Flash special input: statues, cancellation, popups, Boxhead seats and saved keys, quick jumps OK');
