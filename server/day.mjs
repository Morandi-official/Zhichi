// Private Day to Day journal. A game-room code or a display name never grants
// access. Only the two existing device identities can address a shared row.
// Nothing is sent to room peers or performance logs.
import {createHash,randomBytes,randomInt} from 'node:crypto';
import {mkdirSync,lstatSync,chmodSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {WebSocketServer} from 'ws';
import {feedEndpoint,momentsStore} from './moments.mjs';

const auth=key=>createHash('sha256').update('zhichi-day-v1/'+key).digest('hex');
const ttl=600000;
const dateOK=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&
 !isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const sky=n=>Number.isInteger(n)&&n>=0&&n<=6;
const isText=(s,k)=>typeof s==='string'&&s.length<=k*2&&Array.from(s).length<=k&&
 !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s);
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const nameOf=n=>Array.from(n.normalize('NFC').replace(/[^\p{L}\p{N}_. -]/gu,'').trim()).slice(0,10).join('')||'旅行者';

// Only project explicitly supported fields. The client cannot supply an
// owner, a publication time, another member's identity or a storage path.
function normalize(v){
 if(!object(v)||!dateOK(v.date)||!sky(v.sky)||!(v.end===null||sky(v.end))||
    !isText(v.note,400)||!Array.isArray(v.items)||v.items.length>16||
    !Array.isArray(v.after)||v.after.length>8)return;
 const items=[],after=[];
 for(const i of v.items){
   if(!object(i)||!isText(i.text,80)||!i.text.trim()||typeof i.done!=='boolean'||
      typeof i.keep!=='boolean'||typeof i.time!=='string'||
      (i.time!==''&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(i.time)))return;
   items.push({text:i.text,time:i.time,done:i.done,keep:i.keep})
 }
 for(const a of v.after){
   if(!object(a)||!dateOK(a.date)||!isText(a.text,200)||!a.text.trim())return;
   after.push({date:a.date,text:a.text})
 }
 return {date:v.date,sky:v.sky,end:v.end,items,note:v.note,after}
}

// Node >=22.13. Lazy open keeps games and calls available even if the
// journal is unused or its private storage cannot be opened.
function database(dir,cloud){
 let file=':memory:';
 if(dir){
   const base=join(realpathSync(dir),'day');
   if(!cloud)mkdirSync(base,{mode:0o700,recursive:true});
   const st=lstatSync(base);
   if(!st.isDirectory()||(st.mode&0o077))throw Error('Private directory required');
   file=join(base,'journal.sqlite');
   const dbFile=lstatSync(file,{throwIfNoEntry:false});
   if(cloud&&(!dbFile||!dbFile.size))throw Error('Missing restored journal');
   if(dbFile&&(!dbFile.isFile()||dbFile.nlink!==1))throw Error('Invalid journal')
 }
 const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
 const db=new DatabaseSync(file);
 try{
   if(dir)chmodSync(file,0o600);
   if(cloud){
     db.exec('PRAGMA temp_store=MEMORY');
     const tables=new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(r=>r.name));
     if(!['links','voucher_awards','days','moment_posts','moment_comments','moment_media','moment_gc'].every(t=>tables.has(t))||
        db.prepare('PRAGMA quick_check').get().quick_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())
       throw Error('Invalid restored journal');
   }
   db.exec(`
     PRAGMA foreign_keys=ON;
     PRAGMA secure_delete=ON;
     PRAGMA journal_mode=${cloud?'MEMORY':'WAL'};
     PRAGMA synchronous=FULL;
     PRAGMA wal_autocheckpoint=128;
     PRAGMA journal_size_limit=1048576;
     PRAGMA cache_size=-1024;
     PRAGMA max_page_count=65536;
     CREATE TABLE IF NOT EXISTS links(
       owner TEXT PRIMARY KEY,pair TEXT NOT NULL,other TEXT NOT NULL UNIQUE,
       name TEXT NOT NULL,avatar INTEGER NOT NULL
     ) WITHOUT ROWID;
     CREATE TABLE IF NOT EXISTS voucher_awards(
       receipt TEXT PRIMARY KEY,owner TEXT NOT NULL,
       qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 100),at INTEGER NOT NULL
     ) WITHOUT ROWID;
     CREATE TABLE IF NOT EXISTS days(
       owner TEXT NOT NULL REFERENCES links(owner) ON DELETE CASCADE,
       day TEXT NOT NULL,at INTEGER NOT NULL,body TEXT NOT NULL,
       PRIMARY KEY(owner,day)
     ) WITHOUT ROWID;
   `);
   const sql=s=>db.prepare(s);
   return {
     db,feed:momentsStore(db,dir,cloud?.media),
     tickets:sql('SELECT COALESCE(SUM(qty),0) AS tickets FROM voucher_awards WHERE owner=?'),
     partner:sql(`SELECT a.pair,b.owner,b.name,b.avatar FROM links a JOIN links b
       ON a.other=b.owner AND b.other=a.owner AND a.pair=b.pair WHERE a.owner=?`),
     update:sql('UPDATE links SET name=?,avatar=? WHERE owner=? AND (name<>? OR avatar<>?)'),
     bind:sql('INSERT INTO links(owner,pair,other,name,avatar) VALUES(?,?,?,?,?),(?,?,?,?,?)'),
     unlink:sql('DELETE FROM links WHERE owner IN (?,?) AND pair=?'),
     rows:sql(`SELECT day,owner,at,body FROM days WHERE owner=?
       UNION ALL SELECT day,owner,at,body FROM days WHERE owner=? ORDER BY day DESC`),
     recent:sql('SELECT at,body FROM days WHERE owner=? ORDER BY day DESC LIMIT 14'),
     one:sql('SELECT at,body FROM days WHERE owner=? AND day=?'),
     write:sql(`INSERT INTO days(owner,day,at,body) VALUES(?,?,?,?)
       ON CONFLICT(owner,day) DO UPDATE SET at=excluded.at,body=excluded.body`),
     remove:sql('DELETE FROM days WHERE owner=? AND day=?')
   }
 }catch(e){db.close();throw e}
}
function transmit(client,message){
 const ws=client.ws;
 if(ws.readyState!==1)return;
 // Never let a slow/disconnected reader fill the shared game heap.
 if(ws.bufferedAmount>4*1024*1024){ws.terminate();return}
 ws.send(JSON.stringify(message))
}
function limit(rates,key,now,burst,ms){
 let rate=rates.get(key);
 if(!rate){
   if(rates.size>=4096)return 60000;
   rate={budget:burst,time:now};rates.set(key,rate)
 }
 rate.budget=Math.min(burst,rate.budget+Math.max(0,now-rate.time)/ms);
 rate.time=now;
 if(rate.budget<1)return Math.ceil(ms*(1-rate.budget));
 rate.budget--;
 return 0
}

export function dayService(dir,{clock=Date.now,members,bindingChanged,cloud}={}){
 const sockets=new WebSocketServer({noServer:true,maxPayload:20*1024,perMessageDeflate:false});
 const invites=new Map(),codes=new Map(),rates=new Map(),clients=new Set();
 if(cloud&&(!cloud.root||!['put','read','drop'].every(k=>typeof cloud.media?.[k]==='function')||
    typeof cloud.commit!=='function'||typeof cloud.fault!=='function'))throw Error('Incomplete day store');
 let data=cloud?database(cloud.root,cloud):undefined;
 // In cloud mode all journal I/O shares one queue. Game traffic never waits
 // for OpenList and only sees the last committed reciprocal link snapshot.
 const count=cloud&&data.db.prepare('SELECT total_changes() AS n');
 const garbage=cloud&&data.db.prepare('SELECT 1 FROM moment_gc LIMIT 1');
 function bonds(){
   const links=new Map();
   for(const {owner} of data.db.prepare('SELECT owner FROM links').all()){
     const link=data.partner.get(owner);
     if(link)links.set(owner,{pair:link.pair,other:link.owner})
   }
   return links
 }
 let committed=cloud&&bonds(),pending=Promise.resolve(),queued=0,events;
 let failed=false,closed=false,collecting=false,nextReap=0;
 function after(fn){if(events)events.push(fn);else fn()}
 function send(c,message){after(()=>transmit(c,message))}
 function fault(){
   failed=true;committed.clear();
   // Let the caller reject this request before the controller restarts us.
   setImmediate(()=>{
     for(const c of clients)c.ws.close(1011);
     void Promise.resolve().then(()=>cloud.fault()).catch(()=>{})
   })
 }
 function serial(task,mode=''){
   if(!cloud)return task();
   if(failed||closed||queued>=64)return Promise.reject(Error('Day storage unavailable'));
   queued++;
   const result=pending.then(async()=>{
     if(failed||closed)throw Error('Day storage unavailable');
     const before=count.get().n,notify=[];
     let answer,error;
     events=notify;
     try{answer=await task()}catch(e){error=e}finally{events=null}
     const changed=before!==count.get().n;
     if(changed){
       try{
         await cloud.commit();
         committed=bonds()
       }catch(e){fault();throw e}
     }
     if(!closed&&!collecting&&mode!=='gc'&&(changed||mode==='reap')&&garbage.get()){
       collecting=true;
       // A failed or interrupted drop is retried from the committed GC
       // table on the next sweep. Clearing it is itself a committed write.
       serial(data.feed.clean,'gc').catch(()=>{}).finally(()=>{collecting=false})
     }
     if(error)throw error;
     if(!closed)for(const fn of notify)fn();
     return answer
   });
   const release=()=>{queued--};
   pending=result.then(release,release);
   return result
 }
 function cancel(owner){
   const invite=invites.get(owner);
   if(invite){codes.delete(invite.code);invites.delete(owner)}
 }
 function state(c,now){
   const link=data.partner.get(c.id),offer=invites.get(c.id);
   const active=offer&&now<offer.expires&&!link;
   let page={op:'state',server:now,pair:link?.pair||'',entries:[],
     peer:link?{name:link.name,avatar:link.avatar}:null,
     code:active?offer.code:'',expires:active?offer.expires:0};
   if(link){
     for(const row of data.rows.iterate(c.id,link.owner)){
       if(c.ws.readyState!==1)return;
       if(page.entries.length===64){
         send(c,{...page,more:true});
         page={op:'history',pair:link.pair,entries:[],more:false}
       }
       page.entries.push({mine:c.id===row.owner,at:row.at,entry:JSON.parse(row.body)})
     }
   }
   send(c,page)
 }
 function refresh(now,...ids){
   for(const c of clients)if(ids.includes(c.id))state(c,now)
 }
 function handle(c,m,now,ack){
   const slow=ms=>{if(ms){ack('操作太快，请稍后重试',ms);return true}};
   if(slow(limit(rates,'addr:'+c.ip,now,96,80)))return;
   if(m.op==='hello'){
     if(c.id||typeof m.key!=='string'||!/^[a-f0-9]{32}$/.test(m.key)||
        typeof m.name!=='string'||m.name.length>80||
        !Number.isInteger(m.avatar)||m.avatar<0||m.avatar>19)return ack('身份信息无效');
     const id=members?members.authorizedOwner(m.key,m.device):auth(m.key);
     if(members){
       if(!id){c.ws.close(4403);return}
       c.authorized=()=>!!members.check(m.key,m.device)
     }
     const name=nameOf(m.name),avatar=m.avatar;
     if(slow(limit(rates,'login:'+id,now,12,1800)))return;
     data??=database(dir);
     const peer=data.partner.get(id);
     const changed=peer&&data.update.run(name,avatar,id,name,avatar).changes;
     Object.assign(c,{id,name,avatar});
     const offer=invites.get(id);
     if(offer){offer.name=name;offer.avatar=avatar}
     state(c,now);
     if(changed)refresh(now,peer.owner);
     return ack()
   }
   if(!c.id)return ack('请先连接日记');
   if(slow(limit(rates,'user:'+c.id,now,24,500)))return;
   if(m.op==='ping')return ack();
   if(m.op==='sync'){
     if(slow(limit(rates,'sync:'+c.id,now,6,3000)))return;
     state(c,now);return ack()
   }
   const link=data.partner.get(c.id);
   if(m.op==='invite'||m.op==='cancel'||m.op==='join'){
     if(link)return ack('已有绑定伙伴');
     if(m.op==='invite'){
       if(slow(limit(rates,'invite:'+c.ip,now,6,10000)))return;
       if(invites.size>=1024)return ack('请稍后再试');
       let code;
       do{code=String(randomInt(10000000,100000000))}while(codes.has(code));
       cancel(c.id);
       const invite={code,id:c.id,name:c.name,avatar:c.avatar,expires:now+ttl};
       invites.set(c.id,invite);codes.set(code,invite)
     }else if(m.op==='cancel'){
       cancel(c.id)
     }else{
       if(slow(limit(rates,'guess:'+c.ip,now,10,6000)||limit(rates,'all',now,50,1000)))return;
       const other=codes.get(m.code);
       if(!other||now>=other.expires||other.id===c.id)return ack('邀请码无效或已过期');
       // One SQL statement commits both owners or neither. A new pairing
       // gets a fresh identifier even if the same two devices bind again.
       const pair=randomBytes(16).toString('hex');
       data.bind.run(c.id,pair,other.id,c.name,c.avatar,other.id,pair,c.id,other.name,other.avatar);
       cancel(c.id);cancel(other.id);
       refresh(now,c.id,other.id);return ack()
     }
     refresh(now,c.id);return ack()
   }
   if(!link||m.pair!==link.pair)return ack('绑定已变更，请重新同步');
   if(m.op==='unlink'){
     // The journal's shared projection is erased. Posts and their attachments
     // remain private to each original author, never a subsequent partner.
     data.feed.unlink(link.pair,()=>data.unlink.run(c.id,link.owner,link.pair));
     after(()=>bindingChanged?.());
     // Secure delete writes zeroes over the old cells. Fold those pages
     // back into the database and discard older journal frames as well.
     data.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
     refresh(now,c.id,link.owner);return ack()
   }
   const entry=m.op==='put'?normalize(m.entry):null;
   const date=m.op==='remove'?m.date:entry?.date;
   if(!dateOK(date))return ack('请检查日期和日记内容');
   let at=now;
   if(entry){
     const body=JSON.stringify(entry);
     const old=data.one.get(c.id,date);
     if(old?.body===body)at=old.at;
     else{
       if(old)at=Math.max(now,old.at+1);
       data.write.run(c.id,date,at,body)
     }
   }else if(data.remove.run(c.id,date).changes){
     data.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
   }
   for(const to of clients){
     if(to.id===c.id||to.id===link.owner)
       send(to,{op:'change',mine:to.id===c.id,pair:link.pair,date,at,entry})
   }
   ack()
 }
 const feed=feedEndpoint((m,ip,reject)=>serial(()=>{
   const owner=members?members.authorizedOwner(m.key,m.device):auth(m.key);
   if(!owner)reject('设备未获授权',403);
   const now=clock();
   if(limit(rates,'feed-ip:'+ip,now,180,80)||limit(rates,'feed:'+owner,now,120,100)||
      (m.op==='upload'||m.op==='publish'||m.op==='comment')&&limit(rates,'write:'+owner,now,32,900))
     reject('操作太快，请稍后再试',429);
   data??=database(dir);
   // Awards are issued outside the app. Return only this device's cumulative
   // total so cold-start sync is idempotent even before pairing is restored.
   if(m.op==='vouchers')return data.tickets.get(owner);
   const link=data.partner.get(owner),pair=link?.pair||'',other=link?.owner||'';
   if(m.pair!==pair)reject('绑定已变更，请重新同步',409);
   data.feed.sweep(now);
   const current=()=>(!members||!!members.check(m.key,m.device))&&(data.partner.get(owner)?.pair||'')===pair;
   function notify(shared){
     for(const c of clients)if(c.id===owner||shared&&shared===pair&&c.id===other)
       send(c,{op:'moments',pair})
   }
   return data.feed.run({owner,pair,other,now,current,notify},m)
 }));
 // Background sync for Android RemoteViews. No unshared rows, new dates,
 // client-provided text, owner selection, or implicit link changes here.
 async function widget(req,res){
   const reject=n=>{res.statusCode=n;res.end()};
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||
      req.headers.origin||req.headers['content-encoding'])return reject(415);
   const len=Number(req.headers['content-length']);
   if(!Number.isInteger(len)||len<2||len>8192)return reject(413);
   if(limit(rates,'widget:'+req.socket.remoteAddress,clock(),48,500))return reject(429);
   const chunks=[];
   for await(const chunk of req)chunks.push(chunk);
   let m;
   try{m=JSON.parse(Buffer.concat(chunks).toString())}catch{return reject(400)}
   if(!object(m)||typeof m.key!=='string'||!/^[0-9a-f]{32}$/.test(m.key)||
      typeof m.pair!=='string'||!/^[0-9a-f]{32}$/.test(m.pair)||
      !Array.isArray(m.patches)||m.patches.length>32||m.patches.some(p=>
       !object(p)||!dateOK(p.date)||!Number.isInteger(p.index)||p.index<0||p.index>15||
       !Number.isSafeInteger(p.at)||typeof p.done!=='boolean'))return reject(400);
   const id=members?members.authorizedOwner(m.key,m.device):auth(m.key);
   if(!id)return reject(403);
   const now=clock();
   if(limit(rates,'desk:'+id,now,18,1100))return reject(429);
   let answer;
   try{answer=await serial(()=>widgetState(id,now,m))}
   catch{return reject(503)}
   if(!answer)return reject(403);
   res.setHeader('Content-Type','application/json; charset=utf-8');
   res.end(JSON.stringify(answer))
 }
 function widgetState(id,now,m){
   if(cloud&&members&&!members.check(m.key,m.device))return;
   data??=database(dir);
   const link=data.partner.get(id);
   if(!link||link.pair!==m.pair)return {pair:''};
   const applied=[];
   // No await between revision check and commit. Each date is applied
   // together, even if several checkboxes were tapped while offline.
   for(const date of new Set(m.patches.map(p=>p.date))){
     const row=data.one.get(id,date);
     if(!row)continue;
     const entry=JSON.parse(row.body);
     const edits=m.patches.filter(p=>p.date===date);
     if(!edits.every(p=>p.at===row.at&&entry.items[p.index]))continue;
     for(const p of edits)entry.items[p.index].done=p.done;
     const body=JSON.stringify(entry);
     let at=row.at;
     if(body!==row.body){
       at=Math.max(now,row.at+1);
       data.write.run(id,date,at,body);
       for(const to of clients)if(to.id===id||to.id===link.owner)
         send(to,{op:'change',mine:to.id===id,pair:link.pair,date,at,entry})
     }
     applied.push({date,at})
   }
   const rows=data.recent.all(link.owner).map(r=>({mine:false,shared:true,pending:false,
     at:r.at,entry:JSON.parse(r.body)}));
   const {posts}=data.feed.list({owner:id,pair:link.pair,other:link.owner},{},true);
   return {pair:link.pair,peer:{name:link.name,avatar:link.avatar},rows,applied,posts}
 }
 function open(ws,ip){
   const c={ws,ip,last:clock(),ping:0};
   clients.add(c);
   ws.on('error',()=>ws.terminate());
   ws.on('close',()=>clients.delete(c));
   ws.on('pong',()=>{if(c.id)c.last=clock()});
   ws.on('message',(bytes,binary)=>{
     if(binary||ws.readyState!==1)return ws.terminate();
     let m;
     try{m=JSON.parse(bytes.toString())}catch{return ws.close(1008)}
     if(!object(m)||!Number.isSafeInteger(m.q)||m.q<=0||typeof m.op!=='string')return ws.close(1008);
     const now=clock();
     if(!c.id&&now-c.last>9000)return ws.terminate();
     if(c.id)c.last=now;
     const ack=(error,retryMs)=>send(c,{op:'ack',q:m.q,server:now,error,retryMs});
     if(cloud){
       serial(()=>{
         if(ws.readyState!==1)return;
         if(c.authorized&&!c.authorized())return ws.close(4403);
         handle(c,m,clock(),ack)
       }).catch(()=>transmit(c,{op:'ack',q:m.q,server:clock(),error:'日记同步暂不可用，请稍后重试'}));
     }else{
       try{handle(c,m,now,ack)}
       catch{ack('日记同步暂不可用，请稍后重试')}
     }
   })
 }
 function reap(){
   const now=clock();
   if(!cloud){try{data?.feed.sweep(now)}catch{}}
   else if(now>=nextReap){
     nextReap=now+60000;
     serial(()=>data.feed.sweep(clock()),'reap').catch(()=>{})
   }
   for(const [id,x] of invites)if(now>=x.expires)cancel(id);
   for(const [key,x] of rates)if(now-x.time>120000)rates.delete(key);
   for(const c of clients){
     if(now-c.last>(c.id?60000:9000))c.ws.terminate();
     else if(c.id&&now-c.ping>=25000&&c.ws.readyState===1){c.ping=now;c.ws.ping()}
   }
 }
 function close(){
   if(closed)return;
   closed=true;
   for(const c of clients)c.ws.terminate();
   sockets.close();
   if(cloud)return pending.then(()=>data.db.close());
   data?.db.close()
 }
 function refreshBindings(){
   for(const c of clients)if(c.authorized&&!c.authorized()){
     clients.delete(c);c.ws.close(4403)
   }
 }
 // Internal, reciprocal link only. No journal entries, names, keys or
 // invitation codes cross into the game relay.
 function bondLink(owner){
   if(!members||closed||failed)return;
   if(cloud)return committed.get(owner);
   data??=database(dir);
   const link=data.partner.get(owner);
   if(link)return {pair:link.pair,other:link.owner}
 }
 return {sockets,open,reap,close,widget,feed,refreshBindings,bondLink}
}
