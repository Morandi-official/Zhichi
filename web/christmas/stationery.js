// Original illustrations. Everything scales in paper coordinates, including
// the postmark on the folded version. No webfonts or network requests.
const stationery=(()=>{
 // Cite complete lines of the public-domain texts, paired with our own
 // Chinese renderings. One sentence or poetic clause per printed line.
 const poems=[
  ['My starlight','Elizabeth Barrett Browning','Sonnet XLIII','1850',
   ['How do I love thee?','我如何爱你？'],
   ['Let me count the ways.','且听我细数。']],
  ['My summer day','William Shakespeare','Sonnet XVIII','1609',
   ['Shall I compare thee to a summer’s day?','可否把你比作夏日？'],
   ['Thou art more lovely and more temperate.','你更明媚，也更温柔。']],
  ['My home','W. B. Yeats','He Wishes for the Cloths of Heaven','1899',
   ['But I, being poor, have only my dreams;','我一贫如洗，唯有梦。'],
   ['I have spread my dreams under your feet;','我将梦铺在你脚下。'],
   ['Tread softly because you tread on my dreams.','请轻些，脚下是我的梦。']]
 ];
 const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
 const sparkle=(x,y,s,col)=>'<path fill="'+col+'" transform="translate('+x+' '+y+') scale('+s+')" d="M0 -7 Q.8 -.8 5 0 Q.8 .8 0 7 Q-.8 .8 -5 0 Q-.8 -.8 0 -7"/>';
 const disc=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
 function atlas(){
  const rand=rng(877);
  const tower=(x,y,h,w)=>'<g transform="translate('+x+' '+y+')"><rect x="'+(-w/2)+'" width="'+w+'" height="'+h+'" fill="#12213a"/><path fill="#1f364b" d="M-'+(w*.68)+' 1 Q-2 -12 0 -'+(w*2)+' Q2 -12 '+(w*.68)+' 1Z"/>'+disc(0,-2*w,1,'#ffd782')+
   repeat(3,j=>'<path stroke="#ffc876" stroke-width="1.6" d="M-2 '+(j*10+5)+' v4 M2 '+(j*10+5)+' v4"/>')+'</g>';
  return '<defs><radialGradient id="dusk" cx=".54" cy="1" r=".92"><stop stop-color="#d49355"/><stop offset=".47" stop-color="#524261"/><stop offset="1" stop-color="#0d2037"/></radialGradient></defs>'+
   '<path fill="url(#dusk)" d="M0 0H360V140H0z"/>'+
   repeat(84,()=>disc(360*rand(),127*rand(),.28+.78*rand(),'#f7dd9a'))+
   '<g stroke="#c6944b" stroke-width=".8"><circle fill="none" cx="180" cy="130" r="110"/><circle fill="none" cx="180" cy="130" r="103"/>'+
   repeat(45,i=>'<path fill="none" transform="rotate('+(i*4-88)+' 180 130)" d="M180 20v'+(i%5?3:7)+'"/>')+
   '<path d="M18 48 L43 35 57 55 90 64 M272 41 L291 60 311 40 339 56" stroke-opacity=".65" fill="none"/></g>'+
   [[18,48],[43,35],[57,55],[90,64],[272,41],[291,60],[311,40],[339,56],[230,44],[113,80]].map(([x,y])=>sparkle(x,y,1.2,'#ffdc8f')).join('')+
   disc(151,59,22,'#ffdfa2')+'<path fill="#f6c072" d="M165 42a22 22 0 0 1-29 33Q169 75 165 42"/>'+
   '<path fill="#53415b" d="M0 80L36 68 86 113 145 90 201 111 249 72 299 94 360 65V140H0z"/>'+
   tower(189,61,55,14)+tower(208,83,40,9)+tower(166,89,35,12)+tower(178,94,32,9)+tower(216,93,28,6)+
   '<path fill="#131e32" d="M0 84 Q78 130 166 110Q219 94 275 115L360 72V140H0Z"/>'+
   repeat(38,i=>{const x=i<19?i*7:360-(i-19)*7,y=107+Math.min(x,360-x)*.2,h=12+rand()*33;return '<path fill="#131e32" d="M'+x+' '+(y-h)+' l-6 '+h+'h12Z"/>'})+
   '<path stroke="#cca961" stroke-width="1" d="M0 135h360 M0 138h360"/>'
 }
 function puff(x,y,s,coat,ear,flip){
  return '<g transform="translate('+x+' '+y+') rotate('+flip+') scale('+s+')"><g fill="'+coat+'" stroke="#854b4e" stroke-width="2.5" stroke-linejoin="round">'+
    '<path d="M-30 -9C-54 -56 -23 -66 -10 -27Q2 -30 15 -25C34 -60 48 -41 31 -7C57 43 -60 41 -30 -9Z"/>'+
    '<path fill="'+ear+'" stroke="none" d="M-29 -19Q-43 -51 -30 -41L-20 -24Z M21 -20Q36 -47 29 -18Z"/>'+
    '<ellipse cx="-21" cy="8" rx="8" ry="4" fill="#f6aba1" stroke="none"/><ellipse cx="21" cy="8" rx="8" ry="4" fill="#f6aba1" stroke="none"/>'+
    '<path fill="none" d="M-6 4q3 6 6 1q4 5 7 -1"/>'+
    '<ellipse cx="-14" cy="21" rx="7" ry="6"/><ellipse cx="15" cy="21" rx="7" ry="6"/></g>'+
    disc(-13,0,2.7,'#683744')+disc(13,0,2.7,'#683744')+'</g>'
 }
 function cotton(){
  const r=rng(101);
  return '<rect width="360" height="140" fill="#bce8ed"/>'+
   repeat(45,()=>disc(r()*360,r()*120,r()*2.4,'#fff8e6'))+
   ['#fff5b1','#ffaba9','#fff6ee'].map((c,i)=>'<path fill="none" stroke="'+c+'" stroke-width="10" d="M'+(66+i*10)+' 124a'+(114-i*10)+' '+(114-i*10)+' 0 0 1 '+(228-i*20)+' 0"/>').join('')+
   repeat(13,i=>disc(i*31,107+12*sin(i*2),27+r()*13,'#fff8f4'))+
   '<path d="M180 110Q139 76 145 62Q154 35 180 60Q204 36 216 61Q225 76 180 110Z" fill="#ff8799" stroke="#a74b60" stroke-width="2.3"/>'+
   '<path d="M154 66q1 -8 9 -8" stroke="#fff" stroke-width="4" fill="none"/>'+
   '<g id="bunnyPost">'+puff(130,99,1.11,'#fffdf5','#ffb9b4',9)+puff(226,99,1.03,'#ffd695','#ffaca2',-12)+'</g>'+
   repeat(16,i=>sparkle(12+r()*336,4+r()*92,.3+r(),'#fffcc3'))+
   '<path fill="#fbadac" d="M0 126H360v14H0Z"/>'+repeat(19,i=>disc(i*20,123,10,'#fff8f4'))
 }
 function meadow(){
  const rand=rng(715);
  const mills=(x,y,s)=>'<g transform="translate('+x+' '+y+') scale('+s+')"><path d="M-7 6L-12 30H12L7 6Z" fill="#fff4db"/><path fill="#a64c40" d="M-10 6L0 -7 10 6Z"/><path stroke="#204c66" stroke-width="3" d="M0 31v-8"/><g fill="#fff4da" stroke="#966744" stroke-width=".7">'+repeat(4,i=>'<path transform="rotate('+(24+i*90)+' 0 8)" d="M0 8V-20h-5v17L0 -2"/>')+'</g>'+disc(0,8,2,'#9c483a')+'</g>';
  return '<defs><linearGradient id="meadow" x2="0" y2="1"><stop stop-color="#3995bf"/><stop offset=".72" stop-color="#f9edcb"/></linearGradient></defs><path fill="url(#meadow)" d="M0 0H360V140H0z"/>'+
   '<path fill="#fff8eb" d="M-3 54Q3 30 26 36Q31 17 56 23Q71 -10 102 21Q118 12 127 33Q148 25 158 41Q180 42 193 49L107 47L145 41L112 42Q98 32 90 40Q56 35 45 53Z M197 67Q210 55 236 55Q240 37 256 46Q277 16 303 36Q346 -11 374 25V53Q310 49 295 59L265 59L277 64Z"/>'+
   '<path fill="#6aa6a5" d="M0 91L48 59L69 76L128 50L171 88L218 71L231 85L310 59L360 78V131H0Z"/>'+
   '<path fill="#d2da71" d="M0 110Q55 70 146 87T292 90L360 74V140H0Z"/>'+
   '<g id="postMill">'+mills(153,57,1)+'</g>'+mills(110,70,.56)+
   '<path fill="#4d916c" d="M0 91Q109 135 216 94Q292 77 360 103V140H0Z"/>'+
   '<path fill="#ffe1a4" d="M155 85Q221 91 142 105Q77 116 233 145H282Q95 118 162 105Q217 90 115 85"/>'+
   repeat(215,i=>{let x=rand()*360,y=105+36*rand(),h=rand()*15;if(x>117&&x<218)return '';return '<path d="M'+x+' '+y+'l-4 -'+h+'" stroke="#286350"/>'+disc(x-4,y-h,.8+rand()*2,['#ffd76b','#ff886a','#faf8e0','#fff6be'][i%4])})+
   '<path stroke="#295363" fill="none" stroke-width="1.6" d="M199 28q6 -1 8 4q3 -5 10 -6 M222 36q4 0 6 3q3 -5 8 -5 M179 38q4 -1 6 3q2 -5 7 -5"/>'
 }
 const papers=[atlas,cotton,meadow],sealColors=['#9e1a22','#e55c7a','#246d61'];
 function folded(i){
  const paper=['#fbe7bd','#fff6f8','#f5f2df'][i],lining=['#e3b579','#f9b4bf','#abcaa4'][i];
  return '<svg viewBox="0 0 124 100" aria-hidden="true">'+
    '<rect x="4" y="13" width="116" height="80" rx="6" fill="'+lining+'" stroke="#fff3b6" stroke-width="2"/>'+
    '<path fill="'+paper+'" d="M5 89V18L62 63L119 18V90Z"/>'+
    '<path fill="'+paper+'" stroke="'+lining+'" stroke-width="1.6" d="M6 91L62 46 118 91Z M5 15L62 62 119 15Z"/>'+
    '<path stroke="'+sealColors[i]+'" opacity=".62" fill="none" stroke-dasharray="5 5" stroke-width="2" d="M11 84V22H113V84Z"/>'+
    disc(62,57,16,'#7236224a')+disc(62,54,16,sealColors[i])+disc(62,54,13,'#fff2ba')+disc(62,54,12,sealColors[i])+
    (i===0?sparkle(62,54,1.54,'#ffdb81'):'<path fill="#fff3c3" d="M62 62Q48 50 57 48Q60 47 62 51Q67 44 70 51Q71 54 62 62"/>')+'</svg>'
 }
 function spread(i){
  const [heading,author,work,year,...verse]=poems[i];
  return '<section id="paper"><svg viewBox="0 0 360 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'+papers[i]()+
   '</svg><div id="verso"><h2 id="salute">'+heading+'</h2><div class="post-rule">✦</div><blockquote>'+verse.map(([en,zh])=>'<div><span lang="en">'+en+'</span><span lang="zh-CN">'+zh+'</span></div>').join('')+
   '</blockquote><cite lang="en">'+author+'</cite><small lang="en">'+work+' · '+year+'</small></div></section>'
 }
 return {folded,spread}
})();
