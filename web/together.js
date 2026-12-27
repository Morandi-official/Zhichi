import {native,now} from './platform.js';
import {StarLink} from './star-link.js';
import {Mirror} from './mirror.js';
import {arrivalCheck} from './views.js';

function element(tag,id){
 const el=document.createElement(tag);el.id=id;el.hidden=true;document.body.appendChild(el);return el
}
// A device-bound session is independent of a call. Manually joined rooms
// retain their per-call grant. Neither grant can substitute for the other.
export class Together{
 constructor(deps){
  Object.assign(this,deps);
  this.surface=element('div','sharedSurface');
  this.shield=element('div','sharedShield');
  this.stopKey=element('button','stopFollow');
  this.stopKey.textContent='跟随房主 · 退出同步';
  this.stopKey.onclick=()=>this.stop(true);
  this.shell=element('section','starShell');
  // Android reports a wide gesture region on some tablets. Only a
  // physical cutout should lower the header. Keep the gesture bar clear.
  this.inset=()=>{
   const cut=window.duoCutoutInsets,safe=window.duoSafeInsets;
   this.scene?.insets(cut?{...cut,bottom:Math.max(cut.bottom||0,safe?.bottom||0)}:safe)
  };
  addEventListener('duoInsets',this.inset)
 }
 get active(){return !!this.sid}
 get tree(){return !this.shell.hidden}
 get sharing(){return this.active&&this.owner}
 get following(){return this.active&&!this.owner}
 get viewing(){return this.following&&!this.surface.hidden}
 get busy(){return this.live.sid||this.live.offered||this.cinema.sid||this.cinema.offered||!this.cinema.el.hidden}
 get pair(){const r=this.room();return r&&r.phase==='lobby'&&r.players.every(p=>p?.online)}
 call(on){
  this.state.inCall=on;
  for(const node of document.querySelectorAll('#pages [data-action="call"] span')){
   node.textContent=on?'通话中':this.room()?.bond?'视频通话':'视频同步'
  }
  if(this.linked||this.room()?.bond===1||this.phone.s?.independent)return;
  if(!on)return this.stop(true);
  const call=this.phone.s;
  if(!this.phone.ready||call.peer.pairView!==1||!this.room()?.players.every(p=>p?.follow))return;
  this.bound=call;this.start()
 }
 get granted(){
  if(this.linked)return this.bond.grants(this.room());
  return !!this.bound&&this.bound===this.phone.s&&this.phone.ready&&
   this.bound.code===this.room()?.code&&this.phone.visible
 }
 get available(){
  const owner=this.room()?.seat===this.room()?.host;
  // Support joining a host already in solo play or browsing BT/XT.
  // A previously accepted, independent stream finishes on its own.
  return (!this.session()||owner&&this.session().solo)&&
   (!this.busy||owner&&this.cinema.local&&!this.cinema.pending)
 }
 start(){
  if(this.room()?.bond||!this.granted||this.active||this.starting||!this.pair||this.room().seat!==this.room().host)return;
  clearTimeout(this.pending);
  if(!this.available){this.pending=setTimeout(()=>this.start(),500);return}
  if(this.link.send('follow',{op:'start'})){
   this.starting=true;
   this.pending=setTimeout(()=>{this.stop();this.notice('画面同步连接超时')},6000)
  }else this.stop()
 }
 event(m){
  if(m.op==='error'){if(this.starting)this.stop();this.notice(m.text);return}
  if(m.op==='start'){
   const r=this.room(),owner=r?.host===r?.seat;
   if(this.active&&this.sid===m.sid)return;
   const linked=r?.bond===1&&this.bond?.grants(r);
   if((r?.bond===1?!linked:!this.granted||owner&&!this.starting)||!this.pair||this.active||!this.available){
    this.link.send('follow',{op:'end',sid:m.sid});if(!this.active)this.stop();return
   }
   this.starting=false;clearTimeout(this.pending);
   this.owner=owner;this.sid=m.sid;this.linked=!!linked;
   this.mirror=new Mirror(this.surface,this.state,this.dialog);
   this.lastView=null;this.sent=0;this.lastPulse=now();
   if(this.phone.ready)this.phone.action('close');
   if(!linked||!owner)this.clearDialog();
   if(owner){
    if(this.tree){this.panel.hidden=true;this.offerTree()}
    else if(this.cinema.local)this.autoWatch=this.cinema.nativeSid;
    else if(!this.session()&&this.state.page==='lobby')this.home();
    this.notice(linked?'正在向搭档共享智齿画面':'画面同步中，搭档将跟随你')
   }else{
    if(this.tree)this.closeTree();
    this.notice(linked?'正在跟随搭档，可随时停止':'正在跟随房主，可随时退出同步')
   }
   this.timer=setInterval(()=>this.update(),70);
   this.update();return
  }
  if(!this.sid||m.sid!==this.sid)return;
  if(m.op==='end'){this.stop();return}
  if(m.op==='view'&&this.following&&!this.busy&&!this.tree&&!this.session()){
   this.lastPulse=now();this.mirror.apply(m.d);this.showMirror(true)
  }
 }
 showMirror(flag){
  if(this.surface.hidden===flag)this.surface.hidden=this.shield.hidden=!flag;
  this.stopKey.hidden=!flag||!!this.linked
 }
 update(){
  const r=this.room(),session=this.session();
  if(!this.active)return;
  if(!this.granted||!r||r.players.some(p=>!p?.online)||r.seat===r.host!==this.owner){this.stop(!this.linked);return}
  if(this.following){
   const free=r.phase==='lobby'&&!this.tree&&!this.busy&&!session;
   this.showMirror(free);
   if(!free){this.lastPulse=now();return}
   const label=now()-this.lastPulse>4200?'等待同步 · 退出':'跟随房主 · 退出同步';
   if(this.stopKey.textContent!==label)this.stopKey.textContent=label;
   return
  }
  if(this.autoWatch){
   const c=this.cinema;
   if(!c.local||this.autoWatch!==c.nativeSid||c.pending)this.autoWatch=null;
   else if(c.surface){
    this.autoWatch=null;c.command('share')
   }
  }
  // Sand enters through a separate Unity window. Wait for that renderer
  // to own its surface before requesting its existing spectator stream.
  if(session?.solo){
   this.lastView=null;
   if(this.solo!==session&&!this.busy&&!session.finished){
    const sand=session.fx?.sand;
    if(sand?.native&&(!sand.ready||sand.initializing))return;
    this.solo=session;this.live.action('invite')
   }
   return
  }
  this.solo=null;
  if(r.phase!=='lobby'||this.tree||this.busy||session||this.link.ws?.bufferedAmount>14000){this.lastView=null;return}
  const d=this.mirror.read();if(!d)return;
  const view=JSON.stringify(d),t=now();
  if(view===this.lastView&&t-this.sent<1100)return;
  if(new TextEncoder().encode(view).length<=1090&&this.link.send('follow',{op:'view',sid:this.sid,d})){
   this.lastView=view;this.sent=t
  }
 }
 stop(send=false){
  if(this.linked&&send&&this.bond.busy){
   if(this.bond.host){this.bond.info=true;this.bond.paint();return}
   this.bond.stop();return
  }
  this.linked=false;
  const id=this.sid;this.sid=null;this.starting=false;this.bound=this.autoWatch=null;
  clearTimeout(this.pending);clearInterval(this.timer);
  if(!id)return;
  this.showMirror(false);this.mirror?.close();this.mirror=null;
  if(this.treeSid||this.offering)this.endStream(true);
  if(this.live.sid||this.live.offered)this.live.end(true);
  if(this.cinema.pending)this.cinema.withdraw();
  if(this.cinema.sid&&!this.cinema.local||this.cinema.offered)this.cinema.end('',true);
  if(send&&!this.link.send('follow',{op:'end',sid:id})&&this.link.hello)this.link.ws?.close();
  this.solo=null;this.notice('已停止画面同步')
 }
 roomEvent(m){
  if(m.phase!=='lobby'){
   if(this.tree)this.closeTree(true);
   this.showMirror(false);return
  }
  if(this.active&&m.players.some(x=>!x?.online))this.stop();
  if(this.tree&&this.panel&&!this.panel.hidden)this.drawPanel();
  this.start();
  // Both clients still submit their own ready signal. A stale selection
  // or a spectator invitation cannot launch a game in another room.
  if(this.following&&m.players[m.host]?.ready&&!m.players[m.seat]?.ready&&!this.busy&&!this.tree){
   this.link.send('ready',{on:true})
  }
 }
 play(game){
  if(!this.sharing||!game||!this.pair||this.busy)return;
  if(game.single){this.practice(game.id);return}
  if(this.link.send('choose',{game:game.id}))this.link.send('ready',{on:true})
 }
 watch(channel){
  const c=this.cinema;
  if(!this.sharing||!native?.cinema)return c.intro(channel);
  c.choose(channel);
  if(!c.prepared())return c.firstVisit();
  c.command('invite')
 }
 openTree(){
  if(this.tree||this.busy||this.session())return;
  const r=this.room();
  if(r?.players[r.seat]?.ready)this.link.send('ready',{on:false});
  this.shell.hidden=false;this.refreshScene(true);
  const frame=this.frame=document.createElement('iframe');
  frame.id='christmas-scene';frame.title='星愿圣诞';frame.src='christmas/index.html';
  frame.allow="camera 'none'; microphone 'none'; geolocation 'none'";
  frame.onload=()=>{
   if(frame!==this.frame)return;
   const scene=this.scene=frame.contentWindow.starScene;
   if(!scene){this.closeTree(true);this.notice('圣诞场景加载失败');return}
   this.inset();
   scene.bind((op,value)=>{
    if(scene!==this.scene)return;
    if(op==='exit')this.closeTree(true);
    if(op==='pair'){
     if(this.active)this.stop(true);
     else if(this.pair)this.phone.open();
     else this.drawPanel()
    }
    if(op==='share'||op==='clear')this.stream?.publish(value)
   });
   this.connectScene()
  };
  const exit=document.createElement('button');
  exit.textContent='‹ 返回';exit.onclick=()=>this.closeTree(true);
  this.panel=document.createElement('div');this.panel.id='starPair';this.panel.hidden=true;
  this.shell.replaceChildren(exit,frame,this.panel);
  if(this.sharing&&!this.treeSid)this.offerTree()
 }
 drawPanel(){
  const r=this.room(),p=this.panel;
  p.hidden=false;
  p.innerHTML='<div><h2>一起看星空</h2>'+(r?
   '<p>房间码　<strong>'+Number(r.code)+'</strong></p><p class="muted">视频接通后，同步星空和照片预览</p><button class="button primary" id="copyStar">复制房间码</button>':
   arrivalCheck()+'<button class="button primary" id="createStar">创建双人房</button>')+
   '<button class="button" id="soloStar">返回星空</button></div>';
  if(r)p.querySelector('#copyStar').onclick=this.copy;
  else p.querySelector('#createStar').onclick=()=>this.create(p);
  p.querySelector('#soloStar').onclick=()=>p.hidden=true
 }
 offerTree(){
  if(this.treeSid||this.offering)return;
  this.offering=this.link.send('cinema',{op:'invite',app:'tree'})
 }
 treeEvent(m){
  if(m.op==='error'){
   this.offering=false;this.notice(m.text);
   if(this.active)this.stop(true);return
  }
  if(m.op==='invite'){
   if(!this.active||!this.pair||this.busy||this.session()||
     (this.sharing&&(!this.tree||!this.offering))){
    this.link.send('cinema',{op:'end',sid:m.sid});return
   }
   this.offering=false;this.treeSid=m.sid;
   if(this.following){
    this.showMirror(false);
    this.link.send('cinema',{op:'accept',app:'tree',sid:m.sid})
   }
   return
  }
  if(!this.treeSid||this.treeSid!==m.sid)return;
  if(m.op==='start'){
   this.connected=true;
   if(!this.tree)this.openTree();
   this.connectScene()
  }else if(m.op==='end')this.endStream(false);
  else if(m.op==='data')this.stream?.receive(m.d)
 }
 connectScene(){
  if(this.stream||!this.scene||!this.connected||!this.treeSid||!this.active)return;
  const sid=this.treeSid;
  this.stream=new StarLink(this.owner,this.scene,d=>sid===this.treeSid&&this.link.send('cinema',{op:'data',sid,d}),
    ()=>this.cinema.clock.at(now())??Date.now(),()=>this.link.ws?.bufferedAmount??Infinity,this.notice)
 }
 endStream(send){
  const guest=this.stream&&!this.owner||this.treeSid&&!this.owner;
  if(send&&this.treeSid)this.link.send('cinema',{op:'end',sid:this.treeSid});
  this.stream?.stop();this.stream=null;
  this.treeSid=null;this.offering=this.connected=false;
  if(guest&&this.tree)this.closeTree()
 }
 closeTree(send=false){
  if(!this.tree)return;
  if(send&&this.following)this.stop(true);
  if(!this.tree)return;
  this.shell.hidden=true;this.endStream(send);
  this.scene?.close();this.frame=this.scene=this.panel=null;this.shell.replaceChildren();
  this.refreshScene(false)
 }
 back(){
  if(this.tree){
   if(!this.panel.hidden){this.panel.hidden=true;return true}
   if(!this.scene?.dismissLayer())this.closeTree(true);
   return true
  }
  if(this.viewing){this.stop(true);return true}
  return false
 }
}
