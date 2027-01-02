import {tracks,clamp,route,conditions,LIMIT,TAU,READY,duration,level,credits,parts,has,raceLength,raceOrder,gateFor,STAR,FINALE} from './race.js'
import {paint,rect,text,grad,poly,line,arrow,chip,bolt,dot,light,flags,coupe,partIcon,surface} from './paint.js'
import {scene} from './world.js'
import {rememberTurn} from './motion.js'
const {abs,sin,max,floor,ceil,round,hypot,PI}=Math
const white='#fffdf4',mint='#71ffea',amber='#ffd277'
const racerName=(j,me)=>j===me?'我':j<2?'对手':j===2?'追风':'星芒'
const clockText=t=>floor(t/60)+':'+String(t%60).padStart(2,'0')
function finishText(t){
 const ms=round(t*1000)
 return clockText(floor(ms/1000))+'.'+String(ms%1000).padStart(3,'0')
}
const center=(x,y,w,h)=>({x,y,w,h})
const cards=n=>center(91+372*(n%3),102+234*floor(n/3),354,216)
const within=(e,b)=>e.x>=b.x&&e.x<=b.x+b.w&&e.y>=b.y&&e.y<=b.y+b.h
const pitBox=n=>center(91+372*n,400,354,220)
const mode=on=>center(on?352:91,590,244,85)
const wheelX=198,wheelY=606
const phone={k:1,x:wheelX,y:wheelY,driftX:957,driftY:605,nitroX:1141,nitroY:578}
const gripPref='drift.tablet.grip.v1'
// Use the visible 16:9 playing field in CSS pixels, never the resolution of
// the backing store. Both input and painting use these same logical centres.
function deck(m){
 const w=globalThis.innerWidth||0,h=globalThis.innerHeight||0,short=Math.min(w,h)
 if(!short||short<600&&!globalThis.document?.documentElement?.classList?.contains('tablet'))return phone
 const width=Math.min(max(w,h),short*16/9)
 if(m.deck?.width===width)return m.deck
 if(m.gripLevel==null){
   m.gripLevel=.5
   try{
     const saved=globalThis.localStorage?.getItem(gripPref)
     if(saved&&Number.isFinite(+saved))m.gripLevel=clamp(+saved,0,1)
   }catch{}
 }
 // On a 12.1 inch tablet the old drift button was ~63 mm in from
 // the bezel. Keep both right-hand targets within one thumb's arc.
 const k=clamp(848/width,.52,.89)
 const low=720-183*k,high=300+188*k
 const y=high+(low-high)*m.gripLevel,x=208*k
 return m.deck={width,x,y,k,high,low,driftX:1280-254*k,driftY:y+6*k,
   nitroX:1280-124*k,nitroY:y-122*k}
}
function adjust(m,d,e,fx){
 if(m.grip){
   // Ignore a half-completed gesture after a window or device-mode change.
   if(m.grip.width!==d.width){m.gripLevel=m.grip.initial;m.grip=m.deck=null;return true}
   if(m.grip.id===e.id){
     if(e.type==='up'||e.type==='cancel'){
       if(e.type==='cancel'){m.gripLevel=m.grip.initial;m.deck=null}
       else try{globalThis.localStorage?.setItem(gripPref,String(m.gripLevel))}catch{}
       m.grip=null
     }else if(e.type==='move'&&Number.isFinite(e.y)){
       m.gripLevel=clamp(m.grip.initial+(e.y-m.grip.start)/(d.low-d.high),0,1)
       m.deck=null
     }
   }
   return true
 }
 if(d===phone||e.type!=='down'||!Number.isFinite(e.x+e.y)||abs(e.x-d.x)>142*d.k||abs(e.y-d.y-132*d.k)>38*d.k)return false
 if(m.finger==null&&m.slideId==null){
   m.grip={id:e.id,width:d.width,start:e.y,initial:m.gripLevel};fx.buzz(8)
 }
 return true
}
function boost(s,fx){
 const m=fx.mem,p=s.p[fx.seat]
 if(p.energy<100||p.boost){
   m.wait=fx.now+.68;fx.sound('tick');return
 }
 m.boostAt=fx.now;fx.buzz(13)
 return {k:'boost',stage:s.stage}
}
const pad=i=>center(i?203:31,540,161,132)
function control(fx,s,repeat=false){
 const m=fx.mem
 if(!repeat){
   m.changed=fx.now
   rememberTurn(fx,s.stage,m.turn||0,m.slideId!=null)
 }
 m.pressed=fx.now
 return {k:'turn',v:m.turn||0,slide:m.slideId!=null,stage:s.stage}
}
export function touch(s,e,fx){
 if(s.result||fx.seat>1)return
 const m=fx.mem,me=fx.seat
 // The room clears the held controls when either seat goes offline.
 // Discard the corresponding local prediction before the first resumed frame.
 if(!m.freeze)m.freeze=on=>{
   if(!on)return
   if(m.grip){m.gripLevel=m.grip.initial;m.grip=m.deck=null}
   m.finger=m.slideId=m.axle=null;m.steering=[];m.turn=0
   m.pressed=m.changed=-Infinity;m.boostAt=0;m.motion=m.turns=null
 }
 if(s.phase==='pick'){
   if(e.type!=='down')return
   for(let i=0;i<tracks.length;i++)if(within(e,cards(i))){
     m.vote={v:i,at:fx.now};fx.sound('select');fx.buzz(10)
     return {k:'vote',v:i}
   }
   for(const on of [false,true])if(within(e,mode(on))){
     m.mode={v:on,at:fx.now};fx.sound('tap');return {k:'cup',v:on}
   }
   return
 }
 if(s.phase==='break'){
   if(e.type==='down')for(let j=0;j<3;j++){
     if(!within(e,pitBox(j)))continue
     const v=3*s.stage+j
     m.repair={v,at:fx.now,stage:s.stage};fx.sound('select');fx.buzz(16)
     return {k:'pit',v,stage:s.stage}
   }
   return
 }
 if(s.phase!=='race'&&s.phase!=='grid')return
 if(s.finish?.[me])return
 const d=deck(m),{k,driftX,driftY,nitroX,nitroY}=d
 if(adjust(m,d,e,fx))return
 const held=m.steering||(m.steering=[])
 if(e.type==='up'||e.type==='cancel'){
   if(m.slideId===e.id)m.slideId=null
   else {
     const j=held.findIndex(q=>q.id===e.id)
     if(j<0)return
     held.splice(j,1)
     if(m.finger!==e.id)return
     m.finger=held[held.length-1]?.id??null
     m.turn=held[held.length-1]?.v||0
   }
   return control(fx,s)
 }
 if(!Number.isFinite(e.x)||!Number.isFinite(e.y))return
 if(e.type==='down'){
   m.stage=s.stage
   if(e.x<d.x+271*k&&e.y>d.y-155*k&&(d===phone||e.y<d.y+94*k)){
     // Last press wins when a player rolls a thumb between buttons or uses
     // separate fingers. Releasing it resumes the previously held direction.
     if(held.length>=2||held.some(q=>q.id===e.id))return
     held.push({id:e.id,v:0})
     m.finger=e.id;fx.sound('tap');fx.buzz(7)
   }else if(hypot(e.x-driftX,e.y-driftY)<94*k&&hypot(e.x-nitroX,e.y-nitroY)>96*k){
     if(m.slideId!=null)return
     m.slideId=e.id;m.swiped=false;fx.sound('tap');fx.buzz(9)
     return control(fx,s)
   }else if(hypot(e.x-nitroX,e.y-nitroY)<122*k&&s.phase==='race')return boost(s,fx)
 }else if(d!==phone&&m.slideId===e.id&&s.phase==='race'){
   // Cross the inner rim intentionally; drifting continues until lift.
   const distance=hypot(e.x-nitroX,e.y-nitroY)/k
   if(distance>99)m.swiped=false
   if(!m.swiped&&distance<76){m.swiped=true;return boost(s,fx)}
   return
 }
 const hand=held.find(q=>q.id===e.id)
 if(!hand)return
 const scale=(e.x-d.x)/k
 let v=round(clamp(scale/79)*20)/20
 if(e.y<d.y-211*k||abs(scale)<(d===phone?12:5))v=0
 else if(d!==phone&&abs(v)<.15)v=scale<0?-.15:.15
 hand.v=v
 if(m.finger!==e.id||e.type==='move'&&v===m.turn)return
 m.turn=v
 return control(fx,s)
}
export function pulse(s,fx){
 const m=fx.mem
 if(s.result||fx.seat>1||s.finish?.[fx.seat]||m.stage!==s.stage||s.phase!=='race'&&s.phase!=='grid')return
 if((m.finger!=null||m.slideId!=null)&&fx.now-m.pressed>.115)return control(fx,s,true)
}
function thumbnail(g,fx,id){
 const m=fx.mem
 if(!m.cards)m.cards=[]
 if(m.cards[id])return m.cards[id]
 const density=g.canvas?.width>2100?1.5:1
 const canvas=surface(g,536*density,272*density)
 if(!canvas)return null
 const ctx=canvas.getContext('2d'),factor=canvas.width/1280
 ctx.scale(factor,factor)
 const q={d:[219,186,371,473,108,643][id],x:0,air:0,v:42,boost:0,dash:0}
 scene(ctx,{id,seed:[44,461,961,127,322,145][id]},0,fx,q,null,true)
 coupe(ctx,832,528,1.14,id%2,-.83,id===2||id===4,false,0,2.5,id)
 m.cards[id]=canvas
 return canvas
}
function backdrop(g,t){
 rect(g,0,0,1280,720,grad(g,0,720,'#101229','#172540','#080f20'))
 for(let j=0;j<10;j++){
   const x=1220-j*89
   poly(g,j%2?'#f1789b0a':'#8fa7ff08',x,0,x+54,0,x-296,720,x-350,720)
 }
 for(let i=0;i<13;i++)line(g,'#91c7ff09',1,0,59*i,1280,59*i)
 light(g,280,172,475,'#145b9669')
 light(g,1084,322,413,'#61338551')
}
function racerBadge(g,x,y,i,me){
 chip(g,x,y,90,40,'#0c152cf2',paint[i],10)
 dot(g,x+20,y+20,6.7,paint[i])
 text(g,i===me?'我':'对手',x+54,y+21,22,white)
}
function courseCard(g,s,id,fx,b,on,other){
 const tr=tracks[id],{x,y,w,h}=b,length=raceLength(id,s.p.length,s.gates)
 const pic=thumbnail(g,fx,id),themed=on?paint[fx.seat]:other?paint[1-fx.seat]:'#475778'
 rect(g,x,y+6,w,h,'#070e1f',18)
 g.save()
 g.beginPath();g.roundRect(x,y,w,h,18);g.clip()
 rect(g,x,y,w,h,'#1b2b46')
 if(pic)g.drawImage(pic,x,y-2,w,183)
 rect(g,x,y+98,w,118,grad(g,y+98,118,'#0b122200','#0b1222ee','#0b1222'))
 rect(g,x,y,71,40,'#10192cda',7)
 text(g,'0'+(id+1),x+34,y+22,26,white,'center','italic 900')
 text(g,tr.name,x+18,y+148,31,white,'left','900')
 text(g,(length/1000).toFixed(2)+' km',x+w-18,y+148,21,'#f0f6ff','right','italic 700')
 text(g,tr.tag,x+18,y+188,22,tr.color,'left')
 for(let j=0;j<3;j++){
   const u=x+w-105+j*27
   chip(g,u,y+178,25,16,j<tr.level?tr.color:'#34425d',null,6)
 }
 g.restore()
 g.strokeStyle=themed;g.lineWidth=on||other?4:1.51
 g.beginPath();g.roundRect(x+1,y+1,w-2,h-2,18);g.stroke()
 if(on)racerBadge(g,x+w-102,y+9,fx.seat,fx.seat)
 if(other)racerBadge(g,x+w-(on?200:102),y+9,1-fx.seat,fx.seat)
}
// Keep the default call windows clear of the four progress lanes while
// driving. User-dragged windows retain their own inline coordinates.
function driving(g,fx,on){
 if(fx.mem.fieldLayout===on)return
 fx.mem.fieldLayout=on
 g.canvas?.classList?.toggle('drift-field',on)
}
export function selection(g,s,fx){
 driving(g,fx,false)
 const m=fx.mem,i=fx.seat,vote=fx.now-m.vote?.at<.37?m.vote.v:s.vote[i]
 const cup=fx.now-m.mode?.at<.37?m.mode.v:s.cup[i],other=s.vote[1-i]
 backdrop(g,fx.now)
 g.save();g.translate(116,34);g.transform(1,0,-.27,1,0,0);flags(g,0,0,10);g.restore()
 text(g,'双人选道',170,53,39,white,'left','italic 900')
 text(g,s.p.length===4?'2 位玩家 + 2 位 AI  ·  选择不同时随机抽取':'点击赛道投票，两人选不同赛道时随机抽取',382,55,23,'#cbd5f2','left')
 chip(g,1010,23,161,57,'#253553','#516789',17)
 text(g,s.grace>0?'还剩 '+ceil(Math.min(s.grace,s.wait))+' 秒':ceil(s.wait)+' 秒',1090,53,28,s.grace?mint:amber)
 for(let n=0;n<tracks.length;n++)courseCard(g,s,n,fx,cards(n),vote===n,other===n)
 for(const enabled of [false,true]){
   const {x,y,w,h}=mode(enabled),active=enabled===cup
   chip(g,x,y,w,h,active?'#b6ffeb':'#192a46',active?mint:'#405879',20)
   text(g,enabled?'三站杯赛':'单场对决',x+w/2,y+43,30,active?'#10233b':white,'center','900')
 }
 const agreed=cup&&s.cup[1-i]
 const rule=s.p.length===4?'杯赛已配对，里程相同则用时短者胜':'杯赛已配对，累计行驶更远获胜'
 text(g,agreed?rule:cup?'等对手选择杯赛，未配对则进行单场':s.cup[1-i]?'对手想跑杯赛，点「三站杯赛」同意':'双方都选杯赛时，连续挑战三条赛道',625,613,23,agreed?mint:white,'left')
 text(g,vote<0?'选择上面的赛道开始比赛':other<0?'你已选择「'+tracks[vote].name+'」，等待对手':vote===other?'双方都选了「'+tracks[vote].name+'」':'抽取票选赛道中…',625,655,23,'#aebdda','left')
}
function direction(g,s,p,i,fx,d){
 const m=fx.mem
 g.save();g.translate(d.x,d.y);g.scale(d.k,d.k);g.translate(-wheelX,-wheelY)
 const current=m.finger!=null?m.turn:fx.now-m.changed<.25?0:p.turn
 for(let n=0;n<2;n++){
   const {x,y,w,h}=pad(n),dir=n?1:-1
   const on=dir*current>.1,top=y+(on?5:0)
   rect(g,x,y+6,w,h,'#07112399',28)
   rect(g,x,top,w,h,on?'#68f4df':grad(g,top,h,'#283958eb','#131b37dd'),27)
   g.lineWidth=2.4;g.strokeStyle=on?'#f0ffff':'#95b6ea86';g.beginPath();g.roundRect(x,top,w,h,27);g.stroke()
   arrow(g,x+w/2-dir*17,top+h/2,1.14,on?'#3e92a0':'#92a6cd',dir)
   arrow(g,x+w/2+dir*17,top+h/2,1.14,on?'#15314a':white,dir)
 }
 if(d!==phone){
   // Grip under the steering strip. The whole pill is draggable.
   const a=m.grip?mint:'#dbecff'
   rect(g,65,711,266,54,'#081632d4',27)
   for(const dir of [-1,1]){
     const x=wheelX+dir*100
     line(g,a,3.5,x-8,732,x,724,x+8,732)
     line(g,a,3.5,x-8,744,x,752,x+8,744)
   }
   text(g,m.grip?'调节中':'键位高度',wheelX,739,23,a)
 }
 rect(g,74,690,248,5,'#b9d5fb63',2)
 const pos=wheelX+current*109
 rect(g,pos-18,685,36,13,current?mint:white,6)
 g.restore()
}
function dial(g,x,y,r,f,bg,fg){
 dot(g,x,y+6,r+7,'#061126a1')
 dot(g,x,y,r+3,'#0e172de9')
 dot(g,x,y,r-4,grad(g,y-r,r*2,bg,'#13223e'))
 g.lineWidth=3;g.strokeStyle='#cad9ff56';g.beginPath();g.arc(x,y,r,0,TAU);g.stroke()
 for(let k=0;k<32;k++){
   const a=PI*.75+k*1.5*PI/32
   g.strokeStyle=k/32<f?fg:'#485570';g.lineWidth=7;g.beginPath();g.arc(x,y,r-7,a,a+.114);g.stroke()
 }
}
function buttons(g,p,i,fx,d){
 g.save();g.translate(d.driftX,d.driftY);g.scale(d.k,d.k)
 const driftX=0,driftY=0,nitroX=(d.nitroX-d.driftX)/d.k,nitroY=(d.nitroY-d.driftY)/d.k
 const m=fx.mem,ready=p.energy>=100&&!p.boost
 const on=m.slideId!=null||p.slide,active=p.bank>=READY
 const charge=p.boost?p.boost/duration(p):p.energy/100
 dial(g,driftX,driftY+(on?3:0),70,p.bank/READY,on?'#b36737':'#404975',active?mint:amber)
 g.save();g.translate(driftX,driftY-12)
 const skid=active?mint:amber
 g.strokeStyle=skid;g.lineWidth=4.5;g.lineCap='round'
 for(let x of [-21,4]){
   g.beginPath();g.moveTo(x,20);g.bezierCurveTo(x+22,14,x-11,9,x+7,1);g.stroke()
 }
 g.translate(0,-11);g.rotate(.27)
 rect(g,-18,-7,36,17,skid,5)
 poly(g,skid,-15,-4,-9,-16,11,-16,16,-4)
 poly(g,'#263958',-10,-6,-7,-12,8,-12,11,-6)
 rect(g,-14,0,8,4,'#33405c',2);rect(g,6,0,8,4,'#33405c',2)
 g.restore()
 text(g,active?'松手':on?'压弯':'漂移',driftX,driftY+27,25,active?mint:white)
 if(ready)light(g,nitroX,nitroY,127,'#32f5ec9a')
 dial(g,nitroX,nitroY,91,charge,ready?'#069d9e':p.boost?'#0875c4':'#264867',mint)
 bolt(g,nitroX,nitroY-36,.87,ready?'#fffab3':mint)
 text(g,p.boost?'喷射':'氮气',nitroX,nitroY+5,29,white)
 text(g,ready?'就绪':floor(charge*100)+'%',nitroX,nitroY+39,22,ready?'#fff4ac':mint)
 g.restore()
}
const gapText=d=>abs(d)<1?'并驾齐驱':(d<0?'领先 ':'落后 ')+round(abs(d))+' m'
function meter(g,p,me,s,fx){
 const km=round(p.v*3.6),gear=[62,106,149,182,238,999].findIndex(n=>km<n)+1
 const earned=fx.mem.motion?s.p[fx.seat]:p
 const tier=level(earned),full=tier===4,n=full?6:credits(earned)%6
 const highlight=fx.mem.levelAt>fx.now
 chip(g,447,627,386,78,'#091329e8',highlight?amber:'#adcef88c',21)
 chip(g,471,637,66,55,'#293953',null,10)
 text(g,s.phase==='grid'?'N':String(gear),504,664,35,me,'center','italic 900')
 text(g,String(km),625,664,44,white,'right','italic 900')
 text(g,'km/h',637,673,22,me,'left','italic 800')
 text(g,'Lv.'+tier,757,654,25,full||highlight?amber:white,'center','italic 900')
 for(let j=0;j<6;j++)chip(g,715+j*13,677,14,9,j<n?amber:'#465773',null,3)
 if(highlight&&s.phase==='race'){
   const y=fx.reduceMotion?587:586+sin((fx.mem.levelAt-fx.now)*5)*2
   chip(g,474,y-19,331,45,'#0e1733ed',amber,14)
   text(g,'引擎升级   极速 +3 km/h',640,y+4,24,amber,'center','italic bold')
 }
}
function fieldProgress(g,s,i,length){
 const order=raceOrder(s),gap=s.p[1-i].d-s.p[i].d
 // Separate lanes keep all four markers visible even at a standing start.
 // Read both place and distance from the same snapshot on either client.
 rect(g,358,54,560,45,'#091528b8',8)
 for(let k=0;k<4;k++){
   const j=order[k],color=paint[j],y=60+k*11
   const x=367+540*clamp(s.p[j].d/length,0,1)
   const lx=550+68*k
   dot(g,lx,36,5.5,color)
   text(g,racerName(j,i),lx+29,36,20,j===i?white:color)
   rect(g,367,y-1,540,2,'#a9d7ff30')
   rect(g,367,y-2,x-367,4,j===i?color:color+'88')
   dot(g,x,y,5,color)
   if(i===j)dot(g,x,y,2.5,white)
 }
 flags(g,916,63,6)
 chip(g,964,18,216,70,'#0d1734dd','#b5cefb59',18)
 const grid=s.phase==='grid'
 text(g,grid?'–':String(order.indexOf(i)+1),1000,51,42,paint[i],'center','italic 900')
 text(g,'/4',1032,58,23,white,'center','italic 800')
 text(g,'对手差距',1104,38,18,'#b9cff2')
 text(g,gapText(gap),1104,64,20,gap>1?'#ffb8aa':gap< -1?mint:white)
 if(s.left!=null&&!s.finish?.[i]){
   chip(g,958,94,226,39,'#121b35ed',amber,9)
   text(g,'对手已冲线 · 剩 '+ceil(max(0,s.left))+' 秒',1071,114,20,amber)
 }else if(s.stage>0&&!s.result){
   chip(g,966,94,205,37,'#121b35cc',null,8)
   text(g,'赛前总排名 第 '+(raceOrder(s,true).indexOf(i)+1)+' 名',1069,113,20,white)
 }
}
function duelProgress(g,s,i,p,o,length){
 const gap=o.d-p.d,me=paint[i]
 rect(g,367,63,543,9,'#11192d',4);rect(g,367,64,543*clamp(p.d/length,0,1),6,me,4)
 for(const j of [1-i,i]){
   const x=367+543*clamp((j===i?p:o).d/length,0,1),y=j===i?73:61
   dot(g,x,y,12,'#15182b');dot(g,x,y,8.46,paint[j]);if(j===i)dot(g,x,y,3,white)
 }
 flags(g,908,54,6.5)
 chip(g,964,18,216,64,'#0d1734c2','#b5cefb59',18)
 text(g,gapText(gap),1072,51,27,gap>1?'#ffb8aa':gap< -1?mint:white)
 if(s.series.length>1){
   chip(g,966,88,205,37,'#121b35cc',null,8)
   text(g,'总计 '+gapText(gap+s.total[1-i]-s.total[i]),1069,107,20,white)
 }
}
function starMeter(g,s,p,fx){
 const on=p.star>0,filled=on?3:p.stars%3
 const glow=on&&!fx.reduceMotion?1+.08*sin(fx.now*9):1
 // Under the progress lanes, well clear of the top corners used by calls.
 chip(g,358,105,150,49,on?'#532e1ef5':'#0b162edb',on?amber:'#90afd884',14)
 for(let j=0;j<3;j++){
   const active=j<filled,x=388+45*j,y=129,r=16*(on?glow:1)
   if(active&&on)light(g,x,y,24,'#ffb5277a')
   const points=[]
   for(let t=0;t<10;t++){
     const a=t*PI/5,rad=r*(t%2?.50:1)
     points.push(x+sin(a)*rad,y-Math.cos(a)*rad)
   }
   poly(g,active?grad(g,y-r,r*2,'#fffad4','#ffdc58','#ff8d20'):'#415679',...points)
 }
 if(on)rect(g,367,149,132*p.star/STAR,4,amber,2)
 if(p.star>0)return '星驰 · 无惧路锥'
 if(fx.mem.forkUntil>fx.now)return p.gate===1?'蓝门 · 氮气 +36':'金门 · 冲刺加速'
 if(s.length-p.d<=FINALE)return '决胜段 · 双倍充能'
 if(s.clock<.95)return ''
 for(let n=p.next;n<p.next+4;n++){
   const m=gateFor(s,n)
   if(!m||m.d-p.d>204)continue
   const x=520,y=105
   chip(g,x,y,300,49,'#0a172cec','#c9dcff6e',14)
   for(const side of [-1,1]){
     const blue=side===m.cyan,c=blue?'#7cecff':amber
     const u=x+150+side*74
     if(blue)bolt(g,u-40,y+24,.62,c)
     else{
       g.save();g.translate(u-40,y+25);g.rotate(-PI/2)
       arrow(g,0,0,.49,c,1);g.restore()
     }
     text(g,blue?'充能':'加速',u+6,y+25,24,c)
   }
   line(g,'#b9d5ff66',2,x+150,y+10,x+150,y+39)
   return null
 }
 return ''
}
export function hud(g,s,i,fx,p,o){
 driving(g,fx,s.p.length===4&&!s.result)
 const tr=tracks[s.id],m=fx.mem,cup=s.series.length>1,length=s.length??tr.length
 const left=ceil(max(0,s.left??((s.limit??LIMIT)-s.clock))),me=paint[i]
 const done=s.finish?.[i]
 rect(g,0,0,1280,161,grad(g,0,161,'#071325ed','#0a102b8c','#16193200'))
 chip(g,98,18,231,64,'#0d1734b0','#c9d8f942',17)
 text(g,cup?'第'+(s.stage+1)+'站':'我',126,51,cup?22:24,me,'left')
 text(g,tr.name,cup?191:169,51,cup?25:28,white,'left','italic 900')
 text(g,((done?length:p.d)/1000).toFixed(2)+' / '+(length/1000).toFixed(2)+' km',366,37,23,'#e8f5fc','left','italic 700')
 text(g,clockText(left),907,36,29,left<15||s.left!=null?amber:white,'right','italic 900')
 if(s.p.length===4)fieldProgress(g,s,i,length)
 else duelProgress(g,s,i,p,o,length)
 rect(g,0,527,1280,193,grad(g,527,193,'#03092800','#06101c95'))
 if(done){
   chip(g,378,577,524,111,'#091329e8',me,26)
   text(g,'已冲线  ·  '+finishText(done),640,613,34,me,'center','italic 900')
   text(g,s.result?'本站完赛':'等待对手冲线  ·  还剩 '+left+' 秒',640,657,24,white)
   return
 }
 // Reveal the outer cars before launch without moving any touch targets.
 const reveal=s.p.length===4&&s.phase==='grid'&&!fx.reduceMotion&&m.finger==null&&m.slideId==null&&!m.grip
 if(reveal){g.save();g.globalAlpha*=.16+.84*clamp((1.35-s.wait)/1.05,0,1)}
 const d=deck(m)
 direction(g,s,p,i,fx,d);buttons(g,p,i,fx,d)
 if(reveal)g.restore()
 meter(g,p,me,s,fx)
 if(s.phase==='grid'){
   const n=ceil(s.wait-.05)
   chip(g,397,148,486,71,'#0c142dce',tr.color,21)
   text(g,tr.name+'  ·  '+tr.note,640,184,28,white)
   for(let j=0;j<3;j++){
     const x=555+85*j,on=j<4-n
     dot(g,x,282,34,'#10172c');dot(g,x,282,24,on?'#ff3445':'#572337')
     if(on)light(g,x,282,39,'#ff684aac')
   }
   chip(g,347,376,586,54,'#0a1433df','#bbc9ff4a',15)
   text(g,p.kit?'已安装  ·  '+parts.filter((part,j)=>has(p,j)).map(part=>part.name).join('  +  '):
     s.gates?'蓝门充能  ·  金门加速  ·  集三星触发星驰':'左右转向  ·  入弯按漂移，蓄满后松手提速',640,404,25,white)
   return
 }
 const road=route(s.seed,s.id),w=conditions(s.id,p.d),bend=road.bend(p.d+38)
 if(m.motion?.waiting){
   chip(g,477,106,326,49,'#0b162eee',amber,14)
   text(g,'网络波动，正在同步',640,131,24,amber)
   return
 }
 const tip=s.gates?starMeter(g,s,p,fx):''
 if(tip===null)return
 let call=p.impact?'碰到路锥':p.rough>.18?'回到赛道':s.clock<.81?'出发！':p.air?'飞跃加速':
   p.bank>=READY?'松开漂移提速':tip|| (p.boost?'氮气喷射':m.wait>fx.now?'氮气未满':m.prize>fx.now?m.title:
   p.slip?'尾流跟车':p.turn*road.bend(p.d)>.23?'漂移蓄能':abs(w.wind)>.23?(w.wind>0?'横风向右':'横风向左'):
   w.ice>.51?'冰面减抓地':abs(bend)>.58?(bend>0?'前方右弯':'前方左弯'):'')
 if(call){
   const warning=p.impact||p.rough>.18,clr=warning?'#ffab7b':mint
   const w=s.gates?300:240,x=520,color=call===tip&&(p.star||p.gate===2&&m.forkUntil>fx.now)?amber:clr
   chip(g,x,106,w,49,'#0b162eee',color,14)
   text(g,call,x+w/2,131,24,color)
 }
}
function pitCard(g,b,part,own,rival,fx){
 const {x,y,w,h}=b,c=parts[part]
 const border=own?paint[fx.seat]:rival?paint[1-fx.seat]:'#51688d'
 rect(g,x,y+7,w,h,'#080e1b',19)
 rect(g,x,y,w,h,grad(g,y,h,own?'#27495b':'#213754','#121c34'),19)
 g.lineWidth=own||rival?4:2;g.strokeStyle=border;g.beginPath();g.roundRect(x+1,y+1,w-2,h-2,18);g.stroke()
 light(g,x+68,y+61,75,c.color+'2c')
 partIcon(g,part,x+63,y+64,.95)
 text(g,c.name,x+128,y+65,32,c.color,'left','italic 900')
 line(g,'#98aece5c',1.6,x+33,y+119,x+w-33,y+119)
 text(g,c.a,x+w/2,y+152,26,white)
 text(g,c.b,x+w/2,y+188,26,white)
 if(own)racerBadge(g,x+w-105,y-17,fx.seat,fx.seat)
 if(rival)racerBadge(g,x+w-(own?205:105),y-17,1-fx.seat,fx.seat)
}
function fieldStandings(g,s,i,x,y){
 const order=raceOrder(s,true)
 text(g,'我的总排名   '+(order.indexOf(i)+1)+' / 4',473,54,28,mint,'left','italic 900')
 const cols=[95,241,381,517,624]
 ;['总排名','本站用时','累计里程','累计用时','引擎'].forEach((label,k)=>text(g,label,x+cols[k],y+27,21,'#abc5e0'))
 for(const [k,j] of order.entries()){
   const b=y+67+k*40,c=paint[j],t=s.finish?.[j]
   if(j===i)chip(g,x+17,b-18,652,36,c+'23',null,9)
   text(g,String(k+1),x+43,b,24,k===0?amber:white,'center','italic 900')
   dot(g,x+68,b,5,c)
   text(g,racerName(j,i),x+102,b,22,c)
   if(j>=2)text(g,'AI',x+147,b,17,c,'center','italic 900')
   text(g,t?finishText(t):'未冲线',x+cols[1],b,22,t?white:'#b4c3de')
   text(g,round(s.total[j])+' m',x+cols[2],b,22,c)
   text(g,finishText(s.times[j]),x+cols[3],b,22,white)
   text(g,'Lv.'+level(s.p[j]),x+cols[4],b,21,amber,'center','italic 900')
 }
}
function duelStandings(g,s,i,x,y){
 const gap=s.total[1-i]-s.total[i]
 text(g,'累计 '+gapText(gap),473,54,28,gap>0?'#ffbeb5':mint,'left')
 text(g,'本场里程',x+277,y+39,23,'#abc5e0');text(g,'累计里程',x+454,y+39,23,'#abc5e0')
 text(g,'引擎',x+590,y+39,23,'#abc5e0')
 for(const j of [i,1-i]){
   const b=y+(j===i?97:164)
   racerBadge(g,x+57,b-20,j,i)
   text(g,round(s.p[j].d)+' m',x+277,b,28,white)
   text(g,round(s.total[j])+' m',x+454,b,31,paint[j])
   text(g,'Lv.'+level(s.p[j]),x+590,b,25,amber,'center','italic 900')
 }
 line(g,'#a5baff32',2,x+47,y+130,x+619,y+130)
}
export function intermission(g,s,fx){
 driving(g,fx,false)
 const i=fx.seat,n=s.stage,m=fx.mem
 const picked=m.repair?.stage===n&&fx.now-m.repair.at<.35?m.repair.v:s.pit[i]
 const tr=tracks[s.series[n+1]]
 backdrop(g,fx.now)
 flags(g,118,31,10)
 text(g,'第 '+(n+1)+' 站完赛',181,54,36,white,'left','italic 900')
 text(g,'下一站',824,53,25,white,'left')
 text(g,tr.note,1174,53,24,tr.color,'right')
 const x=92,y=93
 chip(g,x,y,688,216,'#192940','#526888',37)
 if(s.p.length===4)fieldStandings(g,s,i,x,y)
 else duelStandings(g,s,i,x,y)
 courseCard(g,s,s.series[n+1],fx,center(822,y,354,216),false,false)
 text(g,'进站改装',93,359,32,white,'left','italic 900')
 text(g,'任选一件，效果持续到杯赛结束',277,361,24,'#baceec','left')
 chip(g,1012,321,161,55,'#283854','#50658b',13)
 text(g,ceil(s.wait)+' 秒',1093,349,29,s.wait<3?mint:amber)
 for(let j=0;j<3;j++){
   const part=3*n+j
   pitCard(g,pitBox(j),part,picked===part,s.pit[1-i]===part,fx)
 }
 const agree=s.pit[1-i]>=0
 text(g,picked<0?'点选改装件，超时默认安装「'+parts[3*n].name+'」':
   '已选「'+parts[picked].name+'」  ·  '+(agree?'准备下一站':'等待对手改装'),640,663,25,picked<0?'#d0def2':mint)
}
