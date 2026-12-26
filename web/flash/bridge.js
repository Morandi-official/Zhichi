// A local child frame owns one Ruffle instance. No microphone, screen capture,
// external pages, or script calls from the SWF are permitted.
'use strict';
(()=>{
 const config={backgroundExecutionMode:'none',autoplay:'on',unmuteOverlay:'hidden',allowScriptAccess:false,allowNetworking:'internal',openUrlMode:'deny',
  showSwfDownload:false,splashScreen:false,contextMenu:'off',logLevel:'error',letterbox:'on',scale:'showAll',polyfills:false};
 window.RufflePlayer={config};
 // Some movies try to load a promotion after entering the first stage.
 // Do not start a request for anything outside the packaged directory.
 const root=new URL('./',location.href).href,request=window.fetch.bind(window);
 window.fetch=(resource,options)=>{
  const target=new URL(resource?.url||resource,location.href);
  if(!target.href.startsWith(root))return Promise.reject(new TypeError('External movie disabled'));
  return request(resource,options)
 };
 // Avoid rendering a pixel-art movie at 3-4x resolution and reading it back
 // at that resolution. Keep WebGL color after present for the video encoder.
 try{Object.defineProperty(window,'devicePixelRatio',{value:1})}catch{}
 // Present a movie frame as soon as Ruffle finishes its WebGL work.
 // The parent document's animation callback usually runs before this
 // iframe. Waiting for the next parent paint can cost a full display frame.
 let present=null,queued=false;
 function observed(gl){
  if(!gl||!gl.flush||gl.__duoNotifies)return;
  // Box runs its 640x480 software battlefield at half the movie
  // clock. Track real uploads without reading pixels back from the GPU.
  // Only coalesce immediate repeats: menus and other renderers must
  // still present normally when the battlefield is no longer uploading.
  let board=false,lastBoard=-Infinity;
  if(game==='box'&&gl.texSubImage2D){
   const upload=gl.texSubImage2D;
   gl.texSubImage2D=function(){
    const result=upload.apply(this,arguments);
    if(arguments[4]===640&&arguments[5]===480)board=true;
    return result
   }
  }
  const flush=gl.flush;
  gl.flush=function(){
   const result=flush.apply(this,arguments);
   if(present&&!queued&&ready&&!halt&&this.canvas===canvas){
    queued=true;
    Promise.resolve().then(()=>{
     queued=false;
     if(!present||!ready||halt||!canvas)return;
     if(board){lastBoard=performance.now();board=false}
     else if(performance.now()-lastBoard<55)return;
     present(canvas)
    })
   }
   return result
  };
  gl.__duoNotifies=true
 }
 // Ruffle's Canvas renderer clears its stage with fillRect in a single
 // synchronous draw. Coalesce all fills until it returns, before the next
 // parent RAF. Ignore offscreen textures, paused frames and stale contexts.
 function observeCanvas(ctx){
  if(!ctx?.fillRect||ctx.__duoNotifies)return;
  const fill=ctx.fillRect;
  ctx.fillRect=function(){
   const result=fill.apply(this,arguments);
   if(this.canvas===canvas&&present&&!queued&&ready&&!halt){
    queued=true;
    Promise.resolve().then(()=>{
     queued=false;
     if(this.canvas===canvas&&present&&ready&&!halt)present(canvas)
    })
   }
   return result
  };
  ctx.__duoNotifies=true
 }
 const context=HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext=function(type,opts){
  const gl=context.call(this,type,/webgl/.test(type)?{...opts,preserveDrawingBuffer:true}:opts);
  if(present&&/webgl/.test(type))try{observed(gl)}catch{} // older WebViews use timed capture
  if(present&&(game==='blade'||game==='rabbit')&&type==='2d')try{observeCanvas(gl)}catch{}
  return gl
 };
 const connect=AudioNode.prototype.connect;
 let level=1,audio,output,graph,tap,muted=false,halt=false,player,api,canvas,game,ready=false;
 let sample=null,width=550,height=400;
 AudioNode.prototype.connect=function(dest,...rest){
  if(dest instanceof AudioDestinationNode&&this!==output&&this!==tap){
   if(!graph){
    audio=dest.context;graph=audio.createGain();output=audio.createGain();
    output.gain.value=muted?0:level;
    connect.call(graph,output);connect.call(output,dest);
    share(sample)
   }
   connect.call(this,graph,...rest);return
  }
  return connect.call(this,dest,...rest)
 };
 // A solo session can add or remove its game-only tap mid-level.
 function share(sink){
  sample=sink;
  if(!sample&&tap){
   tap.onaudioprocess=null;
   try{graph.disconnect(tap);tap.disconnect()}catch{}
   tap=null
  }
  if(!sample||tap||!graph||!audio.createScriptProcessor)return;
  try{
   tap=audio.createScriptProcessor(1024,1,1);
   tap.onaudioprocess=e=>{
    if(sample&&!halt)sample(e.inputBuffer.getChannelData(0),audio.sampleRate)
   };
   connect.call(graph,tap);connect.call(tap,audio.destination)
  }catch{tap=null}
 }
 function container(){return player?.shadowRoot?.querySelector('#container')||player}
 function surface(){return canvas||=player?.shadowRoot?.querySelector('canvas')}
 function wake(){if(audio?.state==='suspended'&&!halt)audio.resume().catch(()=>{})}
 // A physical tap can be shorter than one 30 Hz game tick. Queue each
 // transition and keep both edges visible to a game polling held keys.
 const arrows=[['ArrowUp',38],['ArrowDown',40],['ArrowLeft',37],['ArrowRight',39]];
 const wasd=[['KeyW',87],['KeyS',83],['KeyA',65],['KeyD',68]];
 const table=[],held=new Map(),pending=new Map(),edges=new Map();
 // A room may be in practice while the movie is in a two-player map.
 // Only the movie knows when Space is an extra P1 key instead of P2 fire.
 const boxActions=['UP','DOWN','LEFT','RIGHT','FIRE','NEXT_WEAPON','PREV_WEAPON'];
 const boxKeys=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Slash','Period','Comma'];
 const punctuation={Space:' ',Comma:',',Period:'.',Slash:'/',Backslash:'\\',Minus:'-',Equal:'='};
 let singleMap=false,bindings=null;
 function boxBinding(n){
  if(n>=65&&n<=90)return ['Key'+String.fromCharCode(n),n];
  if(n>=96&&n<=105)return ['Numpad'+(n-96),n];
  const code=({32:'Space',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',
   188:'Comma',190:'Period',191:'Slash',220:'Backslash',189:'Minus',187:'Equal'})[n];
  return code?[code,n]:null
 }
 function boxControl(line){
  if(line==='box:1p'){
   singleMap=true;
   // Release any P2 input held over from map selection. Never dispatch
   // keyboard events synchronously from inside an ActionScript callback.
   Promise.resolve().then(()=>{if(ready&&singleMap)clear()});
   return
  }
  if(line==='KEY_PAUSEP80'&&bindings){
   const rows=bindings;
   bindings=null;
   const keys=rows.flat();
   // Never commit part of a remap. Flash normally enforces uniqueness.
   if(keys.length!==14||keys.some(v=>!v||v[1]===80)||new Set(keys.map(v=>v[1])).size!==14)return;
   singleMap=false;
   Promise.resolve().then(()=>{
    if(!ready)return;
    clear();
    table[0]=[...rows[0],['KeyP',80]];table[1]=rows[1]
   });
   return
  }
  const m=/^KEY_(UP|DOWN|LEFT|RIGHT|FIRE|NEXT_WEAPON|PREV_WEAPON)(2?)P(\d{2,3})$/.exec(line);
  if(!m)return;
  if(m[1]==='UP'&&!m[2])bindings=[[],[]];
  if(bindings)bindings[m[2]?1:0][boxActions.indexOf(m[1])]=boxBinding(+m[3])
 }
 // The auxiliary panel maps aliases to P1 actions before calling this.
 function hostKey(code){
  if(game!=='box'||typing())return code;
  const index=boxKeys.indexOf(code);
  if(index>=0)return table[0][index][0];
  return table[1].some(key=>key[0]===code)?null:code
 }
 function send(k,on,pressed){
  const [code,keyCode]=table[k>>3][k&7]||[];if(!code||!player)return;
  const target=container();
  if(!target)return;
  held.set(k,on);edges.set(k,performance.now());
  // Touch and the optional keyboard may hold the same physical key.
  // Only the first press and last release belong to the movie.
  if(rawDown.has(code))return;
  const key=code.startsWith('Key')?code[3].toLowerCase():(punctuation[code]??(code.startsWith('Numpad')?code.slice(-1):code));
  if(on)target.focus({preventScroll:true});
  target.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{bubbles:true,composed:true,cancelable:true,key,code,keyCode,which:keyCode,charCode:0}));
  if(on)pressed?.();
 }
 function drain(k){
  const q=pending.get(k);if(!q||!q.length)return;
  // Blade polls its action buttons at 30 Hz. Leave each edge visible
  // for a full tick plus a margin without adding 101 ms per tap to a
  // burst. Neither its direction hold nor the rescue cadence changes.
  const bladeFace=game==='blade'&&((k&7)===4||(k&7)===5);
  const left=(held.get(k)&&!bladeFace?65:36)-(performance.now()-(edges.get(k)??-1000));
  if(left>1){setTimeout(()=>{if(pending.get(k)===q)drain(k)},left);return}
  const edge=q.shift();
  send(k,edge.on,edge.pressed);if(q.length)drain(k)
 }
 // Ice has a single direction. Blade can combine vertical and horizontal
 // but an opposite direction must replace the old one in the same event.
 // Give short taps a sample even if key down/up arrive in one network burst.
 const steer=Array.from({length:4},()=>({key:-1,timer:0}));
 function direction(side,axis,dirs,cancel,pressed){
  const stick=steer[side*2+axis],old=stick.key;
  const next=dirs?side*8+31-Math.clz32(dirs&-dirs):-1;
  if(next===old){
   if(stick.timer){
    clearTimeout(stick.timer);stick.timer=0;
    // Both platformers use KEY_DOWN for jumps. Preserve a deliberate
    // second press inside the release timer (double jump / sticky cheese).
    if(!axis&&(game==='papa'||game==='slime')){send(old,false);send(old,true)}
   }
   return
  }
  if(old!==-1){
   // 2Play polls IsDown directly once per simulation step (40 ms at
   // normal speed), even when the intervening frame presents movement.
   // Stretch only a tap, never delay a reversal or a cancellation.
   const left=(game==='blade'?65:game==='box'?42:36)-(performance.now()-edges.get(old));
   if(next===-1&&!cancel&&left>0){
    if(!stick.timer)stick.timer=setTimeout(()=>{
     stick.timer=0;stick.key=-1;send(old,false)
    },left);
    return
   }
   clearTimeout(stick.timer);stick.timer=0;
   send(old,false)
  }
  stick.key=next;
  if(next!==-1)send(next,true,pressed)
 }
 // 128 is an explicit hold on the local '挣脱' face. It never turns
 // into an attack after recovery, even with delayed guest packets.
 const statues=[0,0],rescue=[null,null];
 let popup='';
 function stopRescue(side){
  const task=rescue[side];if(!task)return;
  clearTimeout(task.timer);rescue[side]=null;
  direction(side,1,0,true)
 }
 function struggle(side,bits,cancel,pressed){
  if(cancel||!(bits&128)||!statues[side]){
   stopRescue(side);return bits&127
  }
  if(rescue[side])return null;
  const task=rescue[side]={dir:4};
  const tick=()=>{
   if(rescue[side]!==task||!statues[side]||!ready||halt)return;
   direction(side,1,task.dir,true,pressed);pressed=null;task.dir^=12;
   task.timer=setTimeout(tick,94)
  };
  // Release attack and jump before alternating. No network repeat
  // cadence is needed, even when the other phone is using cellular.
  task.timer=setTimeout(tick,0);
  return bits&64
 }
 function clearStatues(){
  for(let i=0;i<2;i++){statues[i]=0;stopRescue(i)}
 }
 function observe(line){
  if(!ready||typeof line!=='string')return;
  if(game==='rabbit'){
   const scene=/^rabbit:(16|23|29|30)$/.exec(line);
   if(!scene)return;
   riverScene=Number(scene[1]);riverX=360;
   // AVM1 runs traces inside a movie tick. Release a held mouse button
   // after leaving it, before permitting a click in the next scene.
   if(riverHeld)Promise.resolve().then(releaseRiver);
   return
  }
  if(game==='box'){boxControl(line);return}
  if(game==='ice'){
   const event=/^popupType (paused|help|hint[1-4]|failed|complete|1p_win|2p_win|draw|close)$/.exec(line);
   if(event)popup=event[1]==='close'?'':event[1];
   return
  }
  if(game!=='blade')return;
  const event=/^unstatuefyness ([12]) ([012])$/.exec(line);
  if(!event)return;
  const side=Number(event[1])-1;
  statues[side]=Number(event[2]);
  // Avoid key dispatch re-entering AVM2 during an ActionScript trace.
  if(!statues[side]&&rescue[side])setTimeout(()=>{if(!statues[side])stopRescue(side)},0)
 }
 function pad(side,bits,cancel=false,onPress){
  if(!ready||halt||!table[side]||side===1&&singleMap)return;
  // A command may change several keys. Mark its first real keydown
  // exactly once, even if a short previous tap is still being delivered.
  const pressed=onPress?()=>{const notify=onPress;onPress=null;notify?.()}:null;
  if(game==='blade'){
   bits=struggle(side,bits,cancel,pressed);
   if(bits===null)return
  }
  if(game==='ice')direction(side,0,bits&15,cancel);
  else{
   direction(side,0,bits&3,cancel,pressed);
   direction(side,1,bits&12,cancel,pressed)
  }
  for(let j=4;j<8;j++){
   if(!table[side]?.[j])continue;
   const k=side*8+j,on=!!(bits&(1<<j));
   let q=pending.get(k);if(!q){q=[];pending.set(k,q)}
   const prev=q.length?q[q.length-1].on:!!held.get(k);
   if(prev===on)continue;
   if(q.length>3){
    // Under an extreme burst discard a complete press/release pair.
    // Keep the edge already scheduled and the newest target state.
    if(game==='blade')q.splice(1,2);else q.length=1
   }
   q.push({on,pressed:on?pressed:null});if(q.length===1)drain(k)
  }
 }
 // The optional compact keyboard only injects original game keys inside
 // the local movie. Keep either an open text field or the movie focused.
 const rawDown=new Map();
 function rawKey(code,on,immediate=false){
  if(!player||!ready||!code||halt&&on)return;
  const fixed={Enter:[13],Backspace:[8],Space:[32,' '],Escape:[27],Tab:[9],
   ShiftLeft:[16,'Shift'],ControlLeft:[17,'Control'],Comma:[188,','],
   Period:[190,'.'],Slash:[191,'/'],Minus:[189,'-'],Equal:[187,'='],Backslash:[220,'\\'],ArrowLeft:[37],ArrowUp:[38],ArrowRight:[39],ArrowDown:[40]};
  const digit=/^Digit[0-9]$/.test(code),letter=/^Key[A-Z]$/.test(code);
  if(/^Numpad[0-9]$/.test(code))fixed[code]=[96+Number(code[6]),code[6]];
  if(!digit&&!letter&&!Object.hasOwn(fixed,code))return;
  const raw=rawDown.get(code);
  if(on&&raw?.timer)rawKey(code,false,true);
  if(rawDown.has(code)===!!on)return;
  // Some original controls poll key state once per movie tick. A short
  // touch still needs one tick. A second press always has its own edge.
  if(!on&&!immediate){
   const left=58-(performance.now()-raw.at);
   if(left>0){
    raw.timer??=setTimeout(()=>rawKey(code,false,true),left);
    return
   }
  }
  if(!on&&raw.timer)clearTimeout(raw.timer);
  const shift=rawDown.has('ShiftLeft');
  const [keyCode,key]=letter||digit?[code.charCodeAt(code.length-1),shift?code.slice(-1):code.slice(-1).toLowerCase()]:fixed[code];
  if(on&&game==='papa'&&code==='KeyP'&&!player.shadowRoot?.activeElement?.matches?.('input')){
   if(on)tapAt(35,397);
   return
  }
  if(on){rawDown.set(code,{at:performance.now()});wake()}else rawDown.delete(code);
  for(const [k,down] of held)if(down&&table[k>>3][k&7]?.[0]===code)return;
  const target=container();
  if(!target)return;
  if(on&&!player.shadowRoot?.activeElement?.matches?.('input'))target.focus({preventScroll:true});
  target.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{bubbles:true,cancelable:true,composed:true,
   code,key:key??code,keyCode,which:keyCode,shiftKey:rawDown.has('ShiftLeft'),ctrlKey:rawDown.has('ControlLeft')}))
 }
 function clear(){
  if(game==='rabbit'){click++;releaseRiver()}
  stopRescue(0);stopRescue(1);
  for(const code of rawDown.keys())rawKey(code,false,true);
  for(const stick of steer){clearTimeout(stick.timer);stick.timer=0;stick.key=-1}
  pending.clear();
  for(const [k,on] of held)if(on)send(k,false);
  edges.clear()
 }
 function cursor(type,x,y){
  const screen=surface();if(!screen||!ready)return;
  const rect=screen.getBoundingClientRect(),down=type==='pointerdown';
  const opts={bubbles:true,composed:true,cancelable:true,view:window,pointerType:'mouse',pointerId:1,isPrimary:true,
   button:type==='pointermove'&&game==='rabbit'?-1:0,buttons:down||type==='pointermove'&&riverHeld?1:0,clientX:rect.left+x*rect.width/width,clientY:rect.top+y*rect.height/height};
  screen.dispatchEvent(new PointerEvent(type,opts))
 }
 // This movie tracks _xmouse even with no button held. Only the
 // independent hold control should consume its second-log timer.
 let riverScene=0,riverX=360,riverHeld=false;
 function releaseRiver(){
  if(!riverHeld)return;
  riverHeld=false;cursor('pointerup',riverX,266)
 }
 function riverMove(x){
  if(!ready||halt||riverScene!==29||!Number.isFinite(x))return;
  riverX=Math.max(0,Math.min(width-1,x));
  cursor('pointermove',riverX,266)
 }
 function riverHold(on){
  if(!on){releaseRiver();return}
  if(!ready||halt||riverScene!==29||riverHeld)return;
  riverHeld=true;cursor('pointerdown',riverX,266)
 }
 let click=0;
 function tapAt(x,y){
  if(!ready||halt)return;
  if(game==='rabbit'&&![16,23,30].includes(riverScene))return;
  const scene=riverScene;
  wake();const n=++click;cursor('pointermove',x,y);
  setTimeout(()=>{if(click!==n||halt||riverScene!==scene)return;cursor('pointerdown',x,y);
   setTimeout(()=>{cursor('pointerup',x,y)},90)
  },64)
 }
 async function load(id,sink,onFrame){
  if(player||!['blade','ice','papa','slime','box','rabbit'].includes(id))throw Error('Unexpected movie');
  game=id;sample=sink;present=onFrame;
  [width,height]=id==='rabbit'?[720,450]:id==='papa'?[700,416]:id==='blade'?[550,400]:id==='ice'?[550,550]:[640,480];
  const pause=['KeyP',80],space=['Space',32];
  if(id==='rabbit')table.push([]);
  else if(id==='box'){
   table.push([...arrows,['Slash',191],['Period',190],['Comma',188],pause]);
   table.push([...wasd,space,['KeyE',69],['KeyQ',81]])
  }else if(id==='papa'||id==='slime')table.push([...arrows,space,null,null,pause]);
  else{
  table.push(id==='blade'?[...arrows,['Comma',188],['Period',190],['Space',32]]:[...arrows,['Space',32],null,['KeyP',80]]);
  table.push(id==='blade'?[...wasd,['KeyG',71],['KeyH',72]]:[...wasd,['KeyF',70]]);
  }
  player=window.RufflePlayer.newest().createPlayer();
  document.body.appendChild(player);api=player.ruffle();
  // Avoid a WebGL readback on every frame of Rabbit during video calls.
  // The same 2D renderer also feeds the local HUD and spectator encoder.
  await api.load({url:id+'.swf',...config,...(id==='rabbit'?{forceScale:true}:{}),preferredRenderer:id==='blade'||id==='rabbit'?'canvas':'wgpu-webgl'});
  ready=true;
  if(game==='blade'||game==='ice'||game==='box'||game==='rabbit')api.traceObserver=observe;
  if(halt)api.suspend();
  return !!surface()
 }
 function freeze(stop){
  if(halt===stop)return;
  halt=stop;
  if(!ready)return;
  if(stop){clear();api.suspend()}else{api.resume();wake()}
 }
 function volume(amount){level=amount;mute(muted)}
 function mute(on){
  muted=on;if(output)output.gain.value=muted?0:level
 }
 function end(){
  sample=present=null;clear();halt=true;ready=false;
  if(tap)tap.onaudioprocess=null;
  try{api?.suspend();player?.remove()}catch{}
  if(audio?.state!=='closed')audio?.close().catch(()=>{});
  canvas=api=player=null
 }
 const typing=()=>!!player?.shadowRoot?.activeElement?.matches?.('input,textarea,[contenteditable="true"]');
 window.duoMovie={load,share,riverMove,riverHold,riverScene:()=>riverScene,pad,rawKey,hostKey,typing,popup:()=>popup,statue:side=>statues[side],clearStatues,tap:tapAt,surface,wake,freeze,mute,volume,clear,end};
})();
