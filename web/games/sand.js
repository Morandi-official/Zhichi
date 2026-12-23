// The local game frame owns simulation on the playing device. There is no second copy
// advancing on the room service or viewer.
import {create,input,view,step,bot} from './flash/state.js';
import {mountNativeSand} from './sand-native.js';
function mount(board,fx,opt){
 if(opt.nativeSand)return mountNativeSand(board,fx,opt);
 const wrap=document.createElement('div');
 wrap.className='sand-wrap';
 const frame=document.createElement('iframe');
 frame.title=opt.classic?'沙桶消消乐':'沙画消消消';
 frame.allow="camera 'none'; microphone 'none'; geolocation 'none'";
 frame.setAttribute('referrerpolicy','no-referrer');
 const status=document.createElement('div');
 status.className='sand-load';
 status.setAttribute('role','status');
 status.textContent='正在装好彩沙…';
 let game,interval,paused=false,audio=null,level=opt.sound.gameVolume?.()??.65;
 const api=fx.sand={
  canvas:null,ready:false,onFrame:null,
  share(fn){audio=fn;game?.stream(fn)},
  volume(v){level=v;game?.volume(v)},
  close(){
   clearInterval(interval);
   api.ready=false;api.onFrame=audio=null;
   game?.close();game=null;api.canvas=null;
   wrap.remove();fx.mem.freeze=null
  }
 };
 fx.mem.freeze=on=>{paused=on;game?.hold(on)};
 const start=performance.now();
 function check(){
  const ctrl=frame.contentWindow?.sandControl;
  if(ctrl&&!game){
   game=ctrl;
   game.volume(level);game.hold(paused);game.stream(audio);
   game.draw(()=>{if(api.ready)api.onFrame?.(performance.now())})
  }
  if(ctrl?.ready){
   api.canvas=frame.contentDocument.getElementById('GameCanvas');
   if(api.canvas){
    api.ready=true;status.remove();clearInterval(interval);
    if(ctrl.saveError)opt.notice('存储空间不可用，本次进度可能无法保存');
    return
   }
  }
  if(ctrl?.error||performance.now()-start>45000){
   clearInterval(interval);
   status.textContent='游戏未能载入，请从左上角菜单退出后重试'
  }
 }
 frame.src=opt.classic?'sand/runtime.html':'sand/runtime.html#world';
 wrap.append(frame,status);board.after(wrap);
 interval=setInterval(check,80)
}
export default {
 id:'sand',name:'沙画消消消',tagline:'收集彩沙，点亮你的像素图鉴',genre:'益智',accent:'#ffbc65',
 duration:'2,500 关',stage:[750,1334],single:true,landscape:false,coop:false,
 rules:[
  '点下方的彩桶送上传送带。经过沙画底部时，桶会自动吸走同色沙粒，数字归零就能腾出位置。',
  '先看沙画最下方露出的颜色，给即将落下的沙子留出空位。装完所有沙子就能过关。',
  '新版可在图鉴中自由选关，同色小桶凑齐三个即可合成。两个版本分别在本机保存进度。点右上角可邀请好友观战。'
 ],
 hint:'优先收集底部的颜色',mount,create,input,view,step,bot,
 draw(){},touch(){},dispose(fx){fx.sand?.close();fx.sand=null}
}
