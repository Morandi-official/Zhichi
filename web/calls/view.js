
import {volumeSliders} from './volume.js';
const paths={
 more:'M4 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
 video:'M5 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM17 10l5-3v10l-5-3',
 mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6',

 end:'M3 17 1 13q11-10 22 0l-2 4-5-2v-3a20 20 0 0 0-8 0v3Z',
 flip:'M4 10A8 8 0 0 1 18 6l2 3M20 4v5h-5M20 14A8 8 0 0 1 6 18l-2-3M4 20v-5h5',
 down:'M5 9l7 7 7-7',close:'M6 6l12 12M6 18 18 6',wave:'M4 10v4m4-9v14m4-12v10m4-14v18m4-12v6',
 speaker:'M3 9h4l6-5v16l-6-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14'
};
export function sign(k,off=false){return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/>'+(off?'<path d="M3 3L21 21"/>':'')+'</svg>'}
const button=(id,g,label,cls='',off=false)=>'<button type="button" data-cmd="'+id+'" class="'+cls+'" aria-label="'+label+'">'+sign(g,off)+'<span>'+label+'</span></button>';
const clock=t=>[Math.floor(t/60),Math.floor(t%60)].map(x=>String(x).padStart(2,'0')).join('∶');
export class CallView{
 constructor(command){
  this.root=document.createElement('div');this.root.id='duocall';
  this.root.hidden=true;
  this.root.innerHTML='<div class="cw-shell"><div class="cw-head"><div><b class="cw-title"></b><small class="cw-state"></small></div><button aria-label="收起" data-cmd="close"></button></div>'+
   '<div class="cw-stage"><video class="cw-remote" autoplay playsinline></video><canvas></canvas><div class="cw-silhouette">'+sign('wave')+'<b></b></div><video class="cw-me" muted autoplay playsinline></video><div class="cw-off"></div><div class="cw-corner"></div><div class="cw-move" role="button" aria-label="展开通话" tabindex="0"></div></div>'+
   '<section id="cw-settings" class="cw-settings" hidden><div class="cw-aux"></div>'+
   '<label class="cw-options"><span>发送画质</span><select aria-label="发送画质">'+
   [[0,'自动'],[2,'省流 · 360p'],[4,'高清 · 720p'],[5,'超清 · 1080p']].map(([i,v])=>'<option value="'+i+'">'+v+'</option>').join('')+
   '</select></label>'+volumeSliders()+'<small class="cw-codec" hidden></small></section><div class="cw-buttons"></div><p class="cw-message"></p></div>';
  document.body.append(this.root);
  const get=s=>this.root.querySelector(s);
  for(const name of ['shell','title','head','state','stage','remote','me','buttons','options','settings','aux','silhouette','message','corner','off','move'])this[name]=get('.cw-'+name);
  this.codec=get('.cw-codec');this.quality=get('select');this.quality.onchange=()=>command('tier'+this.quality.value);
  this.canvas=get('canvas');this.close=get('[data-cmd=close]');this.me.muted=true;
  this.root.addEventListener('click',e=>{
   const b=e.target.closest('[data-cmd]');
   if(b)command(b.dataset.cmd);
   else if(e.target===this.root)command('close')
  });
  // Keep the target in place until click, including on touch WebViews.
  this.move.addEventListener('click',e=>{
   if(this.mini&&!this.moved)command('expand')
  });
  this.move.addEventListener('keydown',e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();command('expand')}
  });
  this.move.addEventListener('pointerdown',e=>{
   if(!this.mini||this.drag)return;
   this.moved=false;const b=this.shell.getBoundingClientRect();
   this.drag={x:e.clientX,y:e.clientY,l:b.left,t:b.top,id:e.pointerId};
   this.move.setPointerCapture(e.pointerId)
  });
  this.move.addEventListener('pointermove',e=>{
   const d=this.drag;if(!d||d.id!==e.pointerId)return;
   const x=e.clientX-d.x,y=e.clientY-d.y;
   if(Math.hypot(x,y)>5)d.moved=true;
   if(d.moved){this.pos=[d.l+x,d.t+y];this.place()}
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])this.move.addEventListener(type,e=>{
   const d=this.drag;if(!d||d.id!==e.pointerId)return;
   this.drag=null;this.moved=d.moved||type!=='pointerup'
  });
  window.addEventListener('resize',()=>{
   this.pos=null;this.place();
   // Rotation can retain a landscape scroll offset in portrait. Only nudge
   // the tile if its new default would cover a playback button.
   if(this.mini&&!this.root.hidden)requestAnimationFrame(()=>{
    if(!this.pos)this.clearActions(document.querySelector('#pages .mini-music'))
   })
  });
  window.addEventListener('duoInsets',()=>this.place());
  if(globalThis.ResizeObserver){
   this.bounds=new ResizeObserver(()=>{if(this.mini&&this.pos)this.place()});
   this.bounds.observe(this.shell)
  }
 }
 // Only nudge the floating tile when a newly opened sheet would hide
 // its actions. Keep the normal drag position on either side of the sheet.
 clearActions(actions){
  if(!actions||this.root.hidden||!this.mini||this.drag)return;
  const b=this.shell.getBoundingClientRect(),a=actions.getBoundingClientRect();
  if(!a.width||b.right<=a.left||b.left>=a.right||b.bottom<=a.top||b.top>=a.bottom)return;
  const safe=window.duoSafeInsets||{};
  const above=a.top-(safe.top||0),below=innerHeight-(safe.bottom||0)-a.bottom;
  this.pos=[b.left,above>=below?0:innerHeight];
  this.place()
 }
 place(){
  const style=this.shell.style;
  if(!this.mini||!this.pos){style.left=style.top='';return}
  const a=window.duoSafeInsets||{};
  const rect=this.shell.getBoundingClientRect();
  style.left=Math.max((a.left||0)+4,Math.min(innerWidth-rect.width-(a.right||0)-4,this.pos[0]))+'px';
  style.top=Math.max((a.top||0)+4,Math.min(innerHeight-rect.height-(a.bottom||0)-4,this.pos[1]))+'px'
 }
 draw(s){
  this.mini=!!s?.mini;
  this.root.hidden=!s;
  if(!s){this.pos=null;this.drag=null;this.remote.srcObject=this.me.srcObject=null;this.canvas.width=1;return}
  const talk=s.phase==='talk',incoming=s.phase==='incoming',wait=s.phase==='wait';
  const docked=this.root.classList.contains('cw-browse-side');
  this.root.className=(docked?'cw-browse-side ':'')+(this.mini?'cw-mini ':'')+(s.playing?'cw-play ':'')+(talk?'cw-live':'cw-invite');
  const more=talk&&s.details&&!this.mini;
  this.root.classList.toggle('cw-more',!!more);
  this.place();
  this.close.setAttribute('aria-label',talk?'收起通话':'取消');
  this.close.hidden=incoming||wait;this.close.innerHTML=sign(talk?'down':'close');
  this.title.textContent=incoming?s.name+'邀请你视频通话':s.name;
  this.stage.hidden=!talk&&!wait;this.remote.hidden=s.relay||!s.peer.video||!talk;
  this.canvas.hidden=!s.relay||!s.peer.video;
  this.silhouette.hidden=!!(s.peer.video&&talk&&s.picture);
  this.silhouette.lastChild.textContent=!talk?'正在呼叫':!s.peer.video?s.name:'连接画面中';
  this.me.hidden=!s.camera;this.me.style.transform=s.front?'scaleX(-1)':'none';
  this.off.innerHTML=(s.muted?sign('mic',true):'')+(s.peer.mute?'<span>对方静音</span>':'')+(s.quiet?sign('speaker',true):'');
  this.buttons.innerHTML=incoming?
    button('reject','end','拒绝','cw-bye')+button('video','video','视频接听','cw-good'):
    talk?
     button('mic','mic',s.muted?'开麦':'静音',s.muted?'cw-offkey':'',s.muted)+
     button('camera','video',s.camera?'关视频':'开视频',s.camera?'':'cw-offkey',!s.camera)+
     button('more','more',more?'收起':'设置',more?'cw-selected':'')+
     button('end','end','挂断','cw-bye'):
     button('end','end','取消呼叫','cw-bye');
  this.root.querySelector('.duo-faders').hidden=!talk;
  this.settings.hidden=!more;
  this.aux.hidden=!more;
  this.aux.innerHTML=!more?'':(s.camera?button('flip','flip','翻转镜头'):'')+
    button('listen','speaker',s.quiet?'恢复声音':'静音对方',s.quiet?'cw-offkey':'',s.quiet);
  const motion=!!(s.android&&s.front&&s.camera&&(s.motionOffered||s.fastMotion));
  if(motion&&!this.fast){
   this.fast=document.createElement('option');this.fast.value='6';
   this.fast.textContent='高速前摄 · 720p（本次通话）';
   this.quality.appendChild(this.fast)
  }else if(!motion&&this.fast){this.fast.remove();this.fast=null}
  this.quality.value=String(motion&&s.fastMotion?6:s.tier);
  if(talk){
   const toggle=this.buttons.querySelector('[data-cmd=more]');
   toggle.setAttribute('aria-expanded',String(!!more));
   toggle.setAttribute('aria-controls','cw-settings')
  }
  this.message.hidden=talk||wait;
  this.message.textContent=incoming?'视频通话不会改变画面共享状态。':'请允许本次通话使用所需设备';
  this.update(s)
 }
 update(s){
  const time=clock(Math.max(0,(performance.now()-s.since)/1000));
  const path=s.relay?'服务器中继':!s.connected?'连接中':s.rtcSample?.turn?'加密中继':'实时通话';
  this.state.textContent=s.phase==='talk'?time+(s.details?' · '+path:'')+(s.camera&&s.details?' · '+['180p','360p','540p','720p','1080p'][s.quality]+' 上限':''):s.phase==='wait'?'等待对方接听':s.phase==='prepare'?'正在准备设备':'仅限当前房间的两个人';
  this.codec.hidden=!s.details||!s.videoPath;
  this.codec.textContent=s.videoPath||'';
  this.corner.textContent=s.phase==='talk'?time:'';
  const width=s.relay?this.canvas.width:this.remote.videoWidth;
  const height=s.relay?this.canvas.height:this.remote.videoHeight;
  this.stage.classList.toggle('cw-horizontal',!!(s.picture&&s.peer.video&&width>height*1.1))
 }
}
