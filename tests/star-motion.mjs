// Exercise the real requestAnimationFrame budget, with reproducible synthetic
// timestamps instead of a machine-specific GPU or a network connection.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const file=new URL('../web/christmas/main.js',import.meta.url);
const src=readFileSync(file,'utf8');
const state={W:540,H:1200,D:1,front:{},stage:{},min:Math.min,sqrt:Math.sqrt,
 clamp:(x,l,r)=>Math.max(l,Math.min(x,r))};
const check=runInNewContext(src.slice(src.indexOf('let lastStamp'),src.indexOf('function tick(ms)'))+`
 motionResolution();
 (ms)=>{
  const draw=motionReady(ms);
  if(draw&&light===2)coolFrame=ms+105;
  return {draw,light}
 }`,state);
let t=0;
const frame=gap=>check(t+=gap);
for(let i=0;i<900;i++)assert.equal(frame(16).light,0);
assert.equal(frame(480).light,0,'one slow frame is not sustained pressure');
for(let i=0;i<20;i++)assert.equal(frame(33).light,0);
for(let i=0;i<3;i++)assert.equal(frame(165).light,0);
assert.equal(frame(165).light,2);
assert(state.stage.width*state.stage.height<146000);
assert.equal(frame(33).draw,false);
assert.equal(frame(85).draw,true);
for(let i=0;i<80;i++)assert.equal(frame(90).light,2);
for(let i=0;i<260;i++)frame(16);
assert.equal(frame(16).light,1,'recover after healthy animation callbacks');
for(let i=0;i<260;i++)frame(16);
assert.equal(frame(16).light,0);
assert.equal(state.stage.width,540);
assert.equal(state.front.height,1200);
assert.equal(frame(320).light,0);
assert.equal(frame(300).light,2);
console.log('PASS motion pressure, fast path, pacing, recovery and full resolution');
