import {RaceSockets} from './drift-udp.mjs';
import {syncRace,closeRace,reservePose,raceQueue} from './drift-lane.mjs';
import {Bonds} from './bond.mjs';
import {syncVideo,closeVideo,routeVideo} from './video.mjs';
import {SnapWriter,standardFrame} from '../web/wire.js';
import {encodeRace} from '../web/games/drift/packet.js';
import {randomBytes,randomInt} from 'node:crypto';
import {offerBrowse,checkBrowse,closeBrowse} from './browse.mjs';
import {Diagnostics} from './diagnostics.mjs';
import {Vault} from './vault.mjs';
import {SandGifts} from './sand-gifts.mjs';
import {media as validSample,xtId} from '../web/cinema-sync.js';
const fast=new Set(['drift','air']);
const single=new Set(['papa','slime','sand','rabbit']);
const extra=id=>id==='air'||id==='box'||single.has(id);
const flash=new Set(['blade','ice','box']);
const available=(games,id)=>(fast.has(id)||flash.has(id)||single.has(id))&&Object.hasOwn(games,id);
export const maxMedia=98304;
export const maxPayload=17+116*1024;
const stories=new Set();
const validName=s=>typeof s==='string'?Array.from(s.normalize('NFC').replace(/[^\p{L}\p{N}_. -]/gu,'').trim()).slice(0,10).join(''):'';
const num=(x,hi)=>Number.isSafeInteger(x)&&x>=0&&x<=hi;
const each=(arr,run)=>arr.forEach((x,i)=>{if(x)run(x,i)});
const emit=(peer,msg)=>{if(peer?.ws?.readyState===1)peer.ws.send(JSON.stringify(msg))};
function error(p,code,text){emit(p,{t:'err',code,text})}
function newPeer(ws){return {ws,ready:false,key:null,room:null,last:Date.now(),hello:false,budget:80,menu:16,sent:0,ack:0}}
const markOnline=p=>!!(p&&p.ws?.readyState===1&&!p.hidden);
// A solo stream belongs to two present seats, not to the selected game,
// campaign or host. Never store a frame or expose the session in snapshots.
function closeSpectate(r){
 if(!r.spectate)return;
 const {sid}=r.spectate;
 r.spectate=null;r.created=Date.now();syncVideo(r);
 each(r.p,p=>emit(p,{t:'spectate',op:'end',sid}));
}
// Coalesce rapid toggles, keeping the final resume instead of dropping it.
function sendPause(r,live,now){
 if(live.paused===live.sentPause||now<live.nextPause)return;
 live.sentPause=live.paused;live.nextPause=now+125;
 emit(r.p[1-live.seat],{t:'spectate',op:'pause',sid:live.sid,on:live.paused})
}
function spectate(hub,p,{op,sid,game,vp,avc,on},now){
 if(!p.hello)return;
 const r=p.room;
 if(r?.spectate&&!r.spectate.active&&now>=r.spectate.expires)closeSpectate(r);
 const live=r?.spectate;
 if(op==='invite'){
   const reject=text=>emit(p,{t:'spectate',op:'error',text});
   if(!r||r.phase!=='lobby'||r.p[p.seat]!==p)return reject('请在双人大厅发起观战邀请');
   if(r.follow&&p.seat!==r.host)return reject('同步时请由房主发起观战');
   if(!available(hub.games,game))return reject('这款游戏暂不支持观战');
   if(!r.p.every(markOnline))return reject('等搭档上线后再邀请');
   if(!r.p.every(x=>x.spectate))return reject('双方均需更新到支持观战的版本');
   if(game==='rabbit'&&!r.p.every(x=>x.rabbit))return reject('请双方更新智齿组合后再观看兔子过河');
   if(game==='sand'&&!r.p.every(x=>x.sand))return reject('请双方更新智齿组合后再观看沙桶消消乐');
   if(r.cinema)return reject('请先结束一起看');
   if(live)return reject('已有观战邀请或正在直播');
   p.liveInvites=Math.min(4,(p.liveInvites??4)+Math.max(0,now-(p.liveAt??now))/5000);
   p.liveAt=now;
   if(p.liveInvites<1)return reject('邀请太频繁，请稍后重试');
   p.liveInvites--;
   // F packets have one 16-bit identifier. Never reuse the previous
   // stream or an adjacent game round when switching modes.
   do sid=randomInt(1,65536);
   while(sid===r.lastStream||sid===(r.round&65535)||sid===((r.round+1)&65535));
   r.lastStream=sid;
   const seat=p.seat;
   r.spectate={sid,game,seat,active:false,expires:now+45000,paused:false,sentPause:false,nextPause:0};
   if(r.p.some(x=>x.ready)){
     each(r.p,x=>{x.ready=false});
     hub.info(r,now)
   }
   hub.tell(r,{t:'spectate',op,sid,game,seat});return
 }
 if(!live||sid!==live.sid||r.p[p.seat]!==p)return;
 if(op==='end'){closeSpectate(r);return}
 if(r.phase!=='lobby'||r.cinema||!r.p.every(markOnline)){closeSpectate(r);return}
 if(p.seat===live.seat){
   if(live.active&&op==='pause'&&typeof on==='boolean'){
     live.paused=on;sendPause(r,live,now)
   }
   return
 }
 if(!num(vp,1))return;
 if(op==='accept'&&!live.active){
   live.active=true;
   // Only a consenting new Rabbit viewer may opt in. Older senders ignore
   // the extra field and their VP8 / JPEG remain decodable by either build.
   live.avc=live.game==='rabbit'&&vp===1&&avc===1;
   hub.tell(r,{t:'spectate',op:'start',sid,game:live.game,seat:live.seat,vp,...(live.avc?{avc:1}:{})});
   syncVideo(r,now)
 }else if(op==='refresh'&&live.active&&(live.avc&&avc===0||now-(live.refreshAt??0)>=250)){
   live.refreshAt=now;
   if(live.avc&&avc===0)live.avc=false;
   emit(r.p[live.seat],{t:'spectate',op,sid,vp,...(live.game==='rabbit'&&!live.avc&&avc===0?{avc:0}:{})})
 }
}
const maxSDP=48*1024;
const maxCinema=12*1024;
const guestKinds=new Set(['status','sync','ready','report']);
// The room holds consent and rate limits only. Browsed links, previews,
// positions and session ids never enter the save vault or room snapshots.
function closeCinema(r){
 if(!r.cinema)return;
 const {sid,app}=r.cinema;
 closeBrowse(r.cinema);
 r.cinema=null;r.created=Date.now();
 each(r.p,p=>emit(p,{t:'cinema',op:'end',sid,...(app==='tree'?{app}:{})}));
}
function validEvent(value,depth=0){
 if(!value||typeof value!=='object')return typeof value!=='number'||Number.isFinite(value);
 // Limit recursion before serializing data from a peer. Search results and
 // queues can contain nested objects and arrays, but never prototype keys.
 return depth<10&&Object.keys(value).every(k=>k!=='__proto__'&&k!=='constructor'&&
   k!=='prototype'&&validEvent(value[k],depth+1))
}
// Follow is scoped to the currently connected pair. It does not initiate
// a camera or carry screen frames. Never put a guest's view or a session
// id into snapshots, storage, telemetry or a later pair's handshake.
function closeFollow(r){
 if(!r.follow)return;
 const {sid}=r.follow;
 r.follow=null;r.created=Date.now();
 each(r.p,x=>emit(x,{t:'follow',op:'end',sid}))
}
function clearArrival(r){each(r.p,x=>{x.autoVideo=false})}
function follow(hub,p,{op,sid,d},now,bytes){
 const r=p.room;
 if(!p.follow||!r||r.p[p.seat]!==p)return;
 if(op==='end'){
   if(r.follow&&sid===r.follow.sid){
     if(r.bondId)hub.bonds.cancel(p);else closeFollow(r)
   }
   return
 }
 if(op==='start'){
   const reject=text=>emit(p,{t:'follow',op:'error',text});
   if(r.bondId)return;
   if(p.seat!==r.host)return reject('请由房主开启同步');
   if(!r.p.every(markOnline))return reject('请等搭档上线');
   if(!r.p.every(x=>x.follow))return reject('请双方更新智齿组合再开启同步');
   if(r.phase!=='lobby'||r.cinema||r.spectate||r.follow)return reject('请先结束当前活动');
   p.followTokens=Math.min(4,(p.followTokens??4)+Math.max(0,now-(p.followAt??now))/5000);
   p.followAt=now;
   if(p.followTokens<1)return reject('开启太频繁，请稍后重试');
   p.followTokens--;
   sid=randomBytes(16).toString('hex');
   r.follow={sid,at:now,budget:16};
   if(r.p.some(x=>x.ready)){
     each(r.p,x=>{x.ready=false});
     hub.info(r,now)
   }
   hub.tell(r,{t:'follow',op,sid});return
 }
 const f=r.follow;
 if(op!=='view'||!f||sid!==f.sid||p.seat!==r.host||r.phase!=='lobby'||
    bytes>1200||!r.p.every(markOnline)||!d||typeof d!=='object'||Array.isArray(d))return;
 f.budget=Math.min(16,f.budget+Math.max(0,now-f.at)*.016);
 f.at=now;
 if(f.budget<1)return;
 f.budget--;
 const dst=r.p[1-p.seat].ws;
 if(dst.bufferedAmount>=16384||!validEvent(d))return;
 const packet=JSON.stringify({t:'follow',op,sid,d});
 if(Buffer.byteLength(packet)<=1200){
  // A fresh explicit music heartbeat is required before any JPEG. A
  // regular navigation message revokes that capability immediately.
  f.musicUntil=d.music===1?now+4200:0;
  dst.send(packet)
 }
}
// XT's data channel carries the public media identifier and clock only.
const xtKeys=new Set(['kind','id','ms','speed','ready','running','play','duration','live','room','bvid','aid','cid','ep','when','latency']);
// Hongguo carries only opaque content identifiers, timing and renderer
// feedback. Never relay a URL, a cookie, a title, or arbitrary extra fields.
const hgId=/^hg:[0-9]{1,24}:(?:1001|1004):(?:[0-9]{1,30}|v1_[A-Za-z0-9_-]{1,60})$/;
function validHg(d,host){
 const only=(...keys)=>Object.keys(d).every(k=>k==='kind'||keys.includes(k));
 const picture=()=>typeof d.picture==='string'&&/^(?:[0-9]{1,7}-[0-9]{1,10})?$/.test(d.picture);
 if(host){
   if(d.kind==='media')return typeof d.id==='string'&&hgId.test(d.id)&&d.live===false&&d.room===0&&
     d.aid===0&&d.cid===0&&d.ep===0&&d.bvid===''&&num(d.ms,2678400000)&&num(d.duration,2678400000)&&
     Number.isFinite(d.speed)&&d.speed>=.125&&d.speed<=5&&
     ['play','ready','running'].every(k=>typeof d[k]==='boolean')&&
     (d.when==null||Number.isFinite(d.when))&&(d.latency==null||Number.isFinite(d.latency))&&
     Object.keys(d).every(k=>xtKeys.has(k));
   if(d.kind==='browse')return only('picture','stalled','v')&&picture()&&typeof d.stalled==='boolean'&&num(d.v,4294967295);
   if(d.kind==='hidden')return only('reason')&&['manual','privacy'].includes(d.reason);
   return (d.kind==='loading'||d.kind==='unavailable')&&only()
 }
 if(d.kind==='sync')return only();
 if(d.kind==='status')return only('state')&&['pair','cache','busy','sync','error','open','live','back'].includes(d.state);
 if(d.kind==='ready')return only('avc','hz','retry','v')&&num(d.avc,1)&&
    ['hz','retry','v'].every(k=>d[k]===undefined||num(d[k],4294967295));
 if(d.kind==='report'){
   if(d.picture!==undefined)return only('picture')&&picture();
   return only('v','key','n','slow','fps','camera','call')&&num(d.v,4294967295)&&
     Object.keys(d).every(k=>k==='kind'||num(d[k],Number.MAX_SAFE_INTEGER))
 }
 return false
}
function cinema(hub,p,{op,sid,d,app},now){
 if(!p.hello)return;
 const r=p.room;
 if(r?.cinema&&!r.cinema.active&&now>=r.cinema.expires)closeCinema(r);
 const current=r?.cinema;
 // Leaving must work even if the last drag exhausted our event budget.
 if(op==='end'){
   if(current&&current.sid===sid)closeCinema(r);
   return
 }
 p.filmTokens=Math.min(30,(p.filmTokens??30)+Math.max(0,now-(p.filmAt??now))*.020);
 p.filmAt=now;
 if(p.filmTokens<1)return;
 p.filmTokens--;
 if(op==='invite'){
   const reject=text=>emit(p,{t:'cinema',op:'error',text,...(app==='tree'?{app}:{})});
   if(!r||r.phase!=='lobby'||p.seat!==r.host)return reject('请由房主在大厅发起观影');
   if(!r.p.every(markOnline))return reject('等伙伴上线后再邀请');
   if(!r.p.every(x=>x.cinema))return reject('请更新应用并开启一起看');
   if(app!==undefined&&app!=='xt'&&app!=='tree'&&app!=='hg')return reject('不支持此观影入口');
   if(app==='tree'&&!r.p.every(x=>x.tree))return reject('两人都需更新智齿组合后才能一起欣赏圣诞树');
   if(app==='hg'&&!r.p.every(x=>x.hg))return reject('请双方更新智齿组合后再一起看红果');
   if(app==='xt'&&!r.p.every(x=>x.xt))return reject('两人都需更新智齿组合后才能共享 XT');
   if(r.spectate)return reject('请先结束观战');
   if(current)return reject('已有观影邀请或正在一起看');
   p.filmInvites=Math.min(4,(p.filmInvites??4)+Math.max(0,now-(p.filmInviteAt??now))/5000);
   p.filmInviteAt=now;
   if(p.filmInvites<1)return reject('邀请太频繁，请稍后重试');
   p.filmInvites--;
   r.cinema={app,sid:randomBytes(16).toString('hex'),active:false,expires:now+45000};
   hub.tell(r,{t:'cinema',op,sid:r.cinema.sid,app});return
 }
 if(!current||current.sid!==sid||r.phase!=='lobby')return;
 if(!current.active){
   if(op!=='accept'||p.seat===r.host||app!==current.app)return;
   if(!r.p.every(markOnline)){closeCinema(r);return}
   current.active=true;
   each(r.p,x=>{x.ready=false});
   hub.info(r,now);
   hub.tell(r,{t:'cinema',op:'start',sid,app:current.app});
   if(current.app!=='tree')offerBrowse(r);
   return
 }
 const tree=current.app==='tree';
 if(op==='pipe'){if(!tree)offerBrowse(r);return}
 if(op!=='data'||!r.p.every(markOnline)||!d||typeof d!=='object'||Array.isArray(d)||
    typeof d.kind!=='string'||!d.kind.length||d.kind.length>64||
    (p.seat!==r.host&&!guestKinds.has(d.kind))||!validEvent(d))return;
 // Both devices render locally. The invitation authorizes one publisher
 // of scene state and photo fragments, never a screen capture or a call.
 if(tree&&(p.seat===r.host?d.kind!=='tree'&&d.kind!=='photo':d.kind!=='sync'))return;
 if(current.app==='hg'&&!validHg(d,p.seat===r.host))return;
 if(current.app==='xt'&&d.kind==='media'&&(
    !xtId(d.id)||!validSample(d)||!Number.isSafeInteger(d.duration)||
    (d.when!=null&&!Number.isFinite(d.when))||(d.latency!=null&&!Number.isFinite(d.latency))||
    Object.keys(d).some(k=>!xtKeys.has(k))))return;
 const dst=r.p[1-p.seat];
 if(dst.ws.bufferedAmount>=(tree?16384:maxPayload+8192))return;
 const packet=JSON.stringify({t:'cinema',op,sid,d,...(tree?{app:'tree'}:{})});
 if(Buffer.byteLength(packet)<=maxCinema)dst.ws.send(packet)
}
// One independent, disposable music window frame. The server never queues,
// stores or replays a frame. No PCM, arbitrary URLs or remote controls.
function musicFrame(p,b){
 const r=p.room,f=r?.follow,now=Date.now();
 if(!r?.bondId||!f||r.host!==p.seat||r.p[r.host]!==p||r.phase!=='lobby'||r.cinema||r.spectate||
    !(f.musicUntil>=now)||!r.p.every(x=>x?.musicView&&x.bondCap&&markOnline(x)&&x.authorized?.())||
    b.length<23||b.length>maxMedia||b.toString('hex',1,17)!==f.sid||
    b[17]!==255||b[18]!==216||b[19]!==255||b.readUInt16BE(b.length-2)!==0xffd9)return;
 const dst=r.p[1-r.host].ws;
 if(dst.bufferedAmount>4096)return;
 const dt=Math.max(0,now-(f.picAt??now));
 f.picAt=now;
 f.pics=Math.min(2,(f.pics??2)+dt*.013);
 f.bytes=Math.min(144*1024,(f.bytes??144*1024)+dt*540);
 if(f.pics<1||f.bytes<b.length)return;
 f.pics--;f.bytes-=b.length;
 dst.send(b,{binary:true,compress:false})
}
// Only a host may mirror its embedded browsing area. W + 16 raw session
// bytes + one independently decodable JPEG. Never queue a stale preview.
function cinemaFrame(p,b){
 const r=p.room,c=r?.cinema;
 if(!p.cinema||!c?.active||c.app==='tree'||r.phase!=='lobby'||r.p[r.host]!==p||!r.p.every(markOnline))return;
 if(b.length<22||b.length>maxPayload||b.toString('hex',1,17)!==c.sid||
    b[17]!==255||b[18]!==216||b[19]!==255||b.readUInt16BE(b.length-2)!==0xffd9)return;
 const dst=r.p[1-r.host].ws;
 if(dst.bufferedAmount>4096)return;
 // Independent buckets for 10 pictures/s and 500,000 bytes/s. A burst
 // can carry two small screens, but never two maximum-sized pictures.
 const now=Date.now(),dt=Math.max(0,now-(c.frameAt??now)),cap=160*1024;
 c.frameAt=now;
 c.frames=Math.min(2,(c.frames??2)+dt*.010);
 c.bytes=Math.min(cap,(c.bytes??cap)+dt*500);
 if(c.frames<1||c.bytes<b.length)return;
 c.frames--;c.bytes-=b.length;
 dst.send(b,{binary:true,compress:false})
}
const signalLimit=op=>op==='offer'||op==='answer'?maxSDP:op==='ice'?4096:1250;
const callOps=new Set(['invite','accept','decline','end','offer','answer','ice','fallback','mode']);
// No signalling payloads, media or identifiers enter room snapshots or saves.
// A call belongs to this pair of sockets, independently of the game's round.
function closeCall(r,reason){
 const call=r.call;
 if(!call)return;
 r.call=null;
 each(r.p,p=>emit(p,{t:'call',op:'end',id:call.id,data:{reason}}));
}
// This is a one-way transport switch on an accepted call. A dropped
// notification leaves one peer using WebRTC while the other has already
// closed it. Retain only the target seat until the control queue drains.
function deliverFallback(r){
 const c=r.call;
 if(!c?.active||c.notifySeat==null||!r.p.every(markOnline))return;
 const p=r.p[c.notifySeat];
 if(p.ws.bufferedAmount>maxMedia*2)return;
 c.notifySeat=null;
 emit(p,{t:'call',op:'fallback',id:c.id,data:{}});
 return true
}
function cameraMode(c,p,data){
 // Legacy callers use mode as a UI hint only. On the split transport
 // suppress late pictures from a disabled camera on *both* routes.
 if(!p.fastVideo||typeof data.video!=='boolean')return;
 (c.cameraOff??=[false,false])[p.seat]=!data.video
}
function validData(op,data){
 if(data===null||typeof data!=='object'||Array.isArray(data))return false;
 const keys=Object.keys(data);
 if(keys.length>16||!keys.every(k=>{
   if(!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(k)||k==='constructor'||k==='prototype')return false;
   const value=data[k];
   return value===null||typeof value==='boolean'||Number.isFinite(value)||typeof value==='string'
 }))return false;
 if(op==='offer'||op==='answer')return (!('type' in data)||data.type===op)&&typeof data.sdp==='string'&&data.sdp.length>0;
 if(op==='ice')return typeof data.candidate==='string';
 return !('sdp' in data||'candidate' in data)
}
function signal(p,m,now,bytes,ice){
 const r=p.room;
 if(!p.call||!r||r.p[p.seat]!==p||!markOnline(p))return;
 const {id,op,data={}}=m;
 if(!callOps.has(op)||typeof id!=='string'||!/^[a-f0-9]{16}$/.test(id)||!validData(op,data))return;
 // ICE bursts must not consume the game's control-message budget. Even
 // under congestion, always allow participants to stop a pending/live call.
 // Once a peer has closed WebRTC it cannot continue the call until the
 // other peer receives this one-way switch. Allow exactly one bare notice
 // for this active session even if the preceding ICE burst ran out of tokens.
 const switching=op==='fallback'&&bytes<=128&&Object.keys(data).length===0&&
   r.call?.active&&r.call.id===id&&!r.call.switchRequested;
 if(op!=='end'&&op!=='decline'&&!switching){
   const cost=Math.ceil(bytes/2048);
   p.signals=Math.min(72,(p.signals??72)+Math.max(0,now-(p.signalAt??now))*.012)-cost;
   p.signalAt=now;
   if(p.signals<0)return
 }
 if(r.call&&!r.call.active&&now>=r.call.expires)closeCall(r,'timeout');
 const other=r.p[1-p.seat],call=r.call;
 const relay=()=>emit(other,{t:'call',op,id,data});
 if(op==='invite'){
   if(call?.id===id)return;
   const reason=!markOnline(other)?'offline':!other.call?'unsupported':call?'busy':null;
   if(reason){emit(p,{t:'call',op:'decline',id,data:{reason}});return}
   // An arrival marker can only accompany the first manual pair's call.
   // A client still has to check local consent and send its own accept.
   const arrival=p.seat===r.host&&r.phase==='lobby'&&r.p.every(x=>x.autoVideo);
   clearArrival(r);
   if(Object.hasOwn(data,'arrival')&&(!arrival||data.arrival!==1||data.video!==true)){
     emit(p,{t:'call',op:'decline',id,data:{reason:'consent'}});return
   }
   p.invites=Math.min(4,(p.invites??4)+Math.max(0,now-(p.inviteAt??now))/5000);
   p.inviteAt=now;
   if(p.invites<1){emit(p,{t:'call',op:'decline',id,data:{reason:'busy'}});return}
   p.invites--;
   r.call={id,from:p.seat,active:false,camAvc:data.camAvc===true,expires:now+45000};
   cameraMode(r.call,p,data);
   r.call.highRate=r.p.every(x=>x.rtc60);
   // Queue before invite: the answering peer creates its PC synchronously
   // on acceptance. Never accept server URLs from the other peer.
   if(ice&&r.call.highRate)each(r.p,x=>emit(x,{t:'iceConfig',servers:ice(now)}));
   relay();return
 }
 if(call?.id!==id||!markOnline(other)||!other.call)return;
 if(op==='end'){r.call=null;relay();return}
 if(!call.active){
   if(p.seat===call.from)return;
   if(op==='decline'){r.call=null;relay()}
   if(op==='accept'){call.camAvc=call.camAvc&&data.camAvc===true;cameraMode(call,p,data);call.active=true;relay()}
   return
 }
 if(op==='fallback'){
   if(!call.switchRequested){
     call.switchRequested=true;call.relay=true;call.notifySeat=other.seat;
     deliverFallback(r)
   }
   return
 }
 if(op==='mode'&&p.fastVideo&&typeof data.video==='boolean'){
   cameraMode(call,p,data);
   if(call.relay)syncVideo(r,now)
 }
 if(op!=='accept'&&op!=='decline'&&other.ws.bufferedAmount<=maxMedia*2)relay()
}
// 10-byte fallback header: 'C', JPEG/PCM/VP8-key/VP8-delta/Opus/AVC-key/AVC-delta, 8-byte
// session id. Use independent budgets so video cannot displace audio, input,
// or the separate Flash stream. A congested receiver drops pictures first.
// A cellular handover can release several seconds of audio/video in
// one TCP burst. Drop excess immediately; disconnect only persistent
// senders. The forwarding budget never incurs a multi-second debt.
function admit(p,key,rate,dt){
 const guard=key+'Guard';
 p[guard]=Math.min(360,(p[guard]??360)+dt*rate)-1;
 if(p[guard]<0){p.ws.close(1008);return false}
 p[key]=Math.min(48,(p[key]??48)+dt*rate);
 if(p[key]<1)return false;
 p[key]--;
 return true
}
function callMedia(p,b,main=false){
 if(!p.call){p.ws.close(1008);return}
 const now=Date.now(),dt=Math.max(0,now-(p.callMediaAt??now));
 p.callMediaAt=now;
 if(!admit(p,'callPackets',.16,dt))return;
 const r=p.room;
 if(!r?.call?.active||r.p[p.seat]!==p||!r.p.every(x=>x?.call&&markOnline(x)))return;
 if(b.length<=10||b.length>maxMedia||b[1]<1||b[1]>(r.call.camAvc?7:5)||b.toString('hex',2,10)!==r.call.id)return;
 const audio=b[1]===2||b[1]===5;
 const dst=r.p[1-p.seat].ws;
 p.videoBytes=Math.min(maxMedia*2,(p.videoBytes??maxMedia*2)+dt*(r.call.highRate&&r.call.camAvc?1100:560));
 p.audioBytes=Math.min(maxMedia,(p.audioBytes??maxMedia)+dt*100);
 const bucket=audio?'audioBytes':'videoBytes';
 const screen=r.cinema?.active&&r.cinema.app!=='tree';
 const audioLimit=screen?maxPayload+maxMedia+8192:32768;
 const cameraLimit=screen?maxPayload+8192:8192;
 if(p[bucket]<b.length)return;
 // Only valid 20 ms speech on this control socket proves its liveness.
 // Keep the timestamp scoped to the call and separate from input budgets.
 if(main&&audio&&b.length>18){
   const hz=b.readUInt16BE(14),samples=b.readUInt16BE(16);
   if(samples===hz/50&&(hz===16000||hz===(b[1]===2?24000:48000))&&
      (b[1]===2?b.length===18+samples*2:b.length<=18+1275)){
     (r.call.voiceAt??=[0,0])[p.seat]=now
   }
 }
 if(!audio){
   if(r.call.cameraOff?.[p.seat])return;
   if(!r.call.relay){r.call.relay=true;syncVideo(r,now)}
   const sent=routeVideo(p,'C',b,now);
   if(sent!==null){if(sent)p[bucket]-=b.length;return sent}
 }
 if(dst.bufferedAmount>(audio?audioLimit:cameraLimit))return;
 p[bucket]-=b.length;
 dst.send(b,{binary:true,compress:false})
}
// 8-byte header: 'F', type (still, audio, VP8 key or delta), round or stream id u16,
// sequence u32. Keep media out of the JSON queue and never retain frames.
function media(p,b){
 if(!p.flash&&!p.spectate){p.ws.close(1008);return}
 // Limit packets and bytes separately so small audio blocks do not use
 // up a disproportionate share of the video budget.
 const now=Date.now(),dt=Math.max(0,now-(p.mediaAt??now)),cap=maxMedia*2;
 p.mediaAt=now;
 if(!admit(p,'packets',.22,dt))return;
 // At most 1,400,000 bytes plus one two-frame burst per second.
 p.bytes=Math.min(cap,(p.bytes??cap)+dt*1400);
 if(p.bytes<b.length)return;
 p.bytes-=b.length;
 const r=p.room;
 if(!r||!r.p.every(markOnline)||b.length<=8||b.length>maxMedia||b[0]!==0x46||b[1]<1||b[1]>4)return;
 const id=b.readUInt16BE(2),live=r.spectate;
 if(live){
   if(!live.active||live.paused||r.phase!=='lobby'||r.cinema||r.p[live.seat]!==p||id!==live.sid)return;
 }else if(!p.flash||!flash.has(r.game)||r.phase!=='play'||r.paused||r.p[r.host]!==p||id!==(r.round&65535))return;
 const dst=r.p[1-p.seat].ws;
 if(b[1]!==2){
   const sent=routeVideo(p,'G',b,now);
   if(sent!==null)return sent
 }
 if(dst.bufferedAmount>maxMedia/2)return;
 dst.send(b,{binary:true,compress:false});
}
// A burst can consume a whole input window before the final finger-up
// reaches us. Only a real transition to neutral from an acknowledged
// guest pad may pass once. Bit 8 advertises VP8, not a held button.
function releaseHeldPad(p,m,length,now){
 const r=p.room,k=m.a?.k;
 if(length>128||m.t!=='i'||(k!==0&&k!==256)||m.a.sync!==undefined||
    now-(p.releaseAt??0)<125||!r||!flash.has(r.game)||r.phase!=='play'||r.paused||
    r.p[p.seat]!==p||p.seat===r.host||r.round!==m.round||!num(m.q,1e9)||m.q<=p.ack)return false;
 if(Object.keys(m.a).some(k=>k!=='k'&&k!=='slow'&&!(k==='paint'&&m.a.paint===1))||
    Object.keys(m).some(k=>!['t','round','q','a'].includes(k)))return false;
 const prior=r.data?.keys?.[p.seat]&255;
 if(!(prior&(r.game==='blade'?191:r.game==='box'?127:63))||
    r.game==='ice'&&prior>=129&&prior<=131)return false;
 p.releaseAt=now;
 return true
}
// Preserve the active race, including its original two seats, if a phone
// tries to resume with an older build. Both reconnect paths use this check.
function raceCompatible(r,p){
 if(r?.game!=='drift'||r.data?.p?.length!==4)return true;
 if(!p.drift4||r.data.gates===1&&!p.gates){
   error(p,'game','请更新智齿组合后再重连四车赛');return false
 }
 return true
}
function matchSeconds(r){
 // Three 230 s stages plus map selection, starts and two pit stops.
 if(r.game==='drift'&&r.data?.gates===1&&r.data.p.length===4)return 780;
 return stories.has(r.game)?43200:660
}
function clearKeys(r){
 if(!r.data)return;
 // Cancels sent by the clients arrive after the room has paused and are
 // ignored. Neutralise both seats here without advancing the simulation.
 if(r.game==='drift'){
  for(const p of r.data.p){
   p.turn=p.hold=p.tap=0;p.slide=false
  }
  return
 }
 if(r.game==='air'){
  for(const p of r.data.p){p.tx=p.x;p.ty=p.y}
  return
 }
 if(!flash.has(r.game))return;
 r.data.keys.fill(0);
 emit(r.p[r.host],{t:'pad',round:r.round,k:0});
}
export class Hub {
 constructor(games,options={}) {
   if(['public','loopback'].includes(options.raceUDP))this.racePool=new RaceSockets(options.raceUDP==='loopback');
   this.members=options.members;this.games=games;this.ice=options.ice;this.roomOpened=options.roomOpened;
   this.vault=new Vault(options.dir);
   this.gifts=new SandGifts(options.dir);
   this.diag=options.dir?new Diagnostics(options.dir):null;
   this.rooms=new Map();
   this.clients=new Set();
   this.bonds=new Bonds(this,{
     stop:r=>{closeFollow(r);closeCinema(r);closeSpectate(r);clearArrival(r)},
     drop:r=>{closeRace(r);closeVideo(r);clearKeys(r)},
     left:p=>emit(p,{t:'left'})
   });
   this.limit=options.limit??16;
   this.grace=options.grace??90000;
   this.countdown=options.countdown??2250;
   this.stats={started:0,ended:0,saves:0,errors:0,snapshots:0,reconnects:0,input:0};
 }
 // Only server-side admin writes can publish an event. Never accept a
 // client-supplied target or adjust the clock used by calls and co-watching.
 publishChime(event){
   this.chime=event;
   for(const p of this.clients)this.sendChime(p)
 }
 sendChime(p){
   if(!p.hello||!p.chime||p.revoked||p.ws?.readyState!==1)return;
   try{
     if(this.members&&(!p.installed||!p.authorized()))return;
     const server=Date.now();
     const event=this.chime&&this.chime.target+8000>server?this.chime:null;
     emit(p,{t:'chime',server,event})
   }catch{this.stats.errors++}
 }
 videoPacket(p,b){return b[0]===67?callMedia(p,b):media(p,b)}
 connect(ws,ip='',localAddress) {
   const peer=newPeer(ws);
   // Only the kernel's end of this TLS socket can select a racing bind
   // address. Never trust the client's SDP, HTTP headers or remote address.
   if(this.racePool)peer.raceBind=this.racePool.address(localAddress);
   this.clients.add(peer);
   ws.on('message',(b,isBinary)=>{
     if(ws!==peer.ws||peer.revoked)return;
     if(isBinary){
       if(b[0]===0x4d)musicFrame(peer,b);
       else if(b[0]===0x57&&peer.cinema)cinemaFrame(peer,b);
       else if(b.length>maxMedia)ws.close(1009);
       else if(b[0]===0x43)callMedia(peer,b,true);
       else media(peer,b);
       return
     }
     const large=b.length>1250;
     if(large&&(!peer.room||(!peer.call&&!peer.cinema)||b.length>maxSDP)){ws.close(b.length>1400?1009:1008);return}
     let m;
     try {m=JSON.parse(b.toString())} catch {ws.close(1008);return}
     if(large&&!(peer.call&&m?.t==='call'&&b.length<=signalLimit(m.op))&&
        !(peer.cinema&&m?.t==='cinema'&&m.op==='data'&&b.length<=maxCinema)){
       ws.close(b.length>1400?1009:1008);return
     }
     if(!m||typeof m.t!=='string'||m.t.length>12)return;
     if(this.members&&!peer.hello&&m.t!=='hello'){ws.close(4403);return}
     if(m.t==='call'){
       signal(peer,m,Date.now(),b.length,this.ice);
       if(peer.room&&(m.op==='end'||m.op==='fallback'||m.op==='accept'))syncVideo(peer.room);
       return
     }
     const now=Date.now();
     if(m.t==='i'&&peer.raceCopies?.size&&peer.room?.game==='drift'&&m.round===peer.room.round&&
        peer.raceCopies.delete(m.q))return;
     const dt=Math.max(0,now-peer.last);peer.last=now;
     if(m.t==='bond'&&peer.hello&&b.length<=256&&(['stop','decline','revoke'].includes(m.op)||m.op==='ready'&&m.on===false)){
       this.bonds.handle(peer,m,now);return
     }
     if(m.t==='cinema'){cinema(this,peer,m,now);return}
     if(m.t==='follow'&&m.op!=='start'){follow(this,peer,m,now,b.length);return}
     // Never throttle stopping the stream, even after a burst of input.
     if(m.t==='spectate'&&m.op==='end'){spectate(this,peer,m,now);return}
     if(peer.room?.spectate&&(m.t==='leave'||m.t==='hide'&&m.on===true))closeSpectate(peer.room);
     // A pair of thumbs may each send 40 motion updates per second.
     // Discrete actions and releases need headroom over the combined stream.
     const rate=peer.room?.phase==='play'&&!peer.hidden ? .110 : .060;
     peer.budget=Math.min(80,peer.budget+dt*rate)-1;
     if(peer.budget < -35){ws.close(1008);return}
     // Keep the absolute flood cutoff. Permit a seated player's small
     // stop, or a change to the current broadcaster's pause state.
     // sendPause coalesces updates. No invitations or accepts qualify.
     const live=peer.room?.spectate;
     const stop=b.length<=256&&peer.hello&&peer.room?.p[peer.seat]===peer&&
       (m.t==='leave'||m.t==='hide'&&m.on===true&&!peer.hidden||
         m.t==='spectate'&&m.op==='pause'&&live?.active&&m.sid===live.sid&&
           live.seat===peer.seat&&typeof m.on==='boolean'&&live.paused!==m.on||
         m.t==='returnLobby'&&peer.room.phase!=='lobby'&&m.code===peer.room.code&&m.round===peer.room.round);
     if(peer.budget<0&&!stop&&!releaseHeldPad(peer,m,b.length,now))return;
     if(m.t==='perf'){
       if(this.diag&&b.length<=1250)try{this.diag.accept(peer,m,now)}catch{}
       return
     }
     // Solo checkout also works in the lobby. A receipt is only for the
     // originating socket, never its room or a subsequently reconnected peer.
     if(m.t==='sandRedeem'){
       if(peer.hello)this.gifts.redeem(peer,ip,m,now).then(reply=>{
         if(peer.ws===ws)emit(peer,reply)
       }).catch(()=>{});
       return
     }
     if(m.t==='spectate'){spectate(this,peer,m,now);return}
     if(!stop&&m.t!=='i'&&m.t!=='ping'){
       peer.menu=Math.min(16,peer.menu+(now-(peer.opTime||now))*.004)-1;peer.opTime=now;
       if(peer.menu<0){error(peer,'slow','操作太快，请稍等');return}
     }
     if(m.t==='follow'){follow(this,peer,m,now,b.length);return}
     try{this.message(peer,m,now)}catch(e){this.failure(peer.room,e)}
   });
   ws.on('error',()=>ws.terminate());
   ws.on('close',()=>{
     this.clients.delete(peer);
     if(peer.member&&!peer.revoked)try{this.members.touch(peer.member)}catch{}
     if(ws!==peer.ws)return;
     peer.ws=null;peer.goneAt=Date.now();this.bonds.pause(peer);
     if(peer.room){closeCinema(peer.room);this.connection(peer.room);this.save(peer.room)}
   });
   return peer;
 }
 // The alternate socket cannot invoke arbitrary control messages. An
 // input accepted there spends the same allowance as a main-channel input.
 mirrorInput(p,m,now){
   const budget=Math.min(80,p.budget+Math.max(0,now-p.last)*.110);
   if(budget<2)return false;
   p.budget=budget-1;p.last=now;
   try{this.message(p,m,now)}catch(e){this.failure(p.room,e);return false}
   return p.ack===m.q
 }
 failure(r,e) {
   this.stats.errors++;
   console.error('room error',r?.game||'none',String(e?.name).slice(0,42));
   if(r){this.tell(r,{t:'err',code:'round',text:'本局已安全中止，请重新准备'});this.reset(r);this.info(r)}
 }
 tell(r,m){each(r.p,x=>emit(x,m))}
 info(r,now=Date.now()) {
   const players=r.p.map(x=>x?{name:x.name,avatar:x.avatar,ready:x.ready,online:markOnline(x),call:x.call?1:0,cinema:x.cinema?1:0,...(x.xt?{xt:1}:{}),...(x.hg?{hg:1}:{}),...(x.tree?{tree:1}:{}),
     ...(x.follow?{follow:1}:{}),...(x.autoVideo?{autoVideo:1}:{}),spectate:x.spectate?1:0}:null);
   each(r.p,(x,i)=>emit(x,{t:'room',code:r.code,...(r.bondId?{bond:1,bondId:r.bondId}:{}),seat:i,host:r.host,game:r.game,players,phase:r.phase,round:r.round,
     paused:r.paused,tally:r.tally,wait:r.phase==='count'?Math.max(0,Math.ceil(r.begin-now)):0,
     save:r.saveLabel||null,restore:r.restore}));
   syncVideo(r,now);syncRace(r,now);
 }
 prepareSave(r) {
   const mod=this.games[r.game];
   let camp=mod.save?this.vault.load(r.p[r.host].key,r.game):null;
   if(camp&&mod.restore){
     try{const data=mod.restore(camp.data);if(!data||data.result)camp=null}catch{camp=null}
   }
   r.saveLabel=camp?.label||null;
   r.restore=!!camp;
 }
 save(r) {
   if(!r||!stories.has(r.game)||!r.data||!r.owner||!['play','end'].includes(r.phase))return;
   if(r.data.result?.winner==='loss'||r.data.mode==='quick'||!this.games[r.game].save)return;
   const game=this.games[r.game];
   try {
     const packed=game.save(r.data);
     if(!packed){
       if(r.data.result?.winner==='both'&&this.vault.load(r.owner,r.game)){
         if(this.vault.store(r.owner,r.game,null,null))this.stats.saves++;
         else this.tell(r,{t:'err',code:'save',text:'未能清除已通关的进度'});
       }
       return
     }
     const label=(typeof game.saveLabel==='function'?game.saveLabel(r.data):'已保存进度')||'上次进度';
     if(this.vault.store(r.owner,r.game,String(label).slice(0,32),packed))this.stats.saves++;
     else this.tell(r,{t:'err',code:'save',text:'存档空间不足，本次进度未保存'});
   } catch {this.stats.errors++;this.tell(r,{t:'err',code:'save',text:'本次进度未能保存'})}
 }
 reset(r) {
   closeRace(r);closeSpectate(r);
   r.phase='lobby';r.created=Date.now();r.paused=false;r.data=null;r.owner='';r.tick=0;
   each(r.p,x=>{x.ready=false;x.raceCopies=null;x.ack=0;x.prev=''});
 }
 leave(peer,explicit=true) {
   const prior=peer.room;
   this.bonds.cancel(peer,'好友已退出');
   const r=peer.room;
   if(prior&&!r)return;
   if(!r){if(explicit)emit(peer,{t:'left'});return}
   this.save(r);
   closeFollow(r);clearArrival(r);
   closeCinema(r);
   closeSpectate(r);
   closeCall(r,'left');closeVideo(r);closeRace(r);
   clearKeys(r);
   r.p[peer.seat]=null;delete r.fixedHost;delete r.autoBondRoom;peer.room=null;peer.ready=false;peer.hidden=false;peer.goneAt=0;
   if(explicit)emit(peer,{t:'left'});
   if(r.p.every(x=>!x)){this.rooms.delete(r.code);return}
   if(!r.p[r.host])r.host=1-r.host;
   this.reset(r);r.tally=[0,0];this.prepareSave(r);this.info(r);
 }
 attach(r,peer,i,autoVideo=false) {
   peer.room=r;peer.seat=i;peer.raceCopies=null;peer.ack=0;peer.prev='';peer.goneAt=0;peer.hidden=false;
   peer.autoVideo=!!(autoVideo&&peer.follow&&peer.call);
   r.p[i]=peer;r.diagPair=null;
 }
 connection(r) {
   if(!r.p.every(markOnline)){closeFollow(r);clearArrival(r);closeSpectate(r);closeCall(r,'offline')}
   if(r.phase==='play'||r.phase==='count'){
     const paused=!r.p.every(markOnline);
     if(paused&&!r.paused&&r.phase==='count')r.delay=Math.max(200,r.begin-Date.now());
     if(!paused&&r.paused&&r.phase==='count')r.begin=Date.now()+(r.delay||500);
     if(paused&&!r.paused)clearKeys(r);
     r.paused=paused;
   }
   this.info(r);
 }
 start(r,now) {
   const mod=this.games[r.game],owner=r.p[r.host].key;
   const prev=stories.has(r.game)&&r.restore?this.vault.load(owner,r.game):null;
   let s;
   try{s=prev&&mod.restore?.(prev.data)}catch{}
   if(r.restore&&(!s||s.result)){
     this.reset(r);this.prepareSave(r);this.info(r);this.tell(r,{t:'err',code:'save',text:'这份进度暂时无法继续，请重新选择'});return
   }
   // Room slots are always the two people. CPU cars live only in the race.
   const fourCars=r.game==='drift'&&r.p.every(p=>p?.drift4);
   if(!s||s.result){
     const seed=randomInt(0x100000000);
     s=fourCars?mod.create(seed,4,r.p.every(p=>p.gates)):mod.create(seed,flash.has(r.game)?r.host:undefined)
   }
   if(r.game==='blade')r.fixedHost=r.host;
   r.owner=owner;r.data=s;r.tick=0;r.round++;r.phase='count';r.paused=false;r.begin=now+this.countdown;
   r.created=now;r.emote=0;
   each(r.p,x=>{x.raceCopies=null;x.ack=0;x.prev='';x.lastSnap=0});
   this.stats.started++;
   this.info(r,now);this.snapshot(r,true);
 }
 snapshot(r,force=false,only=null) {
   const game=this.games[r.game];
   each(r.p,(p,i)=>{
     if(only&&p!==only||!markOnline(p)||!r.data)return;
     let pose;
     const pending=p.ws.bufferedAmount;
     const compact=p.raceWire&&r.game==='drift'&&!force&&r.data.phase==='race';
     const flow=compact&&p.raceReserve?raceQueue(p,r,pending):null;
     const hot=p.raceReserve&&r.game==='drift'&&reservePose(r,p,()=>pose??=game.view(r.data,i),flow);
     // Interleave short TCP anchors even during good UDP. An ACK change, a
     // forced baseline or missing feedback immediately restores full service.
     if(hot&&compact&&p.lastAck===p.ack&&r.tick-p.lastSnap<2){
       if(flow)flow.udpTrim++;
       return
     }
     if(!force&&pending>16000){if(flow)flow.blocked++;return}
     if(compact){
       // Avoid queueing stale poses on a slow connection, but don't starve
       // the driver when a nonzero queue persists. The release ACK for a
       // short tap can precede the server resetting the steering angle.
       // Ship the newest pose periodically, with priority for a new ACK.
       if(pending>768&&p.lastAck===p.ack){
         const interval=pending>8192?12:pending>4096?8:5;
         if(r.tick-p.lastSnap<interval){if(flow)flow.limited++;return}
       }
     }else if(!force&&fast.has(r.game)&&r.tick%2&&pending>4096)return;
     const sample=pose??game.view(r.data,i);
     if(compact){
       const packet=encodeRace(sample,p.stream,r.round,r.tick,p.ack);
       if(packet){
         p.lastSnap=r.tick;p.lastAck=p.ack;
         p.ws.send(packet,{binary:true,compress:false});
         this.stats.snapshots++;
         return
       }
     }
     const view=JSON.stringify(sample);
     if(!force&&p.prev===view&&p.lastAck===p.ack&&r.tick-p.lastSnap<30)return;
     if(!view||view.length>60000)throw Error('snapshot dimensions');
     p.prev=view;p.lastSnap=r.tick;p.lastAck=p.ack;
     const frame=p.stream?p.stream.write(view,r.round,r.tick,p.ack,force):standardFrame(view,r.round,r.tick,p.ack);
     p.ws.send(frame);
     this.stats.snapshots++;
   });
 }
 finish(r) {
   this.stats.ended++;r.phase='end';r.paused=false;r.created=Date.now();
   const w=r.data.result.winner;
   if(w==='both'){r.tally[0]++;r.tally[1]++} else if(w===0||w===1)r.tally[w]++;
   each(r.p,x=>x.ready=false);
   this.save(r);this.prepareSave(r);this.snapshot(r,true);this.info(r);
 }
 // Only small slot summaries can be sent by the phone. Cloud saves are
 // looked up using the authenticated key and never returned as opaque blobs.
 memberSaves(p,slots){
   const names={blade:'双刃战士',ice:'坏蛋冰淇淋',box:'僵尸危机 3',drift:'漂移竞速',air:'飞机大战',papa:'老爹汉堡店历险记',slime:'史莱姆实验室',rabbit:'兔子过河'};
   const rows=[];
   for(const [id,game] of Object.entries(names)){
     const slot=slots?.[id];
     if(Number.isInteger(slot?.count)&&slot.count>0&&slot.count<=(id==='papa'?3:1)&&
        Number.isInteger(slot.size)&&slot.size>0&&slot.size<100000000){
       rows.push({game,label:'本机 · '+slot.count+' 个存档 · '+(slot.size<1024?slot.size+' 字符':(slot.size/1024).toFixed(1)+' K 字符')})
     }
     const cloud=this.vault.load(p.key,id);
     if(cloud)rows.push({game,label:'云端 · '+(cloud.label||'已存档'),at:cloud.at})
   }
   return rows
 }
 notifyUser(id,one){
   if(!this.members||!id)return;
   const grants=this.members.pending(id);
   for(const p of one?[one]:this.clients)if(p.member===id&&p.installed&&!p.revoked&&p.ws?.readyState===1){
     emit(p,{t:'member',ok:true,grants})
   }
 }
 enroll(p,m){
   let result;
   try{result=this.members.auth(m)}catch{
     // A transient storage failure must not revoke prior offline authorization.
     p.revoked=true;p.ws.close(1013);return false
   }
   if(!result){p.revoked=true;emit(p,{t:'denied'});p.ws.close(4403);return false}
   this.refreshBindings?.();this.bonds.check();
   for(const prev of this.clients){
     if(prev.member!==result.id||prev.authorized())continue;
     prev.revoked=true;
     if(prev.room)this.leave(prev,true);
     emit(prev,{t:'denied'});prev.ws?.close(4403)
   }
   if(result.recover){
     p.revoked=true;emit(p,{t:'recover',user:result.recover});p.ws.close(1000);return false
   }
   p.member=result.id;p.installed=!!m.device;
   const {key,device}=m;
   p.authorized=()=>this.members.check(key,device)===p.member;
   return true
 }
 message(p,m,now) {
   if(m.t==='hello'){
     if(p.hello)return;
     if(m.v!==2){error(p,'version','请安装智齿组合 1.5.9 或更新版本');return}
     if(typeof m.key!=='string'||!(/^[0-9a-f]{32}$/).test(m.key)){p.ws.close(1008);return}
     if(this.members&&!this.enroll(p,m))return;
     p.key=m.key;p.name=validName(m.name)||'旅行者';p.avatar=num(m.avatar,19)?m.avatar:0;
     p.watch=m.watch===1;p.flash=m.flash===1;p.call=m.call===1;p.cinema=m.cinema===1;p.xt=p.cinema&&m.xt===1;p.hg=p.cinema&&m.hg===1;p.browse=p.cinema&&m.browse===1;p.avc=p.browse&&m.avc===1;
     p.tree=p.cinema&&m.tree===1;p.follow=m.follow===1;
     p.drift4=m.drift4===1;
     p.gates=p.drift4&&m.gates===1;
     p.chime=p.tree&&m.chime===1;
     p.musicView=p.follow&&Number.isSafeInteger(m.build)&&m.build>=165;
     p.spectate=m.spectate===1;p.sand=p.spectate&&m.sand===1;p.rabbit=p.spectate&&m.rabbit===1;p.fastVideo=m.fastVideo===1;p.rtc60=p.call&&m.rtc60===1;
     p.stream=m.delta===1?new SnapWriter():null;
     p.raceWire=!!p.stream&&p.drift4&&m.raceWire===1;
     p.raceReserve=p.raceWire&&m.raceReserve===1;
     p.raceUdp=!!p.raceBind&&p.raceReserve&&m.raceUdp===1;
     this.bonds.hello(p,m);
     p.hello=true;emit(p,{t:'hello',v:2,...(p.bondCap?{bond:1}:{}),returnLobby:1,delta:p.stream?1:0,...(this.diag?{perf:1,perfBT:1,perfLevels:1,perfRTC:1,...(p.raceWire?{perfRace:1}:{}),...(p.raceReserve?{perfReserve:1}:{}),...(p.raceUdp?{perfUdp:1}:{})}:{})});
     if(p.installed)this.notifyUser(p.member,p);
     this.sendChime(p);
     return;
   }
   if(!p.hello)return;
   if(m.t==='bond'){
     if(m.op==='ready'&&m.on===true&&!p.room&&!raceCompatible(this.bonds.find(p)?.room,p))return;
     this.bonds.handle(p,m,now);return
   }
   if(this.members&&p.installed){
     if(m.t==='claim'){
       if(this.members.claim(p.member,m.id))this.notifyUser(p.member,p);
       return
     }
     if(m.t==='inventory'){
       if(!p.inventoryAt||now-p.inventoryAt>=200){
         p.inventoryAt=now;
         if(this.members.inventory(p.member,m)){
           if(m.slots&&typeof m.slots==='object'&&!Array.isArray(m.slots)){
             p.bladeSave ||= !!(m.slots.blade||m.slots.blade2);
             if(p.bladeSave&&p.room?.game==='blade'&&p.room.host===p.seat)p.room.fixedHost=p.seat
           }
           this.members.touch(p.member,this.memberSaves(p,m.slots))
         }
       }
       return
     }
   }
   if(m.t==='ping'){if(Number.isFinite(m.time))emit(p,{t:'pong',time:m.time,server:Date.now()});return}
   if(m.t==='leave'){this.leave(p);return}
   const r=p.room;
   // Leaving the activity is not leaving the pair. Keep the same seats,
   // call and consent. A late or duplicate exit must not reset the next
   // round or clear either player's readiness in an existing lobby.
   if(m.t==='returnLobby'){
     if(!r||r.p[p.seat]!==p||!markOnline(p)||r.code!==m.code||r.round!==m.round||
        !['count','play','end'].includes(r.phase))return;
     if(r.phase==='play')this.save(r);
     clearKeys(r);
     this.reset(r);this.prepareSave(r);this.info(r);
     return
   }
   // Refresh a waiting room without starting a shared session or
   // sending the other seat any information about the host's screen.
   if(m.t==='keepRoom'){
     if(r?.phase==='lobby'&&markOnline(p)&&!r.cinema&&!r.spectate&&
       (p.spectate||p.cinema&&r.p[r.host]===p))r.created=now;
     return
   }
   if(r?.spectate&&['choose','mode','ready','again'].includes(m.t)){
     error(p,'spectate','请先结束观战再切换游戏或准备');return
   }
   if(r?.cinema&&['choose','mode','ready','again'].includes(m.t)){
     error(p,'cinema','请先结束观影再切换游戏或准备');return
   }
   if(m.t==='create'||m.t==='choose'){
     // Older v1 clients still list retired games. Reject before resetting any
     // readiness, scores, campaign, or call belonging to the current room.
     if(!available(this.games,m.game)){
       error(p,'game','这款游戏已下架，请更新智齿组合并选择其他游戏');return
     }
     if(extra(m.game)&&(!p.spectate||r?.p.some(x=>x&&!x.spectate))){
       error(p,'game','请更新应用并开启游戏功能');return
     }
     if(m.game==='rabbit'&&(!p.rabbit||r?.p.some(x=>x&&!x.rabbit))){
       error(p,'game','请双方更新智齿组合后再选择兔子过河');return
     }
     if(m.game==='sand'&&(!p.sand||r?.p.some(x=>x&&!x.sand))){
       error(p,'game','请双方更新智齿组合后再选择沙桶消消乐');return
     }
     if(flash.has(m.game)&&(!p.flash||r?.p.some(x=>x&&!x.flash))){
       error(p,'game','这款游戏需要双方更新智齿组合至 1.3.0');return
     }
   }
   if(!r){
     if(m.t==='create'){
       if(this.rooms.size>=this.limit){error(p,'busy','房间暂时已满，请稍后再试');return}
       for(const other of this.rooms.values())if(other.p.some(x=>x?.key===p.key)){error(p,'occupied','已有房间，请先返回原来的对局');return}
       let code;do code=String(randomInt(100000,1000000));while(this.rooms.has(code));
       const room={code,p:[null,null],host:0,game:m.game,round:0,tally:[0,0],created:now};
       this.rooms.set(code,room);this.roomOpened?.();this.attach(room,p,0,!m.resume&&m.autoVideo===1);this.reset(room);this.prepareSave(room);this.info(room);
     }else if(m.t==='join'){
       const room=typeof m.code==='string'&&this.rooms.get(m.code);
       if(!room){error(p,'missing','房间不存在或已结束');return}
       if(extra(room.game)&&!p.spectate){error(p,'game','请更新应用再加入这个房间');return}
       if(room.game==='rabbit'&&!p.rabbit){error(p,'game','请更新智齿组合后再加入兔子过河房间');return}
       if(room.game==='sand'&&!p.sand){error(p,'game','请更新智齿组合后再加入沙桶消消乐房间');return}
       if(flash.has(room.game)&&!p.flash){error(p,'game','请更新应用再加入房间');return}
       const slot=room.p.findIndex(x=>x?.key===p.key);
       if(room.bondId&&(!m.resume||!this.bonds.canResume(room,p,slot))){
         error(p,'missing','房间不存在或已结束');return
       }
       if(slot>=0){
         // Don't replace a compatible player or interrupt their call on an old-client retry.
         if(!raceCompatible(room,p))return;
         closeFollow(room);clearArrival(room);
         closeCinema(room);
         closeSpectate(room);
         closeCall(room,'replaced');
         clearKeys(room);
         const old=room.p[slot];old.room=null;
         if(old.ws){old.ws.close(4009,'replaced')}
         p.ready=old.ready;
         this.attach(room,p,slot);this.stats.reconnects++;
         this.connection(room);if(room.data)this.snapshot(room,true);
       }else if(m.resume){error(p,'expired','重连时间已过，请重新加入');return}
       else if(room.p.every(Boolean)||room.phase!=='lobby'){error(p,'full','这个房间已经有两个人了');return}
       else{
         for(const other of this.rooms.values())if(other.p.some(x=>x?.key===p.key)){error(p,'occupied','已在其他房间中');return}
         this.attach(room,p,room.p.indexOf(null),m.autoVideo===1);p.ready=false;this.info(room);
       }
     }
     return;
   }
   if(m.t==='sync'&&p.stream&&r.data&&now-(p.resync||0)>500){
     p.resync=now;this.snapshot(r,true,p);return
   }
   if(m.t==='hide'){
     p.hidden=m.on===true;p.goneAt=p.hidden?now:0;
     if(p.hidden)this.bonds.pause(p,now);
     this.connection(r);
     if(!p.hidden)this.bonds.check(now);
     if(!p.hidden&&r.data)this.snapshot(r,true);
     else if(p.hidden)this.save(r);
     return;
   }
   if(m.t==='emote'&&num(m.id,7)&&now-(p.emoted||0)>1100){p.emoted=now;this.tell(r,{t:'emote',seat:p.seat,id:m.id});return}
   if(r.phase==='play'&&!r.paused&&m.t==='i'&&m.round===r.round&&num(m.q,1e9)&&m.q>p.ack&&m.a!=null){
     if(flash.has(r.game)){
       if(!r.p.every(markOnline))return;
       if(m.a.sync===1){
         p.ack=m.q;
         if(p.seat!==r.host&&now-(p.refreshAt||0)>=250){
           p.refreshAt=now;emit(r.p[r.host],{t:'refresh',round:r.round})
         }
         return
       }
       if(!num(m.a.k,511))return;
       // Do not coalesce a press and release into a single snapshot.
       if(p.seat!==r.host)emit(r.p[r.host],{t:'pad',round:r.round,k:m.a.k,...(m.a.paint===1?{q:m.q}:{}),...(m.a.slow===1?{slow:1}:{})});
     }
     p.ack=m.q;
     this.stats.input++;
     this.games[r.game].input(r.data,p.seat,m.a);
     if(r.data.result)this.finish(r);
     else if(!fast.has(r.game)&&now-(r.immediate||0)>18){r.immediate=now;this.snapshot(r)}
     return;
   }
   if(r.phase==='play'||r.phase==='count')return;
   if(m.t==='choose'){
     if(r.game!==m.game)r.tally=[0,0];
     this.reset(r);r.game=m.game;this.prepareSave(r);this.info(r);
   } else if(m.t==='mode'&&r.phase==='lobby'&&p.seat===r.host&&r.saveLabel){
     r.restore=!!m.restore;each(r.p,x=>x.ready=false);this.info(r);
   } else if(m.t==='ready'||m.t==='again'){
     if(single.has(r.game)){error(p,'game','这款游戏由一人游玩，可邀请好友观战');return}
     p.ready=m.t==='again'?m.on!==false:m.on===true;
     r.created=now;
     if(r.p.every(x=>x?.ready&&markOnline(x)))this.start(r,now);
     else this.info(r);
   }
 }
 // The extra slot only advances high-rate games. When a scheduler wake-up
 // covers several slots, serialize just the last state each seat can use.
 tick(now=Date.now(),extra=false,remaining=0){
   for(const r of this.rooms.values()){
     if(r.paused||extra&&!fast.has(r.game))continue;
     try{
       if(!extra&&r.call?.notifySeat!=null&&deliverFallback(r))syncVideo(r,now);
       if(!extra&&r.spectate?.active)sendPause(r,r.spectate,now);
       if(r.phase==='count'&&now>=r.begin){r.phase='play';this.info(r,now);this.snapshot(r,true)}
       if(r.phase!=='play')continue;
       const game=this.games[r.game],hz=fast.has(r.game)?60:30;
       r.tick++;
       game.step(r.data,1/hz);
       if(r.data.result)this.finish(r);
       else if(!flash.has(r.game)&&r.tick>=hz*matchSeconds(r)){
         r.data.result={winner:game.coop?'loss':'draw',score:[0,0],text:'本局时间已到'};this.finish(r);
       }else{
         if(fast.has(r.game)){
           if(!remaining)this.snapshot(r);
         }else if(r.tick%2===0)this.snapshot(r);
         if(stories.has(r.game)&&r.tick%450===0)this.save(r);
       }
     }catch(e){this.failure(r,e)}
   }
 }
 reap(now=Date.now()){
   this.gifts.reap(now);this.bonds.check(now);
   if(this.diag&&now>=this.diag.next)this.diag.cleanup(now);
   for(const r of this.rooms.values()){
     if(r.call&&!r.call.active&&now>=r.call.expires)closeCall(r,'timeout');
     if(r.cinema)checkBrowse(r,now);
     syncVideo(r,now);syncRace(r,now);
     if(r.cinema&&!r.cinema.active&&now>=r.cinema.expires)closeCinema(r);
     if(r.spectate&&!r.spectate.active&&now>=r.spectate.expires)closeSpectate(r);
     each(r.p,p=>{
       if(p.goneAt&&now-p.goneAt>this.grace)this.leave(p,!!p.ws);
       else if(!r.call&&!r.cinema&&!r.spectate&&!r.follow&&(r.phase==='lobby'||r.phase==='end')&&now-r.created>45*60*1000){error(p,'expired','房间已超时，请重新创建');this.leave(p)}
     });
   }
   for(const p of this.clients){
      const watching=p.watch&&!p.hidden&&['play','count'].includes(p.room?.phase);
      const heard=Math.max(p.last,p.room?.call?.voiceAt?.[p.seat]||0);
      if(now-heard>(watching?6900:p.hello?36000:8000))p.ws?.terminate();
   }
 }
 shutdown(){this.racePool?.close();for(const r of this.rooms.values()){closeRace(r);closeFollow(r);closeCinema(r);closeSpectate(r);closeCall(r,'shutdown');closeVideo(r);this.save(r)}for(const p of this.clients)p.ws?.close(1012)}
}
