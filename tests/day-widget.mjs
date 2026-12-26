import assert from 'node:assert/strict';
import {dayStore} from '../web/day-store.js';
const self={key:'abc',name:'杏子',avatar:2};
const store=new Map(),frames=[];
let taps=[],full=false;
const native=(op,data)=>{
 if(op==='pending')return taps;
 if(op==='mirror'){
  frames.push(structuredClone(data));
  taps=taps.filter(p=>!data.ack.includes(p.id));
  return true
 }
};
const storage={
 getItem:k=>store.get(k),setItem:(k,v)=>{if(full)throw Error();store.set(k,v)}
};
const environment={document:{hidden:true},navigator:{onLine:false}};
const load=()=>dayStore(self,()=>{},()=>{},{storage,native,environment});
const date='2026-12-26';
const row={date,note:'日记',sky:1,end:null,items:[{time:'14:00',keep:false,text:'走路',done:false}],after:[]};
const tap={...row.items[0],id:'1',date,index:0,done:true};
const first=load();
assert.ok(first.save(row));
assert.equal(frames.at(-1).rows[0].shared,false);
taps=[tap];
full=true;
assert.deepEqual(load().collect(),[]);
assert.equal(taps.length,1);
full=false;
const second=load();
assert.deepEqual(second.collect(),[tap]);
assert.equal(taps.length,0);
assert.equal(load().rows()[0].entry.items[0].done,true);
assert.equal(second.pending,0);
taps=[{...tap,id:'2',done:false,text:'stale'}];
assert.deepEqual(load().collect(),[]);
assert.equal(load().rows()[0].entry.items[0].done,true);
const name='duo_day_v1_'+self.key;
const cached=JSON.parse(storage.getItem(name));
cached.pair='pair';cached.rows[0][1].shared=true;
storage.setItem(name,JSON.stringify(cached));
taps=[{...tap,id:'3',done:false}];
const bound=load();
assert.equal(bound.collect().length,1);
assert.equal(load().rows()[0].entry.items[0].done,false);
assert.equal(load().pending,1);
assert.equal(frames.at(-1).fresh,false);
for(let n=1;n<21;n++)assert(bound.save({...row,date:'2026-12-'+String(n).padStart(2,'0')}));
assert.equal(frames.at(-1).rows.length,14);
assert.equal(frames.at(-1).rows[0].entry.date,date);
assert.equal(load().rows().length,21);
console.log('Widget handoff passed: offline, private, restart, stale item, outbox, quota retry, bounded cache');
