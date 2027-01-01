// node --test tests/admin-chime.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,stat,symlink,link,unlink,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {readChime} from '../server/admin/chime.mjs';
import {panel,immediate} from './chime-fixture.mjs';

test('OpenList enabled administrator and same-origin HTTPS confirmation required',async t=>{
 const p=await panel(t);
 const change=(...args)=>p.post('chime',...args);
 assert.equal((await change(immediate)).status,401);
 p.account.role=1;
 assert.equal(await p.login(401),undefined);
 p.account.role=2;p.account.disabled=true;
 assert.equal(await p.login(401),undefined);
 p.account.disabled=false;p.account.username='someone-else';
 assert.equal(await p.login(401),undefined);
 assert.equal((await change(immediate)).status,401);
 p.account.username='fixture';
 const session=await p.login();
 assert.match(session,/^__Host-zhichi=[a-f0-9]{64}; .*Secure; HttpOnly; SameSite=Strict/);
 for(const headers of [
   {origin:'https://other.invalid'},{origin:undefined},{host:'other.invalid'},
   {'sec-fetch-site':'cross-site'},{'x-zhichi-admin':undefined},{'content-type':'text/plain'}
 ])assert.equal((await change(immediate,headers)).status,403);
 assert.equal((await change(immediate,{},'GET')).status,403);
 assert.equal((await change(immediate,{},'POST',false)).status,403);
 assert.equal((await change({...immediate,confirm:false})).status,400);
 assert.equal((await p.post('logout')).status,200);
 assert.equal((await change(immediate,{cookie:session.split(';')[0]})).status,401);
 assert.deepEqual(p.events,[]);
 assert.equal(await readChime(p.dir),null);
});

test('repeat immediate runs, cancellation, stale writes, and socket errors',async t=>{
 const committed=[];
 const p=await panel(t,async next=>{
   committed.push(await readChime(p.dir));
   if(next===null)throw Error('simulated disconnected client')
 });
 await p.login();
 const change=data=>p.post('chime',data);
 const before=Date.now(),concurrent=await Promise.all([change(immediate),change(immediate)]);
 assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
 const first=concurrent.find(r=>r.status===200).body;
 assert.match(first.chime.id,/^[a-f0-9]{32}$/);
 assert.ok(first.chime.target<=first.now+15000&&first.chime.target>=before+15000);
 assert.equal((await stat(p.path)).mode&0o777,0o600);
 const again=await change({...immediate,expectedId:first.chime.id});
 assert.equal(again.status,200);
 const second=again.body.chime;
 assert.notEqual(first.chime.id,second.id);
 const cancel=expectedId=>change({mode:'cancel',confirm:true,expectedId});
 assert.equal((await cancel(first.chime.id)).status,409);
 assert.deepEqual(JSON.parse(await readFile(p.path,'utf8')),second);
 assert.equal((await cancel(second.id)).body.chime,null);
 assert.equal((await cancel(second.id)).status,409);
 assert.equal((await cancel(null)).status,409);
 assert.equal(await readChime(p.dir),null);
 const third=(await change(immediate)).body.chime;
 assert.equal((await cancel(third.id)).status,200);
 assert.deepEqual(p.events,[first.chime,second,null,third,null]);
 assert.deepEqual(committed,p.events);
 const status=(await p.post('status')).body;
 assert.equal(status.chime,null);
 assert.equal(status.audit.filter(a=>a.action.includes('倒计时')).length,5);
 assert.equal(Object.hasOwn(status,'chimeUrl'),false);
 assert.deepEqual(await readdir(p.dir),['admin-audit.json']);
});

test('Beijing midnight, safe scheduling, post-zero tail and expiry',async t=>{
 const target=Date.parse('2032-01-01T00:00:00+08:00');
 let now=target-15000;
 t.mock.method(Date,'now',()=>now);
 const p=await panel(t);
 await p.login();
 const schedule={...immediate,mode:'schedule',target};
 for(const invalid of [
    {...immediate,mode:'reset'},{...immediate,target},{...immediate,expectedId:undefined},
    {...immediate,expectedId:false},{...schedule,target:target-1},{...schedule,target:String(target)},
    {...schedule,target:target+.5},{...schedule,target:null},{...schedule,target:Date.UTC(10000,0,1)}
 ])assert.equal((await p.post('chime',invalid)).status,400);
 assert.deepEqual(p.events,[]);
 const r=await p.post('chime',schedule);
 assert.equal(r.status,200);
 const stored=r.body.chime;
 assert.equal(stored.target,target);
 const status=(await p.post('status')).body;
 assert.deepEqual(status.chime,stored);
 assert.match(status.audit[0].detail,/北京时间 2032-01-01 00:00:00/);
 now=target;
 assert.equal((await p.post('chime',{mode:'cancel',expectedId:stored.id,confirm:true})).status,409);
 now=target+7999;
 assert.deepEqual(await readChime(p.dir),stored);
 now=target+8000;
 assert.equal(await readChime(p.dir),null);
 assert.equal((await p.post('chime',immediate)).status,200);
 assert.equal(p.events.length,2);
 now+=1800000;
 assert.equal((await p.post('chime',immediate)).status,401);
});

test('malformed or linked storage fails closed, recovery leaves the queue usable',async t=>{
 const p=await panel(t);
 await p.login();
 const invalid=async()=>{
   await assert.rejects(readChime(p.dir));
   assert.equal((await p.post('status')).body.chime,false);
   assert.equal((await p.post('chime',immediate)).status,503);
   assert.deepEqual(p.events,[]);
 };
 for(const text of ['{',' '.repeat(257),JSON.stringify({id:'bad',target:1}),
   JSON.stringify({id:'a'.repeat(32),target:1,extra:true})]){
   await writeFile(p.path,text);
   await invalid();
   assert.equal(await readFile(p.path,'utf8'),text);
 }
 await unlink(p.path);
 const other=join(p.dir,'other');
 await writeFile(other,JSON.stringify({id:'a'.repeat(32),target:1}));
 for(const make of [symlink,link]){
   await make(other,p.path);await invalid();await unlink(p.path);
 }
 assert.equal((await p.post('chime',immediate)).status,200);
 assert.equal(p.events.length,1);
});
