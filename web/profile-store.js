// The WebView retains the full profile. Keep a small device-only backup of
// user choices and earned progress. No room/resume codes, activity refs,
// diagnostics, saved games, media URLs or call state cross this bridge.
const keys=new Set(['self','life','favorites','prefs','level-call','level-video','level-game',
 'cinemaDock','callQuality','tracks','last_track']);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const pick=(v,names)=>Object.fromEntries(names.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]]));
const prefKeys=['music','sfx','haptic','reduce','fps30','quality','perf',
 'bladeKeys','iceKeys','slimeKeys','boxKeys','papaKeys'];
const identity=v=>object(v)&&typeof v.key==='string'&&/^[0-9a-f]{32}$/.test(v.key);
function project(k,v){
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
export let dayNative=null;
function boot(){
 try{
  if(window!==window.top||location.origin!=='https://appassets.androidplatform.net'||
     location.pathname!=='/ui/index.html')return;
  const tag=document.querySelector('meta[name="duo-profile"]');
  if(!tag)return;
  const token=tag.content;
  tag.remove();
  const api=window.DuoProfile;
  const records=JSON.parse(api.open(token));
  if(!object(records))return;
  if(typeof window.Duo?.dayAction==='function'){
   const call=window.Duo;
   dayNative=(op,args={})=>{
    try{return JSON.parse(call.dayAction(token,op,JSON.stringify(args)))}catch{return false}
   }
  }
  return {records,save:(k,v)=>api.save(token,k,v)}
 }catch{}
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
  if(!bridge||!keys.has(k))return false;
  try{
   const json=JSON.stringify(v==null?null:project(k,v));
   if(json===undefined)return false;
   const row=(written?'0':'1')+json;
   if(records[k]!==row&&!bridge.save(k,row))return false;
   records[k]=row;
   return true
  }catch{return false}
 }
 function read(k,fallback=null){
  const value=load(k);
  if(!bridge||!keys.has(k))return value??fallback;
  const row=records[k];
  let recovered;
  if(typeof row==='string'&&/^[01]/.test(row)){
   try{
    const decoded=JSON.parse(row.slice(1));
    recovered=decoded===null?null:project(k,decoded)
   }catch{}
  }
  // Normally WebView wins (including migrations from an older build). A
  // pending edit wins over a stale WebView value until that write succeeds.
  if(recovered!==undefined&&(row[0]==='1'||value==null||project(k,value)===undefined)){
   if(write(k,recovered))mirror(k,recovered,true);
   return recovered??fallback
  }
  if(value!=null)mirror(k,value,true);
  return value??fallback
 }
 function store(k,v){
  const ok=write(k,v);
  return mirror(k,v,ok)||ok
 }
 return {read,store}
}
