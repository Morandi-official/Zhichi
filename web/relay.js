import {RaceReserve,deliverRace,eligibleRace} from './games/drift/reserve.js';
import {SnapReader} from './wire.js';
import {racePacket,decodeRace} from './games/drift/packet.js';
import {VideoLane,pictureKind} from './video-lane.js';
// A warm control connection stays independent of picture traffic. No device
// keys in URLs or any remote loading of code, art or audio.
const endpoint=typeof __PLAY_HOST__!=='undefined'?__PLAY_HOST__:'ws://127.0.0.1:4316/v1/play';
const t=()=>performance.now();
const flash=new Set(['blade','ice','box']);
export class Link {
 constructor(profile,events){
   this.profile=profile;this.ev=events;this.life='idle';this.ping=null;this.ws=null;this.tries=0;
   this.match=false;this.history=[];this.blocked=false;this.hidden=false;this.hello=false;
   this.lanes={};this.resetMedia();
   this.timer=setInterval(()=>this.heartbeat(),500);
   window.addEventListener('online',()=>this.connect(true));
   window.addEventListener('offline',()=>{this.closeVideo();this.ws?.close(1000,'offline');this.status('offline')});
 }
 // Watch both participants during any game, including games without calls.
 // Browser bufferedAmount does not include queues inside the phone's modem.
 get measuring(){return !!(this.ev.broadcast?.()||this.match&&(this.ev.gameStream?.()))}
 get pressured(){return this.measuring&&(t()<this.trimUntil||!!this.lanes?.G?.busy)}
 resetMedia(){this.trimUntil=0;this.rising=false;this.floor=Infinity}
 observe(sample){
   if(!this.measuring){this.resetMedia();return}
   // Retain a recent low-water mark beyond the seven-sample median.
   // Age it out gradually as the mobile route changes.
   this.floor=Math.min(this.floor+1.5,sample,...this.history);
   const extra=sample-this.floor;
   // A delayed control ping can be one long JS task. When a separate
   // game lane is healthy, require a second high reading before cutting
   // picture quality. A real backlog or major spike still acts immediately.
   const game=this.lanes?.G;
   const isolated=this.match&&game?.live&&!game.busy&&!(game.pending>24000)&&
     (this.ws?.bufferedAmount||0)<8192;
   if(extra>(isolated?180:85)||(extra>40&&this.rising))this.trimUntil=t()+8000;
   this.rising=extra>40
 }
 status(life){this.life=life;this.ev.signal(life,this.ping)}
 connect(force=false){
   if(this.hidden||this.blocked||this.retired)return;
   if(this.ws&&this.ws.readyState<2)return;
   if(!force&&this.next>t())return;
   this.closeVideo();this.iceServers=[];this.hello=false;this.status('connecting');
   let sock,denied=false;
   try{sock=new WebSocket(endpoint)}catch{this.retry();return}
   const reader=new SnapReader();
   sock.binaryType='arraybuffer';this.ws=sock;this.last=this.beat=t();this.grace=0;this.tries++;this.next=0;
   sock.onopen=()=>{
     if(sock!==this.ws)return;
     this.last=t();
     const {name,key,avatar}=this.profile;
     this.send('hello',{v:2,...this.ev.authorize?.(),key,name,avatar,delta:1,watch:1,flash:1,call:1,cinema:1,xt:1,hg:1,tree:1,follow:1,bond:1,browse:1,avc:1,spectate:1,sand:1,rabbit:1,fastVideo:1,rtc60:1,drift4:1,gates:1,raceWire:1,raceReserve:1,...(typeof globalThis.RTCPeerConnection==="function"?{raceUdp:1}:{}),chime:1});
   };
   sock.onmessage=e=>{
     if(sock!==this.ws)return;
     this.last=t();this.grace=0;
     this.serviceControl(this.last);
     if(e.data instanceof ArrayBuffer){
       if(this.scope?.game==='drift'&&racePacket(e.data)){
         const m=decodeRace(e.data,reader,()=>this.send('sync'));
         if(m)deliverRace(this,m)
       }else this.ev.media?.(e.data);
       return
     }
     const m=reader.read(JSON.parse(e.data),()=>this.send('sync'));
     if(!m)return;
     if(m.t==='snap'&&this.scope?.game==='drift'){deliverRace(this,m);return}
     if(m.t==='raceLane'){
       if(eligibleRace(this,m)&&typeof m.ticket==='string'&&/^R[a-f0-9]{48}$/.test(m.ticket)){
         this.reserve?.close();
         try{this.reserve=new RaceReserve(this,m,new URL(endpoint).hostname)}catch{}
       }
       return
     }
     if(m.t==='iceConfig'){
       if(this.hello&&Array.isArray(m.servers)&&m.servers.length<=2)this.iceServers=m.servers;
       return
     }
     if(m.t==='videoLane'){
       if(this.hello&&!this.hidden&&typeof m.ticket==='string'&&/^[GC][a-f0-9]{48}$/.test(m.ticket)&&this.eligible(m)){
         const k=m.ticket[0];this.lanes[k]?.close();
         try{this.lanes[k]=new VideoLane(this,m.ticket)}catch{}
       }
       return
     }
     if(m.t==='pong'){
       const sample=t()-m.time;
       this.ev.clock?.(m.time,t(),m.server);
       this.observe(sample);
       this.ev.raceTiming?.()?.probe(sample);
       this.history.push(sample);if(this.history.length>7)this.history.shift();
       this.ping=Math.round([...this.history].sort((a,b)=>a-b)[this.history.length>>1]);
       this.status('online');return;
     }
     if(m.t==='denied')denied=true;
     if(m.t==='hello'){
       this.hello=true;this.tries=0;this.status('online');this.probe();
     }
     if(m.t==='room'){
       this.roomScope(m);
       this.match=m.phase==='play'||m.phase==='count';
       if(!this.match){this.bootGrace=0;if(!this.measuring)this.resetMedia()}
       else if(!this.bootGrace&&['blade','ice','box','papa','slime','sand','rabbit'].includes(m.game)){
         // A cold WebView can briefly queue socket events during WASM
         // initialization. Allow one short startup window before timing out.
         this.bootGrace=t()+20000
       }
     }
     if(m.t==='left'||m.t==='replace'){this.closeVideo();this.match=false;this.bootGrace=0;this.resetMedia()}
     if(m.t==='call'||m.t==='spectate'||m.t==='cinema'||m.t==='follow')this.lifecycle(m.t,m);
     this.ev.frame(m);
   };
   sock.onerror=()=>{};
   sock.onclose=e=>{
     if(sock!==this.ws)return;
     this.ws=null;
     if(e.code===4403){this.blocked=true;if(!denied)this.ev.frame({t:'denied'})}
     if(e.code===4009){this.blocked=true;this.ev.frame({t:'replace'})}
     this.retry(e.code!==1000)
   };
 }
 retry(interrupted=false){
   // A real transport loss during play gets one immediate reconnect. Never
   // shorten the heartbeat cutoff, replace a healthy socket or loop offline.
   const at=t(),quick=interrupted&&this.hello&&this.match&&!this.blocked&&!this.hidden&&
     !this.retired&&this.scope?.game==='drift'&&this.scope.phase==='play'&&
     globalThis.navigator?.onLine!==false&&at-(this.raceRetry??-Infinity)>10000;
   this.closeVideo();this.iceServers=[];this.hello=false;
   this.next=t()+Math.min(9340,420*2**Math.min(this.tries,5))+Math.random()*180;
   this.ping=null;this.history=[];this.resetMedia();
   this.status('offline')
   if(quick){
     this.raceRetry=at;
     queueMicrotask(()=>{if(!this.ws)this.connect(true)})
   }
 }
 // Once the account changes, neither heartbeat nor foreground events may
 // authenticate the provisional profile while the new document loads.
 retireProfile(){
   this.retired=true;clearInterval(this.timer);
   const s=this.ws;this.ws=null;this.hello=false;this.closeVideo();
   s?.close(1000,'profile')
 }
 reconnect(){
   if(this.retired)return;
   this.blocked=false;
   const s=this.ws;this.ws=null;s?.close(1000,'reconnect');
   this.tries=0;this.connect(true)
 }
 // Chromium may deliver frames or socket events but starve ordinary
 // intervals for seconds. Both paths can service a missed ping, without
 // duplicating normal traffic or pretending to have received a response.
 get pairedMedia(){return !!(this.cinemaActive||this.callReady||this.watchStarted||this.followId)}
 serviceControl(now=t()){
   if(!(this.match||this.pairedMedia)||!this.hello||this.hidden||now-this.beat<=1400)return false;
   if(now-this.pingAt>1700)this.probe();
   return true
 }
 probe(){this.pingAt=t();this.send('ping',{time:this.pingAt})}
 heartbeat(){
   if(this.hidden||this.blocked)return;
   if(!this.ws||this.ws.readyState>=2){this.connect();return}
   this.lanes.C?.check();this.lanes.G?.check();
   const now=t(),late=now-this.beat>1400;
   // Shared media use the lobby clock (pings up to 3.57 s apart). A
   // first-frame stall can put an already queued pong behind this tick.
   const freshBeforeDelay=this.match?this.beat-this.last<=1000:
     this.pairedMedia&&this.beat-this.last<=3600;
   this.beat=now;
   const timeout=this.hello&&this.match?(now<this.bootGrace?6500:4100):9400;
   if(now-this.last>timeout){
     // A delayed timer can run before queued socket events, especially on
     // a busy game thread. A connection healthy at the previous tick gets
     // the same single probe. Timely ticks still enforce the normal cutoff.
     if(late&&!this.grace&&this.hello&&(freshBeforeDelay||now-this.last<timeout+1600)){
       this.grace=now+800;this.probe();return
     }
     if(now<this.grace)return;
     const s=this.ws;this.ws=null;s.close(1000,'heartbeat');this.retry(true);return;
   }
   if(this.switchPending&&this.callReady&&this.ws.bufferedAmount<=196608)
     this.send('call',{op:'fallback',id:this.callId,data:{}});
   if(this.pausePending&&this.watchStarted&&this.watchOwner&&this.ws.bufferedAmount<=196608)
     this.send('spectate',{op:'pause',sid:this.watchId,on:this.watchPaused});
   if(this.hello&&t()-this.pingAt>(this.measuring?430:this.history.length<3?780:this.match?1720:3570))this.probe();
 }
 openBrowse(){return new WebSocket(endpoint.replace(/play$/,'browse'))}
 // Each picture transport can outlive its control event. Revoke it
 // synchronously, before dispatching to a new decoder. In particular,
 // round 1 in a new room has the same binary prefix as the old round 1.
 closeGame(){
   this.reserve?.close();this.raceTick=this.raceAck=undefined;
   this.lanes?.G?.close();this.watchId=null;this.watchReady=false;
   this.watchOwner=this.watchStarted=this.watchPaused=this.pausePending=false;
   this.padHeld=false;this.padSeq=0
 }
 closeCall(){
   this.lanes?.C?.close();this.callId=null;
   this.callReady=this.cameraOff=this.switchPending=false
 }
 closeVideo(){
   this.closeCall();this.closeGame();this.scope=null;this.cinemaId=this.followId=null;this.cinemaActive=false
 }
 roomScope({code,round,game,seat,host,phase,paused,players}){
   const prev=this.scope,paired=!!players?.every(p=>p?.online);
   if(!paired||prev&&(prev.code!==code||prev.seat!==seat||prev.host!==host))this.closeVideo();
   else if(paused||phase==='end'||prev&&(prev.game!==game||prev.round!==round||
           (prev.phase==='lobby')!==(phase==='lobby')))this.closeGame();
   this.scope={code,round,game,seat,host,phase,paired,paused}
 }
 lifecycle(kind,{op,id,sid,seat,data},local=false){
   if(kind==='call'){
     if(op==='invite'&&!this.callId)this.callId=id;
     if(!id||id!==this.callId)return;
     if(local&&typeof data?.video==='boolean'&&
        (op==='invite'||op==='accept'||op==='mode'))this.cameraOff=!data.video;
     if(op==='accept')this.callReady=true;
     if(op==='fallback')this.switchPending=false;
     if(op==='end'||op==='decline')this.closeCall()
   }else if(kind==='spectate'){
     // The hub sends the invitation (including the sid) to both seats.
     // A ticket may arrive just before or after start.
     if(op==='invite'&&sid&&!local){
       if(this.watchId!==sid)this.closeGame();
       this.watchId=sid;this.watchReady=this.watchOwner=seat===this.scope?.seat
     }
     if(op==='accept'&&local&&sid===this.watchId)this.watchReady=true;
     if(op==='start'&&!local&&sid===this.watchId&&this.watchReady)this.watchStarted=true;
     if(op==='end'&&sid&&this.watchId===sid)this.closeGame()
   }else if(kind==='cinema'){
     if(op==='invite'&&sid){this.cinemaId=sid;this.cinemaActive=false}
     if(!sid||this.cinemaId!==sid)return;
     if(op==='start'&&!local)this.cinemaActive=true;
     if(op==='end'){this.cinemaId=null;this.cinemaActive=false}
   }else if(kind==='follow'&&sid){
     if(op==='start'&&!local)this.followId=sid;
     if(op==='end'&&this.followId===sid)this.followId=null
   }
 }
 eligible(m){
   const r=this.scope;
   if(!r?.paired||m.code!==undefined&&m.code!==r.code)return false;
   if(m.ticket[0]==='C')return this.callReady&&(m.id===undefined||m.id===this.callId);
   if(r.phase==='lobby')return this.watchReady&&!!this.watchId&&m.round===undefined&&
     (m.sid===undefined||m.sid===this.watchId);
   return !r.paused&&flash.has(r.game)&&(r.phase==='play'||r.phase==='count')&&
     m.sid===undefined&&(m.round===undefined||m.round===r.round)
 }
 mediaPending(kind){
   const l=this.lanes?.[kind];
   return l?.live?l.pending:this.ws?.bufferedAmount??Infinity
 }
 media(bytes){
   const s=this.ws;
   if(this.hidden||!this.hello||!this.scope?.paired)return false;
   const kind=pictureKind(bytes);
   if(bytes[0]===67&&(!this.callReady||this.cameraOff&&kind==='C'))return false;
   if(bytes[0]===70){
     const live=this.scope.phase==='lobby';
     if(live?(!this.watchOwner||!this.watchStarted||this.watchPaused):
        (this.scope.phase!=='play'||this.scope.paused))return false;
     if(bytes[2]*256+bytes[3]!==((live?this.watchId:this.scope.round)&65535))return false
   }
   const lane=this.lanes?.[kind];
   if(lane?.live)return lane.send(bytes);
   // An occasional legacy JPEG must not suppress a microphone packet.
   const limit=bytes[0]===67?(bytes[1]===2||bytes[1]===5?220*1024:124*1024):49000;
   if(s?.readyState!==1||s.bufferedAmount>=limit)return false;
   s.send(bytes);return true
 }
 send(t,data={}){
   const s=this.ws;
   if(s?.readyState!==1)return false;
   const r=this.scope;
   // Revoke the local camera even if its status notice cannot be sent.
   if(t==='call'&&data.op==='mode'&&data.id===this.callId&&data.data?.video===false)this.cameraOff=true;
   // Never send a stale pause/resume pair after congestion. The latest
   // explicit setting belongs only to this already active broadcast.
   // This neither starts capture nor accepts an invitation.
   if(t==='spectate'&&data.op==='pause'&&data.t===undefined&&typeof data.on==='boolean'&&
      this.watchOwner&&this.watchStarted&&this.watchId===data.sid){
     this.watchPaused=data.on;
     this.pausePending=s.bufferedAmount>196608
   }
   const pad=t==='i'&&r?.paired&&r.phase==='play'&&!r.paused&&flash.has(r.game)&&
     r.seat!==r.host&&data.round===r.round&&Number.isInteger(data.q)&&
     data.q>this.padSeq&&data.q<=1e9&&Number.isInteger(data.a?.k)&&
     data.a.k>=0&&data.a.k<512&&data.a.sync===undefined;
   let packet;
   if(s.bufferedAmount>196608){
     // Remember only an already accepted call's one-way switch. Never
     // queue a message, media, input or a camera activation for retry.
     if(t==='call'&&data.op==='fallback'&&data.id===this.callId&&this.callReady&&
        data.t===undefined&&!Object.keys(data.data||{}).length)this.switchPending=true;
     // One genuine release may use the existing reserved tail. A held
     // key must have been sent on this round before another can qualify.
     const release=pad&&this.padHeld&&!(data.a.k&255)&&
       performance.now()-(this.releaseAt??-Infinity)>=125&&
       Object.keys(data.a).every(k=>k==='k'||k==='slow'||k==='paint'&&data.a.paint===1)&&
       Object.keys(data).every(k=>k==='round'||k==='q'||k==='a');
     const stop=t==='bond'&&(['stop','revoke','decline'].includes(data?.op)||data?.op==='ready'&&data.on===false)||
       t==='follow'&&data?.op==='end'||t==='leave'||t==='returnLobby'||t==='hide'&&data?.on===true||
       t==='call'&&(data?.op==='end'||data?.op==='decline')||
       (t==='cinema'||t==='spectate')&&data?.op==='end';
     if(!(stop||release)||data?.t!==undefined)return false;
     packet=JSON.stringify({t,...data});
     const n=new TextEncoder().encode(packet).length;
     if(n>(release?128:256))return false;
     if(s.bufferedAmount+n>262144){
       // At the hard limit a matching cancellation must still revoke
       // consent. Retire this control socket and its capture resources.
       // A failed ordinary return to lobby must not tear down a call.
       if(r&&(t==='follow'||t==='leave'||t==='hide'||t==='call'&&this.callId&&this.callId===data.id||
          t==='spectate'&&this.watchId&&this.watchId===data.sid||
          t==='cinema'&&this.cinemaId&&this.cinemaId===data.sid)){
         this.ws=null;this.hello=false;this.closeVideo();s.close(1000,'stop');
         // Let the caller finish disposing tracks and UI before emitting
         // offline, so a synchronous end cannot re-enter the teardown.
         queueMicrotask(()=>{if(!this.ws)this.retry()})
       }
       return false
     }
     if(release)this.releaseAt=performance.now()
   }
   packet??=JSON.stringify({t,...data});
   s.send(packet);
   if(t==='i'&&this.reserve)this.reserve.mirror(data,packet);
   if(t==='returnLobby')this.reserve?.close();
   if(pad){
     const bits=data.a.k&255;
     this.padSeq=data.q;
     this.padHeld=!!(bits&(r.game==='blade'?191:r.game==='box'?127:63))&&
       !(r.game==='ice'&&bits>=129&&bits<=131)
   }else if(t==='leave'||t==='hide'&&data?.on===true)this.closeVideo();
   else if(t==='call'||t==='spectate'||t==='cinema'||t==='follow')this.lifecycle(t,data,true);
   return true
 }
 visibility(hidden,inRoom){
   this.hidden=hidden;
   if(hidden){if(inRoom)this.send('hide',{on:true});this.closeVideo();return}
   if(t()-this.last>8000||!this.ws){this.reconnect();return}
   // A foreground notification is not a shutdown command. If the old
   // transport cannot accept it, rejoin the room without restoring capture.
   if(inRoom&&!this.send('hide',{on:false})){this.reconnect();return}
   this.probe();this.heartbeat()
 }
}
