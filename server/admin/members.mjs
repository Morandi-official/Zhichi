// Private two-member installation registry. Only the play hello may enroll
// a device. Other endpoints are read-only authorization checks.
import {createHash,createHmac,createCipheriv,createDecipheriv,randomBytes,randomInt} from 'node:crypto';
import {lstatSync,readFileSync,writeFileSync,chmodSync} from 'node:fs';
import {join} from 'node:path';

const hex=n=>{const p=new RegExp('^[a-f0-9]{'+n+'}$');return x=>typeof x==='string'&&p.test(x)};
const isID=hex(12),isKey=hex(32),isDevice=hex(64);
const hash=key=>createHash('sha256').update('zhichi-day-v1/'+key).digest('hex');
const int=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const text=(s,n)=>typeof s==='string'&&s.length<=n&&s.trim()!==''&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s);
const profile=m=>text(m?.name,80)&&int(m.avatar,19);
const stock=(v,n)=>Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>int(v[i],n));
const fail=error=>({ok:false,error});
function file(path){
 const f=lstatSync(path,{throwIfNoEntry:false});
 if(f&&(!f.isFile()||f.nlink!==1))throw Error('Unsafe member data file');
 return f
}
function pairingCode(){
 const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 return Array.from({length:12},()=>chars[randomInt(chars.length)]).join('')
}
function wallet(w,target,now){
 if(w==null)return null;
 if(!int(w.coins,9999999)||!int(w.passed,2500)||!stock(w.items,99999)||
   !int(w.tickets,target==='native'?10000:0)||!int(w.at,Number.MAX_SAFE_INTEGER))return false;
 return JSON.stringify({coins:w.coins,items:w.items,passed:w.passed,tickets:w.tickets,at:Math.min(w.at,now)})
}
function order(row){
 return {id:row.id,target:row.target,coins:row.coins,items:[row.erase,row.shuffle,row.magnet],tickets:row.tickets}
}
export class Members{
 #db;
 #secret;
 constructor(dir){
  const seed=join(dir,'members-seed.json'),secret=join(dir,'members.key'),db=join(dir,'members.sqlite');
  if(!lstatSync(dir).isDirectory()||!file(seed)||file(seed).size>4096)throw Error('Invalid member configuration');
  const users=JSON.parse(readFileSync(seed,'utf8'));
  if(!Array.isArray(users)||users.length!==2||users.some(u=>!profile(u)||!isDevice(u.owner))||
     users[0].owner===users[1].owner)throw Error('Exactly two distinct authorized owners required');
  const exists=file(db);
  // A missing database must not silently undo registrations and revocations.
  if(!exists&&file(secret))throw Error('Restore the original member registry');
  file(db+'-wal');file(db+'-shm');file(db+'-journal');
  if(!file(secret)){
   if(exists)throw Error('Restore the original member key');
   writeFileSync(secret,randomBytes(32),{flag:'wx',mode:0o600,flush:true})
  }
  if(file(secret).size!==32)throw Error('Invalid member key');
  chmodSync(secret,0o600);
  this.#secret=readFileSync(secret);
  const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
  this.#db=new DatabaseSync(db);
  try{
   chmodSync(db,0o600);
   this.#db.exec(`
    PRAGMA busy_timeout=3000;
    PRAGMA foreign_keys=ON;
    PRAGMA secure_delete=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    PRAGMA wal_autocheckpoint=128;
    PRAGMA journal_size_limit=1048576;
    CREATE TABLE IF NOT EXISTS accounts(
      id TEXT PRIMARY KEY, owner TEXT UNIQUE NOT NULL, name TEXT NOT NULL, avatar INTEGER NOT NULL,
      device TEXT UNIQUE, sealed BLOB, code TEXT UNIQUE, expires INTEGER,
      last INTEGER NOT NULL DEFAULT 0, synced INTEGER NOT NULL DEFAULT 0, build INTEGER,
      saves TEXT NOT NULL DEFAULT '[]', native TEXT, recovery TEXT,
      CHECK ((device IS NULL)=(sealed IS NULL))
    ) STRICT;
    -- A pre-enrollment uninstall can lose the only copy of a login key.
    -- Keep the allowlisted owner stable for Day, bonds, awards and backups.
    CREATE TABLE IF NOT EXISTS restored_logins(
      user TEXT PRIMARY KEY REFERENCES accounts(id), credential TEXT UNIQUE NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS bindings(
      device TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES accounts(id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS awards(
      id TEXT PRIMARY KEY, request TEXT UNIQUE NOT NULL, user TEXT NOT NULL REFERENCES accounts(id),
      target TEXT NOT NULL, coins INTEGER NOT NULL, tickets INTEGER NOT NULL,
      erase INTEGER NOT NULL, shuffle INTEGER NOT NULL, magnet INTEGER NOT NULL,
      at INTEGER NOT NULL, claimed INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS awaiting ON awards(user,claimed,target);
   `);
   this.#write(()=>{
    const current=this.#sql('SELECT * FROM accounts').all();
    if(!current.length){
     if(exists)throw Error('Empty member registry');
     for(const u of users)this.#sql('INSERT INTO accounts(id,owner,name,avatar) VALUES(?,?,?,?)')
      .run(randomBytes(6).toString('hex'),u.owner,u.name.trim(),u.avatar)
    }else{
     if(current.length!==2||current.some(r=>!users.some(u=>u.owner===r.owner)))throw Error('Member allowlist mismatch');
     for(const r of current)if(r.sealed)this.#recover(r);
     if(this.#sql('SELECT 1 FROM restored_logins l LEFT JOIN accounts a ON a.id=l.user WHERE a.sealed IS NULL OR l.credential IN (SELECT owner FROM accounts)').get())throw Error('Member recovery mismatch')
    }
   })
  }catch(err){this.close();throw err}
 }
 #sql(sql){return this.#db.prepare(sql)}
 #write(fn){
  this.#db.exec('BEGIN IMMEDIATE');
  try{const result=fn();this.#db.exec('COMMIT');return result}
  catch(e){this.#db.exec('ROLLBACK');throw e}
 }
 #digest(kind,value){
  return createHmac('sha256',this.#secret).update('member-v1/'+kind+'/'+value).digest('hex')
 }
 #seal(account,key){
  const iv=randomBytes(12);
  const c=createCipheriv('aes-256-gcm',this.#secret,iv);
  c.setAAD(Buffer.from(account.id+'/'+account.owner));
  const body=Buffer.concat([c.update(Buffer.from(key,'hex')),c.final()]);
  return Buffer.concat([iv,c.getAuthTag(),body])
 }
 #recover(r){
  const b=Buffer.from(r.sealed);
  const c=createDecipheriv('aes-256-gcm',this.#secret,b.subarray(0,12));
  c.setAAD(Buffer.from(r.id+'/'+r.owner));
  c.setAuthTag(b.subarray(12,28));
  const key=Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('hex');
  const login=this.#sql('SELECT credential FROM restored_logins WHERE user=?').get(r.id);
  if(!isKey(key)||hash(key)!==(login?.credential??r.owner))throw Error('Member identity mismatch');
  return {key,name:r.name,avatar:r.avatar}
 }
 #login(key){
  return this.#sql(`SELECT a.id,a.owner,a.device,a.name,a.avatar FROM accounts a LEFT JOIN restored_logins l ON a.id=l.user
   WHERE COALESCE(l.credential,a.owner)=?`).get(hash(key))
 }
 device(device){
  if(!isDevice(device))return null;
  return this.#sql('SELECT id FROM accounts WHERE device=?').get(this.#digest('device',device))?.id??null
 }
 #authorized(key,device){
  if(!isKey(key))return null;
  const r=this.#login(key);
  if(!r)return null;
  if(r.device)return isDevice(device)&&this.#digest('device',device)===r.device?r:null;
  // An old installation may use its original key up to the first binding.
  // A device cannot register itself by opening a journal or uploading metrics.
  return device==null||device===''?r:null
 }
 check(key,device){return this.#authorized(key,device)?.id??null}
 authorizedOwner(key,device){return this.#authorized(key,device)?.owner??null}
 auth(m){
  if(!m||typeof m!=='object'||Array.isArray(m))return null;
  const known=isKey(m.key),modern=isDevice(m.device);
  if(!known&&m.key!=null&&m.key!==''||!modern&&m.device!=null&&m.device!==''||
     m.build!=null&&!int(m.build,2147483647))return null;
  const invite=m.invite??'';
  if(typeof invite!=='string'||invite.length>32)return null;
  const code=invite.replace(/[ -]/g,'').toUpperCase();
  if(invite&&(!modern||!(/^[A-Z0-9]{12}$/).test(code)))return null;
  return this.#write(()=>{
   const now=Date.now(),build=m.build??null,repair=m.repair===true||m.repair===1;
   const account=known?this.#login(m.key):null;
   // An obsolete key must not be treated as an anonymous new installation.
   if(known&&!account&&this.#sql('SELECT 1 FROM accounts WHERE owner=?').get(hash(m.key)))return null;
   const d=modern?this.#digest('device',m.device):null;
   const existing=d&&this.#sql('SELECT user FROM bindings WHERE device=?').get(d)?.user;
   if(code){
    const next=this.#sql('SELECT * FROM accounts WHERE code=? AND expires>?')
     .get(this.#digest('code',code),now);
    // A code must never take over another enrolled installation. Remember
    // superseded bindings as well, to prevent cross-account device reuse.
    if(!next||next.device===d||existing&&existing!==next.id||account&&account.id!==next.id)return null;
    let recover;
    if(next.sealed)recover=this.#recover(next);
    else{
     // Only the explicit admin first-device flow can set code on an
     // unbound row. Rotate at redemption, never on issue or cancellation.
     const key=randomBytes(16).toString('hex');
     this.#sql('INSERT INTO restored_logins(user,credential) VALUES(?,?)').run(next.id,hash(key));
     next.sealed=this.#seal(next,key);
     recover={key,name:next.name,avatar:next.avatar}
    }
    this.#sql('INSERT OR IGNORE INTO bindings VALUES(?,?)').run(d,next.id);
    this.#sql('UPDATE accounts SET device=?,sealed=?,code=NULL,expires=NULL,last=?,build=? WHERE id=?')
      .run(d,next.sealed,now,build,next.id);
    return {id:next.id,recover}
   }
   if(existing){
    if(account&&account.id!==existing)return null;
    const r=this.#sql('SELECT * FROM accounts WHERE id=? AND device=?').get(existing,d);
    if(!r)return null; // Retired device. The old key alone cannot reactivate it.
    if(!account||repair){
     const recover=this.#recover(r);
     this.#sql('UPDATE accounts SET last=?,build=COALESCE(?,build) WHERE id=?').run(now,build,r.id);
     return {id:r.id,recover}
    }
   }
   if(!account||account.device&&account.device!==d||(!repair||!d)&&!profile(m))return null;
   if(!account.device&&d){
    this.#sql('INSERT INTO bindings VALUES(?,?)').run(d,account.id);
    this.#sql('UPDATE accounts SET device=?,sealed=?,code=NULL,expires=NULL WHERE id=?').run(d,this.#seal(account,m.key),account.id);
    if(repair){
     this.#sql('UPDATE accounts SET last=?,build=COALESCE(?,build) WHERE id=?').run(now,build,account.id);
     return {id:account.id,recover:{key:m.key,name:account.name,avatar:account.avatar}}
    }
   }
   this.#sql('UPDATE accounts SET name=?,avatar=?,last=?,build=COALESCE(?,build) WHERE id=?')
    .run(m.name.trim(),m.avatar,now,build,account.id);
   return {id:account.id}
  })
 }
 touch(id,saves){
  if(!isID(id))return false;
  const now=Date.now();
  if(saves==null)return !!this.#sql('UPDATE accounts SET last=? WHERE id=?').run(now,id).changes;
  if(!Array.isArray(saves)||saves.length>32||saves.some(s=>!text(s?.game,80)||
   s.label!=null&&s.label!==''&&!text(s.label,160)||s.at!=null&&!int(s.at,Number.MAX_SAFE_INTEGER)))return false;
  const data=saves.map(s=>({game:s.game,label:s.label||'',at:s.at==null?0:Math.min(now,s.at)}));
  return !!this.#sql('UPDATE accounts SET last=?,synced=?,saves=? WHERE id=?').run(now,now,JSON.stringify(data),id).changes
 }
 inventory(id,m){
  if(!isID(id)||!m||typeof m!=='object'||Array.isArray(m))return false;
  const now=Date.now(),native=wallet(m.native,'native',now),recovery=wallet(m.recovery,'recovery',now);
  if(native===false||recovery===false)return false;
  return !!this.#sql(`UPDATE accounts SET last=?,synced=?,native=COALESCE(?,native),
   recovery=COALESCE(?,recovery) WHERE id=?`).run(now,now,native,recovery,id).changes
 }
 claim(id,orderid){
  if(!isID(id)||!isKey(orderid))return false;
  return !!this.#sql('UPDATE awards SET claimed=COALESCE(claimed,?) WHERE user=? AND id=?')
   .run(Date.now(),id,orderid).changes
 }
 pending(id){
  if(!isID(id))return [];
  // Interleave the two independent saves so one unopened board cannot
  // permanently block the other behind eight unclaimable orders.
  return this.#sql(`SELECT * FROM awards WHERE user=? AND claimed IS NULL
   ORDER BY row_number() OVER(PARTITION BY target ORDER BY rowid),rowid LIMIT 8`).all(id).map(order)
 }
 users(){
  const now=Date.now();
  return this.#db.prepare('SELECT * FROM accounts ORDER BY rowid').all().map(r=>({
   inviteExpires:r.code&&r.expires>now?r.expires:0,
   id:r.id,name:r.name,avatar:r.avatar,device:!!r.device,build:r.build,last:r.last,synced:r.synced,
   saves:JSON.parse(r.saves),native:JSON.parse(r.native),recovery:JSON.parse(r.recovery),
   grants:this.#sql('SELECT * FROM awards WHERE user=? ORDER BY rowid DESC').all(r.id)
    .map(g=>({...order(g),at:g.at,claimed:g.claimed}))
  }))
 }
 grant(b){
  if(b?.confirm!==true||!isID(b.user)||!isKey(b.request)||!['native','recovery'].includes(b.target)||
     !int(b.coins,99999)||!stock(b.items,99)||!int(b.tickets,b.target==='native'?99:0)||
     !b.coins&&!b.tickets&&!b.items.some(Boolean))return fail('请核对用户、存档和发放数量');
  return this.#write(()=>{
   if(!this.#sql('SELECT id FROM accounts WHERE id=?').get(b.user))return fail('找不到该用户');
   const previous=this.#sql('SELECT * FROM awards WHERE request=?').get(b.request);
   if(previous){
    const same=previous.user===b.user&&previous.target===b.target&&previous.coins===b.coins&&
      previous.tickets===b.tickets&&order(previous).items.every((v,i)=>v===b.items[i]);
    return same?{ok:true,id:previous.id,duplicate:true}:fail('此请求已经使用，请刷新发放记录')
   }
   if(b.tickets){
    const {total}=this.#sql('SELECT COALESCE(SUM(tickets),0) AS total FROM awards WHERE user=?').get(b.user);
    if(total+b.tickets>10000)return fail('累计发放将超出选关券上限')
   }
   const id=randomBytes(16).toString('hex');
   this.#sql('INSERT INTO awards VALUES(?,?,?,?,?,?,?,?,?,?,NULL)')
    .run(id,b.request,b.user,b.target,b.coins,b.tickets,...b.items,Date.now());
   return {ok:true,id}
  })
 }
 invite(b){
  if(b?.confirm!==true||!isID(b.user))return fail('请确认换机用户');
  return this.#write(()=>{
   const now=Date.now(),r=this.#sql('SELECT device,code,expires FROM accounts WHERE id=?').get(b.user);
   if(!r)return fail('找不到该用户');
   const pending=r.code&&r.expires>now?r.expires:0;
   const unbound=r.device===null;
   if((b.first===true)!==unbound||(unbound&&b.expectedExpires==null)||
      (b.expectedExpires!==undefined&&b.expectedExpires!==pending))
     return fail('设备或换机码状态已变化，请刷新后重新核对');
   if(b.revoke===true){
    if(!pending||pending!==b.expectedExpires)return fail('该换机码已失效');
    this.#sql('UPDATE accounts SET code=NULL,expires=NULL WHERE id=?').run(b.user);
    return {ok:true,revoked:true}
   }
   const code=pairingCode(),expires=now+600000;
   if(b.expectedExpires!==undefined&&expires<=pending)return fail('请稍候再试');
   this.#sql('UPDATE accounts SET code=?,expires=? WHERE id=?').run(this.#digest('code',code),expires,b.user);
   return {ok:true,code,expires,now}
  })
 }
 close(){this.#db?.close();this.#db=null;this.#secret?.fill(0)}
}
