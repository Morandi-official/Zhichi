// This order is stored on the device and shared with the partner. Append only.
export const moods=['特别开心','平静','有点懵','生气','低落','焦虑','难过','疑惑','甜蜜','困困'];
const paint=[
 ['#ffcf91','#ff9c59'],['#d2e68d','#91bf5f'],['#daeaad','#a3ce7b'],
 ['#f28a78','#c5534f'],['#d2beb0','#a28d83'],['#b0c3da','#7e96bd'],
 ['#b9e9ff','#81bfe9'],['#cee8fe','#91c9e4'],['#ffcbce','#f28da6'],['#e2d7f7','#b09bd5']
];
const valid=i=>Number.isInteger(i)&&i>=0&&i<moods.length;
const clamp=(v,a,b,d)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:d));
const text=s=>String(s??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
const pad=i=>String(i).padStart(2,'0');
const dateKey=t=>t.getFullYear()+'-'+pad(t.getMonth()+1)+'-'+pad(t.getDate());
const ink='#593d36';
const stroke='stroke-linecap="round" stroke-linejoin="round"';
const dot=(x,y,r,c=ink)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
const path=(d,c='none',line='none',w=0)=>'<path d="'+d+'" fill="'+c+'" stroke="'+line+'" stroke-width="'+w+'"/>';
const pen=(d,w=3.9,c=ink)=>path(d,'none',c,w);
const spark=(x,y,s,c='#fff6c9')=>'<path fill="'+c+'" transform="translate('+x+' '+y+') scale('+s+')" d="M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10"/>';
const blush='<g opacity=".6"><ellipse cx="24" cy="58" rx="10" ry="6" fill="#ff8a79"/><ellipse cx="76" cy="58" rx="10" ry="6" fill="#ff8a79"/></g>';
const freckles=dot(21,56,1.4,'#c9674f')+dot(27,59,1.5,'#c9674f')+dot(76,59,1.4,'#c9674f')+dot(81,56,1.3,'#c9674f');
const glint=x=>dot(x,48,6.8)+dot(x-2,46,2.9,'white')+dot(x+2,51,1.2,'white');
const eyes=pen('M24 46q6-12 13 0M63 46q6-12 13 0',4.5);
const heart='M0 8C-23-7-8-17 0-8 9-17 22-6 0 8';
const heartEye=x=>'<g transform="translate('+x+' 45) scale(.82)">'+path(heart,'#c73d57')+'</g>';
const expressions=[
 blush+freckles+eyes+path('M38 55Q49 58 62 55Q60 73 49 73Q40 72 38 55','#633728',ink,2)+path('M42 66Q50 61 58 66Q50 79 42 66','#ff897d')+spark(17,17,1.46,'#ffc457')+spark(17,17,.98,'white')+spark(28,10,.57,'#ffe897'),
 blush+pen('M25 46q5 2 11 0M63 46q5 2 11 0M42 55q8 10 16 0')+pen('M19 56l-2 4m7-4-2 4m54-4-2 4m7-4-2 4',2,'#e1846b'),
 pen('M24 48h11m29 0h11M45 60h10',4.8)+pen('M25 34q6-6 12-1M65 30l8-3',2.7)+dot(17,51,1.5)+dot(80,51,1.5),
 pen('M22 36l16 8M78 36l-16 8M42 66q8-13 17 0',4.5)+dot(33,49,3.7)+dot(67,49,3.7)+pen('M68 18q7 1 8-6m1 14q-1-7-8-6m17-2q-7 1-7-6m7 8q-7-1-7 6',2.6,'#a2383c')+path('M59 61Q74 57 76 68C85 57 96 67 90 74C94 84 78 88 76 80C66 83 64 70 70 69Z','#fffbef','#e5c7b6',1.2),
 pen('M23 40q11 0 14-7M62 33q4 7 15 7M25 49q7 6 12 1M63 50q6 5 12-1M44 64q7-4 12 1',3.5)+path('M58 64q16-5 16 4c13-6 16 8 8 11-7 6-18 0-15-6q1-8-9-9','#faf9f5')+dot(89,66,3.1,'#faf9f5'),
 pen('M24 39q10-1 16-9M59 30q8 9 17 9M25 48l11-2-8 7M74 48l-11-2 8 7M39 65q4-9 7-1l5-4 5 4 5-3',3.6)+pen('M31 21Q44 1 61 12T49 19T62 5T41 15T48 6T69 18M35 14Q56-2 62 14T41 8T58 18',2.1)+path('M78 29Q78 18 83 15Q91 32 78 29','#f6faff'),
 blush+glint(31)+glint(68)+pen('M23 34q10 1 14-5M63 29q4 7 14 5M43 66q7-11 15 0',3.6)+path('M23 52q10-5 16 0q-5 5-9 2v10q-5 10-7 0ZM61 51q8-4 15 1l-1 18q-2 6-6 0V54q-5 1-8-3','#fff', '#79b5d7',1)+path('M82 20q-14 19 1 19q14-1-1-19','#fff'),
 '<g transform="rotate(-12 50 50)">'+blush+dot(30,45,4.5)+dot(66,45,4.5)+pen('M24 34q4-7 11-4M61 34l11 1')+dot(51,61,4.2)+'</g>'+pen('M70 15q1-11 12-8c14 6-4 11-3 17',4.6)+dot(79,31,2.5),
 blush+heartEye(31)+heartEye(69)+pen('M40 56q10 17 20 0',4)+spark(84,22,.83)+spark(15,34,.69),
 pen('M23 48q7 7 14 0M63 48q7 7 14 0',4.2)+dot(50,62,5.5)+pen('M57 27l8-1-7 9 9-1m3-22 13-2-10 16 13-2',3.4,'#fffdf0')+blush
];
// Irregular pastel edges and flecks are precomputed once, without an SVG
// turbulence filter or animation for each of the 62 faces in a busy month.
function paper(round){
 let seed=round?47:93;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const points=f=>Array.from({length:105},(_,j)=>{
  const a=Math.PI*2*j/105,v=t=>Math.sign(t)*Math.abs(t)**(round?1:.45);
  const r=44+f*rand()+Math.sin(a*7)*.64+Math.cos(a*5)*.82;
  return [Math.round(50+r*v(Math.cos(a))),Math.round(50+r*v(Math.sin(a)))].join(' ')
 }).join(' ');
 let grit='';
 for(let j=0;j<114;j++){
  const x=Math.round(86*rand()-43),y=Math.round(86*rand()-43);
  if(round?x*x+y*y<1850:x**4+y**4<3200000)grit+='M'+(x+50)+' '+(y+50)+'h.1'
 }
 return {edge:points(4.5),shape:points(2),grit}
}
const base=[paper(false),paper(true)];
let uid=0;
export function face(i,mine=true,size=32){
 if(!valid(i))return '';
 const shape=base[mine?1:0],id='dm-wash-'+(++uid),[light,deep]=paint[i];
 size=clamp(size,8,512,32);
 return '<svg viewBox="0 0 100 100" aria-hidden="true" width="'+size+'" height="'+size+'" '+stroke+'>'+
  '<defs><radialGradient id="'+id+'" cx="40%" cy="27%" r="76%"><stop stop-color="'+light+'"/><stop offset="1" stop-color="'+deep+'"/></radialGradient></defs>'+
  '<polygon points="'+shape.edge+'" fill="'+deep+'" opacity=".42"/><polygon points="'+shape.shape+'" fill="url(#'+id+')"/>'+
  '<g opacity=".26">'+pen(shape.grit,1.9,'white')+'<path d="M'+shape.edge+'Z" stroke="'+deep+'" stroke-width="2" fill="none" stroke-dasharray=".4 3 2 2"/></g>'+
  expressions[i]+'</svg>'
}

const seaArt=()=>`<svg aria-hidden="true" class="dm-tide" viewBox="0 0 420 100" preserveAspectRatio="none" ${stroke}>
 <path fill="#aee6ef" d="M0 0H420V79q-26-6-44 0-23 9-47 0-14-7-42-1-29 5-52 0-22-5-51 1-33 5-59-1-25-6-48 0-45 11-77 0Z"/>
 <path fill="#ccf0f3" d="M0 0H420V39Q354 27 291 42T136 40Q58 22 0 42Z"/>
 <path d="M23 33q12-15 33-7 10 0 10 5M300 24q13-6 17 1h12" fill="none" stroke="#f1ffff" stroke-width="4"/>
 <path d="M6 63h20m90-1h23m-10 9h4m111-4h32m8 6h5m-96-8h35m146-19h20M306 57h7M401 51h7" stroke="white" stroke-width="2" opacity=".82"/>
 <g transform="translate(0 2)">
 <path fill="#85c390" d="M0 50q19-17 38-16 28 1 42 20c18 1 35 9 31 13Q50 79 0 66Z"/>
 <path fill="#bedd80" d="M0 48q15-12 39-10t35 21l21 5Q16 72 0 58Z"/>
 <path fill="#f9db95" d="M0 59c15-5 28 1 50-2 42-5 69 5 64 11S15 80 0 71Z"/>
 <path stroke="#57925f" stroke-width="2" d="M22 54v-19m-7 15q7-2 7 4m5-9q-5 2-5 6m14-6V33" fill="none"/>
 ${[[22,35,1],[36,30,.68]].map(([x,y,s])=>'<g transform="translate('+x+' '+y+') scale('+s+')">'+[0,72,144,216,288].map(a=>'<ellipse cx="0" cy="-5" rx="3.5" ry="4.6" fill="#fff8ca" transform="rotate('+a+')"/>').join('')+dot(0,0,4,'#fabe34')+'</g>').join('')}
 <g transform="translate(60 59) rotate(-6)">
 ${pen('M-10 2q-13 4-13-13M11 0q12 5 14-9m-36 10-9 3-1 4m10-3-5 4-1 4m28-11 9 3 1 4M11 6l4 5',2.6,'#e96246')}
 <path fill="#ef7150" d="M-28-17q-8 16 7 12 9-3 3-12l-4 8ZM20-14q-9 13 6 10 9-2 4-13l-5 8Z"/>
 <ellipse cx="0" cy="1" rx="16" ry="10" fill="#ff8462"/>
 ${dot(-7,-9,4.4,'#fff')+dot(7,-9,4.4,'#fff')+dot(-7,-9,2.2)+dot(7,-9,2.2)+pen('M-3 0q3 5 6 0',1.6)+dot(-9,1,2.6,'#ef6250')+dot(9,1,2.6,'#ef6250')}
 </g>
 ${dot(91,67,2,'#e8ab6d')+dot(30,65,1.7,'#e8ab6d')+dot(22,68,1.3,'#e8ab6d')}
 </g>
 <g transform="translate(351 53) rotate(5)">
 <ellipse rx="38" ry="11" cy="22" fill="#72bdcd" opacity=".57"/>
 <ellipse rx="34" ry="10" cy="14" fill="#65bfcf" stroke="#fffdf4" stroke-width="10"/>
 <path fill="#fffdf5" stroke="#805948" stroke-width="1.4" d="M-19 12q-7-4-4-9-5-9 2-14 0-6 9-8-12-15-5-20t13 17l8 1q2-21 10-19t0 24q10 1 9 10 6 6 1 11 4 5-3 9Q2 23-19 12Z"/>
 ${pen('M-13-34l6 13M13-34l-4 15',3,'#ffb9b6')+dot(-9,-4,2)+dot(9,-4,2)+pen('M-4 0q1 4 4 1 2 3 4-1',1.4)+dot(-14,2,3,'#ffb4a1')+dot(14,2,3,'#ffb4a1')}
 <path fill="none" stroke="#fff" stroke-width="11" d="M-34 16Q0 34 34 14"/>
 <path fill="none" stroke="#f5655a" stroke-width="11" stroke-linecap="butt" d="M-34 16Q0 34 34 14" stroke-dasharray="12 8"/>
 <g fill="#fffdf5" stroke="#805948" stroke-width="1"><ellipse rx="6" ry="5" cx="-13" cy="15"/><ellipse rx="6" ry="5" cx="15" cy="14"/></g>
 </g>
 ${pen('M310 67q-9 0-10-5m9 0-2-4m86 7q5-6 12-3m-93 19 12-1m14 7h38m6-4h8',2.6,'#fcffff')+spark(289,45,.55,'white')+spark(119,49,.6,'white')+spark(390,42,.4,'white')}
</svg>`;
const icon=d=>'<svg width="20" height="20" viewBox="0 0 24 24" '+stroke+' aria-hidden="true">'+pen(d,2.3,'currentColor')+'</svg>';
function moveMonth(month,delta){
 const y=Number(month.slice(0,4)),m=Number(month.slice(5));
 return dateKey(new Date(y,m-1+delta,1,12)).slice(0,7)
}
export function mountCalendar(el,{month,days=[],me,peer,change,select}){
 styles();
 const today=dateKey(new Date()),current=today.slice(0,7);
 if(!/^20\d\d-(?:0[1-9]|1[0-2])$/.test(month))month=current;
 const [y,m]=month.split('-').map(Number),last=new Date(y,m,0,12).getDate();
 const grid=new Map(days.map(d=>[d.date,d]));
 const people=[['mine',me||'我']];
 if(peer)people.push(['peer',peer]);
 const counts=people.map(()=>moods.map(()=>0));
 const caption=people.map(([key,name])=>'<span><i class="dm-'+key+'"></i>'+text(name)+'</span>').join('');
 let cells='';
 for(let i=0;i<(new Date(y,m-1,1,12).getDay()+6)%7;i++)cells+='<span></span>';
 for(let n=1;n<=last;n++){
  const date=month+'-'+pad(n),row=grid.get(date),isNow=date===today;
  let alt=m+'月'+n+'日';
  const faces=people.map(([key,name],idx)=>{
   const t=row?.[key],has=valid(t);
   if(has){counts[idx][t]++;alt+='，'+name+'，'+moods[t]}
   return '<span class="dm-stamp">'+(has?face(t,!idx,48):
      date<=today?'<i class="dm-ghost dm-'+key+'">'+(isNow&&!idx?'+':'')+'</i>':'')+'</span>'
  }).join('');
  cells+='<button type="button" data-dm-date="'+date+'" data-date="'+date+'" aria-label="'+text(alt)+'" '+(isNow?'class="dy-now" aria-current="date" ':'')+(date>today?'disabled':'')+'><strong>'+n+'</strong>'+faces+'</button>'
 }
 const title=y+'年'+m+'月';
 let stats=false;
 function paintMonth(){
  const right=month>=current?'disabled':'',left=month<='2000-01'?'disabled':'';
  const board=stats?'<div class="dm-stats">'+moods.map((label,i)=>'<div>'+face(i,true,34)+'<b>'+label+'</b>'+
    counts.map((values,j)=>'<span><i class="dm-'+people[j][0]+'"></i>'+values[i]+' 天</span>').join('')+'</div>').join('')+'</div>':
    '<div class="dm-grid dy-grid">'+'一二三四五六日'.split('').map(x=>'<em>'+x+'</em>').join('')+cells+'</div>';
  el.innerHTML='<section class="dm-cal"><div class="dm-head">'+seaArt()+
    '<button type="button" data-dm-nav="-1" aria-label="上个月" '+left+'>'+icon('M14 5 7 12l7 7')+'</button>'+
    '<button type="button" class="dm-month" data-dm-nav="0" aria-label="回到本月">'+title+'</button>'+
    '<button type="button" data-dm-nav="1" aria-label="下个月" '+right+'>'+icon('M10 5l7 7-7 7')+'</button>'+
    '<button type="button" class="dm-chart" data-dm-stats aria-label="'+(stats?'查看月历':'心情统计')+'" aria-pressed="'+stats+'">'+icon(stats?'M5 6h14v14H5ZM8 3v5m8-5v5M5 11h14':'M5 20V11m7 9V4m7 16v-6')+'</button></div>'+
    '<div class="dm-people">'+caption+'</div>'+board+'</section>';
  el.firstChild.onclick=e=>{
   const b=e.target.closest('button');
   if(!b||b.disabled)return;
   if(b.dataset.dmDate)return select(b.dataset.dmDate);
   if(b.hasAttribute('data-dm-stats')){stats=!stats;paintMonth();return}
   if(b.hasAttribute('data-dm-nav'))navigate(+b.dataset.dmNav)
  };
  let down;
  el.firstChild.ontouchstart=e=>{down=e.touches.length===1?e.touches[0]:null};
  el.firstChild.ontouchend=e=>{
   if(!down||e.touches.length||!e.changedTouches.length)return;
   const dx=e.changedTouches[0].clientX-down.clientX,dy=e.changedTouches[0].clientY-down.clientY;
   down=null;
   if(Math.abs(dx)>Math.max(55,Math.abs(dy)*1.8))navigate(dx<0?1:-1)
  }
 }
 function navigate(delta){
  const target=delta?moveMonth(month,delta):current;
  if(target!==month&&target>='2000-01'&&target<=current)change(target)
 }
 paintMonth()
}

const candy=(d,c,w=2.6)=>path(d,c,ink,w);
const tinySmile=dot(39,53,2.5)+dot(61,53,2.5)+pen('M46 56q4 6 8 0',2.2)+dot(32,58,3.2,'#ffad9e')+dot(68,58,3.2,'#ffad9e');
const daisy=(x,y,s)=>'<g transform="translate('+x+' '+y+') scale('+s+')">'+
 Array.from({length:8},(_,j)=>'<ellipse cy="-22" rx="11" ry="18" fill="#fff8e8" stroke="'+ink+'" stroke-width="2.2" transform="rotate('+j*45+')"/>').join('')+dot(0,0,18,'#ffd566')+dot(-6,-1,1.9)+dot(6,-1,1.9)+pen('M-3 5q4 3 6 0',2)+'</g>';
const berry=candy('M47 27C9 14 5 54 29 81q14 17 34 1C92 59 96 12 47 27Z','#ff6a70')+
 pen('M24 52q2 17 15 25',6,'#ef5057')+pen('M28 38q-7 2-7 10',5,'#ffb299')+
 candy('M47 25Q37 7 24 15l10 9Q15 27 19 36q15-6 21-3l-4 11q12 1 18-12l18 7-7-12q10 2 15-6-13-7-27 0L58 7l-7 1Z','#8bbb68')+
 pen('M28 51l2 2m8 11 2 3m15-20v3m11 8-2 3M51 72l-1 3m22-29-1 3m-29 0v2',3,'#ffecac');
const stickers=[
 ['草莓',berry],
 ['珍珠奶茶',candy('M21 29h58l-7 58q-23 7-44 0Z','#ffebcf')+
   path('M25 45q12-4 21 1t28-1l-5 39q-17 7-38 0Z','#e7ae83')+
   candy('M57 30 68 7l8 3-10 22Z','#f28a8e')+candy('M16 33l1-8q33-8 65 0l2 8q-32 8-68 0Z','#fff9ef')+
   pen('M30 44l2 16',3.3,'white')+[[39,73],[50,79],[62,74],[56,65],[35,82],[64,82]].map(([x,y])=>dot(x,y,4.2)).join('')+tinySmile+
   spark(84,45,.8,'#ffc547')],
 ['小花',daisy(50,50,1.05)],
 ['奶油猫',candy('M15 47Q6 12 16 11q14-2 26 12l18 1Q81 5 85 14l-1 31c15 37-13 44-36 44S0 80 15 47Z','#fff8e7')+
   path('M17 38 16 18 32 28ZM69 27Q85 11 80 36Z','#ffae9a')+
   path('M30 27q18-7 31-1 1 17-7 14l-5-10q0 15-8 12l-3-12q-3 10-8 6Z','#e9aa73')+
   dot(32,56,3.6)+dot(68,56,3.6)+pen('M42 64q3 4 8-1 4 4 8 1M19 59l-13-2m13 9L6 69m74-10 12-1m-12 8 12 4',2.7)+dot(50,61,3,'#ed887b')],
 ['樱桃',pen('M27 61Q45 35 51 14q6 22 19 42',4,'#638252')+candy('M49 19Q37-2 16 19q14 17 33 0Z','#a5c975')+
   candy('M27 54C0 44 3 88 25 89q26-1 20-26-4-16-18-9ZM70 48q25-8 20 19-4 20-25 14Q45 78 51 58q5-17 19-10Z','#ef6970')+
   pen('M16 64q0-6 6-5M58 58q0-5 6-5',4,'#fff3cb')+spark(83,28,.8,'#ffbc4d')],
 ['小星星',candy('M43 16q7-15 15-1l9 20 18 2c16 1 12 9 2 17L74 65l4 19q1 12-11 4L49 78 31 88Q18 96 21 80l4-17L8 49q-9-11 7-12l19-2Z','#ffd677')+
   pen('M44 33l6-12M19 44l13-2',4,'#fff3af')+tinySmile],
 ['小彩虹',pen('M16 69C10 8 89 4 85 67',23)+pen('M16 69C10 8 89 4 85 67',19,'#ff9a94')+
   pen('M22 69Q26 5 78 61',9,'#fbdb82')+pen('M24 68Q50 8 77 65',7,'#91cecb')+
   candy('M10 78q-13-9 1-17 5-15 17-4 12-2 12 10 10 20-30 11ZM67 79q-16-7-3-19 7-17 18-3 11-1 10 9Q102 83 67 79Z','#fff8f1')],
 ['绒绒兔',candy('M27 42Q8 9 23 7 35 1 43 36l13-1Q64 2 77 7q14 6-6 36 21 3 13 26 8 17-15 17-16 14-32 2Q9 89 14 71q-9-21 13-29Z','#fffefd')+
   pen('M26 15l10 21M73 15l-9 21',5,'#f4aca8')+'<g transform="translate(0 9)">'+tinySmile+'</g>'+
   '<g transform="translate(73 80) rotate(16) scale(1.25)">'+path(heart,'#ff939f',ink,1.6)+'</g>'],
 ['牛角包',candy('M32 21Q49 9 68 23 86 31 88 50q16 21-1 37-20-15-28-17-14-6-25 4L13 87Q0 71 12 50q0-20 20-29Z','#eda45c')+
   candy('M14 47Q9 27 30 23l12 42q-5 2-9 9L9 58ZM86 46q1-18-17-23L58 67q5 1 9 7l24-16Z','#ffc975')+
   candy('M28 22Q46 7 72 22L59 68q-11-4-18 0Z','#ffd390')+
   pen('M38 24q10-5 22 0M19 41l6-8',4,'#fff0ae')+'<g transform="translate(9 2) scale(.82)">'+tinySmile+'</g>'],
 ['情书','<g transform="rotate(-10 50 50)">'+candy('M10 26Q47 21 90 26l-1 52q-44 2-78 0Z','#fff3dc')+
   pen('M13 75l29-24m46 26L58 49',2.2)+candy('M10 26q46-4 80 0L53 58q-4 3-9-1Z','#ffe4c2')+
   '<g transform="translate(49 56) scale(1.3)">'+candy(heart,'#ff859a',1.8)+'</g></g>'+spark(16,23,1.1,'#ffb453')]
];
const stickerSVG=i=>'<svg viewBox="0 0 100 100" aria-hidden="true" '+stroke+'>'+stickers[i][1]+'</svg>';
const palette=['#fff7ed','#ffe8e7','#f1e9fb','#e0eefb','#dcf4eb','#ebf1d4','#fff1bb','#f3e8dc'];
const photo=s=>typeof s==='string'&&s.length<=4200000&&/^data:image\/(?:png|webp|jpe?g);base64,[A-Za-z\d+/]+={0,2}$/.test(s)?s:'';
const minSticker=10,maxSticker=65;
function draft(v){
 const entries=Array.isArray(v?.stickers)?v.stickers:[];
 // Each side is stored back-to-front. Existing compositions predate front
 // stickers, so their positions and original stacking order are retained.
 const safe=entries.filter(d=>Number.isInteger(d?.id)&&d.id>=0&&d.id<stickers.length).slice(0,20)
  .map(d=>({id:d.id,x:clamp(d.x,0,100,50),y:clamp(d.y,0,100,50),size:clamp(d.size,minSticker,maxSticker,19),
    angle:clamp(d.angle,-180,180,0),front:d.front===true}));
 return {
  color:typeof v?.color==='string'&&/^#[\da-f]{6}$/i.test(v.color)?v.color:palette[0],
  image:photo(v?.image),veil:clamp(v?.veil,0,.88,.28),
  stickers:safe.filter(s=>!s.front).concat(safe.filter(s=>s.front))
 }
}
function pose(d){
 return '--dm-x:'+d.x+'%;--dm-y:'+d.y+'%;--dm-size:'+d.size+';--dm-r:'+d.angle+'deg'
}
function labels(v,editing,front=false){
 return v.stickers.map((s,i)=>{
  if(!editing&&s.front!==front)return '';
  const attrs='class="dm-sticker" style="'+pose(s)+'"';
  const inner=stickerSVG(s.id);
  return editing?'<button type="button" '+attrs+' aria-label="'+stickers[s.id][0]+'贴纸" data-dm-index="'+i+'" data-front="'+s.front+'">'+inner+'</button>':
   '<span '+attrs+'>'+inner+'</span>'
 }).join('')
}
export function decorHTML(value,plane='back'){
 if(!value)return '';
 styles();
 const v=draft(value);
 if(plane==='front'){
  const top=labels(v,false,true);
  return top?'<div class="dm-art dm-front" aria-hidden="true">'+top+'</div>':''
 }
 return '<div class="dm-art" aria-hidden="true" style="background-color:'+v.color+'">'+
  (v.image?'<img alt="" draggable="false" src="'+v.image+'" style="opacity:'+(1-v.veil)+'">':'')+
  labels(v,false)+'</div>'
}
const decimal=n=>Math.round(n*1000)/1000;
const radians=a=>a*Math.PI/180;
const degrees=r=>r*180/Math.PI;
const turn=a=>decimal((a%360+540)%360-180);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const middle=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const heading=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
function centered(x,y,size,box){
 const r=Math.min(box.width,box.height)*size/200;
 return {x:clamp(x,r,box.width-r,box.width/2),y:clamp(y,r,box.height-r,box.height/2)}
}
function centerOf(s,box){return centered(box.width*s.x/100,box.height*s.y/100,s.size,box)}
// Chromium may retarget a touch on the selected sticker to a nearby button.
// Resolve overlapping touch targets by distance to their actual centers.
export function stickerGrip(s,box,point,knob){
 const radius=distance(point,knob);
 return radius<=21&&radius<distance(point,centerOf(s,box))
}
// The editor stores percentages of the full wallpaper, never screen pixels.
// Rebase after each finger joins/leaves to avoid jumps at gesture handoff.
export function stickerPose(s,box,start,now,handle=false){
 const {width,height}=box;
 if(!width||!height||start.length<1||start.length!==now.length)return s;
 const origin=centerOf(s,box);
 let size=s.size,angle=s.angle,x=origin.x,y=origin.y;
 if(start.length===2||handle){
  const a=handle?origin:start[0],b=handle?start[0]:start[1];
  const c=handle?origin:now[0],d=handle?now[0]:now[1];
  const from=distance(a,b),to=distance(c,d);
  if(from<2||to<2)return s;
  size=decimal(clamp(s.size*to/from,minSticker,maxSticker,s.size));
  const rotation=heading(c,d)-heading(a,b);
  angle=turn(s.angle+degrees(rotation));
  if(!handle){
   const pivot=middle(a,b),next=middle(c,d),ratio=size/s.size;
   const dx=origin.x-pivot.x,dy=origin.y-pivot.y;
   x=next.x+ratio*(Math.cos(rotation)*dx-Math.sin(rotation)*dy);
   y=next.y+ratio*(Math.sin(rotation)*dx+Math.cos(rotation)*dy)
  }
 }else{
  x+=now[0].x-start[0].x;y+=now[0].y-start[0].y
 }
 const p=centered(x,y,size,box);
 return {...s,size,angle,x:decimal(100*p.x/width),y:decimal(100*p.y/height)}
}

function bounds(rows,i){
 const split=rows.filter(s=>!s.front).length;
 return rows[i]?.front?[split,rows.length-1]:[0,split-1]
}
export function moveLayer(rows,i,key){
 const s=rows[i];
 if(!s)return i;
 const [first,last]=bounds(rows,i);
 let dest;
 if(key==='front'){
  s.front=!s.front;
  dest=s.front?rows.length-1:first
 }else if(key==='top'||key==='bottom')dest=key==='top'?last:first;
 else if(key==='up'||key==='down')dest=clamp(i+(key==='up'?1:-1),first,last,i);
 else return i;
 rows.splice(i,1);rows.splice(dest,0,s);
 return dest
}
const glyphs={
 layers:'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
 small:'M5 12h14',big:'M5 12h14M12 5v14',turn:'M18 7a8 8 0 1 0 1 9M19 3v6h-6',
 remove:'M4 6h16m-10 0V3h4v3M7 6l1 15h8l1-15M11 10v7m2-7v7',
 top:'M4 3h16M12 21V7m-6 6 6-6 6 6',bottom:'M4 21h16M12 3v14m-6-6 6 6 6-6',
 up:'M12 21V4m-7 7 7-7 7 7',down:'M12 3v17m-7-7 7 7 7-7'
};
const toolButton=(key,title,words=false)=>'<button type="button" data-dm-tool="'+key+'" aria-label="'+title+'">'+
 icon(glyphs[key])+(words?title:'')+'</button>';
export function mountDecor(el,{value,choose,cancel,save}){
 styles();
 const v=draft(value),list=v.stickers;
 let focus=-1,busy=false,layerMode=false,drag=null,corner,knob;
 el.innerHTML=`<section class="dm-design">
  <div class="dm-work">
   <div class="dm-screen">
    <div class="dm-art dm-edit"><img alt="" draggable="false" hidden><div class="dm-paper" aria-hidden="true">
     <div></div><div></div><div></div>
    </div><div class="dm-items"></div><div class="dm-outline" hidden></div>
    <button type="button" class="dm-handle" aria-label="拖动缩放和旋转" hidden>${icon('M4 20 20 4M4 13v7h7M13 4h7v7')}</button></div>
   </div>
  </div>
  <div class="dm-dock">
   <div class="dm-row">
    ${toolButton('layers','图层',true)}
    <div class="dm-tools" hidden>
     ${toolButton('small','缩小')}${toolButton('big','放大')}${toolButton('turn','旋转')}${toolButton('remove','删除贴纸')}
    </div>
    <span class="dm-guide">拖动贴纸 · 双指缩放旋转</span>
    <button type="button" data-dm-tool="save">保存装扮</button>
   </div>
   <div class="dm-palette">
    <div class="dm-choices">${stickers.map(([name],i)=>'<button type="button" data-dm-add="'+i+'" aria-label="添加'+name+'">'+stickerSVG(i)+'</button>').join('')}</div>
    <div class="dm-line"><button type="button" data-dm-tool="choose">${icon('M3 5h18v14H3ZM4 16l5-5 4 4 3-3 4 4M15 9h.1')} 相册</button>
     <div class="dm-colors">${palette.map((s,i)=>'<button type="button" data-dm-color="'+i+'" style="background:'+s+'" aria-label="'+['奶油','樱粉','浅紫','水蓝','薄荷','青梨','柠黄','燕麦'][i]+'"></button>').join('')}
      <label><input class="dm-color" type="color" aria-label="自选背景色"></label>
     </div>
    </div>
    <label class="dm-veil" hidden>柔光<input type="range" min="0" max="88" aria-label="照片柔光"><output></output><button type="button" data-dm-tool="clear">移除照片</button></label>
   </div>
   <section class="dm-layers" hidden aria-label="贴纸图层">
    <div class="dm-stack"></div>
    <div class="dm-order">
     ${toolButton('top','置顶',true)}${toolButton('up','上移',true)}${toolButton('down','下移',true)}${toolButton('bottom','置底',true)}
     <button type="button" data-dm-tool="front" aria-label="显示在动态上方"></button>
    </div>
   </section>
  </div>
  <div class="dm-msg" role="status" hidden></div>
 </section>`;
 const root=el.firstChild,find=s=>root.querySelector(s),art=find('.dm-art'),items=find('.dm-items'),
  controls=find('.dm-tools'),msg=find('.dm-msg'),img=find('.dm-art img'),veil=find('.dm-veil'),tint=find('.dm-color'),
  screen=find('.dm-screen'),work=find('.dm-work'),scene=el.closest('#day')?.querySelector('.mo-scene'),
  handle=find('.dm-handle'),outline=find('.dm-outline'),panel=find('.dm-layers'),stack=find('.dm-stack');
 const tool=id=>find('[data-dm-tool="'+id+'"]');
 let errorTimer;
 const error=message=>{
  msg.hidden=false;msg.textContent=message;clearTimeout(errorTimer);
  errorTimer=setTimeout(()=>{msg.hidden=true},2400)
 };
 const resize=()=>{
  const w=work.clientWidth,h=work.clientHeight;
  if(w<1||h<1)return;
  const ratio=(scene?.clientWidth||innerWidth)/(scene?.clientHeight||innerHeight);
  const width=Math.min(w,h*ratio);
  if(Math.abs(screen.clientWidth-width)>1||Math.abs(screen.clientHeight-width/ratio)>1)abort();
  screen.style.width=width+'px';screen.style.height=width/ratio+'px';
  update()
 };
 function wall(){
  art.style.backgroundColor=v.color;tint.value=v.color;
  for(const b of root.querySelectorAll('[data-dm-color]'))b.setAttribute('aria-pressed',String(v.color===palette[+b.dataset.dmColor]));
  img.hidden=veil.hidden=!v.image;
  if(v.image){
   if(img.getAttribute('src')!==v.image)img.src=v.image;
   img.style.opacity=1-v.veil;
   veil.querySelector('input').value=Math.round(v.veil*100);
   veil.querySelector('output').textContent=Math.round(v.veil*100)+'%'
  }else img.removeAttribute('src')
 }
 function layerTray(){
  if(!layerMode)return;
  if(!list.length){stack.innerHTML='<span>还没有贴纸，点「图层」返回添加</span>';return}
  const rows=list.map((s,i)=>{
   const name=stickers[s.id][0];
   return '<button type="button" data-dm-layer="'+i+'" aria-label="选择'+name+' · 第'+(i+1)+'层" aria-pressed="'+(focus===i)+'">'+
    stickerSVG(s.id)+'<span>'+name+'</span><small>'+(s.front?'动态上方':'动态下方')+'</small></button>'
  });
  stack.innerHTML=rows.reverse().join('');
  const current=find('[data-dm-layer="'+focus+'"]');
  if(!current)return;
  const box=stack.getBoundingClientRect(),rect=current.getBoundingClientRect();
  if(rect.left<box.left)stack.scrollLeft-=box.left-rect.left;
  if(rect.right>box.right)stack.scrollLeft+=rect.right-box.right;
  if(rect.top<box.top)stack.scrollTop-=box.top-rect.top;
  if(rect.bottom>box.bottom)stack.scrollTop+=rect.bottom-box.bottom
 }
 function activate(i){
  const s=list[i];focus=s?i:-1;
  controls.hidden=handle.hidden=outline.hidden=!s;
  // Layer selection must let a user move an obscured sticker without
  // promoting it above the rest of the composition.
  outline.classList.toggle('dm-movable',layerMode);
  find('.dm-guide').hidden=!!s;
  const [low,high]=bounds(list,focus);
  for(const key of ['up','top'])tool(key).disabled=!s||i===high;
  for(const key of ['down','bottom'])tool(key).disabled=!s||i===low;
  tool('front').disabled=!s;
  tool('front').textContent=s?.front?'动态上方':'动态下方';
  tool('front').setAttribute('aria-pressed',String(!!s?.front));
  Array.from(items.children).forEach((b,j)=>b.setAttribute('aria-pressed',String(focus===j)));
  msg.hidden=true;update();layerTray()
 }
 function update(){
  const s=list[focus];if(!s)return;
  const box=drag?.box||art.getBoundingClientRect();
  if(!box.width||!box.height)return;
  const style=pose(s);
  items.children[focus].style.cssText=style;
  outline.style.cssText=style;
  tool('small').disabled=s.size<=minSticker;
  tool('big').disabled=s.size>=maxSticker;
  const {x,y}=centerOf(s,box),radius=Math.max(23,Math.min(box.width,box.height)*s.size/200);
  // Pick an in-bounds corner, including when the sticker touches an edge.
  const a=radians(s.angle);
  let dx=0,dy=0;
  for(const [i,j] of drag?.handle&&corner?[corner]:[[1,1],[1,-1],[-1,1],[-1,-1]]){
   corner=[i,j];
   dx=radius*(Math.cos(a)*i-Math.sin(a)*j);
   dy=radius*(Math.cos(a)*j+Math.sin(a)*i);
   if(x+dx>=15&&x+dx<=box.width-15&&y+dy>=15&&y+dy<=box.height-15)break
  }
  knob={x:clamp(x+dx,12,box.width-12,12),y:clamp(y+dy,12,box.height-12,12)};
  handle.style.left=knob.x+'px';handle.style.top=knob.y+'px'
 }
 function reflow(i){items.innerHTML=labels(v,true);activate(i)}
 function remove(){
  if(focus<0)return;
  list.splice(focus,1);
  reflow(layerMode?Math.min(focus,list.length-1):-1)
 }
 function alter(key){
  const s=list[focus];
  if(!s)return;
  if(key==='remove')return remove();
  if(['top','bottom','up','down','front'].includes(key))return reflow(moveLayer(list,focus,key));
  if(key==='turn')s.angle=turn(s.angle+15);
  if(key==='big'||key==='small')s.size=clamp(s.size+(key==='big'?3:-3),minSticker,maxSticker,19);
  update()
 }
 function add(id){
  if(list.length>=20)return error('已有 20 枚贴纸，请先移除一枚');
  let x,y;
  for(let j=0;j<20;j++){
   x=j%2?87:13;y=11+(j*27)%79;
   if(list.every(d=>Math.hypot(d.x-x,d.y-y)>10))break
  }
  const index=list.filter(s=>!s.front).length;
  list.splice(index,0,{id,x,y,size:19,angle:list.length%2?8:-8,front:false});
  reflow(index)
 }
 root.onclick=async e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled||drag)return;
  if(b.hasAttribute('data-dm-add'))return add(+b.dataset.dmAdd);
  if(b.hasAttribute('data-dm-layer'))return activate(+b.dataset.dmLayer);
  if(b.hasAttribute('data-dm-index'))return activate(+b.dataset.dmIndex);
  if(b.hasAttribute('data-dm-color')){v.color=palette[+b.dataset.dmColor];wall();return}
  const key=b.dataset.dmTool;
  if(key==='layers'){
   layerMode=!layerMode;panel.hidden=!layerMode;find('.dm-palette').hidden=layerMode;
   b.setAttribute('aria-pressed',String(layerMode));
   activate(layerMode&&focus<0?list.length-1:focus);return
  }
  if(key==='cancel')return cancel();
  if(key==='save'){
   if(busy)return;
   busy=b.disabled=true;
   try{await save(draft(v))}finally{busy=b.disabled=false}
   return
  }
  if(key==='clear'){v.image='';wall();return}
  if(key!=='choose')return alter(key);
  if(busy)return;
  busy=b.disabled=tool('save').disabled=true;
  try{
   const candidate=await choose();
   if(root!==el.firstChild||!candidate)return;
   if(!photo(candidate))return error('图片无法使用，请选择较小的照片');
   v.image=candidate;wall()
  }catch{error('没有读取到照片，请换一张试试')}
  finally{busy=b.disabled=tool('save').disabled=false}
 };
 tint.oninput=()=>{v.color=tint.value;wall()};
 veil.oninput=e=>{v.veil=Number(e.target.value)/100;wall()};
 img.onerror=()=>{v.image='';wall();error('照片无法显示，请换一张试试')};
 const fingers=new Map();
 const point=(e,box)=>({x:e.clientX-box.left,y:e.clientY-box.top});
 function rebase(){
  drag.from={...list[focus]};
  drag.start=Array.from(fingers.values())
 }
 function abort(){
  if(!drag)return;
  list[focus]=drag.initial;drag=null;
  const ids=Array.from(fingers.keys());fingers.clear();
  for(const id of ids)if(art.hasPointerCapture(id))art.releasePointerCapture(id);
  update()
 }
 art.oncontextmenu=e=>e.preventDefault();
 art.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
 art.onpointerdown=e=>{
  if(e.button!==0||busy||fingers.size>=2||fingers.has(e.pointerId))return;
  e.preventDefault();
  if(!drag){
   const b=e.target.closest('[data-dm-index]');
   const button=e.target.closest('.dm-handle');
   if(b)activate(+b.dataset.dmIndex);
   if(focus<0)return;
   const box=art.getBoundingClientRect();
   const grip=!!button&&stickerGrip(list[focus],box,point(e,box),knob);
   drag={box,initial:{...list[focus]},handle:grip,blank:!b&&!button&&e.target!==outline}
  }else{drag.handle=false;drag.blank=false}
  try{art.setPointerCapture(e.pointerId)}catch{abort();return}
  fingers.set(e.pointerId,point(e,drag.box));rebase()
 };
 art.onpointermove=e=>{
  if(!drag||!fingers.has(e.pointerId)||drag.blank)return;
  fingers.set(e.pointerId,point(e,drag.box));
  list[focus]=stickerPose(drag.from,drag.box,drag.start,Array.from(fingers.values()),drag.handle);
  update()
 };
 art.onpointerup=e=>{
  if(!drag||!fingers.has(e.pointerId))return;
  art.onpointermove(e);
  fingers.delete(e.pointerId);
  if(fingers.size){drag.handle=false;rebase();return}
  const clear=drag.blank;drag=null;
  if(clear)activate(-1);else update()
 };
 art.onlostpointercapture=art.onpointercancel=e=>{
  if(fingers.has(e.pointerId))abort()
 };
 items.onkeydown=e=>{
  if(!e.target.hasAttribute('data-dm-index')||drag)return;
  activate(+e.target.dataset.dmIndex);
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();return remove()}
  if(!/^Arrow/.test(e.key))return;
  e.preventDefault();
  const s=list[focus],axis=/Right|Left/.test(e.key)?'x':'y';
  s[axis]=clamp(s[axis]+(/Right|Down/.test(e.key)?2:-2),0,100,50);
  update()
 };
 wall();reflow(-1);resize();
 if(typeof ResizeObserver!=='undefined'){
  const observer=new ResizeObserver(()=>root.isConnected?resize():observer.disconnect());
  observer.observe(work);if(scene)observer.observe(scene)
 }
}

function styles(){
 if(typeof document==='undefined'||document.getElementById('day-mood-style'))return;
 const sheet=document.createElement('style');sheet.id='day-mood-style';
 sheet.textContent=`
.dm-cal,.dm-design{color:#423730;--front:#423730;font-size:14px;line-height:1.35;container-type:inline-size}
.dm-cal{overflow:hidden;border-radius:18px 18px 12px 12px;background-color:#fffdf6;background-image:linear-gradient(#8abbe529 1px,transparent 1px),linear-gradient(90deg,#8abbe529 1px,transparent 1px);background-size:15px 15px;box-shadow:0 0 0 1px #957f6014;touch-action:pan-y;padding-bottom:8px}
.dm-head{position:relative;display:flex;justify-content:center;align-items:flex-start;height:23cqw;min-height:65px}
.dm-head .dm-tide{width:100%;height:100%;position:absolute;inset:0;pointer-events:none}
.dm-head button{position:relative;color:#343333;display:flex;align-items:center;justify-content:center;min-width:34px;min-height:35px;height:12cqw;line-height:1;border-radius:14px}
.dm-head button:disabled{opacity:.3}
.dm-head .dm-month{font-size:clamp(16px,5.5cqw,27px);font-weight:850;letter-spacing:.02em;min-width:34%}
.dm-head button:first-of-type,.dm-head .dm-chart{position:absolute;left:1.5%;top:0}
.dm-head .dm-chart{left:auto;right:1.5%}
.dm-head button[data-dm-nav="1"]{position:absolute;right:22%;top:0}
.dm-head [aria-pressed="true"]{background:#ffffff70}
.dm-people{display:flex;align-items:center;justify-content:space-evenly;gap:8px;margin:-1px 0 6px;padding:0 10px}
.dm-people span,.dm-stats span{white-space:nowrap;font-size:clamp(11px,3.5cqw,14px);font-weight:600;overflow:hidden;text-overflow:ellipsis}
.dm-people span{max-width:48%}
.dm-people i,.dm-stats i{vertical-align:-.1em;display:inline-block;width:1em;height:1em;margin-right:5px;box-shadow:inset 0 0 3px #85513220}
.dm-mine{border-radius:50%;background:#ffb37c}
.dm-peer{border-radius:30%;background:#aed68f}
.dm-cal .dm-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));text-align:center;gap:0;margin:0 1.5%;isolation:isolate}
.dm-grid em{font-size:clamp(12px,3.5cqw,16px);font-style:normal;color:#6e6d61;font-weight:600;padding:3px 0 5px}
.dm-grid em:nth-child(n+6){color:#bd7561}
.dm-cal .dm-grid button{display:flex;flex-direction:column;align-items:center;border-radius:11px;background:none;aspect-ratio:auto;padding-bottom:1cqw;overflow:visible;transition:background-color .12s}
.dm-cal .dm-grid button:active{background:#ecd09e4d}
.dm-cal .dm-grid button.dy-now{outline:none;background:#ffde8840}
.dm-grid strong{position:relative;display:inline-grid;place-items:center;font:750 clamp(12px,3.7cqw,17px)/1.28 system-ui,sans-serif;min-width:1.85em;padding:1px 2px;color:#34312e;font-variant-numeric:tabular-nums}
.dm-grid .dy-now strong{background:#f88a64;border-radius:55% 42% 50% 40%;color:#fff}
.dm-stamp{display:grid;place-items:center;width:74%;aspect-ratio:1}
.dm-stamp svg{display:block;width:100%;height:100%}
.dm-cal .dm-grid .dm-ghost{display:grid;flex:none;place-items:center;aspect-ratio:1;width:80%;background:#e5e2d718;border:1px dashed #c9c5b967;color:#bd7350;font-size:18px;font-style:normal;line-height:1}
.dm-cal .dm-grid .dy-now .dm-ghost{border-color:#eca986}
.dm-stats{padding:2px 6%}
.dm-stats>div{display:flex;gap:9px;align-items:center;min-height:45px;border-bottom:1px dashed #a09c8a47}
.dm-stats b{flex:1}
.dm-stats span{width:22%;text-align:right}
.dm-art{position:absolute;inset:0;overflow:hidden;container-type:size;pointer-events:none;isolation:isolate}
.dm-art:not(.dm-edit) *{pointer-events:none}
.dm-art img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}
.dm-art .dm-sticker,.dm-outline{position:absolute;display:block;touch-action:none;user-select:none;--dm-side:calc(var(--dm-size)*1cqmin);width:var(--dm-side);aspect-ratio:1;--dm-gap:calc(var(--dm-side)/2);left:clamp(var(--dm-gap),var(--dm-x),100% - var(--dm-gap));top:clamp(var(--dm-gap),var(--dm-y),100% - var(--dm-gap));transform:translate(-50%,-50%);transition:none}
.dm-sticker svg,.dm-choices svg,.dm-stack svg{width:100%;height:100%;display:block;pointer-events:none}
.dm-sticker svg{transform:rotate(var(--dm-r));filter:drop-shadow(0 1.5px 0 white) drop-shadow(0 1px 2px #573d3520)}
.dm-design{display:grid;grid-template-rows:minmax(0,1fr) auto;height:100%;width:100%;gap:10px;color-scheme:light;position:relative;container-type:inline-size}
.dm-design [hidden]{display:none!important}
.dm-design button{color:#5f4946;font-size:13px;display:flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap;padding:0}
.dm-design button:disabled{opacity:.42}
.dm-design button:focus-visible{outline:2px solid #ab5d4e}
.dm-work{position:relative;min-width:0;min-height:0;display:grid;place-items:center;contain:size layout}
.dm-screen{position:relative;overflow:hidden;border-radius:18px;box-shadow:0 0 0 1px #826b5140,0 6px 18px #5e41351a}
.dm-art.dm-edit,.dm-edit button{pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.dm-edit button.dm-sticker{cursor:grab;border-radius:24%;z-index:1;padding:0;background:none;min-height:0;min-width:0}
.dm-edit button.dm-sticker[data-front=true]{z-index:3}
.dm-edit button.dm-sticker:active{cursor:grabbing}
.dm-edit .dm-sticker:before{content:'';position:absolute;inset:50% auto auto 50%;width:max(100%,36px);aspect-ratio:1;transform:translate(-50%,-50%)}
.dm-outline{pointer-events:none;z-index:4;transform:translate(-50%,-50%) rotate(var(--dm-r));border-radius:15%;outline:1.5px dashed #a8584a;outline-offset:1px;box-shadow:0 0 0 2px #ffffffe8}
.dm-outline.dm-movable{pointer-events:auto;cursor:grab}
.dm-design button.dm-handle{position:absolute;z-index:5;cursor:nwse-resize;transform:translate(-50%,-50%);width:40px;height:40px;min-height:0;border-radius:50%;background:none;transition:none}
.dm-handle svg{box-sizing:border-box;padding:4px;width:26px;height:26px;background:#924b42;color:white;box-shadow:0 2px 5px #643b3b36,0 0 0 2px #fff;border-radius:50%;pointer-events:none}
.dm-paper{position:absolute;z-index:2;inset:0;pointer-events:none;padding:16% 8% 0;opacity:.65}
.dm-paper>div{background:#fff9;border-radius:5cqw;box-shadow:0 1px 4px #93777712;height:22%;padding:7% 8%;margin:0 0 6%;display:grid;align-content:center;gap:3cqmin}
.dm-paper>div:before,.dm-paper>div:after{content:'';height:2.6cqmin;background:#decfd085;border-radius:99px;width:40%}
.dm-paper>div:after{width:90%;background:#c1afcc59}
.dm-dock{min-width:0;min-height:0}
.dm-row,.dm-tools,.dm-line,.dm-veil,.dm-colors,.dm-order{display:flex;align-items:center;gap:6px}
.dm-row{justify-content:space-between;gap:4px}
.dm-guide{color:#896d64;font-size:12px;text-align:center}
.dm-dock button[data-dm-tool]{min-height:39px;border-radius:14px;flex:none}
.dm-design .dm-row>[data-dm-tool],.dm-line [data-dm-tool]{padding:0 10px;font-weight:620;background:#f0e5dc}
.dm-design .dm-row>[data-dm-tool=save]{background:#924b42;color:#fff;padding:0 15px}
.dm-design [data-dm-tool=layers][aria-pressed=true]{color:#8d443c;background:#f8d9ca}
.dm-tools{justify-content:center;gap:3px}
.dm-tools button{width:40px;background:#f5ede6}
.dm-tools button[data-dm-tool=remove]{color:#b33f51;background:#ffe3e5}
.dm-choices,.dm-stack{display:flex;gap:6px;overflow:auto;padding:7px 1px;scrollbar-width:none;overscroll-behavior:contain;min-height:60px;align-items:center}
.dm-choices::-webkit-scrollbar,.dm-stack::-webkit-scrollbar{display:none}
.dm-choices button{background:#ffffffb8;border-radius:14px;width:46px;height:46px;flex:none;padding:4px;box-shadow:0 1px 2px #53352610}
.dm-choices button:nth-child(4n+1) svg{transform:rotate(-10deg)}
.dm-choices button:nth-child(4n+4) svg{transform:rotate(7deg)}
.dm-stack>span{font-size:13px;color:#866b64;margin:auto}
.dm-stack button{flex:none;display:grid;grid-template-columns:36px auto;grid-template-rows:auto auto;gap:0 4px;min-height:46px;padding:3px 9px 3px 4px;border-radius:14px;background:#ffffffc9;justify-items:start}
.dm-stack button[aria-pressed=true]{background:#ffecdd;box-shadow:inset 0 0 0 1.6px #a35c4d}
.dm-stack button small{color:#876862;font-size:11px}
.dm-stack svg{grid-row:span 2;width:36px;height:36px}
.dm-order{justify-content:space-between;gap:3px}
.dm-order button[data-dm-tool]{font-size:11px;min-height:43px;gap:0;flex:1;flex-direction:column}
.dm-order button[data-dm-tool=front]{min-width:86px;flex:1.65;background:#efe4da;font-size:13px;flex-direction:row;gap:6px}
.dm-order button[data-dm-tool=front]:before{content:'';display:block;width:14px;height:14px;border-radius:4px;border:1px solid currentColor}
.dm-order button[data-dm-tool=front][aria-pressed=true]{background:#ffdfcd;color:#883e31}
.dm-order button[data-dm-tool=front][aria-pressed=true]:before{content:'✓';line-height:13px;background:#924b42;color:white}
.dm-colors{flex:1;min-width:0;justify-content:space-evenly;gap:2px}
.dm-colors button,.dm-colors label{position:relative;flex:1;min-width:0;max-width:36px;aspect-ratio:1;border-radius:50%;box-shadow:0 0 0 1px #76624817 inset}
.dm-colors button[aria-pressed=true]{outline:2px solid #92534a;outline-offset:1px}
.dm-colors label{overflow:hidden;background:conic-gradient(#ff9b9a,#ffe57d,#96dfb2,#9db6f2,#bdaaf5,#ff9b9a)}
.dm-colors label:focus-within{outline:2px solid #80534c}
.dm-colors input.dm-color{position:absolute;inset:0;width:100%;height:100%;padding:0;opacity:0;cursor:pointer}
.dm-veil{font-size:13px}
.dm-veil input[type=range]{flex:1;min-width:0;accent-color:#a45b4f;background:none;box-shadow:none;padding:0}
.dm-veil output{min-width:3.1em}
.dm-msg{position:absolute;top:10px;left:50%;z-index:9;transform:translateX(-50%);padding:10px 14px;border-radius:20px;background:#593b36e8;color:white;white-space:nowrap;pointer-events:none}
@media (orientation:landscape),(min-width:740px){
 .dm-design{grid-template-columns:minmax(0,1fr) clamp(230px,34%,310px);grid-template-rows:minmax(0,1fr);gap:16px}
 .dm-dock{align-self:stretch;display:flex;flex-direction:column;justify-content:safe center;overflow:auto;overscroll-behavior:contain}
 .dm-palette,.dm-layers{flex:none}
 .dm-row{display:grid;grid-template-columns:1fr 1fr;gap:6px;flex:none}
 .dm-row>[data-dm-tool=save]{grid-area:1/2/2/3}
 .dm-tools,.dm-guide{grid-column:1/-1;min-height:40px}
 .dm-tools button{flex:1}
 .dm-choices{display:grid;grid-template-columns:repeat(5,1fr);margin:4px 0}
 .dm-choices button{width:100%;height:auto;aspect-ratio:1}
 .dm-dock .dm-line{flex-direction:column;align-items:stretch}
 .dm-line .dm-colors{padding:5px 2px}
 .dm-stack{flex-direction:column;overflow:auto;max-height:min(37vh,390px);padding:7px 2px}
 .dm-stack button{width:100%;justify-content:start}
 .dm-order{flex-wrap:wrap}
 .dm-order button[data-dm-tool=front]{flex-basis:100%}
}
@container (max-width:345px){
 .dm-tools button{width:34px}
 .dm-design .dm-row>[data-dm-tool]{padding:0 8px;font-size:12px}
 .dm-guide{font-size:11px}
}
@container (max-width:315px){
 .dm-head button[data-dm-nav="1"]{right:21%}
}
`;
 document.head.append(sheet)
}
