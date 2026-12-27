import {playbackGain} from '../gain.js';
// The local game frame owns simulation on the playing device. There is no second copy
// advancing on the room service or viewer.
import {playSand} from './sand-session.js';
import {create,input,view,step,bot} from './flash/state.js';
function mount(board,fx,opt){
 return playSand(board,fx,opt,mountWeb)
}
function mountWeb(board,fx,opt){
 const wrap=document.createElement('div');
 wrap.className='sand-wrap';
 const status=document.createElement('div');
 status.className='sand-load';
 status.setAttribute('role','status');
 const back=document.createElement('button');
 back.type='button';back.hidden=true;
 back.setAttribute('data-sand-return','');
 back.textContent='返回主线';
 wrap.append(status,back);
 let classic=null,active=null,interval,paused=false,closed=false,audio=null,level=opt.sound.gameVolume?.()??1;
 function createFrame(isClassic){
  const frame=document.createElement('iframe');
  if(isClassic)frame.setAttribute('data-classic','');
  else if(opt.sandReason)frame.dataset.sandReason=opt.sandReason;
  frame.title=isClassic?'沙桶消消乐':'沙画消消消';
  frame.allow="camera 'none'; microphone 'none'; geolocation 'none'";
  frame.setAttribute('referrerpolicy','no-referrer');
  frame.src=isClassic?'sand/runtime.html':'sand/runtime.html#world';
  wrap.append(frame);
  return {frame,ctrl:null,canvas:null}
 }
 // The authenticated socket belongs to the parent. Only the active
 // main game may redeem, and only one request may be in flight.
 const rewards=fx.solo&&typeof opt.sandRedeem==='function';
 let pending=null;
 function finish(status,id,coins){
  if(!pending)return;
  const {request,timer}=pending;
  pending=null;clearTimeout(timer);
  const reply={t:'sandReward',request,status};
  if(status==='ok')Object.assign(reply,{id,coins});
  try{world.frame.contentWindow?.postMessage(reply,location.origin)}catch{}
 }
 function redeem(e){
  if(active!==world||!api.ready||pending||e.origin!==location.origin||
     e.source!==world.frame.contentWindow||e.data?.t!=='sandRedeem')return;
  const {code,request}=e.data;
  if(typeof code!=='string'||!/^[A-Z0-9]{16}$/.test(code)||
    typeof request!=='string'||!/^[a-f0-9]{32}$/.test(request))return;
  pending={request,timer:setTimeout(()=>finish('offline'),5000)};
  try{if(opt.sandRedeem(code,request))return}catch{}
  finish('offline')
 }
 const api=fx.sand={
  offline(){finish('offline')},
  reward(m){
   if(!pending||m.request!==pending.request)return;
   const {status,id,coins}=m;
   if(status==='ok'&&typeof id==='string'&&/^(?:[0-9]{3}|[1-9][0-9]{3})$/.test(id)&&id!=='000'&&
     Number.isSafeInteger(coins)&&coins>0&&coins<=2147483647)return finish(status,id,coins);
   finish(['used','invalid','limited','offline'].includes(status)?status:'offline')
  },
  canvas:null,ready:false,onFrame:null,
  share(fn){audio=fn;active?.ctrl?.stream(fn)},
  volume(v){level=v;active?.ctrl?.volume(playbackGain(v))},
  close(){
   if(closed)return;
   closed=true;clearInterval(interval);
   if(rewards)window.removeEventListener('message',redeem);
   finish('offline');
   api.ready=false;api.onFrame=audio=api.canvas=null;
   if(!paused)flush();
   active=null;
   if(world.ctrl)world.ctrl.classic=null;
   world.ctrl?.close();classic?.ctrl?.close();
   wrap.remove();fx.mem.freeze=null
  }
 };
 function flush(){
  if(!active?.canvas)return true;
  try{if(active.ctrl.flushWallet?.()!==false)return true}catch{}
  opt.notice?.('余额未能保存，请检查设备存储空间');
  return false
 }
 fx.mem.freeze=on=>{
  if(on&&!paused)flush();
  paused=on;active?.ctrl?.hold(on)
 };
 function bind(slot){
  const ctrl=slot.ctrl;
  ctrl.volume(playbackGain(level));ctrl.stream(audio);
  ctrl.draw(()=>{if(active===slot&&api.ready&&!paused)api.onFrame?.(performance.now())});
  ctrl.hold(paused)
 }
 function ready(slot,switched){
  api.canvas=slot.canvas;
  api.ready=true;status.hidden=true;
  if(slot===world&&rewards)window.addEventListener('message',redeem);
  if(slot.ctrl.saveError)opt.notice?.('存储空间不可用，本次进度可能无法保存');
  if(switched)opt.sandSwitched?.()
 }
 // Keep the session and its spectator hooks. The hidden renderer keeps its
 // live puzzle and layout, but never ticks, plays or sends audio.
 function switchTo(isClassic){
  if(closed||paused||(active&&active===(isClassic?classic:world)))return;
  if(pending){opt.notice?.('请稍候，正在核对兑换码');return}
  // The wallet bridge accepts writes only while its engine is active.
  if(!flush())return;
  // Dismiss the classic confirmation via its own cancel action so its
  // pending flag and director are restored before we pause the game.
  if(!isClassic&&active?.canvas){
   active.frame.contentDocument.querySelector('.sand-checkout button[type="button"]')?.click()
  }
  const switched=!!active;
  clearInterval(interval);
  if(active){
   if(active===world&&rewards)window.removeEventListener('message',redeem);
   api.ready=false;api.canvas=null;
   const {frame,ctrl,canvas}=active;
   ctrl?.hold(true);ctrl?.draw(null);ctrl?.stream(null);
   frame.removeAttribute('data-active');
   if(!canvas){
    // Allow a clean retry after a cancelled or failed classic launch.
    ctrl?.close();frame.remove();classic=null
   }
  }
  const slot=active=isClassic?(classic??=createFrame(true)):world;
  const {frame}=slot;
  frame.setAttribute('data-active','');
  wrap.toggleAttribute('data-classic',isClassic);
  back.hidden=!isClassic;
  if(slot.canvas){
   slot.ctrl.reloadWallet?.();
   bind(slot);ready(slot,switched);
   return
  }
  status.hidden=false;status.textContent='正在装好彩沙…';
  const start=performance.now();
  interval=setInterval(()=>{
   if(active!==slot||closed)return;
   const ctrl=frame.contentWindow?.sandControl;
   if(ctrl&&!slot.ctrl){
    slot.ctrl=ctrl;
    if(slot===world)ctrl.classic=()=>{if(active===world&&api.ready)switchTo(true)};
    bind(slot)
   }
   if(ctrl?.ready&&!ctrl.error){
    slot.canvas=frame.contentDocument.getElementById('GameCanvas');
    if(slot.canvas){
     clearInterval(interval);ready(slot,switched);
     return
    }
   }
   if(ctrl?.error||performance.now()-start>45000){
    clearInterval(interval);
    ctrl?.hold(true);
    status.textContent=isClassic?'经典版未能载入，请返回主线后重试':'游戏未能载入，请从左上角菜单退出后重试'
   }
  },80)
 }
 const world=createFrame(false);
 board.after(wrap);
 back.onclick=()=>switchTo(false);
 switchTo(false)
}
export default {
 id:'sand',name:'沙画消消消',tagline:'收集彩沙，点亮你的像素图鉴',genre:'益智',accent:'#ffbc65',
 duration:'2,500 关',stage:[750,1334],single:true,landscape:false,coop:false,
 rules:[
  '点下方的彩桶送上传送带。经过沙画底部时，桶会自动吸走同色沙粒，数字归零就能腾出位置。',
  '先看沙画最下方露出的颜色，给即将落下的沙子留出空位。装完所有沙子就能过关。',
  '从每列最前排取桶，后排自动补位。依次过关点亮图鉴，已通关的沙画可重玩。点右上角「⋯」再选「经典 100」可切换，金币和磁铁共用，其他道具和进度分开。'
 ],
 hint:'优先收集底部的颜色',mount,create,input,view,step,bot,
 draw(){},touch(){},dispose(fx){fx.sand?.close();fx.sand=null}
}
