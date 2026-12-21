// This panel never focuses an input. The caller owns dispatch into the live movie.
const actions={
 blade:['Comma','Period','KeyG','KeyH'],
 ice:['KeyW','KeyA','KeyS','KeyF'],
 box:['Comma','Period','Slash','KeyE'],
 papa:['KeyW','KeyA','KeyS','KeyD'],
 slime:['KeyW','KeyA','KeyS','KeyD']
}
// The movie always sees the room host as player one, even when the host
// occupies the room's second seat. A real text field needs literal letters.
const directions={KeyW:'ArrowUp',KeyA:'ArrowLeft',KeyS:'ArrowDown',KeyD:'ArrowRight'}
const aliases={
 blade:{KeyG:'Comma',KeyH:'Period'},
 ice:{KeyF:'Space'},
 box:{KeyE:'Period',KeyQ:'Comma',Space:'Slash'}
}
export function auxiliaryCode(id,code,{solo=false,typing=false,page='main'}={}){
 if(typing||solo&&page==='letters')return code
 if(solo&&id==='box'&&(code==='Space'||code==='Slash'))return 'Space'
 return directions[code]||aliases[id]?.[code]||code
}
const hints={
 blade:{KeyP:'暂停',Space:'继续',Comma:'攻击',Period:'跳跃'},
 ice:{KeyP:'暂停',Space:'造/破冰'},
 box:{KeyP:'暂停',Escape:'取消',Comma:'上一把',Period:'下一把',Slash:'射击',Space:'射击'},
 papa:{KeyP:'菜单',Space:'攻击',ArrowUp:'跳跃',ArrowDown:'下蹲'},
 slime:{KeyP:'暂停',Space:'恢复',ArrowUp:'跳跃',ArrowDown:'压扁'}
}
const arrows={ArrowUp:'上',ArrowDown:'下',ArrowLeft:'左',ArrowRight:'右'}
const weapons=['磁轨枪','手枪','微冲','霰弹枪','油桶','手雷','路障','地雷','火箭筒','炸药包']
export function auxiliaryHint(id,code,page,solo){
 if(page==='digits'&&id==='box'&&solo&&/^Digit\d$/.test(code))return weapons[+code[5]]
 if(page!=='main'||code==='Enter')return ''
 const key=auxiliaryCode(id,code,{solo,page})
 return hints[id]?.[key]||(key!==code&&arrows[key])||''
}
const symbols={
 Enter:'Enter',Space:'空格',KeyP:'P',Escape:'Esc',Tab:'Tab',ShiftLeft:'Shift',ControlLeft:'Ctrl',
 ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Backspace:'⌫',Comma:',',Period:'.',Slash:'/'
}
const spoken={
 Enter:'回车',Space:'空格',Escape:'Esc',Backspace:'退格',ArrowUp:'向上',ArrowDown:'向下',
 ArrowLeft:'向左',ArrowRight:'向右',Comma:'逗号',Period:'句号',Slash:'斜杠'
}
const glyph={
 grip:'M7 5h.1M7 12h.1M7 19h.1M14 5h.1M14 12h.1M14 19h.1',
 fold:'M5 12h14',close:'M6 6l12 12M18 6 6 18',
 expand:'M3 5h18v14H3z M7 9h.1m4.9 0h.1m4.9 0h.1M7 12h.1m4.9 0h.1m4.9 0h.1M8 15h8'
}
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyph[k]+'"/></svg>'
const button=(attr,title,content)=>'<button type="button" tabindex="-1" '+attr+' aria-label="'+title+'">'+content+'</button>'
const clamp=(value,lo,hi)=>Math.max(lo,Math.min(value,hi))
let activeClose

export function openGameKeyboard(id,send,closed,{solo=false,typing=()=>false}={}){
 activeClose?.()
 const stage=document.getElementById('stage')||document.body
 const panel=document.createElement('aside')
 panel.id='game-keyboard'
 panel.setAttribute('aria-label','辅助键盘')
 const sets={
  main:['Enter','Space','KeyP','Escape',...(actions[id]||actions.papa),
   'ShiftLeft','ControlLeft','ArrowUp','Tab','Backspace','ArrowLeft','ArrowDown','ArrowRight'],
  digits:[...'1234567890'].map(n=>'Digit'+n).concat(['Backspace','Enter','Comma','Period','Slash','Space']),
  letters:[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c=>'Key'+c).concat(['ShiftLeft','Space','Backspace','Enter'])
 }
 const pages={main:'常用',digits:'数字',letters:'ABC'}
 const touches=new Map(),held=new Map(),keys=new Map(),off=[]
 let page='main',folded=false,dead=false,dispatching=false,drag=null,side=0,heightRatio=0,observer
 let x=0,y=0,bounds,resizeFrame=0
 function on(el,type,fn,opts){
  el.addEventListener(type,fn,opts)
  off.push(()=>el.removeEventListener(type,fn,opts))
 }
 function keycap(code){
  const legend=symbols[code]||code.replace(/^(Key|Digit)/,'')
  const badge=auxiliaryHint(id,code,page,solo)
  const style=code==='Enter'?'go':/^Arrow/.test(code)?'arrow':/^(Backspace|Comma|Period|Slash)$/.test(code)?'symbol':''
  return button('data-code="'+code+'" class="'+style+'"',(spoken[code]||legend)+(badge?' '+badge:''),
   '<span>'+legend+'</span>'+(badge?'<small>'+badge+'</small>':''))
 }
 function render(){
  panel.className=(folded?'gk-folded':page==='letters'?'gk-wide':'')
  const head='<div class="gk-head">'+
   button('data-kb="grip"','拖动到屏幕边缘',icon('grip')+(folded?'':'<span>辅助键盘</span>'))+
   button('data-kb="fold"',folded?'展开键盘':'收起键盘',icon(folded?'expand':'fold'))+
   button('data-kb="close"','关闭键盘',icon('close'))+'</div>'
  panel.innerHTML=head+(folded?'':'<div class="gk-tabs">'+Object.keys(pages).map(k=>
   button('data-set="'+k+'" aria-pressed="'+(k===page)+'"',pages[k],'<span>'+pages[k]+'</span>')).join('')+
   '</div><div class="gk-keys">'+sets[page].map(keycap).join('')+'</div>')
  layout()
 }
 function place(){
  x=side?bounds.right:bounds.left
  y=bounds.top+heightRatio*(bounds.bottom-bounds.top)
  panel.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0)'
 }
 function layout(){
  if(dead)return
  const W=stage.clientWidth||innerWidth,H=stage.clientHeight||innerHeight
  const css=getComputedStyle(stage),turned=stage.classList.contains('turned')
  const read=k=>parseFloat(css.getPropertyValue(k))||0
  const safe=k=>Math.max(Number(window.duoSafeInsets?.[k])||0,read('--cutout-'+k))
  const L=Math.max(read('--button-left'),safe(turned?'top':'left'))
  const R=Math.max(read('--button-right'),safe(turned?'bottom':'right'))
  const T=Math.max(read('--button-top'),safe(turned?'right':'top'))
  const B=safe(turned?'left':'bottom')
  const top=T+(read('--game-button')||40)+H*.012+7
  // All pages use the same key size, leaving room for the widest letter page.
  const scale=Math.max(.4,Math.min((H-top-B-7)/320,(W-L-R-14)/284,
   Math.max(.79,Math.min((W-L-R)/750,H/365))))
  panel.style.setProperty('--gk-unit',scale+'px')
  const left=L+7,right=Math.max(left,W-R-7-panel.offsetWidth)
  const bottom=Math.max(top,H-B-7-panel.offsetHeight)
  bounds={left,right,top,bottom,turned}
  place()
 }
 function resize(){
  if(!resizeFrame)resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;layout()})
 }
 function point(e){
  const rect=stage.getBoundingClientRect()
  return bounds.turned?[e.clientY-rect.top,rect.right-e.clientX]:[e.clientX-rect.left,e.clientY-rect.top]
 }
 function press(b){
  // Pin the destination until release. The game may change focus in
  // response to a press, and multiple buttons can share one action.
  const prev=held.get(b)
  if(prev){prev.count++;return}
  const k=auxiliaryCode(id,b.dataset.code,{solo,typing:typing(),page}),n=keys.get(k)||0
  held.set(b,{k,count:1})
  keys.set(k,n+1)
  b.classList.add('gk-down')
  if(!n){
   // Focusing Ruffle's iframe can synchronously blur the outer window.
   // It must not generate a keyup in the middle of this keydown.
   dispatching=true
   try{send(k,true)}finally{dispatching=false}
  }
 }
 function release(b){
  const down=held.get(b)
  if(!down||--down.count)return
  const {k}=down,n=keys.get(k)
  held.delete(b)
  b.classList.remove('gk-down')
  if(n>1){keys.set(k,n-1);return}
  keys.delete(k)
  send(k,false)
 }
 function reset(){
  drag=null
  const releaseKeys=[...keys.keys()]
  touches.clear();held.clear();keys.clear()
  for(const b of panel.querySelectorAll('.gk-down'))b.classList.remove('gk-down')
  for(const k of releaseKeys)send(k,false)
 }
 function close(){
  if(dead)return
  dead=true
  if(activeClose===close)activeClose=null
  observer?.disconnect()
  if(resizeFrame)cancelAnimationFrame(resizeFrame)
  off.forEach(remove=>remove())
  try{reset()}finally{panel.remove();closed?.()}
 }
 function control(b){
  if(b.dataset.kb==='close'){close();return}
  if(b.dataset.kb==='grip')return
  reset()
  if(b.dataset.kb==='fold')folded=!folded
  else if(b.dataset.set)page=b.dataset.set
  render()
 }
 function consume(e){
  if(e.cancelable)e.preventDefault()
  e.stopPropagation()
 }
 function down(e){
  consume(e)
  const b=e.target.closest('button')
  if(!b||e.button!==0||touches.has(e.pointerId))return
  // Capture on the panel: even an outside release cannot reach the canvas.
  try{panel.setPointerCapture(e.pointerId)}catch{}
  touches.set(e.pointerId,b)
  if(b.dataset.code)press(b)
  else if(b.dataset.kb==='grip'&&!drag){
   const [px,py]=point(e)
   drag={id:e.pointerId,dx:px-x,dy:py-y}
  }
 }
 function move(e){
  consume(e)
  if(!drag||drag.id!==e.pointerId)return
  const [px,py]=point(e)
  side=+(px-drag.dx>(bounds.left+bounds.right)/2)
  heightRatio=clamp((py-drag.dy-bounds.top)/Math.max(1,bounds.bottom-bounds.top),0,1)
  place()
 }
 function up(e){
  consume(e)
  const b=touches.get(e.pointerId)
  if(!b)return
  touches.delete(e.pointerId)
  if(drag?.id===e.pointerId){drag=null;return}
  if(b.dataset.code){release(b);return}
  if(e.type!=='pointerup')return
  const q=b.getBoundingClientRect()
  if(e.clientX>=q.left&&e.clientX<=q.right&&e.clientY>=q.top&&e.clientY<=q.bottom)control(b)
 }
 on(panel,'pointerdown',down)
 on(panel,'pointermove',move)
 for(const name of ['pointerup','pointercancel','lostpointercapture'])on(panel,name,up)
 // A touch can synthesize a click after a fold or close has removed its
 // target. Suppress that compatibility click at the source, before the
 // browser can retarget it to a control beneath the former keyboard.
 on(panel,'touchstart',consume,{passive:false})
 for(const name of ['mousedown','mouseup','contextmenu','dragstart','dblclick','selectstart'])on(panel,name,consume)
 // Screen readers may activate without a preceding pointer sequence.
 on(panel,'click',e=>{
  consume(e)
  const b=e.target.closest('button')
  if(!b||e.detail!==0)return
  if(b.dataset.code){press(b);release(b)}else control(b)
 })
 on(document,'visibilitychange',()=>{if(document.hidden)reset()})
 on(window,'blur',()=>{if(!dispatching)reset()})
 on(window,'pagehide',reset)
 on(window,'resize',resize)
 if(typeof ResizeObserver==='function'){
  observer=new ResizeObserver(resize);observer.observe(stage)
 }
 activeClose=close
 stage.appendChild(panel)
 render()
 return close
}
