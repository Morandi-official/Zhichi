import {playbackGain} from '../gain.js';
// The local game frame owns simulation on the playing device. There is no second copy
// advancing on the room service or viewer.
import {recoveryAdmin} from './sand-admin.js';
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
 const frame=document.createElement('iframe');
 if(opt.sandReason)frame.dataset.sandReason=opt.sandReason;
 frame.title='沙画消消消';
 frame.allow="camera 'none'; microphone 'none'; geolocation 'none'";
 frame.setAttribute('referrerpolicy','no-referrer');
 frame.setAttribute('data-active','');
 frame.src='sand/runtime.html#world';
 status.textContent='正在装好彩沙…';
 wrap.append(status,frame);
 const world={frame,ctrl:null,canvas:null};
 let paused=false,closed=false,audio=null,level=opt.sound.gameVolume?.()??1;
 // The authenticated socket belongs to the parent. Only the active
 // main game may redeem, and only one request may be in flight.
 const rewards=fx.solo&&typeof opt.sandRedeem==='function';
 let pending=null,admin;
 function finish(status,id,coins){
  if(!pending)return;
  const {request,timer}=pending;
  pending=null;clearTimeout(timer);
  const reply={t:'sandReward',request,status};
  if(status==='ok')Object.assign(reply,{id,coins});
  try{world.frame.contentWindow?.postMessage(reply,location.origin)}catch{}
 }
 function redeem(e){
  if(closed||!api.ready||pending||e.origin!==location.origin||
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
  share(fn){if(!closed){audio=fn;world.ctrl?.stream(fn)}},
  volume(v){if(!closed){level=v;world.ctrl?.volume(playbackGain(v))}},
  close(){
   if(closed)return;
   closed=true;admin?.close();clearInterval(interval);
   if(rewards)window.removeEventListener('message',redeem);
   finish('offline');
   api.ready=false;api.onFrame=audio=api.canvas=null;
   if(!paused)flush();
   world.ctrl?.close();
   wrap.remove();fx.mem.freeze=null
  }
 };
 function flush(){
  if(!world.canvas)return true;
  try{if(world.ctrl.flushWallet?.()!==false)return true}catch{}
  opt.notice?.('余额未能保存，请检查设备存储空间');
  return false
 }
 fx.mem.freeze=on=>{
  if(on&&!paused)flush();
  paused=on;world.ctrl?.hold(on)
 };
 board.after(wrap);
 const start=performance.now();
 const interval=setInterval(()=>{
  if(closed)return;
  const ctrl=frame.contentWindow?.sandControl;
  if(ctrl&&!world.ctrl){
   world.ctrl=ctrl;
   ctrl.volume(playbackGain(level));ctrl.stream(audio);
   ctrl.draw(()=>{if(api.ready&&!paused)api.onFrame?.(performance.now())});
   ctrl.hold(paused)
  }
  if(ctrl?.ready&&!ctrl.error){
   world.canvas=frame.contentDocument.getElementById('GameCanvas');
   if(world.canvas){
    clearInterval(interval);
    api.canvas=world.canvas;api.ready=true;status.hidden=true;
    admin=recoveryAdmin(g=>!paused&&!closed&&!pending&&ctrl.grant?.(g));
    if(rewards)window.addEventListener('message',redeem);
    if(ctrl.saveError)opt.notice?.('存储空间不可用，本次进度可能无法保存');
    return
   }
  }
  if(ctrl?.error||performance.now()-start>45000){
   clearInterval(interval);
   ctrl?.hold(true);
   status.textContent='游戏未能载入，请从左上角菜单退出后重试'
  }
 },80)
}
export default {
 id:'sand',name:'沙画消消消',tagline:'收集彩沙，点亮你的像素图鉴',genre:'益智',accent:'#ffbc65',
 duration:'2,500 关',stage:[750,1334],single:true,landscape:false,coop:false,
 rules:[
  '点下方的彩桶送上传送带。经过沙画底部时，桶会自动吸走同色沙粒，数字归零就能腾出位置。',
  '先看沙画最下方露出的颜色，给即将落下的沙子留出空位。装完所有沙子就能过关。',
  '从每列最前排取桶，后排自动补位。依次过关点亮图鉴，已通关的沙画可重玩。'
 ],
 hint:'优先收集底部的颜色',mount,create,input,view,step,bot,
 draw(){},touch(){},dispose(fx){fx.sand?.close();fx.sand=null}
}
