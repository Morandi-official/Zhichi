// Installed before the offline Cocos scripts. Give the game a local save
// namespace. Its own clear() should never affect room identity or other saves.
(()=>{
 'use strict';
 let eligible=false;
 try{eligible=window.Duo?.oldSandWallet?.()===true}catch{}
 try{Object.defineProperty(window,'Duo',{value:undefined})}catch{}
 let saved,storageError=false;
 const native=location.hash==='#unity';
 const startingCoins=5200;
 const world=native?'duo_sand_unity':'duo_sand_world',classic=native?'duo_sand_unity_classic':'duo_sand_save';
 const key=location.hash==='#world'?world:classic,save=Object.create(null);
 // Only the magnet has the same effect in both games.
 const count=(v,max,def=0)=>Number.isSafeInteger(v)&&v>=0?Math.min(v,max):def;
 const read=k=>JSON.parse(saved.getItem(k)||'{}');
 let classicStore,applyWorld;
 // The main album is the single source of truth. Import an older pair of
 // wallets only once, atomically with the merged balances. Classic progress
 // stays in ext137. Never re-import its mirror on a later launch.
 function balance(){
  const data=read(world),a=JSON.parse(data.album||'{}');
  const existing=Number.isSafeInteger(a.coins);
  let commit=false,legacy=existing;
  if(a.shared!==1){
   // Unity always begins a transfer before opening its classic frame.
   // A missing native ledger is not permission for a second starter grant.
   if(native)throw Error('missing Unity wallet');
   let old;
   try{old=JSON.parse(read(classic)?.ext137||'{}')}catch{}
   legacy=legacy||Number.isSafeInteger(old?.coin);
   a.coins=Math.min(9999999,count(a.coins,9999999,Number.isSafeInteger(old?.coin)?0:startingCoins)+count(old?.coin,9999999));
   a.items=[0,1,2].map(i=>count(a.items?.[i],99999,3));
   a.items[2]=Math.min(99999,a.items[2]+count(old?.PropBucket,99999));
   a.shared=1;commit=true
  }
  // This is the separate recovery save. Never add coins to the Unity
  // transfer mirror. Store the receipt and the balance in a single write.
  if(!native&&a.starter!==2){
   if(eligible&&legacy){
    if(!Number.isSafeInteger(a.coins)||a.coins<0||a.coins>9995319)throw Error('invalid balance');
    a.coins+=4680
   }
   a.starter=2;commit=true
  }
  if(commit){
   data.album=JSON.stringify(a);
   saved.setItem(world,JSON.stringify(data))
  }
  if(key===world)save.album=data.album;
  return {coins:count(a.coins,9999999),items:[0,1,2].map(i=>count(a.items?.[i],99999))}
 }
 function reloadWallet(){
  try{
   const b=balance();
   if(key===world){applyWorld?.(b);return}
   const c=JSON.parse(save.ext137||'{}');
   c.coin=b.coins;
   c.PropBucket=b.items[2];
   // Classic originally grants one of each prop on first launch. Its two
   // unique props keep this grant. The magnet was already granted in story.
   if(!c.HasGetNewUserGift){
    c.PropWaitingBucket=count(count(c.PropWaitingBucket,99999)+1,99999);
    c.PropAddSlot=count(count(c.PropAddSlot,99999)+1,99999);
    c.HasGetNewUserGift=true
   }
   save.ext137=JSON.stringify(c);
   if(classicStore){
    classicStore.Coin=c.coin;
    classicStore.PropBucket=c.PropBucket
   }
   saved.setItem(classic,JSON.stringify(save))
  }catch{storageError=true}
 }
 function writeClassicBalance(){
  const c=JSON.parse(save.ext137),data=read(world),a=JSON.parse(data.album);
  if(a.shared!==1||!Number.isSafeInteger(c.coin)||!Number.isSafeInteger(c.PropBucket))return;
  const magnet=count(c.PropBucket,99999),coins=count(c.coin,9999999);
  if(coins===a.coins&&magnet===a.items[2])return;
  a.items[2]=magnet;a.coins=coins;
  data.album=JSON.stringify(a);saved.setItem(world,JSON.stringify(data))
 }
 try{
  saved=window.localStorage;
  const data=read(key);
  for(const k of Object.keys(data))if(typeof data[k]==='string')save[k]=data[k];
  reloadWallet()
 }catch{storageError=true}
 function commit(){
  try{
   if(key===classic&&save.ext137&&!closed&&!held)writeClassicBalance();
   if(Object.keys(save).length)saved.setItem(key,JSON.stringify(save));
   else saved.removeItem(key)
  }catch{storageError=true}
 }
 const store={
  get length(){return Object.keys(save).length},
  key(i){return Object.keys(save)[i]??null},
  getItem(k){return save[k]??null},
  setItem(k,v){if(save[k]!==String(v)){save[k]=String(v);commit()}},
  removeItem(k){if(k in save){delete save[k];commit()}},
  clear(){for(const k of Object.keys(save))delete save[k];commit()}
 };
 Object.defineProperty(window,'localStorage',{value:store});
 // All game voices in this frame end at the local output. Route the
 // listener volume AFTER the optional mono game-only spectator tap.
 let level=.65,held=false,closed=false,source=null,after=null;
 // Plain messages only. No parent references, credentials, or network
 // permissions are handed to the game. The classic save has no such API.
 let pending=null;
 function finish(reply={status:'offline'}){
  if(!pending)return;
  const {timer,resolve}=pending;
  pending=null;clearTimeout(timer);
  window.removeEventListener('message',reward);
  resolve(reply)
 }
 function reward(e){
  if(!pending||e.source!==window.parent||e.origin!==location.origin||
    e.data?.t!=='sandReward'||e.data.request!==pending.request)return;
  const {status,request,id,coins}=e.data;
  if(status==='ok')finish({status,request,id,coins});
  else finish({status})
 }
 if(key==='duo_sand_world')window.sandRedeem=async(code,request)=>{
  if(typeof code!=='string'||!/^[A-Z0-9]{16}$/.test(code)||
    typeof request!=='string'||!/^[a-f0-9]{32}$/.test(request))return {status:'invalid'};
  if(closed||!window.parent||window.parent===window)return {status:'offline'};
  if(pending)return {status:'limited'};
  return new Promise(resolve=>{
   pending={request,resolve,timer:setTimeout(()=>finish(),6000)};
   window.addEventListener('message',reward);
   try{window.parent.postMessage({t:'sandRedeem',code,request},location.origin)}catch{finish()}
  })
 };
 const buses=new Map();
 function tap(b){
  if(b.processor){
   try{b.signal.disconnect(b.processor);b.processor.disconnect()}catch{}
   b.processor.onaudioprocess=null;b.processor=null
  }
  if(!source||closed||!b.ctx.createScriptProcessor)return;
  try{
   const p=b.processor=b.ctx.createScriptProcessor(1024,1,1);
   p.onaudioprocess=e=>{
    if(!held&&!closed&&source)source(e.inputBuffer.getChannelData(0),b.ctx.sampleRate)
   };
   b.signal.connect(p);p.connect(b.ctx.destination)
  }catch{}
 }
 function volume(b){
  b.gain.gain.setTargetAtTime(held?0:level,b.ctx.currentTime,.012)
 }
 if(window.AudioNode){
  const proto=AudioNode.prototype,connect=proto.connect,disconnect=proto.disconnect;
  proto.connect=function(dest,...options){
   const ctx=this.context;
   if(dest!==ctx.destination||ctx.startRendering)return connect.call(this,dest,...options);
   let b=buses.get(ctx);
   if(!b){
    const signal=ctx.createGain(),gain=ctx.createGain();
    gain.gain.value=held?0:level;
    connect.call(signal,gain);connect.call(gain,dest);
    b={ctx,signal,gain};buses.set(ctx,b);tap(b)
   }
   if(this===b.processor)return connect.call(this,dest,...options);
   connect.call(this,b.signal,...options);
   return dest
  };
  proto.disconnect=function(...args){
   const ctx=this.context,b=buses.get(ctx);
   if(b&&args[0]===ctx.destination&&this!==b.processor)args[0]=b.signal;
   return disconnect.apply(this,args)
  }
 }
 function display(){
  if(!held&&!closed)after?.()
 }
 function pause(){
  if(!window.sandGame)return;
  if(held)sandGame.pause();
  else sandGame.resume()
 }
 const api=window.sandControl={
  ready:false,error:false,startingCoins,
  bindWorld(fn){applyWorld=fn},
  bindClassic(sto){classicStore=sto},
  reloadWallet,
  flushWallet(){
   if(!closed&&classicStore&&!held)classicStore.syncData();
   return !storageError
  },
  get saveError(){return storageError},
  volume(value){level=Math.max(0,Math.min(1,value));for(const b of buses.values())volume(b)},
  hold(on){if(held===on)return;held=on;for(const b of buses.values())volume(b);pause()},
  stream(fn){source=fn;for(const b of buses.values())tap(b)},
  draw(fn){after=fn},
  close(){
   if(closed)return;
   closed=held=true;after=source=null;finish();
   if(api.ready)window.sandDirector.off(window.sandAfterDraw,display);
   pause();
   for(const b of buses.values()){
    tap(b);
    try{b.ctx.close().catch(()=>{})}catch{}
   }
   buses.clear()
  }
 };
 window.addEventListener('sand-ready',()=>{
  if(closed)return;
  window.sandDirector.on(window.sandAfterDraw,display);
  api.ready=true;
  if(held)pause()
 });
 window.addEventListener('sand-error',()=>api.error=true);
 window.addEventListener('pagehide',()=>api.close(),{once:true})
})();
