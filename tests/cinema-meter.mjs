// Deterministic clocks and native callback seam. No real media or sockets.
import assert from 'node:assert/strict';
let t=10000;
globalThis.CanvasRenderingContext2D=class{};
globalThis.performance={now:()=>t};globalThis.window={Duo:{}};
const {Cinema}=await import('../web/cinema.js');
const {Follower,RoomTime}=await import('../web/cinema-sync.js');
const {PairedPerformance}=await import('../web/performance.js');
const vod={id:'vod:BV123456789A:22:0',live:false,room:0,bvid:'BV123456789A',aid:21,cid:22,ep:0,
 play:true,running:true,ready:true,speed:1,duration:300000,ms:10000};
const sid='f'.repeat(32),id='a'.repeat(16);
function seat(host=false,flags={}){
 return Object.assign(Object.create(Cinema.prototype),{xt:false,active:true,agreed:true,mode:'player',
  detail:true,host,sid,nativeSid:sid,sentToPeer:[],commands:[],
  call(...d){this.commands.push(d)},status(){},report(){},waitNote(){},data(...d){this.sentToPeer.push(d);return true},
  link:{ping:0},clock:new RoomTime(),follow:new Follower(),...flags})
}
const native=[1920,1080,599,2,500,28,1,2];
{
 const e=seat(true);
 e.receive('sample',{...vod},native);
 assert.equal(e.playerMeter,undefined);
 e.perfActive=true;
 assert.deepEqual(e.commands,[['playerStats','1']]);
 for(let i=0;i<10;i++){e.receive('sample',{...vod,ms:10000+500*i},native);t+=500}
 assert.deepEqual(e.perfSample(),{bMode:3,bStall:0,bRunMs:5000,bBufferMs:0,bW:1920,bH:1080,
  bSrcFps:59.9,bFps:56,bSkipN:10,bDropN:20,bSource:1,bHw:2});
 assert(e.sentToPeer.length>0);
 for(const [kind,d] of e.sentToPeer){
  assert.equal(kind,'media');
  assert.deepEqual(Object.keys(d).sort(),[...Object.keys(vod),'when','latency'].sort())
 }
 assert(!('bFps' in e.perfSample()));
 e.perfActive=false;
 assert.deepEqual(e.commands.at(-1),['playerStats','0']);
 assert.equal(e.playerMeter,null);
 e.receive('sample',{...vod},native);assert.deepEqual(e.perfSample(),{});
}
for(const flags of [{local:true},{active:false},{hide:true},{protected:true},{agreed:false}]){
 const e=seat(true,flags);e.perfActive=true;e.receive('sample',{...vod},native);
 assert.equal(e.commands.length,0);assert.equal(e.playerMeter,null);assert.deepEqual(e.perfSample(),{})
}
{
 const e=seat();e.opened=vod.id;e.perfActive=true;
 for(let i=0;i<40;i++){
  const p={...vod,ms:10000+i*115};e.follow.receive(p,t,null,0);
  const running=i<10||i>=25;
  e.sample({...p,cached:true,ms:p.ms-23,running,ready:running});t+=115
 }
 const p=e.perfSample();
 assert.equal(p.bStall,0);assert.equal(p.bBufferMs,1725);assert.equal(p.bRunMs,2875);
 assert.equal(p.bSource,2);assert(!('bFps' in p));assert.equal(p.bDriftP95,23)
}
{
 const e=seat();e.opened=vod.id;e.perfActive=true;
 for(let i=0;i<10;i++){
  const p={...vod,ms:10000+i*115};e.follow.receive(p,t,null,0);
  e.sample({...p,ms:p.ms-1100});t+=115
 }
 const next={...vod,id:'vod:BV123456789A:23:0',cid:23};e.openAfter=0;e.switchAfter=0;
 e.incoming({...next,kind:'media'});e.sample({...next,ms:next.ms-10});
 const p=e.perfSample();
 assert.equal(p.bDrift,10);assert(!('bDriftP95' in p));assert.equal(p.bRunMs,0)
}
{
 const e=seat();e.opened=vod.id;e.perfActive=true;
 for(let i=0;i<40;i++){
  const p={...vod,running:false,play:true,ready:true};e.follow.receive(p,t,null,0);
  e.sample({...p});t+=115
 }
 const p=e.perfSample();assert.equal(p.bStall,1);assert.equal(p.bBufferMs,4600);
 const paused={...vod,running:false,play:false};e.follow.receive(paused,t,null,0);
 e.sample({...paused});t+=115;
 assert.equal(e.perfSample().bStall,0);t+=115;assert.equal(e.perfSample().bBufferMs,0)
}
{
 const e=seat(true);
 const r={phase:'lobby',players:[{online:true},{online:true}],host:0};
 const link={ws:{readyState:1,bufferedAmount:0},hello:true,ping:22,send(_,p){messages.push(p);return true}};
 const phone={ready:true,s:{id,connected:true},perfSample(){return {cCamFps:60,cViewFps:58}}},messages=[];
 const d=new PairedPerformance({link,phone,room:()=>r,session:()=>null,cinema:e,live:{active:false},enabled:()=>true});
 d.ready=d.playback=true;d.tick(t);
 for(let i=0;i<28;i++){
  e.receive('sample',{...vod,ms:10000+i*500},native);
  link.ws.bufferedAmount=i===4||i===15?4400:0;d.tick(t);t+=500
 }
 assert.equal(messages.length,3);
 for(const p of messages){
  assert.equal(p.data.bMode,3);assert.equal(p.data.bFps,56);assert.equal(p.data.bSrcFps,59.9);
  assert.equal(p.data.cCamFps,60);assert.equal(p.data.cViewFps,58);
  assert(!JSON.stringify(p).includes('BV123456789A'))
 }
 r.players[1].online=false;d.tick(t);assert.deepEqual(e.commands.at(-1),['playerStats','0']);
}
{
 // Long or suspended spans cannot overflow the server field limits.
 const e=seat(true);e.perfActive=true;
 for(let i=0;i<48;i++){e.sample({...vod,running:i<21});t+=500}
 const p=e.perfSample();
 assert(p.bRunMs===10500&&p.bBufferMs===4500);
}
console.log('Paired Media3: observed buffer intervals, frame counters, source, episode, opt-out, peer isolation OK');
