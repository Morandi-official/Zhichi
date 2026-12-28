import {cloudSaves} from './cloud-saves.js';
import {installation} from './profile-store.js';
import {flashSaveGame} from './save-keys.js';
import {sandStatus,deliverSand} from './games/sand-admin.js';

// The admin inventory contains metadata only. Save contents have a separate
// device-authorized endpoint and are never sent over the room channel.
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

export function memberAccess({link,self,notice,unknown,playing,store},install=installation){
 if(!install)return {locked:()=>false,start(){},auth:()=>({}),frame(){}};
 let dialog,reason,input,checked=null,invite='',pending=[],timer,working=false;
 let locked=unknown||!install.offline||!!install.restorePending;
 const archive=install.archive?cloudSaves({self,install,playing,store,notice}):null;
 let joining=null,recheck,step='',deadline,again,submit,details;
 let confirmed=!!install.restorePending,swapping=false;
 function show(text,next=''){
  locked=true;
  clearTimeout(deadline);step=next;
  if(!dialog){
   dialog=document.createElement('dialog');
   dialog.className='zh-recover';
   dialog.innerHTML=`<div><section>
    <small>智齿组合</small><h2>两个人的空间</h2>
    <p role="status" aria-live="polite"></p>
    <button type="button">重新连接</button>
    <details><summary>使用换机码</summary>
     <form><input autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="换机码" placeholder="12 位换机码" maxlength="20" enterkeyhint="go">
     <button>确认绑定</button></form>
     <p>由管理员为原账号生成，10 分钟内有效。绑定后自动恢复已备份的存档。换机前可在旧手机的「存储空间」查看备份时间。</p>
    </details>
   </section></div>`;
   document.body.append(dialog);
   dialog.addEventListener('cancel',e=>e.preventDefault());
   reason=dialog.querySelector('[role=status]');input=dialog.querySelector('input');
   again=dialog.querySelector('button');submit=dialog.querySelector('form button');
   details=dialog.querySelector('details');
   again.onclick=()=>{if(!step)swapping?openProfile():retry('')};
   dialog.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    if(step||confirmed||swapping)return;
    const code=input.value.toUpperCase().replace(/[\s-]/g,'');
    if(!/^[A-Z0-9]{12}$/.test(code)){reason.textContent='请核对 12 位换机码';input.focus();return}
    input.blur();retry(code)
   }
  }
  reason.textContent=text;
  again.hidden=!!step;again.disabled=!!step;
  again.textContent=swapping?'继续进入':'重新连接';
  details.hidden=confirmed||swapping;
  dialog.classList.toggle('zh-wait',!!step);
  dialog.classList.toggle('zh-authorized',details.hidden);
  submit.disabled=input.readOnly=!!step;
  submit.textContent=step==='binding'?'正在绑定…':'确认绑定';
  if(!dialog.open)dialog.showModal();
  if(step)deadline=setTimeout(()=>{
   invite='';
   show(swapping?'资料已保存，点击继续进入。':confirmed?'正在等待云端存档，可以重新连接。':'连接超时，请检查网络后重新连接。')
  },swapping?4000:next==='saves'?25000:12000)
 }
 function retry(code){
  invite=code;clearTimeout(recheck);
  show(code?'正在绑定这台设备，请稍候…':'正在确认这台设备的使用权限…',code?'binding':'checking');
  link.reconnect()
 }
 function openProfile(){
  if(dialog)show('正在进入智齿组合…','opening');
  if(!install.reopen){location.reload();return}
  if(!install.reopen()&&dialog)show('资料已保存，点击继续进入。')
 }
 function switchProfile(stage){
  // Both the account and the loaded game state are captured at boot. Stop
  // the old connection before opening the new document with fresh credentials.
  swapping=true;locked=true;invite='';clearTimeout(recheck);clearTimeout(deadline);
  archive?.disconnect();link.retireProfile?.();
  if(input)input.value='';
  if(!dialog&&typeof document!=='undefined')show('正在进入智齿组合…','opening');
  let repeated=false;
  try{
   repeated=sessionStorage.getItem('profile-reopening')===stage;
   sessionStorage.setItem('profile-reopening',stage)
  }catch{}
  if(repeated&&dialog){show('资料已保存，点击继续进入。');return}
  openProfile()
 }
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
  if(working||!connected()||archive&&!archive.ready())return;
  working=true;
  const ws=checked;
  try{
   for(const grant of pending){
    if(!connected()||ws!==checked)break;
    if(await deliverSand(grant)&&connected()&&ws===checked){
     // An acknowledgement must not retire an order until the same
     // transaction and its durable receipt can be restored on another phone.
     if(archive&&!await archive.receipt(grant))continue;
     if(!connected()||ws!==checked)break;
     link.send('claim',{id:grant.id});
     pending=pending.filter(g=>g.id!==grant.id);
     notice('沙画奖励已到账');sync()
    }
   }
  }finally{working=false}
 }
 function frame(m){
  if(swapping)return;
  if(m.t==='denied'){
   clearTimeout(recheck);checked=null;pending=[];invite='';archive?.disconnect();
   if(install.offline)install.deny();
   confirmed=false;
   const typing=step==='binding';
   show(typing?'未能绑定。请核对换机码是否正确、仍在有效期内且未使用，或联系管理员。':
    '换机或重新安装后，请输入原账号的换机码。');
   details.open=true;return
  }
  if(m.t==='recover'){
   confirmed=true;invite='';if(input)input.value='';
   let saved=false;
   try{saved=install.allow(m.user,!!archive)}catch{}
   if(saved){switchProfile('identity');return}
   show('已绑定，设备未能保存身份。请检查存储空间后重新连接，无需再次输入换机码。');return
  }
  if(m.t!=='member'||m.ok!==true||!link.hello||unknown)return;
  confirmed=true;invite='';if(input)input.value='';
  if(archive&&checked!==link.ws){
   const ws=link.ws;
   if(joining===ws)return;
   clearTimeout(recheck);joining=ws;
   if(locked)show('身份已确认，正在核对云端存档…','saves');
   archive.connect(()=>link.ws===ws&&link.hello).then(restored=>{
    if(link.ws!==ws||!link.hello)return;
    if((locked||!install.hasBackup||install.restorePending)&&!install.allow(self))throw Error('设备未能保存授权，请检查存储空间');
    if(restored){switchProfile('saves');return}
    accepted(m)
   }).catch(err=>{
    if(link.ws!==ws||!link.hello)return;
    if(locked)show(err.safe||'暂时无法核对云端存档。请联网重试，原存档已保留。');
    recheck=setTimeout(()=>{if(link.ws===ws&&link.hello)frame(m)},12000)
   }).finally(()=>{if(joining===ws)joining=null});
   return
  }
  accepted(m)
 }
 function accepted(m){
  const first=checked!==link.ws;
  if((!install.offline||!install.hasBackup)&&!install.allow(self)){show('无法保存授权，请检查手机存储空间。');return}
  clearTimeout(deadline);step='';invite='';checked=link.ws;locked=false;
  try{sessionStorage.removeItem('profile-reopening')}catch{}
  if(dialog){dialog.close();dialog.remove();dialog=null;window.dispatchEvent(new Event('duoAuthorized'))}
  if(first)sync();
  if(Array.isArray(m.grants)){pending=m.grants;deliver()}
 }
 return {frame,locked:()=>locked,auth(){
   // A lost response may follow a successful redemption. On reconnect let
   // the server recover by device instead of replaying a spent code.
   const code=invite;invite='';
   return {device:install.device,repair:unknown,build:typeof __DUO_BUILD__==='number'?__DUO_BUILD__:0,...(code?{invite:code}:{})}
  },
  start(){
   archive?.start();
   if(locked){
    if(confirmed)show('已绑定，正在连接云端恢复游戏存档…','checking');
    else show('首次授权需要联网。覆盖安装会自动核对原账号，授权后可离线单人游玩。')
   }
   window.addEventListener('sand-wallet-ready',ready);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)ready()});
   setInterval(()=>{if(!document.hidden)ready()},45000)
  }}
}
