// Store only authenticated encrypted objects in a dedicated OpenList account.
// The directory contains immutable generations, not an SQLite file on WebDAV.
import fs from 'node:fs';
import {join} from 'node:path';
import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {promisify} from 'node:util';
import {gzip,gunzip} from 'node:zlib';

const pack=promisify(gzip),unpack=promisify(gunzip);
const head=/^journal-(\d{16})-[a-f0-9]{16}\.bin$/;
const MiB=1024*1024;
function requireOk(ok){if(!ok)throw Error('Daily cloud object unavailable')}
function safe(id){requireOk(/^[a-f0-9]{32}$/.test(id));return '/media/'+id+'.bin'}
const hash=b=>createHash('sha256').update(b).digest('hex');
const fileOK=s=>head.test(s)||/^history-[a-f0-9]{64}\.bin$/.test(s)||/^check-[a-f0-9]{32}\.bin$/.test(s);
const validPath=s=>s.startsWith('/')&&(fileOK(s.slice(1))||/^\/media\/[a-f0-9]{32}\.bin$/.test(s));
const base='http://127.0.0.1:5244';
async function limited(r,cap){
 const chunks=[];let n=0;
 if(Number(r.headers.get('content-length')||0)>cap){await r.body?.cancel();throw Error('Cloud response limit')}
 for await(const chunk of r.body||[]){n+=chunk.length;requireOk(n<=cap);chunks.push(chunk)}
 return Buffer.concat(chunks,n)
}

export function drive(config){
 const {username,password,base:folder,key}=config;
 requireOk(/^day_[0-9a-f]{18}$/.test(username)&&typeof password==='string'&&password.length>=40&&
  /^\/[\w\- ]+\/[^/]+$/u.test(folder)&&!folder.includes('..')&&/^[0-9a-f]{64}$/.test(key));
 const secret=Buffer.from(key,'hex');
 let token='',login,validUntil=0;
 // Never put an OpenList credential on a download, a redirect or the public Internet.
 async function request(op,data,auth='',path=''){
   const put=op==='fs/put',headers={'Content-Type':put?'application/octet-stream':'application/json'};
   if(auth)headers.Authorization=auth;
   if(put)Object.assign(headers,{'File-Path':encodeURIComponent(path),'As-Task':'false','Overwrite':'false'});
   const r=await fetch(base+'/api/'+op,{method:put?'PUT':data?'POST':'GET',headers,
      body:put?data:data?JSON.stringify(data):undefined,redirect:'error',signal:AbortSignal.timeout(put?32000:11000)});
   const obj=JSON.parse((await limited(r,2*MiB)).toString());
   if(obj.code===401)token='';
   if(!r.ok||obj.code!==200){const e=Error('OpenList request refused');e.status=obj.code;throw e}
   return obj.data
 }
 async function authorize(){
   const data=await request('auth/login/hash',{username,password:hash(password+'-https://github.com/alist-org/alist')});
   requireOk(data?.token);
   const me=await request('me',null,data.token);
   requireOk(me.username===username&&!me.disabled&&me.role===0&&me.permission===136&&me.base_path===folder);
   token=data.token;validUntil=Date.now()+12*3600000
 }
 async function api(op,data,path){
   if(!token||Date.now()>validUntil)await(login??=authorize().finally(()=>{login=null}));
   try{return await request(op,data,token,path)}
   catch(e){
    if(e.status!==401)throw e;
    await(login??=authorize().finally(()=>{login=null}));
    return request(op,data,token,path)
   }
 }
 async function generations(){
   const files=[];let n=0;
   for(let page=1;page<=50;page++){
    const r=await api('fs/list',{path:'/',page,per_page:100,refresh:page===1});
    requireOk(r?.write&&Number.isInteger(r.total));
    const batch=r.content||[];
    for(const item of batch)if(!item.is_dir&&head.test(item.name))files.push(item.name);
    n+=batch.length;
    if(n===r.total)return files.sort().reverse();
    requireOk(batch.length&&n<r.total)
   }
   throw Error('Daily folder listing incomplete')
 }
 function seal(path,data){
   requireOk(validPath(path));
   const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',secret,iv);
   c.setAAD(Buffer.from('zhichi-days/1'+path));
   const b=Buffer.concat([c.update(data),c.final()]);
   return Buffer.concat([Buffer.from('ZCD1'),iv,c.getAuthTag(),b])
 }
 function open(path,b){
   requireOk(validPath(path)&&b.length>32&&b.toString('ascii',0,4)==='ZCD1');
   const c=createDecipheriv('aes-256-gcm',secret,b.subarray(4,16));
   c.setAAD(Buffer.from('zhichi-days/1'+path));c.setAuthTag(b.subarray(16,32));
   return Buffer.concat([c.update(b.subarray(32)),c.final()])
 }
 async function read(path,cap=24*MiB){
   requireOk(validPath(path));
   const m=await api('fs/get',{path});
   requireOk(m&&!m.is_dir&&m.name===path.split('/').pop()&&m.size>32&&m.size<=cap+32&&m.sign);
   const url=base+'/p'+(folder+path).split('/').map(encodeURIComponent).join('/')+'?'+new URLSearchParams({force:'1',d:'1',sign:m.sign});
   const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(18000),headers:{'Accept-Encoding':'identity'}});
   requireOk(r.ok);
   const b=await limited(r,cap+32);requireOk(b.length===m.size);
   return open(path,b)
 }
 async function put(path,b){
   requireOk(validPath(path)&&b.length>0&&b.length<=24*MiB);
   const locked=seal(path,b);
   let uploaded=false;
   try{await api('fs/put',locked,path);uploaded=true}catch{}
   // Never submit the PUT twice. A timed-out upload may already be durable.
   for(let i=0;i<3;i++){
     if(i)await new Promise(r=>setTimeout(r,i*450));
     try{const back=await read(path,b.length);requireOk(back.equals(b));return}
     catch(e){if(i===2||(!uploaded&&i===1))throw e}
   }
 }
 async function drop(path){
   requireOk(validPath(path));
   const idx=path.lastIndexOf('/'),dir=path.slice(0,idx)||'/',name=path.slice(idx+1);
   try{await api('fs/remove',{dir,names:[name]})}
   catch(e){
    // Only treat a confirmed absence as success. A timeout is not evidence.
    for(let page=1,seen=0;page<=660;page++){
     const r=await api('fs/list',{path:dir,refresh:page===1,page,per_page:100});
     const batch=r.content||[];
     if(batch.some(o=>o.name===name))throw e;
     seen+=batch.length;
     if(seen===r.total)return;
     if(!batch.length)break
    }
    throw e
   }
 }
 return {read,put,drop,generations,media:{
   put:(id,b)=>put(safe(id),b),
   async read(id,n){const b=await read(safe(id),n);requireOk(b.length===n);return b},
   drop:id=>drop(safe(id))
 }}
}

export function validateJournal(file){
 const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
 const db=new DatabaseSync(file,{readOnly:true});
 try{
   db.exec('PRAGMA query_only=ON;PRAGMA trusted_schema=OFF;PRAGMA temp_store=MEMORY');
   requireOk(db.prepare('PRAGMA quick_check').get().quick_check==='ok'&&!db.prepare('PRAGMA foreign_key_check').get());
   const counts={};
   for(const t of ['links','days','moment_posts','moment_comments','moment_media','moment_gc','voucher_awards'])
     counts[t]=db.prepare('SELECT count(*) AS n FROM '+t).get().n;
   requireOk(!db.prepare('SELECT 1 FROM links a LEFT JOIN links b ON a.other=b.owner AND a.owner=b.other AND a.pair=b.pair WHERE b.owner IS NULL').get());
   return counts
 }finally{db.close()}
}
export function databaseDrive(store,root){
 const dir=join(root,'day'),file=join(dir,'journal.sqlite');
 requireOk(fs.statfsSync(root).type===0x01021994&&fs.realpathSync(root)===root);
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 requireOk(fs.realpathSync(dir)===dir&&(fs.statSync(dir).mode&0o077)===0);
 let last='',cleaning=Promise.resolve();
 async function restore(){
   const files=await store.generations(),id=files[0];
   requireOk(id&&(!last||id>=last));
   const raw=await unpack(await store.read('/'+id),{maxOutputLength:40*MiB});
   requireOk(raw.subarray(0,16).toString()==='SQLite format 3\0');
   const temp=join(dir,randomBytes(12).toString('hex')+'.part');
   try{
     await fs.promises.writeFile(temp,raw,{flag:'wx',mode:0o600});
     const counts=validateJournal(temp);
     await fs.promises.rename(temp,file);
     last=id;
     return counts
   }finally{await fs.promises.rm(temp,{force:true})}
 }
 async function save(raw,seed=false){
   requireOk(raw.length<=40*MiB&&raw.subarray(0,16).toString()==='SQLite format 3\0');
   const [files,compressed]=await Promise.all([store.generations(),pack(raw,{level:3})]);
   requireOk(seed?!files.length:!!last&&last===files[0]);
   const seq=Math.max(Date.now(),last?Number(last.match(head)[1])+1:0);
   const name='journal-'+String(seq).padStart(16,'0')+'-'+randomBytes(8).toString('hex')+'.bin';
   await store.put('/'+name,compressed);
   requireOk((await store.generations())[0]===name);
   last=name;
   // Only retire earlier generations once replacement has been verified.
   // Never pick another user's file, historical export or media.
   cleaning=cleaning.then(async()=>{
      for(const id of files.slice(1,7)){
       try{await store.drop('/'+id)}catch{}
      }
   }).catch(()=>{});
 }
 return {root,media:store.media,restore,seed:raw=>save(raw,true),
   async commit(){return save(await fs.promises.readFile(file))},
   drain:()=>cleaning}
}
