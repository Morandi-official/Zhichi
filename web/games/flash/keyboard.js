// Map physical keys to the same seat-local bits used by touch. The SWF
// bridge translates those bits into the original one- or two-player keys.
const movement={ArrowUp:1,ArrowDown:2,ArrowLeft:4,ArrowRight:8,KeyW:1,KeyS:2,KeyA:4,KeyD:8};
const buttons={
 blade:{Comma:16,Period:32,KeyG:16,KeyH:32,KeyJ:16,KeyK:32,KeyL:48},
 ice:{Space:16,Enter:16,KeyF:16,KeyJ:16},
 box:{Space:16,Slash:16,KeyJ:16,Period:32,KeyE:32,Comma:64,KeyQ:64},
 papa:{Space:16,KeyJ:16,KeyK:1},
 slime:{Space:16,KeyJ:1,KeyK:2}
};
const actions={
 blade:'逗号或 G 攻击，句号或 H 跳跃。同时按两键可发动必杀，也可用 J、K、L 分别攻击、跳跃、必杀。房主按空格暂停，搭档按空格跳跃。',
 ice:'空格、回车、F 或 J 造冰与破冰。换向时优先使用最后按下的方向。',
 box:'空格、斜杠或 J 射击。逗号或 Q 切到上一把，句号或 E 切到下一把。',
 papa:'空格或 J 攻击，↑、W 或 K 跳跃，↓ 或 S 下蹲。按 P 打开菜单，点画面中的继续返回游戏。',
 slime:'↑、W 或 J 跳跃，↓、S 或 K 压扁。按空格从暂停或画质设置恢复，按 P 暂停。'
};
export function keyboardHelp(id){
 if(!Object.hasOwn(actions,id))return [];
 return ['外接键盘可用方向键或 WASD 移动。'+(id==='papa'||id==='slime'?'':'只有房主可以按 P 暂停。'),actions[id]]
}

// Give the keyboard only the axes it is actually using. Releasing a key
// restores a held touch direction. Ice accepts just one direction at a time.
export function mergeKeys(id,touch,keys){
 const axes=id==='ice'&&(keys&15)?15:((keys&3?3:0)|(keys&12?12:0));
 return (touch&~axes)|keys
}
const legacy={13:'Enter',19:'Pause',32:'Space',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',188:'Comma',190:'Period',191:'Slash'};
const names={' ':'Space',Spacebar:'Space',',':'Comma','.':'Period','/':'Slash',Up:'ArrowUp',Down:'ArrowDown',Left:'ArrowLeft',Right:'ArrowRight'};
function physical(e){
 if(e.code==='NumpadEnter')return 'Enter';
 if(e.code&&e.code!=='Unidentified'&&e.code!=='Unknown'&&!e.code.startsWith('Numpad'))return e.code;
 // Some Android WebViews report only key or the legacy DOM keyCode.
 const key=e.key;
 if(key&&key!=='Unidentified'){
  if(/^[a-z]$/i.test(key))return 'Key'+key.toUpperCase();
  return names[key]||key
 }
 const n=e.keyCode||e.which;
 return n>=65&&n<=90?'Key'+String.fromCharCode(n):legacy[n]
}
function mapped(id,host,code){
 if(!host&&(id==='papa'||id==='slime'))return 0;
 if(code==='KeyP'||code==='Pause')return host?(id==='ice'||id==='blade'?64:128):0;
 if(id==='blade'&&code==='Space')return host?64:32;
 return (movement[code]||buttons[id][code])|0
}
function editable(node){
 return !!node&&(node.isContentEditable||node.id==='virtual-keyboard'||
  /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(node.tagName)||
  node.closest?.('[role="textbox"],[role="combobox"],[role="button"],[contenteditable="true"]'))
}
function typing(e,doc){
 if(e.composedPath?.().some(editable)||editable(e.target))return true;
 // Ruffle focuses input#virtual-keyboard inside its player shadow tree
 // for text entry. Outside the shadow tree event.target is just the player.
 for(let el=doc?.activeElement;el;el=el.shadowRoot?.activeElement)if(editable(el))return true;
 return false
}

export function bindKeyboard(id,{host,send,enabled=()=>true,target=window}){
 if(!Object.hasOwn(buttons,id))throw Error('Unknown Flash game');
 const pressed=new Map();
 let child=null,closed=false,mask=0,composing=false,forwarding=false;
 function publish(next,cancel){
  if(next===mask)return;
  mask=next;forwarding=true;
  try{send(next,cancel)}finally{forwarding=false}
 }
 function reset(){
  pressed.clear();composing=false;publish(0,true)
 }
 function key(e){
  // The iframe also receives synthetic keyboard events from bridge.pad().
  // Let those reach Ruffle exactly once, without feeding them back upstream.
  if(closed||forwarding||child&&e.currentTarget===child&&e.isTrusted===false)return;
  const down=e.type==='keydown',code=physical(e),bits=mapped(id,host,code);
  if(!bits)return;
  if(composing||e.isComposing||e.keyCode===229||e.key==='Process'||e.key==='Dead'||
     typing(e,e.currentTarget?.document)){
   if(pressed.size)reset();
   return
  }
  // Preserve shortcuts, but still release a key held before the modifier.
  const shortcut=e.ctrlKey||e.altKey||e.metaKey||e.defaultPrevented;
  if(!enabled()){
   if(pressed.size)reset();
   // A host may still have focus inside Ruffle while a top-level sheet
   // is open. Keep native gameplay keys from bypassing the overlay.
   if(!shortcut&&child&&e.currentTarget===child){e.preventDefault();e.stopImmediatePropagation()}
   return
  }
  if(shortcut&&(down||!pressed.has(code)))return;
  if(!shortcut){e.preventDefault();e.stopImmediatePropagation()}
  if(down){
   if(e.repeat||pressed.has(code))return;
   pressed.set(code,bits)
  }else if(!pressed.delete(code))return;
  let next=0;
  // Map order gives the latest direction priority. Releasing it falls
  // back to the previous one, even across WASD / arrow-key aliases.
  for(const value of pressed.values())next=mergeKeys(id,next,value);
  publish(next,false)
 }
 function blur(){
  // A press can synchronously focus the movie, moving keyboard ownership
  // from the main window to the child. Its release then arrives there.
  if(!forwarding)reset()
 }
 function focus(e){if(typing(e,e.currentTarget?.document)&&pressed.size)reset()}
 function visibility(e){if(e.currentTarget.hidden||e.currentTarget.visibilityState==='hidden')reset()}
 function beginComposition(){reset();composing=true}
 function endComposition(){composing=false}
 function listen(w,add){
  if(!w)return;
  const op=add?'addEventListener':'removeEventListener';
  w[op]('keydown',key,true);w[op]('keyup',key,true);
  w[op]('focusin',focus,true);w[op]('blur',blur);
  w[op]('compositionstart',beginComposition,true);w[op]('compositionend',endComposition,true);
  w[op]('pagehide',reset);
  w.document?.[op]('visibilitychange',visibility)
 }
 listen(target,true);
 return {
  get mask(){return mask},
  reset,
  attach(w){
   if(closed)return;
   reset();listen(child,false);
   child=w===target?null:w;listen(child,true)
  },
  dispose(){
   if(closed)return;
   closed=true;listen(target,false);listen(child,false);child=null;reset()
  }
 }
}
