// Boundary cases for WebGL event timing against the current real
// bridge. This isolates the coalescing gate, not the renderer or encoder.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const code=fs.readFileSync(process.argv[2]||'web/flash/bridge.js','utf8');
async function boot(id){
 let t=0,delivered=0;
 class HTMLCanvasElement{getContext(){return gl}}
 const canvas=new HTMLCanvasElement(),gl={canvas,texSubImage2D(){},flush(){}};
 const api={load:async()=>canvas.getContext('webgl2')};
 const player={shadowRoot:{querySelector:()=>canvas},ruffle:()=>api};
 const w={performance:{now:()=>t},AudioNode:class{},URL,HTMLCanvasElement,fetch(){throw Error('offline')},
  location:{href:'https://appassets.androidplatform.net/ui/flash/'},document:{body:{appendChild(){}}}};
 w.window=w;vm.runInNewContext(code,w);
 w.RufflePlayer.newest=()=>({createPlayer:()=>player});
 assert.equal(await w.duoMovie.load(id,null,source=>{assert.equal(source,canvas);delivered++}),true);
 return async(timestamp,board,n=3)=>{
  t=timestamp;const prior=delivered;
  if(board)gl.texSubImage2D(0,0,0,0,640,480);
  else gl.texSubImage2D(0,0,0,0,35,45);
  for(let i=0;i<n;i++)gl.flush();
  await Promise.resolve();
  return delivered-prior;
 };
}
const check=await boot('box');
for(const [t,board,expected] of [[0,false,1],[16,false,1],[33,true,1],[49,false,0],[60,true,1],[114,false,0],[115,false,1],[116,false,1],[117,true,1]])assert.equal(await check(t,board),expected);
const ice=await boot('ice');
assert.equal(await ice(0,true),1);assert.equal(await ice(16,false),1);
const action=await boot('box');
for(let i=0;i<200;i++)assert.equal(await action(i*20,i%2===0),1-i%2);
console.log('Box: 100/100 battlefield updates, no immediate repeats, menu fallback OK');
