// The recorder owns just one pointer. Moving outside the button must still
// deliver the release, but interruption or loss of capture discards the clip.
export function bindDayHold(button,{start,preview,end}){
 const doc=button.ownerDocument,win=doc.defaultView;
 let hold=null;
 const listeners=[];
 function on(target,type,fn){
  target.addEventListener(type,fn);
  listeners.push(()=>target.removeEventListener(type,fn))
 }
 function clear(){
  const old=hold;hold=null;
  if(old?.id!=null&&button.hasPointerCapture(old.id))button.releasePointerCapture(old.id)
 }
 function finish(abort){
  if(!hold)return;
  clear();
  end(abort)
 }
 const abort=()=>finish(true);
 function down(e){
  if(hold||button.disabled||e.button!==0||e.isPrimary===false)return;
  e.preventDefault();
  try{button.setPointerCapture(e.pointerId)}catch{return}
  hold={id:e.pointerId,y:e.clientY,cancel:false};
  if(!start())clear()
 }
 function move(e){
  if(!hold||hold.id!==e.pointerId)return;
  // Hysteresis avoids flicker when hovering at the cancel boundary.
  const cancel=hold.y-e.clientY>=(hold.cancel?40:56);
  if(cancel!==hold.cancel){hold.cancel=cancel;preview(cancel)}
 }
 on(button,'pointerdown',down);
 on(button,'pointermove',move);
 on(button,'pointerup',e=>{
  if(hold?.id!==e.pointerId)return;
  move(e);finish(hold.cancel)
 });
 for(const type of ['lostpointercapture','pointercancel'])
  on(button,type,e=>{if(hold?.id===e.pointerId)abort()});
 on(button,'contextmenu',e=>e.preventDefault());
 on(button,'keydown',e=>{
  if(button.disabled||e.repeat||hold||![' ','Enter'].includes(e.key))return;
  e.preventDefault();hold={key:e.key};if(!start())clear()
 });
 on(button,'keyup',e=>{if(hold?.key===e.key){e.preventDefault();finish(false)}});
 on(button,'blur',()=>{if(hold?.key)abort()});
 on(win,'blur',abort);
 on(win,'pagehide',abort);
 on(doc,'visibilitychange',()=>{if(doc.hidden)abort()});
 return {clear,destroy(){clear();for(const remove of listeners)remove()}}
}
