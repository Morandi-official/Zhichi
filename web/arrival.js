import {native} from './platform.js';

// A single foreground entry can start a single video call. Never persist this
// intent with the room code, the profile, or the WebSocket recovery state.
const opted=p=>p?.online===true&&p.follow===1&&p.autoVideo===1&&p.call===1;
const visible=()=>!document.hidden;
const seat=n=>n===0||n===1;
export class Arrival{
 constructor(phone){this.phone=phone}
 arm(){
  if(this.phone.s||!visible()){this.reset();return false}
  this.reset();
  this.pending={};
  this.wait(300000);
  native?.arrivalConsent?.(true);
  return true
 }
 wait(ms){
  clearTimeout(this.timer);
  this.pending.until=performance.now()+ms;
  this.timer=setTimeout(()=>this.reset(),ms)
 }
 reset(){
  if(this.pending)native?.arrivalConsent?.(false);
  this.consume()
 }
 consume(){
  clearTimeout(this.timer);
  this.timer=this.pending=null
 }
 cancel(){
  this.reset();
  const s=this.phone.s;
  if(s?.arrival&&!this.phone.ready)this.phone.finish('',true)
 }
 current(r){
  const p=this.pending;
  return !!p&&visible()&&!this.phone.s&&performance.now()<p.until&&r&&!r.solo&&
   seat(r.seat)&&seat(r.host)&&r.code&&r.players?.length===2&&opted(r.players[r.seat])&&
   (!p.code||p.code===r.code&&p.seat===r.seat&&p.host===r.host)
 }
 room(r){
  const p=this.pending;
  if(!p)return;
  if(!this.current(r)||r.phase!=='lobby')return this.reset();
  const {code,seat,host}=r,peer=r.players[1-seat];
  Object.assign(p,{code,seat,host});
  if(!peer&&host===seat)return;
  if(!opted(peer))return this.reset();
  if(seat===host){
   this.consume();
   this.phone.open(null,true)
  }else if(!p.paired){
   // The host may be looking at a camera permission prompt. A duplicate
   // room update must not renew the guest's one-shot answer window.
   p.paired=true;
   this.wait(Math.min(45000,p.until-performance.now()))
  }
 }
 invite(m){
  if(m.t!=='call'||m.op!=='invite')return false;
  if(m.data?.arrival===undefined){this.reset();return false}
  const p=this.pending,r=this.phone.room(),id=m.id;
  // A late or stale automatic invite must never become a manual ring or
  // terminate an already accepted call if the same packet arrives twice.
  if(this.phone.s?.id===id)return true;
  const valid=typeof id==='string'&&/^[a-f0-9]{16}$/.test(id);
  if(valid&&p?.paired&&this.current(r)&&p.host!==p.seat&&opted(r.players[p.host])&&
     m.data.arrival===1&&m.data.video===true){
   this.consume();
   this.phone.open(m,true)
  }else{
   this.reset();
   if(valid)this.phone.link.send('call',{op:'decline',id,data:{reason:'consent'}})
  }
  return true
 }
}
