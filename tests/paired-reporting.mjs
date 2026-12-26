import assert from 'node:assert/strict';
import {PairedPerformance} from '../web/performance.js';
import {metric,playbackFields} from '../web/performance-fields.js';
for(const kind of ['browse','call','game','watch']){
 const sent=[],states=[],ws={bufferedAmount:0,readyState:1};
 const room={players:[{online:true},{online:true}],phase:kind==='game'?'play':'lobby',round:1};
 let enabled=true,reads=0;
 const phone={ready:true,s:{id:'a'.repeat(16),connected:true},perfSample(){reads++;return {cPath:1,cTxFps:60}}};
 const cinema={active:kind==='browse',agreed:true,sid:'b'.repeat(32),perfSample:()=>({
  bMode:3,bFps:58.3,bSrcFps:59.94,bSkipN:4,bDropN:1,bBufferMs:250,bRunMs:4730,bSource:2,bHw:2,bW:1920,bH:1080,uri:'private'
 })};
 const session={room,perfSample:()=>({gW:550,gH:400,gRxFps:30})};
 const diag=new PairedPerformance({room:()=>room,phone,cinema,session:()=>session,enabled:()=>enabled,permitted:()=>enabled,
  quality:()=>'auto',eco:()=>false,live:{...session,active:kind==='watch',sid:211},describe:s=>states.push(s),
  link:{ws,hello:true,send(op,v){assert.equal(op,'perf');sent.push(v);return true}}});
 diag.ready=true;diag.playback=true;
 const poll=(t,n=0)=>{ws.bufferedAmount=n;diag.check(t)};
 poll(0);poll(2000,4500);assert.equal(reads,0);assert.match(states.at(-1),/繁忙/);
 poll(3000);assert.equal(sent.length,1);assert.equal(sent[0].data.span,3000);
 assert.equal(sent[0].kind,kind);assert(!JSON.stringify(sent).includes('private'));
 assert.match(states.at(-1),/等待云端回执/);
 if(kind==='browse')for(const k of playbackFields)assert(k in sent[0].data);
 diag.playback=false;
 poll(8000,5400);poll(9000);assert.equal(sent.length,2);
 for(const k of playbackFields)assert(!(k in sent[1].data));
 poll(13500);assert.match(states.at(-1),/尚未收到/);diag.ack();poll(13600);assert.match(states.at(-1),/采样中/);
 poll(14000,5700);enabled=false;poll(14300);assert.equal(reads,2);
 assert.match(states.at(-1),/已关闭/);
 enabled=true;poll(15000);poll(17000,5700);room.players[1].online=false;poll(18000);
 assert.equal(reads,2);assert.equal(sent.length,2);assert.match(states.at(-1),/等待双人/);
}
for(const [k,v] of [['bW',9000],['bBufferMs',16000],['bDropN',-1],['bSkipN',65536],['bSource',4],['bSrcFps',481],['bRunMs','30']])assert(!metric(k,v));
console.log('Four live activities: busy polls, post-write receipt, rollback, opt-out and disconnect OK')
