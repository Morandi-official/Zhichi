// node tests/sand-redeem.mjs. No live codes, app data, server or APK needed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import sand from '../web/games/sand.js';
const host=readFileSync(new URL('../web/sand/host.js',import.meta.url),'utf8');
const origin='https://appassets.androidplatform.net';
const code='ABCD1234EFGH5678',key=n=>n.toString(16).padStart(32,'0');
const messages=[],timers=new Map();
let serial=0,check,child,back,frames,fx,switched,storage,notices;
globalThis.location={origin};
globalThis.setInterval=fn=>{check=fn;return 1};
globalThis.clearInterval=()=>{check=null};
globalThis.setTimeout=(fn,ms)=>{timers.set(++serial,{fn,ms});return serial};
globalThis.clearTimeout=id=>timers.delete(id);
function bus(){
 const handlers=new Map();
 return {
  addEventListener(k,f){assert(!handlers.has(k),k);handlers.set(k,f)},
  removeEventListener(k,f){if(handlers.get(k)===f)handlers.delete(k)},
  message(source,data,from=origin){handlers.get('message')?.({source,data:structuredClone(data),origin:from})},
  listening:()=>handlers.has('message')
 }
}
globalThis.window=bus();
function element(){
 const attrs=new Set();
 return {
  setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k),
  toggleAttribute:(k,on)=>on?attrs.add(k):attrs.delete(k),
  hasAttribute:k=>attrs.has(k),append(){},remove(){this.removed=true}
 }
}
globalThis.document={createElement(k){
 const node=element();
 if(k==='button')back=node;
 if(k==='iframe'){
  frames.push(node);
  Object.defineProperty(node,'src',{set(url){load(node,url)}});
 }
 return node
}};
function load(frame,url){
 const ctx=frame.contentWindow=bus();
 ctx.window=ctx;
 ctx.location=new URL(url,origin);
 ctx.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 ctx.sandGame={pause(){ctx.paused=true},resume(){ctx.paused=false}};
 ctx.setTimeout=setTimeout;ctx.clearTimeout=clearTimeout;
 ctx.sandDirector={off(){}};
 ctx.parent={postMessage(data,target){
  assert.equal(target,origin);
  window.message(ctx,data)
 }};
 ctx.postMessage=(data,target)=>{
  assert.equal(target,origin);
  ctx.message(ctx.parent,data)
 };
 runInNewContext(host,ctx);
 const ctrl=ctx.sandControl;
 ctrl.ready=true;
 for(const key of ['volume','draw','stream','close']){
  const run=ctrl[key];
  ctrl[key]=value=>{ctx[key]=key==='close'||value;run(value)}
 }
 ctx.reloads=ctx.flushes=0;
 const {reloadWallet,flushWallet}=ctrl;
 ctrl.reloadWallet=()=>{ctx.reloads++;return reloadWallet()};
 ctrl.flushWallet=()=>{
  if(ctx.cannotSave||ctx.paused)return false;
  ctx.flushes++;return flushWallet()
 };
 frame.canvas={};
 frame.contentDocument={
  getElementById:()=>frame.canvas,
  querySelector(q){
   assert.equal(q,'.sand-checkout button[type="button"]');
   return ctx.cancel
  }
 }
}
function open(send=(code,request)=>{messages.push({code,request});return true},initial=new Map()){
 frames=[];switched=0;storage=initial;notices=[];
 fx={mem:{},solo:true};
 sand.mount({after(){}},fx,{sound:{},sandRedeem:send,notice:s=>notices.push(s),sandSwitched(){switched++}});
 assert.equal(frames.length,1);
 child=frames[0].contentWindow;
 assert.equal(child.location.hash,'#world');
 assert(back.hidden);
 check();
 assert.equal(fx.sand.ready,true);
 assert.equal(fx.sand.canvas,frames[0].canvas);
 return fx.sand
}
function cleanup(game){
 game.close();game.close();
 assert.equal(timers.size,0);
 assert(!check&&!window.listening()&&!child.listening());
 assert.equal(fx.mem.freeze,null);
 assert.equal(game.canvas,null);
 assert(!game.ready)
}
const result=async promise=>({...await promise});
const reply=(n,status='ok',values={})=>({t:'sandReward',request:key(n),status,id:'001',coins:500,...values});
const off={status:'offline'};
const active=()=>frames.filter(f=>f.hasAttribute('data-active'));
// Older builds had two independent inventories. Only shared resources
// move, once. A zero balance is a real save, never a fresh starter grant.
for(const both of [true,false]){
 const data=new Map();
 if(both)data.set('duo_sand_world',JSON.stringify({album:JSON.stringify({
  coins:77,items:[7,8,9],won:[1,2],stage:3,gifts:['008']
 })}));
 data.set('duo_sand_save',JSON.stringify({ext137:JSON.stringify({
  coin:both?23:0,PropWaitingBucket:4,PropAddSlot:6,PropBucket:2,HasGetNewUserGift:true,levelNum:16
 })}));
 for(let i=0;i<3;i++){
  const game=open(undefined,data);
  const a=JSON.parse(child.localStorage.getItem('album'));
  assert.equal(a.coins,both?100:0);
  assert.deepEqual(a.items,both?[7,8,11]:[3,3,5]);
  if(both){assert.equal(a.stage,3);assert.deepEqual(a.gifts,['008'])}
  child.sandControl.classic();check();
  const c=JSON.parse(frames[1].contentWindow.localStorage.getItem('ext137'));
  assert.equal(c.coin,a.coins);
  assert.deepEqual([c.PropWaitingBucket,c.PropAddSlot,c.PropBucket,c.levelNum],[4,6,a.items[2],16]);
  cleanup(game)
 }
}
let game=open();
{
 const samples=[],voice=()=>{};
 game.onFrame=()=>samples.push(game.canvas);
 game.share(voice);game.volume(.3);
 const world=frames[0],late=child.draw;
 assert.equal(child.stream,voice);
 assert.deepEqual(active(),[world]);
 child.draw();
 child.sandControl.classic();
 assert.equal(frames.length,2);
 const classic=frames[1],other=classic.contentWindow;
 assert.equal(other.location.hash,'');
 assert.equal(other.sandRedeem,undefined);
 assert.equal(other.sandControl.classic,undefined);
 assert(!window.listening()&&!game.ready);
 assert.deepEqual(active(),[classic]);
 assert(child.paused&&!child.draw&&!child.stream);
 assert.equal(child.flushes,1);
 assert.equal(game.canvas,null);
 assert(!back.hidden&&back.hasAttribute('data-sand-return'));
 check();
 assert(game.ready);
 assert.equal(game.canvas,classic.canvas);
 assert.equal(switched,1);
 assert.equal(other.reloads,0);
 assert.equal(other.volume,.3*.6*1.4);
 assert.equal(other.stream,voice);
 late();other.draw();
 assert.deepEqual(samples,[world.canvas,classic.canvas]);
 fx.mem.freeze(true);
 assert(other.paused);other.draw();back.onclick();
 assert.deepEqual(active(),[classic]);
 fx.mem.freeze(false);
 assert(!other.paused&&child.paused);
 const stale=other.draw;
 game.volume(.8);
 back.onclick();
 assert.equal(switched,2);
 assert(back.hidden&&window.listening());
 assert.deepEqual(active(),[world]);
 assert(other.paused&&!other.draw&&!other.stream);
 assert.equal(other.flushes,2);
 assert.equal(child.reloads,1);
 assert(!child.paused&&game.ready);
 assert.equal(child.stream,voice);
 assert.equal(child.volume,.8);
 stale();child.draw();
 assert.deepEqual(samples,[world.canvas,classic.canvas,world.canvas]);
 child.sandControl.classic();
 assert.equal(frames.length,2,'reuse the paused game');
 assert.equal(game.canvas,classic.canvas);
 assert.equal(other.reloads,1);
 assert.equal(switched,3);
 assert(!check);
 cleanup(game);
 assert(child.close&&other.close);
 assert.equal(other.flushes,3);
 assert.equal(child.flushes,2)
}
// Real bridge, separate game progress, one wallet. The classic engine's
// in-memory changes must be flushed before hold() suppresses its writes.
{
 game=open();
 const world=frames[0];
 const album=()=>JSON.parse(child.localStorage.getItem('album'));
 let current;
 child.sandControl.bindWorld(w=>{current={coins:w.coins,items:[...w.items]}});
 child.localStorage.setItem('album',JSON.stringify({...album(),stage:17,coins:711,items:[8,4,5]}));
 child.cannotSave=true;
 child.sandControl.classic();
 assert.equal(frames.length,1);
 assert.equal(notices.length,1);
 assert.deepEqual(active(),[world]);
 child.cannotSave=false;
 child.sandControl.classic();check();
 const classic=frames[1],ctx=classic.contentWindow;
 const read=()=>JSON.parse(ctx.localStorage.getItem('ext137'));
 assert.equal(read().coin,711);assert.equal(read().PropWaitingBucket,1);assert.equal(read().PropAddSlot,1);assert.equal(read().PropBucket,5);
 const sto={Coin:211,PropWaitingBucket:2,PropAddSlot:5,PropBucket:6,
  syncData(){
   ctx.localStorage.setItem('ext137',JSON.stringify({...read(),levelNum:7,coin:this.Coin,
    PropWaitingBucket:this.PropWaitingBucket,PropAddSlot:this.PropAddSlot,PropBucket:this.PropBucket}))
  }};
 ctx.sandControl.bindClassic(sto);
 let cancelled=0;
 ctx.cancel={click(){
  assert(!ctx.paused);
  cancelled++;ctx.cancel=null
 }};
 ctx.cannotSave=true;back.onclick();
 assert.equal(notices.length,2);assert.deepEqual(active(),[classic]);assert(!ctx.paused);
 assert.equal(cancelled,0);
 ctx.cannotSave=false;back.onclick();
 assert.equal(cancelled,1);
 assert.deepEqual(current,{coins:211,items:[8,4,6]});
 assert.equal(album().stage,17);
 child.localStorage.setItem('album',JSON.stringify({...album(),coins:291,items:[7,3,2]}));
 child.sandControl.classic();
 assert.equal(sto.Coin,291);assert.deepEqual([sto.PropWaitingBucket,sto.PropAddSlot,sto.PropBucket],[2,5,2]);
 assert.equal(read().levelNum,7);
 cleanup(game)
}
for(const failure of [false,true]){
 game=open();
 child.sandControl.classic();
 const stale=check,broken=frames[1].contentWindow;
 broken.sandControl.ready=false;broken.sandControl.error=failure;
 check();
 assert(!game.ready&&!back.hidden);
 back.onclick();stale();
 assert(broken.close&&frames[1].removed);
 assert(game.ready&&back.hidden);
 assert.deepEqual(active(),[frames[0]]);
 child.sandControl.classic();
 check();
 assert.equal(game.canvas,frames[2].canvas);
 cleanup(game)
}
console.log('Sand switching: lazy startup, two retained canvases, wallet, volume, spectator hooks, pause and failed launch recovery OK');

game=open();
for(const [c,k] of [[code.toLowerCase(),key(1)],[code+'1',key(1)],[code,'abc'],[code,'F'.repeat(32)],[[code],key(1)]]){
 assert.deepEqual(await result(child.sandRedeem(c,k)),{status:'invalid'})
}
const msg={t:'sandRedeem',code,request:key(1)};
window.message({},msg);
window.message(child,msg,'https://other.test');
window.message(child,{...msg,code:code.toLowerCase()});
assert.equal(messages.length,0);
let first=child.sandRedeem(code,key(1));
child.sandControl.classic();
assert.equal(frames.length,1,'never interrupt a redemption');
assert.deepEqual(messages,[{code,request:key(1)}]);
assert.deepEqual(await result(child.sandRedeem(code,key(2))),{status:'limited'});
assert.equal(messages.length,1);
child.message({},reply(1,'used'));
child.message(child.parent,reply(1,'used'),'https://other.test');
game.reward(reply(2,'used'));
game.reward(reply(1,'ok',{secret:'never forward this'}));
assert.deepEqual(await result(first),{request:key(1),status:'ok',id:'001',coins:500});
assert.equal(timers.size,0);
assert(!child.listening());
for(const status of ['used','invalid','limited','offline']){
 const r=child.sandRedeem(code,key(3));
 game.reward(reply(1));
 game.reward(reply(3,status));
 assert.deepEqual(await result(r),{status})
}
const next=child.sandRedeem(code,key(9));
game.reward(reply(9,'ok',{id:'1000',coins:250}));
assert.deepEqual(await result(next),{request:key(9),status:'ok',id:'1000',coins:250});
for(const bad of [{id:1},{id:'000'},{id:'0001'},{id:'9'},{coins:2147483648},{coins:0},{coins:1.5},{coins:'1000'},{coins:Number.MAX_SAFE_INTEGER},{status:'oops'}]){
 const r=child.sandRedeem(code,key(4));
 game.reward(reply(4,'ok',bad));
 assert.equal((await r).status,'offline')
}
const timed=child.sandRedeem(code,key(5));
const [id,timer]=[...timers].sort((a,b)=>a[1].ms-b[1].ms)[0];
timers.delete(id);timer.fn();
assert.deepEqual(await result(timed),off);
const lost=child.sandRedeem(code,key(6));
game.reward(reply(5));
game.offline();
assert.equal((await lost).status,'offline');
const exiting=child.sandRedeem(code,key(7)),old=child;
cleanup(game);
assert.equal((await exiting).status,'offline');
assert.deepEqual(await result(old.sandRedeem(code,key(8))),off);
for(const send of [()=>false,()=>{throw Error('socket closed')}]){
 game=open(send);
 window.message(old,msg);
 assert.equal((await child.sandRedeem(code,key(8))).status,'offline');
 cleanup(game)
}
console.log('Sand rewards: standard only, origin, request, bounds, concurrency, timeout, exit and stale messages OK');
