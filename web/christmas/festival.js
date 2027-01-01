"use strict";
// One document keeps the Android photo picker, room and system back gesture
// attached to the same host. The old tree is loaded only on the first visit.
let winterActive=false;
(()=>{
 const ny=window.newYear,home=document.getElementById('ny'),archive=document.getElementById('winter');
 const style=document.getElementById('winterStyle'),status=document.getElementById('seasonStatus');
 const title=document.title;
 let role='solo',send=()=>{},safe,closed=false,loading,winter,waiting=false,notice;
 let pose=null,photos=[];
 function show(message=''){
  clearTimeout(notice);status.textContent=message;status.hidden=!message
 }
 function load(){
  // Ordered classic scripts share lexical bindings. Stop at the first failed
  // file rather than executing the remainder against a partial scene.
  return (async()=>{
   for(const name of ['scene','plate','sky','flight','volume','gpu','effects','photos','view','duet','sleigh','stationery','post','main']){
    if(closed)return;
    await new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     script.onload=resolve;script.onerror=reject;
     script.src=name+'.js';document.body.append(script)
    })
   }
   winter=window.winterScene;
   winter.bind((op,value)=>{
    if(!winterActive||closed)return;
    if(op==='exit'&&role!=='guest')return leave();
    send(op,value)
   })
  })()
 }
 function leave(){
  waiting=false;pose=null;photos=[];show();
  if(!winterActive)return;
  winter.active(false);winter.role('solo');
  archive.hidden=true;style.media='not all';document.title=title;
  home.hidden=false;ny.active(true);ny.insets(safe);
  // A new photo generation prevents late fragments from reappearing after
  // a host leaves the archive. No photo bytes travel in New Year poses.
  if(role==='host')send('clear')
 }
 function followWinter(){
  if(!pose||!winterActive||role!=='guest')return;
  winter.follow(pose.c,Math.round(performance.now()-pose.at),pose.mail);pose=null
 }
 async function enter(){
  if(closed||waiting||winterActive)return;
  waiting=true;show('正在翻开 26年圣诞节…');
  try{
   await (loading??=load());
   if(closed||!waiting)return;
   waiting=false;show();
   ny.active(false);home.hidden=true;
   style.media='all';archive.hidden=false;
   winter.insets(safe);winter.active(true,pose?.c[0]);winter.role(role);
   for(const jpeg of photos)winter.append(jpeg);
   photos=[];followWinter();
   if(role==='host')send('change')
  }catch{
   if(closed)return;
   leave();show('回忆加载失败，请退出后重试');notice=setTimeout(show,3000)
  }
 }
 ny.bind({
  archive(){if(role!=='guest')enter()},
  exit(){if(!closed&&!winterActive)send('exit')},
  change(){if(!closed&&!winterActive&&role==='host')send('change')}
 });
 ny.role('solo');ny.active(true);
 window.starScene={
  bind(fn){send=fn},
  setClock:ny.setClock,
  setChime:ny.setChime,
  role(value){
   if(closed||value===role)return;
   if(waiting&&role==='guest')leave();
   role=value;photos=[];pose=null;
   ny.role(value);
   if(winterActive)winter.role(value)
  },
  year:()=>!winterActive,
  camera:()=>winterActive?winter.camera():ny.camera(),
  postClock:()=>winterActive?winter.postClock():-1,
  insets(s){safe=s;if(winterActive)winter.insets(s);else ny.insets(s)},
  dismissLayer(){
   if(waiting&&role!=='guest'){leave();return true}
   if(!winterActive)return ny.dismissLayer();
   if(winter.dismissLayer())return true;
   if(role==='guest')return false;
   leave();return true
  },
  follow(c,age,mail,year){
   if(closed||role!=='guest')return;
   if(year){
    if(waiting||winterActive)leave();
    ny.follow(c,age);return
   }
   pose={c,at:performance.now()-age,mail};
   if(winterActive)followWinter();else enter()
  },
  clear(){photos=[];if(winterActive)winter.clear()},
  append(jpeg){
   if(role!=='guest'||closed)return;
   if(winterActive)winter.append(jpeg);
   else if(waiting&&photos.length<5)photos.push(jpeg)
  },
  delivered(){if(winterActive)winter.delivered()},
  close(){
   closed=true;send=()=>{};waiting=false;show();photos=[];pose=null;
   ny.active(false);
   if(winterActive)winter.active(false);
   winter?.close()
  }
 }
})();
