// Disposable SQLite + loopback only. No app profiles, credentials, photos,
// award receipts, remote calls or live service state are used in these tests.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,rm,stat,readdir,readFile,symlink} from 'node:fs/promises';
import WebSocket from 'ws';
import {listen} from '../server/network.mjs';

// Generated blue 16px JPEG and 200 ms of silence, standard AAC/M4A.
const image={mime:'image/jpeg',duration:0,data:'/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYxLjE5LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABwEBAQAAAAAAAAAAAAAAAAAABQcQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAQABADASIAAhEAAxEA/9oADAMBAAIRAxEAPwCOAL+Lf//Z'};
const sound={mime:'audio/mp4',duration:0.2,data:'AAAAHGZ0eXBpc29tAAACAGlzb21pc28ybXA0MQAAAyJtb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAAAyAABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAACTXRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAAyAAAAAAAAAAAAAAAAQEAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAAMgAAAQAAAEAAAAAAcVtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAD6AAAAQgFXEAAAAAAAtaGRscgAAAAAAAAAAc291bgAAAAAAAAAAAAAAAFNvdW5kSGFuZGxlcgAAAAFwbWluZgAAABBzbWhkAAAAAAAAAAAAAAAkZGluZgAAABxkcmVmAAAAAAAAAAEAAAAMdXJsIAAAAAEAAAE0c3RibAAAAH5zdHNkAAAAAAAAAAEAAABubXA0YQAAAAAAAAABAAAAAAAAAAAAAQAQAAAAAD6AAAAAAAA2ZXNkcwAAAAADgICAJQABAASAgIAXQBUAAAAAAQ2IAAAEYQWAgIAFFAhW5QAGgICAAQIAAAAUYnRydAAAAAAAAQ2IAAAEYQAAACBzdHRzAAAAAAAAAAIAAAAEAAAEAAAAAAEAAACAAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAAFAAAAAQAAAChzdHN6AAAAAAAAAAAAAAAFAAAAFQAAAAQAAAAEAAAABAAAAAQAAAAUc3RjbwAAAAAAAAABAAADTgAAABpzZ3BkAQAAAHJvbGwAAAACAAAAAf//AAAAHHNiZ3AAAAAAcm9sbAAAAAEAAAAFAAAAAQAAAGF1ZHRhAAAAWW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALGlsc3QAAAAkqXRvbwAAABxkYXRhAAAAAQAAAABMYXZmNjEuNy4xMDMAAAAIZnJlZQAAAC1tZGF03gIATGF2YzYxLjE5LjEwMQACMEAOARggBwEYIAcBGCAHARggBw=='};
const token=()=>randomBytes(16).toString('hex');
const person=()=>({key:token(),pair:''});
const a=person(),b=person(),c=person();
const owner=u=>createHash('sha256').update('zhichi-day-v1/'+u.key).digest('hex');
const origin='https://appassets.androidplatform.net';
const base=await mkdtemp(join(tmpdir(),'moments-')),dir=join(base,'state');
const journal=join(base,'day','journal.sqlite'),store=join(base,'day','media');
let now=Date.parse('2026-12-31T15:59:55Z'),svc,url;
async function start(){
 svc=listen({},{dir,day:{clock:()=>now}});
 await once(svc.srv,'listening');
 url='http://127.0.0.1:'+svc.srv.address().port+'/v1/day'
}
async function stop(){
 const done=once(svc.srv,'close');svc.close();await done;svc=null
}
async function post(body,code=200,source=origin,type='text/plain;charset=UTF-8'){
 const headers={'content-type':type};
 if(source!==false)headers.origin=source;
 const r=await fetch(url+'/feed',{method:'POST',headers,body:typeof body==='string'?body:JSON.stringify(body)});
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal(r.headers.get('access-control-allow-origin'),source===origin?origin:null);
 const data=await r.json();
 assert.equal(r.status,code,'unexpected status for '+(body.op||'invalid')+' '+String(data.error||''));
 if(code!==200){assert.deepEqual(Object.keys(data),['error']);assert.match(data.error,/[\u4e00-\u9fff]/u)}
 for(const u of [a,b,c]){
   assert(!JSON.stringify(data).includes(u.key));
   assert(!JSON.stringify(data).includes(owner(u)))
 }
 return data
}
const op=(u,action,more={},status=200)=>post({key:u.key,pair:u.pair,op:action,...more},status);
const entry=(options={})=>({text:'',mood:null,media:[],nonce:token(),...options});
const publish=(u,options={})=>op(u,'publish',entry(options));
const upload=async(u,file=image)=>(await op(u,'upload',file)).id;
async function desk(u){
 const r=await fetch(url+'/widget',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({key:u.key,pair:u.pair,patches:[]})});
 assert.equal(r.status,200);return r.json()
}
async function connect(u){
 const ws=new WebSocket(url.replace('http:','ws:')),frames=[];
 let seq=0;
 ws.on('message',raw=>frames.push(JSON.parse(raw.toString())));
 await once(ws,'open');
 async function next(){
   if(!frames.length)await once(ws,'message',{signal:AbortSignal.timeout(4000)});
   return frames.shift()
 }
 async function request(op,more={}){
   ws.send(JSON.stringify({q:++seq,op,...more}));
   const state=await next();
   assert.equal(state.op,'state');
   const ack=await next();assert.equal(ack.q,seq);assert.equal(ack.op,'ack');assert(!ack.error);
   return state
 }
 const state=await request('hello',{key:u.key,name:'同名测试',avatar:0});
 assert.equal(state.pair,u.pair);
 u.next=next;u.request=request;u.frames=frames
}
async function bind(one,two){
 const {code}=await one.request('invite');
 const {pair}=await two.request('join',{code});
 assert.match(pair,/^[a-f0-9]{32}$/);
 assert.equal((await one.next()).pair,pair);
 one.pair=two.pair=pair
}
async function pushed(...who){
 for(const u of who)assert.deepEqual(await u.next(),{op:'moments',pair:u.pair})
}
async function gone(key){
 for(let i=0;i<50;i++){
   if(!(await readdir(store)).includes(key))return;
   await new Promise(r=>setTimeout(r,15))
 }
 assert.fail('orphaned attachment')
}

try{
 await symlink(base,dir,'dir');
 await start();
 await post({op:'list',key:'bad',pair:''},400);
 await post({op:'list',key:a.key},400);
 await post('{!',400);
 await post({op:'list',...a},403,'https://example.org');
 await post({op:'list',...a},403,'null');
 await post({op:'list',...a},415,origin,'application/x-www-form-urlencoded');
 assert.deepEqual(await post({op:'list',...a},200,false,'application/json'),{pair:'',posts:[],more:false});
 // Cold start, no pair. Seed synthetic awards out of band like the operator.
 const vouchers=(u,extra={})=>post({key:u.key,op:'vouchers',...extra});
 assert.deepEqual(await vouchers(a),{tickets:0});
 const {DatabaseSync}=process.getBuiltinModule('node:sqlite'),db=new DatabaseSync(journal);
 try{
   const award=db.prepare('INSERT INTO voucher_awards(receipt,owner,qty,at) VALUES(?,?,?,?)');
   award.run(token(),owner(a),2,now);
   award.run(token(),owner(a),3,now);
   award.run(token(),owner(b),7,now);
   assert.throws(()=>award.run(token(),owner(a),101,now))
 }finally{db.close()}
 assert.deepEqual(await vouchers(a),{tickets:5});
 assert.deepEqual(await vouchers(b),{tickets:7});
 const forged={name:'同名测试',owner:owner(a),qty:99,receipt:token(),tickets:100};
 assert.deepEqual(await vouchers(c,forged),{tickets:0});
 await op(c,'award',forged,400);
 assert.deepEqual(await vouchers(c),{tickets:0});
 await Promise.all([a,b,c].map(connect));
 const personal=await upload(a);
 const priv=await publish(a,{text:'我的私人动态',media:[personal],mood:0});
 await pushed(a);
 assert.equal((await op(a,'list')).posts[0].shared,false);
 await bind(a,b);
 assert.deepEqual(await vouchers(a),{tickets:5});
 assert.deepEqual(await op(b,'list'),{pair:b.pair,posts:[],more:false});
 await op(b,'media',{id:personal},404);
 await op(b,'comment',{id:priv.id,text:'越权'},404);
 await op(c,'list',{pair:a.pair},409);
 await op(a,'list',{pair:''},409);
 await op(c,'upload',{...image,data:'YWJjZA=='},400);
 await op(c,'upload',{...image,mime:'image/svg+xml'},400);
 await op(c,'upload',{...image,data:'!'+'A'.repeat(7)},400);
 await op(c,'upload',{...sound,duration:61},400);
 await op(c,'upload',{...sound,data:image.data},400);
 await op(c,'upload',{...sound,data:Buffer.alloc(1048577).toString('base64')},400);
 await op(c,'publish',entry(),400);
 await op(c,'publish',entry({mood:10}),400);
 await op(c,'publish',entry({text:'𠮷'.repeat(2001)}),400);
 await op(c,'publish',entry({text:'x\x00'}),400);
 await op(c,'publish',entry({text:'x',nonce:''}),400);
 await op(c,'calendar',{month:'2026-13',offset:0},400);
 await op(c,'list',{date:'2026-02-29',offset:0},400);
 const pic=await upload(a),voice=await upload(a,sound);
 assert.equal((await stat(store)).mode&0o777,0o700);
 assert.equal((await stat(join(store,pic))).mode&0o777,0o600);
 await op(b,'media',{id:pic},404);
 await op(b,'publish',entry({media:[pic]}),400);
 await op(a,'publish',entry({media:[pic,pic]}),400);
 const mixed=entry({text:'晚风 ☁️\n与散步',mood:4,media:[voice,pic]});
 const [left,right]=await Promise.all([op(a,'publish',mixed),op(a,'publish',mixed)]);
 assert.deepEqual(left,right);
 await pushed(a,b);
 const first=left.id;
 await op(a,'publish',entry({media:[pic]}),400);
 const got=(await op(b,'list')).posts;
 assert.deepEqual(got,[{id:first,mine:false,shared:true,at:now,text:mixed.text,mood:4,
   media:[{id:voice,mime:sound.mime,duration:sound.duration},{id:pic,mime:image.mime,duration:0}],comments:[]}]);
 assert.deepEqual(await op(b,'media',{id:voice}),{mime:sound.mime,data:sound.data});
 assert.deepEqual(await op(b,'media',{id:pic}),{mime:image.mime,data:image.data});
 await op(c,'media',{id:pic},404);
 await op(b,'delete',{id:first},404);
 await op(c,'comment',{id:first,text:'越权'},404);
 await op(b,'comment',{id:first,text:' '.repeat(9)},400);
 await op(b,'comment',{id:first,text:'一'.repeat(401)},400);
 assert.deepEqual(await op(b,'comment',{id:first,text:'一起去！'}),{ok:true});
 await pushed(a,b);
 const [reply]=(await op(a,'list')).posts[0].comments;
 assert.equal(reply.mine,false);assert.equal(reply.text,'一起去！');
 await op(a,'uncomment',{id:reply.id},404);
 assert.deepEqual(await op(b,'uncomment',{id:reply.id}),{ok:true});await pushed(a,b);
 assert.equal((await op(a,'list')).posts[0].comments.length,0);
 await op(b,'comment',{id:first,text:'旧评论'});await pushed(a,b);
 const p2=await publish(b,{mood:9});await pushed(a,b);
 const month={month:'2026-12',offset:480};
 assert.deepEqual(await op(a,'calendar',month),{days:[{date:'2026-12-31',mine:4,peer:9}]});
 assert.deepEqual(await op(b,'calendar',month),{days:[{date:'2026-12-31',mine:9,peer:4}]});
 now+=6000;
 for(let i=0;i<14;i++){
   await publish(a,{text:'同一时刻 '+i,mood:i===5?0:i===1?8:null});await pushed(a,b)
 }
 const jan={date:'2027-01-01',offset:480};
 const pg=await op(b,'list',jan);
 assert(pg.more);assert.equal(pg.posts.length,12);assert.equal(pg.posts[0].text,'同一时刻 13');
 const pg2=await op(b,'list',{...jan,before:pg.posts.at(-1).id});
 assert(!pg2.more);assert.equal(pg2.posts.length,2);
 assert.equal(new Set([...pg.posts,...pg2.posts].map(p=>p.id)).size,14);
 assert.deepEqual(await op(a,'calendar',{month:'2027-01',offset:480}),
   {days:[{date:jan.date,mine:0,peer:null}]});
 assert.deepEqual(await op(a,'calendar',{...month,offset:0}),{days:[{date:'2026-12-31',mine:0,peer:9}]});
 const widget=await desk(b);
 assert.equal(widget.posts.length,15);assert.equal(widget.posts[14].id,p2.id);
 assert(!widget.posts.some(p=>p.id===priv.id));assert(!JSON.stringify(widget).includes('旧评论'));
 assert.deepEqual(widget.rows,[]);assert.deepEqual(widget.applied,[]);
 assert.equal(c.frames.length,0);
 // All ten slots are usable, but assigning even one to the wrong kind
 // must not consume any of the staged attachments.
 const pics=[];
 for(let i=0;i<10;i++)pics.push(await upload(c));
 const note1=await upload(c,sound),note2=await upload(c,sound);
 await op(c,'publish',entry({media:pics}),400);
 await op(c,'publish',entry({media:[note1,note2]}),400);
 const full=await publish(c,{text:'🚲'.repeat(2000),media:[...pics.slice(0,9),note1]});await pushed(c);
 const [all]=(await op(c,'list')).posts;
 assert.equal(all.media.length,10);assert.equal(all.media[9].id,note1);
 assert.deepEqual(all.media.slice(0,9).map(m=>m.id),pics.slice(0,9));
 await op(c,'delete',{id:full.id});await pushed(c);
 for(const key of [...pics.slice(0,9),note1])await gone(key);
 await stop();await start();
 await Promise.all([a,b,c].map(connect));
 assert.equal((await op(b,'media',{id:pic})).data,image.data);
 assert.deepEqual(await vouchers(a),{tickets:5});
 const draft=await upload(a);
 const old=a.pair;
 assert.equal((await b.request('unlink',{pair:old})).pair,'');
 assert.equal((await a.next()).pair,'');a.pair=b.pair='';
 await gone(draft);
 await op(b,'media',{id:pic},404);
 assert.equal((await op(a,'media',{id:pic})).data,image.data);
 assert.equal((await op(b,'list')).posts.length,1);
 assert.equal((await op(b,'list')).posts[0].id,p2.id);
 await bind(a,c);
 await op(a,'list',{pair:old},409);
 assert.deepEqual((await op(c,'list')).posts,[]);
 await op(c,'media',{id:pic},404);
 await op(c,'list',{before:first},404);
 const preserved=(await op(a,'list',{date:'2026-12-31',offset:480})).posts;
 assert.equal(preserved.length,2);assert(preserved.every(p=>!p.shared&&!p.comments.length));
 assert.deepEqual(await op(a,'delete',{id:first}),{ok:true});await pushed(a);
 await gone(pic);await gone(voice);
 await op(a,'media',{id:voice},404);
 assert(!(await readFile(journal)).includes(Buffer.from('旧评论')));
 const single=await upload(c),once=await publish(c,{media:[single]});await pushed(a,c);
 await op(c,'delete',{id:once.id});await pushed(a,c);await gone(single);
 const orphan=await upload(c);
 now+=2*3600000+1;
 await op(c,'publish',entry({media:[orphan]}),400);
 // The tenth photo and second voice note were also staged but never
 // published. The async expiry sweep can unlink these three in any order.
 await Promise.all([pics[9],note2,orphan].map(gone));
 assert.deepEqual(await readdir(store),[personal]);
 console.log('moments ok: private and shared posts, device-only awards, CORS, JPEG/M4A, comments, calendar, stable paging, widget, revocation, cleanup, restart');
}finally{
 if(svc)await stop();
 await rm(base,{recursive:true,force:true})
}
