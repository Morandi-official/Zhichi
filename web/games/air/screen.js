import {ink,paper,crew,light,bound,pen,line,dot,box,text,sky,enemy,plane,sprite} from './ink.js'
import {CARDS,STAGES,predict} from './rules.js'
import {remoteBlend} from './remote.js'
import {cue,tune,freezeAudio} from './audio.js'
export {dispose} from './audio.js'

const scores=[100,500,1500,10000],reward=['双倍火力','炸弹 +1','机体修复']
const tints=['#166b78','#9a4b29','#515782']
const slot=n=>229+190*n
const where=fx=>fx.seat===1?1:0
function stopMotion(m){
 m.target=null;m.finger=null;m.visual=null;m.bank=[0,0];m.poses=[]
}
function sync(m,s){
 // Pause can follow a completed flick, when no pointer is left to cancel.
 // Handle it even before an AudioContext has been unlocked.
 if(!m.freeze)m.freeze=on=>{
  if(on&&!m.airFrozen)stopMotion(m)
  freezeAudio(m,on)
 }
 const token=s.seed+'/'+s.stage+'/'+(s.phase==='pick')
 if(m.airToken!==token){
  m.airToken=token;m.pending=null;stopMotion(m)
 }
}
// Dragging is relative, so the plane never teleports under a newly placed
// finger. Rebase every delta at the wall to make reversing instant.
export function touch(s,e,fx){
 const m=fx.mem,i=s.solo?0:where(fx),p=s.p[i]
 sync(m,s)
 if(!p||s.result||m.airFrozen)return
 if(s.phase==='pick'){
  if(e.type!=='down'||p.pick>=0||e.x<51||e.x>669)return
  const k=Math.floor((e.y-slot(0))/190)
  if(k<0||k>2||e.y>slot(k)+166||!CARDS[p.cards[k]])return
  if(m.pending&&fx.now-m.pending.at<.65)return
  m.pending={at:fx.now,k};cue(fx,'button','select');fx.buzz?.(13)
  return {pick:k,stage:s.stage}
 }
 if(p.hp<=0){stopMotion(m);return}
 if(e.type==='down'){
  if(Math.hypot(e.x-71,e.y-925)<61){
   if(!p.bombs||fx.now-(m.bombAt??-2)<.69){
    m.empty=fx.now;fx.sound?.('tick');return
   }
   m.bombAt=fx.now;fx.buzz?.(19);cue(fx,'button','tap')
   return {bomb:1}
  }
  if(m.finger)return
  const anchor=m.visual||p
  m.finger={id:e.id,x:e.x,y:e.y,tx:anchor.x,ty:anchor.y}
  return
 }
 const f=m.finger
 if(!f||f.id!==e.id)return
 if(e.type==='cancel'){stopMotion(m);return}
 const dx=e.x-f.x,dy=e.y-f.y
 f.x=e.x;f.y=e.y
 if(e.type==='up')m.finger=null
 if(!Number.isFinite(dx+dy)||!dx&&!dy)return
 f.tx=bound(f.tx+dx*1.09,34,686);f.ty=bound(f.ty+dy*1.09,105,927)
 const x=Math.round(f.tx),y=Math.round(f.ty)
 m.lastMotion=fx.now
 m.target={x,y,seq:Math.max(fx.seq||0,fx.ack||0)+1,remaining:Infinity,progress:fx.now}
 return {x,y}
}
export function pulse(s,fx){
 const m=fx.mem
 if(m.finger&&m.target&&s.phase!=='pick'&&fx.now-m.lastMotion>.16&&fx.ack<m.target.seq){
  return {x:m.target.x,y:m.target.y}
 }
}
function mix(a,b,f){
 if(!b||f>=1||Math.abs(a.x-b.x)+Math.abs(a.y-b.y)>150)return a
 return {...a,x:b.x+(a.x-b.x)*f,y:b.y+(a.y-b.y)*f}
}
// The input acknowledgement confirms the target, not arrival. Continue at
// simulation speed while the authoritative plane is closing the gap. Stop
// predicting on a contrary correction, a stalled stream, or a stale command.
function tracking(q,fx){
 const m=fx.mem,a=m.target
 if(!a||fx.now-m.lastMotion>2)return false
 const rtt=fx.rtt||0
 if((fx.ack||0)<a.seq)return fx.now-m.lastMotion<bound(2*rtt+.16,.36,1)
 const left=Math.hypot(q.x-a.x,q.y-a.y)
 if(!left||left>a.remaining+1)return false
 if(left<a.remaining){a.remaining=left;a.progress=fx.now}
 return fx.now-a.progress<bound(rtt+.16,.24,.56)
}
export function motion(s,fx,seat){
 const m=fx.mem,f=bound(fx.alpha??1,0,1)
 sync(m,s)
 if(m.anchor!==fx.prev){
  m.anchor=fx.prev;m.last=new Map()
  if(fx.prev)for(const key of ['enemies','shots','drops']){
   for(const o of fx.prev[key])m.last.set(o.id,o)
  }
 }
 const remote=s.solo||s.result||s.phase==='pick'||fx.prev?.stage!==s.stage?
  f:remoteBlend(fx,s.time,fx.prev.time)
 const arr=k=>s[k].map(o=>mix(o,m.last?.get(o.id),k==='shots'&&o.i===seat?f:remote))
 const p=s.p.map((q,i)=>{
  let pos=mix(q,fx.prev?.p?.[i],i===seat?f:remote)
  if(i===seat){
   if(!q.hp)stopMotion(m)
   const dt=bound(fx.dt||1/60,0,.05)
   if(m.target&&!tracking(q,fx)){
    if(m.finger&&(m.target.x!==q.x||m.target.y!==q.y)){
     m.finger.tx=q.x;m.finger.ty=q.y
    }
    m.target=null
   }
   if(!m.visual)pos=q
   if(q.hp&&(m.target||m.visual)){
    const goal=m.target||q
    pos={...q,...predict(m.visual||q,goal.x,goal.y,dt)}
   }
   m.visual=pos
  }
  const dx=pos.x-(m.poses[i]?.x??pos.x)
  const target=bound(dx*.012,-.2,.2)
  m.bank[i]+=(target-m.bank[i])*bound((fx.dt||.016)*15,0,1)
  m.poses[i]=pos
  return pos
 })
 return {p,enemies:arr('enemies'),shots:arr('shots'),drops:arr('drops')}
}
function feedback(s,fx,seat){
 const m=fx.mem,t=fx.now
 m.bursts??=[]
 for(const e of s.events){
  if(e.id<=(m.eventId||0))continue
  m.eventId=e.id
  const own=e.i===seat
  if(e.k==='kill'){
   if(t-(m.lastKill??-1)>.115||e.n>1){fx.sound?.(e.n>=1?'boom':'pop');m.lastKill=t}
  }else if(e.k==='hit'){
   if(own){fx.sound?.('hit');fx.buzz?.(33);m.hitAt=t}
  }else if(e.k==='bomb'){
   fx.sound?.('boom');if(own)fx.buzz?.(47)
  }else if(e.k==='drop'){
   cue(fx,'out_porp','coin');if(own)fx.buzz?.(10)
  }else if(e.k==='rescue'||e.k==='combo'||e.k==='up'){
   cue(fx,'achievement','good',.37,.35)
   if(own)fx.buzz?.(16)
  }
  m.bursts.push({...e,start:t})
 }
 m.bursts=m.bursts.filter(e=>t-e.start<.87).slice(-28)
 if(s.phase==='boss'&&m.bossStage!==s.stage){
  cue(fx,'big_spaceship_flying','dash',.27);m.bossStage=s.stage
 }
 for(const b of s.shots)if(b.i===seat&&b.id>(m.lastShot||0)){
  m.lastShot=b.id
  cue(fx,'bullet','shoot',.14,.132)
 }
}
function bursts(g,m,t,reduce){
 for(const e of m.bursts){
  const dt=t-e.start,v=dt/.87,x=e.x,y=e.y,c=crew[e.i]||ink
  g.save()
  g.globalAlpha=bound(2.7*(1-v),0,1)
  let label=''
  if(e.k==='kill'){
   const k=Math.min(e.n,2),f=1+Math.floor(dt*(k===2?13:16)),w=[54,81,126,196][e.n]
   if(f<=(k===2?6:4))sprite(g,m,'enemy'+k+'_down'+f,x,y,w,w*[.75,1.18,1.48,1.17][e.n])
   if(dt<.4&&!reduce){
    const a=dt/.4
    dot(g,x,y,(1-(1-a)**3)*w*.57,null,'#fff7da',4*(1-a))
    for(let n=0;n<8;n++){
     const r=(n%3+3)*w*a*.29,A=e.id+n*2.407
     const dx=Math.cos(A),dy=Math.sin(A)
     line(g,x+dx*r,y+dy*r,x+dx*(r+8),y+dy*(r+8),n%2?ink:'#bd542e',3.5*(1-a))
    }
   }
   label='+'+scores[e.n]
  }else if(e.k==='bomb'){
   if(!reduce&&v<.73){
    dot(g,x,y,1500*v,null,'#fffce3b0',27*(1-v))
    dot(g,x,y,1420*v,null,'#26393e78',3)
   }
   label='全屏轰炸'
  }else if(e.k==='combo')label=e.n+' 连击  +500'
  else if(e.k==='up')label=CARDS[e.n]?.name||''
  else if(e.k==='rescue')label='救援成功  +1000'
  else if(e.k==='drop')label=reward[e.n]
  else if(e.k==='hit')label=e.n?'−1':'紧急迫降'
  if(label){
   const n=e.k==='kill'&&e.n<2?21:26
   const pad=label.length*n/2
   text(g,label,bound(x,pad,720-pad),bound(y-33-(reduce?0:v*58),111,960),n,e.k==='hit'?'#b73726':c,'center',paper)
  }
  g.restore()
 }
}
function shot(g,m,b){
 const {x,y,k,i}=b
 if(i===2||k===3){
  dot(g,x,y,8.6,'#ce4329',ink,2.4);dot(g,x,y,3.6,'#fff8ca')
 }else if(k===2){
  pen(g,'M'+x+' '+(y-15)+'l6 12v12l-6 -3 -6 3v-12Z',light[i],ink,2.1)
  line(g,x,y+8,x,y+17,'#bc572e',4)
 }else{
  line(g,x,y+6,x,y+17,light[i]+'b0',4)
  if(!sprite(g,m,'bullet'+(k+1),x,y,k?10:8,19))box(g,x-4,y-10,8,19,4,paper,ink,1.5)
  line(g,x,y-4,x,y+5,crew[i],2.7)
 }
}
function parcel(g,m,d,t){
 g.save()
 g.translate(d.x,d.y)
 g.rotate(Math.sin(t*4+d.id)*.09)
 if(d.k===2||!sprite(g,m,'award_type_'+d.k,0,0,55,84)){
  pen(g,'M-26 -17C-25 -51 25 -51 26 -17Q0 -27 -26 -17Z',paper,ink,2.5)
  line(g,-23,-18,-12,8);line(g,23,-18,12,8)
  box(g,-20,2,40,35,6,paper,ink,2.5)
  line(g,0,10,0,29,'#216851',7);line(g,-10,20,10,20,'#216851',7)
 }
 g.restore()
 text(g,['双发','炸弹','维修'][d.k],d.x,d.y+56,19,[crew[0],crew[1],'#245c41'][d.k],'center',paper)
}
function pilotHud(g,p,i,own){
 const x=i?457:80,c=crew[i]
 dot(g,x+17,36,18,c,ink,2.3)
 text(g,i?'B':'A',x+17,35,23,paper)
 if(own)dot(g,x+17,36,23,null,c,1.8)
 text(g,String(p.score).padStart(6,'0'),x+47,28,27,ink,'left','',850)
 const w=131/p.max
 for(let j=0;j<p.max;j++)box(g,x+47+w*j,48,w-3,11,2,j<p.hp?c:'#b6b5ac',ink,1.1)
 if(p.combo>=3)text(g,p.combo+' 连击',x+47,90,20,c,'left',paper)
}
function hud(g,s,fx,seat){
 const p=s.p[seat],m=fx.mem,t=fx.now,c=crew[seat],boss=s.phase==='boss'
 box(g,-5,-7,730,80,5,'#f8f6eae8',ink,2.6)
 pilotHud(g,s.p[0],0,seat===0)
 if(s.p[1])pilotHud(g,s.p[1],1,seat===1)
 else{
  text(g,'击落',506,36,22,shale)
  text(g,p.kills+' 架',557,36,25,ink,'left')
 }
 box(g,277,0,166,72,0,boss?'#783828':ink)
 text(g,(boss?'首领':'航段')+' '+s.stage+' / '+STAGES,360,20,20,paper)
 text(g,Math.ceil(s.left)+' 秒',360,50,23,s.left<=5?'#ffba89':paper)
 if(boss){
  const target=s.enemies.find(e=>e.k===3)
  if(target){
   box(g,239,80,242,12,6,paper,ink,2)
   box(g,241,82,238*target.hp/target.max,8,4,'#b8402d')
  }
 }
 g.save()
 if(Math.hypot((m.visual||p).x-71,(m.visual||p).y-925)<101)g.globalAlpha=.26
 else if(!p.bombs||p.hp<1)g.globalAlpha=.52
 dot(g,71,925,50,'#fff9e7e6',ink,3.2)
 dot(g,71,925,44,null,ink,1.5)
 if(!sprite(g,m,'bomb',68,915,58,37))dot(g,70,915,17,ink)
 text(g,'× '+p.bombs,71,948,23,ink)
 g.restore()
 if(t-(m.empty??-2)<.8)text(g,p.bombs?'冷却中':'暂无炸弹',76,855,21,ink,'center',paper)
 if(p.double>0){
  box(g,536,933,165,45,22,crew[seat],ink,2)
  text(g,'双发  '+Math.ceil(p.double)+' 秒',618,955,22,paper)
 }
 if(s.time<3.8&&!m.lastMotion){
  box(g,149,905,421,55,25,'#fffcefd9',ink,1.6)
  text(g,'拖动飞行 · 自动射击 · 左下轰炸',359,932,23,ink)
 }else if(!s.solo){
  text(g,'我方 '+(seat?'B':'A')+'  ·  '+p.kills+' 架',159,958,19,c,'left',paper)
 }
}
const shale='#465358'
const medals=[
 'M-4 -29L-21 0H-7L-12 27L23 -7H7L12 -29Z',
 'M-23 19L0 -2L23 19V7L0 -15L-23 7Z M-23 -6L0 -27L23 -6',
 'M0 -26L7 -11L30 4L30 11L6 5L4 19L12 26H-12L-4 19L-6 5L-30 11V4L-7 -11Z',
 'M-12 3Q-9 -22 22 -25Q23 7 -4 14L-12 3ZM-10 0L-24 4L-16 -8L-7 -10M-2 12V24L9 14V7M-14 12L-24 23',
 'M-8 21V-9L0 -24L8 -9V21ZM-23 -7L0 -33L23 -7M-24 12H24',
 'M-24 -23H-9V6Q0 23 9 6V-23H24V8C22 36 -22 36 -24 8ZM-22 -10H-11M11 -10H22',
 'M-21 -18L0 -27L21 -18V4Q16 21 0 29Q-16 21 -21 4ZM-11 0H11M0 -11V11',
 'M-12 -13L4 -19Q19 -19 23 -4Q27 15 8 22Q-11 26 -20 11Q-26 -4 -12 -13ZM1 -19V-25L13 -30',
 'M-22 -20L0 -26L22 -20V-1Q16 19 0 27Q-16 19 -22 -1ZM-10 0L-2 8L12 -9',
 'M-20 -1L-6 -23L-7 -8H8L3 3H18L1 26L3 12H-12L-7 -1Z',
 'M-20 25L21 -21M-20 -21L20 25M9 -22H21V-10M-9 -22H-21V-10',
 'M-23 11L0 -14L23 11M-23 -3L0 -28L23 -3M-15 15V25M0 5V25M15 15V25'
]
function supply(g,s,fx,seat){
 const p=s.p[seat],m=fx.mem
 const choice=p.pick>=0?p.pick:fx.now-m.pending?.at<1?m.pending.k:-1
 g.fillStyle='#2130379e';g.fillRect(0,0,720,1000)
 text(g,'航段 '+String(s.stage).padStart(2,'0')+'   /   '+STAGES,360,87,25,'#ecdfb8')
 text(g,'机库整备',360,144,51,paper)
 text(g,choice>=0?'已确认强化 · 等待编队就绪':'选一项强化，效果持续至本局结束',360,193,24,paper)
 for(let j=0;j<3;j++){
  const id=p.cards[j],card=CARDS[id]
  if(!card)continue
  const level=p.levels[id]+1,c=tints[id%3],chosen=j===choice
  const y=slot(j),dy=fx.reduceMotion?0:Math.sin(fx.now*2.4+j*.95)*2
  g.save();g.translate(0,dy)
  if(choice>=0&&!chosen)g.globalAlpha=.63
  box(g,55,y+8,618,166,19,'#101c2699')
  box(g,51,y,618,166,19,chosen?'#fff5cc':paper,chosen?'#f9d377':ink,chosen?6:3)
  box(g,59,y+8,602,150,13,null,c,1.5)
  dot(g,145,y+83,57,null,c,1.7)
  dot(g,145,y+83,49,c)
  g.save();g.translate(145,y+83)
  pen(g,medals[id],null,paper,5)
  g.restore()
  text(g,card.name,228,y+52,33,ink,'left')
  const label=level===1?'新增':'叠加'
  text(g,chosen?'已选择':label,604,y+52,22,c,'right')
  for(let k=0;k<3;k++)box(g,391+31*k,y+41,24,20,4,k<level?c:null,c,2)
  const parts=card.desc.length>16?[card.desc.slice(0,14),card.desc.slice(14)]:[card.desc]
  parts.forEach((v,k)=>text(g,v,228,y+(parts.length===1?108:95)+30*k,23,shale,'left','',620))
  g.restore()
 }
 text(g,(s.solo?'单机':'机师 '+(seat?'B':'A'))+'    ·    '+Math.ceil(s.left)+' 秒后自动起飞',360,851,26,paper)
 const buddy=s.p[1-seat]
 text(g,buddy?.pick>=0?'搭档已就绪':choice>=0?'出发前会补充机体耐久':'同一强化可叠加三层',360,904,21,'#e5e1ca')
}
export function draw(g,s,fx){
 const m=fx.mem,seat=s.solo?0:where(fx),t=s.time+(s.phase==='pick'?0:Math.min(fx.age||0,.07))
 const v=motion(s,fx,seat)
 tune(fx,s);feedback(s,fx,seat)
 g.lineCap=g.lineJoin='round'
 sky(g,m,fx.reduceMotion?t*.24:t)
 g.save()
 const hit=fx.now-(m.hitAt??-5)
 if(hit<.24&&!fx.reduceMotion)g.translate(Math.sin(hit*93)*5*(1-hit/.24),Math.cos(hit*62)*4*(1-hit/.24))
 for(const e of v.enemies)enemy(g,m,e,t)
 for(const b of v.shots)if(b.i!==2)shot(g,m,b)
 for(const d of v.drops)parcel(g,m,d,t)
 for(const i of [1-seat,seat]){
  const p=v.p[i]
  if(!p)continue
  plane(g,m,p,i,t,fx.reduceMotion?0:m.bank[i],i===seat)
  if(!s.solo&&p.hp>0){
   const x=bound(p.x+42,16,704),y=p.y-40
   dot(g,x,y,14,crew[i],paper,2)
   text(g,i?'B':'A',x,y,18,paper)
  }
 }
 bursts(g,m,fx.now,fx.reduceMotion)
 for(const b of v.shots)if(b.i===2)shot(g,m,b)
 g.restore()
 if(s.phase==='pick')supply(g,s,fx,seat)
 else hud(g,s,fx,seat)
}
