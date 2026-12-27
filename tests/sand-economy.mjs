// Exercise the normal production gallery, save wrapper and gravity engine
// with touch events. Only canvas painting, image IO and the clock are mocked.
// node tests/sand-economy.mjs [directory containing levels/]
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {clearCoins} from '../web/sand/prices.js';
const dir=process.argv[2]||'lab/assets/sand';
const pack=i=>JSON.parse(readFileSync(join(dir,'levels',i+'.json'),'utf8'));
// Keep one snapshot even if a concurrent build replaces lab/assets.
const packs=Array.from({length:100},(_,i)=>pack(i));
const all=packs.flat();
assert.equal(all.length,2500);
assert.equal(all.filter(l=>l.hard).length,500);
assert.equal(clearCoins,100);
assert.equal(clearCoins*all.length,250000);
// Historical fragments must never enter another engine or write Unity's
// transfer journal. A zero balance is a real save, even for an eligible user.
const host=readFileSync(new URL('../web/sand/host.js',import.meta.url),'utf8');
function recovery(hash,records,eligible=false){
 const localStorage={getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)};
 const w={localStorage,location:{hash},Duo:{oldSandWallet:()=>eligible},addEventListener(){}};
 w.window=w;runInNewContext(host,w);
 return w
}
for(const [amount,eligible] of [[5200,false],[520,true],[0,false],[0,true]]){
 const unity=JSON.stringify({album:JSON.stringify({shared:1,coins:83,items:[3,3,3],base:[52,3]})});
 const old=JSON.stringify({ext137:JSON.stringify({coin:amount,PropBucket:4,levelNum:19})});
 const records=new Map([['duo_sand_unity',unity],['duo_sand_save',old]]);
 for(const hash of ['','#unity','#world']){
  const f=recovery(hash,records,eligible);
  assert(!f.sandControl.saveError);
  assert.equal(f.sandControl.classic,undefined);
  const wallet=JSON.parse(f.localStorage.getItem('album'));
  assert.equal(wallet.coins,amount+(eligible?4680:0));
  assert.equal(wallet.items[2],7);
  assert.equal(records.get('duo_sand_unity'),unity);
  assert.equal(records.get('duo_sand_save'),old)
 }
}
const broken=new Map([['duo_sand_world','broken']]);
const blocked=recovery('#world',broken);
assert(blocked.sandControl.saveError);
blocked.localStorage.setItem('album','{}');
assert.equal(broken.get('duo_sand_world'),'broken');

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
 return {ok:true,json:async()=>packs[Number(path.slice(7,-5))]}
};
const pails=[];
let miniatures=0;
const ctx=new Proxy({
 globalAlpha:1,
 drawImage(image,x,y,w,h){
  if(image?.width===208&&image.height===232)pails.push({x:x+w/2,y:y+h/2,h,opacity:this.globalAlpha})
 },
 createRadialGradient:()=>({addColorStop:noop}),
 createLinearGradient:()=>({addColorStop:noop}),
 createImageData(w,h){
  if(w===80&&h===80)miniatures++;
  return {data:new Uint8ClampedArray(w*h*4)}
 },
 fillText:s=>texts.push(String(s))
},{get:(o,k)=>o[k]??noop});
const canvas=()=>({
 dataset:{},clientWidth:750,clientHeight:1534,
 getContext:()=>ctx,getBoundingClientRect(){return {left:0,top:0,width:this.clientWidth,height:this.clientHeight}},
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
  texts.length=pails.length=0;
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
 assert.equal(screen.dataset.panel,'home');
 writes.length=0
}
async function begin(seed){
 await play(seed);
 await navigate('continue');
 assert.equal(screen.dataset.panel,'');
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
await begin();
assert.equal(save().coins,5200);
assert.deepEqual(save().items,[3,3,3]);
function clearTutorial(){
 for(let i=0;i<4;i++)tap('pot'+i);
 assert(texts.includes('4/4')&&texts.includes('已满'));
 tick(450);
 assert.equal(pails.length,4,'one sprite per visible bucket after landing');
 const xs=pails.map(p=>p.x).sort((a,b)=>a-b);
 for(let i=1;i<xs.length;i++)assert(Math.abs(xs[i]-xs[i-1]-702*1.62/9.52)<.01);
 tick(30000);
 assert.equal(screen.dataset.panel,'win');
 // Static settlement cards repaint at most every 400 ms.
 for(let i=0;!texts.length&&i<10;i++)tick(50)
}
clearTutorial();
assert.equal(save().coins,5300);
assert(texts.some(s=>s.includes('金币 +100')));
assert.equal(save().stage,2);
assert.equal(save().streak,1);
assert.equal(writes.length,1);
tick(2000);assert.equal(writes.length,1);
await navigate('album');await navigate('level1');
clearTutorial();
assert.equal(save().coins,5400);assert.equal(save().streak,1);
assert(texts.some(s=>s.includes('重玩奖励  +100 金币')));
assert.deepEqual(save().won,[1]);
await navigate('home');
assert.equal(screen.dataset.panel,'home');
assert.equal(screen.dataset.stage,2);
assert.equal(save().streak,1);

// Every SKU at exact balance and at one coin short. Validate debouncing,
// displayed price, inventory limits, reload, and no side-effects on refusal.
for(const qty of [1,3])for(const [index,unit] of [160,200,380].entries()){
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
assert.equal(save().coins,1600);
assert.deepEqual(save().items,[3,0,99998]);
tick(500);tap('buy0');
assert.equal(save().coins,1200);
assert.deepEqual(save().items,[6,0,99998]);
assert.equal(writes.length,2);

// A second tap received before the next repaint must not purchase from
// a closed panel or use a quantity that was not displayed to the user.
for(const action of ['back','units']){
 await begin({coins:2000,items:[0,0,0]});
 tap('shop');tap(action,0);
 reject('buy0');
 assert.equal(save().coins,2000);
 if(action==='units'){
  assert(texts.includes('400 金币'));
  tap('buy0');
  assert.equal(save().coins,1600);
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
for(const balance of [119,319,699,700,800]){
 await begin({stage:2,won:[1],coins:balance,streak:3});
 let left=balance;
 for(const price of [120,200,380]){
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
// A full belt must allow a free return home, even without rescue funds.
await begin({won:[1],coins:0,streak:1});
stall();
await navigate('concede');
assert.equal(screen.dataset.panel,'concede');
await navigate('confirm');
assert.equal(screen.dataset.panel,'lost');
await navigate('home');
assert.equal(screen.dataset.panel,'home');
assert.equal(save().streak,0);
assert.equal(save().energy,5);
assert.equal(save().coins,0);
assert.deepEqual(save().won,[1]);

// Use the regular prop UI to finish a challenge. The save containing the
// victory should always reflect the cost of the final tool.
function finishWithTools(){
 let used=0;
 while(screen.dataset.status==='play'){
  const front=Object.keys(hits()).find(n=>/^pot\d+$/.test(n));
  assert(front);assert(++used<=200);
  tap('tool0');tap(front,300)
 }
 assert.equal(screen.dataset.panel,'win');
 return used
}
for(const [stage,streak,replay] of [
 [1,2,false],[5,0,false],[5,2,false],[5,5,false],[5,6,true]
]){
 await play({stage,coins:80,items:[200,0,0],streak,won:Array.from({length:stage-1+Number(replay)},(_,i)=>i+1)});
 if(replay){await navigate('album');await navigate('level'+stage)}
 else await navigate('continue');
 const used=finishWithTools();
 const finished=save();
 assert.equal(finished.coins,180);
 assert.equal(finished.items[0],200-used);
 assert.equal(finished.streak,streak+Number(!replay));
 assert.equal(writes.filter(s=>s.coins>80).length,1,'winning prop must persist once with reward')
}

// Locked album tiles must never draw a future picture or launch a level.
// Count the production miniature canvases, not just the lock captions.
const sequence=n=>Array.from({length:n},(_,i)=>i+1);
const levelsShown=()=>Object.keys(hits()).filter(k=>k.startsWith('level')).map(k=>Number(k.slice(5)));
async function album(expected,action='album'){
 const before=miniatures;
 await navigate(action);
 assert.equal(screen.dataset.panel,'album');
 assert.deepEqual(levelsShown(),expected);
 assert.equal(miniatures-before,expected.length,'rendered a locked picture');
 assert.equal(expected.length+Object.keys(hits()).filter(k=>k.startsWith('locked')).length,25)
}
await begin({won:[]});
await album([]);
assert(!hits().page1&&!hits().resume);
reject('locked1');
assert.equal(screen.dataset.panel,'album');
assert(texts.some(s=>s.includes('完成第 1 关')));
tap('back');
assert.equal(screen.dataset.stage,1);

// An older save may have skipped a level. Preserve valid later wins, wallet,
// props and receipts without exposing those pictures before filling the gap.
await begin({stage:2500,won:[1,3,5,27,2500,3,0,-1,2501,'4'],coins:713,
 items:[100,2,1],gifts:['003'],giftDevice:'a'.repeat(32)});
assert.equal(screen.dataset.stage,2);
assert.equal(save().stage,2);
assert.deepEqual(save().won,[1,3,5,27,2500]);
assert.deepEqual(save().items,[100,2,1]);
assert.deepEqual(save().gifts,['003']);
assert.equal(save().giftDevice,'a'.repeat(32));
await album([1]);
assert(!hits().page1);
reject('locked3');
assert.equal(save().coins,713);
tap('back');finishWithTools();
assert.equal(save().stage,4);
assert.equal(save().coins,813);
assert.deepEqual(save().won,[1,3,5,27,2500,2]);
await album([1,2,3]);
reject('locked5');
await play();
assert.equal(screen.dataset.panel,'home');
assert.equal(screen.dataset.stage,4);
assert.deepEqual(save().gifts,['003']);

// The chapter list and direct album share the same continuous unlock rule.
// Viewing a chapter, a locked picture or the daily store costs no energy.
await play({won:sequence(499),energy:4});
const beforeBrowse=save();
tap('tab0');
assert.equal(screen.dataset.panel,'collection');
reject('chapter2');
assert.equal(screen.dataset.panel,'collection');
await album(sequence(25),'chapter1');
tap('back');assert.equal(screen.dataset.panel,'collection');
tap('tab2');assert.equal(screen.dataset.panel,'daily');
tap('regular');assert.equal(screen.dataset.panel,'shop');
tap('back');assert.equal(screen.dataset.panel,'daily');
tap('tab1');assert.equal(screen.dataset.panel,'home');
assert.deepEqual(save(),beforeBrowse);
await play({won:sequence(500)});
tap('tab0');
await album([],'chapter2');
assert(hits().locked501&&!hits()['page-1']&&!hits().page1);
reject('locked501');
await play({won:sequence(501)});
tap('tab0');
await album([501],'chapter2');
reject('locked502');
await navigate('level501');
assert.equal(screen.dataset.stage,501);
assert.equal(screen.dataset.panel,'');

// On a shorter portrait canvas the last chapter is below the fold. Dragging
// over a collected chapter must scroll without accidentally opening it.
await play({won:sequence(2001)});
screen.clientHeight=1334;
window.dispatchEvent(new Event('resize'));tick();
tap('tab0');
assert(!hits().chapter5);
const drag={isPrimary:true,pointerId:3,clientX:375,clientY:990};
screen.pointerdown(drag);
drag.clientY=480;
screen.pointermove(drag);screen.pointerup(drag);tick();
assert.equal(screen.dataset.panel,'collection');
await album([2001],'chapter5');
assert.equal(save().energy,5);

// Page bounds follow the last collected level, including an exact page
// boundary. The +10 jump must not let a player bypass locked content.
await play({won:sequence(25)});
await album(sequence(25));
assert(!hits().page1&&!hits()['page-1']);
tap('back');assert.equal(screen.dataset.panel,'home');
await play({won:sequence(251)});
await album([251]);
assert(!hits().page1&&!hits().page10);
await album(sequence(25),'page-10');
assert(!hits()['page-1']&&!hits()['page-10']);
await album(sequence(25).map(n=>25+n),'page1');
assert(!hits().page10);
await album(sequence(25),'page-1');
await album([251],'page10');
reject('locked252');
await navigate('resume');
assert.equal(screen.dataset.stage,252);
assert.equal(screen.dataset.panel,'');

// The last locked picture becomes selectable exactly on its first win.
// Finishing the collection follows the supplied replay loop at level 11.
await play({won:sequence(2499),items:[100,0,0],coins:150});
await album(sequence(24).map(n=>2475+n));
assert(!hits().page1);reject('locked2500');
await navigate('resume');finishWithTools();
assert.equal(save().stage,11);
assert.equal(save().coins,250);
assert.deepEqual(save().won,sequence(2500));
await album(sequence(25).map(n=>2475+n));
assert(!hits().page1);
await navigate('resume');
assert.equal(screen.dataset.stage,11);

// Wall time is independent of the animation loop. Exercise offline catch-up,
// the final free tutorial and actual, repeated and cancelled energy charges.
const realTime=Date.now,period=15*60*1000;
let now=1800000000000;
Date.now=()=>now;
const home={won:[1,2,3],coins:600,items:[100,0,0]};
// The discounted shuffle should charge the wallet exactly once, even if
// two taps beat the first repaint. Its sold marker persists after reopening.
await play({...home,energy:5});
tap('tab2');
tap('deal3',0);tap('deal3');
assert.equal(save().coins,500);
assert.deepEqual(save().items,[100,1,0]);
assert.equal(save().daily.sold,8);
const sold=save();
await play();tap('tab2');
assert.deepEqual(save(),sold);
assert(!hits().deal3,'sold item should not remain interactive');
tap('reroll');
assert.equal(save().coins,460);
assert.equal(save().daily.sold,0);
assert(hits().deal3);
assert.equal(save().energy,5);

// A returning profile opens on the map, and settings persist independently of
// starting a round. Cancelling a concession resumes the very same board.
await play({...home,streak:3,energy:5});
assert.equal(save().sound,true);
tap('settings');
assert.equal(screen.dataset.panel,'settings');
assert(!hits().concede);
tap('guide');assert.equal(screen.dataset.panel,'guide');
tap('back');assert.equal(screen.dataset.panel,'settings');
tap('music');tap('vibrate');tap('sound');tap('back');
assert.equal(save().sound,false);
assert.equal(screen.dataset.panel,'home');
await play();
assert.equal(save().sound,false);
assert.equal(save().music,false);
assert.equal(save().vibrate,false);
assert.equal(save().energy,5);
await navigate('continue');
assert.equal(save().energy,4);
tap('pot0');tap('settings');
assert.equal(screen.dataset.panel,'settings');
tap('sound');assert.equal(save().sound,true);
const beforeConcede=save();
tap('concede');assert.equal(screen.dataset.panel,'concede');
tick(30000);
tap('back');assert.equal(screen.dataset.panel,'settings');
tap('back');assert.equal(screen.dataset.panel,'');
assert(hits().belt1,'leaving settings should resume the paused round');
assert.deepEqual(save(),beforeConcede);
tap('settings');tap('concede');await navigate('confirm');
assert.equal(screen.dataset.panel,'lost');
assert.deepEqual(save(),{...beforeConcede,streak:0});
await navigate('home');
assert.equal(screen.dataset.panel,'home');
assert.equal(screen.dataset.stage,4);
assert.deepEqual(save(),{...beforeConcede,streak:0});
await navigate('continue');
assert.equal(screen.dataset.panel,'');
assert(!hits().belt1);
assert.equal(save().energy,3);
assert.equal(save().refillAt,now+period);

// Surrendering a replay preserves the main route and its streak. With the
// last heart spent, retry offers energy but cannot block the Home button.
await play({...home,streak:3,energy:1});
tap('tab0');
await navigate('chapter1');await navigate('level1');
assert.equal(screen.dataset.stage,1);
assert.equal(save().energy,0);
tap('settings');tap('concede');tap('confirm',0);tap('confirm');
assert.equal(screen.dataset.panel,'lost');
await navigate('retry');
assert.equal(screen.dataset.panel,'energy');
tap('back');assert.equal(screen.dataset.panel,'lost');
await navigate('home');
assert.equal(screen.dataset.panel,'home');
assert.equal(screen.dataset.stage,4);
assert.equal(save().streak,3);
assert.equal(save().energy,0);

await play({...home,energy:1,refillAt:now-2*period});
assert.equal(save().energy,4);
assert.equal(save().refillAt,now+period);
await play({...home,energy:1,refillAt:now-9*period});
assert.equal(save().energy,5);
assert.equal(save().refillAt,0);
await begin({won:[1],energy:0,items:[100,0,0]});
assert.equal(screen.dataset.panel,'');
finishWithTools();
assert.equal(save().stage,3);assert.equal(save().energy,0);
await navigate('next');
assert.equal(screen.dataset.panel,'energy');
assert.equal(save().energy,0);
await play({...home,energy:0,refillAt:now+1});
await navigate('continue');
assert.equal(screen.dataset.panel,'energy');
assert.equal(writes.length,0);
now++;
tap('back');await navigate('continue');
assert.equal(screen.dataset.panel,'');
assert.equal(save().energy,0);
assert.equal(save().refillAt,now+period);
finishWithTools();
assert.equal(save().energy,1);
assert.equal(save().refillAt,now+period);
await play({...home,energy:5});
assert.equal(save().energy,5);
await navigate('continue');
assert.equal(save().energy,4);
assert.equal(save().refillAt,now+period);
await navigate('retry');
assert.equal(writes.length,1,'untouched retry is free');
tap('pot0');tap('retry');reject('back');
assert.equal(save().energy,4);
tap('retry');await navigate('confirm');
assert.equal(save().energy,3);
finishWithTools();
assert.equal(save().energy,4);
assert.equal(save().coins,700);
const afterWin=save();
tick(1000);assert.deepEqual(save(),afterWin);

// Energy shop units, exact prices, insufficient funds, timer extension,
// expiration, and a second touch before the first purchase has repainted.
for(const [duration,price] of [[0,240],[10,160],[20,280],[30,400]]){
 const key='energy'+duration;
 await play({...home,energy:1,coins:price-1});
 tap('energy');reject(key);
 assert(texts.some(s=>s.includes('还差 1 金币')));
 await play({...home,energy:1,coins:price});
 tap('energy');tap(key,0);tap(key);
 assert.equal(screen.dataset.panel,'home');
 assert.equal(writes.length,1);
 assert.equal(save().coins,0);
 assert.equal(save().energy,duration?1:5);
 assert.equal(save().unlimited,duration?now+duration*60000:0);
 await play();
 assert.equal(save().unlimited,duration?now+duration*60000:0)
}
await play({...home,energy:5});
tap('shop');tap('energy');reject('energy0');
assert(texts.includes('体力已满'));
tap('back');assert.equal(screen.dataset.panel,'shop');
await play({...home,energy:0,unlimited:now+60000});
tap('energy');tap('energy10',0);tap('energy10');
assert.equal(save().coins,440);
assert.equal(writes.length,1);
assert.equal(save().unlimited,now+11*60000);
await navigate('continue');finishWithTools();
assert.equal(save().energy,0,'unlimited runs must not mint energy');
now+=11*60000;
await navigate('next');
assert.equal(screen.dataset.panel,'energy');
Date.now=realTime;

// Match what the player sees to what taps actually select. Ordinary
// second-row buckets wait, while winged buckets launch from a deeper row.
function sprite(key){
 const [x,y]=hits()[key];
 const p=pails.find(p=>Math.abs(p.x-x)<.01&&Math.abs(p.y-y)<.01);
 assert(p,'no bucket drawn at '+key);
 return p
}
await begin({won:[1]});
assert.equal(sprite('pot0').opacity,1);
assert(sprite('queued5').opacity<1&&sprite('queued5').h<sprite('pot0').h);
reject('queued5');
assert(texts.some(s=>s.includes('最前面')));
assert(!hits().belt5);
tap('tool0');assert.equal(sprite('queued5').opacity,1);
tap('queued5');
assert.equal(save().items[0],2);
assert(!hits().queued5&&hits().pot0);
await begin({won:[1]});
tap('pot0');tap('pot0');
assert(hits().belt1&&!hits().belt5,'moving next bucket should not launch accidentally');
tick(300);tap('pot0');
assert(hits().belt5);
// A lock can be in the front row but must remain dim until the key
// leaves a different lane. A linked pair and a giant each occupy two places.
await play({won:sequence(5)});
await navigate('continue');
tap('pot0',300);assert(sprite('pot0').opacity<1);
reject('pot0');assert(texts.some(s=>s.includes('先送出带钥匙')));
tap('pot2',300);tap('pot2',300);
assert.equal(sprite('pot0').opacity,1);
tap('pot0');assert(hits().belt5);
await play({won:sequence(25)});
await navigate('continue');tap('pot0');
assert(hits().belt1&&hits().belt2);
await play({won:sequence(2002)});
await navigate('continue');
assert(hits().pot0&&!hits().pot1&&sprite('pot0').h>1.8*sprite('pot2').h);
tap('pot0');assert(hits().belt1&&hits().pot0&&hits().pot1);
assert(texts.includes('2/6')&&!texts.includes('已满'));
await play({won:sequence(2200)});
await navigate('continue');
assert(sprite('queued5').opacity<1);
assert.equal(sprite('queued9').opacity,1);
tap('queued9');
assert(hits().belt9&&!hits().queued9&&hits().pot0&&hits().queued5);
assert.deepEqual(save().items,[3,3,3]);
assert.equal(storage.get('duo_self'),'profile');
assert.equal(storage.get('duo_sand_save'),'classic');
const mail={id:'07'.repeat(16),coins:999,items:[1,2,3],tickets:0,target:'recovery'};
await play({won:[1,2,9],items:[0,5,3],coins:75});
window.sandControl.ready=true;
window.sandControl.hold(true);
assert(!window.sandControl.grant(mail));
window.sandControl.hold(false);
assert(!window.sandControl.grant({...mail,tickets:2}));
assert(window.sandControl.grant(mail));
assert.equal(save().coins,1074);
assert.deepEqual(save().items,[1,7,6]);
assert.deepEqual(save().won,[1,2,9]);
await play();
assert(window.sandControl.grant(mail));
assert.deepEqual(save().mail,[mail.id]);
assert.equal(save().coins,1074);
assert.deepEqual(save().items,[1,7,6]);
console.log('Sand economy: 5200 starter, flat 100 per clear, 2500 stages, legacy balance import, home, chapters, settings, concede, shop, inventory, rescues, reward persistence, album, energy and selection OK');
