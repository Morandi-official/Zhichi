// One direction, one binding, two devices. Only the relay decides who hosts.
// A reconnect can resume a lease. It must never issue another watch request.
const lease=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const scope=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validRole=x=>x==='guest'||x==='host';
const grantKey='follow-device-v1',stopKey='follow-stop-v1';
export class Bond{
 constructor(deps){
  Object.assign(this,deps);
  this.phase='idle';
  this.permission=this.read(grantKey);
  const stop=this.read(stopKey);
  if(lease(stop?.id)&&['revoke','stop','decline'].includes(stop.op))this.pendingStop={id:stop.id,op:stop.op}
 }
 get host(){return this.role==='host'}
 get watching(){return this.role==='guest'}
 get busy(){return this.phase!=='idle'}
 get active(){return this.phase==='active'}
 get sharing(){return this.active&&this.host}
 get online(){return this.supported&&this.link.hello&&!this.link.blocked}
 get allowed(){return scope(this.permission)}
 send(op,data={}){return !!(this.online&&this.link.send('bond',{op,...data}))}
 paint(){this.render?.(this)}
 clear(){
  this.phase='idle';this.id=this.role=this.approved=this.prompt=null;this.info=false;
  this.paint()
 }
 hello(m){
  this.ready=null;
  this.supported=m.bond===1;
  if(!this.supported){this.clear();return}
  this.sync();this.paint()
 }
 // The foreground check prevents an authorization screen or another device
 // under recovery from appearing as an available host.
 sync(){
  if(!this.online)return;
  if(this.pendingStop){
   const {id,op}=this.pendingStop;
   if(!this.send(op,{id}))return;
   this.pendingStop=null;this.store(stopKey,null)
  }
  const on=this.canShow()&&!(this.watching&&!this.active&&this.away());
  if(this.ready===on)return;
  if(this.send('ready',{on,...(this.id?{id:this.id}:{})}))this.ready=on
 }
 pause(offline=false){
  if(this.busy){
   this.approved=this.prompt=null;
   this.info=false;
   this.phase='paused'
  }
  this.ready=null;
  if(!offline)this.sync();
  this.paint()
 }
 watch(){
  if(this.host)return;
  if(this.busy)return this.stop();
  if(!this.online||!this.canShow()||this.away())return this.notice('连接恢复后再试');
  this.sync();
  if(!this.ready||!this.send('watch'))return this.notice('暂时无法连接搭档');
  this.role='guest';this.phase='request';this.info=false;this.cancelNext=false;this.paint()
 }
 revoke(){
  this.permission=null;this.store(grantKey,null);
  if(this.host)this.stop('revoke');
  else{this.info=false;this.paint()}
  this.notice('已撤回这台设备的共享授权')
 }
 stop(op='stop'){
  if(!this.busy)return;
  const id=this.id;
  if(id){
   this.rejected=id;
   if(!this.send(op,{id})){
    this.pendingStop={op,id};this.store(stopKey,this.pendingStop);
    if(this.online)this.link.ws?.close()
   }
  }else this.cancelNext=true;
  this.clear();this.onEnd()
 }
 answer(allow){
  if(this.phase!=='prompt'||!this.prompt)return;
  if(!allow||!this.canShow())return this.stop('decline');
  const {id,scope}=this.prompt;
  if(!this.send('accept',{id}))return this.stop('decline');
  this.approved=scope;this.prompt=null;this.phase='joining';
  if(this.permission!==scope&&this.store(grantKey,scope))this.permission=scope;
  this.paint()
 }
 grants(r){
  return !!(this.active&&this.online&&this.canShow()&&r?.bond===1&&r.bondId===this.id&&
    (this.host?r.seat===r.host&&scope(this.approved):this.watching&&r.seat!==r.host))
 }
 event(m){
  if(!this.supported||!this.link.hello)return;
  const {op,id,role}=m;
  if(op==='error'||op==='end'){
   if(id&&id!==this.id&&this.id||op==='error'&&this.active&&!id)return;
   if(this.busy){this.clear();this.onEnd()}
   if(m.text)this.notice(m.text);
   return
  }
  if(!lease(id)||!validRole(role))return;
  if(id===this.rejected||this.pendingStop?.id===id||this.cancelNext&&role==='guest'){
   this.rejected=id;this.cancelNext=false;
   if(op!=='active')this.send(role==='host'?'decline':'stop',{id});
   return
  }
  if(this.id&&id!==this.id||this.active&&op!=='paused')return;
  if(op==='waiting'&&role==='guest'){
   this.id=id;this.role=role;this.phase='waiting';this.paint();this.sync();return
  }
  if(op==='paused'){
   this.role=role;this.id=id;this.phase='paused';this.approved=this.prompt=null;
   this.onEnd();this.paint();return
  }
  if(op==='prompt'&&role==='host'&&scope(m.scope)){
   if(!this.canShow()){this.send('ready',{on:false});this.ready=false;return}
   if(this.phase==='joining'&&id===this.id&&m.scope===this.approved)return;
   this.id=id;this.role=role;this.info=false;this.cancelNext=false;
   this.phase='prompt';this.prompt={id,scope:m.scope,name:String(m.name||'绑定的搭档').slice(0,30)};
   if(this.permission===m.scope)this.answer(true);else this.paint();
   return
  }
  if(op==='active'){
   const allowed=role==='host'?this.phase==='joining'&&scope(this.approved)&&this.approved===m.scope:
     this.watching&&['waiting','paused','request'].includes(this.phase)&&!this.away();
   if(!allowed||!this.canShow()){
    this.send('stop',{id});this.clear();return
   }
   this.id=id;this.role=role;this.phase='active';this.info=false;this.paint()
  }
 }
 back(){
  if(this.phase==='prompt'){this.answer(false);return true}
  if(this.info){this.info=false;this.paint();return true}
  return false
 }
}

// The off switch sits in the hall. The very same control travels above the
// game, player and guest mirror. The host only sees a read-only indicator.
export function bondControls({call,layout}){
 let root,bar,toggle,dot,info,phone,prompt,caption,signature,gesture,offset;
 function reposition(){
  if(!offset||bar.hidden||!bar.classList.contains('bf-float'))return;
  const x=Math.min(innerWidth-bar.offsetWidth-6,Math.max(6,innerWidth*offset.x));
  const y=Math.min(innerHeight-bar.offsetHeight-6,Math.max(6,innerHeight*offset.y));
  bar.style.cssText='left:'+x+'px;top:'+y+'px;transform:none';
  layout()
 }
 function init(c){
  bar=document.createElement('div');bar.id='bondBar';
  bar.innerHTML='<button type="button" id="bondToggle" role="switch"><i></i><span></span></button>'+
   '<button type="button" id="bondCall" aria-label="视频通话"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="13" height="14" rx="3"/><path d="M15 10l6-4v12l-6-4Z"/></svg></button>'+
   '<button type="button" id="bondInfo" aria-label="共享说明与授权"><b>i</b></button>';
  [toggle,phone,info]=bar.children;caption=toggle.lastElementChild;dot=toggle.firstElementChild;
  toggle.onclick=()=>c.watch();
  info.onclick=()=>{c.info=!c.info;c.paint()};
  phone.onclick=()=>{if(c.active)call()};
  prompt=document.createElement('div');prompt.id='bondPrompt';prompt.hidden=true;
  prompt.setAttribute('role','dialog');prompt.setAttribute('aria-labelledby','bfTitle');
  prompt.innerHTML='<h3 id="bfTitle"></h3><p></p><div><button type="button"></button><button type="button"></button></div>';
  document.body.appendChild(prompt);
  prompt.lastChild.firstChild.onclick=()=>{
   if(c.phase==='prompt')c.answer(false);
   else if(c.host||c.allowed)c.revoke()
  };
  prompt.lastChild.lastChild.onclick=()=>{
   if(c.phase==='prompt')c.answer(true);
   else{c.info=false;c.paint()}
  };
  bar.addEventListener('pointerdown',e=>{
   if(!c.busy||!e.isPrimary||e.button!==0)return;
   const r=bar.getBoundingClientRect();
   gesture={x:e.clientX,y:e.clientY,l:r.left,t:r.top,id:e.pointerId};
   e.target.setPointerCapture?.(e.pointerId)
  });
  bar.addEventListener('pointermove',e=>{
   if(!gesture||e.pointerId!==gesture.id||!e.buttons)return;
   const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
   if(!gesture.moved&&Math.hypot(dx,dy)<7)return;
   gesture.moved=true;
   offset={x:(gesture.l+dx)/innerWidth,y:(gesture.t+dy)/innerHeight};reposition()
  });
  bar.addEventListener('click',e=>{
   if(gesture?.moved&&e.detail){e.preventDefault();e.stopImmediatePropagation()}
   gesture=null
  },true);
  bar.onpointercancel=()=>{gesture=null};
  window.addEventListener('resize',reposition)
 }
 return c=>{
  if(!root&&!c.supported)return;
  if(!root){root=c;init(c)}
  const slot=document.querySelector('#pages .library .apps h2');
  const container=c.busy?document.body:slot;
  if(container&&bar.parentElement!==container)container.appendChild(bar);
  bar.hidden=!c.supported||!container||c.phase==='prompt';
  bar.classList.toggle('bf-float',c.busy);
  bar.classList.toggle('bf-hall',!!slot&&c.active);
  if(!c.busy){offset=gesture=null;bar.style.cssText=''}
  const stalled=c.phase==='paused';
  const label=c.host?(stalled?'共享已暂停':c.active?'正在共享':'连接搭档中'):
   stalled?'等待重连 · 停止':c.active?'跟随中 · 停止':c.busy?'等待搭档 · 取消':'跟随搭档';
  caption.textContent=label;
  toggle.setAttribute('aria-checked',String(c.busy));
  toggle.disabled=c.host;
  toggle.setAttribute('aria-label',label);
  dot.className=c.host?'bf-dot':'';
  phone.hidden=!c.active;
  info.hidden=!c.host&&!c.allowed;
  const ask=c.phase==='prompt',show=ask||c.info;
  prompt.hidden=!show;
  if(show){
   prompt.firstChild.textContent=ask?'允许'+c.prompt.name+'跟随你吗？':'智齿画面共享';
   prompt.children[1].textContent='允许后，绑定的搭档可直接跟随你在智齿内的浏览、游戏和一起看，包含星空照片预览。仅限这对设备，可随时撤回。视频通话需另外接听。';
   prompt.lastChild.firstChild.textContent=ask?'暂不允许':'撤回授权';
   prompt.lastChild.lastChild.textContent=ask?'允许并记住':'知道了'
  }
  const key=[c.phase,c.role,show,c.supported,!!slot,c.allowed].join(':');
  if(signature!==key){signature=key;reposition();layout()}
 }
}
