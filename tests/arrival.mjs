// Real Phone state machine, synthetic streams and manual signalling.
// No actual camera, microphone, storage or server access.
import assert from 'node:assert/strict';
let now=10,captures=0,nextStream;
const grants=[],tracks=[],timers=new Map();
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
globalThis.document={hidden:false,querySelectorAll:()=>[]};
globalThis.localStorage={getItem:()=>null};
globalThis.Duo={
 arrivalConsent(v){grants.push(v)},
 prepareArrival(){grants.push('consume')},
 prepareCapture(){grants.push('manual')}
};
Object.defineProperty(globalThis,'performance',{value:{now:()=>now}});
globalThis.setTimeout=(f,n)=>{const key={};timers.set(key,{f,at:now+n});return key};
globalThis.clearTimeout=id=>timers.delete(id);
const advance=n=>{
 now+=n;
 for(const [id,t] of timers)if(now>=t.at){timers.delete(id);t.f()}
};
globalThis.MediaStream=class{};
const output=()=>({connect(){},gain:{},Q:{},frequency:{}});
globalThis.AudioContext=class {
 async resume(){} async close(){}
 createGain(){return output()} createBiquadFilter(){return output()} createWaveShaper(){return output()}
};
function stream(camera=true){
 const track=()=>({stopped:false,stop(){this.stopped=true}});
 const mic=track(),video=camera?[track()]:[];
 tracks.push(mic,...video);
 return {getTracks:()=>[mic,...video],getAudioTracks:()=>[mic],getVideoTracks:()=>video}
}
Object.defineProperty(globalThis,'navigator',{value:{mediaDevices:{async getUserMedia(options){
 assert(options.video&&options.audio);captures++;
 const next=nextStream;nextStream=null;
 return next?next():stream()
}}}});
const {Phone}=await import('../web/calls/phone.js');
const {Together}=await import('../web/together.js');
const flush=()=>new Promise(r=>setImmediate(r));
function team(seat,host=0){
 const one={call:1,follow:1,autoVideo:1,online:true};
 const r={seat,host,phase:'lobby',code:'123456',players:[{...one},{...one}]};
 const messages=[],notes=[];
 const phone=Object.assign(Object.create(Phone.prototype),{
   room:()=>r,view:{me:{async play(){}}},mix(){},draw(){},tune(){},async rtc(){},
   link:{send(t,m){messages.push({t,...m});return true}},notice(t){notes.push(t)}
 });
 return {phone,r,messages,notes}
}
const invite={t:'call',op:'invite',data:{arrival:1,video:true},id:'0123456789abcdef'};
// Joining even an old room with legacy flags cannot enable any capture.
for(const seat of [0,1]){
 const {phone,r,messages}=team(seat);
 phone.sync(r);phone.sync({...r,bond:1});phone.sync({...r,phase:'play'});
 advance(61000);await flush();
 assert(!phone.s);assert(!messages.length);assert.equal(captures,0);
 await phone.event({...invite,data:{...invite.data,pairView:1}});await flush();
 assert.equal(phone.s.phase,'incoming');assert.equal(captures,0);
 phone.action('reject');assert(!phone.s);
 assert.equal(messages.at(-1).op,'decline');assert.equal(captures,0)
}
for(const seat of [0,1])for(const why of ['denied','missing-camera','end','timeout','hidden']){
 const {phone,r,messages}=team(seat);
 let resolve;
 nextStream=()=>why==='denied'?Promise.reject(Error('denied')):why==='missing-camera'?stream(false):new Promise(r=>{resolve=r});
 if(seat){await phone.event(invite);phone.action('video')}else phone.open();
 if(why==='end')phone.action('end');
 if(why==='timeout')advance(47000);
 if(why==='hidden')document.hidden=true;
 if(resolve)resolve(stream());
 await flush();document.hidden=false;
 assert(!phone.s);phone.sync(r);assert(!phone.s);
 assert(!messages.some(m=>m.op==='accept'||m.op==='invite'));
 assert(tracks.every(t=>t.stopped))
}
assert.equal(captures,grants.length);
assert.equal(timers.size,0);assert(grants.every(x=>x==='manual'));
// A manual caller needs one tap. Only explicit video acceptance can open
// the second camera. A missing camera must never fall back to a voice call.
{
 const h=team(0),g=team(1),before=captures;
 g.phone.open();await flush();
 assert.equal(captures,before+1);
 const offer=g.messages.at(-1);assert.equal(offer.op,'invite');
 assert(!('pairView' in offer.data));assert(offer.data.video);assert(!('arrival' in offer.data));
 await h.phone.event(offer);h.phone.action('voice');await flush();
 assert.equal(captures,before+1);assert.equal(h.phone.s.phase,'incoming');
 h.phone.action('video');await flush();assert.equal(captures,before+2);
 const answer=h.messages.at(-1);
 assert(!('pairView' in answer.data));assert(!('arrival' in answer.data));
 await g.phone.event(answer);assert(g.phone.ready&&h.phone.ready);
 for(const x of [g,h]){
  const original=x.phone.s,views=[];
  const party=Object.assign(Object.create(Together.prototype),{
    phone:x.phone,state:{},room:()=>x.r,
    link:{send(t,m){views.push({t,...m});return true}},
    surface:{hidden:false},shield:{hidden:false},live:{},cinema:{},notice(){}
  });
  // An old peer cannot start a follow stream through its call.
  party.call(true);
  party.event({op:'start',sid:'unsolicited'});
  assert(!party.active);
  assert.deepEqual(views,[{t:'follow',op:'end',sid:'unsolicited'}]);
  Object.assign(party,{sid:'bound',linked:true});
  x.phone.sync({...x.r,phase:'play'});assert(x.phone.ready);
  x.phone.sync({...x.r,bond:1});assert(x.phone.ready);
  party.event({op:'end',sid:'bound'});assert(!party.active);
  x.phone.sync(x.r);assert(x.phone.ready);
  assert.equal(x.phone.s,original);assert(!original.mic.stopped&&!original.camera.stopped);
  assert(!x.messages.some(m=>m.op==='end'))
 }
 for(const peer of [h,g]){assert(peer.phone.s.mini);peer.phone.action('end')}
 await h.phone.event({...offer,data:{video:false}});
 assert(!h.phone.s);assert.equal(h.messages.at(-1).op,'decline');
 nextStream=()=>stream(false);h.phone.open();await flush();
 assert(!h.phone.s);assert(tracks.every(t=>t.stopped));assert.equal(timers.size,0)
}
console.log('PASS manual camera consent, no room or legacy auto capture, no call-linked following, denial and cleanup');
