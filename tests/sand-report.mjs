import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {parseReport} from '../server/sand-report.mjs';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';

const summary={api:35,build:41,model:'Test Device',page:16,code:12,exit:'R5S6-U123ABC-M238-D0-G1'};
const body=JSON.stringify(summary);
assert.deepEqual(parseReport(body),summary);
assert(!parseReport(']'));
for(const patch of [{page:8},{code:39},{code:999},{model:'s\nr'},{model:'x'.repeat(41)},{api:'35'},
 {code:0,exit:''},{log:'foo'},{exit:'R5S6-G20'},{exit:'R5S6-G0'},{code:27},{exit:'R5S6-A1000'},{exit:'R5S6-U1-I2-M3-D4'},
 {model:'/proc/cpuinfo'},{exit:'R5S6-M0000000000000'},{build:40},{exit:'SIGABRT: blah'}])
  assert.equal(parseReport(JSON.stringify({...summary,...patch})),undefined,JSON.stringify(patch));
for(let code=32;code<=38;code++)assert(parseReport(JSON.stringify({...summary,build:43,code,exit:''})));
for(let code=39;code<=46;code++){
 assert(parseReport(JSON.stringify({...summary,build:44,code,exit:''})));
 assert(!parseReport(JSON.stringify({...summary,build:43,code,exit:''})));
}
assert(!parseReport(JSON.stringify({...summary,build:44,code:47,exit:''})));
for(let g=1;g<=19;g++)assert(parseReport(JSON.stringify({...summary,build:42,code:26,exit:'R5S6-U7123F8-U712114-U6EBF78-G'+g})));
for(const exit of ['','R3S9','R5S6-G2','R5S6-G3','R5S6-U4AD-IAB-B1','R5S0'])
  assert(parseReport(JSON.stringify({...summary,exit})));
const dir=await mkdtemp(join(tmpdir(),'sand-report-'));
const app=listen(catalog,{dir});
try{
 await once(app.srv,'listening');
 const url='http://127.0.0.1:'+app.srv.address().port+'/v1/sand-exit';
 const post=(b=body,h={})=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...h},body:b});
 assert.equal((await fetch(url)).status,404);
 assert.equal((await post('x'.repeat(257))).status,400);
 assert.equal((await post(body,{Origin:'https://example.invalid'})).status,400);
 assert.equal((await post(JSON.stringify({...summary,room:'000000'}))).status,422);
 const first=await post();assert.equal(first.status,201);
 const receipt=await first.text();assert.match(receipt,/^[0-9A-F]{8}$/);
 const sub=join(dir,'sand-failures');
 const names=await readdir(sub);assert.equal(names.length,1);
 const file=join(sub,names[0]);
 assert.equal((await stat(file)).mode&0o777,0o600);
 const row=JSON.parse((await readFile(file,'utf8')).trim());
 assert(Number.isSafeInteger(row.at));
 assert.deepEqual(row,{at:row.at,receipt,...summary});
 for(let i=0;i<4;i++)assert.equal((await post()).status,201);
 assert.equal((await post()).status,429);
 console.log('Manual sand diagnostics: schema, finite traces, privacy, no read route, permissions, receipt and rate cap passed');
}finally{
 app.close();await rm(dir,{recursive:true,force:true})
}
