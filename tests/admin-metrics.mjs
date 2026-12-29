import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {metrics} from '../server/admin/metrics.mjs';

const today=Math.floor(Date.now()/86400000)*86400000;
const base=today-86400000;
const filename=day=>new Date(day).toISOString().slice(0,10)+'.jsonl';
const line=(props={},data={})=>JSON.stringify({
  at:base/1000,kind:'browse',activity:'bt',pair:'do-not-emit',side:'guest',
  build:141,call:true,metrics:{span:5000,...data},...props,
})+'\n';

async function setup(t){
  const dir=await mkdtemp(join(tmpdir(),'zhichi-metric-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const child=join(dir,'performance');
  await mkdir(child);
  return {dir,file:day=>join(child,filename(day)),child};
}

test('group by build and activity, retain zero samples, exclude target fps, player metadata and unverified hardware',async t=>{
  const {dir,file}=await setup(t);
  await writeFile(file(base),[
    line({activity:'blade',kind:'game'},{gDrawFps:125,gRxFps:30,gTxFps:29,gHw:1,cRxHw:0}),
    line({activity:'call',kind:'call'},{cRtt:234,cCamFps:60,cWantFps:60,cTxHw:3}),
    line({build:140},{bMode:3,bSrcFps:60,bFps:55}),
    line({at:base/1000+2},{bFps:0,cViewFps:0,cRxFps:60,cTxFps:40,cTxHw:2,bHw:1,rtt:0}),
    line({at:base/1000+3},{bFps:50,cRxFps:30,cTxFps:60,cTxHw:2,bHw:3,rtt:110}),
  ].join(''));
  const result=await metrics(dir);
  assert.equal(result.length,4);
  assert.deepEqual(result[0],{activity:'bt',build:141,n:2,last:base+3000,
    callFps:15,syncFps:25,rtt:55,hw:66.7});
  assert.equal(result.find(x=>x.build===140).syncFps,null);
  const call=result.find(x=>x.activity==='call');
  assert.equal(call.rtt,null);
  assert.equal(call.callFps,null);
  assert.equal(call.hw,0);
  const blade=result.find(x=>x.activity==='blade');
  assert.equal(blade.syncFps,30);
  assert.equal(blade.hw,null);
  assert.ok(!JSON.stringify(result).includes('do-not-emit'));
  await writeFile(file(base),'');
  result[0].rtt=10000;
  assert.equal((await metrics(dir))[0].rtt,55);
});

test('bad records, interrupted writes, old logs and symlinks cannot contribute',async t=>{
  const {dir,file,child}=await setup(t);
  const old=today-7*86400000;
  await writeFile(file(old),line({at:old/1000}));
  const decoy=join(dir,'decoy');
  await writeFile(decoy,line({at:today/1000}));
  await symlink(decoy,file(today));
  await writeFile(join(child,'random.jsonl'),line());
  await writeFile(file(base),[
    'bogus\n',line({activity:'secret-name'}),line({at:-1}),line({build:'123'}),
    line({metrics:null}),line({activity:'xt'},{cTxFps:31,rtt:999999,bFps:-1}),
    line().trimEnd()
  ].join(''));
  assert.deepEqual(await metrics(dir),[{activity:'xt',build:141,n:1,last:base,
    callFps:31,syncFps:null,hw:null,rtt:null}]);
  const other=await setup(t);
  await rm(other.child,{recursive:true});
  await symlink(child,other.child);
  assert.deepEqual(await metrics(other.dir),[]);
});

test('tail byte, row and group budgets are independent',async t=>{
  const {dir,file}=await setup(t);
  await writeFile(file(base),line({build:99})+'x'.repeat(540000)+'\n'+line());
  assert.deepEqual((await metrics(dir)).map(x=>x.build),[141]);
  const many=await setup(t);
  await writeFile(many.file(base),line().repeat(1061));
  assert.equal((await metrics(many.dir))[0].n,1000);
  const versions=await setup(t);
  await writeFile(versions.file(base),Array.from({length:37},(_,i)=>line({build:100+i})).join(''));
  const rows=await metrics(versions.dir);
  assert.equal(rows.length,32);
  assert.ok(rows.every(x=>x.build>=105));
});

test('Hongguo uses the negotiated lane, never the app label from telemetry, and stays separate from BT',async t=>{
  const {validate}=await import('../server/diagnostics.mjs');
  const {dir,file}=await setup(t);
  const p=[0,1].map(seat=>({hello:true,ws:{readyState:1},seat}));
  const room={p,host:0,phase:'lobby',cinema:{active:true,sid:'session',app:'hg'}};
  p[0].room=room;
  const message={kind:'browse',v:1,build:167,ref:'session',activity:'bt',call:null,
    data:{span:5000,bMode:2,bFps:47}};
  const hg=validate(p[0],message,base);
  assert.equal(hg.activity,'hg');
  room.cinema.app=undefined;
  const bt=validate(p[0],{...message,activity:'hg',data:{span:5000,bMode:1,bFps:30}},base);
  assert.equal(bt.activity,'bt');
  await writeFile(file(base),[hg,bt].map(x=>JSON.stringify(x)+'\n').join(''));
  const report=await metrics(dir);
  assert.equal(report.length,2);
  assert.equal(report.find(x=>x.activity==='hg').syncFps,47);
  assert.equal(report.find(x=>x.activity==='bt').syncFps,30);
});
