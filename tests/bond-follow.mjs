import assert from 'node:assert/strict';
import {Bond} from '../web/bond.js';

const id='a'.repeat(32),second='b'.repeat(32),scope='e'.repeat(64),newScope='f'.repeat(64);
const title={bond:1},host={role:'host',id,scope},guest={role:'guest',id};
const room={bond:1,host:0,seat:0,bondId:id};
function fixture(opts={}){
 const messages=[],data=opts.data||new Map();
 const link={hello:true,send(type,d){assert.equal(type,'bond');messages.push(d);return true}};
 let ended=0;
 const b=new Bond({link,canShow:()=>!opts.hidden,away:()=>!!opts.away,
  read:k=>data.get(k),store:(k,v)=>{data.set(k,v);return true},
  onEnd:()=>{ended++},notice:()=>{}});
 const event=(op,values={})=>b.event({op,...values});
 return {b,event,messages,link,opts,data,get ended(){return ended}}
}
{
 const {b,messages}=fixture();
 b.hello({});b.sync();assert.deepEqual(messages,[]);
 b.hello(title);b.sync();b.sync();assert.deepEqual(messages,[{op:'ready',on:true}]);
 b.watch();b.watch();assert.equal(b.phase,'idle');
 b.event({...guest,op:'waiting'});
 assert.equal(messages.at(-1).op,'stop');assert(!b.busy)
}
{
 const f=fixture(),{b,event,messages}=f;
 b.hello(title);b.watch();event('waiting',guest);
 assert.equal(b.phase,'waiting');event('active',guest);
 assert(b.grants({...room,seat:1}));assert(!b.grants(room));
 event('end',{id:second});assert(b.active);
 event('paused',guest);assert.equal(f.ended,1);assert(!b.grants({...room,seat:1}));
 f.link.hello=false;b.pause(true);b.watch();assert(!b.busy);
 f.link.hello=true;b.hello(title);
 assert.deepEqual(messages.slice(-2),[{op:'stop',id},{op:'ready',on:true}]);
 event('active',guest);assert(!b.active);
 assert.equal(messages.filter(m=>m.op==='watch').length,1);
}
{
 // Both pressed at once. Only the endpoint assigned the host role can
 // accept. Subsequent presses on its watcher switch are inert.
 const f=fixture(),{b,event,messages}=f;
 b.hello(title);b.watch();event('prompt',host);assert.equal(b.phase,'prompt');
 assert.equal(messages.at(-1).op,'watch');b.answer(true);
 assert.deepEqual(messages.at(-1),{op:'accept',id});
 event('active',host);assert(b.grants(room));assert(!b.grants({...room,bondId:second}));
 const n=messages.length;b.watch();assert.equal(messages.length,n);
 event('paused',host);event('prompt',host);assert.equal(b.phase,'joining');
 event('active',host);assert(b.sharing);
 b.revoke();assert(!b.busy);assert(!b.allowed);assert.deepEqual(messages.at(-1),{op:'revoke',id});
 event('prompt',{...host,id:second});assert.equal(b.phase,'prompt');b.back();
 assert.equal(messages.at(-1).op,'decline');assert(!b.busy)
}
{
 const f=fixture(),{b,event,messages}=f;
 b.hello(title);event('prompt',host);b.answer(true);event('active',host);
 f.opts.hidden=true;b.pause();
 assert.deepEqual(messages.at(-1),{op:'ready',on:false,id});assert(!b.grants(room));
 f.opts.hidden=false;b.sync();assert.deepEqual(messages.at(-1),{op:'ready',on:true,id});
 event('prompt',host);assert.equal(messages.at(-1).op,'accept');
 event('active',host);assert(b.grants(room));
 event('end',host);assert(!b.busy);
 // A replacement device never inherits consent for the previous pair.
 const g=fixture({data:f.data});
 g.b.hello(title);g.event('prompt',{...host,scope:newScope});assert.equal(g.b.phase,'prompt');
 assert.equal(g.messages.at(-1).op,'ready');
 g.b.answer(false);g.event('active',{...host,scope:newScope});assert(!g.b.active)
}
console.log('PASS bound follow: offline cancel, restore, consent, simultaneous taps, direction lock and revoke');
