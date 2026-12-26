import {arrivalCheck} from './views.js';
import {Uplink,GameStats} from './games/flash/media.js';
import {BoardCaster,GameViewer,NativeSandCaster} from './spectate-media.js';
import {catalog} from './catalog.js';
import {native,icon,esc} from './platform.js';

const btn=(key,text,kind='')=>'<button type="button" class="button '+kind+'" data-live="'+key+'">'+text+'</button>';

// Neither a camera stream nor the phone's audio destination is a source.
// These buses belong exclusively to the game's SoundDesk, before local volume.
function tapSound(desk,session,cast){
 const ctx=desk.bus?.ctx;
 if(!ctx?.createScriptProcessor)return;
 const buses=[desk._musicGain,desk._effectsGain];
 let tap;
 const stop=()=>{
  if(!tap)return;
  tap.onaudioprocess=null;
  for(const b of buses)try{b.disconnect(tap)}catch{}
  try{tap.disconnect()}catch{}
 };
 try{
  tap=ctx.createScriptProcessor(1024,1,1);
  tap.onaudioprocess=e=>{
   if(!session.overlay&&!session.hidden)cast.up.sound(e.inputBuffer.getChannelData(0),ctx.sampleRate)
  };
  for(const b of buses)b.connect(tap);
  tap.connect(ctx.destination);
  return stop
 }catch{stop()}
}

export class Spectate{
 constructor(link,desk,phone,ui){
  Object.assign(this,{link,desk,phone,ui});
  this.el=document.createElement('section');
  this.el.id='spectate';this.el.hidden=true;
  document.body.appendChild(this.el);
  this.el.onclick=e=>{
   const b=e.target.closest('[data-live]');
   if(b){e.preventDefault();this.action(b.dataset.live)}
   else if(this.viewer)this.el.classList.toggle('hide-tools');
   else if(e.target===this.el)this.back()
  };
  setInterval(()=>{
   if(this.ui.session()?.solo&&this.ui.room()&&!this.sid)this.link.send('keepRoom')
  },240000)
 }
 get active(){return !!(this.cast||this.viewer)}
 get perfActive(){return !!this.perf}
 set perfActive(value){
  const enabled=!!value&&this.active;
  if(enabled===this.perfActive)return;
  this.perf=enabled?new GameStats():null;
  this.cast?.sand?.diagnostics?.(enabled);
  const stream=this.cast?.up||this.viewer;
  if(stream?.net)stream.net.perf=this.perf
 }
 // Keep the invitation, call and stream sequence alive across a renderer change.
 startSand(s,net,seq=0){
  const sand=s.fx.sand;
  let cast;
  const live=()=>this.cast===cast&&sand.ready&&!this.onHold&&!s.overlay&&!s.hidden&&!document.hidden;
  if(sand.native){
   this.cast=cast=new NativeSandCaster(net,sand,live);
   cast.seq=seq;this.disconnect=null;
   sand.diagnostics?.(!!this.perfActive)
  }else{
   this.cast=cast=new BoardCaster(net,sand);cast.up.seq=seq;
   this.disconnect=()=>{sand.onFrame=null;sand.share(null)};
   sand.onFrame=()=>{
    if(!live())return;
    try{cast.afterDraw(performance.now())}
    catch{this.end(true,'当前设备无法推送画面，已停止直播')}
   };
   sand.share((v,r)=>{if(live())cast.up.sound(v,r)})
  }
  cast.source=sand;
  if(this.perfActive)cast.up.net.perf=this.perf
 }
 sandSwitched(){
  const old=this.cast,s=this.ui.session();
  if(!old||s?.g.id!=='sand')return;
  if(old.source===s.fx.sand){old.refresh();return}
  try{
   const net=old.net||old.up.net,seq=old.nativeSand?old.seq:old.up.seq;
   this.disconnect?.();old.close();this.disconnect=null;
   this.startSand(s,net,seq)
  }catch{this.end(true,'观战画面切换失败，请重新邀请')}
 }
 perfSample(){
  // A Unity SurfaceView is rendered outside the WebView. Absent local
  // draws are unmeasured, not a 0 FPS stall. Keep the measured JPEG rate
  // and all guest or browser rendering data.
  const noDraws=this.cast?.nativeSand&&!this.perf?.draws;
  const sample=this.perf?.sample({tx:this.cast,rx:this.viewer})||{};
  if(noDraws){
   delete sample.gDrawFps;delete sample.gGapMs;
   const fps=this.cast.sand?.drawRate?.();
   if(Number.isInteger(fps)&&fps>=0&&fps<=360)sample.gDrawFps=fps
  }
  return sample
 }
 send(op,data={}){
  if(this.link.hello&&this.link.send('spectate',{op,sid:this.sid,...data}))return true;
  this.ui.notice('房间连接已断开');return false
 }
 badge(){
  const b=document.querySelector('#stage [data-action=emotes]');
  if(!b)return;
  b.classList.toggle('on-air',!!this.cast);
  b.setAttribute('aria-label',this.cast?'正在直播，点按管理':'邀请好友观战')
 }
 show(html,mode='invite'){
  this.el.className=mode;this.el.hidden=false;
  this.el.innerHTML=html
 }
 hide(){
  this.el.hidden=true;this.el.innerHTML=''
 }
 panel(){
  const s=this.ui.session();
  if(!s?.solo||s.finished)return;
  this.ui.closeMenu();
  const r=this.ui.room(),p=r?.players[1-r.seat];
  const online=p?.online&&this.link.hello;
  const caption=this.cast?'正在直播':this.sid?'等待好友接受':'邀请好友观战';
  const unity=s.fx.sand?.native;
  const hint=this.cast?'只有 '+esc(p?.name||'好友')+' 能看到本局游戏。结束直播后可以继续玩。':
   this.sid?'邀请 45 秒内有效。等待时可以继续游戏。':
   !r?'把房间码发给好友。接通视频后，搭档会自动观战。':
   !online?'把房间码发给好友。同步时，搭档会自动观战。':
   '邀请 '+esc(p.name)+(unity?' 看你的游戏画面。对方不能操作游戏。':' 看你的游戏画面并听游戏声。对方不能操作游戏。');
  const action=this.sid?btn('stop',this.cast?'结束直播':'取消邀请'):
   !r?btn('create','创建观战房','primary'):online?btn('invite','邀请观战','primary'):'';
  this.show('<div class="panel live-card"><small>'+icon('cast',18)+' '+s.g.name+'</small><h2>'+caption+'</h2><p>'+hint+(unity?' 仅共享游戏画面，通话声音独立。':'')+'</p>'+
   (r?'':arrivalCheck())+(r&&!this.sid?btn('copy','房间码　<b>'+r.code+'</b>　'+icon('copy',16),'full live-code'):'')+
   '<div>'+btn('back','继续游戏')+(online?btn('call',this.phone.ready?'通话':'视频同步'):'')+action+'</div></div>','manage');
  s.hold(true);
  this.paused(true)
 }
 dismiss(){
  this.hide();
  if(this.el.className==='manage'){
   this.ui.session()?.hold(false);
   this.paused(false)
  }
 }
 paused(on){
  if(this.cast&&this.onHold!==on){
   this.onHold=on;this.send('pause',{on});
   if(!on){if(this.cast.nativeSand)this.cast.refresh();else this.cast.up.refresh()}
  }
 }
 roomChanged(){
  if(!this.el.hidden&&this.el.className==='manage')this.panel()
 }
 action(a){
  const r=this.ui.room();
  switch(a){
   case 'create':this.ui.create(this.el);break;
   case 'copy':if(r)this.ui.copy(r.code);break;
   case 'back':this.dismiss();break;
   case 'invite':
    if(this.ui.session()?.fx.sand?.native&&(!this.ui.session().fx.sand.ready||this.ui.session().fx.sand.initializing)){
     this.ui.notice('请等原生游戏载入后再邀请好友');break
    }
    if(this.send('invite',{game:this.ui.session().g.id})){
     this.offered=true;this.dismiss()
    }
    break;
   case 'accept':
    if(!this.sid||this.own||this.accepted)return;
    this.desk.unlock();
    this.accepted=true;
    {
     const vp=globalThis.VideoDecoder&&globalThis.EncodedVideoChunk?1:0;
     if(!this.send('accept',{vp,...(vp&&this.game==='rabbit'?{avc:1}:{})}))this.end()
    }
    break;
   case 'stop':this.end(true);break;
   case 'call':
    if(!this.viewer)this.dismiss();
    this.phone.open();break;
   case 'audio':
    if(this.viewer){
     const m=this.viewer.fx.mem;
     m.mute=!m.mute;
     this.el.querySelector('[data-live=audio]').textContent=m.mute?'打开游戏声':'静音游戏'
    }
    break
  }
 }
 back(){
  if(this.el.hidden)return false;
  if(this.el.className==='manage')this.dismiss();
  else this.end(true);
  return true
 }
 event(m,following=false){
  const r=this.ui.room(),s=this.ui.session();
  if(m.op==='error'){this.offered=false;this.ui.notice(m.text);return}
  if(m.op==='invite'){
   const own=m.seat===r?.seat;
   if(!r||r.phase!=='lobby'||!Object.hasOwn(catalog,m.game)||this.ui.blocked()||
    (own?(!this.offered||!s?.solo||s.g.id!==m.game||s.finished):!!s)){
    this.link.send('spectate',{op:'end',sid:m.sid});this.offered=false;return
   }
   this.sid=m.sid;this.game=m.game;this.own=own;this.offered=false;
   if(own){this.ui.notice('邀请已发出，可以继续游戏');return}
   if(following)return this.action('accept');
   const name=esc(r.players[m.seat]?.name||'好友');
   this.show('<div class="panel live-card"><small>'+icon('cast',18)+' 好友观战</small><h2>'+name+' 邀你看「'+catalog[m.game].name+'」</h2><p>一起看游戏画面，边看边聊。由好友操作，你可以随时离开。</p><div>'+btn('stop','暂不观看')+btn('accept','加入观战','primary')+'</div></div>');
   this.desk.play('bell');return
  }
  if(!this.sid||this.sid!==m.sid)return;
  if(m.op==='end'){this.end(false,this.active?'观战已结束':'观战邀请已结束');return}
  if(m.op==='refresh'&&this.cast&&!this.onHold){this.cast.refresh(m.vp,m.avc);return}
  if(m.op==='pause'&&this.viewer){
   this.peerPaused=m.on;
   this.status(m.on?'好友已暂停':this.viewer.status==='ready'?'':'正在同步画面…');
   if(!m.on)this.viewer.refresh();
   return
  }
  if(m.op!=='start'||this.active)return;
  if(!r||m.game!==this.game||this.ui.blocked()||(this.own?(!s?.solo||s.g.id!==m.game||s.finished):(!this.accepted||s))){
   this.end(true);return
  }
  const net={round:m.sid,game:m.game,vp:m.vp,avc:m.avc===1,calling:()=>this.phone.ready,
   pressured:()=>this.link.pressured||this.link.ping>170||!!this.phone.urgent,
   pending:()=>this.link.mediaPending?.('G')??this.link.ws?.bufferedAmount??Infinity,
   write:b=>this.sid===m.sid&&this.link.media(b),
   sync:(vp,avc)=>{if(!this.peerPaused&&this.sid===m.sid)this.send('refresh',{vp,...(avc===0?{avc:0}:{})})},
   ready:()=>{this.board.dataset.ready='1';if(!this.peerPaused)this.status('')},
   stall:()=>{if(!this.peerPaused)this.status('正在同步画面…')}
  };
  this.dismiss();
  try{
   if(this.own){
    if(s.g.flash){
     // Use the original stage before the touch controls and screen scale.
     const mem=s.fx.mem,[w,h]=s.g.stage||[550,m.game==='ice'?550:400];
     const up=mem.liveUp=new Uplink({...net,spectator:true},w,h);
     up.codec(!!m.vp);
     mem.movie?.share((v,r)=>up.sound(v,r));
     this.cast={up,refresh:(vp,avc)=>{if(avc===0)up.disableAvc();up.codec(!!vp);up.refresh(true)},close:()=>{
      mem.movie?.share(null);mem.liveUp=null;up.close()
     }}
    }else if(m.game==='sand'){
     if(s.fx.sand?.native&&(!s.fx.sand.ready||s.fx.sand.initializing)){this.end(true,'请等游戏载入后再邀请好友');return}
     this.startSand(s,net);
    }else{
     const cast=this.cast=s.caster=new BoardCaster(net,s);
     const stop=tapSound(this.desk,s,cast);
     this.disconnect=()=>{stop?.();s.caster=null}
    }
    this.badge();if(s.overlay)this.paused(true);
    this.ui.notice('好友已加入观战')
   }else{
    this.ui.closeMenu();
    this.ui.view(true);
    this.desk.scene('blade');
    this.show('<canvas id="live-board"></canvas><span class="live-status">正在连接画面…</span>'+
     '<div class="live-tools"><strong><i></i>'+catalog[m.game].name+'</strong>'+btn('audio','静音游戏')+btn('call',this.phone.ready?'通话':'视频同步')+btn('stop','退出观战')+'</div>','view');
    this.board=this.el.querySelector('canvas');
    if(m.game==='air'||m.game==='sand')this.el.classList.add('portrait');
    if(m.game==='ice')this.board.style.imageRendering='pixelated';
    if(m.game==='sand'){
     // No audio track is signalled for native games. Only present a mute
     // switch after the standard/classic game's first audio arrives.
     const audio=this.el.querySelector('[data-live=audio]');
     audio.hidden=true;
     net.hear=()=>audio.hidden=false
    }
    this.viewer=new GameViewer(net,this.board,this.desk);
    if(this.viewer.supported()!==m.vp)this.viewer.refresh()
   }
   this.phone.sync(this.ui.phoneRoom())
  }catch{this.end(true,'观战暂时不可用，请重试')}
 }
 status(text){
  const t=this.el.querySelector('.live-status');
  if(t){t.hidden=!text;t.textContent=text}
 }
 end(notify=false,message=''){
  if(notify&&this.sid)this.send('end');
  this.perfActive=false;
  const wasViewer=!!this.board;
  this.viewer?.close();this.disconnect?.();this.cast?.close();
  this.viewer=this.cast=this.board=this.disconnect=null;
  this.sid=this.game=null;this.accepted=this.offered=this.own=this.onHold=this.peerPaused=false;
  if(!this.el.hidden)this.dismiss();
  if(wasViewer){this.ui.view(false);this.desk.scene('menu')}
  if(this.ui.session()?.solo)this.badge();
  this.phone.sync(this.ui.phoneRoom());
  if(message)this.ui.notice(message)
 }
}
