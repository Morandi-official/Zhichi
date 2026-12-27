import {installation} from './profile-store.js';
import {flashSaveGame} from './save-keys.js';
import {sandStatus,deliverSand} from './games/sand-admin.js';

// Only send an inventory of known slots. Never transmit the SharedObject
// contents, other storage keys, journal entries, recording or login data.
export function savedGames(store){
 const slots={};
 try{
  for(let i=0;i<store.length;i++){
   const k=store.key(i),id=flashSaveGame(k);
   if(!id)continue;
   const size=store.getItem(k)?.length;
   if(!size)continue;
   const row=slots[id]??={count:0,size:0};
   row.count++;row.size+=size
  }
  for(const id of ['drift','air','rabbit']){
   const raw=store.getItem('duo_slot_'+id);
   if(raw&&raw!=='null')slots[id]={count:1,size:raw.length}
  }
 }catch{}
 return slots
}

export function memberAccess({link,self,notice,unknown},install=installation){
 if(!install)return {locked:()=>false,start(){},auth:()=>({}),frame(){}};
 let dialog,reason,input,checked=null,invite='',pending=[],timer,working=false;
 let locked=unknown||!install.offline;
 function show(text){
  locked=true;
  if(!dialog){
   dialog=document.createElement('dialog');
   dialog.style.cssText='color:#f5f3ff;background:#101026;position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:none;padding:0;overflow:auto';
   dialog.innerHTML='<div style="box-sizing:border-box;min-height:100%;padding:32px 26px;display:grid;align-content:center;gap:18px;max-width:440px;margin:auto"><div style="color:#96e1d5;letter-spacing:4px">智齿组合</div><h2 style="margin:0">两个人的空间</h2><div role="status" style="line-height:1.7;color:#c4c3dc"></div><button class="button primary">重新连接</button><details><summary style="padding:10px 0">使用换机码</summary><p style="line-height:1.6">由管理员为原账号生成，有效期 10 分钟。只恢复身份，旧手机上的本地存档不会随之转移。</p><form><input autocomplete="off" autocapitalize="characters" aria-label="换机码" placeholder="12 位换机码" maxlength="20" style="background:#242444;border:1px solid #9280dc;padding:14px;border-radius:14px;color:white;width:100%;font-size:17px;box-sizing:border-box"><button class="button primary" style="margin-top:12px">确认绑定</button></form></details></div>';
   document.body.append(dialog);
   dialog.addEventListener('cancel',e=>e.preventDefault());
   reason=dialog.querySelector('[role=status]');input=dialog.querySelector('input');
   dialog.querySelector('button').onclick=()=>retry('');
   dialog.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    const code=input.value.toUpperCase().replace(/[\s-]/g,'');
    if(!/^[A-Z0-9]{12}$/.test(code)){reason.textContent='请核对 12 位换机码';return}
    input.value='';retry(code)
   }
  }
  reason.textContent=text;
  if(!dialog.open)dialog.showModal()
 }
 function retry(code){invite=code;show('正在确认这台设备的使用权限…');link.reconnect()}
 const connected=()=>!locked&&checked&&link.hello&&checked===link.ws;
 function sync(){
  if(!connected())return;
  const status=sandStatus();
  try{status.slots=savedGames(localStorage)}catch{}
  link.send('inventory',status)
 }
 function ready(){
  if(!connected())return;
  clearTimeout(timer);
  timer=setTimeout(()=>{sync();deliver()},350)
 }
 async function deliver(){
  if(working||!connected())return;
  working=true;
  const ws=checked;
  try{
   for(const grant of pending){
    if(!connected()||ws!==checked)break;
    if(await deliverSand(grant)&&connected()&&ws===checked){
     link.send('claim',{id:grant.id});
     pending=pending.filter(g=>g.id!==grant.id);
     notice('沙画奖励已到账');sync()
    }
   }
  }finally{working=false}
 }
 function frame(m){
  if(m.t==='denied'){
   checked=null;pending=[];invite='';
   if(install.offline)install.deny();
   show('目前只向两位成员开放。请用原安装版本联网验证，换手机时请向管理员领取换机码。');return
  }
  if(m.t==='recover'){
   if(install.allow(m.user))location.reload();
   else show('身份已确认，设备未能保存。请检查存储空间并重试。');
   return
  }
  if(m.t!=='member'||m.ok!==true||!link.hello||unknown)return;
  const first=checked!==link.ws;
  if((locked||!install.hasBackup)&&!install.allow(self)){show('无法保存授权，请检查手机存储空间。');return}
  invite='';checked=link.ws;locked=false;
  if(dialog){dialog.close();dialog.remove();dialog=null;window.dispatchEvent(new Event('duoAuthorized'))}
  if(first)sync();
  if(Array.isArray(m.grants)){pending=m.grants;deliver()}
 }
 return {frame,locked:()=>locked,auth:()=>({device:install.device,repair:unknown,build:typeof __DUO_BUILD__==='number'?__DUO_BUILD__:0,...(invite?{invite}:{})}),
  start(){
   if(locked)show('首次授权需要联网。覆盖安装会自动核对原账号，授权后可离线单人游玩。');
   window.addEventListener('sand-wallet-ready',ready);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)ready()});
   setInterval(()=>{if(!document.hidden)ready()},45000)
  }}
}
