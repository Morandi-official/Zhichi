// One explicitly confirmed, bounded Android exit summary. Never accept a file,
// a free-form stack trace, an account, an ID from the client or arbitrary JSON.
import {randomBytes} from 'node:crypto';
import {promises as fs} from 'node:fs';
import path from 'node:path';

const day=t=>new Date(t).toISOString().slice(0,10);
export function parseReport(body){
 let r;
 try{r=JSON.parse(body)}catch{return}
 if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).sort().join(',')!=='api,build,code,exit,model,page')return;
 if(!Number.isInteger(r.build)||r.build<41||r.build>9999||
    !Number.isInteger(r.api)||r.api<26||r.api>99||![0,4,16,64].includes(r.page)||
    typeof r.model!=='string'||!/^[A-Za-z0-9_. +()-]{1,40}$/.test(r.model)||
    !Number.isInteger(r.code)||!(r.code===0||r.code>=10&&r.code<=17||r.code>=21&&r.code<=26||r.code>=30&&r.code<=38||r.build>=44&&r.code>=39&&r.code<=46)||
    typeof r.exit!=='string'||r.exit!==''&&!/^R[0-9]{1,2}S[0-9]{1,2}(?:-[UIMBD][0-9A-F]{1,7}){0,3}(?:-G(?:[1-9]|1[0-9]))?$/.test(r.exit)||
    !(r.exit||r.code))return;
 return {build:r.build,api:r.api,model:r.model,page:r.page,code:r.code,exit:r.exit}
}
export function sandReports(state){
 const dir=path.join(state,'sand-failures');
 const peers=new Map();
 let writing=false,slots=0,reset=0;
 const cleanup=async()=>{
  const first=day(Date.now()-6*86400000);
  for(const f of await fs.readdir(dir))if(/^\d{4}-\d\d-\d\d\.jsonl$/.test(f)&&f.slice(0,10)<first)
   await fs.unlink(path.join(dir,f))
 };
 const init=fs.mkdir(dir,{recursive:true,mode:0o700}).then(cleanup).then(()=>true,()=>false);
 const sweep=setInterval(()=>cleanup().catch(()=>{}),3600000);
 sweep.unref();
 async function receive(req,res){
  function send(status,value=''){
   if(res.writableEnded||res.destroyed)return;
   res.setHeader('Content-Type','text/plain; charset=us-ascii');
   res.setHeader('Connection','close');
   res.statusCode=status;res.end(value)
  }
  const n=Number(req.headers['content-length']);
  if(req.method!=='POST'||req.headers['content-type']!=='application/json'||req.headers.origin||
     !Number.isInteger(n)||n<2||n>256||req.headers['transfer-encoding'])return send(400);
  const now=Date.now();
  if(now>=reset){peers.clear();slots=0;reset=now+60000}
  const ip=req.socket.remoteAddress,used=peers.get(ip)||0;
  if(slots>=40||used>=6||writing)return send(429);
  slots++;peers.set(ip,used+1);
  let body='';
  try{
   for await(const part of req){body+=part.toString('utf8');if(body.length>256)return send(400)}
  }catch{return send(400)}
  const summary=parseReport(body);
  if(!summary)return send(422);
  if(!await init)return send(503);
  if(writing)return send(429);
  writing=true;
  try{
   const receipt=randomBytes(4).toString('hex').toUpperCase();
   const row=JSON.stringify({at:Math.floor(now/1000),receipt,...summary})+'\n';
   const file=path.join(dir,day(now)+'.jsonl');
   const handle=await fs.open(file,'a',0o600);
   try{
    if((await handle.stat()).size+Buffer.byteLength(row)>65536)return send(429);
    await handle.writeFile(row);await handle.sync();
   }finally{await handle.close()}
   send(201,receipt)
  }catch{send(503)}
  finally{writing=false}
 }
 return {receive,close:()=>clearInterval(sweep)}
}
