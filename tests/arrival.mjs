// Real Phone/Arrival state machines, synthetic streams and manual signalling.
// No actual camera, microphone, storage or server access.
import assert from 'node:assert/strict';
let now=10,captures=0,nextStream;
const grants=[],tracks=[],timers=new Map();
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
globalThis.document={hidden:false};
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
const {Arrival}=await import('../web/arrival.js');
const {Phone}=await import('../web/calls/phone.js');
const flush=()=>new Promise(r=>setImmediate(r));
function team(seat,host=0){
 const one={call:1,follow:1,autoVideo:1,online:true};
 const r={seat,host,phase:'lobby',code:'123456',players:[{...one},{...one}]};
 const messages=[],notes=[];
 const phone=Object.assign(Object.create(Phone.prototype),{
   room:()=>r,view:{me:{async play(){}}},mix(){},draw(){},tune(){},async rtc(){},
   link:{send(t,m){messages.push({t,...m});return true}},notice(t){notes.push(t)}
 });
 return {phone,r,messages,notes,a:new Arrival(phone)}
}
const invite={t:'call',op:'invite',data:{arrival:1,video:true},id:'0123456789abcdef'};
// Unarmed rooms, solo, background, disabled and old clients cannot start.
{
 const {a,r}=team(0);
 a.room(r);document.hidden=true;assert.equal(a.arm(),false);document.hidden=false;
 for(const patch of [{follow:0},{online:false},{autoVideo:0},{call:0}]){
  a.arm();a.room({...r,players:[r.players[0],{...r.players[1],...patch}]});a.room(r)
 }
 a.arm();a.room({...r,solo:true});a.room(r);
 a.arm();advance(300001);a.room(r);
 a.arm();a.cancel();a.room(r);
 a.arm();document.hidden=true;a.room(r);document.hidden=false;a.room(r);
 a.arm();a.room({...r,players:[r.players[0],null]});a.room({...r,code:'987654'});
 assert.equal(captures,0)
}
// The host can wait for its guest. Neither camera opens before both opt in.
for(const host of [0,1]){
 const h=team(host,host),g=team(1-host,host),before=captures;
 assert(h.a.arm());
 h.a.room({...h.r,players:h.r.players.map((p,i)=>i===host?p:null)});
 advance(61000);assert.equal(captures,before);
 g.a.arm();g.a.room(g.r);g.a.room(g.r);assert.equal(captures,before);
 h.a.room(h.r);h.a.room(h.r);await flush();
 assert.equal(captures,before+1);assert.equal(h.messages.length,1);
 const offer=h.messages[0];assert.equal(offer.data.arrival,1);assert(offer.data.video);assert.equal(offer.data.pairView,1);
 assert(g.a.invite(offer));assert(g.a.invite(offer));await flush();
 assert.equal(captures,before+2);assert.equal(g.messages.length,1);
 assert.equal(g.messages[0].op,'accept');assert(!('arrival' in g.messages[0].data));assert.equal(g.messages[0].data.pairView,1);
 await h.phone.event(g.messages[0]);
 for(const side of [h,g]){
  assert(side.phone.ready&&side.phone.s.mini);
  side.a.room({...side.r,players:side.r.players.map(p=>({...p,autoVideo:0}))});
  side.phone.sync({...side.r,phase:'play'});
  assert(side.phone.ready);side.phone.action('end');
  side.a.room(side.r);assert(!side.phone.s)
 }
 assert(g.a.invite(offer));assert.equal(g.messages.at(-1).op,'decline');
 assert.equal(captures,before+2);
 // Ordinary calls keep the normal manual accept screen after hanging up.
 const manual={...invite,data:{video:true}};
 assert(!g.a.invite(manual));await g.phone.event(manual);
 assert.equal(g.phone.s.phase,'incoming');assert.equal(captures,before+2);g.phone.action('reject')
}
// Manual calls, stale invitations and opt-outs do not inherit automatic consent.
for(const what of ['manual','cancel','disconnect','timeout','hidden','camera-off','replaced','missing']){
 const {a,phone,r,messages}=team(1),before=captures;
 if(what!=='missing')a.arm();
 a.room(r);
 if(what==='manual')assert(!a.invite({...invite,data:{video:true}}));
 if(what==='cancel')a.cancel();
 if(what==='disconnect'){r.players[0].online=false;a.room(r);r.players[0].online=true;a.room(r)}
 if(what==='timeout'){advance(40000);a.room(r);advance(5100)}
 if(what==='hidden')document.hidden=true;
 if(what==='replaced')r.host=1;
 assert(a.invite(what==='camera-off'?{...invite,data:{arrival:1,video:false}}:invite));
 document.hidden=false;
 assert.equal(messages.at(-1).op,'decline');assert(!phone.s);assert.equal(captures,before)
}
// A denied or tardy permission prompt cannot reopen the call or leak tracks.
for(const seat of [0,1])for(const why of ['denied','missing-camera','end','timeout','hidden']){
 const {a,phone,r,messages}=team(seat);
 let resolve;
 nextStream=()=>why==='denied'?Promise.reject(Error('denied')):why==='missing-camera'?stream(false):new Promise(r=>{resolve=r});
 a.arm();a.room(r);if(seat)a.invite(invite);
 if(why==='end')a.cancel();
 if(why==='timeout')advance(47000);
 if(why==='hidden')document.hidden=true;
 if(resolve)resolve(stream());
 await flush();document.hidden=false;
 assert(!phone.s);a.room(r);assert(!phone.s);
 assert(!messages.some(m=>m.op==='accept'||m.op==='invite'));
 assert(tracks.every(t=>t.stopped))
}
assert.equal(captures,grants.filter(x=>x==='consume').length);
assert.equal(timers.size,0);assert(!grants.includes('manual'));
// A manual caller needs one tap. Only explicit video acceptance can open
// the second camera. A missing camera must never fall back to a voice call.
{
 const h=team(0),g=team(1),before=captures;
 g.phone.open();await flush();
 assert.equal(captures,before+1);
 const offer=g.messages.at(-1);assert.equal(offer.op,'invite');
 assert.equal(offer.data.pairView,1);assert(offer.data.video);assert(!('arrival' in offer.data));
 await h.phone.event(offer);h.phone.action('voice');await flush();
 assert.equal(captures,before+1);assert.equal(h.phone.s.phase,'incoming');
 h.phone.action('video');await flush();assert.equal(captures,before+2);
 await g.phone.event(h.messages.at(-1));assert(g.phone.ready&&h.phone.ready);
 for(const peer of [h,g]){assert(peer.phone.s.mini);peer.phone.action('end')}
 await h.phone.event({...offer,data:{video:false}});
 assert(!h.phone.s);assert.equal(h.messages.at(-1).op,'decline');
 nextStream=()=>stream(false);h.phone.open();await flush();
 assert(!h.phone.s);assert(tracks.every(t=>t.stopped));assert.equal(timers.size,0)
}
console.log('One-shot room video, permission failures, opt-outs, manual invitations and cleanup passed');
