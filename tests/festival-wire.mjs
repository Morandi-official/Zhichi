// Two clients, no server or media. Drive the real StarLink encoder and receiver.
import assert from 'node:assert/strict';
import {StarLink,validCamera} from '../web/star-link.js';

let ms=5150,year=true,pose=[0,0,0,1,0,0,0,0,.25,.63,0,0,-1];
const now=()=>ms,seen=[],events=[],out=[];
const owner={role:r=>events.push('owner '+r),camera:()=>pose,year:()=>year,postClock:()=>year?-1:470};
const peer={role:r=>events.push('peer '+r),follow:(...args)=>seen.push(args),clear:()=>events.push('clear')};
const send=d=>{out.push(JSON.parse(JSON.stringify(d)));return true};
Object.defineProperty(performance,'now',{value:now,configurable:true});
const host=new StarLink(true,owner,send,now,()=>0,assert.fail);
const guest=new StarLink(false,peer,d=>host.receive(d),now,()=>0,assert.fail);
try{
 function relay(delay=34){
  assert.equal(out.length,1);
  const d=out.shift();
  assert(validCamera(d.c));
  ms+=delay;guest.receive(d);ms+=90;
  return d
 }
 const initial=relay();
 assert.equal(initial.year,1);
 assert.deepEqual(seen.at(-1),[pose,34,undefined,true]);
 pose=[2,1,1,1,0,0,482,2.63,.24,.75,2.8,0,2];
 host.changed();relay(118);
 assert.deepEqual(seen.at(-1),[pose,118,undefined,true]);
 // Same camera switching modes must still send a fresh frame. Existing
 // Christmas-only clients never attached a year property.
 year=false;host.pump();
 const old=relay();
 assert(!('year' in old));
 assert.deepEqual(seen.at(-1),[pose,34,470,false]);
 year=true;host.publish();relay(1720);
 assert.deepEqual(seen.at(-1),[pose,1200,undefined,true]);
 assert.equal(events.filter(e=>e==='clear').length,1);
 guest.receive(old);
 guest.receive({...initial,rev:1,n:5,year:2});
 guest.receive({...initial,rev:1,n:6,count:1});
 guest.receive({...initial,rev:1,n:7,c:[999]});
 assert.equal(seen.length,4);
 assert.equal(guest.seq,4);
}finally{
 host.stop();guest.stop();
 delete performance.now
}
assert.deepEqual(events,['owner host','peer guest','clear','owner solo','peer solo']);
console.log('PASS New Year, gallery, old tree, replay rejection, preview isolation, return and teardown');
