(()=>{
 'use strict';
 const status=document.getElementById('feedback');
 let timer;
 function message(text){
  status.textContent=text;status.hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>status.hidden=true,2100)
 }
 if(location.hash==='#world'){
  import('./gallery.js').then(m=>m.boot()).catch(error=>{
   console.error(error);window.dispatchEvent(new Event('sand-error'))
  });
  return
 }
 // The archive references a browser portal. No portal code or external
 // accounts run in the game frame. Keep failed-action callbacks responsive.
 window.adsMgr={
  showVideoAd(done,fail){message('离线游戏暂不支持视频奖励');fail?.()},
  showMoreGame(){message('退出本局可选择其他游戏')},
  showInsterAd(){}
 };
 document.addEventListener('contextmenu',event=>event.preventDefault());
 Promise.all([System.import('./application.js'),System.import('cc')]).then(async ([app,cc])=>{
  const engine=new app.Application();
  await engine.init(cc);
  await engine.start();
  window.sandGame=cc.game;
  window.sandDirector=cc.director;
  window.sandAfterDraw=cc.Director.EVENT_AFTER_DRAW;
  window.dispatchEvent(new Event('sand-ready'))
 }).catch(err=>{
  console.error(err);
  message('游戏加载失败，请退出后重试');
  window.dispatchEvent(new Event('sand-error'))
 })
})();
