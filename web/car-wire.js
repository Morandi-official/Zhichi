// For an existing, consented, one-way room only. A room grant alone does not
// authorize music. Both users must independently opt in for their current ID.
// An incoming sample can never connect, select a track, or launch an activity.
import {idOk,packet,parse,CarFollower,transportChanged} from './car-time.js';
const FRESH=1800, EXPIRE=5000, POLL=230;
export class CarWire {
 constructor(command,notice){
  this.cmd=command;
  this.notify=notice;
  this.f=new CarFollower();
  this.stop()
 }
 stop(){
  const connected=!!this.sid;
  this.sid=null;this.host=false;this.sample=null;this.incoming=false;
  this.id=null;this.selected=false;this.duration=0;this.waitSince=null;
  this.last=0;this.checked=this.rushed=-Infinity;this.warned=false;this.f.stop();
  if(connected)this.cmd('close')
 }
 // start(sid,host) only prepares the connection and local preview. Supply
 // trackId or call select locally after the user confirms the current track.
 start(sid,host,trackId){
  if(!sid||typeof host!=='boolean')return false;
  if(this.sid!==sid||host!==this.host){
   this.stop();
   if(!this.cmd(host?'host':'listen'))return false;
   this.sid=sid;this.host=host
  }
  return trackId===undefined||this.select(sid,trackId)
 }
 select(sid,trackId){
  if(!this.sid||sid!==this.sid)return false;
  if(!idOk(trackId)){this.stop();return false}
  if(this.id===trackId)return true;
  // A changed local choice starts a new grant, with no previous commands.
  this.f.stop();this.sample=null;this.incoming=false;this.warned=false;
  this.id=trackId;this.selected=false;this.waitSince=null;this.checked=this.rushed=-Infinity;
  return true
 }
 local(t){
  if(!this.id)return null;
  if(this.waitSince!==null&&t-this.waitSince>EXPIRE){this.stop();return null}
  const current=this.cmd('status');
  // Android can report a new track while it is still buffering. Revoke
  // immediately, even if it changes back before playback starts.
  if(current&&(current.ended||current.id!==this.id||
     this.selected&&current.duration!==this.duration)){
   this.stop();return null
  }
  if(!current||current.buffering||current.seeking){
   this.waitSince??=t;
   return null
  }
  if(!packet(current,t)||current.pos>=current.duration){
   this.stop();return null
  }
  if(!this.selected){
   if(!this.cmd('select',{id:this.id})){this.stop();return null}
   this.selected=true;this.duration=current.duration
  }
  this.waitSince=null;
  return current
 }
 // Only five playback facts leave this adapter, never the player token or queue.
 publish(sid,t){
  if(!this.id||!this.host||sid!==this.sid||!Number.isFinite(t))return null;
  if(t-this.checked<185)return this.sample;
  this.checked=t;
  const p=packet(this.local(t),t);
  if(!p)return this.sample=null;
  const a=this.sample;
  if(!a||p.playing!==a.playing||t-a.stamp>=900||
     Math.abs(p.pos-a.pos-(a.playing?t-a.stamp:0))>300)
    this.sample=p;
  return this.sample
 }
 accept(sid,raw,t){
  if(!this.id||this.host||this.sid!==sid||!Number.isFinite(t))return;
  const p=parse(raw,t);
  if(!p||p.stamp<=this.f.latest)return;
  if(p.id!==this.id||p.pos===p.duration){
   if(this.incoming)this.stop();
   return
  }
  const old=this.f.target;
  if(!this.f.receive(p,t))return;
  this.incoming=true;this.last=t;
  // Let the next room tick handle a new gesture. Bound early reads even
  // during a scrub burst; steady-state polls keep their normal cadence.
  if(old&&transportChanged(old,p)&&t-this.rushed>=POLL){
   this.rushed=t;this.checked=-Infinity
  }
 }
 tick(sid,t,frozen=false){
  if(!this.id||this.host||sid!==this.sid||!Number.isFinite(t)||t-this.checked<POLL)return;
  this.checked=t;
  if(this.incoming&&t-this.last>EXPIRE){this.stop();return}
  const local=this.local(t);
  if(frozen||!this.incoming||!this.selected||!this.f.target)return;
  // A brief peer outage should not trigger speculative playback corrections.
  if(t-this.f.target.stamp>FRESH)return;
  const action=this.f.step(local,t);
  if(action&&action.id===this.id)this.cmd('control',action);
  if(!this.warned&&this.f.status==='unconfirmed-media'){
   this.warned=true;this.notify?.('请确认两端已选中同一版本的曲目，且都可以完整播放')
  }
 }
}

// This layer is per follow lease. A room permits the invitation to travel, not
// the media connection. Both the preview and the final selection require a
// local gesture. The guest has no upstream music channel and sends no reply.
export class CarShare {
 constructor({sid,host,cmd,notice,hold}) {
  this.sid=sid;this.host=host;this.cmd=cmd;this.notice=notice;this.hold=hold;
  this.wire=new CarWire(cmd,notice);
  this.last=-1;this.stop()
 }
 cancel() {
  this.wire.stop();
  this.phase='idle';this.preview=null;this.published=undefined;
  this.until=this.readAfter=0
 }
 stop() {
  this.cancel();this.offer=null;this.frozen=false;this.dismissed=false
 }
 end(text) {
  this.cancel();
  if(!this.host)this.dismissed=true;
  if(text)this.notice(text)
 }
 waiting(t) {
  return !this.host&&(!this.offer||this.frozen||!Number.isFinite(t)||
    t-this.offer.stamp>FRESH||this.offer.stamp-t>1000)
 }
 receive(sid,raw,t) {
  if(this.host||this.sid!==sid)return;
  // The app can resume with a socket event before its suspended timer fires.
  // A fresh offer must never silently renew an expired local confirmation.
  if(this.offer&&t-this.offer.stamp>EXPIRE)this.stop();
  if(raw===undefined){this.stop();return}
  if(raw===null){this.frozen=true;return}
  const next=parse(raw,t);
  if(!next){this.frozen=true;return}
  if(next.stamp<=this.last)return;
  this.last=next.stamp;
  if(next.pos===next.duration){this.stop();return}
  if(!this.offer||this.offer.id!==next.id||this.offer.duration!==next.duration)this.stop();
  this.offer=next;this.frozen=false;
  if(this.phase==='active')this.wire.accept(sid,next,t)
 }
 // Called exclusively by the local preview button, never from receive/tick.
 begin(t) {
  if(this.phase!=='idle'||!this.host&&(!this.offer||this.dismissed))return;
  if(!Number.isFinite(t)){this.notice('正在校对时间，请稍后重试');return}
  if(this.waiting(t))return;
  if(!this.wire.start(this.sid,this.host)){this.phase='unavailable';return}
  this.phase='loading';this.until=t+4000;
  this.tick(t)
 }
 match(local,t) {
  return local&&!local.ended&&packet(local,t)&&local.pos<local.duration&&
   (this.host||this.offer&&local.id===this.offer.id&&Math.abs(local.duration-this.offer.duration)<=1000)
 }
 // Called exclusively by the local confirmation button. Re-read the native
 // session at the tap, then commit the local ID before handling any sample.
 confirm(t) {
  if(this.phase!=='confirm'||!Number.isFinite(t))return;
  if(t>this.until||this.waiting(t)){
   this.cancel();this.notice('同听确认已过期，请重新确认');return
  }
  const local=this.cmd('status');
  if(!this.match(local,t)||local.id!==this.preview.id||local.duration!==this.preview.duration||
     !this.wire.select(this.sid,local.id)||!this.wire.local(t)||this.wire.duration!==local.duration){
   this.cancel();this.notice('当前曲目已变化或尚未就绪，请重新确认');return
  }
  this.hold();
  this.phase='active';this.preview=null;
  if(!this.host)this.wire.accept(this.sid,this.offer,t);
  this.tick(t)
 }
 tick(t) {
  if(!Number.isFinite(t))return;
  if(!this.host&&this.offer&&t-this.offer.stamp>EXPIRE){this.stop();return}
  if(this.phase==='loading'){
   if(t<this.readAfter)return;
   this.readAfter=t+260;
   const s=this.cmd('status');
   if(this.match(s,t)){
    this.preview={id:s.id,duration:s.duration};this.phase='confirm';this.until=t+20000
   }else if(s&&packet(s,t)&&!this.host||t>=this.until){
    this.wire.stop();this.phase=s&&packet(s,t)&&!this.host?'different':'unavailable'
   }
   return
  }
  if(this.phase==='confirm'&&t>this.until){this.cancel();return}
  if(this.phase!=='active')return;
  if(this.host)this.published=this.wire.publish(this.sid,t);
  else this.wire.tick(this.sid,t,this.frozen);
  if(this.wire.f.status==='control-limit'){
   this.cancel();this.notice('播放器未响应，同听已停止，可重新加入');return
  }
  if(!this.wire.sid)this.end('本次同听已结束，本机播放不受影响')
 }
}
// Outside the mirror's template and the room snapshot. Only a user click
// can open the local player; neither an invitation nor a reconnect can.
export function carControls({allowed,clock,open}){
 const panel=document.createElement('section');
 panel.id='carTogether';panel.hidden=true;
 panel.setAttribute('aria-label','一起听');
 document.body.appendChild(panel);
 let signature='';
 const button=(op,label)=>'<button type="button" data-car="'+op+'"><span>'+label+'</span></button>';
 function close(){if(panel.hidden)return;panel.hidden=true;panel.replaceChildren();panel.onclick=null;signature=''}
 function paint(share,entry,obscured){
  const {host,phase,preview,offer,dismissed}=share;
  const idle=phase==='idle',t=clock(),waiting=share.waiting(t);
  if(obscured||idle&&!(host?entry:!waiting&&!dismissed)){close();return}
  const id=preview?.id||offer?.id;
  const since=share.wire.waitSince;
  const syncing=waiting||(since!==null&&t-since>=500);
  const key=[host,phase,id,syncing].join('/');
  if(signature===key)return;
  signature=key;
  const compact=idle||phase==='active';
  panel.classList.toggle('car-detail',!compact);
  panel.setAttribute('role',compact?'group':'dialog');
  panel.hidden=false;
  if(compact){
   panel.innerHTML=idle?button('begin',host?'一起听当前曲目':'搭档邀你一起听')+(host?'':button('skip','忽略')):
    button('stop',(syncing?'等待同步 · ':'')+(host?'停止分享这首歌':'停止同听'))
  }else{
   const ready=!waiting&&phase==='confirm',reading=waiting||phase==='loading',different=phase==='different';
   // IDs come from the decimal-only parser, never from a URL, title or account.
   const title=waiting?'正在等待搭档同步…':ready?(host?'分享这首歌？':'一起听这首歌？'):reading?'正在确认本机曲目…':
    different?'两边的曲目或版本不同':'暂未读到可同步的曲目';
   const detail=waiting?'收到最新进度后即可继续确认。':ready?(host?'只向搭档分享公开曲目编号 '+id+'、时长、播放进度、状态和采样时间。切歌后结束。':
    '本机曲目编号 '+id+' 与搭档一致。确认后跟随播放、暂停和进度，退出同听不会停止本机音乐。'):
    reading?'仅在本机核对曲目，不会自动选歌。':
    '请在网易云音乐车机版选择'+(host?'一首可播放的歌曲':'与搭档相同的公开曲目（编号 '+id+'）')+'，返回后重试。';
   panel.innerHTML='<div class="car-sheet"><h3>'+title+'</h3><p>'+detail+'</p><div>'+button('cancel','取消')+
    (ready?button('confirm',host?'分享这首歌':'开始同听'):reading?'':button('player','去选歌'))+'</div></div>'
  }
  panel.onclick=e=>{
   const el=e.target.closest('button[data-car]');
   if(!el||!e.isTrusted||panel.hidden||!allowed(share))return;
   const op=el.dataset.car;
   if(op==='begin')share.begin(clock());
   else if(op==='confirm')share.confirm(clock());
   else if(op==='player'){share.cancel();open(el)}
   else if(op==='cancel')share.cancel();
   else if(op==='skip'||op==='stop')share.end();
   paint(share,entry,false)
  }
 }
 return {close,paint,destroy:()=>{panel.onclick=null;panel.remove()}}
}
