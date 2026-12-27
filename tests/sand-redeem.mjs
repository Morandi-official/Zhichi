// node tests/sand-redeem.mjs. No live codes, app data, server or APK needed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import sand from '../web/games/sand.js';
const host=readFileSync(new URL('../web/sand/host.js',import.meta.url),'utf8');
const origin='https://appassets.androidplatform.net';
const code='ABCD1234EFGH5678',key=n=>n.toString(16).padStart(32,'0');
const messages=[],timers=new Map();
let serial=0,check,child,frames,fx,storage,notices;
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
 assert.notEqual(k,'button','no return-to-main accessory');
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
 ctx.flushes=0;
 const {flushWallet}=ctrl;
 ctrl.flushWallet=()=>{
  if(ctx.cannotSave||ctx.paused)return false;
  ctx.flushes++;return flushWallet()
 };
 frame.canvas={};
 frame.contentDocument={getElementById:()=>frame.canvas}
}
function open(send=(code,request)=>{messages.push({code,request});return true},initial=new Map()){
 frames=[];storage=initial;notices=[];
 fx={mem:{},solo:true};
 sand.mount({after(){}},fx,{sound:{},sandRedeem:send,notice:s=>notices.push(s)});
 assert.equal(frames.length,1);
 child=frames[0].contentWindow;
 assert.equal(child.location.hash,'#world');
 assert.equal(child.sandControl.classic,undefined);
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
  assert.equal(frames.length,1);
  const c=JSON.parse(JSON.parse(data.get('duo_sand_save')).ext137);
  assert.equal(c.coin,both?23:0);
  assert.deepEqual([c.PropWaitingBucket,c.PropAddSlot,c.PropBucket,c.levelNum],[4,6,2,16]);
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
 assert.deepEqual(samples,[world.canvas]);
 assert(child.volume>0&&child.volume<1);
 fx.mem.freeze(true);late();
 assert(child.paused);assert.equal(samples.length,1);assert.equal(child.flushes,1);
 fx.mem.freeze(false);late();
 assert(!child.paused);assert.deepEqual(samples,[world.canvas,world.canvas]);
 child.cannotSave=true;
 fx.mem.freeze(true);assert.equal(notices.length,1);
 cleanup(game);late();assert.equal(samples.length,2);
 assert(child.close)
}
console.log('Sand: single recovery frame, wallet import, volume, spectator hooks and pause OK');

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
