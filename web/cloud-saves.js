// This channel carries only game state. No room messages, device files,
// WebView dumps, account tokens in the payload, or journal attachments.
import {project} from './profile-store.js';

const endpoint=(typeof __PLAY_HOST__==='string'?__PLAY_HOST__:'ws://127.0.0.1:4316/v1/play')
 .replace(/^ws/,'http').replace(/play$/,'saves');
const flash='appassets.androidplatform.net/ui/flash/';
const names={
 blade:flash+'blade.swf/so_doubleedged1',blade2:flash+'blade.swf/so_doubleedged2',
 ice:flash+'ice.swf/so_badicecream1',slime:flash+'slime.swf/slime_laboratory_005',box:flash+'box.swf/BXHD_2PLAY_6',
 papa1:'appassets.androidplatform.net//PapaLouie2_1',papa2:'appassets.androidplatform.net//PapaLouie2_2',papa3:'appassets.androidplatform.net//PapaLouie2_3',
 drift:'duo_slot_drift',air:'duo_slot_air',rabbit:'duo_slot_rabbit',
 world:'duo_sand_world',ledger:'duo_sand_unity',mail:'duo_sand_mail_v1',
 legacy:'duo_sand-pass-dec26',passes:'duo_sand-cloud-passes-v1',life:'duo_life'
};
const bound=new Set(['mail','legacy','passes']);
const nonempty=v=>typeof v==='string'&&v.trim()&&!/^(?:null|undefined|false|0|""|\[\s*\]|\{\s*\})$/.test(v.trim());
const enc=new TextEncoder();
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
const rawHash=async raw=>digest(Uint8Array.from(atob(raw),c=>c.charCodeAt(0)));
const invalid=msg=>Object.assign(new Error('Save verification failed'),{safe:msg});
const conflict=()=>invalid('发现不同版本的存档，已暂停写入并保留云端记录。请重新连接核对。');
let state=null;
export const cloudStatus=()=>state;
function update(text,at=0,busy=false){
 state={text,at,busy};
 window.dispatchEvent(new Event('cloud-status'))
}
function encode(k,v,key){
 if(!nonempty(v))return;
 if(!names[k].startsWith('duo_'))return v;
 const data=JSON.parse(v);
 if(k==='life'){
  const row=project('life',data);
  if(row&&(row.xp>0||Object.keys(row.games||{}).length||row.badges?.length||row.bond?.seconds>0))return JSON.stringify(row);
  return
 }
 if(bound.has(k)){
  if(data?.owner!==key)return;
  if(k==='legacy')return data.granted===true?'{"granted":true}':undefined;
  if(k==='passes')return data.count>0?JSON.stringify({count:data.count}):undefined;
  if(!data.native&&!data.extra&&!Object.keys(data.receipts||{}).length)return;
  return JSON.stringify({extra:data.extra,receipts:data.receipts,native:data.native})
 }
 if(k==='ledger'||k==='world'){
  const album=JSON.parse(data?.album||'null');
  if(!album||!Number.isSafeInteger(album.coins))return;
  if(k==='ledger'&&album.base!=null)throw invalid('沙画正在结算，完成后会自动备份')
 }else if(!data?.data)return;
 return v
}
const stampKey='duo_game_backup_v1';
function issued(raw,mail){
 const ids=Object.keys(JSON.parse(mail||'{}').receipts||{});
 if(!ids.length)return true;
 const {sand}=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw),c=>c.charCodeAt(0))));
 return ids.every(id=>[sand.guideRecord,sand.localRecord,sand.adRecord].some(r=>r?.['zhichiMail_'+id]===1))
}
export function cloudSaves({self,install,playing=()=>null,store,notice,request=globalThis.fetch}){
 let current=null,ready=false,timer,retry=0,queue=Promise.resolve(),once=false;
 const owner=self.key,device=install.device,tag=device.slice(0,16)+'/'+owner;
 function stamp(){
  const s=JSON.parse(localStorage.getItem(stampKey)||'null');
  return s?.tag===tag&&Number.isSafeInteger(s.rev)&&s.rev>=0&&s.hashes?s:null
 }
 function commit(rev,at,hashes,pending){
  const s=JSON.stringify({rev,tag,at,hashes,pending});
  localStorage.setItem(stampKey,s);
  if(localStorage.getItem(stampKey)!==s)throw invalid('设备空间不足，未能保存备份记录')
 }
 const alive=token=>current===token&&token?.()&&self.key===owner&&install.device===device&&
  JSON.parse(localStorage.getItem('duo_self')||'null')?.key===owner;
 const ensure=token=>{if(!alive(token))throw Error('stale connection')};
 function serial(job){
  const work=queue.then(job);queue=work.catch(()=>{});return work
 }
 async function api(token,payload){
  ensure(token);
  const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),22000);
  try{
   const res=await request(endpoint,{method:'POST',signal:ctl.signal,headers:{'Content-Type':'text/plain;charset=UTF-8'},
    cache:'no-store',credentials:'omit',redirect:'error',body:JSON.stringify({key:self.key,device:install.device,...payload})});
   if(res.status===409||res.status===422)throw conflict();
   if(!res.ok)throw Error('not saved');
   const m=await res.json();
   ensure(token);
   if(!m?.ok||!Number.isSafeInteger(m.rev)||m.rev<0||!Number.isSafeInteger(m.at)||m.at<0)throw Error('unexpected metadata');
   return m
  }finally{clearTimeout(timeout)}
 }
 function slot(k){return encode(k,localStorage.getItem(names[k]),self.key)}
 async function keys(data){
  const hashes={};
  for(const [k,v] of Object.entries(data)){
   if((k!=='native'&&!Object.hasOwn(names,k))||!nonempty(v))throw conflict();
   hashes[k]=await digest(enc.encode(v))
  }
  return hashes
 }
 // Persist only the hashes of an in-flight patch. If the response is lost
 // after commit, confirm the exact server contents before the next write.
 async function reconcile(token,s,m){
  if(m.rev===s.rev)return;
  if(!s.pending||m.rev!==s.rev+1||!m.data)throw conflict();
  const actual=await keys(m.data);
  if(Object.keys(actual).length!==Object.keys(s.pending).length||
     !Object.keys(actual).every(k=>s.pending[k]===actual[k]))throw conflict();
  ensure(token);
  commit(m.rev,m.at,actual)
 }
 // Older storage screens could delete only the redemption journal while
 // leaving PlayerPrefs intact. Never restore native bytes to repair this.
 function missingLedger(s){
  return s.rev>0&&!s.pending&&s.hashes.ledger&&s.hashes.native&&
   install.offline&&install.hasBackup&&
   !install.restorePending&&!playing()&&localStorage.getItem(names.ledger)===null
 }
 function nativeRead(){
  const u=install.archive('read','');
  return u.ok&&!u.empty&&nonempty(u.data)?u:null
 }
 async function ledgerAnchor(s){
  try{
   if(!missingLedger(s))return;
   const u=nativeRead();
   if(u&&await digest(enc.encode(u.data))===s.hashes.native&&await rawHash(u.data)===u.sha256)return u
  }catch{} // Busy, uninitialized or unreadable PlayerPrefs stay untouched.
 }
 async function recoverLedger(token,s,m,anchor){
  // Require the same committed account snapshot on both sides. A pending
  // balance transfer must never be reintroduced by this path.
  const {native,ledger}=m.data||{};
  if(m.rev!==s.rev||m.at!==s.at||native!==anchor.data||!nonempty(ledger)||
     await digest(enc.encode(ledger))!==s.hashes.ledger)return;
  try{
   const a=JSON.parse(JSON.parse(ledger).album);
   if(a.shared!==1||Object.hasOwn(a,'base')||!Number.isInteger(a.coins)||a.coins<0||a.coins>9999999||
      !Array.isArray(a.items)||a.items.length!==3||!a.items.every(n=>Number.isInteger(n)&&n>=0&&n<=99999)||
      !Array.isArray(a.gifts)||!a.gifts.every(id=>typeof id==='string'&&/^\d{3,4}$/.test(id))||
      (a.giftDevice!=null&&!/^[a-f0-9]{32}$/.test(a.giftDevice))||
      new Set(a.gifts).size!==a.gifts.length||!issued(native,m.data.mail))return;
   // All asynchronous checks are complete. Re-read both the native file
   // and destination before this single local write. No wallet callbacks.
   if(!alive(token)||!missingLedger(s)||JSON.stringify(stamp())!==JSON.stringify(s))return;
   for(const k of bound){
    const raw=localStorage.getItem(names[k]);
    if((raw!==null&&JSON.parse(raw)?.owner!==owner)||slot(k)!==m.data[k])return
   }
   const u=nativeRead();
   if(u?.data!==native||u.sha256!==anchor.sha256||localStorage.getItem(names.ledger)!==null)return;
   localStorage.setItem(names.ledger,ledger)
  }catch{} // Never force a write. The backup loop keeps the existing cloud copy.
 }
 async function restore(token,m,base){
  if(!m.data||Array.isArray(m.data)||typeof m.data!=='object'||(m.rev>0)!==!!Object.keys(m.data).length)throw conflict();
  const hashes=await keys(m.data);
  const changes=[];
  for(const [k,v] of Object.entries(m.data)){
   if(k==='native')continue;
   const raw=bound.has(k)?JSON.stringify({...JSON.parse(v),owner:self.key}):v;
   if(encode(k,raw,self.key)!==v)throw conflict();
   const here=slot(k);
   if(here===v)continue;
   if(here&&(!base||base.hashes[k]!==await digest(enc.encode(here))))throw conflict();
   changes.push([k,raw])
  }
  const data=m.data.native,sha256=data&&await rawHash(data);
  ensure(token);
  if(playing()&&(changes.length||data))throw invalid('退出游戏后再恢复，云存档已保留');
  // Restore the native file first. On a partial write, a later retry accepts
  // only identical bytes. No network operation can interleave the local writes.
  let changed=false;
  if(data){
   const r=install.archive('restore',JSON.stringify({data,sha256}));
   if(!r.ok)throw r.error==='occupied'?conflict():invalid('原生存档尚未就绪，请稍后重新连接');
   const check=install.archive('read','');
   if(!check.ok||check.data!==data||check.sha256!==sha256)throw invalid('沙画存档核验失败，云端原件已保留');
   changed=!!r.restored
  }
  for(const [k,v] of changes){
   if(k==='life'){
    if(!store('life',JSON.parse(v)))throw invalid('无法写入游戏成就，请检查可用空间')
   }else localStorage.setItem(names[k],v);
   if(slot(k)!==m.data[k])throw invalid('恢复未完成，请检查手机可用空间后重试')
  }
  commit(m.rev,m.at,hashes);
  if(changes.length||changed||install.restorePending&&m.rev){
   sessionStorage.setItem('cloud-arrived','1');
   return true
  }
  return false
 }
 function schedule(ms=1300){
  clearTimeout(timer);
  timer=setTimeout(()=>{if(ready)save().catch(()=>{})},ms)
 }
 function summary(s){
  update(s.rev?'已备份 · '+Object.keys(s.hashes).length+' 项':'等待首次存档',s.at)
 }
 async function sync(token,grant){
  ensure(token);
  let s=stamp();
  if(!ready||!s)throw conflict();
  if(s.pending){
   await reconcile(token,s,await api(token,{op:'read'}));
   s=stamp()
  }
  const local={};
  let busy=false,held=false;
  for(const k of Object.keys(names)){
   try{
    const v=slot(k);
    if(v){local[k]=v;continue}
    if(!s.hashes[k])continue
   }catch{}
   busy=true;
   if(['mail','ledger','legacy','passes'].includes(k))held=true
  }
  // Snapshot the Unity save and its receipt ledger together. A failed or
  // incomplete wallet read must not block an unrelated Flash checkpoint.
  try{
   const u=install.archive('read','');
   if(!held&&u.ok&&!u.empty&&nonempty(u.data)&&await rawHash(u.data)===u.sha256&&issued(u.data,local.mail)){
    local.native=u.data
   }else if(held||!u.ok||!u.empty||s.hashes.native||local.mail||local.ledger)busy=true
  }catch{busy=true}
  if(!local.native){
   delete local.mail;delete local.ledger;
   if(held||s.hashes.native){delete local.legacy;delete local.passes}
  }
  if(grant){
   if(grant.target==='native'){
    if(!local.native||!Object.hasOwn(JSON.parse(local.mail||'{}').receipts||{},grant.id))return false
   }else if(!JSON.parse(JSON.parse(local.world||'{}').album||'{}').mail?.includes(grant.id))return false
  }
  const hashes=await keys(local),patch={};
  for(const [k,v] of Object.entries(local))if(hashes[k]!==s.hashes[k])patch[k]=v;
  ensure(token);
  if(Object.keys(patch).length){
   update('正在备份…',s.at,true);
   commit(s.rev,s.at,s.hashes,{...s.hashes,...hashes});
   const result=await api(token,{op:'write',base:s.rev,patch});
   if(result.rev<s.rev||!result.rev)throw conflict();
   commit(result.rev,result.at,{...s.hashes,...hashes})
  }
  retry=0;
  const after=stamp();
  if(busy){
   update('部分存档未就绪，云端原件已保留',after.at);
   schedule(15000)
  }else summary(after);
  return true
 }
 function fail(err){
  let at=0;
  try{at=stamp()?.at||0}catch{}
  update(err.safe||'等待联网重试，本机进度已保留',at);
  if(ready)schedule(Math.min(90000,4000*2**Math.min(5,retry++)))
 }
 function save(grant){
  const token=current;
  if(!ready||!token?.()){update('等待连接后自动备份',state?.at);return Promise.resolve(false)}
  return serial(()=>sync(token,grant)).catch(e=>{if(current===token)fail(e);return false})
 }
 function connect(token){
  current=token;ready=false;clearTimeout(timer);
  return serial(async()=>{
   const s=stamp();
   const verify=!!s&&!install.restorePending;
   update('正在核对云存档…',s?.at,true);
   const anchor=verify&&await ledgerAnchor(s);
   const head=verify&&!anchor;
   const res=await api(token,{op:'read',head});
   let reload=false;
   if(anchor){
    if(s.rev!==res.rev)throw conflict();
    await recoverLedger(token,s,res,anchor);
    if(JSON.stringify(stamp())!==JSON.stringify(s))throw conflict()
   }else if(!verify||s.rev!==res.rev){
    if(s&&s.rev>res.rev)throw conflict();
    const m=head?await api(token,{op:'read'}):res;
    if(verify&&s.pending)await reconcile(token,s,m);
    else reload=await restore(token,m,s)
   }
   ensure(token);
   if(!reload){
    ready=true;summary(stamp());schedule(650);
    if(sessionStorage.getItem('cloud-arrived')){
     sessionStorage.removeItem('cloud-arrived');notice('已从云端恢复游戏存档')
    }
   }
   return reload
  }).catch(err=>{if(current===token)fail(err);throw err})
 }
 function disconnect(){current=null;ready=false;clearTimeout(timer);update('等待重新授权',state?.at)}
 function start(){
  if(once)return;
  once=true;
  let at=0;
  try{at=stamp()?.at||0}catch{}
  update('联网后自动备份',at);
  window.addEventListener('storage',e=>{
   if(e.key&&Object.values(names).includes(e.key))schedule()
  });
  window.addEventListener('game-save-ready',()=>schedule(700));
  window.addEventListener('sand-wallet-ready',()=>schedule(1600));
  window.addEventListener('cloud-save-now',()=>{save()});
  window.addEventListener('offline',()=>update('离线，联网后自动备份',state?.at));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)save();else schedule()});
  setInterval(()=>{if(!document.hidden&&playing())schedule(250)},30000)
 }
 return {start,connect,disconnect,ready:()=>ready&&!!current?.(),receipt:save,save}
}
