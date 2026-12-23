// Exercise the production pointer bridge and touch path with a mock Ruffle
// surface. No DOM, network access or game artwork is needed for this test.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import rabbit from '../web/games/rabbit.js';
import {river} from '../web/games/flash/river.js';
import {Downlink} from '../web/games/flash/media.js';
import {reset} from '../web/games/flash/pad.js';

const events=[],pending=[];
const canvas={
 getBoundingClientRect:()=>({left:8,top:4,width:360,height:225}),
 dispatchEvent(e){
  events.push([e.type,(e.clientX-8)*2,(e.clientY-4)*2,e.buttons])
 }
};
const api={
 async load(options){
  assert.equal(options.url,'rabbit.swf');assert.equal(options.forceScale,true);
  assert.equal(options.scale,'showAll');assert.equal(options.allowScriptAccess,false)
 },
 suspend(){},resume(){}
};
const player={shadowRoot:{querySelector:s=>s==='canvas'?canvas:null},ruffle:()=>api,remove(){}};
const env={
 document:{body:{appendChild(){}}},location:{href:'https://example.invalid/flash/runtime.html'},
 fetch(){throw Error('Unexpected request')},URL,HTMLCanvasElement:class {},AudioNode:class {},
 setTimeout(fn){pending.push(fn)},clearTimeout(){},
 PointerEvent:class{constructor(type,props){this.type=type;Object.assign(this,props)}}
};
env.window=env;
vm.runInNewContext(readFileSync(new URL('../web/flash/bridge.js',import.meta.url),'utf8'),env);
env.RufflePlayer.newest=()=>({createPlayer:()=>player});
const movie=env.duoMovie;
await movie.load('rabbit');
const flush=()=>{while(pending.length)pending.shift()()};
const scene=n=>api.traceObserver('rabbit:'+n);
assert.deepEqual(rabbit.stage,[720,450]);
assert.ok(rabbit.flash&&rabbit.single&&rabbit.landscape&&!rabbit.coop);
const viewer=new Downlink({game:'rabbit'}, {});
assert.ok(viewer.validSize(720,450));
assert.ok(!viewer.validSize(550,400)&&!viewer.validSize(720,448));viewer.close();
const layouts=[
 [1560,720,{}],[1280,905,{}],[3000,2120,{left:70,top:20,bottom:65}],
 [844,390,{right:29,left:33,top:10,bottom:16}],[1280,720,{left:108,right:82,top:20,bottom:24}],
 [1280,591,{left:62,top:58,bottom:21,cutout:{left:62}}],
 [1280,591,{right:62,top:58,bottom:21,cutout:{right:62}}],
 [1200,848,{bottom:24}],[1024,768,{bottom:20}],[1024,640,{top:24,bottom:20}],
 [844,390,{top:38,left:30,bottom:16,cutout:{top:18}}],
 [800,450,{left:36,top:30,right:12,bottom:16,cutout:{left:36}}],
 [850,425,{top:0,bottom:0}],[800,400,{left:40,right:40,top:27,bottom:21}]
];
for(const [W,H,safe] of layouts){
 const l=river.fit(W,H,safe);
 const {left=0,right=0,top=0,bottom=0,cutout:cut={}}=safe;
 const {left:a=0,right:b=0,top:t=0,bottom:d=0}=cut;
 assert.ok(Math.abs(l.w/l.h-1.6)<1e-8);
 assert.ok(Math.abs(l.scale-Math.min((W-a-b)/720,(H-t-d)/450))<1e-8);
 assert.ok(l.x>=a-1e-6&&l.y>=t-1e-6&&l.x+l.w<=W-b+1e-6&&l.y+l.h<=H-d+1e-6);
 if(W===1280&&H===591)assert.ok(Math.abs(l.w-945.6)<1e-6&&l.h===591&&l.w*l.h/(W*H)>.73);
 if(W===3000)assert.ok(Math.abs(l.w-3000)<1e-6&&Math.abs(l.h-1875)<1e-6&&l.dock);
 const u=l.unit,buttons={};
 river.placeButtons({querySelector(key){return buttons[key]={style:{}}}},l);
 const rects=[{x:l.lock.x,y:l.rail,rx:l.lock.w/2,ry:31*u},{x:l.sound.x,y:l.rail,rx:32*u,ry:32*u}];
 for(const {style:css} of Object.values(buttons)){
  const rx=W*parseFloat(css.width)/200,ry=H*parseFloat(css.height)/200;
  assert.ok(Math.abs(rx-ry)<1e-6);
  const x=W*parseFloat(css.left)/100+rx,y=H*parseFloat(css.top)/100+ry;
  // Full score strip and the two moving boards stay clear of both buttons.
  assert.ok(y-ry>l.y+l.h*.075||x+rx<=l.x||x-rx>=l.x+l.w);
  assert.ok(y+ry<l.y+l.h*.4||y-ry>l.y+l.h);
  rects.push({x,y,rx,ry})
 }
 for(const [i,r] of rects.entries()){
  assert.ok(r.x-r.rx>=left-1e-6&&r.x+r.rx<=W-right+1e-6);
  assert.ok(r.y-r.ry>=top-1e-6&&r.y+r.ry<=H-bottom+1e-6);
  for(const v of rects.slice(0,i))
   assert.ok(Math.abs(v.x-r.x)>v.rx+r.rx||Math.abs(v.y-r.y)>v.ry+r.ry)
 }
 if(l.dock)assert.ok(l.rail-32*u>=l.y+l.h);
 const fx={mem:{movie,host:true,loaded:true,start:1,layout:l},solo:true};
 const send=(id,x,y,type='down')=>assert.equal(rabbit.touch({}, {id,x,y,type},fx),undefined);
 const stage=(id,x,y,type)=>send(id,l.x+l.scale*x,l.y+l.scale*y,type);
 const hold=(id,type)=>send(id,l.lock.x,l.lock.y,type);
 const rail=(id,x,type)=>send(id,l.x+l.scale*x,l.rail,type);
 for(const [n,y] of [[16,372],[23,383],[30,377]]){
  scene(n);events.length=0;
  // Drags, stray touches, and cancelled taps must never select a menu.
  stage(7,360,y);stage(7,441,y,'move');stage(7,360,y,'up');
  stage(8,351,180);stage(8,360,y,'up');
  stage(9,358,y);stage(9,358,y,'cancel');
  if(l.dock){rail(8,360);rail(8,360,'up')}flush();
  assert.equal(events.length,0);
  stage(1,336,y+8);stage(1,337,y+7,'up');flush();
  assert.deepEqual(events,[['pointermove',360,y,0],['pointerdown',360,y,1],['pointerup',360,y,0]])
 }
 events.length=0;scene(29);
 // The real SWF starts each log between 207 and 525. One pointer never
 // generates a freeze press, even if it crosses or lifts over the button.
 rail(1,235);hold(1,'move');stage(1,-800,300,'move');stage(1,-1200,300,'move');
 stage(1,255,150,'move');stage(1,0,0,'up');
 assert.deepEqual(events,[235,525,207,255].map(x=>['pointermove',x,266,0]));
 events.length=0;
 stage(1,317,100);hold(2);hold(3);hold(3,'up');
 stage(4,425,170);stage(4,460,372,'up');
 stage(1,440,230,'move');stage(1,0,0,'cancel');hold(2,'cancel');
 assert.deepEqual(events,[
  ['pointermove',317,266,0],['pointerdown',317,266,1],
  ['pointermove',440,266,1],['pointerup',440,266,0]
 ]);
 assert.equal(fx.mem.pad.mask,0);
 hold(6);movie.freeze(true);reset(fx);
 assert.deepEqual(events.at(-1),['pointerup',440,266,0]);
 movie.freeze(false);
 // A moving finger that remains down across game-over cannot restart it.
 hold(2);rail(5,330);scene(30);await Promise.resolve();
 assert.equal(events.at(-1)[0],'pointerup');
 events.length=0;stage(5,360,377,'up');hold(2,'up');flush();
 assert.equal(events.length,0);
 // A delayed click cannot cross a scene transition either.
 stage(6,360,377);stage(6,360,377,'up');scene(29);flush();
 assert.deepEqual(events,[['pointermove',360,377,0]])
}
movie.end();
console.log('Rabbit: '+layouts.length+' full-size layouts, menus, absolute aim, two-finger lock, cancellation, pause, scene changes and spectator size passed');
