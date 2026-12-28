import assert from 'node:assert/strict';
import {framing,BrowseViewport} from '../web/browse-viewport.js';

for(const [w,h] of [[2120,3000],[1080,2400],[3000,2120],[2847,2120],[1280,912],[1728,1221],[1920,1080],[2560,960]]){
 for(const [vw,vh] of [[2048,946],[844,390],[2400,1080],[3000,2120],[2120,3000],[390,844]]){
  const f=framing(w,h,vw,vh);
  const close=(a,b)=>Math.abs(a-b)<1e-5;
  assert(close(f.barY,0)||close(f.barX,0));
  assert(close(f.extraX,0)||close(f.extraY,0));
  assert(close((vw-2*f.barX)/(vh-2*f.barY),w/h));
  assert(close((vw+f.extraX)/(vh+f.extraY),w/h));
  assert(f.zoom>=1)
 }
}
assert.equal(framing(0,1,2,3),null);
globalThis.window=globalThis;
Object.assign(globalThis,{innerWidth:844,innerHeight:390,duoSafeInsets:{right:22}});
const classes=new Set(),css=new Map();
const node=()=>({classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name)},
 style:{setProperty:(name,value)=>css.set(name,value),removeProperty:k=>css.delete(k)},
 setPointerCapture(){}});
let updates=0;
const image=node(),canvas=node(),view=new BrowseViewport({phone:{view:{root:node()}},el:node(),image,canvas,
 showMeter(){},layout(){updates++}});
view.source(1280,912);
for(let i=0;i<120;i++)view.source(1280,912);
assert.equal(updates,1,'never read or mutate layout on each decoded frame');
assert(classes.has('cw-browse-side'));
assert(parseInt(css.get('--cw-room'))+28<=view.box.barX);
function tap(time,y=195){
 const d={isPrimary:true,button:0,clientX:422,clientY:y,timeStamp:time,pointerId:5};
 canvas.onpointerdown(d);canvas.onpointerup({...d,timeStamp:time+24})
}
tap(50);tap(210);
assert(view.zoomed&&!classes.has('cw-browse-side'));
const start={isPrimary:true,button:0,clientX:422,clientY:300,timeStamp:240,pointerId:5};
canvas.onpointerdown(start);canvas.onpointermove({...start,clientY:40});
assert.equal(css.get('--bt-pan'),'50% 100%');
canvas.onpointerup({...start,clientY:40,timeStamp:400});
tap(450);assert(view.zoomed);tap(600);assert(!view.zoomed);
tap(800,20);tap(930,20);assert(view.zoomed);
view.reset();assert(!view.zoomed&&!classes.has('cw-browse-side'));
view.source(1728,1221);
assert.equal(css.get('--bt-pan'),'50% 50%');
view.toggle(40,170);assert(view.zoomed);
view.source(1360,962);assert(view.zoomed); // quality step only
view.source(962,1360);assert(!view.zoomed); // host turned
view.toggle(300,150);assert(view.zoomed);
innerWidth=390;innerHeight=844;view.resize();
assert(!view.zoomed&&!classes.has('bt-fill')&&!classes.has('cw-browse-side'));
assert.equal(css.get('--bt-pan'),'50% 50%');
assert.equal(view.box.barX,0);assert(view.box.barY>0);
view.toggle();assert(view.zoomed);
view.source(1728,1221);assert(!view.zoomed);
console.log('Phone and tablet: full-height fit, edge-to-edge zoom, pan, camera margin and private reset OK');
