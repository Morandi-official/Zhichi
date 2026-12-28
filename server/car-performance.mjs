// Anonymous numeric snapshots from the embedded player. No room, account,
// installation, content identifiers, input positions or free-form strings.
import {constants as flags,promises as fs} from 'node:fs';
import {join} from 'node:path';
const DAY=86400000,LIMIT=4*1024*1024;
const date=t=>new Date(t).toISOString().slice(0,10);
const caps={
 span:600000,screen:3,cold:1,orient:2,start:120000,loader:120000,frames:200000,
 fps10:4800,active10:4800,hz10:4800,activeMs:600000,activeFrames:200000,
 slow:200000,frozen:200000,drops:200000,touches:200000,samples:200000,
 queue95:120000,ui95:120000,gpu95:120000,frame95:120000,frameMax:120000,touch50:120000,touch95:120000,touchMax:120000,failure:4
};
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const uint=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
export function validCar(m){
 if(!object(m)||Object.entries(m).some(([k,v])=>!Object.hasOwn(caps,k)||!uint(v,caps[k])))return false;
 if(!uint(m.span,caps.span)||m.failure===0||m.screen===0||m.orient===0)return false;
 if(!m.failure&&!m.screen)return false;
 if(!m.frames&&(m.fps10!=null||m.active10!=null||m.frame95!=null||m.queue95!=null||m.ui95!=null||m.gpu95!=null))return false;
 if(!m.samples&&(m.touch50!=null||m.touch95!=null||m.touchMax!=null))return false;
 return !!(m.failure||m.frames||m.samples||m.start!=null||m.loader!=null||m.touches||m.drops)
}
export function carPerformance(dir,members){
 const root=join(dir,'performance','car');
 let queue=Promise.resolve(),next=0,pending=0;
 const rates=new Map(),seen=new Map();
 function serial(work){
  const done=queue.then(work);
  queue=done.catch(()=>{});
  return done
 }
 function reap(now=Date.now()){
  if(now<next)return;
  next=now+3600000;
  for(const [owner,r] of rates)if(r.at<now-60000)rates.delete(owner);
  for(const [owner,r] of seen)if(r.at<now-180000)seen.delete(owner);
  return serial(async()=>{
   await fs.mkdir(root,{recursive:true,mode:0o700});
   for(const file of await fs.readdir(root))
    if(/^\d{4}-\d\d-\d\d\.jsonl$/.test(file)&&file.slice(0,10)<date(now-6*DAY))
      await fs.unlink(join(root,file))
  })
 }
 reap();
 async function receive(req,res){
  const end=code=>{
   res.statusCode=code;
   res.setHeader('Content-Type','application/json');
   res.end(code===200?'{"ok":true}':'{"ok":false}')
  };
  if(req.method!=='POST'||req.headers.origin||req.headers['content-type']?.split(';')[0]!=='application/json')return end(403);
  const device=req.headers['x-zhichi-install'],owner=members.device(device);
  if(!owner)return end(403);
  const length=Number(req.headers['content-length']);
  if(!Number.isInteger(length)||length<2||length>8192)return end(413);
  const now=Date.now();
  let rate=rates.get(owner);
  if(!rate||now-rate.at>=60000)rates.set(owner,rate={at:now,n:0});
  if(++rate.n>30||pending>=8)return end(429);
  pending++;
  try{
   let total=0;const chunks=[];
   for await(const chunk of req){
    if((total+=chunk.length)>8192)return end(413);
    chunks.push(chunk)
   }
   let body;
   try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return end(400)}
   if(!object(body)||Object.keys(body).some(k=>!['v','build','entries','batch'].includes(k))||
      body.v!==1||!uint(body.build,9999)||body.build<162||!uint(body.batch,2147483647)||
      !Array.isArray(body.entries)||!body.entries.length||body.entries.length>8)return end(400);
   const rows=[];
   for(const entry of body.entries){
    if(!object(entry))return end(400);
    const {age=0,...metrics}=entry;
    if(!uint(age,120000)||!validCar(metrics))return end(400);
    rows.push(JSON.stringify({at:now-age,build:body.build,metrics})+'\n')
   }
   const code=await serial(async()=>{
    if(members.device(device)!==owner)return 403;
    const last=seen.get(owner);
    if(last?.batch===body.batch&&now-last.at<180000)return 200;
    const payload=rows.join('');
    const f=await fs.open(join(root,date(now)+'.jsonl'),
      flags.O_WRONLY|flags.O_APPEND|flags.O_CREAT|flags.O_NOFOLLOW|flags.O_NONBLOCK,0o600);
    try{
     const st=await f.stat();
     if(!st.isFile()||st.nlink!==1||st.size+Buffer.byteLength(payload)>LIMIT)return 507;
     await f.writeFile(payload);
     // Short-lived idempotency for a lost HTTP reply. Never persisted.
     seen.set(owner,{batch:body.batch,at:now});
     return 200
    }finally{await f.close()}
   });
   end(code)
  }catch{if(!res.destroyed&&!res.headersSent)end(503)}
  finally{pending--}
 }
 return {receive,reap}
}
