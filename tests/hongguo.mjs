import assert from 'node:assert/strict';
import {hgId,xtId,media} from '../web/cinema-sync.js';
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
globalThis.document={body:{classList:{toggle(){}}}};
globalThis.Duo={cinema(){},hgReady:()=>true,xtReady:()=>true,cinemaReady:()=>true};
const {Cinema}=await import('../web/cinema.js');
const sid='a'.repeat(32),packets=[];
const r={seat:1,host:0,bond:1,phase:'lobby',players:[{name:'甲',online:true},{name:'乙',online:true}]};
const create=()=>Object.assign(Object.create(Cinema.prototype),{
 room:()=>r,phone:{},link:{send:(...a)=>packets.push(a)},begin(){this.began=this.channel},
 modal(){throw Error('Unexpected dialog')},end(){this.ended=true}
});
const v={speed:1,play:true,running:true,ready:true,live:false,room:0,aid:0,cid:0,ep:0,bvid:'',ms:300};
for(const id of ['hg:123:1001:45','hg:123:1004:v1_2-a_3']){
 assert(hgId(id)&&media({...v,id}));
 for(const extra of [{cached:true},{live:true},{bvid:'other'},{ms:-20}])assert(!media({...v,id,...extra}));
}
for(const id of ['hg:12:1002:45','hg:12:1004:v1_','hg:12:1004:v1_1/2','hg:12:1001:11?token=123','hg:12:1001:11\n','hg:12:1004:'+('a'.repeat(200)),null,{}])assert(!hgId(id));
assert(!xtId('hg:123:1004:v1_2-a_3'));
const c=create();
c.event({op:'invite',app:'hg',sid},true);
assert.equal(c.product,'红果 TV');
assert.deepEqual(packets,[['cinema',{op:'accept',sid,app:'hg'}]]);
c.event({op:'start',app:'hg',sid});
assert.equal(c.began,'hg');
assert(c.accepts('hg:12:1001:2')&&!c.accepts('xhs:'+'a'.repeat(24))&&!c.accepts('live:123'));
const other=create();
other.event({op:'invite',app:'hg',sid},true);
other.event({op:'start',app:'xt',sid});
assert(other.ended&&!other.began);
const solo=create();
solo.intro('hg');
assert(solo.local&&solo.began==='hg');
const silent=create();
silent.event({op:'invite',app:'hg',sid},false);
assert(silent.ended&&!silent.began);
console.log('PASS local TV, automatic follow, stale playback, isolated channels, episode metadata');

// The native module has a single window. Opening, first-frame buffering,
// duplicate mode notifications and an episode switch must leave the in-call
// guest in the same session, with only one launch for each episode.
{
 const {Follower,RoomTime}=await import('../web/cinema-sync.js');
 const old=globalThis.performance;
 let t=1e4;
 try{
  globalThis.performance={now:()=>t};
  const launches=[],wire=[],service=[],phone={ready:true,finish(){assert.fail('hangup')}};
  const side=host=>Object.assign(create(),{
    host,hg:true,xt:true,phone,active:true,mode:'browse',local:false,agreed:true,
    sid,nativeSid:sid,clock:new RoomTime(),follow:new Follower(),openAfter:0,
    clearImage(){},status(){},toggle(){},waitNote(){},
    end(){assert.fail('unexpected cinema termination')},
    call(k,d){if(k==='open')launches.push(d.id)}
  });
  const owner=side(true),guest=side(false);
  for(const [source,target] of [[owner,guest],[guest,owner]]){
   source.link={serviceControl:at=>service.push(at),send(k,m){
     assert.equal(k,'cinema');assert.equal(m.op,'data');
     if(m.d.kind==='media'){
       assert(Number.isSafeInteger(m.d.duration)&&m.d.duration>=0,'first packet must pass the room duration check');
       wire.push(m.d)
     }
     target.incoming(m.d);return true
   }}
  }
  const first={...v,id:'hg:3456:1001:901',duration:-1,ready:false,running:false};
  owner.receive('mode','player');
  owner.receive('sample',{...first});
  assert.equal(wire[0].duration,0);
  assert.deepEqual(launches,[first.id]);
  guest.receive('surface',true);
  guest.receive('mode','player');
  for(let i=0;i<100;i++){
    t+=115;
    if(i===3)owner.receive('mode','player');
    const next={...v,id:first.id,duration:56000,ms:300+115*i};
    owner.receive('sample',{...next});
    guest.receive('sample',{...next});
  }
  assert.deepEqual(launches,[first.id]);
  assert(service.length>=200,'native samples service missed pings on both seats');
  const second={...first,id:'hg:3456:1001:902',duration:0};
  owner.receive('sample',{...second});owner.receive('sample',{...second});
  assert.deepEqual(launches,[first.id,second.id]);
  assert.equal(guest.opened,second.id);
  assert.equal(guest.phone,phone);assert(phone.ready&&guest.active&&owner.active)
 }finally{globalThis.performance=old}
}
console.log('PASS paired Hongguo native handoff, unknown duration, no duplicate opens or call teardown');

// Replay the exact app handlers with a stub native lifecycle. A pagehide
// from the embedded WebView alone must not publish hide, tear down the
// bond or hang up. A real Android background event must still do all three.
{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
 const listeners=source.slice(source.indexOf('function visibility(on)'),source.indexOf('window.duoBack=back'));
 function scene(native){
  const window=new EventTarget(),document=new EventTarget(),events=[];
  const cinema={active:true,hg:true,end(){events.push('exit')}};
  const code={
    window,document,Event,native,cinema,hidden:false,unmountPage:null,
    finishMusicLaunch(){},party:{musicWindow(){events.push('music-reset')},linked:true,stop(){events.push('stop')}},
    bond:{pause(){events.push('pause')},sync(){}},phone:{finish(){events.push('hangup')}},
    link:{visibility(on){if(on)events.push('hide')}},sharedRoom:()=>true,diagnostics:{check(){}},
    desk:{suspend(){}},live:{end(){}},closeKeys:null,session:null,together(){},resize(){}
  };
  runInNewContext(listeners,code);
  if(native)window.duoVisibility(false);
  return {window,document,events,cinema}
 }
 const {window:win,document:doc,events}=scene({});
 const end=['pause','stop','exit','hangup','hide'];
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
 win.dispatchEvent(new Event('pagehide'));
 win.dispatchEvent(new Event('pageshow'));
 assert.deepEqual(events,[]);
 win.duoVisibility(true);win.duoVisibility(true);
 assert.deepEqual(events,end);
 const browser=scene(null);browser.window.dispatchEvent(new Event('pagehide'));
 assert.deepEqual(browser.events,end);
 for(const active of [true,false]){
  // BT, XT and other native windows can also emit late pagehide
  // callbacks after a session has already returned to the lobby.
  const outside=scene({});outside.cinema.hg=false;outside.cinema.active=active;
  outside.window.dispatchEvent(new Event('pagehide'));outside.window.duoVisibility(false);
  assert.deepEqual(outside.events,[]);
  outside.window.duoVisibility(true);assert.deepEqual(outside.events,end)
 }
 const cold=scene(null);cold.window.dispatchEvent(new Event('pagehide'));
 cold.window.duoVisibility(false);assert.equal(cold.events.filter(e=>e==='music-reset').length,1)
}
console.log('PASS native foreground transition versus true background / browser exit');
