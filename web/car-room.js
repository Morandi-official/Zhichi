// One bonded, foreground follow session. Catalogue IDs and timing guide each
// local player. Never put song bytes, player tokens or media URLs on the wire.
import {packet,parse,CarFollower} from './car-time.js';

function picture(bytes){
 const n=bytes.byteLength;
 return n>=6&&n<=98287&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[n-2]===255&&bytes[n-1]===217
}
export function wrap(sid,bytes){
 if(!/^[a-f0-9]{32}$/.test(sid)||!picture(bytes))return null;
 const out=new Uint8Array(bytes.length+17);
 out[0]=77;
 for(let i=0;i<16;i++)out[1+i]=parseInt(sid.slice(i*2,i*2+2),16);
 out.set(bytes,17);
 return out
}
export function unwrap(sid,data){
 if(!(data instanceof ArrayBuffer)||data.byteLength>98304||data.byteLength<23||!sid||sid.length!==32)return null;
 const bytes=new Uint8Array(data);
 if(bytes[0]!==77)return null;
 for(let i=0;i<16;i++)if(bytes[i+1]!==parseInt(sid.slice(i*2,i*2+2),16))return null;
 return picture(bytes.subarray(17))?bytes.subarray(17):null
}
export class MusicRoom {
 constructor(party,sid){
  this.party=party;this.sid=sid;this.api=party.music.cmd;
  this.sync=new CarFollower();this.generation=0;
  this.requested='';this.reset()
 }
 reset(){
  if(this.live){
   // Only stop playback which this session actually started and which
   // is still on the same public catalogue item.
   this.pauseOwned();
   this.api('close')
  }
  this.live=false;this.mode='';this.generation++;this.sending=false;this.sync.stop();
  this.wanted=this.owned=this.requested='';this.waiting=false;
  this.last=-Infinity;this.due=this.renew=this.poll=this.lastFrame=0;
  this.view?.remove();this.view=this.image=this.tip=null;
  if(this.url)URL.revokeObjectURL(this.url);
  this.url=''
 }
 pauseOwned(){
  const id=this.owned;
  if(id&&this.api('match',{id,sid:this.sid}))this.api('control',{id,type:'pause'});
  this.owned=''
 }
 valid(host){
  const p=this.party;
  return p.sid===this.sid&&p.linked&&p.granted&&p.pair&&!p.session()&&!p.busy&&!p.tree&&
   !p.cinema.active&&p.owner===host&&!!p.musicVisible===host
 }
 pulse(t,host){
  if(t<this.renew)return;
  this.renew=t+1000;
  this.api(host?'project':'receive',{sid:this.sid})
 }
 host(t){
  if(!this.valid(true)){if(this.live)this.reset();return}
  if(!this.live){this.live=true;this.mode='host'}
  this.party.link.serviceControl?.(t);
  this.pulse(t,true);
  if(t<this.due||this.party.link.ws?.bufferedAmount>14000)return;
  this.due=t+360;
  const stamp=this.party.cinema.clock.at(t);
  const track=packet(this.api('status'),stamp);
  this.party.link.send('follow',{op:'view',sid:this.sid,d:{music:1,...(track?{track}:{})}})
 }
 async publish({key,sid}={}){
  const p=this.party,s=p.link.ws,g=this.generation;
  if(sid!==this.sid||!this.valid(true)||!/^[0-9a-f]{32}$/.test(key)||this.sending||
      s?.readyState!==1||s.bufferedAmount>4096)return;
  this.host(performance.now());
  this.sending=true;
  try{
   const r=await fetch('/ui/_duo_frame/'+key,{mode:'same-origin',cache:'no-store',credentials:'omit',redirect:'error'});
   if(!r.ok)return;
   const data=wrap(sid,new Uint8Array(await r.arrayBuffer()));
   if(data&&g===this.generation&&this.valid(true)&&s===p.link.ws&&s.readyState===1&&s.bufferedAmount<=4096)s.send(data)
  }catch{}finally{if(g===this.generation)this.sending=false}
 }
 accept(d,t){
  if(!this.valid(false))return;
  if(!this.live){
   this.party.car?.stop();this.party.carPanel?.close();
   this.mode='guest';this.live=true;
   this.view=document.createElement('div');this.view.id='musicView';
   this.image=document.createElement('img');this.image.alt='';this.image.decoding='async';
   this.tip=document.createElement('span');this.tip.setAttribute('role','status');
   this.view.append(this.image,this.tip);document.body.append(this.view)
  }
  this.last=t;
  const stamp=this.party.cinema.clock.at(t);
  const target=parse(d.track,stamp);
  if(target&&this.sync.receive(target,stamp)){
   if(this.wanted!==target.id){
    this.pauseOwned();this.requested='';this.wanted=target.id;
    this.started=t;this.poll=0;this.retryAt=0;this.attempts=this.refused=0;
   }
   if(target.pos===target.duration){this.pauseOwned();this.wanted=''}
   this.trackAt=t;
  }
  this.receive(t)
 }
 frame(data){
  if(this.mode!=='guest'||!this.valid(false))return;
  const bytes=unwrap(this.sid,data);if(!bytes)return;
  const url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
  if(this.url)URL.revokeObjectURL(this.url);
  this.url=url;this.image.src=url;this.lastFrame=performance.now()
 }
 receive(t){
  if(this.mode!=='guest')return;
  if(!this.valid(false)||t-this.last>5100){this.reset();return}
  const msg=!this.lastFrame?'正在连接网易云画面…':t-this.lastFrame>3500?'正在等待搭档画面…':
   this.waiting&&t-this.started>7000?'曲目尚未就绪，请确认本机已打开过网易云且可播放该曲目':'';
  if(this.tip.textContent!==msg)this.tip.textContent=msg;
  if(!this.wanted||t-this.trackAt>3200){
   if(this.wanted){this.pauseOwned();this.sync.stop();this.wanted=this.requested='';this.waiting=false}
   return
  }
  if(t<this.poll)return;
  this.poll=t+275;
  this.pulse(t,false);
  const stamp=this.party.cinema.clock.at(t),target=this.sync.target;
  if(!target||stamp===null||stamp-target.stamp>2200)return;
  const local=this.api('status'),id=target.id,sid=this.sid;
  if(local?.id!==id){
   this.waiting=target.playing;
   // A controller may die between accepting a command and reporting
   // its metadata. Allow one retry after the local duplicate guard.
   if(!target.playing||this.attempts>=2||t<this.retryAt||t-this.started>18000)return;
   if(this.requested===id&&local?.id)return;
   this.party.music.hold();
   if(this.api('load',{id,sid})){
    this.requested=id;this.owned=id;this.retryAt=t+12500;this.attempts++;this.refused=0
   }else{
    // An unready controller must not be woken on every player poll.
    this.retryAt=t+Math.min(2600,450*2**Math.min(3,this.refused++))
   }
   return
  }
  if(Math.abs(local.duration-target.duration)>1000){this.waiting=true;return}
  if(!this.api('match',{id,sid}))return;
  this.waiting=false;
  const command=this.sync.step(local,stamp);
  if(command&&command.id===id){
   if(command.type==='play'){this.party.music.hold();this.owned=id}
   this.api('control',command)
  }
 }
}
