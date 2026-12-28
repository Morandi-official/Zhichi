// In-process transports and synthetic data only. No server, disk credentials,
// external accounts, real photos, storage API or network connections.
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {Readable} from 'node:stream';
import {setImmediate as tick} from 'node:timers/promises';
import {dayService} from '../server/day.mjs';

const tmp=mkdtempSync(join(tmpdir(),'day-cloud-'));
const base=join(tmp,'restore'),index=join(base,'day','journal.sqlite');
const a={key:'1'.repeat(32),name:'甲',avatar:1},b={key:'2'.repeat(32),name:'乙',avatar:2};
const members={check:k=>[a.key,b.key].includes(k),authorizedOwner(k){return this.check(k)?k:null}};
const record={date:'2026-02-16',sky:1,end:2,note:'记录',items:[{time:'',keep:false,text:'一次勾选',done:false}],after:[]};
const image={mime:'image/jpeg',duration:0,data:'/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYxLjE5LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABwEBAQAAAAAAAAAAAAAAAAAABQcQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAQABADASIAAhEAAxEA/9oADAMBAAIRAxEAPwCOAL+Lf//Z'};
let service,latest,hold,fail=false,failDrop=false,faults=0,now=Date.now(),changes=0;
const calls=[],media=new Map(),clock=()=>now;
const cloud={
 root:base,async commit(){
   calls.push('start');
   if(hold){const f=hold;hold=null;await f()}
   if(fail)throw Error('simulated failure');
   latest=readFileSync(index);calls.push('commit')
 },
 fault(){faults++},
 media:{
   async put(k,b){calls.push('put');media.set(k,Buffer.from(b))},
   async read(k,n){const b=media.get(k);assert.equal(b.length,n);return b},
   async drop(k){calls.push('drop');if(failDrop)throw Error('retry');media.delete(k)}
 }
};
function gate(){
 const started=Promise.withResolvers(),pass=Promise.withResolvers();
 hold=()=>{started.resolve();return pass.promise};
 return {wait:started.promise,ok:pass.resolve}
}
function client(person){
 const ws=new EventEmitter(),seen=[];
 let q=0;
 Object.assign(ws,{readyState:1,bufferedAmount:0,send(s){seen.push(JSON.parse(s))},
   ping(){},close(){this.terminate()},terminate(){this.readyState=3;this.emit('close')}});
 service.open(ws,'local');
 const ask=async(op,extra={})=>{
   const number=++q;
   ws.emit('message',Buffer.from(JSON.stringify({op,q:number,...extra})),false);
   for(let i=0;i<100;i++){
     const ack=seen.find(m=>m.op==='ack'&&m.q===number);
     if(ack)return ack;
     await tick()
   }
   throw Error('no acknowledgement')
 };
 return {ask,seen,hello:()=>ask('hello',person)}
}
async function http(u,params,status=200,endpoint='feed'){
 const body=Buffer.from(JSON.stringify({key:u.key,...params})),req=Readable.from([body]);
 Object.assign(req,{complete:true,headers:{'content-type':'application/json','content-length':body.length},
   socket:{remoteAddress:'local'}});
 const res={statusCode:200,setHeader(){},end(data){this.body=data}};
 await service[endpoint](req,res);
 assert.equal(res.statusCode,status);
 return res.body&&JSON.parse(res.body)
}
const start=()=>{
 writeFileSync(index,latest);
 service=dayService(join(tmp,'must-not-be-used'),{clock,members,cloud,bindingChanged(){changes++}})
};
try{
 mkdirSync(base,{mode:0o700});
 service=dayService(base,{members,clock});
 await http(a,{op:'vouchers'});await service.close();
 latest=readFileSync(index);
 assert.throws(()=>dayService(tmp,{cloud:{...cloud,root:tmp}}));
 writeFileSync(index,'');assert.throws(()=>dayService(tmp,{cloud}));
 start();
 let x=client(a),y=client(b);
 await x.hello();await y.hello();
 await x.ask('invite');
 const stop=gate(),joining=y.ask('join',{code:x.seen.find(e=>e.code).code});
 await stop.wait;
 assert(!service.bondLink(a.key)&&!x.seen.some(t=>t.pair)&&!y.seen.some(t=>t.pair));
 stop.ok();assert.equal((await joining).error,undefined);
 const {pair,other}=service.bondLink(a.key);assert.equal(other,b.key);
 const feed=(u,op,data={},code)=>http(u,{op,pair,...data},code);
 const desk=(u,patches=[],status)=>http(u,{pair,patches},status,'widget');
 const putWait=gate(),writing=x.ask('put',{entry:record,pair});
 await putWait.wait;assert(!y.seen.some(t=>t.op==='change'));
 putWait.ok();assert(!(await writing).error);
 const {at}=y.seen.find(t=>t.op==='change');
 const edits=gate(),updating=desk(a,[{date:record.date,at,index:0,done:true}]);
 await edits.wait;assert.equal(y.seen.filter(t=>t.op==='change').length,1);
 edits.ok();assert.equal((await updating).applied.length,1);
 assert((await desk(b)).rows[0].entry.items[0].done);
 const {id:mediaId}=await feed(a,'upload',image);assert(media.has(mediaId));
 assert.deepEqual(readdirSync(join(base,'day')),['journal.sqlite']);
 const paused=gate(),posting=feed(a,'publish',{mood:3,media:[mediaId],nonce:'4'.repeat(32),text:'测试'});
 await paused.wait;
 const listing=feed(b,'list');let visible=false;listing.then(()=>visible=true);
 await tick();assert(!visible&&!y.seen.some(t=>t.op==='moments'));
 paused.ok();
 const {id}=await posting;
 assert(y.seen.some(t=>t.op==='moments'));
 assert.equal((await listing).posts[0].id,id);
 assert.equal((await feed(b,'media',{id:mediaId})).data,image.data);
 await feed(b,'comment',{id,text:'评论'});
 await service.close();start();
 assert.equal(service.bondLink(a.key).pair,pair);
 assert.equal((await feed(a,'list')).posts[0].comments[0].text,'评论');
 assert.equal((await desk(a)).posts[0].mood,3);
 // A failed delete commit must leave the old attachment usable on restore.
 fail=true;calls.length=0;
 await feed(a,'delete',{id},503);await tick();
 assert.deepEqual(calls,['start']);assert(media.has(mediaId));assert.equal(faults,1);
 await service.close();fail=false;start();
 assert.equal((await feed(b,'media',{id:mediaId})).data,image.data);
 faults=0;
 const dropping=gate();calls.length=0;failDrop=true;
 const deleting=feed(a,'delete',{id});await dropping.wait;
 assert.deepEqual(calls,['start']);assert(media.has(mediaId));
 dropping.ok();await deleting;await tick();
 assert.deepEqual(calls,['start','commit','drop']);
 failDrop=false;service.reap();await feed(b,'list');
 assert(!media.has(mediaId));assert.equal(calls.at(-1),'commit');
 await service.close();start();
 assert.equal((await feed(a,'list')).posts.length,0);
 const orphan=await feed(a,'upload',image);
 now+=7200001;service.reap();await feed(b,'list');await feed(a,'list');
 assert(!media.has(orphan.id));
 x=client(a);await x.hello();
 const broken=gate();fail=true;
 const bad=x.ask('unlink',{pair});await broken.wait;
 const rejected=feed(b,'list',{},503);
 assert.equal(service.bondLink(a.key).pair,pair);
 broken.ok();assert((await bad).error);assert((await rejected).error);
 await tick();assert.equal(faults,1);assert.equal(changes,0);
 assert(!service.bondLink(a.key));await service.close();
 start();
 assert.equal(service.bondLink(a.key).pair,pair);
 const edit={date:record.date,index:0,at:(await desk(b)).rows[0].at,done:false};
 await desk(a,[edit],503);await tick();assert.equal(faults,2);
 await service.close();start();
 assert((await desk(b)).rows[0].entry.items[0].done);
 await feed(a,'publish',{mood:2,media:[],nonce:'7'.repeat(32),text:'不可见'},503);
 await feed(a,'list',{},503);
 await tick();assert.equal(faults,3);await service.close();
 fail=false;start();assert.equal((await feed(a,'list')).posts.length,0);
 x=client(a);await x.hello();await x.ask('unlink',{pair});
 assert.equal(changes,1);assert(!service.bondLink(a.key));
 await service.close();
 assert.deepEqual(readdirSync(tmp),['restore']);
 console.log('PASS cloud journal, snapshots, binding, widget, owner media, restart, ordered GC, failed writes and no local fallback')
}finally{
 await service?.close();rmSync(tmp,{recursive:true,force:true})
}
