// Exercise the production faders with the WebView storage and native percentage
// boundary stubbed. No game, player or microphone is started.
import assert from 'node:assert/strict';
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
let visit=0;
async function start(saved={}){
 const entries=new Map(Object.entries(saved).map(([k,n])=>['duo_level-'+k,JSON.stringify(n)]));
 const writes=[],native=[],levels=[];
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>entries.get(k)??null,
  setItem(k,v){entries.set(k,v);writes.push([k,v])}
 }});
 const slider={dataset:{level:'game'},nextElementSibling:{},previousElementSibling:{},
  setAttribute(k,v){this[k]=v},get valueAsNumber(){return +this.value}};
 let input;
 globalThis.document={
  querySelectorAll:q=>q.includes('[data-level="'+slider.dataset.level+'"]')?[slider]:[],
  addEventListener(type,handler){if(type==='input')input=handler}
 };
 const f=await import('../web/calls/volume.js?visit='+visit++);
 const key=f.listenLevels((k,v)=>{
  levels.push([k,v]);
  if(k==='video')native.push(Math.round(v*100))
 });
 native.push(Math.round(f.volume('video')*100));
 function set(k,n){input({target:{dataset:{level:k},valueAsNumber:n}})}
 return {...f,key,set,native,writes,slider,levels}
}
{
 const {volume,mediaLabel,key,set,native,writes,slider,levels}=await start();
 assert.deepEqual(['game','video','call'].map(volume),[1,1,1]);
 for(const [xt,n] of [[false,100],[true,100],[true,100],[false,100]]){
  mediaLabel(true,xt);
  assert.equal(+slider.value,n);
  assert.equal(slider['aria-label'],'视频音量');
  assert.equal(native.at(-1),n);
  assert.equal(slider.nextElementSibling.textContent,n+'%');
  mediaLabel(false,xt);
  assert.equal(+slider.value,100);
  assert.equal(slider.dataset.level,'game')
 }
 assert.deepEqual(native,[100]);
 assert.equal(writes.length,0);
 mediaLabel(true,true);
 assert.equal(key(-5),95);
 set('call',35);assert.equal(volume('call'),.35);
 assert.equal(native.at(-1),95);
 mediaLabel(false,true);key(-5);assert.equal(volume('game'),.95);
 mediaLabel(true,false);assert.equal(+slider.value,95);
 assert.equal(key(0),0);
 mediaLabel(true,true);assert.equal(+slider.value,0);
 assert.equal(key(0),95);
 assert.deepEqual(levels.at(-1),['video',.95])
}
for(const n of [0,1,21,65,74,99,100]){
 const {mediaLabel,volume,set,slider,native,writes}=await start({game:7,video:n,call:0});
 for(const xt of [false,true,false]){
  mediaLabel(true,xt);
  assert.equal(+slider.value,n);
  assert.equal(volume('video'),n/100);
  assert.equal(volume('call'),0);
  mediaLabel(false,xt);
  assert.equal(+slider.value,7)
 }
 assert.deepEqual(native,[n]);assert.deepEqual(writes,[]);
 mediaLabel(true,false);set('video',56);
 mediaLabel(false);mediaLabel(true,true);
 assert.equal(+slider.value,56);
 assert.deepEqual(writes,[['duo_level-video','56']])
}
{
 const {mediaLabel,key}=await start({video:0});
 mediaLabel(true,true);
 assert.equal(key(0),65,'unmute after an upgrade retains the prior fallback')
}
for(const k of ['call','game','video']){
 const {outputLevel,set,volume}=await start();
 let prev=-1;
 for(let i=0;i<=100;i++){
  set(k,i);
  const x=i/100,amp=outputLevel(k);
  assert(amp>prev&&amp>=0&&amp<=1);
  assert.equal(amp,x<.5?x*(2*x)*(2-2*x):x);
  assert.equal(volume(k),x);
  prev=amp
 }
}
console.log('BT and XT defaults, saved mute, persisted faders, player changes and local key routing passed');
