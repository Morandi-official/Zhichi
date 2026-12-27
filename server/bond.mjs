// A request lives in memory only. Each activation still needs the publisher's
// affirmative response. No camera, microphone, journal rows or account keys
// are shared by this protocol.
import {createHash,randomBytes,randomInt} from 'node:crypto';
const digest=(...s)=>createHash('sha256').update(s.join('/')).digest('hex');
const nonce=()=>randomBytes(16).toString('hex');
const live=p=>!!p&&!p.revoked&&p.ws?.readyState===1;
const awake=p=>live(p)&&!p.hidden&&p.bondReady;
const send=(p,op,m={})=>{if(live(p))p.ws.send(JSON.stringify({t:'bond',op,...m}))};
const fail=(p,text)=>send(p,'error',{text});
const role=(b,p)=>p.bondOwner===b.viewer?'guest':'host';
const emit=(b,p,op,m)=>send(p,op,{id:b.id,role:role(b,p),...m});
// A connected call has its own consent and lifetime. An unanswered invite
// must not be adopted by a different room or turned into an accepted call.
const idle=r=>r.phase==='lobby'&&(!r.call||r.call.active===true)&&!r.cinema&&!r.spectate&&!r.follow&&!r.p.some(p=>p?.ready);

// Flash stores progress on its original publisher, outside the legacy
// room vault. Until that device reports its local slots, protect the host.
function hostLock(r){
 if(r.fixedHost!=null)return r.fixedHost;
 if(r.owner||r.saveLabel||r.restore||r.game==='blade'&&r.p[r.host]?.bladeSave!==false)return r.host
}

export class Bonds{
 constructor(hub,hooks){
   this.hub=hub;this.hooks=hooks;this.byPair=new Map()
 }
 hello(p,m){
   if(!p.installed||!this.hub.members)return;
   p.bondOwner=this.hub.members.authorizedOwner(p.key,m.device);
   p.bondDevice=digest('bond-device-v1',m.device);
   p.bondCap=m.bond===1&&p.follow&&Number.isSafeInteger(m.build)&&m.build>=153;
   if(!p.bondCap){
     const waiting=this.find(p);
     if(waiting&&!waiting.host&&waiting.owner===p.bondOwner)
       this.finish(waiting,'请双方更新智齿组合后再开启跟随')
   }
 }
 // The peer never supplies an owner, a partner id, a room code or a target.
 pair(p){
   if(!p?.bondOwner||p.revoked)return;
   try{if(p.authorized())return this.hub.bondLink?.(p.bondOwner)}catch{}
 }
 find(p){
   if(!p?.bondOwner)return;
   for(const b of this.byPair.values()){
     if((b.viewer===p.bondOwner&&b.guest.bondDevice===p.bondDevice)||
        (b.owner===p.bondOwner&&(!b.host||b.host.bondDevice===p.bondDevice)))return b
   }
 }
 eligible(p){
   for(const client of this.hub.clients)
     if(client!==p&&client.bondOwner===p.bondOwner&&live(client)&&client.bondReady)return false;
   return true
 }
 available(b){
   const a=this.pair(b.guest);
   if(!a||a.pair!==b.pair||a.other!==b.owner)return false;
   if(b.host){
     const h=this.pair(b.host);
     if(!h||h.pair!==b.pair||h.other!==b.viewer)return false
   }
   return true
 }
 handle(p,m,now){
   if(!p.bondCap)return fail(p,'请双方更新智齿组合并使用已授权的设备');
   const b=this.find(p);
   if(m.op==='ready'){
     if(typeof m.on!=='boolean')return;
     if(!m.on){p.bondReady=false;this.pause(p,now);return}
     if(!this.eligible(p))return fail(p,'此设备的另一连接正在使用跟随');
     p.bondReady=true;
     if(typeof m.id==='string'&&(!b||b.id!==m.id)&&/^[0-9a-f]{32}$/.test(m.id))send(p,'end',{id:m.id,text:'上次跟随已结束'});
     if(b){
       const which=role(b,p)==='host'?'host':'guest';
       if(b[which]&&b[which]!==p&&live(b[which]))return fail(p,'原连接尚未结束');
       b[which]=p;
       if(b.room&&!p.room&&!this.restore(b,p))return this.finish(b,'原房间已结束');
       if(b.guest===p&&b.phase!=='active')emit(b,p,b.phase==='paused'?'paused':'waiting');
       this.advance(b,now)
     }
     return
   }
   if(m.op==='watch'){
     if(!awake(p))return fail(p,'请回到前台再开启跟随');
     if(b){
       // Two taps crossing on the wire cannot reverse the pending direction.
       if(b.guest===p&&b.phase==='waiting')emit(b,p,'waiting');
       return
     }
     const link=this.pair(p);
     if(!link)return fail(p,'请先在日常绑定伙伴');
     if(this.byPair.has(link.pair)||!this.eligible(p))return fail(p,'另一设备正在使用跟随');
     if(p.room&&!idle(p.room))return fail(p,'请先结束当前活动或退出房间');
     if(p.room&&hostLock(p.room)===p.seat)return fail(p,'本房间已固定主机，请退出房间后再切换方向');
     p.nextWatch??=0;
     if(p.nextWatch>now)return fail(p,'请稍后再试');
     p.nextWatch=now+1500;
     const q={id:nonce(),pair:link.pair,viewer:p.bondOwner,owner:link.other,guest:p,phase:'waiting'};
     this.byPair.set(link.pair,q);
     emit(q,p,'waiting');
     this.advance(q,now);return
   }
   if(!b||m.id!==b.id){
     if(['stop','revoke'].includes(m.op)&&typeof m.id==='string'&&/^[a-f0-9]{32}$/.test(m.id))
       send(p,'end',{id:m.id,text:'跟随已结束'});
     return
   }
   const host=role(b,p)==='host';
   if(live(host?b.host:b.guest)&&(host?b.host:b.guest)!==p)return;
   // An in-flight refusal may reach us after a dropped socket. Process it
   // before accepting a new ready signal from that same installation.
   if(m.op==='stop'||host&&(m.op==='revoke'||m.op==='decline'&&b.phase==='paused')){
     this.finish(b,'已停止跟随');
     if(p!==b.host&&p!==b.guest)emit(b,p,'end',{text:'已停止跟随'});
     return
   }
   if(!host||p!==b.host||b.phase!=='prompt')return;
   if(m.op==='decline')return this.finish(b,'伙伴暂不共享');
   if(m.op!=='accept')return;
   if(!awake(p)||!awake(b.guest)||!this.available(b)||now>=b.expires)return this.finish(b,'本次邀请已失效');
   this.activate(b,now)
 }
 advance(b,now){
   if(b.expires&&now>=b.expires)return this.finish(b,'跟随已超时');
   if(!this.available(b))return this.finish(b,'绑定已变更');
   if(b.phase==='active'||b.phase==='prompt')return;
   if(!b.host){
     for(const p of this.hub.clients){
       if(p.bondOwner!==b.owner||!live(p))continue;
       if(!p.bondCap)return this.finish(b,'请双方更新智齿组合后再开启跟随');
       if(awake(p)){b.host=p;break}
     }
   }
   const {host,guest}=b;
   if(!awake(host)||!awake(guest))return;
   if(!this.available(b)||!this.eligible(host)||!this.eligible(guest))return this.finish(b,'绑定已变更');
   if(b.room){
     if(b.room!==host.room||b.room!==guest.room)return this.finish(b,'原房间已结束');
     if(b.room.phase!=='lobby')return
   }else if(!this.compatible(host,guest))return this.finish(b,'伙伴正在另一个活动中');
   b.phase='prompt';
   b.expires=Math.min(b.expires||Infinity,now+45000);
   // Only the publisher sees this opaque scope. Unlinking, a new pairing or
   // replacing either installation changes it, including for the same names.
   b.scope=digest('room-follow-v1',b.pair,b.owner,host.bondDevice,b.viewer,guest.bondDevice);
   emit(b,host,'prompt',{scope:b.scope,name:guest.name})
 }
 compatible(h,g){
   if(h.room&&g.room&&h.room!==g.room)return false;
   const r=h.room||g.room;
   if(r){
     const locked=hostLock(r);
     if(!idle(r)||locked!=null&&r.p[locked]!==h||r.p.some(x=>x&&x!==g&&x!==h))return false;
     if(r.call&&(h.room!==r||g.room!==r||r.p[h.seat]!==h||r.p[g.seat]!==g))return false
   }
   for(const other of this.hub.rooms.values())
     if(other!==r&&other.p.some(x=>x&&(x.key===g.key||x.key===h.key)))return false;
   return true
 }
 activate(b,now){
   const hub=this.hub,{host,guest}=b;
   let r=b.room;
   if(!r){
     if(!this.compatible(host,guest))return this.finish(b,'房间状态已变更');
     r=host.room||guest.room;
     if(!r){
       if(hub.rooms.size>=hub.limit)return this.finish(b,'房间暂时已满');
       const game=['blade','drift','air'].find(id=>hub.games[id]&&(id!=='blade'||host.flash&&guest.flash));
       if(!game)return this.finish(b,'暂时无法开启跟随');
       let code;do code=String(randomInt(100000,1000000));while(hub.rooms.has(code));
       r={code,p:[null,null],host:0,game,round:0,tally:[0,0],created:now};
       hub.rooms.set(code,r);hub.roomOpened?.();hub.reset(r);r.autoBondRoom=true
     }
     const sameHost=r.p[r.host]===host;
     if(!host.room)hub.attach(r,host,r.p.indexOf(null));
     if(!guest.room)hub.attach(r,guest,r.p.indexOf(null));
     r.host=host.seat;r.fixedHost=r.host;b.room=r;r.bondId=b.id;b.auto=!!r.autoBondRoom;
     // Keep the selected save mode, call identity, media pipes and both
     // seat indexes when enabling a second feature in an existing room.
     if(!sameHost)hub.prepareSave(r)
   }else if(r.phase!=='lobby'||r!==host.room||r!==guest.room||r.cinema||r.spectate||r.follow){
     return this.finish(b,'本次同步状态已变更')
   }
   for(const x of r.p){x.autoVideo=false;x.ready=false}
   b.phase='active';b.expires=0;
   b.sid=b.sid?nonce():b.id;
   r.follow={sid:b.sid,at:now,budget:16};
   hub.info(r,now);
   emit(b,host,'active',{scope:b.scope});emit(b,guest,'active');
   hub.tell(r,{t:'follow',op:'start',sid:b.sid})
 }
 canResume(r,p,slot){
   if(!r.bondId)return true;
   const b=this.find(p);
   return p.bondCap&&slot>=0&&b&&b.id===r.bondId&&r.p[slot]?.bondDevice===p.bondDevice&&
     !live(r.p[slot])&&this.available(b)
 }
 restore(b,p){
   const r=b.room,i=r.p.findIndex(x=>x?.key===p.key);
   if(!this.canResume(r,p,i))return false;
   const old=r.p[i];old.room=null;
   this.hub.attach(r,p,i);
   this.hub.stats.reconnects++;
   this.hub.connection(r);if(r.data)this.hub.snapshot(r,true);
   return true
 }
 pause(p,now=Date.now()){
   const b=this.find(p);
   if(!b||b.guest!==p&&b.host!==p||b.phase==='paused')return;
   b.phase='paused';b.expires=now+Math.min(90000,this.hub.grace);
   if(b.room)this.hooks.stop(b.room);
   for(const x of [b.host,b.guest])if(x)emit(b,x,'paused',{text:'等待伙伴重新连接'})
 }
 cancel(p,text='已停止跟随'){
   const b=this.find(p);
   if(b&&(p===b.host||p===b.guest))this.finish(b,text)
 }
 finish(b,text){
   if(this.byPair.get(b.pair)!==b||!this.byPair.delete(b.pair))return;
   const r=b.room;
   if(r){delete r.bondId;this.hooks.stop(r)}
   for(const x of [b.host,b.guest])if(x)emit(b,x,'end',{text});
   if(r){
     if(b.auto&&!r.call&&!['play','count'].includes(r.phase)){
       this.hooks.drop(r);this.hub.rooms.delete(r.code);
       for(const p of r.p)if(p){p.room=null;p.ready=false;p.autoVideo=false;this.hooks.left(p)}
     }else this.hub.info(r)
   }
 }
 check(now=Date.now()){
   for(const b of this.byPair.values()){
     if(!this.available(b)||b.expires&&now>=b.expires)this.finish(b,'本次跟随已结束');
     else if(b.phase==='paused'&&b.room?.phase==='lobby')this.advance(b,now)
   }
 }
}
