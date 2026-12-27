import {playbackGain} from '../../gain.js';
import {layout,paint,press,reset,overprint} from './pad.js';
import {Uplink,Downlink} from './media.js';
import {cabinet} from './cabinet.js';
import {river} from './river.js';
import {isTablet} from './tablet.js';
import {bindKeyboard,mergeKeys} from './keyboard.js';
import {assist,flavourTap,cancelFlavour} from './menus.js';

const shellFor=id=>id==='rabbit'?river:cabinet[id];
const merged=fx=>mergeKeys(fx.net?.game,fx.mem.pad?.mask||0,fx.mem.keyboard?.mask||0);
const congested=fx=>!!fx.net?.pressured?.()||performance.now()<fx.mem.downlink?.slowUntil;
const packet=fx=>congested(fx)?{k:mask(fx),slow:1}:{k:mask(fx)};
const mask=fx=>merged(fx)|(fx.mem.downlink?.decoder?256:0);
// The parent RAF runs before the movie iframe. On a busy device a
// delayed RAF does not mean the previous picture has changed. Sample
// immediately without notifications, or resume only if they disappear.
const hasMovieFrame=(id,m,now)=>!!m.presented&&now-m.presented<(id==='blade'?750:100);
function scanBlade(m){
 m.testAt=0;m.scanUntil=performance.now()+1800
}
function applyInput(id,fx,cancel){
 const m=fx.mem;
 if(!m.host){
  const a=packet(fx),bits=a.k&255;
  if(!cancel&&bits!==(m.sent||0)){
   // Do not postpone the next decoder presentation just because the
   // guest's stick HUD was drawn within the last five milliseconds.
   m.quickUntil=performance.now()+200;
   // Blade releases can share a movie tick with their preceding press.
   // A release must not overwrite the press that started the measurement.
   if(fx.net?.perf&&(id!=='blade'||bits&~(m.sent||0)))a.paint=1
  }
  m.sent=bits;
  return a
 }
 let bits=merged(fx),old=m.sent||0;
 m.sent=bits;
 if(id==='blade'&&(bits&64)&&!(old&64))scanBlade(m);
 if(id==='blade'&&m.menu!=='pause'){
  if((bits&64)&&!(old&64))m.movie?.tap(486,12);
  bits&=191
 }
 if(id==='papa'){
  // In the supplied movie P is declared but only the HUD opens the menu.
  if((bits&128)&&!(old&128))m.movie?.tap(35,397);
  bits&=127
 }
 m.movie?.pad(0,bits,cancel)
}
function mount(id,m,fx){
 const frame=document.createElement('iframe');
 frame.width=m.width;frame.height=m.height;frame.tabIndex=-1;
 frame.setAttribute('aria-hidden','true');frame.setAttribute('allow',"camera 'none'; microphone 'none'");
 frame.style.cssText='position:fixed;left:0;top:0;border:none;pointer-events:none;opacity:0.001;z-index:-10';
 m.frame=frame;
 frame.onload=async()=>{
  if(m.done||m.frame!==frame)return;
  try{
   m.keyboard?.attach(frame.contentWindow);
   const movie=m.movie=frame.contentWindow.duoMovie;
   movie.mute(m.mute);movie.volume(playbackGain(fx.net.gameVolume?.()??1));
   movie.freeze(m.frozen);
   await movie.load(id,m.up||m.liveUp?(v,r)=>(m.up||m.liveUp)?.sound(v,r):null,surface=>{
    if(m.done||m.frozen||m.frame!==frame||!m.loaded)return;
    m.presented=performance.now();
    // Submit first so remote encoding can overlap local HUD composition.
    (m.up||m.liveUp)?.video(surface,m.presented,fx.rtt,true);
    if(m.context&&!fx.net.prefs.fps30){
     const c=m.context;
     c.save();
     try{paintFrame(id,c,fx,surface,m.info,m.presented)}finally{c.restore()}
    }
   });
   if(m.done||m.frame!==frame)return;
   // A slow WASM compile can outlast the optional retry prompt. The
   // current iframe still owns a successful load, so clear that prompt.
   m.loaded=true;m.error=false;
   movie.wake()
  }catch{if(m.frame===frame)m.error=true}
 };
 frame.src='flash/runtime.html';
 document.body.appendChild(frame)
}
function begin(id,s,fx,now){
 const m=fx.mem;m.host=fx.solo||s.host===fx.seat;m.start=now;
 if(id!=='rabbit')m.keyboard=bindKeyboard(id,{
  host:m.host,enabled:()=>!m.done&&!m.frozen&&(!m.host||m.loaded)&&fx.net.canInput(),
  send:(_,cancel)=>{
   if(m.done)return;
   if(m.host)m.movie?.wake();
   const msg=applyInput(id,fx,cancel);
   if(msg)fx.net.act(msg)
  }
 });
 const shell=shellFor(id);
 m.width=shell?.width||550;m.height=shell?.height||(id==='ice'?550:400);
 m.mute=fx.net.prefs.music===false;m.frozen=false;
 m.freeze=stop=>{
  if(m.frozen===stop)return;
  m.frozen=stop;m.movie?.freeze(stop);
  if(stop){cancelFlavour(m);m.lastStatus=undefined;m.keyboard?.reset();reset(fx);m.remote=m.sent=0}
  else{m.up?.refresh();m.downlink?.refresh();m.repeat=0}
 };
 if(m.host){
  if(!fx.solo)m.up=new Uplink(fx.net,m.width,m.height);
  m.netInput=msg=>{
   if(msg.t==='refresh'){m.up?.refresh(true);return}
   if(m.frozen||!Number.isInteger(msg.k))return;
   if(msg.slow===1&&m.up)m.up.peerUntil=performance.now()+2200;
   const pick=msg.k&255;
   // Never interpret a late flavour selection as an up/down key.
   if(id==='ice'&&pick>=129&&pick<=131){
    flavourTap(m,[343,396,448][pick-129],175);
    m.up?.codec(!!(msg.k&256));
    return
   }
   m.lastPad=performance.now();m.remote=msg.k&(id==='box'?127:id==='blade'?191:63);
   // Inject the control before any codec negotiation or reconfiguration.
   const q=m.loaded&&msg.q;
   if(id==='blade'&&q){
    // The movie bridge can defer a repeated attack to a later tick.
    // Do not label a picture before the key reaches the player.
    m.movie?.pad(1,m.remote,false,()=>m.up?.markInput(q))
   }else{
    m.movie?.pad(1,m.remote);
    if(q)m.up?.markInput(q)
   }
   m.up?.codec(!!(msg.k&256))
  };
  mount(id,m,fx)
 }else{
  m.downlink=new Downlink(fx.net,fx);
  // Present at decoder completion on the desynchronized canvas. Parent
  // RAF still owns input, session logic, HUD changes and catch-up after a
  // burst. Never run the game step or inject controls from a decoder task.
  m.downlink.present=(img,now)=>{
   const c=m.context;
   if(!c||m.frozen||m.done||fx.net.prefs.fps30||
      now-m.drawAt<5&&!(now<m.quickUntil))return;
   c.save();
   try{paintFrame(id,c,fx,img,m.info,now)}finally{c.restore()}
  };
  m.repeat=0;m.downlink.refresh()
 }
}
function banner(c,l,y,message,ice){
 if(!message)return;
 c.save();
 const x=l.x+l.w/2;
 c.textAlign='center';c.textBaseline='middle';c.font='bold 26px sans-serif';
 const w=Math.min(l.w-10,c.measureText(message).width+48);
 c.fillStyle=ice?'rgba(10,28,70,.91)':'rgba(37,17,22,.91)';
 c.fillRect(x-w/2,y-24,w,48);
 c.fillStyle=ice?'#aafcff':'#ffde89';
 c.fillText(message,x,y+1,w-22);c.restore()
}
export function draw(id,c,s,fx){
 const m=fx.mem,now=performance.now(),ice=id==='ice';
 const W=fx.width||1280,H=fx.height||720,safe=fx.safe,keys=fx.net.prefs[id+'Keys'];
 const panel=shellFor(id);
 const prev=m.geom,tablet=isTablet();
 if(!prev||tablet!==!!prev.tablet||W!==prev.W||H!==prev.H||keys!==prev.keys||safe?.left!==prev.left||
    safe?.cutout!==prev.cutout||safe?.right!==prev.right||safe?.top!==prev.top||safe?.bottom!==prev.bottom){
  m.layout=panel?panel.fit(W,H,safe,keys):layout(id,W,H,safe,keys);
  m.geom={W,H,keys,tablet,...safe};
  panel?.placeButtons?.(c.canvas.parentElement,m.layout)
 }
 const l=m.layout;
 if(!m.start&&fx.running)begin(id,s,fx,now);
 const info={host:s.host===fx.seat,latency:fx.rtt*1000,sound:!m.mute};
 if(!m.start){paint(c,id,fx,l,info);overprint(c,l,fx);return}
 const d=m.downlink;
 if(d){
  // Keep the capability bit and held keys fresh after reconnection.
  if(d.interactive)d.serviceInteractive(now,m.start);
  const slow=congested(fx);
  if(now>=m.repeat||m.vp!==!!d.decoder||slow!==m.slow){
   m.slow=slow;m.vp=!!d.decoder;m.repeat=now+750;fx.net.act(packet(fx))
  }
  if(!d.interactive&&now-(d.lastAt||m.start)>1250){
   d.requestKey();
   if(d.firstVideo&&now-Math.max(d.lastAt,d.firstVideo)>4400&&d.decoder)d.fallback()
  }
 }else if(m.remote&&now-m.lastPad>2000){
  m.movie?.pad(1,0);m.remote=0
 }
 // The host never sends physical controls over its own seat. Reuse
 // that snapshot field for the remote HUD, independent of guest input.
 if(id==='blade'){
  if(m.host&&m.loaded){
   m.statue=m.movie.statue(0);
   const status=m.movie.statue(1);
   if(!fx.solo&&m.lastStatus!==status){
    m.lastStatus=status;fx.net.act({k:256+status})
   }
  }else if(d){
   const val=s.keys?.[s.host];
   m.statue=val===257?1:val===258?2:0
  }
 }
 if(ice){
  if(m.host&&m.loaded){
   m.popup=m.movie.popup();
   const status=m.popup?1:0;
   if(!fx.solo&&m.lastStatus!==status){
    fx.net.act({k:256+status});m.lastStatus=status
   }
  }else if(d)m.popup=s.keys?.[s.host]===257?'guest':''
 }
 const img=d?d.image:m.loaded&&m.movie?.surface();
 m.context=c;m.info=info;
 if(m.host){
  if(img&&!m.error){
   // Fallback for Canvas or lost WebGL presentation notifications.
   if(!hasMovieFrame(id,m,now))(m.up||m.liveUp)?.video(img,now,fx.rtt);
   if(!panel)assist(id,m,img,now,fx.solo);
   if(id==='blade'&&['map','bladeTitle','bladeCount'].includes(m.menu)&&
     (m.statue||m.lastStatus))m.movie.clearStatues()
  }
 }
 paintFrame(id,c,fx,img,info,now)
}
function paintFrame(id,c,fx,img,info,now){
 const m=fx.mem,d=m.downlink,l=m.layout,ice=id==='ice';
 // Do not repaint static game frames at the display refresh rate.
 // A relocated stick or a touch still gets immediate visual feedback.
 const waiting=!img||m.error;
 if(!waiting||id==='blade'){
  // Ruffle normally notifies us on each draw. A WebView without
  // notifications should sample Blade at its movie rate, too.
  const timedHz=id==='blade'?30:60;
  const p=m.pad,stamp=waiting?null:d?img:hasMovieFrame(id,m,now)?m.presented:Math.floor(now/(1000/timedHz));
  const hud=[m.popup,m.statue,l.tablet&&m.menu,p?.mask,p?.aim,p?.floating?.x,p?.floating?.y,
   Math.round((p?.dx||0)*150),Math.round((p?.dy||0)*150),m.mute,info.latency,
   c.canvas.width,c.canvas.height,now<m.noteUntil,d&&now-d.lastAt>1450,
   waiting&&m.error,waiting&&now-m.start>22000].join('/');
  // Leave the last image in place during startup and link gaps. All HUD
  // changes still draw immediately, including input and retry prompts.
  const keep=id==='blade'?750:95;
  if(stamp===m.drawn&&m.drawLayout===l&&m.hud===hud&&now-m.drawAt<keep)return;
  // Exclude loading screens and HUD redraws reusing the same picture.
  if(!waiting&&stamp!==m.drawn)(m.up||m.liveUp||d)?.net?.perf?.paint(now);
  m.drawn=stamp;m.drawLayout=l;m.hud=hud;m.drawAt=now
 }
 paint(c,id,fx,l,info);
 if(m.error||!img){
  const slow=!d&&now-m.start>22000;
  overprint(c,l,fx);
  banner(c,l,l.y+l.h/2,m.error?'载入失败，点此重试':d?'正在连接房主画面…':
    slow?'载入较慢，请稍候或点此重试':'正在载入游戏…',ice);
  return
 }
 c.imageSmoothingEnabled=!ice;
 c.drawImage(img,l.x,l.y,l.w,l.h);
 if(d?.imageQ&&img===d.image){d.net.perf?.presented?.(d.imageQ);d.imageQ=0}
 overprint(c,l,fx);
 if(d&&now-d.lastAt>1450)banner(c,l,l.y+l.h/2,'正在恢复画面…',ice);
 else if(now<m.noteUntil)banner(c,l,l.y+42,m.popup==='guest'?'等待房主确认':'房主负责菜单与选关',ice)
}
export function touch(id,s,e,fx){
 const m=fx.mem,l=m.layout;
 if(!l||!m.start||m.frozen)return;
 if(e.type==='down')m.movie?.wake();
 const slow=m.host&&!m.loaded&&performance.now()-m.start>22000;
 const bits=(m.error||slow)&&id==='rabbit'?undefined:l.panel?l.panel.touch(fx,l,e):press(id,fx,l,e);
 if(bits==='sound'){m.mute=!m.mute;m.movie?.mute(m.mute);return}
 if(bits==='defer')return;
 if(bits!==undefined&&bits!=='tap'){
  return applyInput(id,fx,e.type==='cancel')
 }
 if((e.type!=='down'&&bits!=='tap')||e.x<l.x||e.x>l.x+l.w||e.y<l.y||e.y>l.y+l.h)return;
 const x=(e.x-l.x)/l.w*m.width,y=(e.y-l.y)/l.h*m.height;
 if(m.host){
  if(m.error||slow){
   m.movie?.end();m.frame.remove();m.start=performance.now();m.loaded=false;m.error=false;
   mount(id,m,fx);return
  }
  if(id==='blade')scanBlade(m);
  if(m.menu==='bladeCount'||m.menu==='iceCount')m.manual=true;
  if(id==='ice'){
   m.scanUntil=performance.now()+1800;
   if(!fx.solo&&flavourTap(m,x,y))return
  }
  m.movie?.tap(x,y)
 }else if(id==='ice'&&x>=306&&x<=486&&y>=99&&y<=251){
  return {k:(mask(fx)&256)+129+(x<370?0:x<422?1:2)}
 }else m.noteUntil=performance.now()+1550
}
export function dispose(fx){
 const m=fx.mem;m.done=true;cancelFlavour(m);m.keyboard?.dispose();reset(fx);
 m.up?.close();m.downlink?.close();
 try{m.movie?.end()}finally{m.frame?.remove()}
}
