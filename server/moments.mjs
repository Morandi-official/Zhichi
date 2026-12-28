// Entries are owned by a device, shared only into the pair in which they
// were published. An opaque media id alone is never a download credential.
import {randomBytes} from 'node:crypto';
import {constants,lstatSync,mkdirSync,realpathSync,promises as fs} from 'node:fs';
import {join} from 'node:path';

const mimeImage='image/jpeg',mimeVoice='audio/mp4',MiB=1024*1024,lease=2*3600000;
const appOrigin='https://appassets.androidplatform.net';
const id=()=>randomBytes(16).toString('hex');
const token=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
class FeedError extends Error{
 constructor(message,status=400){super(message);this.status=status}
}
function reject(message,status){throw new FeedError(message,status)}
function missing(){reject('动态不存在或已不可见',404)}
function text(s,n){
 if(typeof s!=='string'||s.length>2*n||Array.from(s).length>n||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff]/u.test(s))
   reject('请检查文字内容和长度');
 return s.trim()
}

// WebView sends a simple POST. The Android service does not send an Origin.
export function feedEndpoint(run){
 let active=0;
 return async function feed(req,res){
   res.setHeader('Vary','Origin');
   res.setHeader('Content-Type','application/json; charset=utf-8');
   let counted=false;
   try{
     const h=req.headers;
     if(h.origin!==undefined){
       if(h.origin!==appOrigin)reject('来源不受支持',403);
       res.setHeader('Access-Control-Allow-Origin',appOrigin)
     }
     if(h['content-encoding']||h['transfer-encoding']||
       !/^(?:text\/plain|application\/json)(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||''))
       reject('请求格式不受支持',415);
     const n=Number(h['content-length']);
     if(!Number.isSafeInteger(n)||n<2||n>2*MiB+4096)reject('请求大小不符合要求',413);
     // Bound the concurrent base64 and JSON allocations alongside the game server.
     if(active>=8)reject('正在处理其他请求，请稍后重试',429);
     counted=true;active++;
     const chunks=[];
     for await(const chunk of req)chunks.push(chunk);
     let m;
     try{m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}
     catch{reject('请求内容有误')}
     if(!token(m?.key)||typeof m.op!=='string'||(m.op!=='vouchers'&&m.pair!==''&&!token(m.pair)))reject('身份信息无效');
     res.end(JSON.stringify(await run(m,req.socket.remoteAddress,reject)))
   }catch(e){
     if(res.destroyed||res.writableEnded)return;
     res.statusCode=e instanceof FeedError?e.status:503;
     if(!req.complete)res.setHeader('Connection','close');
     res.end(JSON.stringify({error:e instanceof FeedError?e.message:'日常服务暂时不可用，请稍后再试'}))
   }finally{if(counted)active--}
 }
}

// Private object adapter. A future remote backend only needs put/read/drop.
// SQL retains ownership and attachment state, not a user-supplied URL or path.
function privateObjects(dir){
 if(!dir){
   const memory=new Map();
   return {put:(id,b)=>memory.set(id,b),read:id=>memory.get(id),drop:id=>memory.delete(id)}
 }
 const base=join(realpathSync(dir),'day','media');
 mkdirSync(base,{recursive:true,mode:0o700});
 const root=lstatSync(base);
 if(!root.isDirectory()||(root.mode&0o077))throw Error('Private media directory required');
 function path(key){
   if(!token(key))throw Error('Invalid object id');
   return join(base,key)
 }
 return {
   async put(key,b){
     const usage=await fs.statfs(base);
     // Keep room for game state and upgrades on the systemd host.
     const reserve=process.env.STATE_DIRECTORY?2048:64;
     if(usage.bavail*usage.bsize<reserve*MiB+b.length)reject('服务器可用空间不足，请稍后再上传',503);
     const f=await fs.open(path(key),'wx',0o600);
     try{await f.writeFile(b);await f.sync()}finally{await f.close()}
   },
   async read(key,n){
     const f=await fs.open(path(key),constants.O_RDONLY|constants.O_NOFOLLOW);
     try{
       const st=await f.stat();
       if(!st.isFile()||st.nlink!==1||st.size!==n)throw Error('Invalid media');
       return await f.readFile()
     }finally{await f.close()}
   },
   async drop(key){try{await fs.unlink(path(key))}catch(e){if(e.code!=='ENOENT')throw e}}
 }
}

// Only accept bounded JPEG frames, never SVG/HTML, and serve them only as
// base64 in authenticated JSON. Reject huge dimensions even for a tiny file.
function jpeg(b){
 if(b.length<24||b.readUInt16BE(0)!==0xffd8||b.readUInt16BE(b.length-2)!==0xffd9)return false;
 let frame=false;
 for(let i=2;i+4<b.length;){
   if(b[i++]!==0xff)return false;
   while(b[i]===0xff)i++;
   const marker=b[i++];
   if(i+2>b.length)return false;
   const size=b.readUInt16BE(i);
   if(size<2||i+size>b.length-2)return false;
   if([0xc0,0xc1,0xc2].includes(marker)){
     if(size<11||frame)return false;
     const h=b.readUInt16BE(i+3),w=b.readUInt16BE(i+5);
     if(!h||!w||h>8192||w>8192||h*w>24000000)return false;
     frame=true
   }
   if(marker===0xda)return frame&&size>=8&&i+size<b.length-2;
   i+=size
 }
 return false
}
// MediaRecorder writes the MP4 movie header either before or after mdat.
// Inspect the embedded duration and reject video tracks and truncated boxes.
function audio(b,seconds){
 let movie=0,sound=false,body=false,boxes=0;
 function scan(i,end,level){
   while(i<end){
     if(++boxes>4096||i+8>end)return false;
     let n=b.readUInt32BE(i),p=i+8;
     const k=b.toString('latin1',i+4,p);
     if(n===1){
       if(p+8>end||b.readUInt32BE(p)!==0)return false;
       n=b.readUInt32BE(p+4);p+=8
     }
     if(n<p-i||i+n>end)return false;
     if(level===0&&k==='mdat')body=i+n>p;
     else if(k===['moov','trak','mdia'][level]){
       if(!scan(p,i+n,level+1))return false
     }else if(level===1&&k==='mvhd'){
       const wide=b[p]===1,t=p+(wide?20:12);
       if(movie||b[p]>1||t+(wide?12:8)>i+n)return false;
       const scale=b.readUInt32BE(t);
       movie=(wide?Number(b.readBigUInt64BE(t+4)):b.readUInt32BE(t+4))/scale;
       if(!scale||!movie||movie>60.25||Math.abs(seconds-movie)>2)return false
     }else if(level===3&&k==='hdlr'){
       if(p+12>i+n||b.toString('latin1',p+8,p+12)!=='soun')return false;
       sound=true
     }
     i+=n
   }
   return true
 }
 return b.toString('latin1',4,8)==='ftyp'&&scan(0,b.length,0)&&movie>0&&sound&&body
}
function decode(m){
 const image=m.mime===mimeImage,voice=m.mime===mimeVoice;
 if(!image&&!voice)reject('仅支持 JPEG 图片和 M4A 语音');
 const max=image?1.5*MiB:MiB,s=m.data;
 if(typeof s!=='string'||s.length>4*Math.ceil(max/3)||s.length%4)reject('附件超出限制或编码有误',413);
 const b=Buffer.from(s,'base64');
 if(!b.length||b.length>max||b.toString('base64')!==s)reject('附件编码有误');
 if(image&&!jpeg(b))reject('无法读取这张图片');
 if(voice&&(!Number.isFinite(m.duration)||m.duration<=0||m.duration>60||!audio(b,m.duration)))
   reject('请使用 60 秒以内的 M4A 语音');
 return b
}

function interval(value,offset,month){
 if(typeof value!=='string'||!(month?/^20\d\d-\d\d$/:/^20\d\d-\d\d-\d\d$/).test(value)||
    !Number.isInteger(offset)||Math.abs(offset)>840)reject('请检查日历日期和时区');
 const iso=month?value+'-01':value;
 const d=new Date(iso);
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==iso)reject('日期无效');
 const start=+d;
 if(month)d.setUTCMonth(d.getUTCMonth()+1);
 else d.setUTCDate(d.getUTCDate()+1);
 return [start-offset*60000,+d-offset*60000]
}

export function momentsStore(db,dir,remote){
 db.exec(`
  CREATE TABLE IF NOT EXISTS moment_posts(
    seq INTEGER PRIMARY KEY,id TEXT NOT NULL UNIQUE,owner TEXT NOT NULL,pair TEXT NOT NULL,
    at INTEGER NOT NULL,body TEXT NOT NULL,mood INTEGER,nonce TEXT NOT NULL,UNIQUE(owner,nonce));
  CREATE INDEX IF NOT EXISTS moment_author ON moment_posts(owner,at DESC,seq DESC);
  CREATE INDEX IF NOT EXISTS moment_pair ON moment_posts(pair,at DESC,seq DESC);
  CREATE TABLE IF NOT EXISTS moment_comments(
    seq INTEGER PRIMARY KEY,id TEXT NOT NULL UNIQUE,post TEXT NOT NULL REFERENCES moment_posts(id) ON DELETE CASCADE,
    owner TEXT NOT NULL,at INTEGER NOT NULL,body TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS moment_thread ON moment_comments(post,seq);
  CREATE TABLE IF NOT EXISTS moment_media(
    id TEXT PRIMARY KEY,owner TEXT NOT NULL,pair TEXT NOT NULL,at INTEGER NOT NULL,
    mime TEXT NOT NULL,duration REAL NOT NULL,size INTEGER NOT NULL,ready INTEGER NOT NULL DEFAULT 0,
    post TEXT REFERENCES moment_posts(id) ON DELETE CASCADE,position INTEGER) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS moment_pending ON moment_media(post,at);
  CREATE INDEX IF NOT EXISTS moment_storage ON moment_media(owner,size);
  CREATE INDEX IF NOT EXISTS moment_attachment ON moment_media(pair,post);
  CREATE TABLE IF NOT EXISTS moment_gc(id TEXT PRIMARY KEY) WITHOUT ROWID;
  CREATE TRIGGER IF NOT EXISTS moment_collect AFTER DELETE ON moment_media BEGIN
    INSERT OR IGNORE INTO moment_gc(id) VALUES(OLD.id);
  END;
 `);
 const sql=s=>db.prepare(s);
 function transaction(write){
   db.exec('BEGIN IMMEDIATE');
   try{write();db.exec('COMMIT')}
   catch(e){try{db.exec('ROLLBACK')}catch{}throw e}
 }
 const remove=sql('DELETE FROM moment_media WHERE id=? AND post IS NULL');
 const expire=sql('DELETE FROM moment_media WHERE id IN (SELECT id FROM moment_media WHERE post IS NULL AND at<=? LIMIT 64)');
 const garbage=sql('SELECT id FROM moment_gc LIMIT 64'),cleared=sql('DELETE FROM moment_gc WHERE id=?');
 const inflight=new Set();
 let adapter,draining,nextSweep=0;
 const objects=()=>remote??(adapter??=privateObjects(dir));
 // Durable deletion queue: crashes cannot turn a withdrawn file into a
 // public orphan. A failed drop remains queued for the next pass.
 function clean(){
   if(draining)return draining;
   draining=(async()=>{
     for(const {id} of garbage.all()){
       if(inflight.has(id))continue;
       try{await objects().drop(id);cleared.run(id)}catch{}
     }
   })().finally(()=>{draining=null});
   return draining
 }
 function sweep(now){
   if(now<nextSweep)return;
   nextSweep=now+60000;
   expire.run(now-lease);
   if(!remote)clean().catch(()=>{})
 }
 function unlink(pair,detach){
   transaction(()=>{
     sql('DELETE FROM moment_comments WHERE post IN (SELECT id FROM moment_posts WHERE pair=?)').run(pair);
     sql('DELETE FROM moment_media WHERE pair=? AND post IS NULL').run(pair);
     sql("UPDATE moment_media SET pair='' WHERE pair=?").run(pair);
     sql("UPDATE moment_posts SET pair='' WHERE pair=?").run(pair);
     detach()
   });
   if(!remote)clean().catch(()=>{})
 }
 const owned=sql('SELECT count(*) AS n,coalesce(sum(size),0) AS size FROM moment_media WHERE owner=?');
 const total=sql('SELECT count(*) AS n,coalesce(sum(size),0) AS size FROM moment_media');
 const reserve=sql('INSERT INTO moment_media(id,owner,pair,at,mime,duration,size) VALUES(?,?,?,?,?,?,?)');
 const ready=sql('UPDATE moment_media SET ready=1 WHERE id=? AND post IS NULL');
 const one=sql('SELECT * FROM moment_media WHERE id=? AND ready=1');
 async function upload(c,m){
   const b=decode(m),mine=owned.get(c.owner),all=total.get();
   if(mine.size+b.length>1024*MiB||mine.n>=16384)reject('个人附件已达到 1 GiB 或数量上限，请先删除不需要的动态',413);
   if(all.size+b.length>(dir?4096:32)*MiB||all.n>=65536)reject('日常附件已达到 4 GiB 或数量上限，请联系管理员扩容',503);
   const key=id();
   reserve.run(key,c.owner,c.pair,c.now,m.mime,m.mime===mimeVoice?m.duration:0,b.length);
   inflight.add(key);
   try{
     await objects().put(key,b);
     if(!c.current()||!ready.run(key).changes)reject('绑定已变更，请重新同步',409);
     return {id:key}
   }catch(e){
     remove.run(key);throw e
   }finally{inflight.delete(key);if(!remote)await clean()}
 }
 function canRead(c,a){
   return a&&(a.owner===c.owner||a.post&&a.pair===c.pair&&a.owner===c.other)
 }
 async function read(c,m){
   const a=token(m.id)&&one.get(m.id);
   if(!canRead(c,a)||!a.post&&a.at<=c.now-lease)missing();
   const bytes=await objects().read(a.id,a.size);
   // Revocation or deletion may have run during disk I/O.
   if(!c.current()||!canRead(c,one.get(a.id)))missing();
   return {mime:a.mime,data:bytes.toString('base64')}
 }

 const visible='(owner=? OR (owner=? AND pair=?))';
 const find=sql('SELECT id,seq,owner,pair,at FROM moment_posts WHERE id=? AND '+visible);
 function post(c,key){
   const p=token(key)&&find.get(key,c.owner,c.other,c.pair);
   if(!p)missing();
   return p
 }
 const timeline=sql(`SELECT id,owner,pair,at,body,mood FROM moment_posts WHERE ${visible}
   AND at>=? AND at<? AND (at,seq)<(?,?) ORDER BY at DESC,seq DESC LIMIT ?`);
 const attachments=sql('SELECT id,mime,duration FROM moment_media WHERE post=? ORDER BY position');
 const comments=sql('SELECT id,owner,body,at FROM moment_comments WHERE post=? ORDER BY seq');
 function list(c,m={},widget=false){
   const limit=widget?15:12;
   const [start,end]=m.date===undefined?[0,Number.MAX_SAFE_INTEGER]:interval(m.date,m.offset,false);
   const cursor=m.before===undefined||m.before===''?null:post(c,m.before);
   const page=timeline.all(c.owner,c.other,c.pair,start,end,cursor?.at??end,cursor?.seq??0,limit+1);
   const posts=page.slice(0,limit).map(p=>({
     id:p.id,mine:p.owner===c.owner,shared:!!p.pair&&p.pair===c.pair,
     at:p.at,text:p.body,mood:p.mood,media:attachments.all(p.id),
     comments:widget?[]:comments.all(p.id).map(a=>({id:a.id,mine:a.owner===c.owner,text:a.body,at:a.at}))
   }));
   return {pair:c.pair,posts,more:page.length>limit}
 }
 const moods=sql(`SELECT owner,at,mood FROM moment_posts WHERE ${visible}
   AND at>=? AND at<? AND mood IS NOT NULL ORDER BY at,seq`);
 function calendar(c,m){
   const [begin,end]=interval(m.month,m.offset,true),days=new Map();
   for(const p of moods.iterate(c.owner,c.other,c.pair,begin,end)){
     const date=new Date(p.at+m.offset*60000).toISOString().slice(0,10);
     if(!days.has(date))days.set(date,{date,mine:null,peer:null});
     days.get(date)[p.owner===c.owner?'mine':'peer']=p.mood
   }
   return {days:[...days.values()]}
 }

 const existing=sql('SELECT id FROM moment_posts WHERE owner=? AND nonce=?');
 const insert=sql('INSERT INTO moment_posts(id,owner,pair,at,body,mood,nonce) VALUES(?,?,?,?,?,?,?)');
 const attach=sql('UPDATE moment_media SET post=?,position=? WHERE id=? AND post IS NULL');
 function publish(c,m){
   if(!token(m.nonce))reject('缺少发布标识');
   const previous=existing.get(c.owner,m.nonce);
   if(previous)return {id:previous.id};
   const body=text(m.text,2000),mood=m.mood??null;
   if(mood!==null&&(!Number.isInteger(mood)||mood<0||mood>9))reject('心情无效');
   if(!Array.isArray(m.media)||m.media.length>10||new Set(m.media).size!==m.media.length)reject('请检查附件数量');
   if(!body&&!m.media.length&&mood===null)reject('请写点什么再发布');
   let pics=0,voice=0;
   for(const key of m.media){
     const a=token(key)&&one.get(key);
     if(!a||a.owner!==c.owner||a.pair!==c.pair||a.post||a.at<=c.now-lease)reject('附件不可用，请重新上传');
     if(a.mime===mimeImage)pics++;else voice++
   }
   if(pics>9||voice>1)reject('每条动态最多 9 张图片和 1 段语音');
   const key=id();
   transaction(()=>{
     insert.run(key,c.owner,c.pair,c.now,body,mood,m.nonce);
     m.media.forEach((obj,i)=>attach.run(key,i,obj))
   });
   c.notify(c.pair);
   return {id:key}
 }
 const count=sql('SELECT count(*) AS n FROM moment_comments WHERE post=?');
 const reply=sql('INSERT INTO moment_comments(id,post,owner,at,body) VALUES(?,?,?,?,?)');
 const mine=sql('SELECT post FROM moment_comments WHERE owner=? AND id=?');
 const forget=sql('DELETE FROM moment_comments WHERE id=? AND owner=?');
 const erase=sql('DELETE FROM moment_posts WHERE id=? AND owner=?');
 const pages=sql('PRAGMA page_count'),free=sql('PRAGMA freelist_count');
 async function run(c,m){
   if(['publish','upload','comment'].includes(m.op)&&
      pages.get().page_count-free.get().freelist_count>49152)reject('日常存储空间不足',503);
   switch(m.op){
     case 'list':return list(c,m);
     case 'calendar':return calendar(c,m);
     case 'upload':return upload(c,m);
     case 'media':return read(c,m);
     case 'publish':return publish(c,m);
     case 'comment':{
       const p=post(c,m.id),body=text(m.text,400);
       if(!body)reject('请先输入评论');
       if(count.get(p.id).n>=80)reject('这条动态的评论已满');
       reply.run(id(),p.id,c.owner,c.now,body);
       c.notify(p.pair);return {ok:true}
     }
     case 'uncomment':{
       const comment=token(m.id)&&mine.get(c.owner,m.id);
       if(!comment)missing();
       const p=post(c,comment.post);
       forget.run(m.id,c.owner);
       db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
       c.notify(p.pair);return {ok:true}
     }
     case 'delete':{
       const p=post(c,m.id);
       if(p.owner!==c.owner)missing();
       erase.run(p.id,c.owner);
       db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
       c.notify(p.pair);if(!remote)await clean();return {ok:true}
     }
     default:reject('不支持的日常操作')
   }
 }
 // In remote mode the service drains this queue only after the index
 // containing the deletion has been durably published.
 return {run,list,unlink,sweep,clean}
}
