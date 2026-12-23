import {round} from './studio.js';
import {mascot,visitor} from './beach.js';

const chapters=['欢乐海滩','阳光草原','篝火晚会','假日派对','梦幻之旅'];
const titles=['收藏','主页','商店'],pages=['collection','home','daily'];
const top=219,spacing=234;
export const scrollLimit=H=>Math.max(0,top+spacing*chapters.length+202-H);
export const chapterSize=500;

export function gear(view,touch,open,y=54){
 view.press('settings',62,y,()=>view.icon('gear',62,y,79));
 touch('settings',62,y,104,102,open)
}

function header({view,H,touch,tab,state,settings,shop,energyShop,refreshEnergy,now}){
 const {rect,icon,txt,linear}=view;
 const beach=tab==='home',daily=tab==='daily';
 const x=beach?437:128,y=beach?Math.max(54,H*.5-678):62;
 if(beach){
  gear(view,touch,settings,y)
 }else{
  rect(0,0,750,H,0,'#343549');
  rect(0,0,750,137,0,'#b56628');
  rect(0,0,750,133,0,'#ffc338');
  rect(0,0,750,125,0,linear(0,125,'#147dfa','#31aaff'));
  txt(daily?'每日商店':'收藏',375,63,51,'white',null,243)
 }
 function pill(x,y){
  rect(x-91,y-22,182,48,25,'#63383a85');
  rect(x-91,y-25,182,47,25,'#fff2d8')
 }
 view.press('shop',x,y,()=>{
  pill(x,y);icon('coin',x-61,y,66);
  txt(state.coins,x+20,y,31,'#bd562c',null,110)
 });
 touch('shop',x,y,195,90,shop);
 if(tab==='collection')return;
 const e=beach?236:603;
 const infinite=refreshEnergy(),ms=(infinite?state.unlimited:state.refillAt)-now;
 const t=Math.max(0,Math.ceil(ms/1000));
 const timer=Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
 view.press('energy',e,y,()=>{
  pill(e,y);
  icon(infinite?'infinite':'health',e-60,y,76,70);
  if(!infinite)txt(state.energy,e-60,y,32,'white','#b3153e');
  txt(!infinite&&state.energy===5?'已满':timer,e+28,y,28,'#bd562c',null,102)
 });
 touch('energy',e,y,198,92,energyShop)
}

function beach({view,H,touch,state,start,album,classic,gift,guide,time=0}){
 const {icon,txt,rect,linear,c}=view;
 const cy=H*.5+12,by=Math.min(H-350,cy+348);
 // Anchor the scene to the middle of the original 750 × 1680 beach.
 icon('bghome',375,H*.5,750,Math.max(1680,H));
 const steps=Math.min(4,2500-state.stage),headerY=Math.max(54,H*.5-678);
 const scale=Math.min(1,(cy-headerY-83)/587);
 const offset=[0,215,371,489,587];
 function digits(id,y,size,edge,max){
  size*=id>=1000 ? .68 : id>=100 ? .83 : 1;
  c.save();c.font='700 '+size+'px system-ui,sans-serif';
  c.strokeStyle=edge;c.lineWidth=size*.1;c.fillStyle='white';
  c.strokeText(id,375,y,max);c.fillText(id,375,y,max);c.restore()
 }
 if(steps){
  const length=offset[steps]*scale-24;
  icon('path',375,cy-36-length/2,50,length)
 }
 for(let i=steps;i>=1;i--){
  const y=cy-offset[i]*scale,w=[0,120,96,78,60][i];
  icon('pail',375,y,w,w*1.3);
  digits(state.stage+i,y-.39*w,w*.46,'#171528',w*.79)
 }
 if(state.stage>2496){
  const pos=headerY+85;
  rect(226,pos-34,298,68,32,'#67363ed4');
  txt(state.stage===2500?'最后一幅沙画':'终点 · 第 2500 关',375,pos,32,'#ffe587','#78363f')
 }
 visitor(view,H,time,headerY+(steps===4?108:232));
 view.press('bucket',375,cy,()=>{
  mascot(view,cy,time);
  digits(state.stage,cy-39,87,'#743408',121)
 });
 touch('bucket',375,cy,191,226,start);

 function shortcut(id,key,label,x,y,fn){
  view.press(id,x,y-6,()=>{
   rect(x-56,y-13,112,65,14,'#b47032');
   rect(x-54,y-18,108,63,12,linear(y-18,63,'#fff9c6','#f6b365'));
   c.save();c.translate(x,y+10);
   c.rotate(.049*Math.sin(time*.005+x+y));icon(key,0,-37,104,104);c.restore();
   txt(label,x,y+28,26,'white','#803821',118)
  });
  touch(id,x,y-6,156,149,fn)
 }
 shortcut('album','tabBook','图鉴',91,by-179,album);
 shortcut('classic','friends','经典 100',91,by+6,classic);
 shortcut('gift','gift','福利兑换',659,by-179,gift);
 shortcut('guide','help','玩法',659,by+6,guide);
 view.press('continue',375,by,()=>{
  const pulse=1+.034*Math.sin(time*.0047);
  c.save();c.translate(375,by);c.scale(pulse,pulse);
  icon('green',0,0,400,202);
  const sheen=(time%3600)/1050;
  if(sheen<1){
   c.save();round(c,-179,-83,358,154,46);c.clip();
   const x=-285+sheen*570;
   const glint=c.createLinearGradient(x-84,-35,x+84,35);
   glint.addColorStop(0,'#ffffff00');glint.addColorStop(.5,'#ffffff54');glint.addColorStop(1,'#ffffff00');
   c.fillStyle=glint;c.fillRect(-180,-88,360,161);c.restore()
  }
  txt('开始游戏',0,-7,58,'white','#329000',315);
  c.restore()
 });
 touch('continue',375,by,371,172,start)
}

function collection({view,H,touch,scroll,count,openChapter}){
 const {c,rect,icon,txt,linear}=view;
 rect(212,150,326,64,13,'#171829');
 rect(215,150,320,60,12,'#ffa825');
 rect(221,155,308,50,8,linear(155,50,'#50bdff','#157cf0'));
 txt('总收藏进度 '+count+'/2500',375,180,28,'white','#125599',287);
 c.save();c.beginPath();c.rect(0,top,750,H-top-188);c.clip();
 chapters.forEach((title,i)=>{
  const y=top+7+spacing*i-scroll,before=chapterSize*i;
  if(y+218<=top||y>=H-188)return;
  const n=Math.max(0,Math.min(chapterSize,count-before)),open=count>=before,done=n===chapterSize;
  view.press('chapter'+(i+1),375,y+110,()=>{
   rect(27,y+4,696,222,24,'#202437');
   rect(27,y,696,221,24,open?'#40f781':'#ffac2b');
   rect(35,y+7,680,204,19,open?'#fffdf1':linear(y,210,'#42cfff','#097bf9'));
   if(!open){
    c.save();round(c,35,y+7,680,204,19);c.clip();
    c.fillStyle='#ffffff13';
    for(let j=0;j<6;j++)for(let k=0;k<3;k++){
     c.beginPath();const x=317+88*j,t=y+k*86;
     c.moveTo(x,t-46);c.lineTo(x+44,t);c.lineTo(x,t+46);c.lineTo(x-44,t);c.fill()
    }
    c.restore()
   }
   c.save();round(c,41,y+10,263,198,17);c.clip();
   icon('chapter'+(i+1),172.5,y+109,263,198);c.restore();
   rect(31,y,131,42,9,open?'#ff5f42':'#149afa');
   txt('章节 0'+(i+1),96,y+21,28,'white',null,122);
   if(open){
    rect(357,y+23,246,53,27,'#fff3bd');
    txt(title,480,y+49,35,'#983f28',null,232);
    rect(396,y+93,168,40,20,'#228ef5');
    txt(n+'/'+chapterSize,480,y+113,26,'white',null,156);
    rect(345,y+151,270,33,17,'#7b382c');
    if(n)rect(345,y+151,Math.max(4,270*n/chapterSize),33,17,'#13c16f');
    txt(done?'已集齐':'收集中',480,y+167,22);
    c.save();c.lineJoin='round';c.strokeStyle='#923908';c.lineWidth=6;c.fillStyle='#ffcd39';
    c.beginPath();c.moveTo(654,y+78);c.lineTo(689,y+110);c.lineTo(654,y+142);c.closePath();
    c.stroke();c.fill();c.restore()
   }else{
    txt(title,480,y+61,36,'white','#1966a5',252);
    txt('收集 '+before+' 幅作品解锁',480,y+105,24,'white',null,269);
    rect(359,y+136,242,45,24,'#0b68d9');
    txt('未解锁',480,y+158,25,'white',null);
    icon('suo',662,y+108,69,86)
   }
  });
  const a=Math.max(y,top),b=Math.min(y+220,H-191);
  if(b-a>16)touch('chapter'+(i+1),375,(a+b)/2,690,b-a,()=>openChapter(i))
 });
 c.restore();
 const range=scrollLimit(H);
 if(range>0){
  const length=H-top-215,thumb=length*length/(length+range);
  rect(733,top+6+(length-thumb)*scroll/range,7,thumb,4,'#ffffff50')
 }
}

function tabs({H,view,tab,touch,select}){
 const {icon,txt}=view;
 icon('tabBar',375,H-98,752,198);
 pages.forEach((p,i)=>{
  const active=p===tab,x=i*250+125;
  view.press('tab'+i,x,H-92,()=>{
   if(active)icon('tabActive',x,H-104,250,210);
   const size=i===1?126:114;
   icon(['tabBook','tabHome','shandian'][i],x,H-(active?137:92),size,i===0?130:122);
   if(active)txt(titles[i],x,H-38,39,'white','#934416')
  });
  touch('tab'+i,x,H-92,250,184,()=>select(p))
 })
}
export function hub(options){
 if(options.tab==='home')beach(options);
 header(options);
 if(options.tab==='collection')collection(options);
 if(options.tab==='daily')options.market();
 tabs(options)
}
