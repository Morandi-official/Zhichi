import {newYearNotice} from './newyear-notice.js';
import {editOrder} from './game-order.js';
import {playbackGain} from './gain.js';
import {btLevels,btLimitHint} from './bt-levels.js';
import {memberAccess} from './member.js';
import {dayNative,readerNative,installation,musicNative,musicSession,carDiagnostics} from './profile-store.js';
import {dayStore} from './day-store.js';
import {mountDay} from './day.js';
import {renderReader,mountReader,leaveReader} from './reader.js';
import {Together} from './together.js';
import {Bond,bondControls} from './bond.js';
import {PairedPerformance} from './performance.js';
import {stationView,mountStation} from './station.js';
import {storage,mountStorage} from './storage.js';
import {Spectate} from './spectate.js';
import {Cinema} from './cinema.js';
import {arrangeFlash} from './flash-layout.js';
import {openGameKeyboard} from './game-keyboard.js';
import {arrange} from './games/flash/arrange.js';
import {mountMusicCard} from './car-mini.js';
import {mountStudio} from './studio.js';
import {recorded} from './album.js';
import {now,native,id,esc,key,read,store,icon as I} from './platform.js';
import {catalog as games} from './catalog.js';
import {Link} from './relay.js';
import {Session,practiceRoom,practiceSlot} from './runtime.js';
import {listenLevels,volume,mediaLabel} from './calls/volume.js';
import {Phone} from './calls/phone.js';
import {SoundDesk} from './sound.js';
import {record,trophies,together,activity} from './progress.js';
import {nickname,heroName,passRecipient} from './friends.js';
import * as ui from './views.js';
import {reservePasses,accountPasses} from './games/sand-grant.js';
const firstInstall=Symbol('new profile');
const prior=read('self',firstInstall);
function createSelf(){
 if(installation&&(!prior||prior===firstInstall&&!installation.offline))return {key:key(),name:'待授权',avatar:0};
 if(prior!==firstInstall)return prior;
 const n=crypto.getRandomValues(new Uint8Array(1))[0],avatar=n%8;
 const user={avatar,name:nickname(avatar),key:key()};
 return store('self',user)?user:null
}
const self=createSelf();
if(!self||window.DuoProfile&&!installation&&typeof window.DuoProfile.installation==='function'){
 // Do not start a network session, evaluate awards, or write a new profile
 // when either store failed and there is no verified recovery copy.
 const page=id('pages');
 page.innerHTML='<section role="alert" style="margin:auto;padding:24px;text-align:center"><h2>暂时无法读取个人资料</h2><p>请确认手机有可用空间后重试。请勿清除应用数据或卸载。</p><button class="button primary">重新读取</button></section>';
 page.querySelector('button').onclick=()=>location.reload();
 window.duoBack=()=>native?.exit?.()
}else{
const legacyPasses=prior!==firstInstall&&!installation?.restorePending&&reservePasses(read,store,passRecipient);
const prefs=read('prefs',{music:true,sfx:true,haptic:true,reduce:matchMedia('(prefers-reduced-motion:reduce)').matches,fps30:false,quality:'auto'});
const sandPasses=accountPasses(self,legacyPasses,read,store);
prefs.perf=prefs.perf!==false;
let s={self,prefs,perfCount:0,net:'idle',ping:null,room:null,page:'home',focus:ui.featureChoices()[0],cat:'all',fav:read('favorites',[]).filter(k=>Object.hasOwn(games,k)),detail:null,code:read('room')};
let lobby=null,creating=false;
let session=null,dialog=null,scroll=0,hidden=false,turn=false,offlineLeave=false,attempting=false;
const desk=new SoundDesk();
desk.set(prefs.music,prefs.sfx);desk.recordings(recorded);desk.gameVolume(volume('game'));
const pages=id('pages'),overlays=id('overlays'),toast=id('toast');
let closeKeys=null;
let toastTimer,emoteTimer,delayedEnd;
function buzz(ms){if(prefs.haptic&&native)try{native.buzz(Math.min(72,Math.max(2,Math.round(ms))))}catch{}}
function notice(text){
 clearTimeout(toastTimer);toast.textContent=text;toast.classList.add('on');toastTimer=setTimeout(()=>{
   toast.classList.remove('on');
   // Retire the accessible text after the fade. A replacement notice
   // cancels either timer, including a new message during the fade.
   toastTimer=setTimeout(()=>{toast.textContent=''},200)
 },2750);
}
function saveCode(code){s.code=code;store('room',code)}
let stopOrder;
function clearDialog(){
 stopOrder?.();stopOrder=null;
 if(native&&(dialog?.kind==='picture'||dialog?.kind==='arrange'&&!session))native.landscape(false);
 overlays.innerHTML='';dialog=null;
 if(session){session.hold(false);live.paused(false)}
}
function closeDialog(){
 if(dialog?.kind==='end')return;
 if(dialog?.kind==='error')return endRound();
 clearDialog();
}
function modal(kind,arg){
 stopOrder?.();stopOrder=null;
 closeKeys?.();
 if(session){session.hold(true);live.paused(true)}
 dialog={kind,arg};
 overlays.innerHTML=ui.dialog(kind==='settings'?settingsState():s,kind,arg,!!phone.s);
 if(kind==='gameOrder')stopOrder=editOrder(overlays,dialog,Object.keys(games));
 if(kind==='menu'&&s.room?.game==='sand'){
   const buttons=[...pages.querySelectorAll('.sand-options button')];
   if(buttons.length)overlays.querySelector('.menuactions')?.insertAdjacentHTML('beforebegin',
     '<div class="menuactions">'+buttons.map((b,i)=>ui.button('sandShortcut/'+i,b.textContent,'button',b.disabled?'disabled':'')).join('')+'</div>');
 }
 if(kind==='join')id('code')?.focus();
}
function setMusic(){desk.set(prefs.music,prefs.sfx);store('prefs',prefs)}
// A native music handoff is transient. Preserve the person's saved score
// setting, game audio, effects and calls across WebView pause/resume.
let menuHeld=false,openingMusic=null;
function settingsState(){
 return menuHeld&&s.page!=='play'?{...s,prefs:{...prefs,music:false}}:s
}
function resumeMenu(){
 if(!menuHeld)return;
 menuHeld=false;
 if(s.page!=='play'&&s.page!=='reader')desk.scene('menu')
}
function finishMusicLaunch(){
 if(!openingMusic)return;
 const {button,label,text,timer}=openingMusic;
 openingMusic=null;clearTimeout(timer);
 button.disabled=false;button.removeAttribute('aria-busy');
 label.textContent=text
}
function holdMenu(){
 menuHeld=true;desk.scene('silent');
 unmountPage?.pauseForMusic?.()
}
function launchMusic(button,fromPair=false){
 if(openingMusic||party.musicVisible||!button?.isConnected||(fromPair?!party.active:!['my','studio'].includes(s.page))||hidden||membership.locked())return;
 const label=button.querySelector('small')||button.querySelector('span');
 if(!label)return;
 // Keep the miniature's arrow and layout across retries and back gestures.
 const caption=label.firstChild?.nodeType===3?label.firstChild:label;
 // The native receipt owns one launch for up to 12 seconds. Re-enabling
 // earlier lets a second tap invalidate a still-pending first launch.
 const launch=openingMusic={button,held:menuHeld,label:caption,text:caption.textContent};
 launch.timer=setTimeout(()=>{
  if(openingMusic!==launch)return;
  finishMusicLaunch();
  if(!launch.held&&!party.musicVisible)resumeMenu()
 },12500);
 button.disabled=true;button.setAttribute('aria-busy','true');caption.textContent='正在打开…';
 carDiagnostics?.(prefs.perf);
 if(!musicNative?.('open')){
   finishMusicLaunch();notice('网易云音乐暂时无法打开');return
 }
 if(toast.textContent==='网易云音乐暂时无法打开'){
   clearTimeout(toastTimer);toast.classList.remove('on');toast.textContent=''
 }
 holdMenu()
}
let fullGame=false;
// Use the physical configuration on Android, including while the keyboard
// is visible. The fallback uses CSS pixels, never the game's backing buffer.
const tabletDevice=typeof native?.tabletDisplay==='function'?native.tabletDisplay():null;
function tablet(){
 return tabletDevice??(Math.min(innerWidth,innerHeight)>=600)
}
function orient(g,active){
 const follow=tablet()&&g?.id!=='drift';
 const mode=party.tree?3:active&&!follow?(g?.landscape?1:2):0;
 if(native?.appOrientation)native.appOrientation(mode);else native?.landscape(mode===1)
}
function resize(knownTablet){
 const pad=typeof knownTablet==='boolean'?knownTablet:tablet();
 document.documentElement.classList.toggle('tablet',pad);
 const stage=id('stage'),game=stage&&games[s.room?.game];
 const edge=!!game||!!document.querySelector('#starShell:not([hidden])');
 if(edge!==fullGame){
   fullGame=edge;
   native?.edgeToEdge?.(edge)
 }
 if(!stage){dialog?.resize?.();return}
 const land=stage.classList.contains('land');
 // Measure the root itself after the Android WebView drops its native padding.
 let w=pages.clientWidth||innerWidth,h=pages.clientHeight||innerHeight;
 turn=land&&h>w&&(!pad||game?.id==='drift');
 if(turn)[w,h]=[h,w];
 stage.classList.toggle('turned',turn);
 stage.classList.toggle('edgeplay',!!(edge&&game.adaptive));
 if(land&&game?.adaptive){
   stage.style.setProperty('--aw',w+'px');
   stage.style.setProperty('--ah',h+'px');
   let safe;
   if(edge){
     const css=getComputedStyle(stage);
     const get=k=>Math.max(0,Number(window.duoSafeInsets?.[k])||0,parseFloat(css.getPropertyValue('--cutout-'+k))||0);
     const left=get('left'),top=get('top'),right=get('right'),bottom=get('bottom');
     // On browsers locked in portrait we turn clockwise. The physical top
     // edge is then the logical left edge, and the right edge becomes top.
     safe=turn?{left:top,top:right,right:bottom,bottom:left}:{left,top,right,bottom};
     if(game.id==='rabbit'){
       const cut=k=>Math.max(0,Number(window.duoCutoutInsets?.[k]??parseFloat(css.getPropertyValue('--cutout-'+k)))||0);
       const left=cut('left'),top=cut('top'),right=cut('right'),bottom=cut('bottom');
       safe.cutout=turn?{left:top,top:right,right:bottom,bottom:left}:{left,top,right,bottom}
     }
     for(const k of ['left','right','top'])stage.style.setProperty('--button-'+k,safe[k]+'px');
     stage.style.setProperty('--game-button',Math.max(30,Math.min(48,h*.118))+'px')
   }
   session?.fit(w,h,safe);dialog?.resize?.();return
 }
 const safe=window.duoSafeInsets||{};
 for(const k of ['left','right','top','bottom'])stage.style.setProperty('--play-'+k,Math.max(0,Number(safe[k])||0)+'px');
 if(game?.id==='sand'){
   // The game's own header already sits below the camera. Keep its
   // floating menu in the unused outer corner, above the first shop row.
   for(const k of ['right','top'])stage.style.setProperty('--sand-cut-'+k,Math.max(0,Number(window.duoCutoutInsets?.[k])||0)+'px');
   stage.style.setProperty('--aw',w+'px');
   stage.style.setProperty('--ah',h+'px');
   return
 }
 // A fixed playfield must be identical on both ends. On wide tablets
 // put menu/cast buttons over the wings, leaving the full height for play.
 const wings=pad&&game?.id==='air'&&w-h*.72>=148;
 stage.classList.toggle('air-wings',wings);
 const head=wings?0:stage.querySelector('.playhead')?.offsetHeight||0;
 const f=land?Math.min(w/1280,h/720):Math.min(w/720,Math.max(120,h-head)/1000);
 stage.style.setProperty('--aw',Math.round((land?1280:720)*f)+'px');
 stage.style.setProperty('--ah',Math.round((land?720:1000)*f)+'px');
}
window.addEventListener('resize',resize);
window.addEventListener('duoInsets',resize);
if(window.ResizeObserver)new ResizeObserver(resize).observe(pages);
// 'lobby' is the hall with the room controls expanded. Keep its wire
// name so older clients can still follow a call and return from a match.
const inHall=()=>s.page==='home'||s.page==='lobby';
let unmountPage,reader;
function goto(page,keep=false){
 if(page==='friends'){
   goto(s.room?'lobby':'home');
   if(!s.room)modal('friends');
   return
 }
 // Reading the viewport after installing a new profile forces layout
 // during the tap. Keep the existing resize/insets handlers authoritative.
 const profile=page==='my'||s.page==='my'&&(page==='home'||page==='lobby');
 const knownTablet=profile?tablet():undefined;
 if(s.page==='reader'){leaveReader();reader=null}
 if(unmountPage){unmountPage();unmountPage=null}
 if(inHall()&&pages.firstChild)scroll=pages.firstChild.scrollTop||0;
 clearDialog();s.page=page;
 pages.classList.toggle('playing',page==='play');
 const g=games[s.room?.game];
 orient(g,page==='play');
 native?.gameRefresh?.((page==='play'||party.tree)&&!prefs.fps30);
 pages.innerHTML=page==='station'?stationView():page==='storage'?storage(s):page==='reader'?renderReader()+ui.tabsHtml(s):ui[page](s);
 if(inHall()&&(keep||page==='home')&&(!profile||scroll))pages.firstChild.scrollTop=scroll;
 if(page!=='play')desk.scene(page==='reader'||menuHeld?'silent':'menu');
 if(page==='reader')reader=mountReader();
 if(page==='station')unmountPage=mountStation(pages,notice,()=>!!phone.s);
 if(page==='storage')unmountPage=mountStorage(pages,notice);
 if(page==='day')unmountPage=mountDay(id('day'),self,notice,buzz);
 if(page==='my')unmountPage=mountMusicCard(pages,notice,holdMenu,
     ()=>!hidden&&!openingMusic&&!party.musicVisible&&!party.following&&!party.tree&&!cinema.active&&!membership.locked());
 if(page==='studio')unmountPage=mountStudio(desk,notice,resumeMenu);
 bond.paint();
 resize(knownTablet);
 // Let the browser lay out the profile before the first shared
 // scroll/pointer sample. A replacement page revokes its callback.
 if(profile&&party.sharing)party.mirror?.afterProfileLayout(pages.firstElementChild,()=>party.update())
}
function refreshPause(){
 const r=s.room,p=id('pause');
 if(!p||!r)return;
 const offline=!r.solo&&s.net!=='online';
 const on=r.paused||offline;
 if(p.hidden===!on&&p.dataset.why===(offline?'self':'peer'))return;
 p.hidden=!on;p.dataset.why=offline?'self':'peer';
 if(!on)p.innerHTML="";
 if(on){
   session?.release();p.innerHTML='<h2>'+(offline?'正在重新连接':'等待伙伴回来')+'</h2><small>对局已暂停，最多保留 90 秒</small>'+ui.button('quit','退出对局','button');
 }
}
function signal(life,ping){
 if(life==='offline')bond.pause(true);
 if(life==='offline'){party.stop();creating=false;live.end();together();phone.finish('通话已断开');cinema.clock.reset();if(!cinema.local&&(cinema.sid||cinema.offered))cinema.end('房间连接已断开，请重新邀请一起看')}
 s.net=life;s.ping=ping;
 if(life!=='online'){session?.fx.sand?.offline?.();diagnostics.ready=false;diagnostics.check()}
 document.querySelectorAll('[data-net]').forEach(n=>{n.innerHTML=ui.linkText(s)});
 if(s.page==='play')refreshPause()
}
function emote(text){
 if(!id('reaction'))return notice(text);
 clearTimeout(emoteTimer);const r=id('reaction');
 r.innerHTML='<strong>'+esc(text)+'</strong>';r.hidden=false;emoteTimer=setTimeout(()=>r.hidden=true,2600)
}
function closeRunner(){
 closeKeys?.();
 if(session?.solo&&(live.sid||live.offered||!live.el.hidden))live.end(true);
 const played=session?.g?.id;
 clearTimeout(delayedEnd);session?.close();session=null;turn=false;
 if(played)window.dispatchEvent(new Event('game-save-ready'));
}
function activate(room){
 const g=games[room.game];
 if(!g)return notice('请更新应用后再进入');
 s.nextRoom=null;s.dispatch=false;closeRunner();s.room=room;
 goto('play');
 session=new Session(g,room,{sound:desk,prefs,buzz,turn:()=>turn,ping:()=>s.ping,
   calling:()=>phone.ready,
   serviceControl:()=>link.serviceControl()||phone.s?.mic?.enabled&&phone.s?.relay?.voiceBusyUntil>now(),
   pressured:()=>link.pressured,binary:b=>link.media(b),pending:()=>link.mediaPending('G'),
   sandPasses,sandPaused:on=>live.paused(on||!!session?.overlay),
   endSandShare:()=>live.end(true),
   sandRedeem:(code,request)=>room.solo&&room.game==='sand'&&session?.room===room&&
     s.net==='online'&&link.hello&&link.send('sandRedeem',{code,request}),
   act:a=>link.send('i',a),frozen:()=>!room.solo&&s.net!=='online',
   notice,count:c=>{
     const el=id('count');if(!el)return;
     el.hidden=c<0;el.innerHTML=c<0?'':'<b>'+(c||'GO')+'</b><small>'+esc(g.name)+' · '+(g.flash?(room.seat===room.host?1:2):room.seat+1)+' 号位</small>'
   },
   result:outcome=>{
     if(room.solo)live.end(true);
     s.room.outcome=outcome;s.prize=record(g,s.room,room.solo);
     desk.play(g.coop&&outcome.winner==='both'?'win':'bell');
     buzz(27);
     clearTimeout(delayedEnd);
     delayedEnd=setTimeout(()=>{if(session?.finished)modal('end')},510)
   },
   castError:()=>live.end(true,'当前设备无法推送画面，已停止直播'),
   crash:()=>{live.end(true);modal('error')}
 });
 session.start(id('board'));if(g.adaptive)resize();refreshPause();
}
// A round belongs to the room. A call belongs to the two people.
// Keep playing until the server confirms both seats are back in the
// lobby; congestion, a stale reply or a failed send must not disconnect us.
function endRound(){
 const r=s.room;
 if(!r||r.solo)return leaveRoom();
 if(s.nextRoom){s.dispatch=true;frame(s.nextRoom);return}
 if(s.returnLobby&&s.net==='online'){
   if(transmit('returnLobby',{code:r.code,round:r.round}))s.dispatch=true;
 }else if(r.phase==='end'&&s.net==='online'){
   // Older servers already reset a finished round on game selection.
   if(transmit('choose',{game:r.game}))s.dispatch=true
 }else if(phone.s)modal('leave');
 else leaveRoom()
}
function leaveRoom(exit=false){
 if(s.room?.solo&&!exit&&lobby){
   live.end(true);closeRunner();s.room=lobby;lobby=null;
   phone.sync();goto('lobby');return
 }
 live.end(true);lobby=null;creating=false;
 const r=s.room;
 if(r&&!r.solo||s.code){
   if(link.hello)link.send('leave');
   else if(s.code){offlineLeave=true;store('leave',s.code)}
 }
 goodbye()
}
function goodbye(){
 party.stop();
 live.end();lobby=null;creating=false;
 together();
 phone.finish();
 s.nextRoom=null;s.dispatch=false;closeRunner();s.room=null;saveCode(null);clearDialog();
 if(s.page==='reader')refreshRoomBadge();else goto('home')
}
function refreshRoomBadge(){
 pages.querySelector('nav [data-action="home"]')?.classList.toggle('present',!!s.room)
}
// If a peer gets ready between pointerdown and pointerup, replacing the
// button would swallow the tap. Keep both the button and scroller mounted.
function refreshSeats(previous,current){
 if(s.page!=='lobby'||previous?.phase!=='lobby'||
    ['code','seat','game','round','host','save','restore'].some(k=>previous[k]!==current[k]))return false;
 const view=document.createElement('template');
 view.innerHTML=ui.roomPanel(s);
 for(const sel of ['.lineup','.statusline','.pair-actions']){
   const old=pages.querySelector(sel),fresh=view.content.querySelector(sel);
   if(!old||!fresh)return false;
   if(old.hidden!==fresh.hidden||old.innerHTML!==fresh.innerHTML)old.replaceWith(fresh)
 }
 const action='[data-action="ready"]';
 const label=pages.querySelector(action)?.lastChild,updated=view.content.querySelector(action)?.lastChild;
 if(!label&&!updated)return true; // Spectator rooms have no Ready button.
 if(!label||label.nodeType!==3||!updated)return false;
 if(label.nodeValue!==updated.nodeValue)label.nodeValue=updated.nodeValue;
 return true
}
function frame(m){
 if(m.t==='chime'){party.receiveChime(m);return}
 if(m.t==='member'||m.t==='denied'||m.t==='recover'){membership.frame(m);return}
 if(m.t==='sandReward'){session?.fx.sand?.reward?.(m);return}
 if(m.t==='perfOk'){
   s.perfCount++;diagnostics.ack();
   const meter=id('perfCount');if(meter)meter.textContent=String(s.perfCount);
   return
 }
 if(m.t==='hello'){diagnostics.ready=m.perf===1;diagnostics.playback=m.perfBT===1;diagnostics.levels=m.perfLevels===1;diagnostics.rtc=m.perfRTC===1;diagnostics.race=m.perfRace===1;diagnostics.reserve=m.perfReserve===1;diagnostics.udp=m.perfUdp===1;s.returnLobby=m.returnLobby===1}
 if(m.t==='snap'||m.t==='pad')return dispatchFrame(m);
 try{return dispatchFrame(m)}
 finally{if(['room','left','replace','spectate','call','cinema'].includes(m.t)&&m.op!=='data')diagnostics.check()}
}
function dispatchFrame(m){
 if(m.t==='bond'){bond.event(m);return}
 if(m.t==='follow'){party.event(m);return}
 if(m.t==='cinema'&&m.app==='tree'){party.treeEvent(m);return}
 if(m.t==='spectate'){
  live.event(m,party.following&&m.seat===sharedRoom()?.host);
  if(m.op!=='data')party.update();
  return
 }
 if(m.t==='room'&&m.phase!=='lobby'&&(live.sid||live.offered||!live.el.hidden))live.end(true);
 if(s.room?.solo&&['replace','left'].includes(m.t)&&!offlineLeave){
   live.end();lobby=null;creating=false;saveCode(null);phone.finish();
   return notice('好友房间已断开，练习可以继续')
 }
 if(m.t==='cinema'){
  cinema.event(m,party.following);
  if(m.op==='invite'||m.op==='end')party.update();
  return
 }
 if((!cinema.local&&(m.t==='left'||m.t==='replace'))||(m.t==='room'&&m.phase!=='lobby'))cinema.end();
 if(m.t==='call'){phone.event(m);return}
 if(m.t==='hello'){
   // Only servers without paired controls need the old room-based panel.
   s.manualSpectate=m.bond!==1;
   bond.hello(m);
   if(read('leave')){offlineLeave=true;link.send('join',{code:read('leave'),resume:true});return}
   if(s.code&&(!s.room?.solo||lobby)){attempting=true;link.send('join',{code:s.code,resume:true})}
   return
 }
 if(m.t==='err'){
   creating=false;
   if(s.room?.solo&&attempting&&['expired','missing','full'].includes(m.code)){
    live.end();lobby=null;attempting=false;saveCode(null);return notice('房间已结束，练习可以继续')
   }
   if(offlineLeave){store('leave',null);offlineLeave=false;return}
   if(attempting&&['expired','missing','full'].includes(m.code)){saveCode(null);attempting=false;if(s.room)goodbye();return notice('上次房间已结束')}
   if(m.code==='occupied'&&m.room){saveCode(m.room);link.send('join',{resume:true,code:m.room});return}
   if(m.code==='occupied'&&s.code)modal('resume');
   if(m.code==='version')modal('error');
   return notice(m.text)
 }
 if(m.t==='replace'){if(!s.room?.solo)goodbye();return notice('此房间已在另一处恢复')}
 if(m.t==='left'){
   if(offlineLeave){offlineLeave=false;store('leave',null);return}
   if(s.room?.bond===1&&s.room.phase==='lobby'&&!session&&!phone.s){
     party.stop();s.room=null;saveCode(null);attempting=false;
     if(inHall())goto('home',true);else refreshRoomBadge();
     return
   }
   if(s.room&&!s.room.solo)goodbye();return
 }
 if(m.t==='emote'){if(!s.room||s.room.solo)return;emote((m.seat===s.room.seat?'我':s.room.players[m.seat]?.name)+' · '+ui.emotions[m.id]);return}
 if(m.t==='snap'){if(session&&!session.solo)session.snap(m);return}
 if((m.t==='pad'||m.t==='refresh')&&session&&!session.solo&&session.room.round===m.round){session.fx.mem.netInput?.(m);return}
 if(m.t!=='room')return;
 if(m.phase!=='lobby'){party.roomEvent(m)}
 if(offlineLeave){link.send('leave');return}
 if(s.room?.solo){
   if(!creating&&!lobby&&m.bond!==1){link.send('leave');return}
   if(m.phase!=='lobby'){
     // Ready and the local switch to practice may cross in flight.
     // Keep practice private and retire the stale online round.
     if(s.returnLobby&&lobby?.code===m.code){
       if(transmit('returnLobby',{code:m.code,round:m.round}))notice('继续单人练习，正在取消双人对局');
       return
     }
     live.end(true);lobby=null;creating=false;saveCode(null);
     link.send('leave');phone.finish();return notice('练习期间已退出双人对局')
   }
   const joined=lobby&&!lobby.players[1-lobby.seat]?.online&&m.players[1-m.seat]?.online;
   creating=attempting=false;lobby=m;party.roomEvent(m);saveCode(m.code);phone.sync();live.roomChanged();
   if(joined&&!phone.s&&!m.bond)notice('好友已加入，可发起视频通话');
   return
 }
 const r=s.room;
 attempting=false;
 saveCode(m.code);phone.sync(live.viewer?{...m,phase:'play',game:live.game}:m);
 if(m.phase==='lobby'){
   const wasMatch=s.page==='play';
   if(wasMatch&&session?.finished&&r?.outcome&&!s.dispatch&&!party.following){
     // A peer may leave the table without dismissing this player's results.
     s.nextRoom=m;
     if(dialog?.kind==='end')overlays.innerHTML=ui.dialog(s,'end',null,!!phone.s);
     return
   }
   s.dispatch=false;s.nextRoom=null;
   closeRunner();s.room=m;party.roomEvent(m);
   if(m.bond===1){
     if(wasMatch||inHall()&&(r?.bond!==1||s.page==='lobby'))goto('home',true);
     else refreshRoomBadge();
     return
   }
   // An ongoing call or manually joined room survives stopping follow.
   // Restore the ordinary room controls without interrupting the call.
   if(r?.bond===1&&inHall()){goto('home',true);return}
   // A reconnect, new game selection or a peer joining must not replace
   // the reading surface. Calls and active games still have their own UI.
   if(s.page==='reader'){refreshRoomBadge();return}
   if(inHall()&&ui.watchCaption({room:r})!==ui.watchCaption(s))
     pages.querySelectorAll('[data-watch-caption]').forEach(el=>el.textContent=ui.watchCaption(s));
   if(refreshSeats(r,m))return;
   if(wasMatch&&m.players.some(x=>!x))notice('伙伴已离开，房间仍可使用');
   if(!r||wasMatch||s.page==='lobby'||m.game!==r.game||m.round!==r.round||r.phase!=='lobby'||m.players[m.seat]?.ready!==r.players[m.seat]?.ready)goto('lobby');
   else if(s.page==='home'&&r.players.filter(Boolean).length<m.players.filter(Boolean).length){notice('好友已加入房间');desk.play('bell')}
   return
 }
 if(!r||r.round!==m.round||!session||session.g.id!==m.game)activate(m);
 else{
   if(r.outcome)m.outcome=r.outcome;
   session.update(m);s.room=m;
   if(m.phase==='end'&&dialog?.kind==='end')overlays.innerHTML=ui.dialog(s,'end',null,!!phone.s);
   refreshPause()
 }
}
const link=new Link(self,{frame,signal,authorize:()=>membership.auth(),clock:(...args)=>cinema.clock.probe(...args),
 broadcast:()=>live.active,
 gameStream:()=>!!session&&!session.solo,
 raceTiming:()=>session?.raceTime,
 media:b=>{
 if(new Uint8Array(b)[0]===77)party.musicRoom?.frame(b);
 else if(new Uint8Array(b)[0]===87)cinema.frame(b);
 else if(new Uint8Array(b)[0]===67)phone.receive(b);
 else if(live.viewer)live.viewer.receive(b);
 else session?.fx.mem.downlink?.receive(b)
}});
const sharedRoom=()=>s.room?.solo?lobby:s.room;
function phoneRoom(){
 const r=sharedRoom();
 return r&&(live.active||session?.solo)?{...r,phase:'play',game:live.game||session.g.id}:r
}
const membership=memberAccess({link,self,notice,store,playing:()=>session?.g?.id||null,unknown:!prior||prior===firstInstall&&!installation?.offline});
const phone=new Phone(link,phoneRoom,notice,on=>{
 if(on==='ring'){desk.play('bell');buzz(32);return}
 party.call(on);
 if(!on)link.resetMedia()
},()=>!hidden&&(nativeVisibility||!document.hidden));
const cinema=new Cinema(link,()=>s.room,phone,notice,handle,on=>{
 mediaLabel(on,cinema.xt);
 if(on){clearDialog();desk.suspend()}else if(!hidden)desk.resume()
});
const live=new Spectate(link,desk,phone,{
 session:()=>session,room:sharedRoom,phoneRoom,notice,
 blocked:()=>hidden||party.tree||cinema.active||cinema.sid||cinema.offered,
 create:el=>{
  if(!creating&&session?.solo&&!lobby)creating=transmit('create',{game:session.g.id})
 },
 copy:code=>{
  if(native?.copy){native.copy(code);notice('房间码已复制')}
  else if(navigator.clipboard)navigator.clipboard.writeText(code).then(()=>notice('房间码已复制')).catch(()=>notice('房间码 '+code));
  else notice('房间码 '+code)
 },
 closeMenu:()=>{if(dialog)clearDialog()},
 view:on=>{
  if(on&&s.page!=='lobby')goto('lobby');
  orient(games[live.game],on);
  native?.edgeToEdge?.(on||fullGame);
  native?.gameRefresh?.(on&&!prefs.fps30);
  if(!on&&s.room&&!s.room.solo&&s.room.phase==='lobby')goto('lobby')
 }
});
const bond=new Bond({
 link,read,store,notice,
 canShow:()=>!hidden&&!membership.locked()&&!offlineLeave,
 away:()=>!!(session||party.tree||cinema.active||cinema.sid||live.sid||live.offered),
 onEnd:()=>{if(party.linked)party.stop()},
 render:bondControls({call:()=>phone.open(),layout:()=>{
  cinema.layout();window.dispatchEvent(new Event('duoBondRect'))
 }})
});
window.addEventListener('duoAuthorized',()=>bond.sync());
const party=new Together({
 bond,
 music:typeof native?.musicSession==='function'&&musicNative?{
   available:()=>musicNative('available'),cmd:musicSession,hold:holdMenu,
   open:button=>launchMusic(button,true)
 }:null,
 state:s,link,phone,live,cinema,notice,room:sharedRoom,dialog:()=>dialog,session:()=>session,
 clearDialog,practice:k=>startPractice(k,0,false),
 home:()=>{scroll=0;goto('home');pages.firstChild.scrollTop=0},
 refreshScene:on=>{
  if(on&&phone.ready)phone.action('close');
  if(on)clearDialog();
  native?.appOrientation?.(on?3:0);native?.gameRefresh?.(on&&!prefs.fps30);resize()
 }
});
if(carDiagnostics)window.addEventListener('duoCarPerf',event=>{
 if(!prefs.perf||!Number.isSafeInteger(event.detail))return;
 s.carHint=event.detail<0?'最近一次上传未确认':'本次启动已确认 '+event.detail+' 份';
 const label=id('carPerfHint');if(label)label.textContent=s.carHint
});
if(musicNative)window.addEventListener('duoMusicMotion',e=>party.musicRoom?.motion?.read(e.detail));
if(musicNative)window.addEventListener('duoMusicPicture',e=>party.musicRoom?.publish(e.detail));
if(musicNative)window.addEventListener('duoMusic',event=>{
 const state=event.detail?.state;
 if(!['shown','returned','failed','background'].includes(state))return;
 party.musicWindow(state==='shown',state!=='background');
 if(state==='failed'){
  if(openingMusic&&!openingMusic.held)resumeMenu();
  notice('网易云音乐暂时无法打开')
 }
 finishMusicLaunch();unmountPage?.refreshMusic?.()
});
const diagnostics=new PairedPerformance({
 link,phone,live,cinema,room:sharedRoom,session:()=>session,audio:()=>btLevels(native),
 describe:hint=>{s.perfHint=hint;const tag=id('perfHint');if(tag)tag.textContent=hint},
 permitted:()=>prefs.perf,vitals:active=>native?.pairedStats?.(!prefs.perf?0:active?2:1),
 enabled:()=>prefs.perf&&!hidden&&s.net==='online',quality:()=>prefs.quality,eco:()=>prefs.fps30
});
setInterval(()=>{diagnostics.check();bond.sync()},1000);
setInterval(()=>together(live.active&&!hidden?live.game:activity(lobby?{...s,room:lobby}:s,hidden,cinema,phone.ready)),1000);
const adjustMedia=listenLevels((k,value)=>{
 if(k==='call')phone.playback();
 else if(k==='video'){
  native?.mediaLevel?.(Math.round(value*100));
  if(value===1&&cinema.active&&!cinema.xt&&phone.ready){
   const msg=btLimitHint(native);if(msg)notice(msg)
  }
 }
 else {
  desk.gameVolume(value);session?.fx.mem.movie?.volume?.(playbackGain(value));session?.fx.sand?.volume(value)
 }
});
window.duoMediaKey=step=>{
 const level=adjustMedia(step);
 if(level!=null&&!(level===100&&cinema.active&&!cinema.xt&&phone.ready&&btLimitHint(native)))notice((cinema.active?'视频音量 ':'游戏音量 ')+level+'%')
};
native?.mediaLevel?.(Math.round(volume('video')*100));
function transmit(k,data){
 if(!link.hello){if(!link.ws||link.blocked)link.connect(true);notice('联机尚未连接，可先进入单人练习');return false}
 if(!link.send(k,data)){notice('正在重新连接');return false}
 return true;
}
function startPractice(k,h=0,restore=false){
 const g=games[k];
 if(!g)return;
 if(!s.room&&s.code)return notice('正在恢复联机房间');
 if(s.room&&!s.room.solo){
   if(s.room.phase!=='lobby'||live.sid||cinema.active||cinema.sid||cinema.offered)return notice('请先结束当前活动');
   if(s.room.players[s.room.seat]?.ready&&!transmit('ready',{on:false}))return;
   lobby=s.room
 }
 if(g.id==='air'||g.flash||g.single)h=0;
 else if(restore)h=read('seat_'+k,0);
 else store('seat_'+k,h);
 activate(practiceRoom(g,self,restore,h));
 if(lobby)phone.sync();diagnostics.check()
}
function handle(a,arg,source){
 const r=s.room;
 if(!['close','avatar','toggle'].includes(a))desk.play('tap');
 switch(a){
 case 'gameOrder':if(inHall())modal('gameOrder');break;
 case 'saveOrder':{
   if(dialog?.kind!=='gameOrder'||!dialog.order)return;
   const gameOrder=dialog.order;
   if(!store('prefs',{...prefs,gameOrder}))return notice('设备空间不足，未能保存');
   prefs.gameOrder=gameOrder;goto(s.page,true);break
 }
 case 'tree':party.openTree();break;
 case 'cinema':clearDialog();party.watch(arg==='hg'?'hg':arg==='xt');break;
 case 'call':clearDialog();phone.open();break;
 case 'home':
   if(session)return modal('leave');
   if(inHall()&&(!r||s.page==='lobby'))pages.firstChild.scrollTop=0;
   else goto(r&&s.page!=='detail'?'lobby':'home');
   break;
 case 'friends':
   if(!r)modal('friends');
   else goto(s.page==='lobby'?'home':'lobby');
   break;
 case 'reader':
   // Android's first-party tab only opens Legado. A declined or missing
   // bridge must not route the user into an unrelated, older bookshelf.
   if(!native&&!installation){if(s.page!=='reader')goto('reader');break}
   if(!readerNative?.('native'))notice('未能打开原版阅读，请重试。原书架仍在「我的」中');
   break;
 case 'priorShelf':if(s.page!=='reader')goto('reader');break;
 case 'day':if(s.page!=='day')goto('day');break;
 case 'station':goto('station');break;
 case 'storage':goto('storage');break;
 case 'sandReport':if(s.page==='detail'&&s.detail==='sand')native?.sandReport?.();break;
 case 'studio':goto('studio');break;
 case 'cloudMusic':launchMusic(source);break;
 case 'me':goto('my');break;
 case 'cat':s.cat=arg;goto(s.page,true);break;
 case 'favorite':
   s.fav=s.fav.includes(arg)?s.fav.filter(k=>k!==arg):[arg,...s.fav];
   buzz(10);store('favorites',s.fav);goto(s.page,true);break;
 case 'detail':if(party.sharing){party.play(games[arg]);break}s.detail=arg;goto('detail');break;
 case 'table':if(s.nextRoom){s.dispatch=true;frame(s.nextRoom)}break;
 case 'chooseNew':
   if(session&&r.phase==='end'){transmit('choose',{game:r.game});closeRunner();r.phase='lobby';r.outcome=null}
   s.cat='all';goto('home');pages.querySelector('.collection').scrollIntoView({block:'start'});break;
 case 'choose':if(party.sharing){party.play(games[arg]);break}if(transmit('choose',{game:arg}))goto('lobby');break;
 case 'create':transmit('create',{game:arg});break;
 case 'picture':if(s.page==='detail'){modal('picture',arg);if(native&&games[s.detail].landscape&&!tablet())native.landscape(true)}break;
 case 'keyboard':{
   const m=session?.fx.mem;
   if(session?.g.id==='rabbit')return;
   if(!session?.g.flash||!m?.host||!m.loaded||!m.movie)return notice('请等待游戏载入');
   clearDialog();
   const game=session.g.id,typing=()=>!!m.movie?.typing?.();
   closeKeys=openGameKeyboard(game,(code,on)=>{
     if(m.done||(on&&m.frozen))return;
     if(on&&game==='blade'&&code==='KeyP'&&!typing()){
       if(m.menu==='pause')m.movie?.tap(210,210);
       else m.movie?.tap(486,12);
       return
     }
     m.movie?.rawKey(code,on)
   },()=>{closeKeys=null},{solo:!!session.solo,typing,resolve:code=>m.movie.hostKey(code)});
   break
 }
 case 'arrange':{
   const game=session?.g.id||s.detail;
   if(game==='rabbit'||!games[game]?.flash)return;
   modal('arrange',game);
   const field=game+'Keys';
   const save=value=>{
    if(!store('prefs',{...prefs,[field]:value}))return notice('设备空间不足，未能保存');
    prefs[field]=value;
    clearDialog();notice(value?'按键布局已保存':'已使用默认布局')
   };
   dialog.resize=game==='blade'?arrange(id('bladeArrange'),prefs.bladeKeys,session,save):
     arrangeFlash(id('flashArrange'),game,prefs[field],session,save);
   if(!session&&!tablet())native?.landscape(true);
   break
 }
 case 'myths':modal('myths',arg);break;
 case 'photo':if(dialog?.kind==='picture')modal('picture',(+dialog.arg+Number(arg)+3)%3);break;
 case 'profile':if(r)return notice('结束房间后可以修改昵称和头像');modal('profile');break;
 case 'nickname':{
   const form=id('profile-form');
   if(form)id('name').value=nickname(+(form.dataset.avatar??self.avatar),id('name').value);
   break
 }
 case 'avatar':{
   const f=id('profile-form');if(!f)return;
   const mask=trophies().find(q=>q.id===+arg)
   if(mask&&!mask.open){
     id('avatar-hint').textContent=mask.name+' · '+mask.hint;
     return
   }
   id('avatar-hint').textContent=heroName(+arg)+(mask?' · 已解锁':'');
   f.dataset.avatar=arg;
   document.querySelectorAll('.pick').forEach(b=>b.classList.toggle('chosen',b.dataset.action==='avatar/'+arg));
   break
 }
 case 'quality':{
   if(!['low','auto','high'].includes(arg)||prefs.quality===arg)return;
   prefs.quality=arg;store('prefs',prefs);
   const sheet=overlays.querySelector('.sheet'),top=sheet?.scrollTop||0;
   overlays.innerHTML=ui.dialog(settingsState(),'settings');
   overlays.querySelector('.sheet').scrollTop=top;desk.play('tap');buzz(9);break
 }
 case 'toggle':
   if(arg==='music'&&menuHeld&&s.page!=='play'){prefs.music=true;resumeMenu()}
   else prefs[arg]=!prefs[arg];
   if(arg==='perf'){
      carDiagnostics?.(prefs.perf);
      s.carHint=prefs.perf?'等待使用网易云':'已关闭';
      const label=id('carPerfHint');if(label)label.textContent=s.carHint;
      diagnostics.check();
      if(!prefs.perf)id('localVitals')?.remove();
      document.querySelector('[data-action="toggle/perf"]')?.setAttribute('aria-checked',String(prefs.perf));
      notice(prefs.perf?'已开启双人同步与网易云性能统计':'已停止上传本机性能统计')
   }
   if(arg==='fps30')native?.gameRefresh?.(s.page==='play'&&!prefs.fps30);setMusic();document.querySelector('[data-action="toggle/'+arg+'"]')?.classList.toggle('on',prefs[arg]);if(arg==='haptic')buzz(15);if(arg==='sfx')desk.play('bell');break;
 case 'join':case 'settings':case 'how':case 'badge':case 'practice':case 'menu':case 'emotes':
   if(a==='practice'&&(arg==='sand'||arg==='rabbit'))return startPractice(arg,0,false);
   if(a==='emotes'&&r?.solo)return s.manualSpectate&&live.panel();
   if(a==='menu'&&session?.finished)return;
   modal(a,arg);break;
 case 'sandShortcut':{
   const b=pages.querySelectorAll('.sand-options button')[arg];
   if(dialog?.kind==='menu'&&r?.game==='sand'&&b&&!b.disabled){clearDialog();b.click()}
   break
 }
 case 'close':closeDialog();break;
 case 'soloResume':startPractice(arg,0,true);break;
 case 'solo0':case 'solo1':startPractice(arg,a==='solo1'?1:0);break;
 case 'copy':
   if(!r)return;
   if(native){native.copy(r.code);notice('房间码已复制')}
   else if(navigator.clipboard)navigator.clipboard.writeText(r.code).then(()=>notice('房间码已复制')).catch(()=>notice('房间码 '+r.code));
   else notice('房间码 '+r.code);
   break;
 case 'ready':if(r)transmit('ready',{on:!r.players[r.seat].ready});break;
 case 'saveMode':if(r.restore)modal('overwrite');else transmit('mode',{restore:true});break;
 case 'resetSave':clearDialog();transmit('mode',{restore:false});break;
 case 'say':closeDialog();transmit('emote',{id:+arg});break;
 case 'quit':modal('leave');break;
 case 'returnLobby':endRound();break;
 case 'leave':
   // A call may have started since a result or exit sheet was drawn.
   if(r&&!r.solo&&phone.s){if(session)endRound();else modal('leave')}
   else leaveRoom();
   break;
 case 'leaveCall':if(dialog?.kind==='leave')leaveRoom();break;
 case 'again':if(r?.solo)startPractice(r.game,r.seat,!!practiceSlot(games[r.game]));else transmit('again',{on:!r.players[r.seat]?.ready});break;
 case 'appExit':leaveRoom(true);native?.exit();break;
 case 'resume':clearDialog();link.reconnect();break;
 case 'escape':leaveRoom();break;
 }
}
function back(){
 if(id('ny-update')?.open){id('ny-update').close();return}
 if(membership.locked())return native?.exit?.();
 if(bond.back())return;
 if(closeKeys){closeKeys();return}
 if(phone.s&&!phone.s.mini){phone.action('close');return}
 if(party.back())return;
 if(live.back())return;
 if(cinema.back())return;
 if(dialog)return closeDialog();
 if(session){if(session.finished)modal('end');else if(session.g.back?.(session.fx))return;else modal('menu');return}
 if(s.page==='reader'&&reader?.back?.())return;
 if(s.page==='day'&&unmountPage?.back?.())return;
 if(s.page==='station'){if(!unmountPage?.back?.())goto('my');return}
 if(s.page==='storage'){
  const cancel=pages.querySelector('.device-store dialog[open] [data-store=cancel]');
  if(cancel){cancel.click();return}
  return goto('my')
 }
 if(s.page==='studio')return goto('my');
 if(s.page!=='home')return goto(s.room&&s.page!=='lobby'&&s.page!=='detail'?'lobby':'home');
 if(s.room)return modal('leave');
 if(native)modal('exit')
}
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-action]');
 if(a){e.preventDefault();const [action,arg]=a.dataset.action.split('/');handle(action,arg,a)}
 else if(e.target.id==='scrim')closeDialog()
});
document.addEventListener('submit',e=>{
 e.preventDefault();
 if(e.target.id==='enter'){
   const code=id('code').value.trim().match(/(?:^|\D)([1-9][0-9]{5})(?:\D|$)/)?.[1];
   if(!code)return notice('请输入 6 位房间码');
   transmit('join',{code});
 }else if(e.target.id==='profile-form'){
   const name=Array.from(id('name').value.normalize('NFC').replace(/[^\p{L}\p{N}_. -]/gu,'').trim()).slice(0,10).join('');
   if(!name)return notice('请输入中文、字母或数字昵称');
   if(s.room)return notice('请先退出房间');
   self.name=name;self.avatar=+(e.target.dataset.avatar??self.avatar);
   if(!store('self',self))return notice('未能保存资料，请检查设备存储空间');
   link.reconnect();goto('my');notice('资料已更新')
 }
});
let swipe=null;
document.addEventListener('pointerdown',e=>{
 if(!hidden&&!cinema.active)desk.unlock();
 const b=e.target.closest('#lightbox');swipe=b?{x:e.clientX,y:e.clientY,at:now(),el:b}:null
},{capture:true,passive:true});
document.addEventListener('pointerup',e=>{
 if(swipe&&swipe.el.id==='lightbox'&&dialog?.kind==='picture'&&Math.abs(e.clientX-swipe.x)>42&&Math.abs(e.clientY-swipe.y)<77){
   handle('photo',e.clientX<swipe.x?1:-1)
 }
 swipe=null
},{passive:true});
document.addEventListener('keydown',e=>{if(e.key==='Escape'||e.key==='GoBack'){e.preventDefault();back()}});
function visibility(on){
 // Android sends multiple visible callbacks while it reparents the
 // existing WebView. Only a real return can clear a native handoff.
 if(hidden===!!on)return;hidden=!!on;
 if(!hidden){finishMusicLaunch();party.musicWindow(false)}
 unmountPage?.refreshMusic?.();
 if(hidden){bond.pause();party.stop(!party.linked);closeKeys?.();live.end(true);together();if(!cinema.local)cinema.end('',true);else if(cinema.pending)cinema.withdraw();phone.finish('',true)}
 session?.visibility(hidden);
 if(hidden||cinema.active)desk.suspend();else desk.resume();
 if(hidden)window.dispatchEvent(new Event('game-save-ready'));
 link.visibility(hidden,!!sharedRoom());diagnostics.check();
 if(!on){
  bond.sync();
  resize();
  if(native&&!cinema.active){
   const landscape=!!session?.g?.landscape||dialog?.kind==='arrange'||dialog?.kind==='picture'&&!!games[s.detail]?.landscape;
   if(native.appOrientation)native.appOrientation(party.tree?3:tablet()&&session?.g?.id!=='drift'?0:landscape?1:session?2:0);
   else native.landscape(landscape)
  }
 }
}
// Android moves the *same* WebView between the lobby and BT / XT. A late
// visibilitychange on detach can arrive after cinema.active was cleared.
// Once Android reports lifecycle state, only its foreground owner decides
// when the application itself was hidden. Browser builds still use the DOM.
let nativeVisibility=false;
document.addEventListener('visibilitychange',()=>{if(nativeVisibility||cinema.active||document.hidden&&(native?.capturePrompt?.()||native?.sandWindowVisible?.()===true))return;visibility(document.hidden)});
window.addEventListener('pagehide',()=>{
 // A detached or reattached Android WebView can issue pagehide even
 // after the media session has ended. Once the host owns visibility,
 // let its actual background notification revoke calls and sharing.
 // Browsers and Android before its first callback keep the fail-safe.
 if(nativeVisibility)return;
 visibility(true)
});
window.addEventListener('pageshow',()=>{if(!nativeVisibility)visibility(false)});
window.duoVisibility=on=>{nativeVisibility=!!native;visibility(on)};
window.duoBack=back;
goto('home',false);membership.start();link.connect();
if(dayNative){
 const enterDay=()=>{
  if(membership.locked())return;
  const target=dayNative('take');
  if(!target)return;
  if(session||cinema.active||s.room||party.tree){notice('请先结束当前活动，再打开日常');return}
  if(s.page!=='day')goto('day');
  unmountPage?.open?.(target)
 };
 window.addEventListener('duoDay',e=>{
  if(['dayOpen','dayResume'].includes(e.detail?.type))enterDay()
 });
 function openProfile(){
 if(membership.locked())return;
 enterDay();
 // Seed the widget after an in-place upgrade, even before visiting Day.
 if(s.page!=='day'&&!dayNative('pending')?.length)dayStore(self,()=>{},notice,{native:dayNative}).collect()
 }
 window.addEventListener('duoAuthorized',openProfile);openProfile()
}
if(typeof __DUO_BUILD__==='number'&&__DUO_BUILD__===191)newYearNotice({
 upgrade:prior!==firstInstall||installation?.hasBackup,
 locked:()=>membership.locked(),
 available:()=>!session&&!party.tree&&!cinema.active&&!dialog&&s.page==='home',
 open:()=>party.openTree()
});
if(typeof __PLAY_HOST__==='undefined')window.arcadeQA={party,live,cinema,get phone(){return phone},get session(){return session},get room(){return s.room},get game(){return session?.g},get page(){return s.page},link,frame,handle,visibility,startPractice,go:goto};
}
