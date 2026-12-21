import assert from 'node:assert/strict';
import {bindKeyboard,keyboardHelp,mergeKeys} from '../web/games/flash/keyboard.js';
import {load} from './bridge-fixture.mjs';

// A tiny event target lets us exercise the top page, movie frame and
// synthetic events separately, including physical keyup arriving in the frame.
function surface(){
 const listeners=new Map();
 return {
  addEventListener(type,fn,capture=false){
   const list=listeners.get(type)||[];
   list.push({fn,capture});listeners.set(type,list)
  },
  removeEventListener(type,fn,capture=false){
   listeners.set(type,(listeners.get(type)||[]).filter(x=>x.fn!==fn||x.capture!==capture))
  },
  count(){return [...listeners.values()].flat().length},
  event(type,fields={}){
   const e={type,currentTarget:this,target:this,isTrusted:true,...fields,
    preventDefault(){this.defaultPrevented=true},stopImmediatePropagation(){this.stopped=true}};
   for(const {fn} of listeners.get(type)||[]){fn(e);if(e.stopped)break}
   return !!e.defaultPrevented
  },
  down(code,fields){return this.event('keydown',{code,...fields})},
  up(code,fields){return this.event('keyup',{code,...fields})}
 }
}
function setup(id,host=true,callback){
 const target=surface(),child=surface(),events=[];
 target.document=surface();child.document=surface();
 let enabled=true;
 const keyboard=bindKeyboard(id,{target,host,enabled:()=>enabled,send(mask,cancel){
  events.push([mask,cancel]);callback?.(mask,cancel,target,child)
 }});
 keyboard.attach(child);
 return {keyboard,target,child,events,enable:on=>enabled=on}
}
for(const [id,defs] of Object.entries({
 blade:{Comma:16,KeyG:16,KeyJ:16,Period:32,KeyH:32,KeyK:32,KeyL:48},
 ice:{Space:16,Enter:16,NumpadEnter:16,KeyF:16,KeyJ:16},
 box:{Space:16,Slash:16,KeyJ:16,Period:32,KeyE:32,KeyQ:64,Comma:64},
 papa:{Space:16,KeyJ:16,KeyK:1},slime:{Space:16,KeyJ:1,KeyK:2}
})){
 assert(keyboardHelp(id).join('').includes('WASD'));
 for(const host of [true,false]){
  const {target,keyboard,events}=setup(id,host);
  const moves={ArrowUp:1,ArrowDown:2,ArrowRight:8,ArrowLeft:4,KeyW:1,KeyS:2,KeyD:8,KeyA:4};
  const pause=host?(['blade','ice'].includes(id)?64:128):0;
  const map={...moves,...defs,KeyP:pause,Pause:pause};
  if(id==='blade')map.Space=host?64:32;
  for(const [code,val] of Object.entries(map)){
   const expected=!host&&['papa','slime'].includes(id)?0:val;
   assert.equal(target.down(code),!!expected,id+' '+code);
   assert.equal(keyboard.mask,expected);
   assert.equal(target.up(code),!!expected);
   assert.equal(keyboard.mask,0)
  }
  if(!host)assert(events.every(([n])=>n<=(id==='box'?127:63)));
  keyboard.dispose()
 }
}
{
 const {target:w,keyboard:k,events,child}=setup('blade');
 w.down('ArrowLeft');w.down('KeyA');w.down('KeyD');w.down('ArrowUp');w.down('Comma');
 w.down('Period');w.down('KeyL');w.up('Period');w.up('Comma');
 assert.equal(k.mask,57);
 w.down('KeyA',{repeat:true});w.down('ArrowLeft');
 w.up('KeyD');assert.equal(k.mask,53);
 w.up('KeyA');assert.equal(k.mask,53);
 w.up('KeyL');w.up('ArrowLeft');w.up('ArrowUp');
 assert.deepEqual(events.map(([n])=>n),[4,8,9,25,57,53,5,1,0]);
 for(const w2 of [w,child]){
  w2.down('KeyJ');w2.event('blur');assert.deepEqual(events.at(-1),[0,true]);
  w2.down('KeyJ',{repeat:true});assert.equal(k.mask,0);
  w2.down('KeyW');w2.document.hidden=true;w2.document.event('visibilitychange');
  assert.equal(k.mask,0);w2.document.hidden=false;
  w2.down('KeyH');w2.event('pagehide');assert.equal(k.mask,0)
 }
 w.down('KeyD');k.dispose();k.dispose();assert.deepEqual(events.at(-1),[0,true]);
 for(const win of [w,child])assert.equal(win.count()+win.document.count(),0);
 assert(!w.down('KeyW'))
}
{
 const {target:w,keyboard:k,events}=setup('ice',false);
 w.down('KeyW');w.down('KeyD');w.down('Space');w.down('ArrowLeft');
 w.up('ArrowLeft');w.up('KeyD');w.up('KeyW');w.up('Space');
 assert.deepEqual(events.map(([m])=>m),[1,8,24,20,24,17,16,0]);
 assert.equal(mergeKeys('ice',4|16,1),17);
 assert.equal(mergeKeys('blade',1|8,4|16),21);
 assert.equal(mergeKeys('box',1|8|16,2|32),58);
 assert.equal(mergeKeys('papa',2,1),1);
 assert.equal(mergeKeys('slime',8,0),8);
 k.dispose()
}
{
 const {keyboard:k,target:w,child,enable}=setup('papa');
 // Legacy Android WebViews without a usable physical code.
 w.down('Unidentified',{key:'W'});assert.equal(k.mask,1);
 w.up('',{keyCode:87});assert.equal(k.mask,0);
 w.down('',{which:32});assert.equal(k.mask,16);
 assert(!w.up('Space',{ctrlKey:true}));assert.equal(k.mask,0);
 w.down('Numpad4',{key:'ArrowLeft'});assert.equal(k.mask,4);
 w.event('focusin',{target:{tagName:'TEXTAREA'}});assert.equal(k.mask,0);
 for(const opts of [{target:{tagName:'INPUT'}},{target:{tagName:'SELECT'}},{target:{isContentEditable:true}},
  {composedPath:()=>[{id:'virtual-keyboard'}]},{isComposing:true},{keyCode:229},{key:'Process'},
  {key:'Dead'},{altKey:true},{metaKey:true},{ctrlKey:true},{defaultPrevented:true}]){
  const n=w.down('KeyW',opts);assert.equal(n,!!opts.defaultPrevented);assert.equal(k.mask,0)
 }
 child.document.activeElement={shadowRoot:{activeElement:{tagName:'INPUT',id:'virtual-keyboard'}}};
 assert(!child.down('Space'));assert.equal(k.mask,0);
 child.document.activeElement=null;
 w.event('compositionstart');assert(!w.down('Space'));w.event('compositionend');
 assert(w.down('Space'));enable(false);assert(!w.down('KeyW'));assert.equal(k.mask,0);
 assert(child.down('KeyW'));assert.equal(k.mask,0);
 assert(!child.down('KeyW',{target:{tagName:'INPUT'}}));
 enable(true);
 for(const code of ['Enter','Escape','Digit8','Backspace','Tab'])assert(!w.down(code));
 k.dispose()
}
{
 const {target:w,child,keyboard:k,events}=setup('box',true,(n,cancel,t,frame)=>{
  if(n&&!cancel){
   t.event('blur'); // bridge.send() focuses its nested player synchronously
   assert(!frame.down('Slash',{isTrusted:false}))
  }
 });
 w.down('Space');assert.equal(k.mask,16);
 child.up('Space');assert.deepEqual(events,[[16,false],[0,false]]);
 child.down('KeyQ');k.attach(surface());assert.equal(k.mask,0);assert.equal(child.count(),0);
 k.dispose()
}
// Check the shipping bridge's seat-specific translations, including the
// 2P weapon switch that uses bit 64 in Box and the 2P ice action.
for(const [id,host,code,expected] of [
 ['box',false,'Comma','KeyQ'],['box',true,'KeyE','Period'],['ice',false,'Enter','KeyF'],
 ['blade',false,'Comma','KeyG'],['blade',true,'KeyH','Period'],
 ['papa',true,'KeyJ','Space'],['slime',true,'KeyW','ArrowUp']
]){
 const movie=await load(id);
 const {target:w,keyboard:k}=setup(id,host,(n,c)=>movie.pad(host?0:1,n,c));
 w.down(code);movie.advance(110);w.up(code);movie.advance(220);
 assert.deepEqual(movie.events.map(e=>e.slice(1)),[['keydown',expected],['keyup',expected]]);
 k.dispose();movie.end()
}
console.log('Flash keyboard: five games, both seats, mixed input, focus, IME, aliases and movie bridge OK');
