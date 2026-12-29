// The WebView retains the full profile. Keep a small device-only backup of
// user choices and earned progress. No room/resume codes, activity refs,
// diagnostics, saved games, media URLs or call state cross this bridge.
export let installation=null;
export function deviceAuth(){return installation?{device:installation.device}:{}}
const keys=new Set(['self','life','favorites','prefs','level-call','level-video','level-game',
 'cinemaDock','callQuality','tracks','last_track']);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const pick=(v,names)=>Object.fromEntries(names.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]]));
const prefKeys=['gameOrder','music','sfx','haptic','reduce','fps30','quality','perf',
 'bladeKeys','iceKeys','slimeKeys','boxKeys','papaKeys'];
const identity=v=>object(v)&&typeof v.key==='string'&&/^[0-9a-f]{32}$/.test(v.key)&&
 typeof v.name==='string'&&v.name.length<=80&&v.name.trim().length>0&&
 Number.isInteger(v.avatar)&&v.avatar>=0&&v.avatar<20;
export function project(k,v){
 switch(k){
 case 'self':return identity(v)?pick(v,['key','name','avatar']):undefined;
 case 'life':{
   if(!object(v))return;
   const d=pick(v,['xp','online','duels','badges','avatars']);
   if(object(v.games))d.games=Object.fromEntries(Object.entries(v.games)
    .filter(([id,g])=>/^[a-z]+$/.test(id)&&object(g)).map(([id,g])=>[id,pick(g,['count','wins'])]));
   if(object(v.bond)){
    const b=v.bond;
    d.bond={seconds:b.seconds||0,days:b.days||0,last:b.last,
     by:Object.fromEntries(Object.entries(b.by||{}).filter(([id,n])=>/^[a-z]+$/.test(id)&&Number.isFinite(n))),
     recent:Array.isArray(b.recent)?b.recent.filter(object).slice(0,8).map(r=>pick(r,['day','id','seconds'])):[]}
   }
   return d
 }
 case 'prefs':return object(v)?pick(v,prefKeys):undefined;
 case 'favorites':case 'tracks':return Array.isArray(v)?v.filter(s=>typeof s==='string'):undefined;
 case 'cinemaDock':return object(v)?pick(v,['x','y','edge']):undefined;
 case 'last_track':return object(v)?pick(v,['mode','key','at']):undefined;
 case 'callQuality':return Number.isInteger(v)&&v>=0&&v<=5?v:undefined;
 case 'level-game':case 'level-video':case 'level-call':return Number.isInteger(v)&&v>=0&&v<=100?v:undefined
 }
}
export let stationNative=null,carDiagnostics=null,miniNative=null;
export let dayNative=null,readerNative=null,musicNative=null,musicSession=()=>null;
function boot(){
 if(typeof window==='undefined')return;
 try{
  if(window!==window.top||location.origin!=='https://appassets.androidplatform.net'||
     location.pathname!=='/ui/index.html')return;
  const tag=document.querySelector('meta[name="duo-profile"]');
  // No bridge on a normal website. A missing capability in the Android
  // shell, however, must never be interpreted as an empty first install.
  if(!tag)return window.DuoProfile||window.Duo?.dayAction?{unavailable:true}:undefined;
  const token=tag.content;
  tag.remove();
  const api=window.DuoProfile;
  const records=JSON.parse(api.open(token));
  if(!object(records))return {unavailable:true};
  if(typeof api.installation==='function'){
   const data=JSON.parse(api.installation(token,'open',''));
   if(!/^[a-f0-9]{64}$/.test(data.device))return {unavailable:true};
   if(data.owner&&typeof data.owner==='string'&&identity(JSON.parse(data.owner.slice(1)))){
     const prior=records.self;
     let good=false;
     try{good=identity(JSON.parse(prior.slice(1)))}catch{}
     if(!good){records.self=data.owner;try{api.save(token,'self',data.owner)}catch{}}
   }
   installation={device:data.device,offline:data.offline===true,hasBackup:!!data.owner,
    restorePending:data.restorePending===true,
    reopen:typeof window.Duo?.reopenProfile==='function'?(()=>{
     try{return window.Duo.reopenProfile(token)===true}catch{return false}
    }):null,
    archive:typeof api.sandArchive==='function'?((op,body='')=>{
     const reply=JSON.parse(api.sandArchive(token,op,body));
     if(!reply||typeof reply.ok!=='boolean')throw Error('archive');
     return reply
    }):null,
    allow(user,repair=false){
     if(!identity(user))return false;
     const row=JSON.stringify(project('self',user));
     if(api.installation(token,repair?'repair':'allow','1'+row)!=='ok')return false;
     try{localStorage.setItem('duo_self',row);api.save(token,'self','0'+row)}catch{}
     this.offline=true;this.hasBackup=true;this.restorePending=repair;return true
    },
    deny(){api.installation(token,'deny','');this.offline=false}
   }
  }
  if(typeof window.Duo?.stationAction==='function'){
   const call=window.Duo;
   stationNative=args=>{
    try{return call.stationAction(token,JSON.stringify(args))===true}catch{return false}
   }
  }
  if(typeof window.Duo?.readerAction==='function'){
   const call=window.Duo;
   readerNative=(op,value='')=>{
    try{return call.readerAction(token,op,String(value))===true}catch{return false}
   }
  }
  if(typeof window.Duo?.carDiagnostics==='function'){
   const call=window.Duo;
   carDiagnostics=on=>{try{call.carDiagnostics(token,on===true)}catch{}}
  }
  if(typeof window.Duo?.musicAction==='function'){
   const call=window.Duo;
   musicNative=(op,value='')=>{
    try{return call.musicAction(token,op,String(value))===true}catch{return false}
   }
  }
  if(typeof window.Duo?.musicMini==='function'){
   const call=window.Duo;
   miniNative=(op,track='',pos=0)=>{
    try{return JSON.parse(call.musicMini(token,op,track,pos))}catch{return null}
   }
  }
  if(typeof window.Duo?.musicSession==='function'){
   const call=window.Duo;
   musicSession=(op,data)=>{
    try{return JSON.parse(call.musicSession(token,op,JSON.stringify(data||{})))}catch{return null}
   }
  }
  if(typeof window.Duo?.dayAction==='function'){
   const call=window.Duo;
   dayNative=(op,args={})=>{
    try{return JSON.parse(call.dayAction(token,op,JSON.stringify(args)))}catch{return false}
   }
  }
  return {records,save:(k,v)=>api.save(token,k,v)}
 }catch{return {unavailable:true}}
}

export function profileStore(storage,bridge=boot()){
 const records=bridge?.records||{};
 function load(k){
  try{return JSON.parse(storage().getItem('duo_'+k))}catch{return null}
 }
 function write(k,v){
  try{
   if(v==null)storage().removeItem('duo_'+k);
   else storage().setItem('duo_'+k,JSON.stringify(v));
   return true
  }catch{return false}
 }
 function mirror(k,v,written){
  if(!bridge?.save||!keys.has(k))return false;
  try{
   const json=JSON.stringify(v==null?null:project(k,v));
   if(json===undefined)return false;
   const row=(written?'0':'1')+json;
   if(records[k]!==row&&!bridge.save(k,row))return false;
   records[k]=row;
   return true
  }catch{return false}
 }
 function backup(k){
  const row=records[k];
  if(typeof row==='string'&&/^[01]/.test(row)){
   try{
    const decoded=JSON.parse(row.slice(1));
    return decoded===null?null:project(k,decoded)
   }catch{}
  }
 }
 // Resolve ownership before progress.js reads life during module loading.
 // A failed read is not evidence of a new installation. Never match a name.
 const fresh=Symbol('new profile');
 let conflict=false;
 function resolve(){
  const native=backup('self');
  let raw,web;
  try{
   raw=storage().getItem('duo_self');
   web=project('self',JSON.parse(raw))
  }catch{}
  if(native){
   conflict=!!web&&web.key!==native.key;
   if(conflict||!web||records.self[0]==='1'){
    if(write('self',native))mirror('self',native,true);
    return native
   }
  }
  // The same owner's complete WebView edit may predate native mirroring.
  if(web){mirror('self',web,true);return web}
  if(raw!==null||bridge?.unavailable||Object.hasOwn(records,'self'))return null;
  try{
   if(Object.hasOwn(records,'life')||['life','sand-pass-dec26','sand-cloud-passes-v1'].some(
      k=>storage().getItem('duo_'+k)!=null))return null
  }catch{return null}
  return fresh
 }
 let account=resolve();
 function read(k,fallback=null){
  if(k==='self')return account===fresh?fallback:account&&{...account};
  const value=load(k);
  if(!bridge||!keys.has(k)||!account)return value??fallback;
  const row=records[k],recovered=backup(k);
  // During owner recovery, don't overwrite another owner's native progress
  // with stale WebView data. Only restore fields in the profile allowlist.
  if(recovered!==undefined&&(conflict||row[0]==='1'||value==null||project(k,value)===undefined)){
   if(write(k,recovered))mirror(k,recovered,true);
   return recovered??fallback
  }
  if(value!=null)mirror(k,value,true);
  return value??fallback
 }
 function store(k,v){
  if(k==='self'){
   if(!account||!identity(v)||account!==fresh&&v.key!==account.key)return false;
   const next=project('self',v),ok=write(k,next);
   if(!mirror(k,next,ok)&&!ok)return false;
   account=next;
   return true
  }
  const ok=write(k,v);
  return mirror(k,v,ok)||ok
 }
 return {read,store}
}
