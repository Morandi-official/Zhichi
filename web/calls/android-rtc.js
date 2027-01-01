// The room remains the sole signalling and consent authority. The native
// engine owns real-time tracks, audio and EGL, never room UI or storage.
import {native} from '../platform.js';
import {outputLevel} from './volume.js';
import {metric} from '../performance-fields.js';

export function nativeSupported(){
 try{return !!(native?.rtc && native.hasRtc?.())}catch{return false}
}
const signals=new Set(['ice','offer','answer']);
function mode(s,phone){
 return {video:!!s.camera,front:s.front,mute:!!s.muted,volume:s.quiet?0:outputLevel('call'),
  height:({2:360,4:720,5:1080})[s.tier]||0,hot:!!s.hot,
  motion:!!(s.fastMotion&&s.tier===4&&s.front&&s.camera),
  busy:!!(phone.urgent||performance.now()<s.slowUntil||s.playing&&phone.link?.lanes?.G?.busy),
  remoteVideo:!!s.peer?.video,
  stats:!!(phone.perfActive&&s.connected&&phone.ready)}
}
function number(value){return Math.round(value*100000)/100000}
export class AndroidRtc{
 constructor(phone,s){
  this.phone=phone;this.s=s;
  this.events=(id,op,data)=>{
   if(id===s.id&&phone.s===s&&s.android===this)this.event(op,data||{})
  };
  window.__duoRtc=this.events;
  this.resize=()=>this.place();
  this.resume=()=>{this.box=null;this.place()};
 }
 write(op,data={}){
  if(this.ended)return;
  native.rtc(this.s.id,op,JSON.stringify(data))
 }
 permit(){
  return new Promise((resolve,reject)=>{
   this.permitResult=ok=>{this.permitResult=null;ok?resolve():reject(Error('permission'))};
   this.write('permit',{arrival:false})
  })
 }
 connect(){
  const {s,phone}=this;
  const options=mode(s,phone);
  this.settings=JSON.stringify(options);
  this.started=true;
  this.write('start',{ice:phone.link.iceServers||[],caller:s.caller,options});
  this.deadline=setTimeout(()=>this.transfer(true),15000);
  window.addEventListener('resize',this.resize);
  window.addEventListener('duoInsets',this.resize);
  window.addEventListener('focus',this.resume);
  window.addEventListener('pageshow',this.resume);
  window.addEventListener('visibilitychange',this.resume);
  window.visualViewport?.addEventListener('resize',this.resize);
  window.visualViewport?.addEventListener('scroll',this.resize);
  phone.view.shell.addEventListener('scroll',this.resize,{passive:true});
  phone.view.move.addEventListener('pointermove',this.resize,{passive:true});
  if(globalThis.ResizeObserver){
   this.observer=new ResizeObserver(this.resize);
   this.observer.observe(phone.view.stage);
   this.observer.observe(phone.view.shell);
   this.observer.observe(phone.view.me)
  }
  if(globalThis.MutationObserver&&phone.view.root){
   // The browser pane can dock a call without resizing the viewport.
   this.docking=new MutationObserver(this.resize);
   for(const el of [phone.view.root,phone.view.shell])
    this.docking.observe(el,{attributes:true,attributeFilter:['style','class','hidden']})
  }
  this.place()
 }
 configure(){
  if(!this.started||this.switching||this.ended)return;
  const options=mode(this.s,this.phone),next=JSON.stringify(options);
  if(!options.stats)this.stats=this.pendingMetrics=null;
  if(next===this.settings)return;
  this.settings=next;
  this.write('configure',options)
 }
 sample(){
  const {s,phone}=this;
  if(!phone.perfActive||!s.connected||this.switching)return {};
  const m=this.stats&&performance.now()-this.at<4000?{...this.stats,...this.pendingMetrics}:{};
  this.pendingMetrics=null;
  return {...m,cPath:1,cHot:+!!s.hot,cLoad:+phone.congested,cTier:s.tier}
 }
 place(){
  if(!this.started||this.frame||this.switching||this.ended)return;
  this.frame=requestAnimationFrame(()=>{
   this.frame=0;
   if(!this.started||this.ended||this.switching)return;
   const {s,phone}=this,{stage,shell,me,corner}=phone.view;
   const w=window.innerWidth,h=window.innerHeight;
   if(!w||!h)return;
   const r=stage.getBoundingClientRect(),clip=shell.getBoundingClientRect(),lo=me.getBoundingClientRect();
   const label=[s.mini?corner.textContent:'',s.muted?'静音':'',s.peer.mute?'对方静音':'',s.quiet?'静音对方':''].filter(Boolean).join(' · ');
   // Measure the painted bounds, not offsetWidth alone. Tablet zoom
   // changes physical corner radii too. The shell border stays above
   // the scene in web mode; its native sibling must not cover it.
   const scale=clip.width&&shell.offsetWidth?clip.width/shell.offsetWidth:1;
   const border=(shell.clientLeft||0)*scale;
   const inset=(shell.clientTop||0)*scale;
   const radius=(parseFloat(getComputedStyle(s.mini?shell:stage).borderTopLeftRadius)||0)*scale;
   const box={vw:w,vh:h,mini:!!s.mini,x:r.left/w,y:r.top/h,w:r.width/w,h:r.height/h,
    mx:(lo.left-r.left)/w,my:(lo.top-r.top)/h,mw:lo.width/w,mh:lo.height/h,
    left:Math.max(0,r.left,clip.left+border)/w,top:Math.max(0,r.top,clip.top+inset)/h,
    right:Math.min(w,r.right,clip.right-border)/w,bottom:Math.min(h,r.bottom,clip.bottom-inset)/h,
    radius:Math.max(0,radius-(s.mini?border:0))/w,
    layer:!!(s.fastMotion&&s.motionActive&&s.front&&s.camera),
    local:!!s.camera,remote:!!(s.picture&&s.peer.video),mirror:s.front,label};
   for(const k in box)if(typeof box[k]==='number')box[k]=number(box[k]);
   const next=JSON.stringify(box);
   if(next!==this.box){this.box=next;this.write('position',box)}
  })
 }
 describe(){
  const a=this.stats;
  const label=this.s.fastMotion&&this.s.front&&this.s.camera?
   (this.s.motionActive?'Android 原生通话 · 高速前摄':'Android 原生通话 · 普通前摄'):'Android 原生通话';
  if(!a||!this.phone.perfActive||!this.s.connected)return label;
  if(performance.now()-this.at>=4000)return '正在更新通话数据…';
  const path=side=>{
   const w=a[side+'W'],h=a[side+'H'],fps=a[side+'Fps'];
   if(fps==null&&!(w&&h))return '';
   return [side==='cTx'?'发送':'接收',w&&h?Math.min(w,h)+'p':'',
    a[side+'Hw']===2?'硬件':a[side+'Hw']===3?'软件':'',
    fps!=null?Math.round(fps)+' 帧/秒':''].filter(Boolean).join(' ')
  };
  const rates=[this.s.camera&&path('cTx'),this.s.peer.video&&path('cRx')];
  // A delivered remote frame and a presented one are different measurements.
  const route=[this.s.fastMotion&&this.s.camera&&this.s.front?(this.s.motionActive?'高速前摄':'普通前摄'):'',
    this.s.camera&&a.cSrcFps!=null?'采集 '+Math.round(a.cSrcFps)+' 帧':'',
    this.s.picture&&this.s.peer.video&&a.cViewFps!=null?'显示 '+Math.round(a.cViewFps)+' 帧':'',
    a.cIce===2?'中继':a.cIce===1?'直连':'',
    a.cRtt!=null?'往返 '+Math.round(a.cRtt)+' ms':'',
    this.s.camera&&(a.cLimit===1?'编码受限':a.cLimit===2?'带宽受限':'')];
  return [rates,route].map(line=>line.filter(Boolean).join(' · ')).filter(Boolean).join('\n')||'Android 原生通话'
 }
 event(op,data){
  const {phone,s}=this;
  if(op==='permitted'||op==='denied'){
   if(this.permitResult)this.permitResult(op==='permitted');
   else if(op==='denied')phone.finish('无法恢复通话，请重新连接',true);
   return
  }
  if(op==='transferred'&&this.switching){
   this.close();s.android=null;
   phone.webRelay(s);return
  }
  if(!this.started||this.switching)return;
  if(signals.has(op)){phone.send(s,op,data);return}
  switch(op){
   case 'failure':this.transfer(true);return;
   case 'connected':
    clearTimeout(this.deadline);s.connected=true;phone.tune(s,true);return;
   case 'picture':this.seen=true;s.picture=!!s.peer.video;phone.draw();return;
   case 'blocked':
    s.fastMotion=s.motionActive=s.motionOffered=false;
    s.camera=false;native.cameraActive?.(false);this.configure();phone.announce(s);phone.draw();return;
   case 'limited':
    if(s.connected&&s.camera)s.rtcBusyUntil=performance.now()+2100;
    return;
   case 'senderRate':
    if(!s.camera||!s.connected||![30,60].includes(data.fps))return;
    s.sendFps=data.fps;native.cameraBudget?.(data.fps);return;
   case 'camera':
    // A newly opened lens or a camera-off request can overtake this event.
    if(typeof data.video==='boolean'&&data.video!==!!s.camera||
       typeof data.front==='boolean'&&data.front!==s.front)return;
    if(typeof data.fps==='number'){
     s.sendFps=data.fps;
     native.cameraBudget?.(s.sendFps>=50?60:30)
    }
    if(data.height)s.quality=data.height>=1080?4:data.height>=720?3:data.height>=540?2:1;
    if(data.video&&typeof data.motionOffered==='boolean'){
     s.motionOffered=data.motionOffered;
     s.motionActive=!!(s.fastMotion&&data.motionActive);
     if(s.fastMotion&&data.motionRequested&&!s.motionActive){
      // A fallback runs at ordinary 720p already. Reflect that in the
      // selector and let the user explicitly retry after pressure eases.
      s.fastMotion=false;
      this.configure();
      phone.notice?.('高速前摄暂不可用，已切回普通前摄')
     }
     if(s.details)phone.draw?.();
     this.place()
    }else if(data.video===false)s.motionActive=false;
    return;
   case 'stats':{
    if(!phone.perfActive||!s.connected)return;
    if(performance.now()-this.at>=4000)this.pendingMetrics=null;
    this.stats={};this.at=performance.now();
    for(const [k,v] of Object.entries(data))if(k.startsWith('c')&&metric(k,v))this.stats[k]=v;
    // Native polls run more often than paired uploads. A freeze in the
    // first second of the window must survive the next healthy poll.
    const pending=this.pendingMetrics??={};
    if(this.stats.cViewMax!=null)pending.cViewMax=Math.max(pending.cViewMax??0,this.stats.cViewMax);
    for(const key of ['cFreezeN','cNackN','cPliN']){
     if(this.stats[key]!=null)pending[key]=Math.min(65535,(pending[key]??0)+this.stats[key])
    }
    s.rtcSample={turn:data.cIce===2};
    if(data.cLimit===1||data.cLimit===2)s.rtcBusyUntil=this.at+2100;
    return
   }
   case 'pressure':s.rtcSpeechUntil=performance.now()+2100;return;
  }
 }
 transfer(notify){
  if(this.switching||this.ended||this.s!==this.phone.s)return;
  this.switching=true;
  clearTimeout(this.deadline);
  this.s.connected=false;this.stats=null;
  if(notify)this.phone.send(this.s,'fallback');
  this.deadline=setTimeout(()=>{
   if(this.phone.s===this.s)this.phone.finish('设备未能切换通话模式，请重试',true)
  },7500);
  this.write('transfer')
 }
 close(){
  if(this.ended)return;
  this.permitResult?.(false);
  clearTimeout(this.deadline);
  if(this.frame)cancelAnimationFrame(this.frame);
  window.removeEventListener('resize',this.resize);
  window.removeEventListener('duoInsets',this.resize);
  window.removeEventListener('focus',this.resume);
  window.removeEventListener('pageshow',this.resume);
  window.removeEventListener('visibilitychange',this.resume);
  window.visualViewport?.removeEventListener('resize',this.resize);
  window.visualViewport?.removeEventListener('scroll',this.resize);
  this.docking?.disconnect();
  this.observer?.disconnect();
  this.phone.view.shell.removeEventListener('scroll',this.resize);
  this.phone.view.move.removeEventListener('pointermove',this.resize);
  if(window.__duoRtc===this.events)delete window.__duoRtc;
  this.write('end');this.ended=true
 }
}
