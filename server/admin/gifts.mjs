// New codes use the same 16-character / 500-coin contract as deployed clients.
// Publish a complete new catalog atomically, under the same queue as redemption.
// Plaintext exists only during the confirmed response and is never logged.
import {createHash,randomBytes} from 'node:crypto';
import {promises as fs,constants as flags} from 'node:fs';
import {join,dirname} from 'node:path';

export async function issue(gifts,count){
 if(!Number.isInteger(count)||count<1||count>10||!await gifts.ready)throw Error('catalog');
 return gifts.work(async()=>{
   const rows=[...gifts.byId.values()],dir=dirname(gifts.log);
   if(rows.length+count>4096)throw Error('limit');
   const path=join(dir,'sand-gifts.json');
   const old=await fs.open(path,flags.O_RDONLY|flags.O_NOFOLLOW);
   try{
     const stat=await old.stat();
     if(!stat.isFile()||stat.size>1048576)throw Error('catalog');
     const stored=JSON.parse(await old.readFile('utf8'));
     if(!Array.isArray(stored)||stored.length!==rows.length||stored.some(({id,sha256,coins},i)=>id!==rows[i].id||sha256!==rows[i].sha256||coins!==rows[i].coins))throw Error('catalog changed');
   }finally{await old.close()}
   const codes=[],fresh=[];
   let n=1;
   while(codes.length<count){
     while(gifts.byId.has(String(n).padStart(3,'0')))n++;
     const code=Array.from(randomBytes(16),b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b&31]).join('');
     const sha256=createHash('sha256').update(code).digest('hex');
     if(gifts.catalog.has(sha256)||codes.includes(code))continue;
     const id=String(n++).padStart(3,'0');
     fresh.push({id,sha256,coins:500});codes.push(code);
   }
   const tmp=path+'.tmp-'+randomBytes(12).toString('hex');
   const fd=await fs.open(tmp,'wx',0o600);
   try{
     try{await fd.writeFile(JSON.stringify([...rows,...fresh]));await fd.sync()}finally{await fd.close()}
     await fs.rename(tmp,path);
     for(const row of fresh){gifts.byId.set(row.id,row);gifts.catalog.set(row.sha256,row)}
     const parent=await fs.open(dir,flags.O_DIRECTORY|flags.O_RDONLY);
     try{await parent.sync()}finally{await parent.close()}
   }finally{await fs.unlink(tmp).catch(()=>{})}
   return {codes,ids:fresh.map(x=>x.id)}
 })
}
