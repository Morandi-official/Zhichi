// Store only catalog IDs. Carry forward existing positions when games change.
export function gameOrder(value,ids){
 const rest=new Set(ids),out=[];
 if(Array.isArray(value))for(const key of value)if(rest.delete(key))out.push(key);
 return [...out,...rest];
}

export function editOrder(root,dialog,ids){
 const list=root.querySelector('.order-list'),ac=new AbortController(),opts={signal:ac.signal};
 let drag,raf;
 const rows=()=>[...list.children];
 const publish=()=>{
   const all=rows();
   dialog.order=all.map((row,i)=>{
     row.querySelector('.rank').textContent=i+1;
     row.querySelector('[data-step="-1"]').disabled=i===0;
     row.querySelector('[data-step="1"]').disabled=i===all.length-1;
     return row.dataset.game;
   });
 };
 function restore(order){
   const all=rows();
   for(const id of order)list.append(all.find(el=>el.dataset.game===id));
   publish();
 }
 function stop(cancel){
   if(!drag)return;
   cancelAnimationFrame(raf);
   const {handle,id,row,initial}=drag;drag=null;
   if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
   row.classList.remove('sorting');row.style.transform='';
   if(cancel)restore(initial);
 }
 function frame(){
   if(!drag)return;
   const {y,row,offset}=drag,rect=list.getBoundingClientRect();
   const edge=Math.min(48,rect.height/4);
   const dy=y>rect.bottom-edge?y-rect.bottom+edge:y<rect.top+edge?y-rect.top-edge:0;
   list.scrollTop+=Math.max(-10,Math.min(10,dy*.32));
   const h=row.offsetHeight,center=y-offset+h/2;
   // Move siblings, never detach the captured pointer target.
   const all=rows(),index=all.indexOf(row);
   let pos=Math.max(0,Math.min(all.length-1,Math.floor((center-rect.top+list.scrollTop)/h)));
   for(let i=index;i<pos;i++)list.insertBefore(row.nextElementSibling,row);
   for(let i=index;i>pos;i--)list.insertBefore(row.previousElementSibling,row.nextElementSibling);
   if(index!==pos)publish();
   const top=rect.top+pos*h-list.scrollTop;
   row.style.transform='translateY('+(Math.max(rect.top,Math.min(rect.bottom-h,y-offset))-top)+'px)';
   raf=requestAnimationFrame(frame);
 }
 list.addEventListener('pointerdown',e=>{
   const handle=e.target.closest('.order-grip');
   if(!handle||drag||e.button!==0||!e.isPrimary)return;
   const row=handle.parentElement;
   e.preventDefault();handle.setPointerCapture(e.pointerId);
   drag={row,handle,id:e.pointerId,y:e.clientY,offset:e.clientY-row.getBoundingClientRect().top,initial:dialog.order.slice()};
   row.classList.add('sorting');frame();
 },opts);
 list.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)drag.y=e.clientY},opts);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])list.addEventListener(type,e=>{
   if(drag?.id!==e.pointerId)return;
   if(type==='pointerup'){cancelAnimationFrame(raf);drag.y=e.clientY;frame()}
   stop(type!=='pointerup');
 },opts);
 list.addEventListener('click',e=>{
   const b=e.target.closest('[data-step]');if(!b||drag||b.disabled)return;
   const row=b.parentElement,up=b.dataset.step==='-1';
   if(up)list.insertBefore(row,row.previousElementSibling);
   else list.insertBefore(row.nextElementSibling,row);
   publish();row.scrollIntoView({block:'nearest'});
   (b.disabled?row.querySelector('[data-step]:enabled'):b)?.focus({preventScroll:true});
 },opts);
 root.querySelector('[data-reset-order]').addEventListener('click',()=>{stop(false);restore(ids);list.scrollTop=0},opts);
 window.addEventListener('blur',()=>stop(true),opts);
 publish();
 return ()=>{stop(false);ac.abort()};
}
