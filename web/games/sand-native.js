// Optional in-app Android renderer. No DOM-to-image or screen capture here:
// Android sends only the Unity surface, only after a room invite is accepted.
export function nativeSandReady(){
 try{return typeof window!=='undefined'&&window.Duo?.sandNativeReady?.()===true}
 catch{return false}
}

// A translucent Unity Activity can hide the WebView without hiding the game.
export function sandHidden(){
 if(!document.hidden)return false;
 try{return window.Duo?.sandWindowVisible?.()!==true}catch{return true}
}
function normalized(element){
 const empty=[0,0,0,0];
 if(!element||element.hidden||!innerWidth||!innerHeight)return empty;
 const r=element.getBoundingClientRect();
 const unit=v=>Math.max(0,Math.min(1,v));
 const x=unit(r.left/innerWidth),y=unit(r.top/innerHeight);
 const w=unit(r.right/innerWidth)-x,h=unit(r.bottom/innerHeight)-y;
 return w>0&&h>0?[x,y,w,h]:empty
}

export function mountNativeSand(board,fx,opt){
 const host=window.Duo,arena=board.parentElement;
 const token=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 const call=document.getElementById('duocall'),shell=call?.querySelector('.cw-shell');
 const dock=arena.parentElement?.querySelector?.('.playhead');
 const status=document.createElement('div');
 status.className='sand-unity-load';
 status.setAttribute('role','status');
 const caption=document.createElement('span');
 caption.textContent='正在准备沙画…';status.append(caption);
 if(opt.sandFallback){
  const cancel=document.createElement('button');
  cancel.type='button';cancel.textContent='进入兼容模式';
  cancel.onclick=()=>{
   if(stopped||status.hidden||cancel.disabled)return;
   cancel.disabled=true;
   try{
    if(typeof host.sandCancel==='function'){
     host.sandCancel(token);
     if(!stopped)cancelTimer=setTimeout(()=>{if(!status.hidden)failure(31)},450);
     return
    }
   }catch{}
   failure(31)
  };
  status.append(cancel)
 }
 board.after(status);
 let stopped=false,held=false,suspended=false,measure=false,receiver=null,frameId=0,lastBounds='',timer,cancelTimer,remaining=19000,started;
 const api=fx.sand={
  native:true,ready:false,token,
  started(){clearTimeout(cancelTimer);status.hidden=true},
  volume(value){
   if(!stopped&&Number.isFinite(value))host.sandVolume?.(token,Math.round(100*Math.max(0,Math.min(value,1))))
  },
  suspend(on){
   if(stopped||suspended===!!on)return;
   suspended=!!on;signal()
  },
  diagnostics(enable){measure=!!enable;signal()},
  drawRate(){
   if(stopped||!measure||!receiver||held||suspended||sandHidden())return -1;
   try{return host.sandDrawRate?.(token)??-1}catch{return -1}
  },
  codec(on){
   if(stopped||!receiver||!api.ready)return;
   try{host.sandCodec?.(token,!!on)}catch{} // JPEG remains available.
  },
  shareVideo(fn){receiver=fn;if(!fn)measure=false;signal()},
  close(){stop();status.remove()}
 };
 function layout(){
  frameId=0;
  if(stopped)return;
  // Expanded call controls and their scrim take the entire viewport. In
  // mini mode only the moving call card should intercept game gestures.
  const panel=call&&!call.hidden&&call.classList.contains('cw-mini')?shell:call;
  const bounds=JSON.stringify([...normalized(arena),...normalized(panel),...(dock?normalized(dock):[])]);
  if(bounds!==lastBounds){
   lastBounds=bounds;
   try{host.sandRect(token,bounds)}catch{failure()}
  }
 }
 function queueLayout(){
  if(!stopped&&!frameId)frameId=requestAnimationFrame(layout)
 }
 function signal(){
  if(stopped)return;
  const paused=held||suspended||sandHidden();
  try{host.sandState(token,paused,!paused&&api.ready&&!!receiver,measure)}catch{failure();return}
  if(timer!=null){
   clearTimeout(timer);timer=null;
   remaining-=performance.now()-started
  }
  if(!api.ready&&!paused){
   started=performance.now();
   timer=setTimeout(()=>failure(31),Math.max(1,remaining))
  }
  if(!paused)queueLayout()
 }
 const resize=window.ResizeObserver&&new ResizeObserver(queueLayout);
 const motion=new MutationObserver(queueLayout);
 function stop(){
  if(stopped)return;
  stopped=true;receiver=null;api.ready=false;
  clearTimeout(timer);clearTimeout(cancelTimer);cancelAnimationFrame(frameId);
  resize?.disconnect();motion.disconnect();
  document.removeEventListener('visibilitychange',signal);
  window.removeEventListener('resize',queueLayout);
  window.removeEventListener('duoInsets',queueLayout);
  if(window.duoSandEvent===event)delete window.duoSandEvent;
  if(window.duoSandFrame===frame)delete window.duoSandFrame;
  fx.mem.freeze=null;
  if(arena.dataset.sandToken===token){
   delete arena.dataset.sandToken;
   document.documentElement.classList.remove('sand-unity')
  }
  try{host.sandEnd(token)}catch{}
 }
 function failure(reason=30){
  if(stopped)return;
  stop();opt.endSandShare?.();
  if(opt.sandFallback){status.remove();opt.sandFallback(token,reason);return}
  status.className='sand-unity-failed';status.hidden=false;
  status.textContent='游戏暂时无法继续，已保存的进度不受影响。';
  const retry=document.createElement('button');
  retry.type='button';retry.className='button primary';
  retry.dataset.action='practice/sand';retry.textContent='返回沙画主页';
  status.append(retry)
 }
 function event(t,op,reason){
  if(t!==token||stopped)return;
  if(op==='rendered'&&!api.ready){
   api.ready=true;signal();
   if(!opt.sandRendered)api.started();
   else if(!stopped){caption.textContent='正在载入进度…';opt.sandRendered(token)}
  }else if(op==='error'||op==='closed')failure(reason)
 }
 function frame(t,id,data,w,h,ms){
  if(t!==token||stopped||!Number.isInteger(id))return;
  let clear=false;
  try{
   if(api.ready&&receiver&&!held&&!suspended&&!sandHidden())clear=receiver(data,w,h,ms)===true
  }catch{opt.castError?.()}
  finally{try{host.sandAck(token,id,!clear)}catch{failure()}}
 }
 fx.mem.freeze=on=>{held=on;signal()};
 if(!nativeSandReady()){failure();return}
 window.duoSandEvent=event;
 window.duoSandFrame=frame;
 arena.dataset.sandToken=token;
 document.documentElement.classList.add('sand-unity');
 for(const el of [arena,arena.parentElement,call,shell,dock])if(el)resize?.observe(el);
 if(call)motion.observe(call,{attributes:true,attributeFilter:['class','hidden']});
 // Dragging the miniature card updates left/top without resizing it.
 if(shell)motion.observe(shell,{attributes:true,attributeFilter:['style']});
 window.addEventListener('resize',queueLayout);
 window.addEventListener('duoInsets',queueLayout);
 document.addEventListener('visibilitychange',signal);
 try{host.sandStart(token)}catch{failure();return}
 api.volume(opt.sound?.gameVolume?.()??1);layout();signal()
}
