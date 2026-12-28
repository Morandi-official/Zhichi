// Verify wire, corruption guards and restart from the remote encrypted object.
// This fixture has no access to any actual OpenList or personal data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mock} from 'node:test';
import {dayService} from '../server/day.mjs';
import {databaseDrive,drive,validateJournal} from '../server/day-drive.mjs';
const root=fs.mkdtempSync(join(tmpdir(),'drive-test-'));
const config={base:'/test/days',username:'day_'+'d'.repeat(18),password:'x'.repeat(48),key:'01'.repeat(32)};
const objects=new Map(),dirs=new Set();
let offline=false,die=false;
const getFile=(path)=>({name:path.split('/').at(-1),size:objects.get(path)?.length,is_dir:false,sign:'fake'});
const response=(data,code=200)=>Response.json({code,data});
mock.method(fs,'statfsSync',()=>({type:0x01021994}));
mock.method(globalThis,'fetch',async(url,opt)=>{
 const u=new URL(url);
 assert.equal(u.origin,'http://127.0.0.1:5244');assert.equal(opt.redirect,'error');
 if(offline)throw Error('offline');
 const op=u.pathname.slice(5);
 if(op==='auth/login/hash')return response({token:'test'});
 if(u.pathname.startsWith('/p/test/days/')){
   assert(!opt.headers.Authorization);const path=u.pathname.slice(12);
   if(die){die=false;return new Response('corrupt')}
   return new Response(objects.get(path))
 }
 assert.equal(opt.headers.Authorization,'test');
 if(op==='me')return response({base_path:config.base,username:config.username,role:0,permission:136});
 if(op==='fs/put'){
   const path=decodeURIComponent(opt.headers['File-Path']);
   assert.equal(opt.headers['As-Task'],'false');
   if(objects.has(path))return response({},500);
   objects.set(path,Buffer.from(opt.body));return response({})
 }
 const a=JSON.parse(opt.body);
 if(op==='fs/list'){
   const content=[...objects.keys()].filter(k=>k.substring(0,k.lastIndexOf('/')+1)===(a.path==='/'?'/':a.path+'/')).map(getFile);
   return response({content,total:content.length,write:true})
 }
 if(op==='fs/get')return response(getFile(a.path),objects.has(a.path)?200:500);
 if(op==='fs/remove'){for(const k of a.names)objects.delete((a.dir==='/'?'':a.dir)+'/'+k);return response({})}
 throw Error(op)
});
try{
 const make=()=>databaseDrive(drive(config),root);
 let db=make();
 const file=join(root,'day/journal.sqlite');
 await assert.rejects(db.restore());assert(!fs.existsSync(file));
 const fixture=dayService(root,{members:{}});
 fixture.bondLink('only-fixture');fixture.close();
 validateJournal(file);
 const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
 const change=(i)=>{
   const x=new DatabaseSync(file);
   x.exec('PRAGMA journal_mode=DELETE');
   x.prepare('INSERT INTO voucher_awards(receipt,owner,qty,at)VALUES(?,?,?,?)').run('private-'+i,'example',i,i);
   x.close()
 };
 change(1);await db.seed(fs.readFileSync(file));await assert.rejects(db.seed(fs.readFileSync(file)));
 change(2);die=true;await db.commit();
 change(3);await db.commit();await db.drain();
 assert.equal(objects.size,2);
 const live=await make().restore();assert.equal(live.voucher_awards,3);
 const id='c'.repeat(32),sample=Buffer.from('private-album');
 await db.media.put(id,sample);assert.deepEqual(await db.media.read(id,sample.length),sample);
 assert([...objects.values()].every(b=>!b.includes('private-')&&!b.includes('SQLite format')));
 objects.get('/media/'+id+'.bin')[20]^=1;
 await assert.rejects(db.media.read(id,sample.length));
 await db.media.drop(id);
 await assert.rejects(db.media.read('../',1));
 const key=[...objects.keys()].sort().at(-1);
 const own=objects.get(key);objects.set(key,[...objects.values()][0]);
 await assert.rejects(make().restore());objects.set(key,own);
 offline=true;await assert.rejects(db.commit());await assert.rejects(make().restore());
 offline=false;assert.equal((await make().restore()).voucher_awards,3);
 console.log('PASS remote-only seed, readback, retries, integrity, wrong generation, media, outage and restore')
}finally{mock.restoreAll();fs.rmSync(root,{recursive:true,force:true})}
