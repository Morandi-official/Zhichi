// Installed before the offline Cocos scripts. Give the game a local save
// namespace. Its own clear() should never affect room identity or other saves.
(()=>{
 'use strict';
 try{Object.defineProperty(window,'Duo',{value:undefined})}catch{}
 let saved,storageError=false;
 const key=location.hash==='#world'?'duo_sand_world':'duo_sand_save',save=Object.create(null);
 try{
  saved=window.localStorage;
  const data=JSON.parse(saved.getItem(key)||'{}');
  for(const k of Object.keys(data))if(typeof data[k]==='string')save[k]=data[k]
 }catch{storageError=true}
 function commit(){
  try{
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
  ready:false,error:false,
  get saveError(){return storageError},
  volume(value){level=Math.max(0,Math.min(1,value));for(const b of buses.values())volume(b)},
  hold(on){if(held===on)return;held=on;for(const b of buses.values())volume(b);pause()},
  stream(fn){source=fn;for(const b of buses.values())tap(b)},
  draw(fn){after=fn},
  close(){
   if(closed)return;
   closed=held=true;after=source=null;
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
