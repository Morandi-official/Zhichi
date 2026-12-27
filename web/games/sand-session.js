import {nativeSandReady,mountNativeSand,sandHidden} from './sand-native.js';
import {nativeAdmin} from './sand-admin.js';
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
// underneath Unity.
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
 let closed=false,held=false,mode='boot',pending=null,dialog,active,port;
 let passes,admin;
 const ledger=new SandLedger(localStorage);
 const player={mem:{}};
 label.classList.add('sand-options');
 label.innerHTML='<button type="button" disabled>福利兑换</button>';
 const gift=label.querySelector('button');
 const setMode=name=>{
  mode=name;
  opt.sandPaused?.(name!=='main');
  gift.disabled=name!=='main';
  head.dataset.engine='unity'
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
 function close(){
  if(closed)return;
  closed=true;admin?.close();passes?.close();finish({status:'offline'});port?.close();
  if(window.sandRedeem===redeem)delete window.sandRedeem;
  dialog?.remove();player.sand?.close();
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
  active=fx.sand=target;
  target.close=close;target.volume=v=>player.sand.volume(v);
  target.reward=m=>{if(pending&&pending.request===m.request)finish(m)};
  target.offline=()=>finish({status:'offline'});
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
   // Return any outstanding wallet transfer before changing native gold.
   // A lost callback can safely retry both operations on the next launch.
   if(!await settle(row))notify('上次余额尚未核对，请稍后重试');
   else if(!closed){
    const initialized=await port.send('init');
    if(!initialized)notify('余额暂未核对，下次进入将重试');
    else if(!closed&&port.mail)admin=nativeAdmin(port,()=>awake()&&mode==='main');
    // A slow init callback must not suppress vouchers. The outstanding
    // wallet transfer has already settled and Unity owns its own serial.
    if(!closed&&typeof opt.sandPasses==='function'&&!passes)
     passes=watchPasses(opt.sandPasses,n=>admin?admin.passes(n):port.passes(n),awake)
   }
  }catch{notify('本机存储不可用，余额暂未核对')}
  if(closed)return;
  localStorage.removeItem(launchFlag);
  active.initializing=false;player.sand.started();resume()
 }
 async function back(){
  if(closed||mode!=='gift')return;
  if(window.sandRedeem===redeem)delete window.sandRedeem;
  dialog=null;
  setMode('transfer');
  player.sand.suspend(false);
  try{
   const row=await read();
   if(!row||!await settle(row))notify('余额待同步，下次启动会重新核对')
  }catch{notify('余额还未同步，请检查存储空间')}
  if(closed)return;
  resume()
 }
 async function open(){
  if(!awake()||mode!=='main')return;
  if(admin?.busy)return notify('余额正在同步，请稍后重试');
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
   setMode('gift');window.sandRedeem=redeem;
   dialog=giftWindow(data,()=>ledger.save(data),()=>!closed&&mode==='gift',back)
  }catch{
   if(!closed){notify('请在游戏稳定后重试，未扣除金币');resume()}
  }
 }
 gift.onclick=open;
 // Keep the native player's original lifecycle methods intact.
 mountNativeSand(board,player,{...opt,sandRendered:()=>init().catch(fail),sandFallback:fail});
 if(closed)return;
 port=walletPort(window.Duo,player.sand.token);
 const main=Object.create(player.sand);main.initializing=true;
 setMode('boot');use(main);
 fx.mem.freeze=on=>{
  held=on;player.mem.freeze?.(on);passes?.visibility();if(!on)admin?.resume();
 }
}
