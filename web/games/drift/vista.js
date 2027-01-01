// Distant illustrations. All seeded detail goes into the course panorama once.
// Two depths keep the mountains in the distance as the shoreline moves past.
import {rand,TAU} from './race.js'
import {rect,poly,line,dot,ellipse,grad,light,across} from './paint.js'
const {sin,cos,abs}=Math
const H=249
const skies=[
 ['#171343','#542c9a','#c94592','#ff796a','#ffbd6d'],
 ['#1961b9','#41a7ec','#8fdcff','#ffebdc','#fff2cf'],
 ['#070c2f','#131451','#3d277c','#a54894','#ff91c1'],
 ['#115082','#459ecc','#ffd6a3','#ffbd77','#ff943c'],
 ['#040b29','#101f4b','#175880','#59bcbd','#ffbeae'],
 ['#0455bf','#078ee9','#35cefb','#a0f8ff','#faffef']
]
function radial(g,x,y,w,h,col){
 g.save();g.translate(x,y);g.scale(1,h/w);light(g,0,0,w,col);g.restore()
}
function cirrus(g,id,seed,low){
 const night=id===0||id===2
 const rim=night?'#ffb3bd8a':id===3?'#ffefa3':'#fffffd'
 const base=night?'#7e437eaa':id===3?'#ffa06b88':'#a6bfed9a'
 for(let i=0;i<12;i++){
   const x=-140+i*142+rand(seed,i+43)*83,y=67+rand(seed,884+i)*116
   g.save();g.translate(x,y);g.scale(.6+rand(seed,i),night?.12+rand(seed,i+7)*.16:.37+rand(seed,i+7)*.6)
   g.beginPath();g.moveTo(-153,1)
   g.bezierCurveTo(-108,-4,-108,-10,-82,-9)
   g.bezierCurveTo(-64,-27,-61,-22,-48,-25)
   g.bezierCurveTo(-27,-65,21,-62,37,-29)
   g.bezierCurveTo(47,-34,61,-26,67,-14)
   g.bezierCurveTo(88,-18,92,-9,97,-8)
   g.lineTo(161,0)
   g.fillStyle=grad(g,-50,52,rim,rim,base);g.fill()
   if(!low){
     for(let j=0;j<7;j++){
       const u=-129+rand(seed,i*16+j)*241
       poly(g,j%3?rim:base,u-41,j*2,u+41,j*2-3,u+74,j*2,u-13,j*2+1)
     }
     g.clip()
     for(let j=0;j<6;j++){
       const y=-21-rand(seed,i*15+j)*15
       ellipse(g,-51+j*24,y+21,24,20,grad(g,y,22,rim,base))
     }
   }
   g.restore()
 }
}
function aurora(g,seed,low){
 for(let i=0;i<(low?175:510);i++){
   const x=rand(seed,300+i)*1664-192,y=rand(seed,915+i)*183
   dot(g,x,y,.28+1.1*rand(seed,i),i%5?'#c8eeffcc':'#fffac7')
   if(i%13===0)light(g,x,y,6,'#aaddff77')
 }
 for(let j=0;j<3;j++){
   const c=['#967bff','#11ffa7','#67f6fa'][j]
   const y=x=>93+j*24+sin(x*.0067+j*.74)*38+cos(x*.014+j)*19
   const pts=[]
   for(let x=-208;x<=1512;x+=4)pts.push(x,y(x))
   for(let x=1512;x>=-208;x-=4)pts.push(x-24,y(x)-105)
   poly(g,grad(g,0,180,c+'00',c+'57',c+'aa'),...pts)
   const step=low?10:4
   for(let x=-196;x<=1484;x+=step){
     const bottom=y(x),height=41+rand(seed,x+432)*35+sin(x*.043)*25
     const col=grad(g,bottom-height,height,c+'00',c+'23',c+'5a')
     poly(g,col,x-19,bottom-height,x-17+step,bottom-height,x+step,bottom,x,bottom)
   }
   radial(g,1024,128,320,93,c+'55')
 }
}
function moon(g,x,y,r,color){
 light(g,x,y,r*2.5,color+'78')
 dot(g,x,y,r,grad(g,y-r,r*2,'#fffefe',color))
 for(const [u,v,k] of [[-.4,-.27,.27],[-.68,.06,.16],[-.08,-.48,.15],[.52,.27,.22],[.65,-.4,.11]]){
   dot(g,x+u*r,y+v*r,r*k,'#604c911a')
 }
}
function ridge(g,seed,y,amplitude,col){
 const spine=[]
 for(let x=-210;x<=1500;x+=8){
   const v=sin(x*.015+seed)*.28+sin(x*.028)*.19+cos(x*.006)*.38+rand(seed,x)*.15
   spine.push(x,y+v*amplitude)
 }
 poly(g,col,-210,250,...spine,1500,250)
}
function summit(g,x,y,w,left,right,snow,blue){
 g.save();g.translate(x,H);g.scale(w/190,(H-y)/130)
 poly(g,left,-205,0,-103,-50,-74,-80,-64,-78,-47,-99,-31,-103,-13,-119,1,-130,58,-88,88,-70,95,-59,165,-25,206,0)
 poly(g,right,1,-130,58,-88,88,-70,95,-59,165,-25,206,0,-30,0,12,-46,-8,-69,5,-96,-7,-113)
 poly(g,blue,-65,-77,-48,-98,-52,-83,-105,-41,-77,-64,-92,-49,-147,-24)
 poly(g,blue,10,-119,63,-74,52,-76,130,-11,81,-40,66,-36,26,-80,39,-73)
 poly(g,snow,-109,-47,-74,-80,-64,-78,-47,-99,-31,-103,-13,-119,1,-130,18,-105,8,-109,6,-99,-14,-104,-13,-93,-30,-88,-66,-42,-50,-73,-70,-59,-49,-91,-64,-75,-75,-74)
 poly(g,blue,1,-130,58,-88,88,-70,95,-59,126,-41,79,-57,59,-71,77,-51,45,-79,54,-63,23,-94,20,-87,5,-103)
 poly(g,snow,1,-130,58,-88,88,-70,50,-87,52,-82,35,-98,36,-92)
 poly(g,right,-18,-75,-29,-51,-70,-18,-50,-41,-54,-42)
 g.restore()
}
function mesa(g,x,h,w,front){
 g.save();g.translate(x,H);g.scale(w/100,h/110)
 poly(g,front?'#a73837':'#bc5845',-85,0,-59,-19,-51,-54,-39,-60,-35,-106,-22,-110,17,-110,21,-101,36,-95,42,-50,51,-27,59,-24,85,0)
 poly(g,front?'#71304a':'#9b4250',-85,0,-59,-19,-51,-54,-39,-60,-35,-106,-9,-96,-6,-45,-31,0)
 poly(g,'#ffa94d',-35,-106,-22,-110,17,-110,18,-106,-4,-104,-9,-96)
 poly(g,'#ff8039',-8,-87,36,-94,38,-86,7,-83,9,-80,-9,-80)
 poly(g,'#71284599',-38,-70,6,-69,7,-74,38,-76,40,-68,-13,-62,-35,-64)
 poly(g,'#ffce6e7f',-3,-98,10,-103,1,-36,12,-20,-3,-21)
 poly(g,'#6024448a',-41,-44,24,-48,11,-41,38,-38,-47,-30)
 g.restore()
}
function metropolis(g,seed,night,far,low){
 const colors=night?['#60fee8','#ff53be','#56b7ff','#fea768']:['#fab28a','#ee77aa','#ffdb84']
 const spacing=far?18:34
 for(let i=0;i<1690/spacing;i++){
   const x=-205+i*spacing
   const k=rand(seed,i+80),w=spacing*(1.03+rand(seed,i+412)*.75)
   const hill=night?Math.min(1,abs(x-900)/166+.34):Math.min(1,abs(x-831)/228+.25)
   const h=far?18+k*hill*(night?148:89):12+k*hill*(night?105:49),y=H-h
   const color=colors[i%colors.length]
   if(far){
     rect(g,x,y,w,h,night?'#45297a':'#9f4079')
     rect(g,x+3,y-6,w*.53,6,night?'#45297a':'#9f4079')
     rect(g,x+2,y-1,1.6,h,night?'#cb7ce985':'#ffb48f94')
     if(!low)for(let j=4;j<h;j+=9)rect(g,x+6,y+j,w*.45,2,color+'85')
     continue
   }
   const edge=night?'#100f38':'#34225e'
   rect(g,x,y,w,h,grad(g,y,h,night?'#24205c':'#6f296a',edge))
   rect(g,x,y,w*.28,h,edge)
   rect(g,x,y,w,1.6,color);rect(g,x+w*.28,y,1.5,h,color)
   if(i%3===1){
     rect(g,x+4,y-8,w*.51,8,edge)
     rect(g,x+10,y-23,1.5,15,edge)
     dot(g,x+11,y-22,1.6,'#ff6872')
     light(g,x+11,y-22,9,'#ff3c76b5')
   }
   for(let j=4;j<h-3;j+=6){
     if(!low&&i%2)for(let v=0;v<3;v++){
       if(rand(seed+i,j*3+v)>.33)rect(g,x+w*.32+v*6,y+j,4,2.3,color+'c5')
     }
     else if(rand(seed+i,j)>.27)rect(g,x+w*.32,y+j,w*.5,1.8,color+'ab')
   }
   if(night&&i%3===0){
     rect(g,x+6,y+5,5,h*.66,color)
     radial(g,x+8,y+h*.4,17,h*.72,color+'71')
   }
 }
}
function sailTower(g,x){
 g.save();g.translate(x,H)
 // A terraced glass hotel wrapped in a sail-shaped exoskeleton.
 const skin=grad(g,-172,172,'#ee9783','#743171','#391f59')
 g.beginPath();g.moveTo(-14,-158)
 g.bezierCurveTo(38,-114,53,-58,32,0)
 g.lineTo(-14,0);g.closePath()
 g.fillStyle=skin;g.fill();g.lineWidth=2;g.strokeStyle='#ffe9ac';g.stroke()
 g.save();g.clip()
 for(let i=0;i<19;i++){
   rect(g,-14,-148+8*i,65,3,'#2b1c50a8')
   rect(g,-14,-148+8*i,65,1.4,'#ffd0a3')
 }
 g.restore()
 poly(g,'#643467',-12,-166,19,-34,-4,-32,-7,0,-18,0)
 line(g,'#fedb93',2,-14,-184,-14,-166,20,-34)
 rect(g,-29,-119,20,5,'#431f55')
 rect(g,-30,-119,19,2,'#ffe7b0')
 dot(g,-14,-182,2,'#ffdf69')
 light(g,-14,-182,13,'#ff7784')
 g.restore()
}
function spire(g,x,h){
 g.save();g.translate(x,H);g.scale(h/186,h/186)
 const neon='#63ffff',edge='#281650'
 const fill='#151744'
 for(const s of [-1,1]){
   poly(g,fill,0,-163,s*6,-142,s*12,-59,s*32,0,0,0)
   line(g,neon,1.7,s*3,-144,s*6,-70,s*29,0)
 }
 rect(g,-2,-185,4,166,edge)
 rect(g,-.7,-185,1.4,166,neon)
 for(const [y,w] of [[-134,13],[-91,23],[-62,13]]){
   ellipse(g,0,y,w,w*.6,edge)
   ellipse(g,0,y,w+4,w*.24,neon)
   ellipse(g,0,y-1,w+2,w*.14,fill)
   radial(g,0,y,w*2,w,neon+'77')
 }
 dot(g,0,-185,2,neon);light(g,0,-185,15,neon)
 g.restore()
}
export function distance(g,seed,id,low){
 rect(g,-205,0,1690,H+1,grad(g,0,H,...skies[id]))
 if(id===4){
   aurora(g,seed,low)
   moon(g,963,127,37,'#bcf9ff')
 }else{
   if(id===0){
     radial(g,841,180,534,220,'#ff9e51cf')
     for(let i=0;i<80;i++)dot(g,rand(seed,i)*1664-192,rand(seed,890+i)*117,1,'#fff2d7bc')
     g.save();g.beginPath();g.arc(831,181,106,0,TAU);g.clip()
     rect(g,722,74,218,191,grad(g,74,191,'#fffed4','#ffbe49','#ff447d'))
     for(let i=0;i<10;i++)rect(g,721,127+i*14,220,1+i*.82,'#fb677a')
     g.restore()
   }else if(id===2)moon(g,910,112,65,'#ff5bbd')
   else if(id===3){
     radial(g,682,154,294,140,'#ffe69abd')
     dot(g,682,158,66,'#fffbe2')
   }
   cirrus(g,id,seed,low)
 }
 if(id===0||id===2){
   ridge(g,seed,193,52,id===0?'#bf487f':'#6e419e')
   metropolis(g,seed,id===2,true,low)
   if(id===2)spire(g,1117,203)
   else sailTower(g,317)
   for(const x of id===2?[80,435,1018,1330]:[105,1133]){
     const y=101+rand(seed,x)*65
     poly(g,id===2?'#2b1f62':'#7e356f',x-18,H,x-14,y,x+14,y-19,x+25,H)
     line(g,id===2?'#e780ff':'#ffb57c',1.5,x-14,y,x+14,y-19,x+24,H)
     for(let j=y+7;j<H;j+=7)line(g,'#ffe8ab94',1.3,x-11,j,x+14,j-16)
   }
 }else if(id===1||id===4){
   const alpine=id===4
   const colors=alpine?['#5368a2','#213969','#ecf8ff','#7eaddf']:['#609dda','#5075b0','#fffced','#baecff']
   for(let k=-1;k<8;k++)summit(g,k*200,135+rand(seed,k+81)*70,206,...colors)
   summit(g,alpine?317:909,alpine?77:79,alpine?270:361,...colors)
   ridge(g,seed+11,198,51,alpine?'#253870':'#3876af')
   radial(g,803,239,794,77,alpine?'#98ffff55':'#ffd8bb9c')
 }else if(id===3){
   ridge(g,seed+11,187,66,'#dc714f')
   for(const [x,h,w] of [[-112,99,147],[20,110,93],[142,72,56],[431,116,136],[501,173,57],
       [558,92,74],[798,97,59],[880,152,159],[973,196,54],[1103,95,130],[1263,80,82],[1333,116,84],[1426,86,92]]){
     mesa(g,x,h*(.87+rand(seed,x)*.21),w,false)
   }
   radial(g,700,208,470,102,'#ffbf5780')
 }else{
   ridge(g,seed+2,208,63,'#549ec6')
   ridge(g,seed,227,57,'#117eaa')
 }
}
function reflections(g,seed,id,low){
 const gold=id===0,night=id===2
 const water=gold?['#ff977f','#9a4a8c','#713775']:night?['#633c94','#292c65','#26264c']:['#68e7fa','#04afd2','#05abbf']
 rect(g,-210,H,1700,155,grad(g,H,155,...water))
 if(gold||night){
   for(let i=0;i<56;i++){
     const x=-202+i*31,h=12+121*rand(seed,i+39)
     const c=(gold?['#371666','#7d246e','#ffc079','#f66e9f']:['#081541','#35c3f9','#f34bd8','#332871'])[i%4]
     const w=i%4===0?38:3+9*rand(seed,i)
     rect(g,x,H,w,h,grad(g,H,h,c+'9f',c+'28',c+'00'))
     if(!low)for(let j=1;j<8;j++){
       const u=x+18*rand(seed,i*5+j)-10
       rect(g,u,H+h*j/9,w,1+rand(seed,i*j)*1.65,c+'85')
     }
   }
 }else{
   for(let i=0;i<42;i++){
     const x=rand(seed,i)*1630-179,y=H+rand(seed,i+12)*121
     ellipse(g,x,y,87*rand(seed,i+33)+12,2+rand(seed,i+9)*7,i%2?'#0899ce92':'#6af7eb6a')
   }
 }
 for(let i=0;i<(low?240:640);i++){
   const x=-201+rand(seed,i+482)*1728,d=rand(seed,i+821)**1.8,w=(1+rand(seed,i+22)*24)*(.8+d)
   const y=H+d*151,col=night?i%3?'#93b4ff4b':'#080d4449':gold?i%2?'#ffcf967d':'#532b725b':i%3?'#e6ffff9b':'#1166ae80'
   poly(g,col,x-w,y,x+.6*w,y-.61-1.5*d,x+w,y,x,y+.4+d)
 }
 if(gold){
   radial(g,836,258,293,107,'#ffc14c9d')
   for(let i=0;i<123;i++){
     const y=rand(seed,i+114)*116,x=822+(rand(seed,i+299)-.5)*(98+1.21*y)
     rect(g,x,H+y,5+rand(seed,i)*22,1+rand(seed,i+73)*1.35,'#fff5a5c4')
   }
 }
 rect(g,-205,248,1690,2,night?'#f798ff99':gold?'#ffaf70':'#eeffff')
}
function causeway(g,night){
 const y=213
 const dark=night?'#170e35':'#3c2855',edge=night?'#f757ce':'#fdae8d'
 for(let x=-166;x<1490;x+=103){
   rect(g,x-4,y,8,36,dark)
   poly(g,dark,x-17,y,x+17,y,x+4,y+16,x-4,y+16)
   rect(g,x-2,y,2,36,edge)
   rect(g,x+39,y-13,1.5,13,dark)
   dot(g,x+40,y-13,1.9,'#fff7cd')
   radial(g,x+40,y-13,9,6,edge)
 }
 rect(g,-208,y-3,1698,6,dark);rect(g,-208,y-3,1698,1.4,edge)
 for(let x=-180;x<1480;x+=13)rect(g,x,y+1,5,.8,'#f4d6b8')
 if(night){
   for(let j=0;j<6;j++){
     const x=938+j*41
     rect(g,x,y-11,39,8,'#371451',3)
     rect(g,x+2,y-9,35,3,'#54ffff')
     rect(g,x,y-4,39,1.2,'#ac7fff')
   }
   poly(g,'#ba77e3',1182,y-11,1193,y-4,1182,y-3)
   light(g,1190,y-5,14,'#5ffaff')
 }
}
function hills(g,id,seed,low){
 const snow=id===4
 ridge(g,seed+288,217,41,snow?'#19335b':'#237b85')
 for(let i=0;i<213;i++){
   const x=i*8-194,y=230+sin(x*.021)*7+12*rand(seed,i)
   const c=snow?'#152a5a':'#276e76'
   poly(g,c,x-9,H,x,y-13*rand(seed,i+41),x+8,H)
 }
 // A terraced treeline, followed by a valley of lights or flower fields.
 for(let i=0;i<8;i++){
   const x=i*231-192,y=239+sin(i)*5
   ellipse(g,x,y+14,198,16,snow?'#354e71':'#488d68')
   for(let j=0;j<7;j++){
     const u=x+j*28+rand(seed,i+j)*13,v=y+rand(seed,i+198+j)*5
     rect(g,u-7,v-8,15,9,snow?'#333354':'#ffdfa7')
     poly(g,snow?'#94cce8':'#56355f',u-11,v-7,u+2,v-18,u+12,v-7)
     rect(g,u-4,v-6,3,4,snow?'#ffda7c':'#924f51')
     if(snow)radial(g,u,v-4,15,9,'#f9903fb4')
   }
 }
 const x=snow?970:264
 g.save();g.translate(x,237)
 if(snow){
   rect(g,-14,-48,28,52,'#391f45')
   poly(g,'#d3f4fa',-20,-48,0,-114,20,-48)
   poly(g,'#244068',-13,-48,0,-114,10,-48)
   rect(g,-1,-124,2,20,'#203250')
   dot(g,0,-34,7,'#ffe471')
   line(g,'#6b2e4a',1.7,2,-38,0,-34,4,-31)
   light(g,0,-34,27,'#ffdd666f')
   for(const u of [-8,0,8])rect(g,u-1.6,-15,3,11,'#ffbb61',2)
 }else{
   rect(g,-1,-133,2,37,'#482348')
   for(let j=0;j<5;j++)ellipse(g,0,-122+j*4,1.8+j*.54,1.2,'#ffcf5c')
   for(let j=0;j<5;j++){
     const w=22+j*3,y=-86+j*19
     rect(g,-w*.62,y,w*1.24,21,'#ac3438')
     for(let i=-2;i<3;i++)rect(g,w*.24*i-1,y+3,3,11,'#ffd681')
     poly(g,'#3e3159',-w,y-2,-w*.46,y-6,0,y-17,w*.46,y-6,w,y-2,w+4,y-5,w,y+3,-w,y+3,-w-4,y-5)
     line(g,'#fdaa52',1.6,-w-4,y-5,-w,y+1,w,y+1,w+4,y-5)
   }
 }
 g.restore()
 if(!snow)for(let i=0;i<90;i++){
   const u=i*19-185,v=229+sin(i*.58)*8+rand(seed,i)*12
   if(i%13===3)continue
   line(g,'#5f3f69',3,u,249,u+1,v-1)
   ellipse(g,u,v,10+rand(seed,73+i)*11,7+rand(seed,91+i)*7,i%2?'#f391bd':'#bd6390')
   ellipse(g,u+3,v-5,9,7,'#ffd4dc')
   ellipse(g,u-6,v-3,8,4,'#fca4c6')
   if(!low)for(let j=0;j<5;j++)dot(g,u-11+rand(seed,83*i+j)*20,v+rand(seed,74*i+j)*8-8,1.5,'#ffe2db')
 }
 const colors=snow?['#93bdde','#d4e9fc','#e4fbff','#9ec7ec']:['#85ca75','#c0e672','#71b36d','#80bf65']
 rect(g,-210,H,1700,150,grad(g,H,150,...colors))
 for(let i=0;i<15;i++){
   const u=-211+i*128,v=260+35*rand(seed,i+417)
   poly(g,snow?'#679ecb5f':i%3?'#38885b48':'#fff49089',u-179,v+12,u+67,v-8,u+212,v,u-44,v+5)
 }
 for(let j=0;j<(low?60:210);j++){
   const u=rand(seed,j)*1676-193,v=H+rand(seed,j+272)*134
   if(snow)ellipse(g,u,v,9+rand(seed,j+69)*13,.87,'#f2ffffb0')
   else for(let i=0;i<3;i++)ellipse(g,u+i*6,v+rand(seed,i+j)*8,2.6,1.4,j%2?'#f9ffe2b5':'#ffcee4c4')
 }
}
function gorge(g,seed,low){
 for(let i=0;i<15;i++){
   if(i===4||i===10||i===11)continue
   mesa(g,i*126-209,17+rand(seed,61+i)*52,38+84*rand(seed,i),true)
 }
 // A weathered arch with a shadowed inner rim. Its negative space stays
 // transparent so the farther rock spires can slide behind the opening.
 g.save();g.translate(280,250)
 poly(g,'#7e3343',-176,0,-129,-42,-108,-89,-88,-107,-33,-137,-9,-132,25,-137,78,-108,102,-65,119,-21,140,0,66,0,55,-50,37,-73,11,-82,-20,-79,-51,-50,-66,0)
 poly(g,'#cc4b2d',-143,0,-121,-43,-104,-83,-78,-105,-33,-132,-8,-124,27,-126,79,-104,99,-74,106,-41,149,0,91,0,72,-66,38,-89,5,-99,-20,-92,-52,-73,-82,0)
 poly(g,'#ff9945',-98,-99,-33,-137,-9,-132,25,-137,78,-108,102,-65,119,-21,92,-57,68,-101,21,-121,-11,-123,-31,-129)
 poly(g,'#f88147',-138,-32,-70,-46,-76,-33,-141,-25)
 poly(g,'#992d2d',67,-65,99,-76,100,-67,73,-57)
 line(g,'#ffb446',2,-31,-127,-39,-111,-33,-101)
 g.restore()
 radial(g,716,249,976,48,'#ffb851a4')
 rect(g,-211,H,1705,150,grad(g,H,150,'#ffce6a','#e67439','#f38a39'))
 for(let i=0;i<11;i++){
   const x=i*169-236,y=H-rand(seed,i+31)*22
   poly(g,'#9f392c',x-106,H,x-19,y,x+69,H,x+178,H+1,x+44,H+9)
   poly(g,'#ff8d39',x-115,H,x-19,y,x+28,H,x+99,H+3,x+31,H+6)
 }
 for(let i=0;i<48;i++){
   const x=rand(seed,i+566)*1664-192,y=H+rand(seed,i+102)*69
   const w=2+rand(seed,i+111)*11
   poly(g,'#9d3b3576',x-2*w,y+2,x,y-w*.6,x+w,y)
   poly(g,'#ffbb61',x-w*.5,y,x,y-w*.6,x+w,y)
 }
 for(let j=0;j<12;j++){
   const x=-160+j*152,y=H+15+rand(seed,j+38)*77
   poly(g,j%3?'#ffe48d96':'#b8493e70',x-158,y+13,x+57,y-12,x+113,y-7,x+187,y-14,x+62,y+3)
 }
 for(let j=0;j<(low?70:183);j++){
   const x=rand(seed,j)*1676-193,y=H+rand(seed,j+55)*146,w=2+rand(seed,j+320)*23
   poly(g,j%3?'#b94c394a':'#fff586af',x-w,y+1,x,y-1,x+w,y)
 }
}
function coast(g,seed){
 for(let i=0;i<5;i++){
   const x=-159+i*401,y=236-35*rand(seed,i+6)
   poly(g,'#146385',x-160,H,x-102,y-3,x-62,y-9,x-47,y-30,x+5,y-25,x+52,y-9,x+91,y-8,x+132,H)
   poly(g,'#50aa71',x-111,y+1,x-62,y-9,x-47,y-30,x+5,y-25,x+52,y-9,x+91,y-8,x+45,y,x-37,y-5)
   for(let j=0;j<11;j++){
     const u=x+j*15-80,v=y-7+rand(seed,j*9+i)*20
     rect(g,u-8,v-11,17,H-v+11,'#fff6d3')
     rect(g,u-8,v-11,5,H-v+11,'#92c9d0')
     poly(g,j%3?'#ce5449':'#076ba6',u-10,v-11,u,v-18,u+11,v-11)
     rect(g,u-2,v-8,4,5,'#2a6384')
     if(v+6<H)rect(g,u-2,v+2,4,5,'#2a6384')
   }
   poly(g,'#125575',x-119,H,x-92,y+11,x-12,y+18,x+70,y+14,x+97,y+16,x+131,H)
   for(let j=0;j<19;j++){
     const u=x+11*j-95,v=y+12+sin(j*1.3)*4
     line(g,'#479482',2,u,v,u+6,v-5)
     ellipse(g,u,v,10,4.5,j%2?'#43b37b':'#3a916f')
   }
   line(g,'#f6d19f',2,x-108,H-1,x-51,H-3,x+39,H-1)
   for(let j=0;j<14;j++){
     const u=x+j*15-90,v=H-rand(seed,i+j)*7
     line(g,'#267468',3,u,v,u+10,v-4)
     ellipse(g,u,v-3,8,3,j%2?'#4cc58a':'#2ca499')
   }
   if(i===3){
     const u=x-30
     rect(g,u-19,y-51,39,56,'#fff6da')
     rect(g,u-19,y-51,8,56,'#bed1c2')
     dot(g,u,y-54,18,'#0077b5')
     rect(g,u-20,y-55,40,6,'#fffdf2')
     for(const v of [-11,0,11])rect(g,u+v-3,y-44,6,21,'#1075a1',3)
     rect(g,u-19,y-20,39,3,'#4a82a3')
     rect(g,u-6,y-15,12,20,'#19638b',5)
     line(g,'#112e55',2,u,y-72,u,y-88)
     poly(g,'#ff695e',u,y-88,u+23,y-83,u,y-79)
   }
   if(i!==1)continue
   g.save();g.translate(x-40,y-17)
   poly(g,'#fffaeb',-15,0,-9,-79,9,-79,15,0)
   for(let j=0;j<3;j++)rect(g,-13+j,-18-j*25,26-2*j,11,'#ee4b3b')
   poly(g,'#09427a59',-15,0,-9,-79,-3,-79,-5,0)
   rect(g,-15,-81,30,5,'#184e74');rect(g,-10,-95,20,14,'#184463')
   rect(g,-7,-93,14,11,'#fff386')
   poly(g,'#c84236',-14,-95,0,-108,14,-95)
   light(g,0,-88,25,'#ffff957d')
   g.restore()
 }
}
export const land=['#713775','#80bf65','#26264c','#f38a39','#9ec7ec','#05abbf']
export function shoreline(g,seed,id,low){
 if(id===1||id===4)hills(g,id,seed,low)
 else if(id===3)gorge(g,seed,low)
 else{
   if(id===5)coast(g,seed)
   else{
     metropolis(g,seed+11,id===2,false,low)
     causeway(g,id===2)
   }
   reflections(g,seed,id,low)
 }
 const shade=land[id]
 rect(g,-210,348,1700,56,grad(g,348,56,shade+'00',shade))
}
// Moving caustics, creatures and bubbles are drawn separately in sky.js.
export function reef(g,seed,id,low){
 rect(g,-210,0,1700,440,grad(g,0,440,'#20dddd','#0876b3','#123566','#0a2751','#0b284e'))
 radial(g,410,0,557,278,'#98fffabc')
 ridge(g,seed+3,220,68,'#0c376762')
 for(let j=0;j<92;j++){
   const x=rand(seed,j)*1664-190,y=rand(seed,j+98)*91
   const w=11+rand(seed,j+192)*111
   poly(g,'#bafff93f',x-w,y,x+w,y-3,x+w*.23,y+3)
 }
 for(let j=0;j<47;j++){
   const x=rand(seed,j+618)*1664-190,y=rand(seed,j+915)*106+294
   const h=33+rand(seed,j+55)*103
   ellipse(g,x,y+46,54,h,'#073052b3')
   if(low&&j%2)continue
   const teal=j%2,c=teal?'#1bbbd1a1':'#ab65cdaa'
   for(let i=-2;i<3;i++){
     const u=x+i*(11+rand(seed,j)*11),v=y-h-3+abs(i)*17+17*rand(seed,j*i)
     line(g,c,4,x,y+21,x+i*6,v+34,u,v)
     line(g,c,2.5,x+i*6,v+34,u-3,v+12,u-14,v+11)
     line(g,c,2,u,v,u+9,v-8,u+11,v-22)
     line(g,c,2,u,v+3,u-9,v-6,u-13,v-5)
     dot(g,u+11,v-22,2.7,teal?'#57facb':'#fc8fd9')
     light(g,u+11,v-22,15,c)
   }
 }
 for(let j=0;j<(low?22:38);j++){
   const x=rand(seed,j+18)*1664-190,y=345+rand(seed,j+65)*56
   const h=32+rand(seed,j+112)*68
   ellipse(g,x,y,h,h*.56,'#08274e')
   for(let k=0;k<3;k++){
     const u=x+rand(seed,j*8+k)*54-29,v=y-h*.38-rand(seed,j*7+k)*39
     const w=3+rand(seed,j*16+k)*8
     const c=j%2?'#47c3cf':'#bc96f2'
     const shade=across(g,u-w,2*w,'#11366d','#239fbc','#1e73a6','#073367')
     poly(g,shade,u-w,v,u+w,v,u+3,y,u-4,y)
     ellipse(g,u,v,w,w*.4,c)
     ellipse(g,u,v,w*.75,w*.26,'#123c76')
     light(g,u,v,w*1.92,c+'62')
   }
 }
 for(let i=0;i<(low?32:93);i++){
   const x=-214+i*(low?57:19),y=364+sin(x*.017)*19+rand(seed,i+1)*38
   ellipse(g,x,y,53,26,'#092752')
   const seedling=rand(seed,i+351)
   for(let j=-1;j<=1;j++){
     const offset=j*12+9*seedling
     const end=y-23-15*rand(seed,i*9+j)
     g.beginPath();g.moveTo(x,y)
     g.quadraticCurveTo(x+offset*2,y-11,x+offset,end)
     g.quadraticCurveTo(x+offset*.12,end+2,x-2,y)
     g.fillStyle=i%2?'#094775':'#0c335e';g.fill()
   }
 }
 rect(g,-210,324,1700,116,grad(g,324,116,'#0b284e00','#0b284e'))
 for(let j=0;j<210;j++){
   const x=rand(seed,j)*1660-190,y=rand(seed,j+709)*370
   dot(g,x,y,.5+rand(seed,j+837)*1.1,'#ddffff8d')
 }
}
