import {deviceAuth} from './profile-store.js';
// A journal is personal to a profile. Only explicitly shared dates have a
// remote copy. The outbox and local edits are committed in the same write.
const service=typeof __PLAY_HOST__!=='undefined'?__PLAY_HOST__:'ws://127.0.0.1:4316/v1/play';
const dayKey=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&
 Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const sky=i=>Number.isInteger(i)&&i>=0&&i<=6;
const text=(s,n)=>typeof s==='string'&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)&&Array.from(s).length<=n;
// Project only journal fields. Do not enqueue malformed local data, or
// accidentally share a form's transient state with the online service.
function project(e){
 if(!dayKey(e?.date)||!sky(e.sky)||e.end!==null&&!sky(e.end)||!text(e.note,400)||
    !Array.isArray(e.items)||e.items.length>16||!Array.isArray(e.after)||e.after.length>8)return;
 const items=[],after=[];
 for(const i of e.items){
   if(!text(i?.text,80)||!i.text.trim()||typeof i.done!=='boolean'||typeof i.keep!=='boolean'||
      typeof i.time!=='string'||i.time!==''&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(i.time))return;
   items.push({text:i.text,time:i.time,done:i.done,keep:i.keep})
 }
 for(const a of e.after){
   if(!dayKey(a?.date)||!text(a.text,200)||!a.text.trim())return;
   after.push({date:a.date,text:a.text})
 }
 return {date:e.date,sky:e.sky,end:e.end,items,note:e.note,after}
}
export function dayStore(self,onChange,notice,options={}){
 const storage=()=>options.storage||env.localStorage;
 const local='duo_day_v1_'+self.key;
 const env=options.environment||window,doc=env.document;
 const own=new Map(),other=new Map(),requests=new Map();
 let active=false,socket=null,snapshot=null,q=0,tries=0,writing=null;
 let reconnect,deadline,expiry,resume,storageWarned=false;
 const device=options.native;
 let fresh=false,lastFrame='',ack=[];
 function mirror(){
   if(!device||storageWarned)return;
   // Prefer the latest dates even if an older review was just posted.
   const rows=d.rows().sort((a,b)=>b.entry.date.localeCompare(a.entry.date));
   const frame={owner:self.key,pair:d.pair,fresh,peer:fresh?d.peer:null,ack,
    rows:rows.filter(r=>r.mine).slice(0,14).concat(fresh?rows.filter(r=>!r.mine).slice(0,14):[])};
   const serialized=JSON.stringify(frame);
   if(serialized===lastFrame)return;
   if(device('mirror',frame)){lastFrame=serialized;ack=[]}
 }
 function changed(){mirror();onChange()}
 function collect(){
   if(!device||storageWarned)return [];
   const pending=device('pending');
   const applied=[];
   if(Array.isArray(pending)&&pending.length){
     const prior=new Map();
     for(const p of pending){
       const row=own.get(p.date),it=row?.entry?.items[p.index];
       if(!it||it.text!==p.text||it.keep!==p.keep||it.time!==p.time||it.done===p.done)continue;
       if(!prior.has(p.date))prior.set(p.date,row);
       const entry=structuredClone(row.entry);
       entry.items[p.index].done=p.done;
       own.set(p.date,{...row,entry,at:Date.now(),pending:row.pending||row.shared});
       applied.push(p)
     }
     if(prior.size&&!persist()){
       for(const [k,v] of prior)own.set(k,v);
       notice('本机空间不足，桌面勾选尚未写入日常');
       return []
     }
     // Acknowledge only after the journal and its shared outbox are durable.
     ack=pending.map(p=>p.id);lastFrame='';
     mirror();flush()
   }else mirror();
   return applied
 }
 const d={
  pair:'',peer:null,code:'',expires:0,status:'offline',busy:false,
  get pending(){let n=0;for(const item of own.values())if(item.pending)n++;return n},
  rows(){
   const rows=[];
   for(const row of own.values())if(row.entry)rows.push({...row,mine:true});
   for(const row of other.values())rows.push({...row,mine:false,shared:true,pending:false});
   return rows.sort((a,b)=>b.at-a.at||Number(b.mine)-Number(a.mine))
  },
  collect,start,stop,refresh,retry,send,
  save(entry,share=false){
   const page=project(entry);
   if(!page){notice('请检查日记中的日期、时间和文字长度');return false}
   if(share&&!d.pair){notice('请先绑定伙伴，再分享这一天');return false}
   return edit(page.date,page,!!share)
  },
  erase(date){return dayKey(date)&&edit(date,null,false)}
 };
 try{
   const saved=JSON.parse(storage().getItem(local));
   if(saved&&Array.isArray(saved.rows)&&typeof saved.pair==='string'){
     d.pair=saved.pair;
     for(const [date,row] of saved.rows){
       if(!dayKey(date)||!Number.isFinite(row?.at))continue;
       const pending=!!d.pair&&row.pending===true;
       const entry=project(row.entry);
       if(entry?.date===date||pending&&row.entry===null)
         own.set(date,{entry:entry||null,at:row.at,pending,shared:!!(entry&&d.pair&&row.shared===true)})
     }
   }
 }catch{storageWarned=true}
 function persist(){
   try{
     storage().setItem(local,JSON.stringify({pair:d.pair,rows:[...own]}));
     storageWarned=false;return true
   }catch{return false}
 }
 function cache(){
   if(!persist()&&!storageWarned){storageWarned=true;notice('本机空间不足，暂时无法更新日记缓存')}
 }
 function edit(date,entry,shared){
   const old=own.get(date),pending=!!(d.pair&&(shared||old?.shared||old?.pending));
   // A date made private or deleted keeps a tombstone until the server
   // confirms removal. Never include the private text in that request.
   if(!entry&&!pending)own.delete(date);
   else own.set(date,{entry,at:Date.now(),shared,pending});
   if(!persist()){
     if(old)own.set(date,old);else own.delete(date);
     notice('日记保存失败，请检查本机存储空间');return false
   }
   // Do not leave a retraction behind a slower upload. Socket ordering
   // makes remove follow put even when the user now closes the page.
   if(!shared&&pending&&writing&&d.status==='online'&&!d.busy){
     writing={date,row:own.get(date)};
     ask('remove',{pair:d.pair,date},writing)
   }else flush();
   changed();return true
 }
 function populate(state){
   const newPair=state.pair!==d.pair;
   if(newPair){
     // Rebinding cannot carry pending writes, dates or deletion requests
     // to a different partner, even after an offline edit and cold start.
     for(const [date,row] of own){
       if(!row.entry)own.delete(date);
       else if(row.shared||row.pending)own.set(date,{...row,shared:false,pending:false})
     }
   }
   fresh=true;d.pair=state.pair;d.peer=state.peer;d.code=state.code||'';
   clearTimeout(expiry);
   d.expires=d.code?Date.now()+state.expires-(state.server||Date.now()):0;
   if(d.code)expiry=setTimeout(()=>{d.code='';d.expires=0;changed()},Math.max(0,d.expires-Date.now()));
   other.clear();
   const seen=new Set();
   for(const {mine,at,entry} of state.entries){
     if(!mine){other.set(entry.date,{at,entry});continue}
     seen.add(entry.date);
     const old=own.get(entry.date);
     if(!old||old.shared&&!old.pending)own.set(entry.date,{at,entry,shared:true,pending:false})
   }
   for(const [date,row] of own)if(row.shared&&!row.pending&&!seen.has(date))
     own.set(date,{...row,shared:false});
   cache();changed()
 }
 function update(m){
   if(!d.pair||m.pair!==d.pair)return;
   const {entry,at,date}=m;
   if(m.mine){
     const existing=own.get(date);
     // Local edits are complete snapshots. Only the ack matching the
     // specific edit in flight can clear its pending flag.
     if(existing?.pending){
       if(writing?.row===existing&&writing.date===date)writing.at=at;
       return
     }
     if(existing&&!existing.shared)return;
     if(entry)own.set(date,{entry,at,shared:true,pending:false});
     else own.delete(date);
     cache()
   }else if(entry)other.set(date,{at,entry});
   else other.delete(date);
   changed()
 }
 function ask(op,fields={},write=null){
   const id=++q;
   try{
     socket.send(JSON.stringify({op,q:id,...fields}));
     requests.set(id,{op,write,timer:setTimeout(disconnect,15000)});
     return true
   }catch{disconnect();return false}
 }
 function flush(){
   if(d.status!=='online'||!d.pair||d.busy||writing||resume)return;
   for(const [date,row] of own)if(row.pending){
     writing={date,row};
     if(row.shared)ask('put',{pair:d.pair,entry:row.entry},writing);
     else ask('remove',{pair:d.pair,date},writing);
     return
   }
 }
 function acknowledged(m){
   const request=requests.get(m.q);
   if(!request)return;
   requests.delete(m.q);clearTimeout(request.timer);
   const {op,write}=request;
   if(write){
     if(writing===write)writing=null
   }else if(op!=='hello'&&op!=='sync')d.busy=false;
   if(m.error){
     notice(m.error);
     if(op==='hello')return disconnect();
     if(write&&m.retryMs)resume=setTimeout(()=>{resume=null;flush()},Math.max(600,m.retryMs));
     changed();return
   }
   if(op==='hello'){d.status='online';tries=0}
   if(write&&own.get(write.date)===write.row){
     const {row,date}=write;
     if(row.entry)own.set(date,{...row,pending:false,at:row.shared&&write.at||row.at});
     else own.delete(date);
     cache()
   }
   flush();changed()
 }
 function incoming(m){
   if(m.op==='moments'&&m.pair===d.pair)return options.moments?.();
   if(m.op==='state')snapshot=m;
   else if(m.op==='history'&&snapshot&&snapshot.pair===m.pair)snapshot.entries.push(...m.entries);
   else if(m.op==='change')return update(m);
   else if(m.op==='ack')return acknowledged(m);
   else return;
   if(!m.more){const state=snapshot;snapshot=null;populate(state)}
 }
 function send(op,extra={}){
   if(d.status!=='online'){notice('请联网后再试');retry();return false}
   if(d.busy||!['invite','cancel','join','unlink'].includes(op))return false;
   if(!ask(op,op==='unlink'?{pair:d.pair}:op==='join'?{code:String(extra.code)}:{}))return false;
   d.busy=true;changed();return true
 }
 function refresh(){
   if(d.status==='online'){
     if(![...requests.values()].some(r=>r.op==='sync'))ask('sync')
   }else retry()
 }
 function connect(){
   clearTimeout(reconnect);
   if(!active||socket||doc.hidden||env.navigator?.onLine===false)return;
   d.status='connecting';changed();
   let ws;
   try{
     const Socket=options.WebSocket||env.WebSocket;
     ws=socket=new Socket(options.endpoint||service.replace(/play$/,'day'))
   }catch{return disconnect()}
   deadline=setTimeout(disconnect,12000);
   ws.onopen=()=>{
     if(ws!==socket)return;
     clearTimeout(deadline);
     ask('hello',{...deviceAuth(),key:self.key,name:self.name,avatar:self.avatar})
   };
   ws.onmessage=e=>{
     if(ws!==socket)return;
     let m;
     try{m=JSON.parse(e.data)}catch{return disconnect()}
     incoming(m)
   };
   ws.onclose=ws.onerror=()=>{if(ws===socket)disconnect()}
 }
 function disconnect(){
   const old=socket;socket=null;
   try{old?.close()}catch{}
   for(const req of requests.values())clearTimeout(req.timer);
   requests.clear();snapshot=writing=null;d.status='offline';d.busy=false;
   clearTimeout(deadline);clearTimeout(resume);resume=null;clearTimeout(reconnect);
   if(active){
     if(!doc.hidden&&env.navigator?.onLine!==false)reconnect=setTimeout(connect,Math.min(30000,700*2**tries++));
     changed()
   }
 }
 function retry(){if(d.status==='online')flush();else connect()}
 function visibility(){if(doc.hidden)disconnect();else {if(collect().length)onChange();connect()}}
 function start(){
   if(active)return;
   active=true;tries=0;collect();
   env.addEventListener('online',connect);env.addEventListener('offline',disconnect);
   doc.addEventListener('visibilitychange',visibility);
   connect()
 }
 function stop(){
   if(!active)return;
   active=false;
   env.removeEventListener('online',connect);env.removeEventListener('offline',disconnect);
   doc.removeEventListener('visibilitychange',visibility);
   disconnect();clearTimeout(expiry);other.clear();d.peer=null;d.code='';d.expires=0
 }
 return d
}
