// Delivery runs only on the device owning a writable board. Neither a
// spectator nor a stale reply from another profile may mutate the save.
const id=/^[a-f0-9]{32}$/,key='duo_sand_mail_v1';
const validId=v=>typeof v==='string'&&id.test(v);
const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const stock=(items,max)=>Array.isArray(items)&&items.length===3&&[0,1,2].every(i=>count(items[i],max));
const load=k=>JSON.parse(localStorage.getItem(k)||'null');
const save=state=>localStorage.setItem(key,JSON.stringify(state));
function owner(){
 try{const k=load('duo_self')?.key;if(validId(k))return k}catch{}
 return null
}
function read(who){
 const s=load(key);
 if(!who||s&&s.owner!==who)return null;
 if(!s)return {owner:who,extra:0,receipts:{},native:null};
 if(!count(s.extra,10000)||!s.receipts||typeof s.receipts!=='object'||Array.isArray(s.receipts))return null;
 return s
}
function recovery(){
 const a=JSON.parse(load('duo_sand_world')?.album||'null');
 if(!count(a?.coins,9999999)||!stock(a.items,99999)||a.shared!==1||a.starter!==2)return null;
 const wins=new Set(a.won||[]);
 let passed=0;
 while(passed<2500&&wins.has(passed+1))passed++;
 return {coins:a.coins,items:a.items,passed,tickets:0,at:Date.now()}
}
export function sandStatus(){
 let native=null,compat=null;
 try{
  const state=read(owner());
  if(state){
   const a=state.native;
   if(count(a?.coins,9999999)&&stock(a.items,99999)&&count(a.passed,2500)&&
     count(a.tickets,10000)&&count(a.at,Number.MAX_SAFE_INTEGER)){
    native={coins:a.coins,items:a.items,passed:a.passed,tickets:a.tickets,at:a.at}
   }
   compat=recovery()
  }
 }catch{}
 return {native,recovery:compat}
}
const ready=()=>globalThis.window?.dispatchEvent?.(new Event('sand-wallet-ready'));
let active;
function activate(target,apply){
 const who=owner();
 if(!who)return;
 const state=read(who);
 if(!state)return;
 // Do not adopt an existing wallet under another profile on a later launch.
 if(!load(key))save(state);
 active?.close();
 const session=active={target,apply,live:()=>active===session&&who===owner(),
  close(){if(active===session)active=null;clearInterval(session.timer)}};
 return session
}
export async function deliverSand(grant){
 const s=active;
 if(!s?.live()||s.target!==grant?.target||!validId(grant.id)||!count(grant.coins,99999)||
   !stock(grant.items,99)||!count(grant.tickets,s.target==='native'?99:0)||
   !grant.coins&&!grant.tickets&&!grant.items.some(Boolean))return false;
 const {id,coins,items,tickets}=grant;
 try{return (await s.apply({id,coins,items:[...items],tickets}))===true&&s.live()}catch{return false}
}
export function recoveryAdmin(apply){
 try{
  const session=activate('recovery',grant=>{
   if(!apply(grant))return false;
   const a=JSON.parse(load('duo_sand_world')?.album||'null');
   return a?.mail?.includes(grant.id)===true
  });
  if(session){
   // Notify on changes only. The recovery game persists input events,
   // including unrelated settings, in the same album.
   let prior='';
   const refresh=()=>{
    if(!session.live())return;
    const a=sandStatus().recovery;
    const now=a?[a.coins,...a.items,a.passed].join('/'):'none';
    if(now!==prior){prior=now;ready()}
   };
   session.timer=setInterval(refresh,8000);
   refresh()
  }
  return session
 }catch{return null}
}
export function nativeAdmin(port,awake){
 let busy=false,base=0,session,first=true;
 try{
  session=activate('native',update);
  if(!session)return null;
  const legacy=load('duo_sand-pass-dec26'),cloud=load('duo_sand-cloud-passes-v1');
  const who=owner();
  if(legacy?.owner===who&&legacy.granted===true)base=2;
  if(cloud?.owner===who&&count(cloud.count,9998))base+=cloud.count;
 }catch{session?.close();return null}
 function assertPasses(){
  if(!session.live())return;
  try{
   const state=read(owner());
   if(state&&state.extra)port.passes(Math.min(10000,base+state.extra))
  }catch{}
 }
 async function update(g){
  if(!session.live()||!awake()||busy)return false;
  busy=g?'grant':'read';
  try{
   const state=read(owner());
   if(!state)return false;
   if(g&&Object.hasOwn(state.receipts,g.id))return true;
   if(g&&base+state.extra+g.tickets>10000)return false;
   // Unity's receipt commits in the same save as gold and tools. If a
   // callback is lost, Unity returns today's balance on retry. Tickets
   // use the original cumulative ceiling, never a mutable "remaining".
   const row=await (g?port.send('mail:'+g.id,g.coins,...g.items):port.send('brief'));
   if(!session.live()||row?.length!==7||!count(row[6],10000))return false;
   if(g){state.receipts[g.id]=g.tickets;state.extra+=g.tickets}
   const next={coins:row[0],items:row.slice(1,4),passed:row[4],tickets:Math.max(0,base+state.extra-row[6])};
   const old=state.native;
   if(first||g||!old||old.coins!==next.coins||old.passed!==next.passed||old.tickets!==next.tickets||
      next.items.some((n,i)=>n!==old.items[i])){
    state.native={...next,at:Date.now()};
    save(state);first=false;
    if(g?.tickets)assertPasses();
    queueMicrotask(ready)
   }
   return true
  }catch{return false}
  finally{busy=false}
 }
 session.timer=setInterval(()=>update(),8000);
 queueMicrotask(()=>{if(session.live()){assertPasses();update().then(ok=>{if(!ok&&session.live())ready()})}});
 return {close:session.close,get busy(){return busy==='grant'},
  passes(n){
   if(!session.live()||!count(n,10000))return;
   base=Math.max(base,n);
   port.passes(Math.min(10000,base+(read(owner())?.extra||0)))
  },
  resume(){if(session.live()){assertPasses();ready()}}
 }
}
