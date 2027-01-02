import {route,conditions,steering,clamp,mix,level,has,duration,create,input,step,bot,view} from './drift/race.js'
import {touch,pulse,selection,hud,intermission} from './drift/hud.js'
import {scene} from './drift/world.js'
import {roadMotion} from './drift/motion.js'

function draw(g,s,fx){
 const m=fx.mem,i=fx.seat
 m.environment='drift:0:idle'
 const poses=roadMotion(s,fx)
 if(s.phase==='pick'){
   selection(g,s,fx)
   return
 }
 if(s.phase==='break'){
   if(m.phase!=='break')fx.sound('bell')
   m.phase='break';m.grip=null;m.finger=m.slideId=null;m.steering=[];m.turn=0
   intermission(g,s,fx)
   return
 }
 if(m.lastStage!==s.stage){
   m.axle=null;m.lastStage=s.stage;m.phase='';m.count=Infinity
   m.items=m.hits=m.perfect=m.pads=m.bursts=m.gates=m.forkUntil=0
   m.prize=m.wait=m.boostAt=m.levelAt=0;m.full=false;m.level=level(s.p[i])
   if(m.stage!==s.stage){m.grip=null;m.finger=m.slideId=null;m.steering=[];m.turn=0;m.changed=-2}
 }
 if(s.phase==='grid'){
   const n=Math.ceil(s.wait-.05)
   if(n>0&&m.count!==n){fx.sound('tick');m.count=n}
 }else if(m.phase==='grid'){
   fx.sound('dash');fx.buzz(20)
 }
 m.phase=s.phase
 function lerp(j){
   if(poses)return poses[j]
   if(s.result)return {...s.p[j]}
   const p=s.p[j],old=fx.prev?.stage===s.stage?fx.prev.p[j]??p:p,a=fx.alpha??1
   return {...p,x:mix(old.x,p.x,a),d:mix(old.d,p.d,a),dx:mix(old.dx,p.dx,a),v:mix(old.v,p.v,a)}
 }
 const p=lerp(i),o=lerp(1-i),rivals=s.p.length===4?[lerp(2),lerp(3)]:[]
 // Practice runs on this device. Retain its existing local steering feel.
 const lead=clamp((fx.rtt||0)+.028+(fx.age||0),.032,.19)
 const local=(m.finger!=null||m.slideId!=null)&&fx.now-m.pressed<.72
 if(!poses&&!s.result&&(local||fx.now-m.changed<lead+.16||m.axle)){
   if(local||fx.now-m.changed<lead+.08){
     p.turn=local?m.turn||0:0;p.slide=local&&m.slideId!=null
   }
   const dt=clamp(fx.dt||0,0,.06),axle=m.axle??{x:p.x,v:p.dx}
   const bend=route(s.seed,s.id).bend(p.d)
   const {v,rate}=steering(p,bend,conditions(s.id,p.d))
   const target=clamp(p.x+p.dx*lead+(v-p.dx)*(lead-(1-Math.exp(-rate*lead))/rate),-1.18,1.18)
   axle.v=mix(axle.v,v,1-Math.exp(-dt*rate))
   axle.x=clamp(mix(axle.x+axle.v*dt,target,1-Math.exp(-dt*12)),-1.18,1.18)
   if(s.phase==='race'&&!s.finish?.[i]){p.x=axle.x;p.dx=axle.v;m.axle=axle}
 }
 if(!s.result&&!s.finish?.[i]&&m.boostAt&&fx.now-m.boostAt<lead&&!p.boost)p.boost=duration(p)
 if(s.phase==='race'&&!s.result&&!s.finish?.[i]){
   m.environment='drift:'+Math.round(p.v*3.6)+':'+(p.rough?'rough':p.slide?'slide':p.boost||p.dash||p.star?'boost':'run')
 }
 const tier=level(poses?s.p[i]:p)
 if(tier>m.level){m.level=tier;m.levelAt=fx.now+1.42;fx.sound('good');fx.buzz(16)}
 if(m.items!==p.items){fx.sound('coin');m.prize=fx.now+.66;m.title=has(p,3)?'氮气 +36':'氮气 +24'}
 if(m.pads!==p.pads||m.perfect!==p.perfect){
   m.title=m.perfect!==p.perfect?'漂移加速':p.last==='loop'?'光环加速':'冲刺加速'
   fx.sound('dash');fx.buzz(13);m.prize=fx.now+.71
 }
 if(s.gates&&p.stars>m.gates){
   m.gates=p.stars;m.forkUntil=fx.now+1.12
   fx.sound(p.star?'good':p.gate===1?'coin':'dash')
   fx.buzz(p.star?30:13)
 }
 if(m.bursts!==p.bursts){fx.sound('dash');fx.buzz(27)}
 if(m.hits!==p.hits){fx.sound('boom');fx.buzz(43)}
 if(!m.full&&p.energy>=100)fx.sound('bell')
 m.items=p.items;m.bursts=p.bursts;m.hits=p.hits;m.pads=p.pads;m.perfect=p.perfect;m.full=p.energy>=100
 m.cards=null
 // A small amount of camera roll follows the axle through a drift. HUD
 // and touch coordinates remain fixed. The calm mode keeps a level camera.
 if(!fx.reduceMotion&&s.phase==='race'){
   const phase=clamp(s.clock*2.3,0,1)
   const roll=clamp(p.dx)*(.005+(p.slide?.007:0))*phase,hit=p.impact*5
   g.save();g.translate(640+hit*Math.sin(fx.now*74),360+hit*Math.cos(fx.now*81))
   g.rotate(roll);g.scale(1+.033*phase,1+.033*phase);g.translate(-640,-360)
   scene(g,s,i,fx,p,o,rivals,!!poses)
   g.restore()
 }else scene(g,s,i,fx,p,o,rivals,!!poses)
 hud(g,s,i,fx,p,o)
}
export default {
 id:'drift',name:'漂移竞速',tagline:'双人四车，穿过星门冲向终点',genre:'竞速',coop:false,landscape:true,
 duration:'2–7 分钟',accent:'#ff785d',
 rules:['双人联机加入追风、星芒两辆电脑车。双方各选一条赛道，意见不同时抽取一条。单场率先冲线获胜。',
 '赛车自动加速。点按左右箭头换道，横滑可微调。入弯按住漂移，亮起后松手加速。',
 '穿蓝门充 36 点氮气，穿金门立即加速。每过三道门触发 3.2 秒星驰，提速且撞锥不减速。漏门不扣星，每站重计。',
 '平板可上下拖动方向键下方的「键位高度」。氮气满格后，按住漂移滑向氮气键即可喷射，松手结束漂移。',
 '闪电补充氮气，满格点喷射。最后 600 米行驶充能翻倍。漂移、拾取和里程都会升级引擎。',
 '双方同选杯赛连跑三站，站间可改装。首位玩家冲线后另一位最多还有 15 秒。累计里程更远者胜，同里程用时少者胜。'],
 hint:'蓝门充能，金门加速，集齐三星自动冲刺',
 create,input,step,bot,view,touch,pulse,draw
}
