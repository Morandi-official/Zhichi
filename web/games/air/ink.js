// Graphite, tracing paper and two spot colours. Each airframe is drawn once
// per resolution. Keeping moving parts separate lets slow devices reuse ink.
export const ink='#30373b',paper='#f5f2e6',crew=['#006d87','#b54726'],light=['#94e6f0','#ffd29d']
const steel='#afb3ad',shale='#535c60',silver='#d7dad2',coal='#222a2f'
export const bound=(n,a,b)=>Math.max(a,Math.min(b,n))
export function pen(g,d,fill,edge=ink,w=2){
 const p=new Path2D(d)
 if(fill){g.fillStyle=fill;g.fill(p)}
 if(edge){g.strokeStyle=edge;g.lineWidth=w;g.stroke(p)}
}
export function line(g,x,y,a,b,c=ink,w=1.6){
 g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.strokeStyle=c;g.lineWidth=w;g.stroke()
}
export function dot(g,x,y,r,c,b,w=2){
 g.beginPath();g.arc(x,y,r,0,Math.PI*2)
 if(c){g.fillStyle=c;g.fill()}
 if(b){g.strokeStyle=b;g.lineWidth=w;g.stroke()}
}
export function box(g,x,y,w,h,r,c,b,d=2){
 g.beginPath();g.roundRect(x,y,w,h,r)
 if(c){g.fillStyle=c;g.fill()}
 if(b){g.strokeStyle=b;g.lineWidth=d;g.stroke()}
}
export function text(g,v,x,y,n,c=ink,align='center',edge='',weight=800){
 g.textAlign=align;g.textBaseline='middle'
 g.font=weight+' '+n+'px system-ui,"Noto Sans SC",sans-serif'
 if(edge){g.strokeStyle=edge;g.lineWidth=4;g.strokeText(v,x,y)}
 g.fillStyle=c;g.fillText(v,x,y)
}
const mirror=(g,fn)=>{
 g.save();fn();g.scale(-1,1);fn();g.restore()
}
function random(seed){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
function stamp(g,m,key,x,y,w,h,scale,fn){
 if(typeof document==='undefined'){g.save();g.translate(x,y);fn(g);g.restore();return}
 const images=m.sheets??=Object.create(null)
 let c=images[key]
 if(!c){
  c=document.createElement('canvas')
  c.width=Math.ceil(w*scale);c.height=Math.ceil(h*scale)
  const a=c.getContext('2d')
  a.scale(c.width/w,c.height/h);a.translate(w/2,h/2);a.lineCap=a.lineJoin='round'
  fn(a);images[key]=c
 }
 g.drawImage(c,x-w/2,y-h/2,w,h)
}
const films=['background','hero1','hero2','award_type_0','award_type_1','bomb','bullet1','bullet2']
for(let i=0;i<3;i++){
 films.push('enemy'+i)
 if(i)films.push('enemy'+i+'_hit')
 for(let f=1;f<=(i===2?6:4);f++)films.push('enemy'+i+'_down'+f)
}
export function sprite(g,m,id,x,y,w,h){
 const a=m.art?.[id]
 if(!a?.complete||!a.naturalWidth)return false
 g.drawImage(a,x-w/2,y-h/2,w,h);return true
}
function fibre(g){
 g.translate(-360,-500)
 const tone=g.createRadialGradient(300,385,96,317,460,698)
 tone.addColorStop(0,'#ecece2');tone.addColorStop(1,'#c9d0ca')
 g.fillStyle=tone;g.fillRect(0,0,720,1000)
 for(let x=0;x<720;x+=45)line(g,x+.5,0,x+.5,1000,'#334b5711',1)
 for(let y=0;y<1000;y+=45)line(g,0,y+.5,720,y+.5,'#334b5711',1)
 const r=random(183)
 for(let i=0;i<11300;i++){
  const x=r()*720,y=r()*1000
  g.fillStyle=i%2?'#30475315':'#ffffff6b'
  g.fillRect(x,y,r()*1.8+.3,r()*1.2+.4)
 }
 for(let i=0;i<900;i++){
  const x=r()*720,y=r()*1000
  line(g,x,y,x+r()*8,y+r()*4-2,i%2?'#ffffff53':'#27384913',r()+.3)
 }
}
function cumulus(g){
 pen(g,'M-142 19Q-140 -4 -102 0Q-105 -27 -78 -27Q-68 -47 -42 -39C-27 -100 68 -86 66 -33Q103 -43 111 -2Q151 -11 147 18Q137 31 74 30Q28 44 -67 34Q-134 35 -142 19Z','#f9faf1','#64716f',1.9)
 pen(g,'M-133 14Q-114 14 -94 10L-90 2M-98 0Q-89 -14 -76 -11Q-71 -25 -50 -18M-41 -36Q-41 -54 -15 -63M5 -71Q48 -73 54 -32M58 -29Q67 -24 68 -13M76 -15Q96 -12 95 3M-39 45L83 41M95 39L119 38M-118 43L-79 44',null,'#7b8581',1.7)
 for(let i=0;i<35;i++){
  const x=-126+i*7.2,y=20-9*Math.cos(i*.72)
  line(g,x,y,x-7,y+8,'#53626065',1.3)
 }
}
function compass(g){
 dot(g,0,0,136,null,ink,1);dot(g,0,0,125,null,ink,1.7)
 for(let i=0;i<48;i++){
  line(g,0,-125,0,i%6?-131:-145,ink,i%6?1:2.5)
  g.rotate(Math.PI/24)
 }
 for(let i=0;i<8;i++){
  g.save();if(i%2)g.scale(.65,.65)
  pen(g,'M0 -116L17 -15L0 0Z',shale,ink,1)
  pen(g,'M0 -116L-17 -15L0 0Z',paper,ink,1)
  g.restore();g.rotate(Math.PI/4)
 }
 dot(g,0,0,11,paper,ink,2);text(g,'N',0,-163,23)
}
export function sky(g,m,t){
 if(!m.art&&typeof Image==='function'){
  m.art={}
  for(const name of films){
   const frame=m.art[name]=new Image()
   frame.src='art/air/'+name+'.png'
  }
 }
 stamp(g,m,'paper',360,500,720,1000,1,fibre)
 g.save()
 g.globalAlpha=.41
 const scroll=t*48%1278
 sprite(g,m,'background',360,scroll+639,720,1278)
 sprite(g,m,'background',360,scroll-639,720,1278)
 g.globalAlpha=.087
 stamp(g,m,'rose',140,((t*18+825)%1500)-210,369,370,1,compass)
 g.globalAlpha=.19
 for(let i=0;i<6;i++){
  g.save()
  const q=i%2?.65:1.16
  g.translate(i%2?635-i*51:35+i*53,((t*(i%2?24:40)+i*247+342)%1440)-200)
  g.scale(i%3?q:-q,q)
  stamp(g,m,'cloud',0,0,310,164,1.15,cumulus)
  g.restore()
 }
 g.globalAlpha=.23
 for(let i=0;i<42;i++){
  const y=i*25+(t*58)%25
  line(g,0,y,i%4?6:13,y,ink,1.5);line(g,720,y,i%4?714:707,y,ink,1.5)
 }
 g.restore()
}
function fuselage(g,c,h){
 pen(g,'M0 -44C-11 -34 -11 -17 -9 2L-4 32L0 39L5 30L10 0Q12 -31 0 -44Z',paper,coal,2.7)
 pen(g,'M1 -40Q10 -24 6 4L1 34L4 -8Z',steel,null)
 pen(g,'M-7 -29Q-3 -41 0 -43Q5 -40 8 -29Z',c,ink,1.7)
 pen(g,'M-7 -6Q-7 -22 0 -22Q8 -21 7 -6L4 5H-4Z',c,coal,2)
 pen(g,'M-5 -13L-1 -19L3 -18L-4 -8Z',h,null)
 line(g,-5,-5,5,-5,paper,1.2)
 line(g,0,17,0,40,coal,3);line(g,-1,19,-1,36,h,1)
}
function pilot(g,i){
 const c=crew[i],h=light[i]
 mirror(g,()=>{
  pen(g,'M3 22L17 29L18 36L2 33Z',c,coal,2.3)
  pen(g,'M17 -17L20 -17L21 -2L17 -2Z',ink,coal,2)
  pen(g,i?'M4 -24L16 -16L36 9L37 18L7 10Z':'M5 -23L35 0Q39 4 37 15L4 8Z',paper,coal,3)
  pen(g,i?'M24 -5L35 9L36 16L24 13Z':'M25 -6L35 1L36 13L25 11Z',c,ink,1.3)
  line(g,11,4,34,i?13:9,shale,1.5)
  line(g,14,-12,14,2,shale,1.3)
  line(g,20,-6,20,6,shale,1.2)
  dot(g,29,i?8:5,3.2,paper);dot(g,29,i?8:5,1.7,c)
  for(let n=0;n<4;n++)line(g,10+n*3,6+n*.7,12+n*3,4+n*.7,ink,.9)
 })
 fuselage(g,c,h)
}
function scout(g){
 mirror(g,()=>{
  pen(g,'M0 -10L6 -17L12 -16L9 -6L21 -7L24 0L7 8L2 16H0Z',steel,coal,2.5)
  line(g,7,-3,19,-4,ink,1.3)
  pen(g,'M16 -6L20 -6L22 0L18 1Z',coal,null)
 })
 pen(g,'M0 18Q-7 9 -3 -10L0 -14L4 -9Q6 12 0 18Z',shale,coal,2)
 line(g,-1,1,-1,8,paper,1.8)
}
function heavy(g,k){
 const big=k>=2,boss=k===3
 mirror(g,()=>{
  pen(g,'M3 -30L24 -41L28 -39L28 -31L6 -19Z',shale,coal,2)
  line(g,11,-28,23,-34,silver,1)
  pen(g,'M3 -7L30 -19Q36 -19 36 -12L34 1L8 23L1 26Z',big?shale:silver,coal,2.2)
  pen(g,'M6 -3L34 -14L33 -4L6 16Z',big?steel:'#929892',coal,1.2)
  pen(g,'M25 -15L30 -17L30 3L25 7Z',boss?'#9b3722':coal,coal,1.1)
  line(g,10,8,30,-5,paper,.8)
  for(let j=0;j<6;j++)line(g,10+j*2.3,12-j*1.5,13+j*2.3,7-j*1.5,coal,.7)
  if(big){
   pen(g,'M13 -19L18 -25L22 -20L23 9L20 19L15 19L12 9Z',shale,coal,1.7)
   pen(g,'M14 -16L17 -19L17 10L14 7Z',steel,null)
   box(g,13,5,9,6,1,boss?'#bd5735':silver,coal,1.3)
   for(let j=0;j<3;j++)line(g,15,-10+j*3,20,-10+j*3,coal,1.3)
   if(boss){
    pen(g,'M25 -10L28 -20L31 -10L32 5L28 13L25 6Z',steel,coal,1.5)
    line(g,28,6,28,15,coal,2)
    dot(g,28,-5,2.6,coal,paper,.7)
   }
  }else{line(g,20,8,20,14,coal,2.7);dot(g,26,-3,3,steel,ink,1)}
 })
 pen(g,'M0 -41L6 -31Q8 -17 10 7L8 31Q6 42 0 45Q-8 38 -9 29L-10 4L-5 -32Z',big?shale:silver,coal,2.2)
 pen(g,'M-1 -35L-7 4L-5 31L0 40L-2 15Z',big?steel:paper,null)
 pen(g,'M-6 19L-4 8L0 5L5 8L7 20L2 25L-4 25Z',coal,coal,1.2)
 line(g,-4,16,0,10,boss?'#ff9f72':silver,1.8)
 line(g,-6,30,6,30,boss?'#ed8460':paper,2.4)
 line(g,0,-41,0,-25,coal,2)
 if(big){
  dot(g,0,-11,6.8,boss?'#9f3828':coal,paper,1)
  pen(g,'M-4 -13L0 -10L4 -13L0 -7Z',paper,null)
 }
}
const dims=[[48,36],[72,88],[118,170],[196,226]]
export function enemy(g,m,e,t){
 const [w,h]=dims[e.k]
 if(e.y<-h*.6)return
 g.save()
 g.translate(e.x,e.y)
 if(e.k===3)g.rotate(Math.sin(t*2)*.025)
 const key='air-'+e.k
 const original=e.k<3&&sprite(g,m,'enemy'+e.k+(e.k&&e.hit>0?'_hit':''),0,0,w,h)
 if(!original)stamp(g,m,key,0,0,w+14,h+14,1.8,a=>{
  a.scale(w/(e.k?72:48),h/(e.k?88:36))
  if(!e.k)scout(a);else heavy(a,e.k)
 })
 if(e.k===3)for(const d of [-1,1]){
  const x=d*w*.246,y=h*.224
  const q=Math.sin(t*52+e.id)*w*.087
  line(g,x-q,y,x+q,y,coal,3)
  dot(g,x,y,3,steel,ink,1.4)
 }
 if(e.hit>0){
  g.globalAlpha=.68
  line(g,-w*.28,-h*.24,w*.28,h*.24,paper,3)
  dot(g,0,0,Math.min(13,w*.18),paper)
 }
 if(e.k>0&&e.k<3&&e.hp<e.max){
  box(g,-w*.34,-h*.5-10,w*.68,5,2,paper,ink,1.2)
  box(g,-w*.34,-h*.5-10,w*.68*e.hp/e.max,5,2,ink)
 }
 g.restore()
}
export function plane(g,m,p,i,t,bank,own){
 const c=crew[i],h=light[i]
 g.save();g.translate(p.x,p.y)
 if(p.hp<=0){
  dot(g,0,0,110,'#fff9e24a')
  g.setLineDash([8,7]);dot(g,0,0,110,null,c,2.4);g.setLineDash([])
  dot(g,0,0,33,paper,ink,2.5)
  g.beginPath();g.arc(0,0,33,-Math.PI/2,-Math.PI/2+Math.PI*2*p.rescue)
  g.lineWidth=8;g.strokeStyle=c;g.stroke()
  line(g,-13,0,13,0,c,8);line(g,0,-13,0,13,c,8)
  text(g,own?'等待救援':'靠近救援',0,58,21,c,'center',paper)
  text(g,Math.ceil(p.down)+' 秒',0,82,19,c,'center',paper)
 }else{
  if(p.inv>0){
   dot(g,0,0,50+Math.sin(t*9)*2,'#ffffff44',c,2.4)
   g.setLineDash([7,6]);dot(g,0,0,55,null,c,1.6);g.setLineDash([])
  }
  g.rotate(bank)
  const z=Math.sin(t*39+i)*4
  pen(g,'M-5 35L0 '+(58+z)+'L6 35Z',h,c,1.7)
  line(g,-24,14,-24,35+z,'#ffffffb5',2.3);line(g,24,14,24,29-z,'#ffffffb5',2.3)
  if(p.double>0){
   line(g,-19,-16,-19,-30-z,h,6);line(g,19,-16,19,-30+z,h,6)
  }
  const frame=p.levels?.reduce((a,b)=>a+b,0)||0
  if(frame<3&&sprite(g,m,'hero'+(1+(Math.floor(t*12)%2)),0,0,79,91)){
   for(const side of [-1,1]){
    line(g,side*22,6,side*22,24,c,5)
    line(g,side*27,12,side*27,25,h,2)
   }
   line(g,0,-36,0,-29,c,4)
  }else stamp(g,m,'pilot-'+i,0,0,94,104,2,a=>{
   a.shadowColor='#111e272e';a.shadowBlur=2;a.shadowOffsetY=4;a.shadowOffsetX=4
   pilot(a,i)
  })
  dot(g,0,0,6.5,paper,c,2.5);dot(g,0,0,3.3,c)
  g.rotate(-bank)
  if(own)pen(g,'M-8 70L0 64L8 70',null,c,4)
 }
 g.restore()
}
