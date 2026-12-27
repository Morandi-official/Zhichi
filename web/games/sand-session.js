import {playbackGain} from '../gain.js';
import {nativeSandReady,mountNativeSand,sandHidden} from './sand-native.js';
import {watchPasses} from './sand-grant.js';
import {SandLedger,walletPort} from './sand-wallet.js';
import {giftWindow} from '../sand/gifts.js';

const launchFlag='duo_sand_launch';
// The CI bundle already embeds the manifest version code. A marker left
// after a killed process applies once to that exact build only.
export function beginSandLaunch(storage,build=typeof __DUO_BUILD__==='number'?__DUO_BUILD__:'dev'){
 const generation='unity-build-'+build;
 if(storage.getItem(launchFlag)===generation){
  storage.removeItem(launchFlag);
  return false
 }
 storage.setItem(launchFlag,generation);
 return true
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// The native board owns the entire simulation. No Canvas game is running
// underneath Unity. Cocos is instantiated lazily, only for the classic game.
export function playSand(board,fx,opt,compat){
 if(!nativeSandReady()||typeof window.Duo?.sandWallet!=='function')return compat(board,fx,opt);
 const arena=board.parentElement,head=arena.parentElement.querySelector('.playhead');
 const label=head.querySelector('b'),oldTitle=label.textContent;
 const notify=text=>opt.notice?.(text);
 try{
  // If Android killed the previous process inside the player during startup,
  // let the next invocation open the local recovery game once.
  if(!beginSandLaunch(localStorage)){
   notify('上次加载中断，已临时使用兼容模式');
   return compat(board,fx,opt)
  }
 }catch{return compat(board,fx,opt)}
 let closed=false,held=false,mode='boot',pending=null,dialog,active,port,wrap,classic,watch;
 let passes;
 let gain=opt.sound?.gameVolume?.()??1;
 const ledger=new SandLedger(localStorage);
 const player={mem:{}};
 label.classList.add('sand-options');
 label.innerHTML='<button type="button" disabled>经典 100</button><button type="button" disabled>福利兑换</button>';
 const [old,gift]=label.querySelectorAll('button');
 const setMode=name=>{
  mode=name;
  opt.sandPaused?.(!['main','classic'].includes(name));
  old.textContent=name==='classic'?'返回主线':'经典 100';
  old.disabled=name!=='main'&&name!=='classic';
  gift.disabled=name!=='main';
  head.dataset.engine=name==='classic'?'classic':'unity'
 };
 function finish(answer){
  if(!pending)return;
  clearTimeout(pending.timer);const resolve=pending.resolve;pending=null;resolve(answer)
 }
 function redeem(code,request){
  if(mode!=='gift'||pending||closed)return Promise.resolve({status:'offline'});
  return new Promise(resolve=>{
   pending={resolve,request,timer:setTimeout(()=>finish({status:'offline'}),5400)};
   if(!opt.sandRedeem?.(code,request))finish({status:'offline'})
  })
 }
 function flush(){
  if(!classic?.ready)return;
  classic.frame.contentDocument.querySelector('.sand-checkout button[type="button"]')?.click();
  if(classic.ctrl.flushWallet?.()===false)throw Error('storage')
 }
 function close(){
  if(closed)return;
  closed=true;passes?.close();clearInterval(watch);finish({status:'offline'});port?.close();
  if(window.sandRedeem===redeem)delete window.sandRedeem;
  if(mode==='classic')try{flush()}catch{}
  dialog?.remove();classic?.ctrl?.close();wrap?.remove();player.sand?.close();
  label.classList.remove('sand-options');label.textContent=oldTitle;
  delete head.dataset.engine;fx.mem.freeze=null;
  try{localStorage.removeItem(launchFlag)}catch{}
 }
 function fail(token,reason=32){
  if(closed)return;
  opt.endSandShare?.();close();
  const code='S'+(Number.isInteger(reason)&&reason>=10&&reason<=46?reason:30);
  notify('沙画已切换到兼容模式（'+code+'），两种模式的存档独立保留');
  compat(board,fx,{...opt,sandReason:code});if(held)fx.mem.freeze?.(true)
 }
 function use(target){
  const before=active;
  active=fx.sand=target;
  target.close=close;target.volume=v=>{gain=v;player.sand.volume(v);classic?.ctrl?.volume(playbackGain(v))};
  target.reward=m=>{if(pending&&pending.request===m.request)finish(m)};
  target.offline=()=>finish({status:'offline'});
  if(before&&before!==target)opt.sandSwitched?.()
 }
 const awake=()=>!closed&&!held&&!sandHidden();
 async function read(){
  for(let n=0;n<10&&!closed;n++){
   if(!awake())return null;
   const row=await port.send('read');
   if(row&&row[5]>0)return row;
   await delay(180)
  }
  return null
 }
 async function settle(row){
  return ledger.settle(row,(...args)=>port.send('return',...args))
 }
 function resume(){
  if(closed)return;
  port.block(false);setMode('main');player.sand.suspend(false)
 }
 async function init(){
  // A splash texture is not evidence of an active board. Wait for the
  // local Unity player data and either the home or in-level controller.
  let row=null,attempt=0;
  while(!closed&&attempt<12&&!row){
   if(!awake()){await delay(350);continue}
   row=await read();attempt++;
   if(!row)await delay(400)
  }
  if(closed)return;
  if(!row){fail();return}
  try{
   // Return any outstanding classic transfer before changing native gold.
   // A lost callback can safely retry both operations on the next launch.
   if(!await settle(row))notify('上次余额尚未核对，请稍后重试');
   else if(!closed){
    const initialized=await port.send('init');
    if(!initialized)notify('余额暂未核对，下次进入将重试');
    // A slow init callback must not suppress vouchers. The outstanding
    // classic transfer has already settled and Unity owns its own serial.
    if(!closed&&typeof opt.sandPasses==='function'&&!passes)
     passes=watchPasses(opt.sandPasses,n=>port.passes(n),awake)
   }
  }catch{notify('本机存储不可用，暂时无法切换玩法')}
  if(closed)return;
  localStorage.removeItem(launchFlag);
  active.initializing=false;player.sand.started();resume()
 }
 async function back(){
  if(closed||!['classic','gift','loading'].includes(mode))return;
  if(mode==='classic'){
   try{flush()}catch{notify('未能保存，请检查设备空间');return}
  }
  clearInterval(watch);
  if(classic?.ctrl){
   classic.ctrl.hold(true);classic.ctrl.stream(null);classic.ctrl.draw(null)
  }
  if(wrap)wrap.hidden=true;
  if(window.sandRedeem===redeem)delete window.sandRedeem;
  dialog=null;
  setMode('transfer');
  player.sand.suspend(false);
  try{
   const row=await read();
   if(!row||!await settle(row))notify('余额待同步，下次启动会重新核对')
  }catch{notify('余额还未同步，请检查存储空间')}
  if(closed)return;
  use(main);resume()
 }
 function showClassic(){
  if(!wrap){
   wrap=document.createElement('div');wrap.className='sand-wrap';
   const iframe=document.createElement('iframe');
   iframe.title='经典 100 关';iframe.setAttribute('data-active','');
   iframe.allow="camera 'none'; microphone 'none'; geolocation 'none'";
   iframe.referrerPolicy='no-referrer';iframe.src='sand/runtime.html#unity';
   wrap.append(iframe);board.after(wrap);
   const status=document.createElement('div');
   status.className='sand-load';status.textContent='正在准备经典关卡…';wrap.append(status);
   classic={frame:iframe,status,native:false,ready:false,share(fn){this.ctrl?.stream(fn)}}
  }
  wrap.hidden=false;
  function ready(){
   classic.ctrl.reloadWallet();
   classic.ctrl.volume(playbackGain(gain));
   classic.ctrl.draw(()=>{if(active===classic&&!held)classic.onFrame?.(performance.now())});
   classic.ctrl.hold(held);classic.status.hidden=true;
   classic.ready=true;setMode('classic');use(classic)
  }
  if(classic.ready){ready();return}
  const started=performance.now();
  watch=setInterval(()=>{
   if(closed||mode!=='loading')return;
   const ctrl=classic.frame.contentWindow?.sandControl;
   if(ctrl?.ready&&!ctrl.error){
    classic.ctrl=ctrl;classic.canvas=classic.frame.contentDocument.getElementById('GameCanvas');
    if(classic.canvas){clearInterval(watch);ready();return}
   }
   if(ctrl?.error||performance.now()-started>45000){
    clearInterval(watch);ctrl?.close();wrap.remove();wrap=classic=null;
    notify('经典关卡未能载入');back()
   }
  },85)
 }
 async function open(kind){
  if(!awake()||mode!=='main')return;
  port.block(true);setMode('transfer');
  try{
   const row=await read();
   if(closed)return;
   if(!row||!await settle(row))throw Error('read');
   const latest=await read();
   if(closed)return;
   if(!awake())throw Error("inactive");
   const data=ledger.begin(latest);
   player.sand.suspend(true);
   if(kind==='classic'){setMode('loading');showClassic();return}
   setMode('gift');window.sandRedeem=redeem;
   dialog=giftWindow(data,()=>ledger.save(data),()=>!closed&&mode==='gift',back)
  }catch{
   if(!closed){notify('请在游戏稳定后重试，未扣除金币');resume()}
  }
 }
 old.onclick=()=>mode==='classic'?back():open('classic');
 gift.onclick=()=>open('gift');
 // Isolate the engine's lifecycle handlers so its close, pause and volume
 // functions remain usable even while the displayed source changes.
 let main;
 mountNativeSand(board,player,{...opt,sandRendered:()=>init().catch(fail),sandFallback:fail});
 if(closed)return;
 port=walletPort(window.Duo,player.sand.token);
 main=Object.create(player.sand);main.initializing=true;
 setMode('boot');use(main);
 fx.mem.freeze=on=>{
  held=on;player.mem.freeze?.(on);passes?.visibility();
  if(mode==='classic')classic?.ctrl?.hold(on)
 }
}
