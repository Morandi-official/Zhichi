// Exercise an actual held touch from both devices. Only the source of
// the two AVM2 status messages is simulated. The movie sees key events.
import assert from 'node:assert/strict';
import {load} from './bridge-fixture.mjs';
import {layout} from '../web/games/flash/pad.js';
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
for(const id of ['papa','slime']){
 const m=await load(id);
 m.pad(0,1);m.advance(10);m.pad(0,0);
 m.advance(21);m.pad(0,1);m.advance(70);m.pad(0,0);m.advance(180);
 assert.deepEqual(m.events.map(e=>e[1]),['keydown','keyup','keydown','keyup'])
}
console.log('Flash special input: both statues, cancellation, popup states, key ownership and quick jumps OK');
