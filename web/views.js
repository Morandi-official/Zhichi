import {gameOrder} from './game-order.js';
import {icon as I,esc as E,logo,native} from './platform.js';
import {keyboardHelp} from './games/flash/keyboard.js';
import {studioCard} from './studio.js';
export {studio} from './studio.js';
import {life,badges,trophies} from './progress.js';
import {catalog as games} from './catalog.js';
import {sign} from './calls/view.js';
import {practiceSlot} from './runtime.js';
import {volumeSliders} from './calls/volume.js';

const highlights={
 air:['空中支援','掩护同伴，击落首领，组合强化'],
 blade:['横版共斗','背靠背击退神话中的妖兽'],
 ice:['像素迷宫','一起造冰封路，抢收水果']
};
const order=Object.keys(games);
const categories=[['all','全部'],['coop','合作'],['versus','对战'],['classic','经典'],['fav','收藏']];
export const emotions=['出发吧','等等我','到我这里','需要支援','你来试试','准备合击','漂亮！','再来一局'];
export function img(game,tag='art'){
 const launcher=game==='sand';
 const image=launcher?'<img alt="" src="sand/launcher.png">':'<i></i>';
 return '<span aria-hidden="true" class="'+tag+' art-'+game+(launcher?' sand-launcher':'')+'">'+image+'</span>'
}
import {portrait,heroName} from './friends.js';
export {portrait};
export const button=(action,label,cls='',extra='')=>'<button data-action="'+action+'" class="'+cls+'" '+extra+'>'+label+'</button>';
const actionIcon=(a,icon,name,size=22,cls='')=>button(a,I(icon,size),'round '+cls,'aria-label="'+name+'"');
const fav=(s,g)=>button('favorite/'+g,I('heart',19,s.fav.includes(g)),'fav '+(s.fav.includes(g)?'on':''),'aria-label="收藏'+E(games[g].name)+'" aria-pressed="'+s.fav.includes(g)+'"');
const kind=g=>g.single?I('cast',14)+'单人观战':I(g.coop?'people':'swords',14)+(g.coop?'合作':'对战');
const one=(value,label)=>'<div><strong>'+value+'</strong><span>'+label+'</span></div>';
const info=g=>'<div class="facts"><span>'+kind(g)+'</span><span>'+I('time',15)+E(g.duration)+'</span><span>'+I('pad',16)+(g.id!=='drift'&&globalThis.document?.documentElement?.classList?.contains?.('tablet')?'横竖屏':g.landscape?'横屏':'竖屏')+'</span></div>';
export function filter(s){
 return gameOrder(s.prefs?.gameOrder,order).filter(k=>games[k]&&(s.cat==='all'||s.cat==='fav'&&s.fav.includes(k)||s.cat==='coop'&&games[k].coop||s.cat==='versus'&&!games[k].coop&&!games[k].single||s.cat==='classic'&&(games[k].flash||k==='sand'||Object.hasOwn(highlights,k))))
}
export const linkText=s=>s.net==='online'?'<i class="dot ok"></i>'+(s.ping==null?'已连接':s.ping+' ms'):s.net==='connecting'?'<i class="dot pending"></i>连接中':'<i class="dot"></i>离线';
function top(s,title,back,action){
 return '<header>'+(back?actionIcon(back,'back','返回'):logo)+'<h1>'+title+'</h1>'+(action||'')+'</header>'
}
function nav(s){
 const a=s.room&&!s.room.solo;
 return '<nav aria-label="主导航">'+[['home','game','大厅'],['reader','book','阅读'],['day','sunrise','日常'],['me','me','我的']].map(([k,ic,name])=>{
   const current=s.page===k||k==='me'&&s.page==='my'||k==='home'&&s.page==='lobby';
   return button(k,(k==='me'?portrait(s.self.avatar,24):I(ic,24))+'<span>'+name+'</span>',(current?'current ':'')+(a&&k==='home'?'present':''),current?'aria-current="page"':'')
 }).join('')+'</nav>'
}
export const featureChoices=()=>['tree',...Object.keys(highlights).filter(k=>games[k])];
// A miniature outdoor theatre in the hall. The left edge of
// the scene dissolves into the title area as the screen gets narrower.
const theatre=`<svg class="cinema-scene" aria-hidden="true" viewBox="0 0 260 128" fill="none" xmlns="http://www.w3.org/2000/svg">
 <defs>
  <linearGradient id="ce-sky" x2="0" y2="1"><stop stop-color="#5142a6"/><stop offset=".47" stop-color="#bd75c7"/><stop offset=".73" stop-color="#ffab99"/><stop offset="1" stop-color="#663b83"/></linearGradient>
  <linearGradient id="ce-glow" x2=".35" y2="1"><stop stop-color="#fff8b7"/><stop offset=".52" stop-color="#ffc884"/><stop offset="1" stop-color="#f68992"/></linearGradient>
  <linearGradient id="ce-fox" x2=".15" y2="1"><stop stop-color="#82fae0"/><stop offset="1" stop-color="#1a888f"/></linearGradient>
  <linearGradient id="ce-bun" x2=".15" y2="1"><stop stop-color="#fff6d8"/><stop offset="1" stop-color="#ffb256"/></linearGradient>
  <radialGradient id="ce-light"><stop stop-color="#fffcb9"/><stop offset=".36" stop-color="#ffcb79" stop-opacity=".5"/><stop offset="1" stop-color="#ffa367" stop-opacity="0"/></radialGradient>
  <path id="ce-pine" d="m0 0 6 13-3-1 7 12-5-1 9 14-7-2 10 12-15-2v7h-4v-7l-15 2 10-12-7 2 9-14-5 1 7-12-3 1Z"/>
  <g id="ce-lamp"><circle r="10" fill="url(#ce-light)"/><path stroke="#413364" stroke-width="2" d="M0-5v5"/><ellipse rx="2.2" ry="3" fill="#fff7b4"/></g>
 </defs>
 <path d="M0 0h260v128H0z" fill="url(#ce-sky)"/>
 <g fill="#fee6df"><circle cx="34" cy="49" r="1"/><circle cx="54" cy="34" r="1.1"/><circle cx="95" cy="9" r=".8"/><circle cx="73" cy="50" r=".9"/><circle cx="99" cy="45" r="1"/><circle cx="112" cy="25" r="1"/><circle cx="198" cy="9" r="1"/><circle cx="234" cy="32" r="1"/><circle cx="243" cy="27" r="1.3"/><path d="m86 28 1 4 4 1-4 1-1 4-1-4-4-1 4-1ZM218 21l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/></g>
 <path d="M42 67q4-5 12-3 7-9 14-2 12-2 13 5zm176-17q5-7 12-4 7-12 15-3 6-2 10 3l5 4Z" fill="#ffcee0" opacity=".48"/>
 <path d="m0 89 58-15 7 2 29-20 10 5 13-9 61 28 25-26 12 12 7-3 29 17 9-1v49H0" fill="#9e5a9c"/>
 <path d="m0 76 51 10 24-7 19 6 9-6 44 12 36-14 14 8 38-19 25 8v54H0" fill="#624182"/>
 <g fill="#483878"><use href="#ce-pine" transform="translate(89 61) scale(.78)"/><use href="#ce-pine" transform="translate(105 67) scale(.62)"/><use href="#ce-pine" transform="translate(228 60) scale(.84)"/></g>
 <g fill="#302862"><use href="#ce-pine" transform="translate(71 46) scale(1.29)"/><use href="#ce-pine" transform="translate(249 36) scale(1.45)"/><path d="M0 102q20-12 46-6 16-8 30-2 30 12 68 7 52-2 87-10 12-5 29-4v41H0Z"/></g>
 <g transform="rotate(-3 164 58)">
  <path d="M119 77v25m92-25v27" stroke="#4a2751" stroke-width="5"/>
  <rect x="111" y="27" width="108" height="60" rx="3" fill="url(#ce-glow)" stroke="#ffebbf" stroke-width="2"/>
  <path d="m112 76 20-15 12 10 5-2 22 13 26-24 8 8 13-7v25q0 2-2 2H114q-2 0-2-2" fill="#e67e8f"/>
  <path d="m112 71 19 7 16 4 16 4h-49q-2 0-2-2m106-15-11 4-9-2-19 15h37q2 0 2-2" fill="#af5c84"/>
  <path d="M110 27h110M110 87h110" stroke="#523357" stroke-width="4" stroke-linecap="round"/>
  <path d="M110 25h110" stroke="#ffe1c5" stroke-linecap="round"/>
  <circle cx="163" cy="48" r="14" fill="#812e5b" fill-opacity=".68"/><path d="M159 41q-1-1-1 1v12q0 2 1 1l11-6q2-1 0-2Z" fill="#fff8dd"/>
 </g>
 <path d="M13-6Q166 33 269-6" stroke="#423066" stroke-width="1.5"/>
 <use href="#ce-lamp" x="57" y="8"/><use href="#ce-lamp" x="91" y="13"/><use href="#ce-lamp" x="127" y="17"/><use href="#ce-lamp" x="160" y="17"/><use href="#ce-lamp" x="193" y="15"/><use href="#ce-lamp" x="225" y="10"/><use href="#ce-lamp" x="251" y="4"/>
 <path d="m96 112 47-6 59 3 15 19H67Z" fill="#e37084"/><path d="m112 111-15 17m91-18 9 18m-108-10 118-1" stroke="#ffc094" stroke-width="3"/>
 <ellipse cx="152" cy="120" rx="50" ry="5" fill="#77365e"/>
 <g stroke="#28325a" stroke-width="1.6" stroke-linejoin="round">
  <path d="M126 117q-10-12-18-7t-14-1q1 17 29 12Z" fill="url(#ce-fox)"/>
  <path d="M117 115q0-13 15-15t17 15q1 7-15 7t-17-7" fill="#e36052"/>
  <path d="M113 89q-4-10-2-14 8 1 15 7 6-1 12 0 7-8 14-9l-2 15q4 7 1 11l2 1q-9 9-23 8-13 0-22-8l3-1q-2-5 2-10Z" fill="url(#ce-fox)"/>
  <path d="M198 117q0-14-17-17t-19 16q0 6 18 6 17 0 18-5Z" fill="#8567da"/>
  <path d="M165 84q-13-16-4-19 7-3 13 15l7-1q-1-23 7-22 10 1 2 26 8 4 8 13 0 11-21 11t-21-12q0-7 9-11Z" fill="url(#ce-bun)"/>
  <circle cx="181" cy="117" r="5" fill="#ffedc8"/>
 </g>
 <path d="m118 90-1-8 6 4m21 2 4-10-7 7" fill="#209294"/>
 <path d="M118 88q12-7 24-3m23 1q12-7 23-1" fill="none" stroke="#fff3bb" stroke-width="2" stroke-linecap="round" opacity=".65"/>
 <g fill="#191943"><path d="M0 122q21-19 56-9 11-9 20-2 14-6 22 13l28 4H0zm190 6q6-10 21-9 8-15 21-8 12-15 28-12v29Z"/></g>
 <g fill="#ffdd88"><circle cx="76" cy="99" r="1.6"/><circle cx="91" cy="92" r="1.1"/><circle cx="232" cy="89" r="1.5"/><circle cx="213" cy="106" r="1"/><circle cx="242" cy="101" r="1.3"/></g>
</svg>`;
const balloon=`<svg class="cinema-scene" aria-hidden="true" viewBox="0 0 260 128" fill="none" xmlns="http://www.w3.org/2000/svg">
 <defs>
  <linearGradient id="xt-sky" x2="0" y2="1"><stop stop-color="#ac416e"/><stop offset=".62" stop-color="#ff9883"/><stop offset="1" stop-color="#ffe1a4"/></linearGradient>
  <linearGradient id="xt-ball" x2=".95" y2=".4"><stop stop-color="#ffcd75"/><stop offset=".33" stop-color="#ff8a51"/><stop offset="1" stop-color="#da284d"/></linearGradient>
  <linearGradient id="xt-silk" x2=".86" y2=".62"><stop stop-color="#fffbd8"/><stop offset="1" stop-color="#ffc178"/></linearGradient>
  <path id="xt-cloud" d="M0 0q1-9 12-8c2-15 24-18 30-4q13-5 17 6 7 0 10 6z"/>
 </defs>
 <path fill="url(#xt-sky)" d="M0 0h260v128H0z"/>
 <circle cx="167" cy="73" r="32" fill="#ffda8e" opacity=".4"/><circle cx="167" cy="73" r="23" fill="#ffecad"/>
 <g fill="#fff0ce" opacity=".68"><use href="#xt-cloud" x="104" y="62"/><use href="#xt-cloud" x="224" y="88"/><use href="#xt-cloud" x="52" y="90"/></g>
 <path fill="#eb7973" d="M0 100 32 63 82 95 115 84 152 100 191 78 213 96 260 72V128H0z"/>
 <path fill="#bc5376" d="m0 92 58-19 76 35 39-10 54 15 33-15v30H0z"/>
 <path fill="#853565" d="M0 121q70-48 150-6 40 12 110-5v18H0z"/>
 <g transform="translate(207 47)">
  <g stroke="#783047" stroke-width="1.4"><path d="M-22 10-8 47M22 10 8 47M-6 14-5 48M6 14 5 48"/></g>
  <path fill="url(#xt-ball)" d="M-35-4a35 33 0 1 1 70 0q0 14-23 33l-3 4H-9l-3-4Q-35 10-35-4"/>
  <path fill="url(#xt-silk)" d="M-3-37Q-42-18-9 31h4Q-17-18-3-37M3-37Q42-18 9 31H5Q17-18 3-37"/>
  <path d="M-33 5q5 8 13 3 7 7 13 1 7 7 14 0 6 6 13-1 8 5 13-3" stroke="#ffebae" stroke-width="1.8"/>
  <rect x="-11" y="29" width="22" height="5" rx="2" fill="#773348"/>
  <path fill="#ffedc2" d="M-12 48v-9l4 3q3-2 5 0l4-3v9z"/><path d="M0 48q-2-7 4-7-1-7 1-7t2 7h2q0-6 2-6t1 7q2 2 1 6" fill="white"/>
  <path d="M-9 45h1m3 0h1m8 0h1m4 0h1" stroke="#5b273d" stroke-width="1.7"/>
  <path fill="#a04145" d="M-13 47h26l-3 12h-20z"/><path d="M-13 48h26M-8 52h16M-8 55h16" stroke="#ffb25d" stroke-width="2"/>
 </g>
 <path d="M138 31q5-1 8 5 0-6 6-8m-22 16q3-1 6 2 0-4 4-5m92 57q4-1 6 2 0-4 4-5" stroke="#923356" stroke-width="2" stroke-linecap="round"/>
 <g fill="#fff2b9"><path d="m162 11 1 5 5 1-5 1-1 5-1-5-5-1 5-1zm83 36 1 4 4 1-4 1-1 4-1-4-4-1 4-1z"/><circle cx="245" cy="21" r="2"/><circle cx="150" cy="74" r="1.5"/></g>
</svg>`;
export function watchCaption(s){
 const r=s.room;
 return r?.bond?'一起看':'打开'
}
const fruitTheatre=`<svg class="cinema-scene" aria-hidden="true" viewBox="0 0 260 128" xmlns="http://www.w3.org/2000/svg">
 <defs>
  <radialGradient id="hg-peach" cx=".34" cy=".26" r=".8"><stop stop-color="#ffd07a"/><stop offset=".46" stop-color="#ff7545"/><stop offset=".82" stop-color="#f44147"/><stop offset="1" stop-color="#8c1846"/></radialGradient>
  <linearGradient id="hg-screen" x2=".2" y2="1"><stop stop-color="#A62445"/><stop offset="1" stop-color="#411232"/></linearGradient>
  <pattern id="hg-tape" width="15" height="25" patternUnits="userSpaceOnUse"><path fill="#461631" d="M0 0H15V25H0Z"/><path fill="#ffd292" d="M2 2H10V6H2zM2 19H10V23H2z"/></pattern>
 </defs>
 <circle cx="195" cy="48" r="63" fill="#ffbf78" opacity=".24"/>
 <path fill="#f2825d" d="M0 92Q65 48 130 89Q161 50 260 52V128H0Z"/>
 <path fill="url(#hg-screen)" d="M0 104L28 94L31 73H41V91H53V85H62V92L84 88V72H95V93H125V110H239L260 95V129H0Z"/>
 <path stroke="#ffd585" stroke-width="5" stroke-dasharray="3.5 5" d="M34 80h6m-6 6h6m48-6h6m-6 8h6"/>
 <g transform="translate(178 74) rotate(10)">
  <ellipse cy="39" rx="52" ry="8" fill="#5d102d" opacity=".65"/>
  <path fill="url(#hg-peach)" d="M-2-33C-44-55-62-6-34 24Q-18 43-3 37Q17 44 35 22C62-12 39-58-2-33Z"/>
  <path d="M-3-33Q-5-50 9-58" stroke="#611d25" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path fill="#a5e289" d="M0-40Q17-64 42-55Q26-28 0-40"/>
  <path d="M6-41L31-51" stroke="#417c45" stroke-width="2" stroke-linecap="round"/>
  <path d="M-29-17Q-25-26-17-26" stroke="#ffeed0" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path fill="#fff6e3" d="M-7-13Q-11-15-11-10V14Q-11 19-6 17L15 4Q19 1 15-1Z"/>
 </g>
 <g transform="translate(-4 101) rotate(9)"><path fill="url(#hg-tape)" d="M0 0H135V25H0Z"/></g>
 <path fill="#ffe6b3" d="M106 41l3 9 9 3-9 3-3 9-3-9-9-3 9-3zm124 26l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>
</svg>`;
function cinemaEntry(s){
 const entry=(xt,art,name)=>button(xt?'cinema/xt':'cinema',art+'<span class="cinema-caption"><b><em>'+(xt?'XT':'BT')+'</em>'+name+'</b><small><span data-watch-caption>'+watchCaption(s)+'</span>'+I('right',13)+'</small></span>','cinema-pick'+(xt?' xt-pick':''));
 const hg=button('cinema/hg',fruitTheatre+'<span class="cinema-caption"><b>红果 TV</b><small>看短剧'+I('right',13)+'</small></span>','cinema-pick hg-pick','aria-label="打开红果 TV 短剧"');
 const star=button('tree','<span class="cinema-caption"><b>星愿新年</b><small>共迎元旦'+I('right',13)+'</small></span>','cinema-pick star-pick','aria-label="打开星愿新年"');
 return '<div class="cinema-entry cinema-home">'+star+entry(false,theatre,'B 站')+entry(true,balloon,'小红书')+hg+'</div>'
}
const phoneKey=s=>button('call',sign('video')+'<span>'+(s.inCall?'通话中':'视频通话')+'</span>','cw-entry');
function roomActions(s){
 if(s.room?.bond===1)return '';
 if(!s.room)return button('friends',I('plus',17)+'建房','button mini new-room','aria-haspopup="dialog"')+
  button('join',I('join',17)+'加入房间','button mini','aria-haspopup="dialog"');
 const open=s.page==='lobby',code=E(s.room.code);
 return '<div class="room-code">'+button('copy','<strong>'+code+'</strong>'+I('copy',16),'copycode','aria-label="复制房间码 '+code+'"')+
  button('friends','房间'+I('right',16),'button mini room-toggle','aria-expanded="'+open+'"')+'</div>'
}
export function home(s){
 const filtered=filter(s);
 const title=top(s,'智齿组合',null,roomActions(s));
 const panel=s.page==='lobby'&&s.room&&s.room.bond!==1?roomPanel(s):'';
 const tabs='<div class="tabs">'+categories.map(([a,b])=>button('cat/'+a,b,s.cat===a?'on':'','aria-pressed="'+(s.cat===a)+'"')).join('')+'</div>';
 return '<main class="scroll library'+(panel?' with-room':'')+'">'+title+panel+'<section class="apps"><h2>应用</h2>'+cinemaEntry(s)+'</section><div class="collection"><h2>游戏</h2><button class="order-edit" data-action="gameOrder" aria-label="游戏排序"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13V3M1 6l3-3 3 3M12 3v10m-3-3 3 3 3-3"/></svg>排序</button><div class="signal" data-net>'+linkText(s)+'</div></div>'+tabs+
 (filtered.length?'<div class="grid">'+filtered.map(k=>{
   const g=games[k],summary=g.duration.replace(/^原版 · |^约 /,'');
   return '<article>'+button('detail/'+k,img(k)+'<span class="cardmode '+(g.coop?'co':'vs')+'">'+kind(g)+'</span><div class="meta"><h3>'+g.name+'</h3><small>'+g.genre+'<em></em>'+summary+'</small></div>','tile')+fav(s,k)+'</article>'
 }).join('')+'</div>':'<p class="empty">'+I('heart',37)+'<br>点游戏封面上的心形收藏</p>')+'</main>'+nav(s);
}
const myths=[
 ["两位勇士的远行", "荷马史诗《奥德赛》讲的是奥德修斯在特洛伊战争后，漂泊十年才回到故乡的故事。《双刃战士》把多则希腊神话串成了两个人的冒险。"],
 ["迈达斯的点金手", "国王迈达斯向酒神许愿，想让碰到的一切都变成黄金。直到面包和酒都变成金子，他才后悔。若被点成金像，长按「挣脱」或反复左右拨动摇杆。"],
 ["塔洛斯的脚踝", "青铜巨人塔洛斯每天绕克里特岛巡行三圈，向靠岸的船只投掷巨石。传说他全身只有一条血脉，封口就在脚踝上。"],
 ["走出牛头怪的迷宫", "牛头人身的米诺陶洛斯住在迷宫深处。英雄忒修斯带着公主阿里阿德涅送的线团，边走边放线，才找得到回去的路。"],
 ["大力神的十二项苦役", "赫拉克勒斯的第一项苦役，是对付刀枪不入的涅墨亚狮子。他只好扔下武器，徒手制服猛狮，后来还把狮皮披在身上。"],
 ["美杜莎与铜盾", "谁与蛇发女妖美杜莎对视，谁就会变成石头。英雄珀耳修斯背过身去，把擦亮的铜盾当作镜子，盯着她的倒影一步步靠近。"],
 ["独眼巨人与“无人”", "《奥德赛》里，奥德修斯骗独眼巨人说自己名叫“无人”。巨人受伤后高喊“无人害我”，赶来帮忙的同伴一听，又都走了。"]
];
const bladeTools=(g,keyboard=false)=>!g.flash||g.id==='rabbit'?'':'<div class="blade-links">'+
 button('arrange',I('game',19)+'按键布局','button')+
 (keyboard?button('keyboard',I('pad',18)+'辅助键盘','button'):'')+
 (g.id==='blade'?button('myths/0',I('swords',18)+'神话小记','button'):'')+'</div>';
function mythPage(arg){
 const n=Math.max(0,Math.min(myths.length-1,Number(arg)||0));
 const [title,story]=myths[n],last=n===myths.length-1;
 return '<article class="myth-page"><small>希腊神话　·　'+(n+1)+' / '+myths.length+'</small><h3>'+title+'</h3><p>'+story+'</p></article>'+
 '<div class="myth-nav">'+(n?button('myths/'+(n-1),I('back',17)+'上一篇','link'):button('close','返回','link'))+
 button(last?'close':'myths/'+(n+1),last?'读完了':myths[n+1][0]+I('arrow',17),'button mini')+'</div>'
}
const how=g=>'<ol class="how">'+[...g.rules,...(g.id==='rabbit'?[]:keyboardHelp(g.id)),...(g.flash&&g.id!=='rabbit'?['在「按键布局」中拖动或缩放触控键。摇杆默认档位为 50%，可先试手感再保存。']:[])].map(v=>'<li>'+E(v)+'</li>').join('')+'</ol>';
const stills=(g,n)=>'<img width="'+(g.stage?.[0]||(g.flash?550:g.landscape?1280:720))+'" height="'+(g.stage?.[1]||(g.flash?(g.id==='blade'?400:550):g.landscape?720:1000))+'" src="previews/'+g.id+'-'+n+'.webp" alt="'+g.name+' · 游戏画面 '+(n+1)+'" decoding="sync" draggable="false">'
const screenshots=g=>'<div class="rowtitle"><h3>游戏画面</h3><small>点按放大</small></div><div class="snaprow '+(g.flash?g.id:g.landscape?'along':'')+'">'+[0,1,2].map(n=>button('picture/'+n,stills(g,n),'framethumb')).join('')+'</div>'
export function detail(s){
 const g=games[s.detail],saved=practiceSlot(g),rs=life().games[g.id];
 return '<main class="scroll detail"><div class="detail-cover"><div class="wall">'+img(g.id)+'<div class="coverfade"></div>'+actionIcon('home','back','返回',24,'backfloat')+fav(s,g.id)+'</div><section class="intro"><h1>'+g.name+'</h1><p>'+g.tagline+'</p>'+info(g)+'</section>'+bladeTools(g)+'</div>'+
 '<div class="detail-manual">'+screenshots(g)+'<div class="rowtitle"><h3>怎么玩</h3>'+(rs?'<span class="muted">已玩 '+rs.count+' 局</span>':'')+'</div>'+how(g)+(g.id==='sand'&&typeof native?.sandReport==='function'?button('sandReport','沙画启动诊断','button full live-practice'):'')+(g.save?'<div class="note">'+I('save',19)+'<span>联机进度跟随房主。练习进度另存于本机。</span></div>':'')+'</div></main><div class="actions'+(s.room?'':' entry-actions')+'">'+
 (s.room?button('choose/'+g.id,I('check')+'换成这款游戏','button primary'):button('practice/'+g.id,I('game',20)+(g.single?'单人游玩':saved?'继续练习':'单人练习'),g.single&&!s.manualSpectate?'button primary':'button')+
 (g.single&&!s.manualSpectate?'':button('create/'+g.id,I('people',20)+(g.single?'创建观战房':'创建双人房'),'button primary')))+
 '</div>'
}
export const tabsHtml=(s)=>nav(s);
export function day(s){
 return '<main id="day" class="scroll" aria-label="日常"></main>'+nav(s)
}
// Older clients refer to these routes in shared browsing snapshots.
export const friends=home,lobby=home;
export function joinField(){
 return '<form id="enter"><label for="code" class="hidden">房间码</label><input class="field code" maxlength="56" type="text" id="code" placeholder="输入 6 位房间码" inputmode="numeric" autocomplete="off"><button type="submit" class="button primary full">加入房间 '+I('arrow',18)+'</button></form>'
}
export function roomPanel(s){
 const r=s.room,g=games[r.game],me=r.players[r.seat],together=r.players.every(x=>x?.online);
 const cards=r.players.map((p,i)=>'<div class="player '+(p?'':'absent')+'">'+
  (p?portrait(p.avatar,36):'<div class="circle">'+I('people',19)+'</div>')+
  '<div><b>'+(p?E(p.name):'等待好友')+'</b><small class="'+(p?.ready?'ready':'')+'">'+
  (p?(i===r.seat?'我 · ':'')+(!p.online?'重连中':p.ready?'已准备':i===r.host?'房主':'已加入'):'分享房间码')+'</small></div></div>').join('');
 const hint=me?.ready?'已准备，等待好友':!together?'点上方房间码复制，发给好友即可邀请':g.single?'开启跟随后，搭档会自动观战':'两人都准备好后自动开始';
 return '<section class="duo-room" aria-label="双人房">'+
  '<div class="room-head"><div class="lineup">'+cards+'</div>'+button('quit','退出房间','link leave-room')+'</div>'+
  '<div class="roomcard"><div class="room-game">'+button('chooseNew',img(g.id,'thumb')+'<div><b>'+g.name+'</b></div><span>换游戏'+I('right',15)+'</span>','change')+
  button('how','玩法','link')+'</div>'+
  (g.save&&r.save?'<div class="checkpoint">'+I('save',18)+'<div><b>'+E(r.save)+'</b><small>'+(r.restore?'继续房主进度':'新开一局会替换此进度')+'</small></div>'+(r.seat===r.host?button('saveMode',r.restore?'新开':'继续','link'):'')+'</div>':'')+'</div>'+
  '<div class="rowacts"><div class="pair-actions"'+(together?'':' hidden')+'>'+phoneKey(s)+'</div>'+
  button('practice/'+g.id,I('play',16,true)+'单人游玩',g.single?'button primary':'button')+
  (g.single?'':button('ready',I('check',18)+(me?.ready?'取消准备':'准备好了'),'button primary'))+'</div>'+
  '<div class="muted center statusline" aria-live="polite">'+hint+'</div></section>'
}
function spanTime(n){
 if(n<60)return n+'秒';
 if(n<3600)return Math.floor(n/60)+'分';
 return Math.floor(n/3600)+'时'+(n%3600<60?'':Math.floor(n%3600/60)+'分')
}
function memory(x){
 const g=games[x.id],watch=x.id==='watch',day=x.day.split('-');
 const art=g?img(x.id,'thumb'):'<i class="thumb together-icon">'+I(watch?'play':'heart',24)+'</i>';
 const title=g?g.name:watch?'一起看':x.id==='call'?'视频通话':'曾一起玩过';
 const line=art+'<div><b>'+title+'</b><small>'+day[1]+' 月 '+day[2]+' 日</small></div><span>'+spanTime(x.seconds)+'</span>';
 return g?button('detail/'+x.id,line,'change'):'<div class="change">'+line+'</div>'
}
export function my(s){
 const d=life(),p=s.self,b=d.bond;
 const pass=d.xp-d.base,delta=d.need-d.base;
 return '<main class="scroll my-profile">'+top(s,'我的足迹',null,actionIcon('settings','settings','偏好设置'))+
 button('profile',portrait(p.avatar,77)+'<div><h2>'+E(p.name)+I('edit',16)+'</h2><p>等级 '+d.level+' · 星光 '+pass+' / '+delta+'</p><div class="strip"><b style="width:'+pass/delta*100+'%"></b></div></div>','profile')+
 '<div class="numbers">'+one(spanTime(b.seconds),'相伴时光')+one(b.days,'相聚天数')+one(Object.keys(b.by).length,'共同体验')+'</div>'+
 studioCard()+
 button('priorShelf','<i>'+I('book',22)+'</i><span><b>原书架</b><small>查看之前导入的书籍、书源和阅读进度</small></span>'+I('right',20),'device-link')+
 button('station','<i>'+I('exchange',22)+'</i><span><b>网盘与中转</b><small>OpenList 文件管理与限时中转</small></span>'+I('right',20),'device-link')+
 button('storage','<i>'+I('bag',22)+'</i><span><b>存储空间</b><small>查看占用，管理本机存档与缓存</small></span>'+I('right',20),'device-link')+
 '<details class="awards"><summary class="rowtitle"><h3>旅程徽章</h3><small>'+d.badges.length+' / '+badges.length+I('right',18)+'</small></summary>'+
 '<div class="medals">'+badges.map(([a,b,c],j)=>button('badge/'+j,'<i>'+I(c,26)+'</i>'+a,d.badges.includes(j)?'lit':'')).join('')+'</div></details>'+
 '<div class="rowtitle"><h3>一起走过</h3></div><p class="record-hint">一起玩、观影或通话，每分钟收获 4 颗星光。</p>'+
 (b.recent.length?'<div class="panel history">'+b.recent.map(memory).join('')+'</div>':'<p class="empty small">和伙伴一起度过的时光，会留在这里</p>')+
 '<p class="note">'+I('save',17)+'换机前请在「存储空间」确认游戏存档已备份。新机使用换机码恢复。</p></main>'+nav(s)
}
export function play(s){
 const g=games[s.room.game],wide=g.landscape;
 const net=s.room.solo?(g.single?'单人':'练习'):'<span data-net>'+linkText(s)+'</span>';
 const head=wide?'':'<div class="playhead">'+actionIcon('menu','dots','菜单')+'<b>'+g.name+'</b><small>'+net+'</small>'+(s.room.solo?(s.manualSpectate?actionIcon('emotes','cast','邀请好友观战'):''):actionIcon('emotes','chat','快捷语'))+'</div>';
 return '<div id="stage" class="'+(wide?'land':g.id==='sand'?'port sand-stage':'port')+'" style="--accent:'+g.accent+'">'+head+
 '<div id="arena"><canvas id="board"></canvas>'+(wide?actionIcon('menu','dots','菜单',23,'menu')+(s.room.solo?(s.manualSpectate?actionIcon('emotes','cast','邀请好友观战',22,'emote'):''):actionIcon('emotes','chat','快捷语',21,'emote')):'')+
 '<div id="count" hidden></div><div id="reaction" hidden></div><div id="pause" hidden></div></div>'+
 (wide||g.id==='sand'?'':'<div class="footerhint">'+E(g.hint)+'</div>')+'</div>'
}
const checkSetting=(s,k,label)=>button('toggle/'+k,'<span>'+label+'</span><i></i>','toggle '+(s.prefs[k]?'on':''));
const tiers=[['low','流畅','标准分辨率，适合发热或卡顿时使用'],['auto','自适应','根据屏幕和运行速度调整清晰度'],['high','精细','提升绘制分辨率，耗电较高']];
function performanceSummary(){
 let stats;
 try{stats=JSON.parse(native?.sessionVitals?.()||'null')}catch{return ''}
 if(!Array.isArray(stats)||stats.length!==8||!stats.every(Number.isFinite))return '';
 const [samples,rss,maxRss,temp,peakTemp,mw,heat,maxHeat]=stats;
 const val=(v,unit,div=1)=>v<0?'暂无':(v/div).toFixed(div===1?0:div===10?1:2)+unit;
 const status=i=>['正常','轻微','中等','较高','很高','过热','关机保护'][i]||'暂无';
 const row=(label,value)=>'<div><span>'+label+'</span><b>'+value+'</b></div>';
 return '<details class="device-vitals" id="localVitals"><summary>本机运行情况</summary>'+
  row('主进程内存 · 当前 / 峰值',val(rss,' MiB')+' / '+val(maxRss,' MiB'))+
  row('电池温度 · 当前 / 峰值',val(temp,'°C',10)+' / '+val(peakTemp,'°C',10))+
  row('系统热状态 · 当前 / 峰值',status(heat)+' / '+status(maxHeat))+
  row('整机放电功率 · 样本均值',val(mw,' W',1000))+
  '<small>打开设置时的快照，仅在双人同步时每 10 秒采样，最近 '+samples+' 次，仅保留在本机内存。功率为整机估算，充电时不采集。主进程不含独立的网页渲染进程。</small></details>'
}
function cloudStats(s){
 return '<section class="sync-stats">'+button('toggle/perf','<span>记录性能日志并自动录入云端</span><i></i>',
  'toggle '+(s.prefs.perf?'on':''),'role="switch" aria-checked="'+!!s.prefs.perf+'" aria-describedby="perfPrivacy"')+
  '<small id="perfPrivacy">双人同步时记录画质、帧率、延迟和编解码统计。网易云单独使用时也记录启动、帧率和触控耗时。保留 7 天，不记录音视频、曲目、触控位置或账号。</small>'+
  '<small>双人 · <span id="perfHint">'+E(s.perfHint||(s.prefs.perf?'等待双人同步':'已关闭'))+'</span> · 本次启动云端已确认 <b id="perfCount">'+(s.perfCount||0)+'</b> 份</small>'+
  '<small>网易云 · <span id="carPerfHint">'+E(s.prefs.perf?(s.carHint||'等待使用网易云'):'已关闭')+'</span></small></section>'
}
const settings=s=>{
 const quality=s.prefs.quality||'auto';
 const toggle=checkSetting(s,'music','背景音乐')+checkSetting(s,'sfx','游戏音效')+checkSetting(s,'haptic','触感反馈')+checkSetting(s,'reduce','减少画面震动')+checkSetting(s,'fps30','节电模式 · 30 帧');
 return volumeSliders(true)+toggle+'<div class="gfx"><b>游戏清晰度</b><div>'+tiers.map(([k,n])=>button('quality/'+k,n,(k===quality?'active':''))).join('')+'</div><small>'+tiers.find(([k])=>k===quality)?.[2]+'</small></div>'+cloudStats(s)+performanceSummary()+'<p class="build-label">智齿组合 · 版本 '+(typeof __DUO_VERSION__==='string'?__DUO_VERSION__:'1.9.1')+'</p>'
};
function avatarGrid(s){
 const gifts=trophies();
 const pick=(k,locked=false)=>button('avatar/'+k,portrait(k,49)+(locked?'<i>'+I('lock',14)+'</i>':''),'pick '+(s.self.avatar===k?'chosen ':'')+(locked?'locked':''),'aria-label="'+(heroName(k))+'"')
 return '<div class="avatars base">'+Array.from({length:8},(_,k)=>pick(k)).join('')+'</div>'+
 '<div class="rowtitle"><h3>旅程伙伴</h3><small>'+gifts.filter(q=>q.open).length+' / 12</small></div>'+
 '<small id="avatar-hint" aria-live="polite">'+E(heroName(s.self.avatar))+' · 点头像查看名字和解锁条件</small>'+
 '<div class="avatars gifts">'+gifts.map(x=>pick(x.id,!x.open)).join('')+'</div>'
}
function prizeText(p){
 const masks=trophies()
 const ids=p.unlocked||[]
 const badge=p.medals.map(j=>badges[j][0]).join('、')
 return '<div class="stars">'+I('star',16,true)+'星光 +'+p.xp+(p.newLevel?' · 升到 '+p.newLevel+' 级':'')+'</div>'+
 (badge?'<div class="earned">解锁徽章 · '+badge+'</div>':'')+
 (ids.length?'<div class="earned buddies">'+ids.map(j=>portrait(j,31)).join('')+'<span>新伙伴 · '+ids.map(j=>masks[j-8].name).join('、')+'</span></div>':'')
}
function racingScores(room,outcome){
 const colours=['#13adc8','#fa6966','#f0a229','#a878e6'];
 const rows=outcome.order.map((j,k)=>{
   const label=j===room.seat?'我':j<2?room.players[j]?.name||'搭档':j===2?'追风 · AI':'星芒 · AI';
   const ms=outcome.times[j],time=Math.floor(ms/60000)+':'+(ms%60000/1000).toFixed(3).padStart(6,'0');
   const place=k===1&&outcome.winner==='draw'?1:k+1;
   return '<div class="race-place"><i style="background:'+colours[j]+'">'+place+'</i><span>'+E(label)+'</span><small>'+E(outcome.score[j])+' 米</small><strong>'+time+'</strong></div>';
 });
 return '<div class="score race-places">'+rows.join('')+'</div>';
}
export function dialog(s,kind,arg,calling=false){
 const r=s.room,g=games[r?.game||s.detail||s.focus]||games.air;
 let body='',title='',cls='',wide=s.page==='play'&&g?.landscape;
 const submit=(k,t)=>button(k,t,'button primary full');
 switch(kind){
 case 'arrange':if(arg&&arg!=='blade')return '<div id="flashArrange" role="dialog" aria-label="按键布局"></div>';
 return '<div id="bladeArrange" role="dialog" aria-label="按键布局"><div class="ba-box"><canvas></canvas>'+
  '<section class="ba-tools"><header><h2>按键布局</h2><button class="ba-try" aria-pressed="false">试手感</button></header>'+
  '<div class="ba-options">'+['摇杆','攻击','跳跃','必杀','暂停','声音'].map((name,i)=>'<button data-control="'+[3,0,1,2,4,5][i]+'">'+name+'</button>').join('')+'</div>'+
  '<div class="ba-size"><button class="ba-less" aria-label="缩小 5%">−</button>'+
  '<input type="range" class="ba-range" min="60" max="160" step="1" aria-label="按键大小">'+
  '<button class="ba-more" aria-label="放大 5%">＋</button><output></output></div>'+
  '<p class="ba-tip" aria-live="polite"></p><div class="ba-footer">'+
  button('close','取消','link')+'<button class="ba-reset">恢复默认</button><button class="ba-save">保存</button></div></section></div></div>';
 case 'myths':title='神话小记';body=mythPage(arg);cls='myth-book';break;
 case 'picture':{
   const k=games[s.detail],n=Number(arg)
   return '<div id="lightbox" role="dialog" aria-label="'+k.name+'游戏画面">'+stills(k,n)+
   actionIcon('close','x','关闭画面',21,'imgclose')+
   '<div class="photonav">'+actionIcon('photo/-1','back','上一张',19)+'<span>'+(n+1)+' / 3</span>'+actionIcon('photo/1','arrow','下一张',19)+'</div></div>'
 }
 case 'friends':{
   const first=games[s.focus]||games[filter({...s,cat:'all'})[0]];
   title='创建双人房';
   body='<p class="muted">建房后把房间码发给好友，就能一起看视频、玩游戏或聊天。</p>'+
    submit('create/'+first.id,I('people',19)+'创建房间');
   break
 }
 case 'join':title='加入房间';body=joinField();break;
 case 'gameOrder':{
   title='游戏排序';cls='game-order';
   const rows=gameOrder(arg??s.prefs?.gameOrder,order);
   const step=(n,name,disabled)=>'<button data-step="'+n+'" aria-label="'+name+'" '+(disabled?'disabled':'')+'><svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="'+(n<0?'M5 12l5-5 5 5':'M5 8l5 5 5-5')+'"/></svg></button>';
   body='<p class="order-note">拖动右侧手柄或点箭头调整，各分类沿用同一顺序。</p><div class="order-list">'+rows.map((id,i)=>{
     const name=E(games[id].name);
     return '<div class="order-row" data-game="'+id+'"><span class="rank">'+(i+1)+'</span>'+img(id)+'<b>'+name+'</b>'+step(-1,'上移'+name,i===0)+step(1,'下移'+name,i===rows.length-1)+'<span class="order-grip" aria-hidden="true"><svg width="21" height="21" stroke="currentColor" stroke-linecap="round" stroke-width="2"><path d="M3 6H18M3 11H18M3 16H18"/></svg></span></div>'
   }).join('')+'</div><div class="order-controls"><button class="button" data-reset-order>恢复默认</button>'+button('saveOrder','完成','button primary')+'</div>';
   break
 }
 case 'settings':title='偏好设置';body=settings(s);break;
 case 'profile':title='编辑资料';
 body=avatarGrid(s)+'<div class="nick-row"><label for="name">我的昵称</label>'+button('nickname',I('redo',16)+'换个昵称','link')+'</div><form id="profile-form"><input type="text" id="name" class="field" autocapitalize="off" maxlength="15" placeholder="最多 10 个字" value="'+E(s.self.name)+'"><button type="submit" class="button primary full">保存</button></form>';break;
 case 'how':title=g.name;body=info(g)+how(g)+submit('close','知道了');break;
 case 'badge':{
   const [name,txt,ic]=badges[arg];title=name;body='<div class="medals big"><span class="'+(life().badges.includes(+arg)?'lit':'')+'"><i>'+I(ic,46)+'</i></span></div><p class="center">'+txt+'</p>'+submit('close','知道了');break;
 }
 case 'practice':{
   const m=games[arg];
   if(m.id==='air'){title='单机起飞';body='<p class="muted">独自挑战八个空域。同步时搭档会自动观战。</p>'+submit('solo0/air','单人开始');break}
   if(m.flash){title='原版单人模式';body='<p class="muted">单人使用一号手柄。同步时搭档会自动观战。</p>'+submit('solo0/'+arg,'单人开始');break}
   title='单人练习';body='<p class="muted">另一位角色由电脑操控。跟随中的搭档会自动观战。</p>'+
   (practiceSlot(m)?submit('soloResume/'+arg,'继续 · '+E(practiceSlot(m).label))+'<p class="muted">新开练习将替换上次进度</p>':'')+
   '<div class="pairbuttons">'+button('solo0/'+arg,'一号位','button')+button('solo1/'+arg,'二号位','button')+'</div>';break
 }
 case 'leave':{
   if(g.id==='sand'&&r.solo){
     title='退出游戏';
     body='<p class="muted">通关记录会保留，未完成的关卡要从头开始。</p>'+
      '<div class="menuactions">'+button('leave','退出游戏','button')+button('close','继续玩','button')+'</div>';break
   }
   if(!r.solo&&s.page==='play'&&s.net==='online'&&s.returnLobby){
     title='结束本局？';
     body='<p class="muted">两人一起回到房间，'+(calling?'通话会继续。':'可以重新选游戏。')+'</p>'+
       submit('returnLobby','回到房间')+button('close','继续游戏','button full')+
       (calling?'':button('leave','退出房间','link full'));break
   }
   const hangup=calling&&!r.solo;
   title=r.solo?'退出练习？':'退出房间？';
   const note=hangup?'离开房间会同时结束通话。':g.save?'当前进度将保留，下次可继续。':r.solo?'本局练习将结束。':'好友可以留在房间。';
   body='<p class="muted">'+note+'</p>'+submit(hangup?'leaveCall':'leave',hangup?'退出并挂断':'确定退出')+button('close','取消','button full');break
 }
 case 'overwrite':title='开始新冒险？';body='<p class="muted">双方准备并开始后，将覆盖房主在这款游戏中的旧进度。</p>'+submit('resetSave','改为新开')+button('close','取消','button full');break;
 case 'exit':title='离开智齿组合？';body=submit('appExit','退出应用')+button('close','取消','button full');break;
 case 'menu':
   title=g.name;
   body='<div class="menurow"><span>'+(r.solo?(g.id==='sand'?'':'练习已暂停'):'房间 '+r.code+' · 联机仍在进行')+'</span>'+(r.solo?'':'<span data-net>'+linkText(s)+'</span>')+'</div>'+
    (r.solo?(s.manualSpectate?button('emotes',I('cast',19)+'好友观战与通话','button full live-practice'):''):phoneKey(s))+bladeTools(g,r.solo||r.host===r.seat)+'<div class="menuactions">'+button('how',I('help',19)+'玩法','button')+(g.id==='sand'?'':button('settings',I('settings',19)+'设置','button'))+button('quit',I('leave',19)+'退出','button')+'</div>'+submit('close','继续游戏');break;
 case 'emotes':title='快捷语';body='<div class="chatgrid">'+emotions.map((a,i)=>button('say/'+i,a,'button')).join('')+'</div>';break;
 case 'resume':title='回到上次的房间';body='<p class="muted">房间码 '+E(s.code)+'</p>'+submit('resume','重新连接')+button('escape','放弃重连','button full');break;
 case 'error':title='本局已中断';body='<p>画面加载失败，请重新进入。</p>'+submit('returnLobby',r&&!r.solo&&s.returnLobby?'回到房间':'退出游戏');break;
 case 'end':{
   const outcome=r.outcome;if(!outcome)return '';
   const own=r.seat,won=outcome.winner==='both'||own===outcome.winner,score=outcome.score||[0,0];
   title=r.solo?'练习结束':g.coop?(won?'携手通关':'一起走过这一程'):'并肩驰骋';
   const prize=s.prize,ready=r.players[own]?.ready,peer=r.players[1-own]?.ready;
   const resume=r.solo?practiceSlot(g):r.restore;
   const replay=resume?(won?'继续旅程':'重试本关'):'再来一局';
   const wait=r.solo?'':ready?'正在等伙伴确认':peer?'伙伴想再玩一局':'';
   const grid=g.id==='drift'&&outcome.order?.length===4&&outcome.times?.length===4;
   const stats=g.id==='drift'&&outcome.highlights?.[own];
   if(grid)title='四车竞速 · 第 '+(outcome.winner==='draw'&&outcome.order[1]===own?1:outcome.order.indexOf(own)+1)+' 名';
   body='<div class="resultmark victory">'+I(r.solo?'star':'heart',38)+'</div><p class="verdict">'+E(outcome.text)+'</p>'+
    (stats?'<p class="race-recap">穿门 '+E(stats.gates)+' 次　·　星驰 '+E(stats.stars)+' 次　·　漂移加速 '+E(stats.perfect)+' 次</p>':'')+
    (grid?racingScores(r,outcome):'<div class="score">'+r.players.map((p,j)=>'<div>'+portrait(p?.avatar||0,39)+'<span>'+E(j===own?'我':p?.name||'搭档')+'</span><b>'+E(score[j]??'')+'</b></div>').join('')+'</div>')+
    (prize?prizeText(prize):'')+
    (s.nextRoom?submit('table',s.nextRoom.players.every(Boolean)?'回到房间':'伙伴已离开 · 回到房间'):
    (wait?'<div class="center muted">'+wait+'</div>':'')+'<div class="rowacts">'+button(r.solo?'leave':'chooseNew',r.solo?'回到大厅':'换款游戏','button')+button('again',ready&&!r.solo?'取消准备':replay,'button primary')+'</div>')+
    (r.solo?'':calling?(s.nextRoom?'':button('returnLobby','回到房间','link full')):button('leave','退出房间','link full'));
   cls='result';break
 }
 }
 if(s.page==='play'&&g.id==='sand'&&['menu','how','leave','error'].includes(kind)){
   cls='sand-panel sand-'+kind;
   if(kind==='how')title='玩法说明';
   if(kind==='menu')title=r.solo?'游戏暂停':'游戏菜单';
 }
 return '<div id="scrim" class="'+(wide?'widepanel':'')+'"><section role="dialog" class="sheet '+cls+'"><div class="rowtitle"><h2>'+title+'</h2>'+(kind==='end'||kind==='error'?'':actionIcon('close','x','关闭',20))+'</div>'+body+'</section></div>'
}
