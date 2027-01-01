// Only the administrator writes this state. The app receives just id and target.
import {randomBytes} from 'node:crypto';
import {promises as fs, constants as flags} from 'node:fs';
import {join} from 'node:path';

const state=dir=>join(dir,'new-year.json');
const nonce=()=>randomBytes(16).toString('hex');
const validId=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v);
const validTime=t=>Number.isSafeInteger(t)&&t>0&&t<=Date.UTC(9999,11,31,15,59,59);
const lead=15000,tail=8000;
const beijing=t=>new Date(t+8*3600000).toISOString().slice(0,19).replace('T',' ');

export async function readChime(dir){
 let file;
 try{
   file=await fs.open(state(dir),flags.O_RDONLY|flags.O_NOFOLLOW|flags.O_NONBLOCK);
 }catch(e){if(e.code==='ENOENT')return null;throw e}
 try{
   const st=await file.stat();
   if(!st.isFile()||st.nlink>1||!st.size||st.size>256)throw Error('invalid chime');
   const bytes=Buffer.alloc(257);
   const {bytesRead}=await file.read(bytes);
   if(bytesRead!==st.size)throw Error('invalid chime');
   const record=JSON.parse(bytes.toString('utf8',0,bytesRead));
   const {id,target}=record;
   if(Object.keys(record).length!==2||!validId(id)||!validTime(target))throw Error('invalid chime');
   return target+tail>Date.now()?{id,target}:null
 }finally{await file.close()}
}

async function publish(dir,chime){
 const path=state(dir);
 if(chime){
   const tmp=path+'.tmp-'+nonce();
   const f=await fs.open(tmp,'wx',0o600);
   try{
     try{await f.writeFile(JSON.stringify(chime));await f.sync()}finally{await f.close()}
     await fs.rename(tmp,path)
   }finally{await fs.unlink(tmp).catch(()=>{})}
 }else await fs.unlink(path);
 const parent=await fs.open(dir,flags.O_DIRECTORY|flags.O_RDONLY);
 try{await parent.sync()}finally{await parent.close()}
}

// Only the admin process writes. Serialize the read/compare/publish sequence
// so a stale confirmation cannot replace or cancel another administrator's run.
export function chimeWriter(dir,audit,onChime){
 let queue=Promise.resolve();
 const change=async({mode,target,expectedId})=>{
   if(!['now','schedule','cancel'].includes(mode)||
      (expectedId!==null&&!validId(expectedId))||
      (mode==='schedule'?!validTime(target):target!==undefined))
     return {status:400,message:'倒计时参数不正确'};
   const prior=await readChime(dir);
   const now=Date.now();
   if((prior?.id??null)!==expectedId||(mode==='cancel'&&(!prior||prior.target<=now)))
     return {status:409,message:'倒计时已变更或结束，请刷新后重试'};
   if(mode==='schedule'&&target<now+lead)
     return {status:400,message:'请选择至少 15 秒后的北京时间'};
   const next=mode==='cancel'?null:Object.freeze({id:nonce(),target:mode==='now'?now+lead:target});
   await publish(dir,next);
   // Notify in commit order. The durable result is authoritative if a socket
   // drops during delivery. Reconnecting clients read the current state.
   try{await onChime?.(next)}catch{}
   const action=mode==='cancel'?'取消跨年倒计时':mode==='now'?'立即发起跨年倒计时':'定时发起跨年倒计时';
   const detail='星愿新年 · 北京时间 '+beijing((next||prior).target)+(next&&prior?.target>now?' · 替换原定时间':'');
   await audit.add(action,detail).catch(()=>{});
   return {status:200,chime:next}
 };
 return args=>{
   const op=queue.then(()=>change(args));
   queue=op.catch(()=>{});
   return op
 }
}
