// The same authenticated envelope protects release inputs and the unsigned
// handoff. Context binds that handoff to a single run, attempt and source.
import {createCipheriv, createDecipheriv,randomBytes} from 'node:crypto';
import {createReadStream,createWriteStream,openSync,statSync,closeSync,readSync,writeSync,appendFileSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
const [op,context,input,output]=process.argv.slice(2);
const hex=process.env.ZHICHI_INPUT_KEY;
if(!/^[0-9a-f]{64}$/.test(hex||'')||!context||!output)throw Error('Invalid envelope arguments');
const key=Buffer.from(hex,'hex');
const length=statSync(input).size;
if(length<32||length>800*1024*1024)throw Error('Unexpected size');
const aad=Buffer.from('zhichi-v1|'+context);
if(op==='seal'){
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(aad);
  const fd=openSync(output,'wx',0o600);
  writeSync(fd,iv);
  await pipeline(createReadStream(input),cipher,createWriteStream(output,{fd}));
  appendFileSync(output,cipher.getAuthTag());
}else if(op==='open'){
  const iv=Buffer.alloc(12),tag=Buffer.alloc(16);
  const fd=openSync(input,'r');
  if(readSync(fd,iv,0,12,0)!==12||readSync(fd,tag,0,16,length-16)!==16)throw Error('Truncated input');
  closeSync(fd);
  const cipher=createDecipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(aad);cipher.setAuthTag(tag);
  // No downstream command may see the file before authentication succeeds.
  const tmp=output+'.'+randomBytes(12).toString('hex')+'.part';
  const {rename,unlink}=await import('node:fs/promises');
  try{
    await pipeline(createReadStream(input,{start:12,end:length-17}),cipher,createWriteStream(tmp,{flags:'wx',mode:0o600}));
    await rename(tmp,output);
  }catch(error){await unlink(tmp).catch(()=>{});throw error;}
}else throw Error('Invalid mode');
