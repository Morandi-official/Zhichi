// Offline clock, real Blade pad, bridge, host input handler and relay guards.
// No player files, camera, network or device needed.
import assert from 'node:assert/strict';
import {load} from './bridge-fixture.mjs';
import {layout} from '../web/games/flash/pad.js';
import {draw,touch} from '../web/games/flash/screen.js';
import {Link} from '../web/relay.js';

let clock=10000;
Object.defineProperty(globalThis,'performance',{value:{now:()=>clock}});
const link=()=>Object.assign(Object.create(Link.prototype),{
 ev:{gameStream:()=>true},match:true,history:[40,40,40,40,40,40,40],
 lanes:{G:{live:true,busy:false,pending:0}},trimUntil:0,floor:40,
 scope:{game:'blade',paired:true,seat:1,host:0,phase:'play',round:1},
 padSeq:0,ws:{readyState:1,bufferedAmount:0,send(){}}
});
{
 const conn=link();
 const input=(q,a)=>conn.send('i',{round:1,q,a});
 assert(input(1,{k:260,paint:1}));
 conn.ws.bufferedAmount=196609;
 assert(!input(2,{k:256,paint:2}));
 assert(!input(2,{k:256,paint:1,text:'not a pad'}));
 assert(!input(2,{k:260,paint:1}));
 assert(input(2,{k:256,paint:1,slow:1}),'a diagnostic tag must not block a finger-up');
 assert(!conn.padHeld);assert(!input(3,{k:256,paint:1}));
}
{
 const conn=link();
 conn.observe(132);assert(!conn.pressured,'one delayed control ping on a healthy game lane');
 conn.observe(40);conn.observe(133);assert(!conn.pressured);
 conn.observe(92);assert(conn.pressured,'two late readings must back off');
 clock+=8000;assert(!conn.pressured);
 for(const mode of ['no lane','picture backlog','control backlog','major spike']){
  const n=link();
  if(mode==='no lane')n.lanes={};
  if(mode==='picture backlog')n.lanes.G.pending=30000;
  if(mode==='control backlog')n.ws.bufferedAmount=10000;
  n.observe(mode==='major spike'?280:132);
  assert(n.pressured,mode);
 }
}
for(const side of [0,1]){
 for(const interval of [75,85,90]){
  const m=await load('blade');
  for(let i=0;i<12;i++){
   m.advance(i*interval);m.pad(side,48);
   m.advance(i*interval+25);m.pad(side,0)
  }
  m.advance(2200);
  const keys=side?['KeyG','KeyH']:['Comma','Period'];
  for(const code of keys){
   const events=m.events.filter(x=>x[2]===code);
   assert.equal(events.length,24);
   for(let i=0;i<12;i++){
    assert.deepEqual(events[2*i],[i*interval,'keydown',code]);
    assert.equal(events[2*i+1][1],'keyup');
    assert(events[2*i+1][0]-events[2*i][0]>1000/30)
   }
  }
 }
 const burst=await load('blade');
 for(let i=0;i<40;i++){burst.pad(side,16);burst.pad(side,0)}
 burst.advance(500);
 assert(burst.events.length<=6,'do not replay a large backlog');
 assert.equal(burst.events.at(-1)[1],'keyup');
 burst.events.forEach((e,i)=>assert.equal(e[1],i%2?'keyup':'keydown'));
}
{
 const l=layout('blade',844,390),b=l.action[0];
 const guest={net:{game:'blade',perf:{}},mem:{layout:l,host:false,start:1,downlink:{decoder:true}}};
 const tap=type=>touch('blade',{}, {id:1,type,x:b.x*l.unit,y:b.y*l.unit},guest);
 assert.deepEqual(tap('down'),{k:272,paint:1});
 assert.deepEqual(tap('up'),{k:256},'release cannot hide a press in the same tick');
 guest.net.perf=null;
 assert.deepEqual(tap('down'),{k:272});assert.deepEqual(tap('up'),{k:256})
}
{
 globalThis.window={addEventListener(){},removeEventListener(){}};
 globalThis.document={createElement:()=>({setAttribute(){},style:{}}),body:{appendChild(){}}};
 const mem={geom:{W:1280,H:720},layout:{panel:{paint(){},controls(){}}}};
 const fx={net:{game:'blade',prefs:{},act(){}},mem,running:true,seat:0,rtt:.04};
 const c={canvas:{width:1280,height:720},save(){},restore(){},measureText(){return {width:1}},fillRect(){},fillText(){}};
 draw('blade',c,{host:0},fx);
 const movie=mem.movie=await load('blade'),tags=[];
 mem.loaded=true;
 mem.up.markInput=q=>tags.push([q,movie.events.at(-1)]);
 mem.netInput({k:16,q:1});
 movie.advance(8);mem.netInput({k:0});
 movie.advance(12);mem.netInput({k:16,q:3});
 movie.advance(15);mem.netInput({k:0,q:4}); // older guest tagged the release
 assert.deepEqual(tags,[[1,[0,'keydown','KeyG']]]);
 movie.advance(74);
 assert.deepEqual(tags[1],[3,[72,'keydown','KeyG']]);
 movie.advance(140);assert.equal(tags.length,2);
 movie.trace('unstatuefyness 2 1');mem.netInput({k:128,q:5});
 assert.equal(tags.length,2,'rescue must wait for the first actual alternating key');
 movie.advance(600);assert.equal(tags.length,3);
 assert.deepEqual(tags[2],[5,[140,'keydown','KeyA']]);
 movie.trace('unstatuefyness 2 0');movie.advance(605);
 mem.netInput({k:48,q:6});assert.equal(tags.length,4,'combo counted once');
 mem.netInput({k:0});mem.netInput({k:48,q:7});
 mem.freeze(true);movie.advance(1000);
 assert.equal(tags.length,4,'paused queues must not publish receipts');
 mem.up.close();mem.keyboard.dispose()
}
console.log('Blade: input priority, relay pressure, two seats, bursts, real dispatch receipts and rescue passed');
