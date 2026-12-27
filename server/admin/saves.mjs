// Cloud saves belong to the enrolled account, never to a user-supplied slot
// owner or a device. Pairing replaces the device but keeps the account ID.
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {lstatSync,readFileSync,chmodSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const origin='https://appassets.androidplatform.net';
const MiB=1024*1024,limit=6*MiB;
const slots=new Set('blade blade2 ice box slime papa1 papa2 papa3 drift air rabbit life native world ledger mail legacy passes'.split(' '));
const flash=new Set('blade blade2 ice box slime papa1 papa2 papa3'.split(' '));
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const uint=x=>Number.isSafeInteger(x)&&x>=0;
const utf8=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
class Failure extends Error{
 constructor(status,message){super(message);this.status=status}
}
const requireValue=(test,status=400,message='存档内容无效')=>{if(!test)throw new Failure(status,message)};
const progress=ok=>requireValue(ok,422,'无法用较早的进度覆盖已有存档');
function json(s){
 try{return JSON.parse(s)}
 catch{throw new Failure(400,'存档格式不正确')}
}
function record(s){
 requireValue(typeof s==='string');
 const o=json(s);
 requireValue(object(o)&&!Object.hasOwn(o,'owner'));
 return o
}
const nonempty=s=>typeof s==='string'&&!!s.trim()&&!/^(?:null|undefined|false|NaN|0|""|\{\s*\}|\[\s*\])$/i.test(s.trim());
function meaningful(v){
 if(Array.isArray(v))return v.length>0;
 if(object(v))return Object.keys(v).length>0;
 return typeof v==='string'?nonempty(v):Number.isFinite(v)&&v>0
}
function includesAll(before,after){
 if(!Array.isArray(before)||!before.length)return;
 progress(Array.isArray(after));
 const values=new Set(after);
 progress(before.every(v=>values.has(v)))
}
// The packaged Ruffle build uses a TCSO container with an AMF3 dense
// array of twelve level flags. Read only this known field. Never convert,
// deserialize arbitrary AMF objects, or reserialize a player's slot.
const levelTag=Buffer.concat([Buffer.from([31]),Buffer.from('levels_unlocked'),Buffer.from([9,25,1])]);
function bladeFlags(s,name){
 if(!s)return;
 if(s.trim().startsWith('{')){
  let o;
  try{o=JSON.parse(s)}catch{return}
  if(!object(o))return;
  requireValue(!Object.hasOwn(o,'owner'));
  const n=o.levels_unlocked;
  if(Array.isArray(n)&&n.length===12&&n.every(x=>x===0||x===1))
   return n.reduce((m,v,i)=>m|(v<<i),0);
  if((uint(n)||typeof n==='string'&&/^\d+$/.test(n))&&Number(n)<=12)return (1<<Number(n))-1;
  return
 }
 const b=Buffer.from(s,'base64');
 if(b.length<64||b.readUInt16BE(0)!==191||b.readUInt32BE(2)!==b.length-6||
    b.toString('latin1',6,10)!=='TCSO'||b.readUInt16BE(16)!==15||
    b.toString('latin1',18,33)!==(name==='blade'?'so_doubleedged1':'so_doubleedged2')||
    b.readUInt32BE(33)!==3)return;
 const start=b.indexOf(levelTag,37);
 if(start<0||b.indexOf(levelTag,start+1)!==-1)return;
 let pos=start+levelTag.length,flags=0;
 for(let i=0;i<12;i++){
  if(b[pos++]!==4)return;
  const bit=b[pos++];
  if(bit!==0&&bit!==1)return;
  flags|=bit<<i
 }
 if(b[pos]===0)return flags
}
function unity(s){
 // Android may wrap Base64 at column boundaries. Reject malformed encodings
 // instead of silently discarding characters as Buffer.from would.
 const b64=s.replace(/[\r\n]/g,'');
 requireValue(b64.length<=4*Math.ceil(MiB/3),413,'沙画存档过大');
 const bytes=Buffer.from(b64,'base64');
 requireValue(bytes.length<=MiB,413,'沙画存档过大');
 const canonical=bytes.toString('base64');
 requireValue(b64===canonical||b64===canonical.replace(/=+$/,''));
 let plain;
 try{plain=utf8(bytes)}catch{throw new Failure(400,'沙画存档格式不正确')}
 const {sand}=record(plain);
 requireValue(object(sand)&&meaningful(sand));
 return sand
}
function unityProgress(sand){
 // curLevelId is a configuration ID, not a progress counter. Older saves
 // use different locations for the durable entitlement and receipt markers.
 let used=0,initialized=false;
 const received=[];
 for(const r of [sand.guideRecord,sand.adRecord,sand.localRecord]){
  if(!object(r))continue;
  if(r.zhichiWalletV2===1)initialized=true;
  if(uint(r.zhichiLevelPassV1))used=Math.max(used,r.zhichiLevelPassV1);
  for(const [k,v] of Object.entries(r))if(/^zhichiMail_[0-9a-f]{32}$/.test(k)&&v===1)received.push(k)
 }
 const cleared=Array.isArray(sand.playedLevelIds)?sand.playedLevelIds.length:0;
 return {used,received,cleared,initialized}
}
function validate(name,s,previous){
 requireValue(slots.has(name)&&nonempty(s));
 if(flash.has(name)){
  if(name==='blade'||name==='blade2'){
   const prev=bladeFlags(previous,name),next=bladeFlags(s,name);
   if(prev!=null)progress(next!=null&&(prev&next)===prev)
  }
  return
 }
 if(name==='native'){
  const sand=unity(s);
  const old=previous&&unity(previous);
  if(old){
   if(uint(old.passed))progress(uint(sand.passed)&&sand.passed>=old.passed);
   const a=unityProgress(old),b=unityProgress(sand);
   progress(b.cleared>=a.cleared&&b.used>=a.used&&(!a.initialized||b.initialized));
   includesAll(a.received,b.received)
  }
  return
 }
 const v=record(s),old=previous&&record(previous);
 switch(name){
 case 'drift':case 'air':case 'rabbit':
  requireValue(meaningful(v.data));break;
 case 'life':
  requireValue(v.xp>0||v.online>0||v.duels>0||v.bond?.seconds>0||v.bond?.days>0||
   [v.games,v.badges,v.avatars,v.history,v.recent].some(meaningful));break;
 case 'legacy':
  requireValue(v.granted===true);break;
 case 'passes':
  requireValue(uint(v.count)&&v.count>0);
  if(old)progress(v.count>=old.count);
  break;
 case 'mail':{
  requireValue(uint(v.extra)&&object(v.receipts));
  const n=v.native;
  requireValue(n===null||object(n)&&uint(n.coins)&&uint(n.passed)&&uint(n.tickets)&&uint(n.at)&&
   Array.isArray(n.items)&&n.items.length===3&&n.items.every(uint));
  if(old){
   progress(v.extra>=old.extra);
   if(old.native)progress(n&&n.passed>=old.native.passed);
   for(const id of Object.keys(old.receipts)){
    progress(Object.hasOwn(v.receipts,id)&&v.receipts[id]===old.receipts[id])
   }
  }
  break
 }
 case 'world':case 'ledger':{
  const a=record(v.album),prev=old&&record(old.album);
  if(name==='world'){
   requireValue((Array.isArray(a.won)||uint(a.coins))&&
     (a.won===undefined||Array.isArray(a.won)&&a.won.every(uint)));
   if(Array.isArray(prev?.won))progress(Array.isArray(a.won));
   includesAll(prev?.won,a.won);
   if(uint(prev?.passed))progress(uint(a.passed)&&a.passed>=prev.passed);
   if(Array.isArray(prev?.mail))includesAll(prev.mail,a.mail)
  }else requireValue(a.shared===1&&Array.isArray(a.gifts));
  includesAll(prev?.gifts,a.gifts);
  break
 }
 }
}

function file(path){
 const stat=lstatSync(path,{throwIfNoEntry:false});
 if(stat&&(!stat.isFile()||stat.nlink!==1))throw Error('Unsafe cloud save file');
 return stat
}
function seal(secret,aad,bytes){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',secret,iv);
 cipher.setAAD(Buffer.from(aad));
 const content=Buffer.concat([cipher.update(bytes),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),content])
}
function unseal(secret,aad,body){
 const b=Buffer.from(body);
 const decipher=createDecipheriv('aes-256-gcm',secret,b.subarray(0,12));
 decipher.setAAD(Buffer.from(aad));
 decipher.setAuthTag(b.subarray(12,28));
 return Buffer.concat([decipher.update(b.subarray(28)),decipher.final()])
}
const checkTag='zhichi/saves/key/v1';
const marker=Buffer.from('cloud-saves-v1');
const context=(id,rev,at)=>'zhichi/saves/v1/'+id+'/'+rev+'/'+at;

export class Saves{
 #db;
 #key;
 #members;
 #active=0;
 constructor(dir,members){
  if(!lstatSync(dir).isDirectory()||typeof members?.check!=='function'||typeof members.device!=='function')
   throw Error('Invalid cloud save configuration');
  this.#members=members;
  const database=join(dir,'saves.sqlite'),secret=join(dir,'saves.key');
  const db=file(database),key=file(secret);
  const sidecars=['-wal','-shm','-journal'].map(suffix=>file(database+suffix));
  if(!db&&(key||sidecars.some(Boolean))||db&&(!key||!db.size)||key&&key.size!==32)
   throw Error('Restore the original cloud save database and matching key');
  if(!key)writeFileSync(secret,randomBytes(32),{flag:'wx',mode:0o600,flush:true});
  chmodSync(secret,0o600);
  this.#key=readFileSync(secret);
  const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
  this.#db=new DatabaseSync(database);
  try{
   chmodSync(database,0o600);
   this.#db.exec('PRAGMA busy_timeout=2000; PRAGMA trusted_schema=OFF; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA wal_autocheckpoint=512; PRAGMA journal_size_limit=4194304;');
   if(!db){
    this.#transaction(()=>{
     this.#db.exec(`
      CREATE TABLE guard(id INTEGER PRIMARY KEY CHECK(id=1), token BLOB NOT NULL) STRICT;
      CREATE TABLE versions(
       user TEXT NOT NULL, rev INTEGER NOT NULL, at INTEGER NOT NULL, body BLOB NOT NULL,
       PRIMARY KEY(user,rev)
      ) STRICT, WITHOUT ROWID;
     `);
     this.#db.prepare('INSERT INTO guard VALUES(1,?)').run(seal(this.#key,checkTag,marker))
    })
   }
   const lock=this.#db.prepare('SELECT token FROM guard WHERE id=1').get();
   if(!lock||!unseal(this.#key,checkTag,lock.token).equals(marker))throw Error('Invalid cloud save key');
   this.#db.prepare('SELECT user,rev,at,body FROM versions LIMIT 0')
  }catch(e){this.close();throw e}
 }
 #transaction(fn){
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const result=fn();
   this.#db.exec('COMMIT');
   return result
  }catch(e){this.#db.exec('ROLLBACK');throw e}
 }
 #auth(key,device){
  requireValue(typeof key==='string'&&/^[a-f0-9]{32}$/.test(key)&&typeof device==='string'&&/^[a-f0-9]{64}$/.test(device),403,'设备未获授权');
  const id=this.#members.check(key,device);
  requireValue(typeof id==='string'&&!!id&&this.#members.device(device)===id,403,'设备未获授权');
  return id
 }
 #read(id,head){
  const cols=head?'rev,at':'rev,at,body';
  const row=this.#db.prepare('SELECT '+cols+' FROM versions WHERE user=? ORDER BY rev DESC LIMIT 1').get(id);
  const out={ok:true,rev:row?.rev??0,at:row?.at??0};
  if(!head)out.data=row?JSON.parse(utf8(unseal(this.#key,context(id,row.rev,row.at),row.body))):{};
  return out
 }
 #write(id,m){
  requireValue(uint(m.base)&&object(m.patch)&&Object.keys(m.patch).length>0);
  return this.#transaction(()=>{
   const current=this.#read(id,false);
   requireValue(m.base===current.rev,409,'云存档已更新，请先同步');
   const data=current.data;
   let changed=false;
   for(const [name,value] of Object.entries(m.patch)){
    requireValue(slots.has(name)&&nonempty(value));
    if(data[name]===value)continue;
    validate(name,value,data[name]);
    data[name]=value;
    changed=true
   }
   if(!changed)return {ok:true,rev:current.rev,at:current.at};
   if(data.mail&&data.native&&(m.patch.native||m.patch.mail)){
    // Android can still be flushing Unity when the JS ledger changes.
    // A native marker may arrive first; the inverse must not retire a grant.
    const ids=Object.keys(record(data.mail).receipts);
    if(ids.length){
     const state=unityProgress(unity(data.native));
     if(state.initialized){
      const receipts=new Set(state.received);
      requireValue(ids.every(k=>receipts.has('zhichiMail_'+k)),503,'等待沙画写入奖励记录')
     }
    }
   }
   const plain=Buffer.from(JSON.stringify(data));
   requireValue(plain.length<=limit,413,'存档过大');
   const rev=current.rev+1,at=Math.max(Date.now(),current.at+1);
   const body=seal(this.#key,context(id,rev,at),plain);
   requireValue(this.#auth(m.key,m.device)===id,403,'设备未获授权');
   this.#db.prepare('INSERT INTO versions(user,rev,at,body) VALUES(?,?,?,?)').run(id,rev,at,body);
   if(rev>10)this.#db.prepare('DELETE FROM versions WHERE user=? AND rev<=?').run(id,rev-10);
   return {ok:true,rev,at}
  })
 }
 async receive(req,res){
  const h=req.headers;
  res.setHeader('Vary','Origin');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  let counted=false;
  try{
   requireValue(req.url==='/v1/saves'&&req.method==='POST',404,'地址无效');
   requireValue(req.socket?.encrypted===true&&h.origin===origin,403,'来源不受支持');
   res.setHeader('Access-Control-Allow-Origin',origin);
   requireValue(!h['content-encoding']&&!h['transfer-encoding']&&/^text\/plain(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||''),415,'请求格式不受支持');
   const length=Number(h['content-length']);
   requireValue(Number.isSafeInteger(length)&&length>=2&&length<=limit,413,'请求大小不符合要求');
   requireValue(this.#active<3,429,'请稍后再试');
   this.#active++;counted=true;
   const chunks=[];
   let size=0;
   for await(const chunk of req){
    size+=chunk.length;
    requireValue(size<=length,413,'请求大小不符合要求');
    chunks.push(chunk)
   }
   requireValue(size===length);
   let m;
   try{m=JSON.parse(utf8(Buffer.concat(chunks)))}
   catch{throw new Failure(400,'请求内容有误')}
   requireValue(object(m));
   const id=this.#auth(m.key,m.device);
   const writing=m.op==='write';
   requireValue(writing||m.op==='read');
   const allowed=writing?['key','device','op','base','patch']:['key','device','op','head'];
   requireValue(Object.keys(m).every(k=>allowed.includes(k))&&(m.head===undefined||typeof m.head==='boolean'));
   // No await between the current binding check and the transaction. A
   // slow request cannot complete under a binding revoked mid-upload.
   const result=writing?this.#write(id,m):this.#read(id,m.head===true);
   res.end(JSON.stringify(result))
  }catch(e){
   if(res.destroyed||res.writableEnded)return;
   const known=e instanceof Failure;
   res.statusCode=known?e.status:503;
   if(!req.complete)res.setHeader('Connection','close');
   res.end(JSON.stringify({ok:false,error:known?e.message:'云存档暂不可用，请稍后再试'}))
  }finally{if(counted)this.#active--}
 }
 close(){
  this.#db?.close();
  this.#db=undefined;
  this.#key?.fill(0)
 }
}
