import {deviceAuth} from '../profile-store.js';
// An offline campaign, evaluated against the *previous* activity snapshot
// before the rolling history can change. Never send profile data or a list
// of recipients to a room. Unity owns the durable count of passes consumed.
const campaign='sand-pass-dec26';
export function reservePasses(read,store,match){
 const account=read('self');
 if(!account||!/^[0-9a-f]{32}$/.test(account.key))return false;
 const mark=read(campaign);
 if(mark?.owner===account.key)return mark.granted===true;
 if(mark)return false;
 const history=read('life')?.bond?.recent;
 const granted=match(account.name)&&Array.isArray(history)&&history.some(r=>
   r?.id==='watch'&&['2026-12-25','2026-12-26'].includes(r.day)&&r.seconds>=60);
 store(campaign,{owner:account.key,granted});
 return granted
}

// Identity-bound cumulative ceiling. Never grant by nickname or decrement a
// client balance here: the native progress record already tracks serials used.
export function accountPasses(self,legacy,read,store,request=globalThis.fetch){
 const field='sand-cloud-passes-v1',prev=read(field),owner=self.key;
 let total=prev?.owner===owner&&Number.isSafeInteger(prev.count)?Math.max(0,Math.min(9998,prev.count)):0;
 const host=typeof __PLAY_HOST__!=='undefined'?__PLAY_HOST__:'ws://127.0.0.1:4316/v1/play';
 return async (deliver,signal)=>{
  const current=()=>!signal?.aborted&&self.key===owner;
  if(!current())return false;
  const send=()=>{
   const own=read(campaign);
   const eligible=own?.owner===owner?own.granted===true:legacy;
   if(total||eligible)deliver(total+(eligible?2:0))
  };
  // The native activity can drop a callback while it is hidden, even if
  // this amount was cached successfully. Reassert the ceiling on resume.
  send();
  const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,9000);
  signal?.addEventListener('abort',abort);
  try{
   const r=await request(host.replace(/^ws/,'http').replace(/play$/,'day/feed'),{
    method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},cache:'no-store',redirect:'error',credentials:'omit',
    body:JSON.stringify({...deviceAuth(),op:'vouchers',key:owner}),signal:ctl.signal});
   if(!r.ok)return false;
   const {tickets}=await r.json();
   if(!current()||ctl.signal.aborted||!Number.isSafeInteger(tickets)||tickets<0||tickets>9998)return false;
   if(tickets>total){
    total=tickets;
    try{store(field,{owner,count:total})}catch{}
    send()
   }
   return true
  }catch{return false}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
 }
}

// One foreground Unity session owns one refresh. A native pause and a
// WebView visibility event may report the same transition in either order.
export function watchPasses(load,deliver,awake,env=globalThis){
 let closed=false,pending=null,retry=null,visible=false,attempt=0;
 const delays=[2000,6000,20000,60000];
 const cancel=()=>{
  if(retry!==null)env.clearTimeout(retry);
  retry=null;pending?.abort();pending=null
 };
 async function refresh(){
  if(closed||!awake()||pending)return;
  cancel();
  const task=pending=new AbortController();
  let ok=false;
  try{
   ok=await load(n=>{
    if(pending===task&&awake())deliver(n)
   },task.signal)
  }catch{}
  if(pending!==task)return;
  pending=null;
  if(ok||closed||!awake()){attempt=0;return}
  if(attempt<delays.length)retry=env.setTimeout(refresh,delays[attempt++])
 }
 function visibility(){
  if(closed||visible===awake())return;
  visible=!visible;attempt=0;
  if(visible)refresh();else cancel()
 }
 function online(){
  if(closed)return;
  attempt=0;
  if(!visible)visibility();else refresh()
 }
 env.addEventListener?.('online',online);
 env.document?.addEventListener('visibilitychange',visibility);
 visibility();
 return {visibility,close(){
  closed=true;cancel();
  env.removeEventListener?.('online',online);
  env.document?.removeEventListener('visibilitychange',visibility)
 }}
}
