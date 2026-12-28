import {join} from 'node:path';
import {promises as fs,constants as flags} from 'node:fs';
import {pipeline} from 'node:stream/promises';
const base=dir=>join(dir,'admin-release');
const read=path=>fs.open(path,flags.O_RDONLY|flags.O_NOFOLLOW|flags.O_NONBLOCK);
export async function release(dir){
 try{
   const src=base(dir);
   if(!(await fs.lstat(src)).isDirectory())return null;
   const f=await read(join(src,'current.json'));
   let raw;
   try{
     const st=await f.stat();if(!st.isFile()||st.size>1024)return null;
     raw=await f.readFile('utf8');
   }finally{await f.close()}
   const {name,sha256,size,at}=JSON.parse(raw);
   if(!/^ZhiChi-(?:Test-[0-9.]+-ci\.|1\.9\.0-)\d+-[0-9a-f]{8}\.apk$/.test(name)||
     !/^[0-9a-f]{64}$/.test(sha256)||!name.endsWith('-'+sha256.slice(0,8)+'.apk')||
     !Number.isSafeInteger(size)||size<1||!Number.isSafeInteger(at))return null;
   const apk=await fs.lstat(join(src,sha256+'.apk'));
   return apk.isFile()&&apk.size===size?{name,sha256,size,at}:null
 }catch{return null}
}
export async function download(dir,apk,res){
 const fd=await read(join(base(dir),apk.sha256+'.apk'));
 try{
   const st=await fd.stat();if(!st.isFile()||st.size!==apk.size)throw Error('file changed');
   res.writeHead(200,{'Content-Type':'application/vnd.android.package-archive','Content-Length':apk.size,
       'Content-Disposition':'attachment; filename="'+apk.name+'"'});
   await pipeline(fd.createReadStream({autoClose:false}),res)
 }finally{await fd.close()}
}
