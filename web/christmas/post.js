// A letter is local to the reader. A host shares the flight clock, never
// a read/unread flag. Even in a pair only a local tap opens the page.
const post=(()=>{
 const wrap=C('div'),card=C('dialog');
 wrap.id='post';
 wrap.innerHTML='<canvas hidden></canvas><button id="postmark" hidden aria-label="拆开圣诞来信"><span></span><b>轻触拆信</b></button>';
 card.id='letter';card.setAttribute('aria-labelledby','salute');
 card.innerHTML='<div id="page"></div><button id="keep">收纳到树上</button>';
 world.append(wrap);document.body.append(card);
 const flight=wrap.firstChild,seal=wrap.lastChild,flap=seal.firstChild,keep=card.lastChild;
 const duration=6100,seen=new Map(),prefix='duo_winter_post_';
 let theme=-1,progress=0,tucked=false,elapsed=0,draw=null,frame='',state='',departed=false,catchup=0;
 function read(i){
  let local=0;
  try{local=Number(localStorage.getItem(prefix+i))}catch{}
  return max(seen.get(i)||0,local===2?2:local===1?1:0)
 }
 function remember(n){
  if(n<=(seen.get(theme)||0))return;
  seen.set(theme,n);
  try{localStorage.setItem(prefix+theme,String(n))}catch{}
 }
 function clearFlight(){
  if(!draw)return;
  drawSleigh(draw,1,W,H,theme);
  flight.hidden=true;flight.width=flight.height=1;draw=null
 }
 function select(){
  if(card.open)card.close();
  clearFlight();theme=v;frame=state='';elapsed=progress=catchup=0;
  const status=read(v);seen.set(v,status);
  tucked=status===2;departed=!!status;
  flap.innerHTML=stationery.folded(v);
  seal.hidden=true
 }
 function position(){
  const mode=tucked?'hung':'arrived';
  const size=tucked?clamp(min(R*.39,L*.156),42,98):clamp(min(W*.295,H*.235),70,154);
  const x=tucked?M+panX-.036*R*mag:M;
  const y=tucked?H*.5+panY+(T+L*.629-H*.5)*mag:H*.518;
  const scale=tucked?min(2.4,mag):1;
  const key=[x,y,scale,size].join();
  if(frame!==key){
   frame=key;
   seal.style.width=size+'px';
   seal.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) scale('+scale+')'
  }
  if(mode!==state){
   state=wrap.dataset.mode=mode;
   seal.ariaLabel=tucked?'重读树上的圣诞信':'拆开圣诞来信';
   keep.textContent=tucked?'挂回树上':'收纳到树上'
  }
  if(seal.hidden!==card.open)seal.hidden=card.open
 }
 function update(dt){
  if(v!==theme)select();
  const away=!!(way||zoom>.02);
  if(wrap.hidden!==away)wrap.hidden=away;
  if(away){clearFlight();if(card.open)card.close();return}
  if(card.open||viewer.open||edit.open||document.hidden)return;
  if(!departed){
   elapsed+=min(dt,125);
   if(catchup>elapsed)elapsed+=min(catchup-elapsed,dt*.35);
   progress=reduce.matches?1:min(1,elapsed/duration);
   if(progress<1){
    const d=min(D,2,sqrt(2140000/(W*H)));
    if(!draw||flight.width!==Math.round(W*d)||flight.height!==Math.round(H*d)){
     draw=surface(flight,W,H,d);flight.hidden=false
    }
    draw.clearRect(0,0,W,H);
    drawSleigh(draw,progress,W,H,theme)
   }else{departed=true;clearFlight()}
   if(progress<.68)return;
   remember(1)
  }
  position()
 }
 function store(){
  if(!card.open)return false;
  tucked=true;remember(2);departed=true;clearFlight();
  card.close();position();
  if(!reduce.matches&&seal.animate){
   seal.animate([{translate:(.036*R*mag-panX)+'px '+((H*.5-T-.629*L)*mag-panY)+'px',opacity:0,scale:1.65},
    {opacity:1,offset:.36},{translate:'0 0',opacity:1,scale:1}],{duration:480,easing:'cubic-bezier(.19,.68,.28,1)'})
  }
  seal.focus({preventScroll:true});return true
 }
 // Android can substitute a wider italic face. Measure natural advances
 // once on opening and after a resize, never on the animation clock.
 function fitLines(){
  if(!card.open)return;
  const quote=card.querySelector('blockquote');
  quote.style.removeProperty('font-size');
  const lines=[...quote.querySelectorAll('span[lang="en"]')];
  for(const line of lines)line.style.removeProperty('transform');
  const width=quote.clientWidth;
  const longest=Math.max(...lines.map(line=>line.scrollWidth));
  if(!width||longest<=width)return;
  const ideal=parseFloat(getComputedStyle(quote).fontSize)*width/longest;
  quote.style.fontSize=Math.max(14,ideal-.1)+'px';
  for(const line of lines){
   if(line.scrollWidth<=width)continue;
   line.style.transform='scaleX('+width/line.scrollWidth+')'
  }
 }
 window.addEventListener('resize',fitLines);
 seal.onclick=()=>{
  if(card.open||seal.hidden||v!==theme||way||viewer.open||edit.open)return;
  clearTimeout(tapTimer);tapTimer=0;showMenu(false);
  departed=true;clearFlight();remember(1);
  card.firstChild.innerHTML=stationery.spread(theme);card.showModal();fitLines();
  seal.hidden=true;card.scrollTop=0
 };
 card.oncancel=e=>{e.preventDefault();store()};
 keep.onclick=store;
 return {update,store,open:()=>card.open,close(){clearFlight();if(card.open)card.close()},
  // Send elapsed milliseconds only during a new flight. Never rewind or
  // restart a recipient who already has this scene's letter.
  clock:()=>!departed&&theme===v&&!way?Math.floor(elapsed):-1,
  follow(i,n){if(i===v&&i===theme&&!departed&&Number.isInteger(n)&&n>=0&&n<duration)catchup=n}
 }
})();
