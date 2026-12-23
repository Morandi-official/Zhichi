// Exercise the normal production gallery, save wrapper and gravity engine
// with touch events. Only canvas painting, image IO and the clock are mocked.
// node tests/sand-economy.mjs [directory containing levels/]
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2]||'lab/assets/sand';
const pack=i=>JSON.parse(readFileSync(join(dir,'levels',i+'.json'),'utf8'));
const all=Array.from({length:100},(_,i)=>pack(i)).flat();
assert.equal(all.length,2500);
assert.equal(all.filter(l=>l.hard).length,500);
const base=all.map(l=>l.hard?50:25);
const total=a=>a.reduce((n,x)=>n+x,0);
assert.equal(total(base),75000);
assert.equal(total(base.map((n,i)=>n*(i<2?1:i<5?2:3))),224800);
assert.equal(total(all.map(l=>l.hard?15:5)),17500);

globalThis.window=globalThis;
globalThis.location={hash:'#world'};
let frame,t=200,screen;
const noop=()=>{},texts=[],callbacks=new Map(),writes=[];
const storage=new Map([['duo_sand_save','classic'],['duo_self','profile']]);
globalThis.localStorage={
 getItem:k=>storage.get(k)??null,
 setItem(k,v){
  assert.equal(k,'duo_sand_world');
  storage.set(k,v);
  writes.push(JSON.parse(JSON.parse(v).album))
 },
 removeItem(){assert.fail('unexpected save removal')}
};
window.addEventListener=(name,fn)=>callbacks.set(name,fn);
window.dispatchEvent=e=>callbacks.get(e.type)?.(e);
window.requestAnimationFrame=fn=>frame=fn;
globalThis.Image=class {async decode(){}};
globalThis.fetch=async path=>{
 assert.match(path,/^levels\/\d+\.json$/);
 return {ok:true,json:async()=>pack(Number(path.slice(7,-5)))}
};
const ctx=new Proxy({
 createLinearGradient:()=>({addColorStop:noop}),
 createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
 fillText:s=>texts.push(String(s))
},{get:(o,k)=>o[k]??noop});
const canvas=()=>({
 dataset:{},clientWidth:750,clientHeight:1534,
 getContext:()=>ctx,getBoundingClientRect:()=>({left:0,top:0,width:750,height:1534}),
 setAttribute:noop,setPointerCapture:noop,
 addEventListener(name,fn){this[name]=fn}
});
globalThis.document={createElement:canvas,getElementById:()=>screen};
await import('../web/sand/host.js');
const {boot}=await import('../web/sand/gallery.js');
const save=()=>JSON.parse(JSON.parse(storage.get('duo_sand_world')).album);
const hits=()=>JSON.parse(screen.dataset.hits);
function tick(ms=20){
 while(ms>0){
  const dt=Math.min(50,ms);
  texts.length=0;
  frame(t+=dt);
  ms-=dt
 }
}
async function play(seed){
 window.sandDirector?.off();
 if(seed)localStorage.setItem('album',JSON.stringify(seed));
 screen=canvas();
 await boot();tick();
 assert.equal(screen.dataset.status,'play');
 writes.length=0
}
function tap(key,elapsed=20){
 const hit=hits()[key];
 assert(hit,'missing '+key+' in '+screen.dataset.panel);
 const [clientX,clientY]=hit;
 const event={isPrimary:true,pointerId:1,clientX,clientY};
 screen.pointerdown(event);screen.pointerup(event);
 tick(elapsed)
}
async function navigate(key){
 tap(key);
 await new Promise(resolve=>setImmediate(resolve));
 tick()
}
function reject(key){
 const before=save(),n=writes.length;
 tap(key);assert.deepEqual(save(),before);
 assert.equal(writes.length,n,'denied transaction wrote to storage')
}

// An ordinary first win and replay without invoking internal reward functions.
await play();
assert.equal(save().coins,240);
assert.deepEqual(save().items,[3,3,3]);
function clearTutorial(){
 for(let i=0;i<4;i++)tap('pot'+i);
 tick(16000);
 assert.equal(screen.dataset.panel,'win')
}
clearTutorial();
assert.equal(save().coins,265);
assert.equal(save().stage,2);
assert.equal(save().streak,1);
assert.equal(writes.length,1);
tick(2000);assert.equal(writes.length,1);
await navigate('album');await navigate('level1');
clearTutorial();
assert.equal(save().coins,270);assert.equal(save().streak,1);
assert.deepEqual(save().won,[1]);

// Every SKU at exact balance and at one coin short. Validate debouncing,
// displayed price, inventory limits, reload, and no side-effects on refusal.
for(const qty of [1,3])for(const [index,unit] of [80,100,190].entries()){
 const amount=qty===1?unit:unit*2.5;
 for(const balance of [amount,amount-1]){
  await play({coins:balance,items:[0,0,0]});
  tap('shop');
  if(qty===3)tap('units');
  assert(texts.includes(amount+' 金币'));
  const key='buy'+index;
  if(balance<amount){
   reject(key);
   assert(texts.some(s=>s.includes('还差 1 金币')));
   continue
  }
  tap(key);
  assert.equal(save().coins,0);
  assert.equal(save().items[index],qty);
  assert.equal(writes.length,1);
  reject(key);
  const before=save();
  await play();
  assert.deepEqual(save(),before);
  assert.equal(writes.length,0)
 }
}
await play({coins:2000,items:[0,0,99998]});
tap('shop');tap('units');reject('buy2');
tap('buy0');reject('buy0');
assert.equal(save().coins,1800);
assert.deepEqual(save().items,[3,0,99998]);
tick(500);tap('buy0');
assert.equal(save().coins,1600);
assert.deepEqual(save().items,[6,0,99998]);
assert.equal(writes.length,2);

// A second tap received before the next repaint must not purchase from
// a closed panel or use a quantity that was not displayed to the user.
for(const action of ['back','units']){
 await play({coins:2000,items:[0,0,0]});
 tap('shop');tap(action,0);
 reject('buy0');
 assert.equal(save().coins,2000);
 if(action==='units'){
  assert(texts.includes('200 金币'));
  tap('buy0');
  assert.equal(save().coins,1800);
  assert.deepEqual(save().items,[3,0,0])
 }else assert.equal(screen.dataset.panel,'')
}

// Fill the conveyor without planning ahead so the game reaches its real
// stuck state. Two extra slots are available, then one bucket can be filled.
// Exercise consecutive clicks before the old modal hit targets re-render.
function stall(){
 for(let n=0;n<700&&screen.dataset.status==='play';n++){
  const first=Object.keys(hits()).find(k=>/^pot\d+$/.test(k));
  if(first)tap(first,200);else tick(200)
 }
 assert.equal(screen.dataset.panel,'stuck');
 tick(600)
}
for(const balance of [59,159,349,350,800]){
 await play({stage:2,coins:balance,streak:3});
 let left=balance;
 for(const price of [60,100,190]){
  stall();
  const before=writes.length;
  if(left<price){
   reject('rescue');
   assert.equal(screen.dataset.panel,'stuck');
   assert(texts.some(s=>s.includes('还差 1 金币')));
   await navigate('retry');
   assert.equal(screen.dataset.status,'play');
   assert.equal(save().coins,left,'retry must be free');
   assert.equal(save().streak,0);
   break
  }
  tap('rescue',0);tap('rescue');
  left-=price;
  assert.equal(screen.dataset.status,'play');
  assert.equal(save().coins,left);
  assert.equal(writes.length,before+1,'duplicate rescue debit');
  assert.deepEqual(save().items,[3,3,3])
 }
}

// Use the regular prop UI to finish a challenge. The save containing the
// victory should always reflect the cost of the final tool.
for(const [stage,streak,replay,reward] of [
 [1,2,false,50],[5,0,false,50],[5,2,false,100],[5,5,false,150],[5,6,true,15]
]){
 await play({stage,coins:80,items:[200,0,0],streak,won:replay?[stage]:[]});
 let used=0;
 while(screen.dataset.status==='play'){
  const front=Object.keys(hits()).find(n=>/^pot\d+$/.test(n));
  assert(front);assert(++used<=200);
  tap('tool0');tap(front)
 }
 assert.equal(screen.dataset.panel,'win');
 const finished=save();
 assert.equal(finished.coins,80+reward);
 assert.equal(finished.items[0],200-used);
 assert.equal(finished.streak,streak+Number(!replay));
 assert.equal(writes.filter(s=>s.coins>80).length,1,'winning prop must persist once with reward')
}
assert.equal(storage.get('duo_self'),'profile');
assert.equal(storage.get('duo_sand_save'),'classic');
console.log('Sand economy: 2500 stages, 75000 base / 224800 streak, shop, inventory, rescues, reward persistence OK');
