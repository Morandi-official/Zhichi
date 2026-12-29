import {key,esc,native,now,icon as I} from './platform.js';
import {BrowseViewport} from './browse-viewport.js';
import {BrowseVideo} from './browse-video.js';
import {PlaybackMeter,stalled} from './cinema-meter.js';
import {CinemaDock} from './cinema-dock.js';
import {Follower,project,publish,media,xtId,hgId,RoomTime} from './cinema-sync.js';
const btn=(op,name,cls='')=>'<button data-bt="'+op+'" class="'+cls+'">'+name+'</button>';
const box=(product,title,desc,actions,other='')=>'<section class="bt-box"><span class="bt-ticket">'+I('play',15,true)+' '+product+' · 一起看</span><h2>'+title+'</h2><p>'+desc+'</p><div class="bt-actions">'+actions+'</div>'+other+'</section>';
const label={pair:'双端缓存 · 已同步',cache:'伙伴使用本机缓存',busy:'伙伴正在缓冲',sync:'伙伴已跟上',error:'伙伴暂时无法播放',open:'伙伴正在打开视频',live:'同看直播',back:'伙伴已退出播放'};
const ident=s=>Uint8Array.from(s.match(/../g),hex=>parseInt(hex,16));
const supported=()=>!!native?.cinema;
// A bounded ring, discarded at each report/opt-out. Sort only on report.
function sample(pool,field,value){
 const a=pool[field]||(pool[field]=[]);
 a[(a.cursor||0)&1023]=value;
 a.cursor=(a.cursor||0)+1
}
function p95(out,key,a){
 if(a?.length>=4)out[key]=Math.min(60000,Math.round(a.sort((x,y)=>x-y)[Math.ceil(.95*a.length)-1]))
}

// Small receipt identifying an already displayed image. It never authenticates
// the sender. Authorization and session isolation are enforced by the hub.
function pictureId(b){
 let h=1;
 for(let i=17;i<b.length;i++)h=Math.imul(h^b[i],16777619);
 return b.length+'-'+(h>>>0)
}

export class Cinema {
 constructor(link,room,phone,notice,action,quiet){
  Object.assign(this,{link,room,phone,notice,action,quiet});
  this.hg=false;this.xt=false;this.clock=new RoomTime();this.follow=new Follower();
  this.el=document.createElement('div');this.el.id='cinema';this.el.hidden=true;
  document.body.append(this.el);
  this.el.onclick=e=>{
   const b=e.target.closest('[data-bt]');
   if(b?.dataset.bt==='menu'&&!this.dock?.tap())return;
   if(b)this.command(b.dataset.bt);
   else if(e.target===this.el&&!this.active)this.back()
  };
  window.duoBT=(sid,k,value,local)=>{if(this.active&&sid===this.nativeSid)this.receive(k,value,local)};
  const resize=()=>{this.dock?.resize();this.viewport?.resize()};
  window.addEventListener('resize',resize);
  window.addEventListener('duoInsets',resize);
  window.addEventListener('blur',()=>{if(this.dock?.drag)this.dock.cancel()});
  const observer=new MutationObserver(()=>this.layout());
  observer.observe(this.phone.view.root,{attributes:true,attributeFilter:['class','hidden']});
  observer.observe(this.phone.view.shell,{attributes:true,attributeFilter:['style']});
 }
 call(k,v=''){
  if(this.nativeSid)native?.cinema?.(this.nativeSid,k,typeof v==='string'?v:JSON.stringify(v))
 }
 send(op,d){return !this.local&&this.link.send('cinema',{sid:this.sid,op,d})}
 data(kind,d={}){return this.send('data',{...d,kind})}
 modal(content){
  this.el.className='bt-sheet';this.el.innerHTML=content;this.el.hidden=false;
  this.phone?.view?.clearActions?.(this.el.querySelector('.bt-actions'))
 }
 // Both independent players exchange public identifiers, never cookies or stream URLs.
 get product(){return this.hg?'红果 TV':this.xt?'XT':'BT'}
 choose(channel){
  this.hg=channel==='hg';
  this.xt=this.hg||channel===true||channel==='xt'
 }
 get channel(){return this.hg?'hg':this.xt?'xt':undefined}
 accepts(id){return this.hg?hgId(id):this.xt?xtId(id):!xtId(id)&&!hgId(id)}

 // The paired session controller owns this switch. Neither public media
 // IDs nor native labels enter a counter or a telemetry result.
 set perfActive(on){
  if(!on||!this.perfOn)this.playerMeter=this.driftWindow=this.perfWindow=null;
  this.perfOn=!!on;
  this.syncPlayerStats()
 }
 get perfActive(){
  return !!(this.perfOn&&this.active&&this.agreed&&!this.local&&!this.hide&&!this.protected)
 }
 syncPlayerStats(){
  const on=!!(this.nativeSid&&this.perfActive&&!this.xt&&this.mode==='player'&&!this.skipped);
  if(on!==!!this.monitorPlayer){
   this.monitorPlayer=on;this.call('playerStats',on?'1':'0')
  }
 }
 browseStats(t){
  if(!this.perfActive||this.mode!=='browse')return null;
  const epoch=this.video?.epoch||0;
  if(this.perfWindow?.epoch!==epoch){
   this.perfWindow={epoch,since:t,frames:0,bytes:0,ack:0,acks:0,delay:0,timed:0};
  }
  return this.perfWindow
 }
 perfCapture(hz,bridge,binary){
  const s=this.perfActive&&this.perfWindow;
  if(!s||!s.epoch||s.epoch!==this.video?.epoch||!this.host)return;
  s.cap=hz;s.bridge=(s.bridge||0)+bridge;s.captured=(s.captured||0)+1;
  if(binary)s.binary=true
 }
 perfReceipt(ms){
  const s=this.perfActive&&this.perfWindow;
  if(s&&s.epoch===(this.video?.epoch||0)&&Number.isFinite(ms)&&ms>=0){
   s.ack+=ms;s.acks++;sample(s,"receipts",ms)
  }
 }
 perfArrival(seq,bytes){
  if(!this.perfActive)return;
  const t=now(),s=this.browseStats(t);
  if(!s)return;
  // Fixed storage across decoder startup, lost deltas and coalesced draws.
  // Sequence tags prevent old samples being reused after a wrap.
  const slots=s.arrivals||(s.arrivals=new Float64Array(64)),i=(seq&31)*2;
  slots[i]=seq;slots[i+1]=t;s.bytes+=bytes
 }
 perfSample(){
  const t=now(),ms=v=>Math.min(60000,Math.round(Math.abs(v)));
  const s=this.browseStats(t),drift=this.driftWindow;
  this.driftWindow=null;
  if(!s){
   this.perfWindow=null;
   if(!this.perfActive||this.mode!=='player'||this.skipped)return {};
   const r=this.follow.ref,p=this.host?this.sent:this.recent;
   const stale=!p||!(t-p.at<2300)||!this.host&&(!r||p.id!==r.id||!(t-r.received<2300));
   const out={bMode:3,bStall:+(stale||stalled(p)||!this.host&&stalled(r))};
   this.playerMeter?.write(out,t);
   if(!this.host&&!out.bStall&&Number.isFinite(this.follow.drift)){
    out.bDrift=ms(this.follow.drift);p95(out,'bDriftP95',drift)
   }
   return out
  }
  const avc=!!s.epoch,dt=t-s.since;
  const out={bMode:avc?2:1,bCodec:avc?1:3,bHw:0,bStall:+!!(this.stalled||this.waitSince)};
  if(s.w&&s.h){out.bW=s.w;out.bH=s.h}
  if(avc){
   if(this.host){
    // BtEncoder.activeCodec() is populated only after the first output
    // from an isHardwareAccelerated() encoder. Never forward the name.
    if(native?.browseCodec?.())out.bHw=2;
    if(this.video.actual>0)out.bTarget=this.video.actual
   }else if(this.video.decoder&&this.video.hardware)out.bHw=1
  }
  // Avoid a nonsensical instantaneous rate just after changing streams.
  if(dt>=250){
   out.bFps=Math.min(240,Math.round(s.frames*10000/dt)/10);
   out.bKbps=Math.min(200000,Math.round(s.bytes*8/dt))
  }
  if(s.timed)out[this.host?'bAge':'bDraw']=ms(s.delay/s.timed);
  if(s.acks)out.bAck=ms(s.ack/s.acks);
  if(s.captured){
   out.bCap=s.cap;out.bBinary=+!!s.binary;out.bBridge=ms(s.bridge/s.captured)
  }
  // Screen capture deliberately stops on still pages. Keep wall FPS too.
  if(s.moves>=8&&s.elapsed>0)out.bMotionFps=Math.min(240,Math.round(s.moves*10000/s.elapsed)/10);
  p95(out,this.host?'bAgeP95':'bDrawP95',s.delays);p95(out,'bAckP95',s.receipts);
  s.delays=s.receipts=null;s.moves=s.elapsed=s.bridge=s.captured=0;s.binary=false;
  s.since=t;s.frames=s.bytes=s.ack=s.acks=s.delay=s.timed=0;
  return out
 }
 get terms(){
  if(this.hg)return '<small class="bt-terms">红果 TV · 非官方开源客户端，随智齿组合更新。</small>';
  return '<small class="bt-terms">'+(this.xt?'XT 仅供个人学习与设备测试。请使用自己的账号，遵守平台条款。':'BT 仅供学习研究，原作者要求安装后 24 小时内卸载本版。')+'</small>'
 }
 prepared(){return this.hg?native?.hgReady?.()===true:this.xt?native?.xtReady?.()===true:native?.cinemaReady?.()===true}
 invite(){return this.link.send('cinema',{op:'invite',...(this.channel?{app:this.channel}:{})})}
 firstVisit(guest=false){
  const app=this.product;
  this.modal(box(app,'先单独打开一次 '+app,
    (guest?'本次未加入。':'')+'请阅读 '+app+' 的使用须知，当前页面仅自己可见。'+(guest?'完成后请房主重新邀请。':'可从浮动菜单退出。'),
    btn('local','单独打开 '+app,'bt-main')+btn('close','返回'),this.terms))
 }
 intro(channel=false){
  if(this.sid||this.offered)return;
  this.choose(channel);
  if(!supported()||this.hg&&!native?.hgReady||this.xt&&!this.hg&&!native?.xtReady){
   this.modal(box(this.product,'请在新版安卓客户端打开','此设备暂不支持 '+this.product+'。',btn('close','知道了')));return
  }
  if(!this.prepared())return this.firstVisit();
  this.command('local')
 }
 command(op){
  const r=this.room();
  switch(op){
   case 'invite':
    if(!r||r.seat!==r.host||this.sid||!supported())return;
    this.offered=true;
    if(!this.invite()){this.offered=false;this.notice('房间连接已断开')}
    else if(!r.bond)this.modal(box(this.product,'正在发送邀请','',btn('close','取消')));
    return;
   case 'accept':
    if(!this.sid||this.host||this.active)return;
    this.agreed=true;this.link.send('cinema',{op:'accept',sid:this.sid,...(this.channel?{app:this.channel}:{})});return;
   case 'local':
    if(this.sid||!supported())return;
    if(r?.players[r.seat]?.ready)this.link.send('ready',{on:false});
    this.sid=key();this.local=true;this.host=false;this.begin();return;
   case 'share':
    if(!this.local||!this.privatePeer()?.cinema||!this.prepared()||!this.surface||this.pending)return;
    if(this.invite()){
     this.pending={code:r.code,ws:this.link.ws,sent:now()};
     this.expand(false);this.privatePulse(now())
    }
    return;
   case 'cancel':
    if(!this.local||!this.pending)return;
    this.withdraw();this.expand(false);this.privatePulse(now());return;
   case 'end':case 'close':this.end('',true);return;
   case 'call':
    if(this.active)this.expand(false);else this.end();
    this.phone.open();return;
   case 'create':case 'join':case 'copy':{
    const box=this.el.querySelector('.bt-actions');
    this.end();this.action(op,op==='create'?'blade':undefined,box);return
   }
   case 'menu':
    // The guest badge itself offers to resume. An ordinary sample or
    // a loading marker must never override a deliberate back gesture.
    if(!this.host&&!this.local&&this.skipped)return this.command('retry');
    this.expand(!this.expanded);return;
   case 'fold':this.dock?.fold();this.expand(false);return;
   case 'shrink':this.expand(false);return;
   case 'hide':
    this.playerMeter=this.driftWindow=this.perfWindow=null;this.hide=!this.hide;this.stalled=false;this.ack=this.uploaded='';this.call('shield',this.hide?'1':'0');
    this.syncPlayerStats();
    if(this.hide)this.video?.pause();else this.video?.resume();
    this.refreshHost();this.toggle();return;
   case 'retry':
    this.skipped=null;this.opened=null;this.deferred=null;this.follow.reset();
    this.data('sync');this.status('正在重新跟随');this.expand(false);return;
  }
 }
 privatePeer(){
  const r=this.room();
  if(!this.link.hello||!r||r.solo||r.phase!=='lobby')return null;
  const peer=r.players[1-r.seat];
  return peer?.online?peer:null
 }
 withdraw(){
  const pending=this.pending;this.pending=null;
  if(pending?.sid&&pending.ws===this.link.ws)this.link.send('cinema',{op:'end',sid:pending.sid})
 }
 privatePulse(t){
  const r=this.room(),peer=this.privatePeer();
  const owner=this.link.hello&&r&&!r.solo&&r.phase==='lobby'&&r.seat===r.host;
  // Hold the lobby without sending media, page names or watch progress.
  if(!owner)this.keepAt=0;
  else if(t>=this.keepAt&&this.link.send('keepRoom'))this.keepAt=t+300000;
  const p=this.pending;
  if(p&&(!owner||!peer||p.ws!==this.link.ws||p.code!==r.code||t-p.sent>48000))this.withdraw();
  const share=owner&&peer?.cinema===1&&this.surface&&this.prepared();
  const state=this.pending?(this.pending.sid?'cancel':'waiting'):share?'share':'';
  if(this.privateState!==state||this.canCall!==!!peer?.call){
   this.privateState=state;this.canCall=!!peer?.call;
   this.renderTools();this.expand(false)
  }
  this.status(this.pending?'正在同步':'仅自己可见')
 }
 privateEvent(m){
  this.privatePulse(now());
  const p=this.pending;
  if(m.op==='error'){
   this.pending=null;this.privatePulse(now());this.notice(m.text);return
  }
  if(!/^[a-f0-9]{32}$/.test(m.sid))return;
  if(m.op==='invite'){
   if(p&&!p.sid)p.sid=m.sid;
   else if(p?.sid!==m.sid)this.link.send('cinema',{op:'end',sid:m.sid});
   this.privatePulse(now());return
  }
  if(!p||m.sid!==p.sid)return;
  if(m.op==='end'){
   this.pending=null;this.privatePulse(now());return
  }
  if(m.op!=='start')return;
  if(!this.surface||!this.prepared()||m.app!==this.channel){this.withdraw();this.privatePulse(now());return}
  // Bind the network session only after both seats consent. The local
  // Android session keeps its own ID, current activity and playback head.
  this.pending=null;this.sid=m.sid;this.bytes=ident(m.sid);
  this.local=false;this.host=true;this.agreed=true;
  this.renderTools();this.toggle();
  this.status('正在开启共享');this.call('share')
 }
 event(m,following=false){
  const room=this.room();
  if(!room||room.solo||room.phase!=='lobby')return;
  if(this.local)return this.privateEvent(m);
  if(m.op==='error'){if(this.offered)this.end();this.notice(m.text);return}
  if(m.op==='invite'){
   if(!/^[a-f0-9]{32}$/.test(m.sid))return;
   const host=room.seat===room.host;
   if(!supported()||this.sid||host&&(!this.offered||this.channel!==m.app)){
    this.link.send('cinema',{sid:m.sid,op:'end'});return
   }
   if(m.app!==undefined&&m.app!=='xt'&&m.app!=='hg')return;
   this.choose(m.app);
   if(!this.prepared()){
    this.link.send('cinema',{sid:m.sid,op:'end'});
    this.offered=false;this.firstVisit(true);return
   }
   const app=this.product;
   this.sid=m.sid;this.host=host;this.local=false;this.agreed=host;this.offered=false;
   const name=esc(room.players[1-room.seat].name);
   if(this.phone.ready)this.phone.action('close');
   if(following&&!host)return this.command('accept');
   if(room.bond){if(!host)this.end('',true);return}
   this.modal(host?box(app,'等待'+name+'加入','对方同意后才会打开 '+app+'。邀请将在 45 秒后失效。',btn('end','撤回邀请')):
    box(app,name+' 邀你一起看','你会看到房主在 '+app+' 内的浏览和选片。播放视频时会使用你自己的网络和账号权限。',btn('accept','加入观影','bt-main')+btn('end','这次不了')));
   return
  }
  if(!this.sid||this.local||m.sid!==this.sid)return;
  if(m.op==='pipe'&&this.active&&this.agreed){this.openPipe(m.ticket,m.avc===1);return}
  if(m.op==='end'){this.end(this.active?'一起看已结束':'观影邀请已结束');return}
  if(m.op==='start'&&!this.active){
   if(!this.agreed||this.channel!==m.app)return this.end('',true);
   this.begin();return
  }
  if(m.op==='data'&&this.active&&m.d)this.incoming(m.d)
 }
 begin(){
  this.meter=null;this.pipe=null;this.detail=false;this.retryPipe=0;this.resetTraffic();
  this.active=true;this.surface=false;this.mode='browse';this.nativeSid=this.sid;
  this.pending=null;this.privateState='';this.canCall=false;this.keepAt=0;
  this.hide=false;this.protected=false;this.stalled=false;this.waitSince=0;this.busy=false;this.lastStatus='';this.statusAt=0;
  this.sent=null;this.opened=null;this.skipped=null;this.recent=null;this.deferred=null;this.openAfter=0;this.lastPeer=0;this.displayAt=0;this.lastImage=now();
  this.shown=this.ack=this.uploaded='';this.flying=new Map();this.nextPictureRequest=0;
  this.bytes=ident(this.sid);this.follow.reset();
  this.quiet(true);
  if(this.phone.ready)this.phone.action('close');
  const host=this.host,guest=!this.local&&!host;
  this.el.hidden=false;this.el.className='bt-scene';
  this.el.innerHTML='<canvas hidden class="bt-screen bt-video" aria-label="共享浏览画面"></canvas><img hidden class="bt-screen" alt="房主的共享浏览画面"><div class="bt-load">'+I('play',32,true)+'<strong></strong></div>'+
   '<div hidden class="bt-stall" role="status" aria-live="polite"><i></i><span></span></div>'+
   '<div class="bt-controls"><button class="bt-badge" data-bt="menu" aria-controls="bt-tools">'+
    '<i>'+I('lock',14)+I('people',15)+'</i><span></span>'+I('dots',16)+I('right',15)+'</button>'+
   '<div class="bt-tools" id="bt-tools"></div></div>';
  this.dock=new CinemaDock(this.el.querySelector('.bt-controls'),()=>this.layout());
  this.lastRects='';
  this.renderTools();
  this.canvas=this.el.querySelector('canvas');this.image=this.el.querySelector('img');this.spinner=this.el.querySelector('.bt-load');this.hint=this.el.querySelector('.bt-stall');
  this.viewport=guest?new BrowseViewport(this):null;
  this.status(this.local?'仅自己可见':(host?'正在打开 ':'等待房主打开 ')+this.product);
  this.expand(false);
  if(guest){
   native?.edgeToEdge?.(true);
   // Each device follows its own sensors and rotation lock. The shared
   // picture can change aspect ratio independently of the receiving screen.
   native?.appOrientation?.(3)
  }
  this.call('begin',(this.channel?this.channel+':':'')+(this.local?'local':host?'host':'guest'));
  this.pulse=setInterval(()=>this.heartbeat(),500);
  this.heartbeat()
 }
 renderTools(){
  // The global follow switch owns the stream. The dock only controls this app.
  const linked=this.room()?.bond===1;
  const tools=!linked&&this.phone.ready?btn('call',I('people',18)+'通话'):'';
  this.el.classList.toggle('bt-private',this.local||this.hide||this.protected);
  this.el.querySelector('.bt-tools').innerHTML=(this.local?'':'<small class="bt-meter" hidden></small>')+tools+
    btn('fold','贴边','bt-fold')+
    (linked&&!this.host&&!this.local?'':btn('end',I('leave',16)+'退出 '+this.product,'bt-stop'))+
    '<button data-bt="shrink" aria-label="关闭菜单">'+I('x',17)+'</button>'
 }
 expand(value){
  this.expanded=value;
  if(value)this.showMeter();
  this.el.classList.toggle('bt-expanded',value);
  this.dock?.badge.setAttribute('aria-expanded',String(value));
  clearTimeout(this.timeout);
  if(value)this.timeout=setTimeout(()=>this.expand(false),6400);
  this.layout()
 }
 toggle(){
  const shield=this.el.querySelector('[data-bt=hide]');
  if(shield)shield.textContent=this.hide?'继续共享':'暂停共享';
  this.el.classList.toggle('bt-private',this.local||this.hide||this.protected);
  this.expand(false)
 }
 waitNote(value=''){
  if(!this.hint)return;
  this.hint.hidden=!value;
  if(value&&this.hint.lastElementChild.textContent!==value)this.hint.lastElementChild.textContent=value
 }
 status(value){
  if(!this.active||this.caption===value)return;
  this.caption=value;this.el.querySelector('.bt-badge span').textContent=value;
  if(!this.local&&!this.host)this.el.classList.toggle('bt-private',this.mode==='hidden');
  this.spinner.querySelector('strong').textContent=value;this.layout()
 }
 layout(){
  if(!this.active||this.scheduled)return;
  this.scheduled=requestAnimationFrame(()=>{
   this.scheduled=0;
   if(!this.active||!this.dock||!innerWidth||!innerHeight)return;
   const {root,shell}=this.phone.view;
   const mini=root.classList.contains('cw-mini');
   const phone=root.hidden?null:(mini?shell:root).getBoundingClientRect();
   // The guest also has a movable status bar on the non-native browse screen.
   const dock=this.dock.place(mini?phone:null);
   if(!this.surface)return;
   const rects=[];
   const bond=document.getElementById('bondBar')?.getBoundingClientRect();
   const prompt=document.getElementById('bondPrompt')?.getBoundingClientRect();
   for(const r of [dock,phone,bond,prompt]){
    if(r?.width>0&&r.height>0)rects.push([r.left/innerWidth,r.top/innerHeight,r.right/innerWidth,r.bottom/innerHeight])
   }
   const payload=JSON.stringify(rects);
   if(payload!==this.lastRects){
    this.lastRects=payload;this.call('rects',payload)
   }
  })
 }
 back(){
  if(this.el.hidden)return false;
  if(this.active&&!this.surface&&this.viewport?.zoomed)this.viewport.toggle();
  else if(this.active&&this.surface&&(this.host||this.local))this.call('back');
  else if(this.active&&!this.expanded)this.expand(true);
  else this.end('',true);
  return true
 }
 end(reason='',notify=false){
  if(this.pending)this.withdraw();
  if(notify&&this.sid&&!this.local)this.send('end');
  const was=this.active;
  this.offered=false;this.agreed=false;this.syncPlayerStats();
  if(was){
   this.closePipe();
   if(this.host)this.call('detail','0');
   this.call('end');
   if(!this.host&&!this.local)native?.edgeToEdge?.(false);
   native?.landscape?.(false);
   this.quiet(false);this.clearImage();this.viewport=null
  }
  clearInterval(this.pulse);clearTimeout(this.timeout);
  cancelAnimationFrame(this.scheduled);this.scheduled=0;this.dock=null;
  document.body.classList.remove('bt-glass');
  this.el.hidden=true;this.el.className='';this.el.innerHTML='';
  this.active=false;this.local=false;this.sid=this.nativeSid=null;this.surface=false;this.caption='';
  if(reason)this.notice(reason)
 }
 // Only count complete socket writes and frames actually submitted
 // to the guest canvas. Count over the last two seconds, including idle.
 countScreen(w,h,bytes=0,delay,seq){
  if(!this.meter)this.meter={times:[]};
  const m=this.meter,t=now();
  m.w=w;m.h=h;m.times.push(t);
  const s=this.browseStats(t);
  if(s){
   s.w=w;s.h=h;s.frames++;s.bytes+=bytes;
   const interval=t-s.previous;
   if(interval>=0&&interval<=250){
    s.moves=(s.moves||0)+1;s.elapsed=(s.elapsed||0)+interval
   }
   s.previous=t;
   if(seq&&s.arrivals){
    const i=(seq&31)*2;
    if(s.arrivals[i]===seq)delay=t-s.arrivals[i+1]
   }
   if(Number.isFinite(delay)&&delay>=0){s.delay+=delay;s.timed++;sample(s,"delays",delay)}
  }
  if(w&&h)this.viewport?.source(w,h);
  if(m.times.length>260)m.times.splice(0,16)
 }
 showMeter(){
  if(!this.expanded||this.local)return;
  const line=this.el.querySelector('.bt-meter');
  if(!line)return;
  const m=this.meter,was=line.hidden;
  line.hidden=!m||this.mode!=='browse'||this.protected||this.hide;
  if(!line.hidden){
   const since=now()-2000;
   const frames=m.times.reduce((n,t)=>n+Number(t>since),0);
   const rate=frames<5?'低频更新':(this.host?'发送 ':'绘制 ')+Math.round(frames/2)+' 帧/秒';
   const avc=this.video?.epoch;
   const codec=avc&&this.host&&native?.browseCodec?.();
   const path=codec?this.product+' 硬编 · '+codec:avc&&!this.host?this.video.decoderStatus?.():'';
   const hint=this.viewport?.box?.zoom>=1.015?(this.viewport.zoomed?' · 拖动查看，双击还原':' · 双击画面铺满'):'';
   const text=(path|| (avc?'H.264':'JPEG'))+(!codec&&m.w?'  '+m.w+' × '+m.h:'')+'  ·  '+rate+hint;
   if(line.textContent!==text){line.textContent=text;this.layout()}
  }
  if(line.hidden!==was)this.layout()
 }
 heartbeat(){
  if(!this.active)return;
  const t=now();
  this.video?.pulse(t);this.showMeter();
  if(this.local){this.privatePulse(t);return}
  if(this.clock.offset===null||t-this.link.pingAt>2700)this.link.probe();
  if(this.host){
   if(this.retryPipe&&t>this.retryPipe&&this.mode==='browse'&&!this.hide&&!this.protected){
    this.retryPipe=t+15000;this.send('pipe')
   }
   // The AVC controller already reacts to camera pacing. Only urgent
   // voice, heat or queue pressure should also clamp native capture.
   const busy=t-this.lastBusy<2000||!!(this.video?.epoch?
    (this.phone?.urgent??this.phone?.congested):this.phone?.congested);
   if(busy||busy!==this.busy){this.call('pressure',busy?'1':'0');this.busy=busy}
   if(t-this.statusAt>1600)this.refreshHost();
   if(this.mode==='player'&&!this.hide&&this.sent&&t-this.sent.at>2200)this.sent=null
  }else{
   const ref=this.follow.ref;
   if(ref&&this.skipped!==ref.id&&t-ref.received>2400){
    this.waitNote('同步信号延迟，正在校准播放进度');
    this.status('正在校准进度');this.data('sync')
   }
   if(this.mode==='browse'){
    if(this.waitSince&&t-this.waitSince>950){
     this.waitNote('房主画面暂不可用，正在等待恢复')
    }else if(!this.waitSince&&t-this.lastImage>3500){
     // Keep the last public image during a transient outage. A shield
     // or pause still revokes both displayed and pending pictures now.
     this.waitNote('画面传输延迟，正在重新同步');
     this.requestPicture()
    }
   }
  }
 }
 requestPicture(){
  // The host stops sending an unchanged page after our first receipt.
  // Invalidate that receipt when we no longer have its image. Further
  // heartbeats carrying the old receipt let us retry after congestion.
  this.status('正在接收画面');
  const t=now();
  if(t<this.nextPictureRequest)return;
  this.nextPictureRequest=t+1500;
  this.data('sync')
 }
 refreshHost(){
  if(this.local)return;
  this.statusAt=now();
  if(this.hide||this.protected){
   this.status(this.hide?'共享已暂停':'隐私保护中');this.data('hidden',{reason:this.hide?'manual':'privacy'});return
  }
  if(this.mode==='browse'){
   this.status(this.stalled?'正在恢复画面':'正在共享 '+this.product);this.data('browse',{picture:this.ack,stalled:this.stalled,v:this.video?.epoch||0});return
  }
  if(this.mode==='player'&&!this.sent){
   this.data('loading');this.status('正在打开视频')
  }
 }
 receive(k,v,local){
  switch(k){
  case 'fail':this.end('暂时无法打开内置 '+this.product,true);break;
  case 'background':this.end('',true);break;
  case 'returned':
   if(this.host||this.local)this.end('',true);
   else if(this.opened){
    this.waitNote();this.skipped=this.opened;this.opened=null;this.status('已退出播放 · 点此跟随');
    this.playerMeter=this.driftWindow=null;this.syncPlayerStats();this.report('back')
   }
   break;
  case 'surface':
   this.surface=v;this.lastRects='';
   document.body.classList.toggle('bt-glass',v);
   if(this.local)this.privatePulse(now());
   this.dock?.resize();break;
  case 'stall':
   if(!this.host||this.stalled===v)return;
   if(v)this.video?.cancelReads?.();
   this.stalled=v;this.ack=this.uploaded='';this.refreshHost();break;
  case 'shield':
   if(!this.host)return;
   this.playerMeter=this.driftWindow=this.perfWindow=null;this.protected=v;this.syncPlayerStats();if(v)this.stalled=false;this.ack=this.uploaded='';
   if(v)this.video?.pause();else this.video?.resume();
   this.refreshHost();this.toggle();break;
  case 'mode':
   this.mode=v;this.meter=this.playerMeter=this.driftWindow=this.perfWindow=null;
   // Native may have just re-attached an Activity, including after an
   // asynchronous local-to-shared handoff. Re-arm only while paired.
   if(v==='player')this.monitorPlayer=false;
   this.syncPlayerStats();
   if(this.host){
    this.sent=null;this.protected=this.stalled=false;this.ack=this.uploaded='';
    this.video?.pause();this.video?.resume();this.toggle();this.refreshHost()
   }
   break;
  case 'avc':if(this.host)this.video?.ingest(v);break;
  case 'avcBytes':if(this.host)this.video?.ingest(v,true);break;
  case 'lag':if(this.host)this.video?.lag();break;
  case 'fallback':if(this.host)this.video?.fail();break;
  case 'jpeg':if(!this.video?.epoch)this.upload(v);break;
  case 'defer':
   // A native transition can deny a launch briefly. Only retry the same
   // target on a fresh room sample, keeping the existing rate limit.
   if(!this.host&&!this.local&&this.opened===v&&this.follow.ref?.id===v){
    this.opened=null;
    const attempts=this.deferred?.id===v?this.deferred.attempts+1:1;
    this.deferred={id:v,attempts};
    if(attempts<3)this.status('等待播放器就绪');
    else{
     this.skipped=v;this.waitNote();this.status('播放器未就绪 · 点此重试');
     this.syncPlayerStats();this.report('error')
    }
   }
   break;
  case 'unavailable':
   this.status(this.hg?'这集暂时无法播放，等待对方切换':this.xt?'此视频暂不可用，请单独打开 XT 检查登录':'暂时无法同步此视频');
   if(this.host){this.sent=null;this.data('unavailable')}
   else this.report('error');
   break;
  case 'sample':
   if(this.hide||this.local||!media(v)||!this.accepts(v.id))return;
   this.sample(v,local);break
  }
 }
 sample(v,local){
  const t=now(),at=t-Math.min(200,Math.max(0,Date.now()-(v.stamp||Date.now())));
  delete v.stamp;
  // Episode changes may defer the WebView heartbeat. A native player
  // sample can prompt a real ping but is never evidence of connectivity.
  this.link.serviceControl?.(t);
  // Native decoder measurements arrive separately. Never include them in
  // either the BT or XT media object, even during a cache/track switch.
  if(this.perfActive&&this.mode==='player'&&!this.skipped&&
     (this.host||this.follow.ref?.id===v.id)){
   const previous=this.host?this.sent:this.recent;
   if(previous&&previous.id!==v.id)this.playerMeter=this.driftWindow=null;
   (this.playerMeter??=new PlaybackMeter()).update(v,at,local)
  }
  if(this.host){
   if(!this.xt&&!v.live&&!v.ready&&!v.cid)return;
   if(!publish(this.sent,v,at))return;
   const when=this.clock.at(at);
   // XT sessions exchange only a public identifier and playback state.
   const {id,ms,speed,ready,running,play,duration}=v;
   const sample=this.xt?{id,ms,speed,ready,running,play,duration,live:false,room:0,bvid:'',aid:0,cid:0,ep:0}:v;
   // Media3 can announce an episode before its duration is known.
   // The room accepts zero for an unknown duration, never a negative value.
   if(this.xt&&(duration===-1||duration==null))sample.duration=0;
   if(!this.data('media',{...sample,when,latency:this.link.ping??0}))return;
   this.sent={...v,at};this.statusAt=t;
   if(t-this.lastPeer>4000||!this.lastPeer)this.status(v.live?'同看直播':'同步播放中')
  }else{
   const ref=this.follow.ref;
   if(!ref||ref.id!==v.id){
    if(ref&&this.opened===ref.id&&t>this.openAfter+2500)this.report('error');
    return
   }
   if(v.ready)this.deferred=null;
   this.recent={...v,at};this.followNow(this.recent,t)
  }
 }
 followNow(local,t){
  const ref=this.follow.ref;
  if(!ref||local.id!==ref.id||this.skipped===ref.id)return;
  if(t-ref.received>2300){this.status('正在校准进度');return}
  const snapshot={...local,ms:project(local,t)};
  if(!local.ready){this.follow.adjust(local,t);this.report('busy');this.status('视频缓冲中');return}
  const change=this.follow.adjust(snapshot,t);
  if(this.perfActive&&ref.ready&&ref.running&&snapshot.running&&Number.isFinite(this.follow.drift))
   sample(this,'driftWindow',Math.abs(this.follow.drift));
  if(change)this.call('adjust',change);
  if(ref.live){
   this.report('live');
   if(t-this.displayAt>600||!ref.play){
    this.displayAt=t;
    const d=this.follow.drift;
    this.status(!ref.play?'直播 · 房主已暂停':d==null?'直播 · 以平台为准':Math.abs(d)<200?'直播 · 进度接近':
     '直播 · '+(d>0?'慢约 ':'快约 ')+(Math.abs(d)/1000).toFixed(1)+' 秒')
   }
   return
  }
  const delta=Math.abs(this.follow.drift??0);
  const pair=local.cached===true&&ref.cached===true;
  this.report(delta>260?'busy':pair?'pair':local.cached?'cache':'sync');
  if(t-(this.displayAt||0)>520||!ref.play){
   this.displayAt=t;
   this.status(!ref.ready?'等房主缓冲':!ref.play?'房主已暂停':
     delta>260?'正在对齐进度':delta<70?(pair?'双端缓存 · 已同步':local.cached?'本机缓存 · 已同步':'同步播放中'):'进度差约 '+Math.round(delta/10)*10+' ms')
  }
 }
 report(state){
  if(this.lastStatus===state&&now()-this.statusAt<1800)return;
  this.statusAt=now();this.lastStatus=state;this.data('status',{state})
 }
 incoming(d){
  if(this.host){
   if(d.kind==='ready'&&d.avc!=null||d.kind==='report'&&d.v!=null){this.video?.accept(d);return}
   if(d.kind==='sync'){
    if(this.video?.epoch)this.video.requestKey();
    this.sent=null;this.ack='';this.refreshHost()
   }
   else if(d.kind==='report'&&this.flying.has(d.picture)){
    const elapsed=now()-this.flying.get(d.picture);
    this.perfReceipt(elapsed);
    // End-to-end display receipts include both mobile links and decode.
    // Adapt to queue *growth*, not absolute distance from the relay.
    this.best=Math.min((this.best??Infinity)+.6,elapsed);
    this.late=elapsed>this.best+105?(this.late||0)+1:0;
    if(this.late>=3)this.lastBusy=now();
    this.flying.delete(d.picture);
    if(d.picture===this.uploaded)this.ack=d.picture
   }
   else if(d.kind==='status'&&Object.hasOwn(label,d.state)&&this.mode==='player'&&!this.hide){
    this.lastPeer=now();this.status(this.xt&&d.state==='error'?'伙伴暂时无法播放，请检查登录权限':label[d.state])
   }
   return
  }
  if(d.kind==='media'){
   const t=now(),estimate=((this.link.ping||0)+(Number.isFinite(d.latency)?d.latency:0))*.5;
   const previous=this.follow.ref;
   if(!this.accepts(d.id)||!this.follow.receive(d,t,this.clock.at(t),estimate))return;
   if(previous?.id!==d.id)this.playerMeter=this.driftWindow=null;
   if(this.mode!=='player'){this.video?.pause();this.clearImage()}else this.waitNote();
   this.mode='player';
   if(this.skipped===d.id)return;
   if(this.opened!==d.id){
    // A guest which has already reported a ready XT player can switch
    // sooner. Keep the full guard for cold starts and deferred retries.
    const warm=this.xt&&this.opened&&this.recent?.id===this.opened&&this.recent.ready;
    if(t<(warm?this.switchAfter:this.openAfter))return;
    this.switchAfter=t+380;
    if(this.deferred?.id!==d.id)this.deferred=null;
    this.openAfter=t+1550;this.opened=d.id;this.skipped=null;this.recent=null;
    this.status('正在跟随房主');this.report('open');
    const {id,live,room,bvid,aid,cid,ep}=d;
    this.call('open',{id,live,room,bvid,aid,cid,ep,ms:project(this.follow.ref,t)});
   }else if(this.recent&&t-this.recent.at<250)this.followNow(this.recent,t);
   return
  }
  if(!['hidden','browse','loading','unavailable'].includes(d.kind))return;
  // A sync request gets a loading marker before the next playhead sample.
  // Let Android replace a visible player directly on retry. Closing it here
  // can drop the next open during the activity transition. Also preserve
  // a guest's explicit exit until a new video or a deliberate retry.
  if(d.kind==='loading'&&this.mode==='player'&&(this.opened||this.surface||this.skipped||this.deferred))return;
  const changed=this.mode!==d.kind;
  if(d.kind==='browse'&&d.stalled===true){
   if(!this.waitSince)this.waitSince=now()
  }else{
   if(this.waitSince){this.waitSince=0;this.lastImage=now();this.waitNote()}
   if(d.kind==='browse'&&this.shown&&d.picture===this.shown){this.lastImage=now();this.waitNote()}
  }
  this.mode=d.kind;this.syncPlayerStats();
  if(d.kind!=='browse'||changed){this.clearImage();if(d.kind==='browse')this.lastImage=now()}
  if(d.kind==='browse')this.video?.generation(d.v||0);
  else this.video?.pause();
  if(this.opened||this.surface){this.opened=null;this.call('browse')}
  this.skipped=null;this.recent=null;this.deferred=null;this.follow.reset();
  if(d.kind==='browse'&&d.picture&&(!this.url||this.shown!==d.picture&&now()-this.lastImage>3000))return this.requestPicture();
  if(d.kind==='browse'&&this.waitSince)return this.status('等待房主画面恢复');
  this.status(d.kind==='browse'?'跟随房主浏览':d.kind==='hidden'?(d.reason==='manual'?'房主已暂停共享':d.reason==='privacy'?'此页面已启用隐私保护':'暂时无法共享此页面'):d.kind==='loading'?'房主正在打开视频':'该内容暂不支持同步')
 }
 resetTraffic(){
  this.best=Infinity;this.late=this.skips=0;this.lastBusy=-Infinity;
  this.ack=this.uploaded='';this.flying?.clear()
 }
 closePipe(){
  clearTimeout(this.pipeTimeout);
  this.video?.close();this.video=null;
  const previous=this.pipe;
  this.pipe=null;this.detail=false;this.retryPipe=0;
  previous?.close(1000,'done');
  this.resetTraffic()
 }
 openPipe(ticket,avc){
  if(!/^[a-f0-9]{48}$/.test(ticket)||this.local||!this.active||!this.link.openBrowse)return;
  this.closePipe();
  let ws;
  try{ws=this.pipe=this.link.openBrowse()}catch{return}
  ws.binaryType='arraybuffer';
  ws.onopen=()=>{if(this.pipe===ws)ws.send(ticket)};
  ws.onmessage=e=>{
   if(this.pipe!==ws||!this.active)return;
   if(e.data==='ready'){
    clearTimeout(this.pipeTimeout);
    this.detail=true;this.resetTraffic();
    if(this.host)this.call('detail','1');
    if(avc&&native?.browseHz)this.video=new BrowseVideo(this,native.browseHz());
    if(!this.host)this.data('sync')
   }else if(this.detail&&this.host&&typeof e.data==='string'){
    this.video?.lost(e.data)
   }else if(this.detail&&e.data instanceof ArrayBuffer){
    if(new Uint8Array(e.data)[0]===86)this.video?.decode(e.data);
    else if(!this.video?.epoch)this.frame(e.data,true)
   }
  };
  ws.onclose=()=>{
   if(this.pipe!==ws||!this.active)return;
   this.closePipe();
   if(this.host){this.call('detail','0');this.retryPipe=now()+9200}
   else if(this.mode==='browse')this.data('sync')
  };
  ws.onerror=()=>{};
  this.pipeTimeout=setTimeout(()=>{if(this.pipe===ws&&!this.detail)ws.close(1000,'timeout')},9500)
 }
 upload(value){
  const ws=this.detail?this.pipe:this.link.ws;
  if(!this.host||this.mode!=='browse'||this.hide||this.protected||this.stalled||ws?.readyState!==1)return;
  if(ws.bufferedAmount>(this.detail?24576:8192)){
   if(++this.skips>=2)this.lastBusy=now();
   return
  }
  this.skips=0;
  const data=atob(value);
  if(data.length>(this.detail?288:116)*1024)return;
  const out=new Uint8Array(17+data.length);
  out[0]=87;out.set(this.bytes,1);
  for(let i=0;i<data.length;i++)out[17+i]=data.charCodeAt(i);
  const mark=pictureId(out);
  if(this.uploaded===mark&&this.ack===mark)return;
  this.uploaded=mark;this.ack='';
  if(this.flying.size>=12)this.flying.delete(this.flying.keys().next().value);
  this.flying.set(mark,now());ws.send(out);this.countScreen(0,0,data.length)
 }
 clearCanvas(){
  if(this.canvas&&!this.canvas.hidden){
   this.canvas.hidden=true;this.canvas.width=this.canvas.height=1
  }
 }
 clearImage(){this.meter=this.playerMeter=this.driftWindow=this.perfWindow=null;this.viewport?.reset();this.clearCanvas();this.clearJpeg()}
 clearJpeg(){
  clearTimeout(this.jpegTimer);this.jpegTimer=0;
  if(this.url){URL.revokeObjectURL(this.url);this.url=null}
  this.waitNote();this.decoding=false;this.nextFrame=null;
  this.shown='';this.image.onload=this.image.onerror=null;this.image.hidden=true;this.image.removeAttribute('src');this.spinner.hidden=false;this.lastImage=0
 }
 frame(buf,detail=false){
  if(!this.active||this.host||this.local||this.mode!=='browse'||buf.byteLength<22||
     detail!==!!this.detail||buf.byteLength>(detail?288:116)*1024+17)return;
  const bytes=new Uint8Array(buf);
  if(this.bytes.some((v,i)=>bytes[i+1]!==v)||bytes[17]!==255||bytes[18]!==216)return;
  // Do not abort a slow decoder by continuously replacing its current
  // source. Retain only the newest waiting picture and never a backlog.
  if(this.decoding){this.nextFrame={buf,detail};return}
  const started=this.perfActive?now():null;
  this.decoding=true;
  const url=URL.createObjectURL(new Blob([bytes.subarray(17)],{type:'image/jpeg'}));
  const old=this.url;this.url=url;
  const done=ok=>{
   if(this.url!==url||!this.active||!this.decoding)return;
   clearTimeout(this.jpegTimer);this.jpegTimer=0;
   this.image.onload=this.image.onerror=null;
   this.decoding=false;
   const next=this.nextFrame;this.nextFrame=null;
   if(ok){
    this.clearCanvas();this.countScreen(this.image.naturalWidth,this.image.naturalHeight,bytes.length-17,started==null?null:now()-started);
    this.waitSince=0;this.waitNote();this.lastImage=now();this.shown=pictureId(bytes);
    this.data('report',{picture:this.shown})
   }else if(!next){this.clearImage();this.requestPicture()}
   if(next)this.frame(next.buf,next.detail)
  };
  // A lost WebView image callback must not permanently pin decoding.
  // Keep the current frame while waiting, then drain only the newest.
  this.jpegTimer=setTimeout(()=>done(false),650);
  this.image.onload=()=>done(true);
  this.image.onerror=()=>done(false);
  this.image.src=url;this.image.hidden=false;this.spinner.hidden=true;
  if(old)URL.revokeObjectURL(old);
  this.status('跟随房主浏览');this.lastImage=now()
 }
}
