// Sandbox the recovery board. Never expose player identity or unrelated saves.
(()=>{
 'use strict';
 let eligible=false;
 try{eligible=window.Duo?.oldSandWallet?.()===true}catch{}
 try{Object.defineProperty(window,'Duo',{value:undefined})}catch{}
 let saved,storageError=false;
 const startingCoins=5200;
 const key='duo_sand_world',save=Object.create(null);
 const count=(v,max,def=0)=>Number.isSafeInteger(v)&&v>=0?Math.min(v,max):def;
 const read=k=>JSON.parse(saved.getItem(k)||'{}');
 // The recovery album owns its balance. Import coins and magnets from
 // a pre-merge save exactly once and leave that save and Unity untouched.
 function balance(){
  const data=read(key),a=JSON.parse(data.album||'{}');
  const existing=Number.isSafeInteger(a.coins);
  let commit=false,legacy=existing;
  if(a.shared!==1){
   let old;
   try{old=JSON.parse(read('duo_sand_save')?.ext137||'{}')}catch{}
   legacy=legacy||Number.isSafeInteger(old?.coin);
   a.coins=Math.min(9999999,count(a.coins,9999999,Number.isSafeInteger(old?.coin)?0:startingCoins)+count(old?.coin,9999999));
   a.items=[0,1,2].map(i=>count(a.items?.[i],99999,3));
   a.items[2]=Math.min(99999,a.items[2]+count(old?.PropBucket,99999));
   a.shared=1;commit=true
  }
  // This is the separate recovery save. Never add coins to the Unity
  // transfer mirror. Store the receipt and the balance in a single write.
  if(a.starter!==2){
   if(eligible&&legacy){
    if(!Number.isSafeInteger(a.coins)||a.coins<0||a.coins>9995319)throw Error('invalid balance');
    a.coins+=4680
   }
   a.starter=2;commit=true
  }
  if(commit){
   data.album=JSON.stringify(a);
   saved.setItem(key,JSON.stringify(data))
  }
  save.album=data.album;
 }
 try{
  saved=window.localStorage;
  const data=read(key);
  for(const k of Object.keys(data))if(typeof data[k]==='string')save[k]=data[k];
  balance()
 }catch{storageError=true}
 function commit(){
  try{
   if(storageError)return; // Never overwrite an unreadable save.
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
 let level=0,held=false,closed=false,source=null,after=null;
 // Plain messages only. No parent references, credentials, or network
 // permissions are handed to the game.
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
 window.sandRedeem=async(code,request)=>{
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
  flushWallet(){return !storageError},
  grant(g){
   return api.ready&&!closed&&!held&&!pending&&!storageError&&window.sandGame?.grant(g)&&!storageError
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
