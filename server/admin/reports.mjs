// Read only the matching receipt, from the uploader's seven fixed-size daily logs.
import {promises as fs,constants} from 'node:fs';
import {join} from 'node:path';
import {parseReport} from '../sand-report.mjs';
export async function lookup(dir,receipt,now=Date.now()){
 if(!/^[0-9A-F]{8}$/.test(receipt))return null;
 for(let i=0;i<7;i++){
   const day=new Date(now-i*86400000).toISOString().slice(0,10);
   let f;
   try{
     f=await fs.open(join(dir,'sand-failures',day+'.jsonl'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
   }catch(e){if(e.code==='ENOENT')continue;throw e}
   try{
     const st=await f.stat();if(!st.isFile()||st.size>65536)continue;
     const lines=(await f.readFile('utf8')).split('\n');
     for(const line of lines.reverse()){
       if(!line.includes(receipt))continue;
       try{
         const {at,receipt:key,...body}=JSON.parse(line);
         if(key!==receipt||!Number.isSafeInteger(at)||new Date(at*1000).toISOString().slice(0,10)!==day)continue;
         const record=parseReport(JSON.stringify(body));
         if(record)return {...record,at:at*1000}
       }catch{}
     }
   }finally{await f.close()}
 }
 return null
}
