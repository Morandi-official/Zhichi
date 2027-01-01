import {MusicRoom} from './car-room.js';
import {native,now} from './platform.js';
import {StarLink} from './star-link.js';
import {Mirror} from './mirror.js';
import {CarShare,carControls} from './car-wire.js';

function element(tag,id){
 const el=document.createElement(tag);el.id=id;el.hidden=true;document.body.appendChild(el);return el
}
// Only the device-bound viewer switch initiates follow. Calls are independent.
export class Together{
 constructor(deps){
  Object.assign(this,deps);
  this.surface=element('div','sharedSurface');
  this.shield=element('div','sharedShield');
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
   node.textContent=on?'通话中':'视频通话'
  }
 }
 get granted(){return !!this.bond?.grants(this.room())}
 get available(){
  const owner=this.room()?.seat===this.room()?.host;
  // Support joining a host already in solo play or browsing BT/XT.
  // A previously accepted, independent stream finishes on its own.
  return (!this.session()||owner&&this.session().solo)&&
   (!this.busy||owner&&this.cinema.local&&!this.cinema.pending)
 }
 // Car music shares only a local, explicitly confirmed public ID and the
 // four timing fields over the existing one-way view route. Never capture
 // the native player's surface, account, library or media.
 musicAllowed(car){
  const r=this.room();
  return !!(car&&car===this.car&&car.sid===this.sid&&this.linked&&this.granted&&
    r?.code===this.carRoom&&this.pair&&(r.seat===r.host)===car.host&&
    !this.musicVisible&&!this.session()&&!this.tree&&!this.busy&&!this.cinema.active)
 }
 musicWindow(visible,publish=true){
  if(!!this.musicVisible===visible)return;
  this.musicVisible=visible;
  this.musicRoom?.reset();
  if(visible){this.car?.stop();this.carPanel?.close()}
  if(publish&&this.active)this.update();
  this.lastView=null
 }
 musicTick(){
  if(!this.car)return;
  if(!this.musicAllowed(this.car)){this.car.stop();this.carPanel.close();return}
  this.car.tick(this.cinema.clock.at(now()));
  this.carPanel.paint(this.car,['my','studio'].includes(this.state.page),
   this.dialog()||this.bond.info||!!document.querySelector('#day.dy-open'))
 }
 event(m){
  if(m.op==='error'){this.notice(m.text);return}
  if(m.op==='start'){
   const r=this.room(),owner=r?.host===r?.seat;
   if(this.active&&this.sid===m.sid)return;
   const linked=r?.bond===1&&this.bond?.grants(r);
   if(!linked||!this.pair||this.active||!this.available){
    this.link.send('follow',{op:'end',sid:m.sid});if(!this.active)this.stop();return
   }
   this.owner=owner;this.sid=m.sid;this.linked=!!linked;
   this.mirror=new Mirror(this.surface,this.state,this.dialog);
   if(this.music?.available()){
    this.carRoom=r.code;
    this.musicRoom=new MusicRoom(this,m.sid);
    this.car=new CarShare({sid:m.sid,host:owner,cmd:this.music.cmd,notice:this.notice,hold:this.music.hold});
    this.carPanel=carControls({allowed:car=>this.musicAllowed(car),clock:()=>this.cinema.clock.at(now()),open:this.music.open})
   }
   this.lastView=null;this.sent=0;
   if(this.phone.ready)this.phone.action('close');
   if(!owner)this.clearDialog();
   if(owner){
    if(this.tree){this.panel.hidden=true;this.offerTree()}
    else if(this.cinema.local)this.autoWatch=this.cinema.nativeSid;
    else if(!this.session()&&this.state.page==='lobby')this.home();
    this.notice('正在向搭档共享智齿画面')
   }else{
    if(this.tree)this.closeTree();
    this.notice('正在跟随搭档，可随时停止')
   }
   this.timer=setInterval(()=>this.update(),70);
   this.update();return
  }
  if(!this.sid||m.sid!==this.sid)return;
  if(m.op==='end'){this.stop();return}
  if(m.op==='view'&&this.following&&!this.busy&&!this.tree&&!this.session()){
   if(!m.d||typeof m.d!=='object'||Array.isArray(m.d))return;
   if(m.d.music===1&&this.musicRoom){
    this.musicRoom.accept(m.d,now());this.showMirror(true);return
   }
   if(this.musicRoom?.live)this.musicRoom.reset();
   // Strip the optional packet before Mirror's own 900-byte validation,
   // shadow DOM reconstruction and snapshot retention.
   const {car,...view}=m.d;
   if(this.mirror.apply(view)&&this.musicAllowed(this.car))
    this.car.receive(m.sid,car,this.cinema.clock.at(now()));
   this.showMirror(true)
  }
 }
 showMirror(flag){
  if(this.surface.hidden===flag)this.surface.hidden=this.shield.hidden=!flag;
 }
 update(){
  const r=this.room(),session=this.session();
  if(!this.active)return;
  if(!this.granted||!r||r.players.some(p=>!p?.online)||r.seat===r.host!==this.owner){this.stop(!this.linked);return}
  if(this.musicVisible){
   if(this.owner)this.musicRoom?.host(now());
   return
  }
  this.musicRoom?.receive(now());
  if(!this.musicRoom?.live)this.musicTick();
  if(this.following){
   const free=r.phase==='lobby'&&!this.tree&&!this.busy&&!session;
   this.showMirror(free);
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
  if(this.car?.published!==undefined)d.car=this.car.published;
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
  this.musicRoom?.reset();this.musicRoom=null;
  this.car?.stop();this.carPanel?.destroy();
  this.car=this.carPanel=this.carRoom=null;
  this.linked=false;
  const id=this.sid;this.sid=null;this.autoWatch=null;
  clearInterval(this.timer);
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
   this.musicRoom?.reset();
   this.car?.stop();this.carPanel?.close();
   if(this.tree)this.closeTree(true);
   this.showMirror(false);return
  }
  if(this.active&&m.players.some(x=>!x?.online))this.stop();
  if(this.tree&&this.panel&&!this.panel.hidden)this.drawPanel();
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
 // A relay event only arms the New Year scene. Keep the current schedule
 // across scene changes without opening a screen or joining a room.
 receiveChime({server,event}){
  if(!Number.isSafeInteger(server)||server<1e12)return;
  if(event!==null&&(!event||typeof event.id!=='string'||!/^[a-f0-9]{32}$/.test(event.id)||
    !Number.isSafeInteger(event.target)||event.target<1e12||event.target>Date.UTC(9999,11,31,15,59,59)))return;
  this.chimeOffset=server-now();
  this.chime=event;
  this.scene?.setChime?.(event)
 }
 openTree(){
  if(this.tree||this.busy||this.session())return;
  const r=this.room();
  if(r?.players[r.seat]?.ready)this.link.send('ready',{on:false});
  this.shell.hidden=false;
  document.body.classList.add('viewing-festival');
  this.phone?.s?.android?.place();
  this.refreshScene(true);
  const frame=this.frame=document.createElement('iframe');
  frame.id='christmas-scene';frame.title='星愿新年';frame.src='christmas/index.html';
  frame.allow="camera 'none'; microphone 'none'; geolocation 'none'";
  frame.onload=()=>{
   if(frame!==this.frame)return;
   const scene=this.scene=frame.contentWindow.starScene;
   if(!scene){this.closeTree(true);this.notice('新年场景加载失败');return}
   this.inset();
   // RoomTime uses the outer WebView's monotonic time origin.
   // A reconnect can deliver the event before the first clock probe.
   scene.setClock?.(()=>this.cinema.clock.at(now())??(now()+this.chimeOffset));
   if(this.chime!==undefined)scene.setChime?.(this.chime);
   scene.bind((op,value)=>{
    if(scene!==this.scene)return;
    if(op==='exit')this.closeTree(true);
    if(op==='pair'){
     if(!this.active)this.drawPanel()
    }
    if(op==='change')this.stream?.changed();
    if(op==='share'||op==='clear')this.stream?.publish(value)
   });
   this.connectScene()
  };
  const exit=document.createElement('button');
  exit.textContent='‹ 返回';exit.onclick=()=>this.back();
  this.panel=document.createElement('div');this.panel.id='starPair';this.panel.hidden=true;
  this.shell.replaceChildren(exit,frame,this.panel);
  if(this.sharing&&!this.treeSid)this.offerTree()
 }
 drawPanel(){
  const p=this.panel;
  p.hidden=false;
  p.innerHTML='<div><h2>一起看星空</h2><p>请搭档在大厅打开「跟随搭档」，一起看星空和照片预览。</p>'+
   '<button class="button" id="soloStar">返回星空</button></div>';
  p.querySelector('#soloStar').onclick=()=>p.hidden=true
 }
 offerTree(){
  if(this.treeSid||this.offering)return;
  this.offering=this.link.send('cinema',{op:'invite',app:'tree'})
 }
 treeEvent(m){
  if(m.op==='error'){
   this.offering=false;this.notice(m.text);
   if(this.active)this.endStream(true);return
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
  this.shell.hidden=true;
  document.body.classList.remove('viewing-festival');
  this.phone?.s?.android?.place();
  this.endStream(send);
  this.scene?.close();this.frame=this.scene=this.panel=null;this.shell.replaceChildren();
  this.refreshScene(false)
 }
 back(){
  if(this.car&&['loading','confirm','unavailable','different'].includes(this.car.phase)){
   this.car.cancel();this.musicTick();return true
  }
  if(this.tree){
   if(!this.panel.hidden){this.panel.hidden=true;return true}
   if(!this.scene?.dismissLayer())this.closeTree(true);
   return true
  }
  if(this.viewing){this.stop(true);return true}
  return false
 }
}
