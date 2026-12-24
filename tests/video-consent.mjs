// Exercise only test rooms and synthetic bytes. These probes never connect
// to a network or read any installation credentials.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {closeVideo,syncVideo,routeVideo,videoClient} from '../server/video.mjs';
class Local extends EventEmitter{
 readyState=1;bufferedAmount=0;messages=[];
 send(m){assert.equal(this.readyState,1);this.messages.push(m)}
 close(reason){this.reason=reason;this.terminate()}
 terminate(){if(this.readyState===1){this.readyState=3;this.emit('close')}}
 ping(){this.emit('pong')}
}
function pair(){
 const r={game:'blade',phase:'play',data:{round:1},call:{active:true,relay:true}};
 r.p=[0,1].map(seat=>({seat,ws:new Local(),room:r,fastVideo:true}));
 const hub={rooms:new Map([['dummy',r]]),videoPacket(p,b){
  return routeVideo(p,b[0]===70?'G':'C',b,Date.now())
 }};
 const ticket=(seat,k)=>r.p[seat].ws.messages.map(m=>JSON.parse(m).ticket).reverse().find(t=>t[0]===k);
 const open=token=>{const w=new Local();videoClient(hub,w,token);return w};
 const attach=k=>[0,1].map(i=>open(ticket(i,k)));
 return {r,ticket,open,attach}
}
{
 const {r,ticket,open}=pair();r.p[1].fastVideo=false;syncVideo(r);
 assert(!ticket(0,'G')&&!ticket(0,'C'));
 r.p[1].fastVideo=true;r.call.relay=false;syncVideo(r);
 assert(!ticket(0,'C')&&ticket(0,'G'));
 const first=open(ticket(0,'G'));
 assert.equal(open(ticket(0,'G')).reason,1008);
 first.emit('message',Buffer.alloc(10),true);assert.equal(first.readyState,3);
 assert.equal(open(ticket(1,'G')).reason,1008);
 closeVideo(r)
}
{
 const {r,ticket,open}=pair();syncVideo(r,Date.now()-9000);
 assert.equal(open(ticket(1,'G')).reason,1008);
 assert.equal(open(ticket(0,'C')).reason,1008);closeVideo(r)
}
const game=Buffer.from([70,3,...Array(21).fill(2)]);
for(const change of ['lobby','next','hide','vacated','hangup','cameraOnly','stuck']){
 const {r,attach}=pair();syncVideo(r);
 const [a,b]=attach('G'),[x,y]=attach('C');
 for(const w of [a,b,x,y])assert.deepEqual(w.messages,['ready']);
 a.emit('message',game,true);assert.equal(b.messages[1],game);
 assert.equal(b.owed.length,1);assert.equal(b.bytes,game.length);
 b.emit('message',Buffer.from([1]),true);
 assert.equal(b.owed.length,0);assert.equal(b.bytes,0);
 if(change==='lobby'){r.phase='lobby';r.data=null}
 if(change==='next')r.data={round:2};
 if(change==='hide')r.p[1].hidden=true;
 if(change==='vacated')r.p[1]=null;
 if(change==='hangup')r.call=null;
 if(change==='cameraOnly')r.call.relay=false;
 if(change==='stuck'){
  for(let i=0;i<30;i++)a.emit('message',game,true);
  assert.equal(b.owed.length,24);assert.equal(a.messages.at(-1)[0],2);
  b.owed[0].at=Date.now()-2501
 }
 syncVideo(r);
 const gameLive=['hangup','cameraOnly'].includes(change);
 const callLive=!['hangup','cameraOnly','hide','vacated'].includes(change);
 for(const w of [a,b])assert.equal(w.readyState===1,gameLive);
 for(const w of [x,y])assert.equal(w.readyState===1,callLive);
 if(!gameLive){
  const n=b.messages.length;a.emit('message',game,true);assert.equal(b.messages.length,n)
 }
 assert(r.p.every(p=>!p||p.ws.readyState===1));closeVideo(r)
}
{
 const {r,attach}=pair();syncVideo(r);
 const [a,b]=attach('G'),[x,y]=attach('C');
 b.emit('message',Buffer.of(1),true);
 assert.equal(a.readyState,3);assert.equal(b.readyState,3);
 x.emit('message',Buffer.from([67,5,...Array(23).fill(2)]),true);
 assert.equal(x.readyState,3);assert.equal(y.readyState,3);
 assert(r.p.every(p=>p.ws.readyState===1));closeVideo(r)
}
console.log('One-use picture tickets, consent changes, bounded credit and independent teardown passed');
