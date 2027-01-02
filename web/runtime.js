import {esc,now,native,read,store,id,key} from './platform.js';
import {GameStats} from './games/flash/media.js';
import {RaceTiming} from './games/drift/timing.js';
const story=g=>typeof g.save==='function';
const clone=value=>JSON.parse(JSON.stringify(value));
export const slotKey=id=>'slot_'+id;
export function practiceSlot(game){
 if(!story(game))return null;
 const data=read(slotKey(game.id));
 if(!data?.data)return null;
 try{if(!game.restore(clone(data.data)))return null}catch{return null}
 return data;
}
export const practiceRoom=(game,profile,save,side=0)=>{
 const p={name:profile.name,avatar:profile.avatar,online:true,ready:true};
 const cpu={name:'练习搭档',avatar:profile.avatar===1?4:1,online:true,ready:true};
 return {code:'local-'+key().slice(0,12),phase:'count',game:game.id,round:1,players:side?[cpu,p]:[p,cpu],host:side,seat:side,tally:[0,0],paused:false,wait:2050,restore:!!save,solo:true};
};
export class Session{
 constructor(game,room,opt){
   this.room=room;this.g=game;this.h=room.seat;this.solo=room.solo;
   this.opt=opt;this.sound=opt.sound;this.pointers=new Map();
   this.live=false;this.hidden=false;this.overlay=false;this.finished=false;this.active=true;this.started=false;
   this.prev=null;this.view=null;this.state=null;this.snapAt=0;this.ticks=0;this.seq=0;this.lastTick=0;
   this.W=game.landscape?1280:720;this.H=game.landscape?720:1000;
   this.lastPulse=now();this.lastFrame=0;this.lastSave=-10000;this.acc=0;this.lastInputAt=0;
   this.count=-1;this.startAt=now()+room.wait;
   this.fast=game.id==='air'||game.id==='drift';
   this.hz=this.fast?60:30;
   this.moveAt=-Infinity;this.move=null;
   this.fx={hz:this.hz,seat:this.h,now:now()*.001,dt:0,mem:{},alpha:1,prev:null,age:0,rtt:0,reduceMotion:!!opt.prefs.reduce,
     sound:name=>this.sound.play(name),buzz:ms=>opt.buzz(ms),audio:null,solo:this.solo,ack:0,quality:opt.prefs.quality||'auto'};
   if(game.flash)this.fx.net={game:game.id,canInput:()=>!!this.canInput(),calling:opt.calling,pressured:opt.pressured,gameVolume:()=>this.sound.gameVolume?.()??1,round:room.round,pending:opt.pending,write:opt.binary,sync:()=>this.action({sync:1}),act:a=>this.action(a),prefs:opt.prefs};
   this.onPointer=e=>this.pointer(e);
 }
 get perfActive(){return !!this.perf}
 set perfActive(value){
   const enabled=!!value&&!this.solo&&this.active;
   if(enabled===this.perfActive)return;
   this.perf=enabled?new GameStats():null;
   this.raceTime=enabled&&this.g.id==='drift'?new RaceTiming():null;
   if(this.fx.net)this.fx.net.perf=this.perf
 }
 perfSample(){
   const {up,downlink}=this.fx.mem;
   const stats=this.perf?.sample({canvas:this.canvas,tx:up,rx:downlink,play:true})||{};
   return this.raceTime?Object.assign(stats,this.raceTime.report(now())):stats
 }
 start(canvas){
   this.canvas=canvas;canvas.width=this.W;canvas.height=this.H;
   const g=this.g;
   if(g.mount){
     // Cocos owns its clock, input, and WebGL surface.
     this.room.phase='play';this.started=true;
     this.sound.scene(g.id);this.opt.count(-1);
     g.mount(canvas,this.fx,this.opt);
     return
   }
   const ctx=canvas.getContext('2d',{alpha:false,desynchronized:true})||canvas.getContext('2d');
   this.ctx=ctx;
   this.resolveQuality(now());
   if(this.solo){
     const data=this.room.restore?practiceSlot(g)?.data:null;
     this.state=data&&g.restore?g.restore(data):null;
     if(!this.state||this.state.result){
       const seed=crypto.getRandomValues(new Uint32Array(1))[0];
       this.state=g.id==='drift'?g.create(seed,2,true):g.create(seed,g.id==='air'?true:g.adaptive?this.h:undefined);
     }
     this.snap({s:g.view(this.state,this.h),n:0,q:0});
   }
   this.sound.scene(g.id);
   this.touchEvents=['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'];
   // A raw move may precede the normal coalesced pointermove by a vsync.
   // Retain the latter for WebViews without raw samples or where they stop.
   if(g.flash&&globalThis.isSecureContext&&'onpointerrawupdate' in window)this.touchEvents.push('pointerrawupdate');
   for(const e of this.touchEvents)canvas.addEventListener(e,this.onPointer,{passive:e==='pointerrawupdate'});
   const frame=t=>{
     if(!this.active)return;
     this.next=requestAnimationFrame(frame);
     try{this.render(t)}catch(e){this.interrupt(e)}
   };
   this.next=requestAnimationFrame(frame);
 }
 interrupt(e){
   console.error('runtime caught',this.g.id,e);
   if(this.active){this.active=false;this.opt.crash(e)}
 }
 canInput(){
   return this.active&&!this.hidden&&!this.overlay&&!this.room.paused&&this.room.phase==='play'&&this.view&&!this.finished;
 }
 action(a,when=now(),movement=false){
   if(a==null||!this.active||this.finished||this.room.phase!=='play')return;
   this.seq++;
   this.fx.seq=this.seq;
   if(this.solo){
     this.g.input(this.state,this.h,a);
     // Continuous motion only changes the target for the next tick.
     // Re-cloning the world per input also destroys interpolation anchors.
     if(movement)this.fx.ack=this.seq;
     else this.snap({s:this.g.view(this.state,this.h),n:this.ticks,q:this.seq});
   }else if(this.opt.act({a,q:this.seq,round:this.room.round})!==false&&!a.sync)this.perf?.input(this.seq,a.paint===1,when);
   this.lastInputAt=when;
 }
 // Sample every touch for local prediction. Both games have a single
 // active drag target. Send the latest absolute value up to 60 times/s,
 // independently of buttons, taps, releases or the display refresh rate.
 flushMove(time,force=false){
   if(this.move==null)return;
   if(!force&&!this.solo&&time+1<this.moveAt)return;
   const action=this.move;this.move=null;
   // Carry fractional overshoot across samples, e.g. 90 Hz panels
   // alternate one and two display intervals per 60 Hz transmission.
   if(!this.solo)this.moveAt=(force||time-this.moveAt>=1000/60?time:this.moveAt)+1000/60;
   this.action(action,time,true)
 }
 point(evt){
   const b=this.canvas.getBoundingClientRect();
   if(this.opt.turn())return {id:evt.pointerId,x:(evt.clientY-b.top)*this.W/b.height,y:(b.right-evt.clientX)*this.H/b.width};
   return {id:evt.pointerId,x:(evt.clientX-b.left)*this.W/b.width,y:(evt.clientY-b.top)*this.H/b.height};
 }
 pointer(evt){
   const raw=evt.type==='pointerrawupdate';
   if(!raw)evt.preventDefault();
   if(!this.canInput())return;
   try{
     if(this.g.flash&&(raw||evt.type==='pointermove')){
       const finger=this.pointers.get(evt.pointerId);
       if(!finger||evt.timeStamp<finger.lastRaw)return;
       if(raw)finger.lastRaw=evt.timeStamp;
       if(finger.x===evt.clientX&&finger.y===evt.clientY)return;
       finger.x=evt.clientX;finger.y=evt.clientY
     }
     const a=this.point(evt),kind=raw?'move':evt.type.slice(7),time=now();
     if(kind==='down'||kind==='up'||kind==='cancel')this.freshTouch=true;
     if(kind==='down'){
       if(this.pointers.size>=6)return;
       this.pointers.set(a.id,{event:a});this.canvas.setPointerCapture(a.id);
     }
     const held=this.pointers.get(a.id);if(!held)return;
     if(kind==='move')held.event=a;
     else if(this.fast)this.flushMove(time,true);
     if(kind==='up'||kind==='cancel'||evt.type==='lostpointercapture')this.pointers.delete(a.id);
     this.fx.now=time*.001;
     const input=this.g.touch(this.view,{...a,type:evt.type==='lostpointercapture'?'cancel':kind},this.fx);
     if(this.raceTime&&this.view?.phase==='race'&&(input?.k==='turn'||input?.k==='boost')){
       const stamp=evt.timeStamp;
       this.raceTime.touch??=stamp>0&&stamp<=time&&time-stamp<60000?stamp:time
     }
     if(this.g.id==='drift'&&kind==='move'&&input?.k==='boost'){
       // A tablet thumb can slide from drift to nitro while the other
       // steers. Never coalesce this one-shot press with an axis update.
       this.flushMove(time,true);this.action(input,time)
     }else if(this.fast&&kind==='move'){
       if(input!=null)this.move=input;
       this.flushMove(time)
     }else{
       // Chromium timestamps pointer events on the same monotonic clock
       // as performance.now(). Include time spent waiting for the JS task.
       const stamp=input?.paint===1&&evt.timeStamp>0&&evt.timeStamp<=time&&time-evt.timeStamp<60000;
       this.action(input,stamp?evt.timeStamp:time)
     }
   }catch(e){this.interrupt(e)}
 }
 release(){
   this.move=null;this.moveAt=-Infinity;
   this.fx.mem.keyboard?.reset();
   if(this.pointers.size&&this.view)for(const {event} of this.pointers.values()){
     const a=this.g.touch(this.view,{...event,type:'cancel'},this.fx);if(a!=null)this.action(a);
   }
   this.pointers.clear();
   if(this.g.id==='drift'){
     this.fx.mem.freeze?.(true);this.fx.mem.motion=null;
     if(this.raceTime)this.raceTime.touch=undefined
   }
 }
 freezeMovie(){
   this.fx.mem.freeze?.(!!(this.hidden||this.solo&&this.overlay||this.room.paused||this.opt.frozen()||this.room.phase!=='play'))
 }
 hold(on){if(on)this.release();this.overlay=on;this.freezeMovie();this.lastFrame=0}
 visibility(hidden){if(hidden){this.release();this.save()}this.hidden=hidden;this.freezeMovie();this.lastFrame=0}
 snap(m){
   if(!this.active||this.finished||m.round!=null&&m.round!==this.room.round)return;
   this.prev=this.view;
   this.view=this.solo?clone(m.s):m.s;
   this.fx.prev=this.prev;
   this.fx.ack=m.q;this.seq=Math.max(m.q,this.seq);
   const time=now();
   this.perf?.snapshot(m.q,time);
   if(m.n>this.lastTick)this.span=Math.max(1,Math.min(this.hz/10,m.n-this.lastTick))/this.hz;
   this.lastTick=m.n;this.snapAt=time;
   if(this.g.id==='drift'){
     this.fx.arrival=time*.001;
     this.raceTime?.receive(time,this.view?.phase==='race'&&!this.view.result)
   }
   if(this.view?.result){
      this.finished=true;
      this.room.outcome=this.view.result;
      if(this.solo){this.room.phase='end';this.save()}
      this.opt.result(this.view.result);
   }
 }
 update(room){
   const phase=this.room.phase,wasPaused=this.room.paused;
   this.room=room;this.freezeMovie();
   if(room.paused&&!wasPaused)this.release();
   if(room.phase==='count')this.startAt=now()+room.wait;
   if(phase!==room.phase||wasPaused!==room.paused)this.lastFrame=0;
 }
 tick(){
   const dt=1/this.hz;
   const a=this.g.bot(this.state,1-this.h,dt);
   if(a!=null)this.g.input(this.state,1-this.h,a);
   if(!this.state.result)this.g.step(this.state,dt);
   this.ticks++;
   this.snap({s:this.g.view(this.state,this.h),n:this.ticks,q:this.seq});
 }
 save(){
   if(!this.solo||!this.state||!story(this.g)||!this.started||this.state.result?.winner==='loss'||this.state.mode==='quick')return;
   const saved=this.g.save(this.state);
   if(!saved&&this.state.result?.winner==='both')store(slotKey(this.g.id),null);
   if(saved&&!store(slotKey(this.g.id),{label:this.g.saveLabel(this.state),data:saved}))this.opt.notice('本机空间不足，无法保存练习进度');
   this.lastSave=now()
 }
 fit(w,h,insets){
   if(!this.g.adaptive||!w||!h)return;
   // Keep input and canvas coordinates in the same logical rectangle.
   const f=Math.min(h/720,w/1280);
   const width=Math.round(w/f),height=Math.round(h/f);
   const resized=this.W!==width||this.H!==height;
   let shifted=false;
   if(this.g.flash){
     const safe={};
     for(const k of ['left','right','top','bottom']){
       safe[k]=Math.round((insets?.[k]||0)*(k==='left'||k==='right'?width/w:height/h));
       if(safe[k]!==this.fx.safe?.[k])shifted=true
     }
     if(insets?.cutout){
       const cut={};
       for(const k of ['left','right','top','bottom']){
         cut[k]=Math.ceil((insets.cutout[k]||0)*(k==='left'||k==='right'?width/w:height/h));
         if(cut[k]!==this.fx.safe?.cutout?.[k])shifted=true
       }
       safe.cutout=shifted?cut:this.fx.safe.cutout
     }
     this.fx.safe=safe
   }
   if(resized||shifted)this.release();
   if(resized){
     this.W=width;this.H=height;this.tier=null;this.resolveQuality(now())
   }
   this.fx.width=width;this.fx.height=height;
 }
 resolveQuality(time,dt=0){
   const tier=this.opt.prefs.quality||'auto';
   const hold=this.opt.prefs.fps30;
   // Drift uses a centred 16:9 playfield even on 12-inch screens. Keep the
   // simulation and the touch transform at 1280x720. Only the backing store
   // follows the physical field (steps of 16x9 pixels, up to 3200x1800).
   const race=this.g.id==='drift';
   let raceScale;
   if(race){
     const w=globalThis.innerWidth||0,h=globalThis.innerHeight||0;
     const panel=Math.ceil(Math.min(Math.max(w,h)/16,Math.min(w,h)/9)*devicePixelRatio)/80;
     raceScale=Math.min(2.5,Math.max(tier==='high'?1.5:1,panel));
   }
   const switching=tier!==this.tier||race&&raceScale!==this.raceScale;
   if(race)this.raceScale=raceScale;
   // One 550px Ice frame -> exactly 1100 canvas pixels on tall phone
   // displays. Avoid uneven nearest-neighbour pixel widths. Auto can
   // still drop this tier on an overloaded device.
   const iceScale=this.g.id==='ice'&&this.H===720&&!hold&&
     Math.min(globalThis.innerWidth||0,globalThis.innerHeight||0)*devicePixelRatio>=1040;
   const target=tier==='low'?1:race?raceScale:iceScale?1100/720:tier==='high'?1.5:devicePixelRatio>=1.8?1.25:1;
   let scale=switching?target:this.scale;
   if(!switching&&tier==='auto'&&dt>0){
     // Only an overloaded online race in Auto should shed pixels. A
     // delayed packet at a healthy render cadence does not reduce detail.
     const live=race&&!this.solo&&this.view?.phase==='race'&&!this.finished;
     const slow=dt>(hold?.054:live?.022:.041),fast=dt<(hold?.039:live?.0195:.024);
     this.jank=Math.max(0,this.jank+(slow?3:-1));
     this.smooth=!fast?0:this.smooth+1;
     if(time-this.scaledAt>3800&&this.jank>=28&&scale>1)scale=race?Math.max(1,scale-(scale>2?.5:.25)):scale>1.5?1.25:Math.max(1,scale-.25);
     if(time-this.scaledAt>9200&&this.smooth>156&&scale<target)scale=!race&&scale>=1.25?target:Math.min(target,scale+.25)
   }
   if(switching||this.scale!==scale){
     this.scale=scale;this.tier=tier;this.scaledAt=time;this.jank=this.smooth=0;
     const width=race?Math.round(this.W*scale):this.W*scale,height=race?Math.round(this.H*scale):this.H*scale;
     if(this.canvas.width!==width||this.canvas.height!==height){
       this.canvas.width=width;this.canvas.height=height;
     }
     this.ctx.setTransform(scale,0,0,scale,0,0)
   }
 }
 render(time){
   if(this.g.flash||this.g.id==='air')this.freezeMovie();
   if(this.hidden)return;
   const room=this.room,fx=this.fx;
   const limit=this.opt.prefs.fps30?32:0;
   if(time-this.lastFrame<limit&&this.lastFrame&&!this.freshTouch)return;
   // Under extreme main-thread contention Chromium can still dispatch
   // animation frames while starving voice and room control. Give them a
   // scheduling opportunity on idle networked Air/Drift frames only. Never
   // defer twice in a row, delay touch handling or change simulation rate.
   const late=!this.solo&&this.opt.calling?.()&&this.opt.serviceControl?.();
   if(late&&this.fast&&!this.spared&&!this.freshTouch&&this.move==null&&!this.pointers.size){
     this.spared=true;return
   }
   this.spared=false;
   this.freshTouch=false;
   let dt=Math.min(.133,(time-(this.lastFrame||time))*.001);this.lastFrame=time;
   if(this.solo&&this.overlay||room.paused||this.opt.frozen()){this.startAt+=dt*1000;return}
   if(this.finished&&this.lastPaint===this.view)return;
   if(room.phase==='count'){
     const delta=this.startAt-time;
     if(this.solo&&delta<=0)room.phase='play';
     const count=Math.max(0,Math.ceil(delta/1000));
     if(this.count!==count){this.count=count;this.sound.play('tick');this.opt.count(count)}
   }
   if(room.phase==='play'&&!this.started){
     this.started=true;this.sound.play('start');this.opt.count(-1);this.lastSave=time;
   }else if(room.phase==='end'&&this.count!==-1){this.count=-1;this.opt.count(-1)}
   if(!this.view)return;
   this.resolveQuality(time,dt);
   fx.now=time*.001;fx.dt=dt;fx.rtt=this.solo?0:Math.min(.45,(this.opt.ping()||65)*.001);
   fx.audio=this.sound.bus;fx.running=room.phase==='play';
   fx.reduceMotion=!!this.opt.prefs.reduce;fx.quality=this.opt.prefs.quality||'auto';
   if(this.canInput()){
     if(this.move!=null)this.flushMove(now());
     if(time-this.lastPulse>172){
       this.lastPulse=time;
       this.action(this.g.pulse?.(this.view,fx),time);
     }
   }
   if(this.solo&&room.phase==='play'&&!this.finished){
     this.acc+=dt;
     const step=1/this.hz;
     while(this.acc>=step&&!this.finished){this.tick();this.acc-=step}
     if(time-this.lastSave>12000)this.save();
   }
   fx.prev=this.prev;fx.age=this.solo?Math.max(0,this.acc):Math.min(.5,Math.max(0,(time-this.snapAt)*.001));
   fx.alpha=Math.min(1,fx.age/(this.span||1/this.hz));
   const ctx=this.ctx;
   ctx.save();
   const paintStart=this.raceTime?now():0;
   try{this.g.draw(ctx,this.view,fx)}finally{ctx.restore()}
   if(this.raceTime)this.raceTime.work(now()-paintStart);
   this.lastPaint=this.view;
   if(!this.g.flash)this.perf?.paint(time);
   this.raceTime?.paint(now(),fx.mem.motion?.waiting);
   if(this.caster){
     // Encoding is optional. A failing graphics driver must not end the game.
     try{this.caster.afterDraw(time)}catch{this.opt.castError?.()}
   }
   if(fx.mem.environment)this.sound.environment(fx.mem.environment);
 }
 close(){
   this.perfActive=false;this.save();this.release();this.active=false;
   cancelAnimationFrame(this.next);
   for(const e of this.touchEvents||[])this.canvas.removeEventListener(e,this.onPointer);
   try{this.g.dispose?.(this.fx)}catch{}
   this.sound.scene('menu');
 }
}
