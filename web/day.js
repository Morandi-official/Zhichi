import {deviceAuth} from './profile-store.js';
import {esc as E,icon as I,key} from './platform.js';
import {portrait} from './friends.js';
import {outputLevel} from './calls/volume.js';
import {dayNative} from './profile-store.js';
import {bindDayHold} from './day-voice.js';
import {dayStore} from './day-store.js';
import {moods,face,mountDecor,mountCalendar,decorHTML} from './day-mood.js';

const base=typeof __PLAY_HOST__!=='undefined'?__PLAY_HOST__:'ws://127.0.0.1:4316/v1/play';
const endpoint=base.replace(/^ws/,'http').replace(/play$/,'day/feed');
const pad=i=>String(i).padStart(2,'0');
const localDate=t=>{const d=new Date(t);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const when=t=>{
 const d=new Date(t),y=new Date();y.setDate(y.getDate()-1);
 const a=localDate(t),b=localDate(Date.now());
 return (a===b?'今天':a===localDate(y)?'昨天':(a.slice(0,4)===b.slice(0,4)?'':d.getFullYear()+'年')+(d.getMonth()+1)+'月'+d.getDate()+'日')+' '+pad(d.getHours())+':'+pad(d.getMinutes())
};
const paths={
 photo:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm3 4a1.5 1.5 0 1 0 .01 0M3 17l5-5 3 3 5-6 5 6',
 panes:'M3 4h18M3 12h18M3 20h18M7 2v4m9 4v4M9 18v4',
 brush:'M9 14l9-11q2-2 3 1l-8 12M9 14q-4 0-4 4l-2 3q10 1 10-5Z',
 play:'M7 4v16l13-8Z',pause:'M8 5v14m8-14v14',
 stop:'M5 5h14v14H5Z',wave:'M3 10v4m4-9v14m5-16v18m5-14v10m4-7v4',
 smile:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 10v.7m6-.7v.7m-6 4q3 3 6 0',
 paper:'M3 12 21 3l-6 18-4-7-8-2Zm8 2L21 3',
 reply:'M20.8 11.1c0 4.5-3.7 7.7-8.7 7.7H10l-5.5 2.4 1.2-4.4A7.3 7.3 0 0 1 3 11.1C3 6.7 6.7 3.5 12 3.5s8.8 3.1 8.8 7.6Z',
 more:'M5 12h.01M12 12h.01M19 12h.01'
};
const icon=(k,n=20)=>paths[k]?'<svg width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(k==='more'?4:1.8)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>':I(k,n);
const btn=(k,html,cls='',extra='')=>'<button type="button" data-day="'+k+'" class="'+cls+'" '+extra+'>'+html+'</button>';
const round=(k,i,name,cls='')=>btn(k,icon(i),'dy-icon '+cls,'aria-label="'+name+'"');
const code=id=>/^[a-f0-9]{32}$/.test(id);
const photoLimit=9;
const shareTime=t=>pad(new Date(t).getHours())+':'+pad(new Date(t).getMinutes());


// Artwork belongs to this installation. Keep full-size photos out of WebView's
// shared 5 MiB localStorage quota, where game saves and profiles also live.
function decoration(owner,value){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('zhichi_day_art',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('walls');
  req.onerror=()=>reject(Error('背景存储不可用'));
  req.onsuccess=()=>{
   const db=req.result;
   const tx=db.transaction('walls',value?'readwrite':'readonly');
   const table=tx.objectStore('walls');
   const read=value?table.put(value,owner):table.get(owner);
   tx.oncomplete=()=>{db.close();resolve(value||read.result)};
   tx.onabort=()=>{db.close();reject(Error('未能保存装饰，请检查存储空间'))}
  }
 })
}
export function mountDay(root,self,notice,buzz,reading=false){
 // The mirrored feed opens with the viewer's own identity. Do not touch
 // their journal outbox, invoke widget operations or install edit handlers.
 const d=dayStore(self,changed,notice,reading?{storage:{getItem:()=>null,setItem(){}},moments:invalidate}:{native:dayNative,moments:invalidate});
 root.innerHTML='<section class="mo-scene"><div class="mo-wall"></div><header id="mo-head"></header><div id="mo-scroll"><div class="mo-center"><div class="mo-side"><div id="mo-compose"></div><div id="mo-side-month"></div></div><div id="mo-feed" role="region" aria-label="日常动态"></div></div></div><div class="mo-front" aria-hidden="true"></div></section><div id="day-layer" hidden></div>';
 const $=q=>root.querySelector(q),find=id=>$('#'+id),layer=find('day-layer'),feed=find('mo-feed'),scroll=find('mo-scroll');
 const who=mine=>mine?self:d.peer||{name:'伙伴',avatar:0};
 let alive=true,mode='',pair=d.pair,ready=false,posts=[],more=false,selected='',month='',decor,rec=null,draft=null,checking=false;
 let generation=0,loadTicket=0,calTicket=0,posting=false,refreshTimer,playing,commenting='',commentLock=false;
 const expanded=new Set(),threads=new Set(),replyDrafts=new Map();
 let loading=false;
 const media=new Map(),waiting=new Map(),requests=new Set();
 async function ask(op,args={},scope=pair,ctrl=new AbortController()){
  if(!alive||pair!==scope)throw Error('绑定关系已改变，请重新打开');
  const end=setTimeout(()=>ctrl.abort(),op==='upload'?60000:30000);
  const era=generation;requests.add(ctrl);
  try{
   const res=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...deviceAuth(),key:self.key,pair:scope,op,...args}),signal:ctrl.signal});
   const result=await res.json();
   if(!alive||era!==generation)throw Error('已离开这次分享');
   if(result.error)throw Error(result.error);
   if(!res.ok)throw Error('同步暂不可用');
   return result
  }catch(e){
   if(e instanceof TypeError||ctrl.signal.aborted||e instanceof SyntaxError)throw Error('连接不上日常，请稍后重试');
   throw e
  }finally{requests.delete(ctrl);clearTimeout(end)}
 }
 function fail(e){if(alive)notice(e?.message||'请稍后重试')}
 function off(){
  clearTimeout(refreshTimer);generation++;loadTicket++;calTicket++;
  for(const c of requests)c.abort();
  detachGallery();
  for(const id of media.keys())dropMedia(id);
  waiting.clear();silence();
 }
 function silence(){
  if(!playing)return;
  const {player,btn:button}=playing;playing=null;
  player.ontimeupdate=player.onended=player.onerror=null;
  player.pause();player.removeAttribute('src');player.load?.();
  soundState(button,false);
  if(alive&&checking&&!commenting){checking=false;invalidate()}
 }
 function head(){
  scroll.dataset.dayFilter=selected;
  const partner=pair?portrait(d.peer?.avatar??0,24)+'<b>'+E(d.peer?.name||'伙伴')+'</b>':I('people',17)+'绑定伙伴';
  find('mo-head').innerHTML='<div class="mo-bar"><h1>Day to Day</h1>'+btn('pair',partner,'dy-pill')+
   round('calendar','calendar','心情日历')+round('settings','more','装饰、提醒与过往日记')+'</div>';
  const today=new Date();
  const tag=selected?selected.replace(/-/g,' / '):(today.getMonth()+1)+'月'+today.getDate()+'日 · 星期'+'日一二三四五六'[today.getDay()];
  const caption=selected?'这一天':pair?'我们的日常':'我的日常';
  find('mo-compose').innerHTML='<div class="mo-hero"><div><small>'+tag+'</small><h2>'+caption+'</h2></div>'+
   (selected?btn('all','全部动态','mo-button'):btn('compose',I('plus',18)+' 发动态','mo-button'))+'</div>'+
   (!selected?btn('compose',portrait(self.avatar,36)+'<span>'+(draft?'继续编辑草稿':'记录这一刻…')+'</span>'+icon('photo',21)+icon('wave',21),'mo-quick'):'')+
   (d.status!=='online'?btn('retry',d.status==='connecting'?'正在连接…':'已离线 · 轻点重试','dy-sync'):'')
 }
 function modal(name,title,body,cls=''){
  if(mode==='glass')endPreview();
  root.classList.toggle('mo-month-open',name==='calendar');
  layer.classList.toggle('editing-art',name==='decorate');
  mode=name;root.classList.add('dy-open');layer.hidden=false;
  layer.innerHTML='<section role="dialog" aria-modal="true" aria-label="'+E(title)+'" class="dy-panel '+cls+'"><div class="dy-title"><h2>'+E(title)+'</h2>'+round('close','x','关闭')+'</div>'+body+'</section>';
  layer.firstChild.scrollTop=0
 }
 function close(force=false){
  if(posting&&!force)return;
  hold?.destroy();hold=null;cancelCapture();
  if(mode==='compose'){
   if(draft&&!draft.text.trim()&&!draft.images.length&&!draft.audio&&draft.mood==null)draft=null;
   silence();head()
  }
  if(mode==='glass')endPreview();
  layer.classList.remove('editing-art');
  mode='';layer.hidden=true;layer.innerHTML='';root.classList.remove('dy-open','mo-month-open')
 }
 function changed(){
  if(!alive)return;
  if(pair!==d.pair){
   checking=false;loading=false;expanded.clear();threads.clear();replyDrafts.clear();off();pair=d.pair;posts=[];selected='';commenting='';posting=false;
   if(draft&&draft.scope!==pair){draft=null;notice('伙伴已变更，未发布的草稿不会转发')}
   close(true);ready=false;sideMonth='';sideCalendar();feed.innerHTML='';
   notice(pair?'已与 '+(d.peer?.name||'伙伴')+' 绑定':'已解除绑定')
  }
  head();
  if(mode==='pair')pairPanel();
  if(d.status==='online'&&!ready&&(!reading||pair)){ready=true;load();sideCalendar(true)}
  if(d.status!=='online')ready=false
 }
 function invalidate(){
  clearTimeout(refreshTimer);
  refreshTimer=setTimeout(()=>{
   if(!alive||!ready)return;
   if(mode==='calendar')calendar();
   sideCalendar(true);
   if(commenting||playing){checking=true;return}
   load(false,true)
  },320)
 }
 function mirror(){
  if(reading||!dayNative||selected)return;
  dayNative('posts',{owner:self.key,pair,posts:posts.slice(0,15).map(p=>({id:p.id,mine:p.mine,at:p.at,
    text:p.text.slice(0,160),mood:p.mood,media:p.media.map(m=>({mime:m.mime,duration:m.duration}))}))})
 }
 async function load(next=false,quiet=false){
  if(next&&(loading||!more||!posts.length))return;
  const ticket=++loadTicket;
  loading=true;
  const query=selected?{date:selected,offset:-new Date(selected+'T12:00:00').getTimezoneOffset()}:{};
  if(next&&posts.length)query.before=posts.at(-1).id;
  try{
   const wanted=next?1:Math.max(1,Math.ceil(posts.length/12)),fresh=[];
   let r;
   for(let page=0;page<wanted;page++){
    r=await ask('list',query);
    if(ticket!==loadTicket||!alive||pair!==r.pair)return;
    fresh.push(...r.posts);
    if(!r.more||!r.posts.length)break;
    query.before=fresh.at(-1).id
   }
   if(quiet&&(playing||commenting)){checking=true;return}
   const anchor=!next&&scroll.scrollTop>100?[...feed.querySelectorAll('article')].find(a=>a.getBoundingClientRect().bottom>scroll.getBoundingClientRect().top):null;
   const y=anchor?.getBoundingClientRect().top;
   const count=posts.length,ids=new Set(posts.map(p=>p.id));
   posts=next?posts.concat(fresh.filter(p=>!ids.has(p.id))):fresh;
   more=r.more&&fresh.length>0&&(!next||posts.length>count);
   if(commenting&&!posts.some(p=>p.id===commenting))commenting='';
   const visible=new Set(posts.flatMap(p=>p.media.map(m=>m.id)));
   for(const id of media.keys())if(!visible.has(id))dropMedia(id);
   if(mode==='zoom'&&!posts.some(p=>p.id===find('mo-view')?.dataset.post))close();
   mirror();paint(next?count:0);
   if(anchor){
    const n=feed.querySelector('[data-post="'+anchor.dataset.post+'"]');
    if(n)scroll.scrollTop+=n.getBoundingClientRect().top-y
   }
  }catch(e){
   if(!alive||ticket!==loadTicket)return;
   if(!posts.length)feed.innerHTML=btn('retry','未连上日常 · 重试','dy-more');
   if(!quiet)fail(e)
  }finally{if(ticket===loadTicket)loading=false}
 }
 // Keep the manual next-page button for retries and for users reading a voice note.
 const pager=new IntersectionObserver(rows=>{
  if(!ready||!alive||mode||loading||commenting||playing||!more)return;
  if(rows.some(r=>r.isIntersecting&&r.target.isConnected))load(true)
 },{root:scroll,rootMargin:'0px 0px 140px'});
 // Keep only nearby images attached. A long scroll must not pin every
 // decoded photo or leave an unbounded queue ahead of an explicit tap.
 const nearby=new Map(),failed=new WeakSet(),readingMedia=new Map();
 let mediaBytes=0,downloading=0;
 const waitingSlots=[];
 function dropMedia(id){
  const cached=media.get(id);
  if(!cached)return;
  media.delete(id);mediaBytes-=cached.bytes;URL.revokeObjectURL(cached.url)
 }
 function touchMedia(id){
  const cached=media.get(id);
  media.delete(id);media.set(id,cached);
  return cached.url
 }
 function inUse(id){
  return nearby.has(id)||playing?.btn.dataset.id===id||mode==='zoom'&&find('mo-view')?.dataset.asset===id
 }
 function trimMedia(){
  for(const id of media.keys()){
   if(media.size<=32&&mediaBytes<=24*1024*1024)break;
   // Never evict the open image or voice note, even on a large tablet.
   if(!inUse(id))dropMedia(id)
  }
 }
 function detachGallery(){
  pager.disconnect();watcher.disconnect();nearby.clear()
 }
 function scheduleMedia(previous){
  pager.disconnect();
  const tail=feed.querySelector('[data-day=more]');if(tail)pager.observe(tail);
  let card=previous?previous.nextElementSibling:feed.firstElementChild;
  for(;card;card=card.nextElementSibling){
   for(const img of card.querySelectorAll('img[data-asset]'))watcher.observe(img)
  }
 }
 function previews(){
  if(!alive)return;
  for(const [id,img] of nearby){
   if(!img.isConnected||img.hasAttribute('src')||waiting.has(id))continue;
   if(media.has(id)){
    if(failed.delete(img))img.alt='照片 '+(+img.parentElement.dataset.i+1);
    img.src=touchMedia(id)
   }
   // Reserve one of the existing three slots for play / open image.
   else if(downloading<2&&!failed.has(img))resource(id).catch(()=>{})
  }
  trimMedia()
 }
 const watcher=new IntersectionObserver(changes=>{
  if(!alive)return;
  for(const {isIntersecting,target} of changes){
   const id=target.dataset.asset;
   if(isIntersecting&&target.isConnected){
    nearby.set(id,target)
   }else if(nearby.get(id)===target){
    nearby.delete(id);failed.delete(target);target.removeAttribute('src')
   }
  }
  // The margin already gives a fast scroll a little headroom. Do not
  // transfer the rest of an abandoned gallery while the next one waits.
  for(const [id,ctrl] of readingMedia)if(!inUse(id))ctrl.abort();
  previews()
 },{root:scroll,rootMargin:'150px'});
 async function download(id){
  const era=generation,ctrl=new AbortController();
  if(downloading>=3)await new Promise(res=>waitingSlots.push(res));
  else downloading++;
  try{
   if(era!==generation||!alive)throw Error('已离开这次分享');
   if(!inUse(id))throw Error('已切换附件');
   readingMedia.set(id,ctrl);
   const {data,mime}=await ask('media',{id},pair,ctrl);
   if(era!==generation||!alive||!posts.some(p=>p.media.some(m=>m.id===id)))throw Error('附件已不可用');
   if(!['image/jpeg','audio/mp4'].includes(mime))throw Error('附件格式不可用');
   let bytes;
   if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(data);
   else{
    const raw=atob(data);
    bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
   }
   const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
   media.set(id,{url,bytes:bytes.length});mediaBytes+=bytes.length;
   return url
  }finally{
   if(readingMedia.get(id)===ctrl)readingMedia.delete(id);
   if(waitingSlots.length)waitingSlots.shift()();else downloading--
  }
 }
 function resource(id){
  if(!code(id))return Promise.reject(Error('附件不可用'));
  if(media.has(id))return Promise.resolve(touchMedia(id));
  if(waiting.has(id))return waiting.get(id);
  const task=download(id).catch(e=>{
   const img=nearby.get(id);
   if(waiting.get(id)===task&&img){failed.add(img);img.alt='轻点重试'}
   throw e
  }).finally(()=>{
   if(waiting.get(id)===task)waiting.delete(id);
   previews()
  });
  waiting.set(id,task);return task
 }
 function audioButton(asset,local=false){
  const seconds=Math.max(1,Math.ceil(asset.duration||1));
  return btn(local?'hear':'listen','<span class="mo-playicon">'+icon('play',16)+'</span><span class="mo-track" aria-hidden="true"></span><span>'+seconds+'″</span>',
   'mo-sound','aria-pressed="false" aria-label="播放 '+seconds+' 秒语音" data-seconds="'+seconds+'" data-id="'+E(asset.id||'')+'"')
 }
 function soundState(button,on){
  button.querySelector('.mo-playicon').innerHTML=icon(on?'stop':'play',16);
  button.setAttribute('aria-pressed',String(on));
  button.setAttribute('aria-label',(on?'停止':'播放')+' '+button.dataset.seconds+' 秒语音');
  button.style.setProperty('--played','0%')
 }
 function thread(p){
  const count=p.comments.length;
  if(!count)return '';
  const all=threads.has(p.id),extra=count-2;
  const items=all?p.comments:p.comments.slice(-2);
  return '<div class="mo-comments">'+(extra>0?btn('thread',all?'收起评论':'查看全部 '+count+' 条评论','mo-expand','aria-expanded="'+all+'"'):'')+
   items.map(c=>'<div class="mo-reply">'+portrait(who(c.mine).avatar,26)+'<div><div class="mo-meta"><b>'+E(who(c.mine).name)+'</b>'+
    '<time>'+when(c.at)+'</time>'+(c.mine?btn('uncomment',icon('x',14),'','aria-label="删除评论" data-id="'+c.id+'"'):'')+
    '</div><p>'+E(c.text)+'</p></div></div>').join('')+'</div>'
 }
 function bodyText(p){
  if(!p.text)return '';
  const long=p.text.length>260||p.text.split('\n').length>7;
  const open=expanded.has(p.id);
  const text=long&&!open?Array.from(p.text.split('\n',7).join('\n')).slice(0,240).join('').trimEnd()+'…':p.text;
  return '<p class="mo-text">'+E(text)+'</p>'+(long?btn('expand',open?'收起正文':'显示更多','mo-expand','aria-expanded="'+open+'"'):'')
 }
 function gallery(photos){
  if(!photos.length)return '';
  return '<div class="mo-photos count-'+photos.length+'">'+photos.map((a,i)=>btn('zoom',
    '<img alt="照片 '+(i+1)+'" data-asset="'+a.id+'" decoding="async">','','data-i="'+i+'" aria-label="查看照片 '+(i+1)+' / '+photos.length+'"')).join('')+'</div>'
 }
 function replyBox(id){
  return '<div class="dy-input"><input id="mo-reply" placeholder="说点什么…" aria-label="评论" value="'+E(replyDrafts.get(id)||'')+'" maxlength="400" enterkeyhint="send">'+btn('send',icon('paper',19),'dy-add','aria-label="发送评论"')+'</div>'
 }
 // Toggle one inline reply without replacing the rest of the feed.
 function replyTo(button,id=''){
  const old=find('mo-reply');
  if(old){
   old.closest('article').querySelector('[data-day=comment]').setAttribute('aria-expanded','false');
   old.closest('.dy-input').remove()
  }
  commenting=id;
  if(id){
   button.setAttribute('aria-expanded','true');
   button.closest('.mo-body').insertAdjacentHTML('beforeend',replyBox(id));
   const input=find('mo-reply');input.focus();input.scrollIntoView({block:'center'})
  }else if(checking&&!playing){checking=false;invalidate()}
 }
 function paint(appendFrom=0){
  if(!appendFrom){silence();detachGallery()}
  const focused=$('#mo-reply')===document.activeElement;
  const cards=posts.slice(appendFrom).map(p=>{
   const author=who(p.mine);
   const photos=p.media.filter(m=>m.mime==='image/jpeg'),voice=p.media.find(m=>m.mime==='audio/mp4');
   const mood=moods[p.mood]?'<span class="mo-face" role="img" aria-label="心情 · '+E(moods[p.mood])+'">'+face(p.mood,p.mine,25)+'</span>':'';
   const authorLink='<div class="mo-person"><strong>'+E(author.name)+'</strong>'+mood+
    '<time>'+when(p.at)+'</time>'+(p.shared?'':'<small>仅自己</small>')+
    (p.mine?btn('erase',icon('more',17),'mo-delete','aria-label="删除动态"'):'')+'</div>';
   const input=p.id===commenting?replyBox(p.id):'';
   return '<article class="mo-card" data-post="'+p.id+'" data-owner="'+(p.mine?'mine':'peer')+'">'+portrait(author.avatar,42)+'<div class="mo-body">'+authorLink+
    '<div class="mo-copy">'+bodyText(p)+'</div>'+gallery(photos)+(voice?audioButton(voice):'')+
    '<div class="mo-actions">'+btn('comment',icon('reply',18)+(p.comments.length||'评论'),'mo-comment','aria-label="评论动态" aria-expanded="'+(p.id===commenting)+'"')+'</div>'+
    '<div class="mo-thread">'+thread(p)+'</div>'+input+'</div></article>'
  }).join('');
  const tail=more?btn('more','更早的动态','dy-more'):'';
  if(appendFrom){
   feed.querySelector('[data-day=more]')?.remove();
   const previous=feed.lastElementChild;
   feed.insertAdjacentHTML('beforeend',cards+tail);
   scheduleMedia(previous);return
  }
  feed.innerHTML=(cards||(selected?'<div class="mo-blank">这一天还没有动态</div>':
    '<section class="mo-empty"><div>'+face(0,true,55)+face(8,false,55)+'</div><h3>把喜欢的瞬间留在这里</h3><p>'+(pair?'发给 '+E(who(false).name)+' 一张照片，或者说句话。':'未绑定时，发出的动态仅自己可见。')+'</p>'+
    (pair?'':btn('pair',I('people',18)+' 绑定伙伴','dy-quiet'))+'</section>'))+
    tail;
  scheduleMedia();
  if(focused&&$('#mo-reply'))$('#mo-reply').focus()
 }
 async function listen(el,source){
  const old=playing;silence();if(old?.btn===el)return;
  const player=new Audio();player.volume=outputLevel("game");
  playing={btn:el,player};
  soundState(el,true);
  player.ontimeupdate=()=>{
   if(playing?.player===player&&player.duration>0)el.style.setProperty('--played',Math.min(100,100*player.currentTime/player.duration)+'%')
  };
  player.onended=()=>{if(playing?.player===player)silence()};
  player.onerror=()=>{if(playing?.player===player){silence();notice('无法播放这段录音，请重试')}};
  try{
   const url=source||await resource(el.dataset.id);
   if(playing?.player!==player)return;
   player.src=url;await player.play()
  }catch(e){if(playing?.player===player){silence();notice('录音暂时无法播放')}}
 }
 async function zoom(post,i){
  const photos=post.media.filter(m=>m.mime==='image/jpeg');
  const ticket=++calTicket;
  modal('zoom',(i+1)+' / '+photos.length,'<div id="mo-view">正在加载照片…</div>'+
   (photos.length>1?'<div class="mo-viewbar">'+btn('prevImg','上一张')+btn('nextImg','下一张')+'</div>':''),'mo-lightbox');
  const viewer=find('mo-view');viewer.dataset.post=post.id;viewer.dataset.index=i;viewer.dataset.asset=photos[i].id;
  try{
   const url=await resource(photos[i].id);
   if(mode==='zoom'&&ticket===calTicket)viewer.innerHTML=btn('close','<img alt="查看照片" src="'+url+'">')
  }catch(e){if(ticket===calTicket&&viewer.isConnected){viewer.textContent='暂时无法打开这张照片';fail(e)}}
 }
 let hold;
 function resetCapture(){
  const r=rec;
  rec=null;clearInterval(r.timer);clearTimeout(r.guard);
  if(r.op==='record')hold?.clear();
  recording()
 }
 function cancelCapture(){
  if(!rec)return;
  const r=rec;
  resetCapture();
  dayNative?.('media',{op:'cancel',id:r.id});
  r.resolve(null)
 }
 function capture(op){
  if(!dayNative){notice('请在智齿安卓应用中使用');return Promise.resolve(null)}
  if(rec||posting)return Promise.resolve(null);
  silence();
  return new Promise(resolve=>{
   const id=key();
   const r=rec={id,op,resolve,chunks:[]};
   if(!dayNative('media',{op,id})){
    cancelCapture();notice(op==='photo'?'相册暂不可用，请重新打开日常':'无法启动录音，请检查麦克风权限');return
   }
   if(op==='record'){
    // Fallback for a dropped WebView event. Android owns the hard 60s cap.
    r.guard=setTimeout(()=>{if(rec===r){cancelCapture();notice('录音已中断，请重试')}},80000);
    recording()
   }
  })
 }
 function recording(){
  const hint=find('mo-record'),b=$('.mo-hold');
  if(!hint||!b)return;
  const r=rec?.op==='record'?rec:null;
  const active=!!r&&!r.ending,cancel=active&&!!r.cancel;
  const label=draft?.audio?'已有语音':!r?'按住说话':r.ending?'处理中…':cancel?'松开取消':'松开结束';
  if(b.dataset.label!==label){
   b.dataset.label=label;b.innerHTML=icon('wave',18)+label
  }
  b.disabled=!!draft?.audio;
  b.classList.toggle('active',active);b.classList.toggle('cancel',cancel);
  b.classList.toggle('busy',!!r?.ending);
  b.setAttribute('aria-pressed',String(active));
  hint.hidden=!active;hint.classList.toggle('cancel',cancel);
  const elapsed=r?.at!=null?Math.min(60,Math.floor((performance.now()-r.at)/1000)):0;
  const msg=!active?'':cancel?'松开取消 · 滑回继续':r.at==null?'正在开启麦克风…':
   (elapsed>=50?'还剩 '+(60-elapsed)+' 秒':pad(elapsed)+'″')+' · 上滑取消';
  if(hint.textContent!==msg)hint.textContent=msg
 }
 function endHold(abort){
  const r=rec;
  if(r?.op!=='record'||r.ending)return;
  if(abort){cancelCapture();return}
  if(r.at==null||performance.now()-r.at<350){
   cancelCapture();notice('说话时间太短，请按住说话');return
  }
  r.ending=true;clearInterval(r.timer);recording();
  if(!dayNative('media',{op:'stop',id:r.id})){
   cancelCapture();notice('录音已中断，请重试')
  }
 }
 function dayEvent({detail:m}){
  if(!alive||!m)return;
  if(m.type==='dayResume'){
   if(d.collect().length&&mode==='archive')archive();
   if(d.status==='online')invalidate();else d.retry();
   permissions()
  }
  if(m.type==='daySettings')permissions();
  if(m.type==='dayHelp')notice('请从系统设置或桌面小组件列表操作');
  if(!rec||rec.id!==m.id||m.type!=='dayMedia')return;
  const r=rec;
  if(m.state==='chunk'){r.chunks.push(m.data);return}
  if(m.state==='recording'){
   if(r.op!=='record'||r.ending||r.at!=null)return;
   r.at=performance.now();recording();buzz(12);r.timer=setInterval(recording,250);return
  }
  if(m.state==='processing'){
   if(r.op!=='record')return;
   if(r.cancel)return cancelCapture();
   r.ending=true;clearInterval(r.timer);hold?.clear();recording();return
  }
  if(!['result','error','cancel'].includes(m.state))return;
  resetCapture();
  if(m.state==='error')notice(m.text||'录入失败，请重试');
  r.resolve(m.state!=='result'||r.cancel?null:{mime:m.mime,data:r.chunks.join(''),duration:m.duration||0})
 }
 function compose(){
  silence();
  if(!draft)draft={text:'',mood:null,scope:pair,images:[],audio:null,nonce:key()};
  modal('compose','发动态','<textarea id="mo-write" maxlength="2000" rows="4" placeholder="此刻想分享什么？" aria-label="动态文字">'+E(draft.text)+'</textarea>'+
   '<div id="mo-picks"></div><div class="mo-toolbar"><div id="mo-record" role="status" hidden></div>'+btn('photo',icon('photo',18)+'照片')+
   btn('record',icon('wave',18)+'按住说话','mo-hold','aria-describedby="mo-record"')+'</div><h3>此刻心情 <small>选填</small></h3><div class="mo-moods">'+moods.map((m,i)=>btn('mood',face(i,true,39)+'<span>'+E(m)+'</span>','','data-i="'+i+'" aria-pressed="'+(draft.mood===i)+'"')).join('')+
   '</div><div class="mo-recipient">'+(pair?portrait(who(false).avatar,24)+' 分享给 '+E(who(false).name):'仅自己可见 · 存于云端')+'</div>'+
   btn('publish','发布','dy-primary')+btn('discard','清空草稿','dy-danger'),'mo-editor');
  find('mo-write').oninput=e=>{draft.text=e.target.value};
  hold=bindDayHold($('.mo-hold'),{
   start(){
    if(rec||posting||!draft||draft.audio)return false;
    add('record').catch(fail);
    return rec?.op==='record'
   },
   preview(cancel){if(rec?.op==='record'){rec.cancel=cancel;recording();buzz(8)}},
   end:endHold
  });
  picks()
 }
 const local=m=>'data:'+m.mime+';base64,'+m.data;
 function picks(){
  const el=find('mo-picks');if(!el||!draft)return;
  const a=draft.audio;
  el.innerHTML='<div class="mo-thumbs">'+draft.images.map((p,i)=>'<div><img src="'+local(p)+'" alt="照片 '+(i+1)+'">'+
   btn('dropPhoto',I('x',15),'','aria-label="移除照片" data-i="'+i+'"')+'</div>').join('')+'</div>'+
   (a?'<div class="mo-audio">'+audioButton(a,true)+round('dropVoice','x','删除录音')+'</div>':'')
  recording()
 }
 async function add(op){
  if(rec||posting||!draft)return;
  const t=draft;
  if(op==='photo'&&t.images.length>=photoLimit)return notice('一条动态最多 9 张图片');
  if(op==='record'&&t.audio)return;
  const result=await capture(op);
  if(!result||!alive||mode!=='compose'||t!==draft)return;
  if(op==='photo')t.images.push(result);
  else t.audio=result;
  picks()
 }
 async function publish(el){
  if(posting||!draft)return;
  if(rec)return notice('请先完成录入');
  const t=draft,files=t.images.concat(t.audio?[t.audio]:[]);
  if(!files.length&&!t.text.trim()&&t.mood==null)return notice('写点什么、添加照片或录音，也可以只选心情');
  if(!ready){d.retry();return notice('等待联网后再发布，草稿已保留')}
  posting=true;layer.firstChild.inert=true;
  try{
   const ids=[];
   for(const f of files){
    el.textContent='上传中 '+(ids.length+1)+' / '+files.length;
    if(!f.remote||Date.now()-f.uploaded>90*60000){
     const {id}=await ask('upload',{mime:f.mime,duration:f.duration,data:f.data},t.scope);
     f.remote=id;f.uploaded=Date.now()
    }
    ids.push(f.remote)
   }
   el.textContent='正在发布…';
   // Never acknowledge an edited draft with the id of a previous, lost response.
   const body={text:t.text.trim(),mood:t.mood,media:ids};
   const attempt=JSON.stringify(body);
   if(t.attempt&&t.attempt!==attempt){
    t.nonce=key();
    for(const f of files)delete f.remote;
    t.attempt=null;
    throw Error('上次发送未确认。请先查看动态，修改已保留，再发将创建新动态')
   }
   t.attempt=attempt;
   await ask('publish',{nonce:t.nonce,...body},t.scope);
   if(!alive||t!==draft)return;
   draft=null;posting=false;close();selected='';scroll.scrollTop=0;head();sideCalendar(true);buzz(10);notice('已发布');await load()
  }catch(e){fail(e)}
  finally{if(t===draft){posting=false;if(el.isConnected){layer.firstChild.inert=false;el.textContent='发布'}}}
 }
 function pairPanel(){
  const value=find('day-join')?.value||'';
  const focused=document.activeElement===find('day-join');
  const offline=d.status!=='online',disabled=d.busy||offline?'disabled':'';
  const tip=offline?btn('retry',d.status==='connecting'?'正在连接…':'网络未连接，点此重试','dy-quiet'):'';
  if(d.pair){
   modal('pair','我的日常伙伴','<div class="dy-duet">'+portrait(self.avatar,57)+I('heart',21,true)+portrait(d.peer?.avatar??0,57)+'</div>'+
    '<h3 class="dy-center">'+E(d.peer?.name||'已绑定')+'</h3><p class="dy-help">新动态只有你们两人能看到。解除绑定后，各自保留自己的动态，旧评论会被清除。</p>'+tip+
    btn('unlink','解除绑定','dy-danger',disabled));
  }else{
   const code=d.code?'<div class="dy-ticket"><strong id="day-code">'+d.code.slice(0,4)+' '+d.code.slice(4)+'</strong><span>一次有效 · '+shareTime(d.expires)+' 前使用</span>'+
    '<div>'+btn('copy',I('copy',16)+' 复制邀请码','dy-quiet')+btn('cancelInvite','撤销','dy-quiet',disabled)+'</div></div>':
    btn('invite',I('plus',18)+' 生成邀请码','dy-primary',disabled);
   modal('pair','绑定日常伙伴','<p class="dy-help">把邀请码发给一个人，对方输入后即绑定。彼此分享的动态会同步到同一条时间线。已有动态保持私密。</p>'+code+tip+
    '<div class="dy-alt">或输入对方的邀请码</div><div class="dy-input"><input id="day-join" autocomplete="off" inputmode="numeric" maxlength="12" placeholder="8 位邀请码" value="'+E(value)+'">'+btn('join','绑定','dy-add',disabled)+'</div>');
   if(focused)find('day-join')?.focus()
  }
 }
 function permissions(){
  const box=find('day-permission');if(!box)return;
  const cfg=dayNative('settings');
  box.innerHTML=(!cfg.granted?btn('notifications','允许通知 '+I('right',15),'dy-quiet'):'')+
   (!cfg.exact?btn('exact','允许准时提醒 '+I('right',15),'dy-quiet'):'')+
   (!cfg.granted||!cfg.exact?'<div class="dy-dictate">'+(!cfg.granted?'通知未开启。':'')+(!cfg.exact?'没有精确闹钟权限，系统可能推迟提醒。':'')+'</div>':'')
 }
 function reminders(){
  const cfg=dayNative('settings');
  if(!cfg)return notice('提醒设置暂不可用');
  const clock=(key,title,i)=>'<div class="dy-setting">'+face(i,true,24)+'<label for="day-'+key+'">'+title+'</label><input id="day-'+key+'" type="time" value="'+E(cfg[key])+'">'+btn('clear'+key,I('x',15),'dy-clear','aria-label="关闭'+title+'"')+'</div>';
  const opts=[-1,0,5,10,15,30].map(v=>'<option value="'+v+'" '+(cfg.lead===v?'selected':'')+'>'+(v<0?'关闭':v===0?'准时':'提前 '+v+' 分钟')+'</option>').join('');
  const hours=clock('morning','早间提醒',0)+clock('evening','晚间提醒',3)+ (d.rows().some(r=>r.mine&&r.entry.items.length)?'<div class="dy-setting">'+I('time',21)+'<label for="day-lead">旧待办</label><select id="day-lead">'+opts+'</select></div>':'<input type="hidden" id="day-lead" value="-1">');
  const pin=cfg.pin?btn('pin',I('plus',16)+' 添加到桌面','dy-quiet'):'<p class="dy-help">长按桌面空白处，在小组件中选择「智齿组合 · 日常」。</p>';
  modal('reminders','提醒与桌面','<div class="dy-settings">'+hours+'</div>'+
   '<div class="dy-dictate">留空关闭早晚提醒。旧待办仅提醒自己，完成即取消。</div><div id="day-permission"></div>'+
   '<section class="dy-widget-info"><h3>我们的日常</h3><p>桌面会显示自己的记录（含仅自己可见的内容）和伙伴的分享。轻点心情即可发动态。</p>'+
   '<div class="dy-mini" aria-hidden="true">'+moods.slice(0,7).map((v,i)=>face(i,true,28)).join('')+'</div>'+pin+'</section>'+
   btn('saveReminders','保存提醒','dy-primary'));
  permissions()
 }
 function archive(){
  modal('archive','过往日记',d.rows().map(({mine,entry:e,shared})=>'<section class="mo-old" data-date="'+e.date+'"><h3>'+e.date+' · '+E(who(mine).name)+'</h3>'+
    '<p>'+E(e.note)+'</p>'+e.items.map((v,i)=>mine&&e.date>=localDate(Date.now()-86400000)?btn('tick',(v.done?'☑ ':'☐ ')+E(v.time+' '+v.text),'dy-quiet','data-i="'+i+'"'):'<p>'+(v.done?'☑ ':'☐ ')+E(v.time+' '+v.text)+'</p>').join('')+
    e.after.map(a=>'<p>'+E(a.text)+'</p>').join('')+(mine&&shared?btn('unshare','撤回分享','dy-quiet'):'')+'</section>').join('')||'<p>没有过往日记</p>')
 }
 function settings(){
  modal('settings','我的日常',btn('decorate',icon('brush')+' 背景与贴纸','mo-row')+
    btn('glass',icon('panes')+' 模块透明度','mo-row')+
    (dayNative?btn('reminders',icon('dayBell')+' 提醒与桌面','mo-row'):'')+btn('pair',icon('people')+' 我的伙伴','mo-row')+
    (d.rows().length?btn('archive',icon('calendar')+' 过往日记','mo-row'):'')+
    '<p class="dy-help">动态和评论保存在云端。未绑定时发布的动态仅自己可见。背景与贴纸保存在这台设备上。</p>')
 }
 // Values describe transparency (100 = clear). Keep decorations, the
 // sticker planes, post media and the reader's own preferences independent.
 const surfaces={top:'顶栏',start:'发布',feed:'动态',month:'日历'};
 const defaults={top:26,start:7,feed:9,month:0};
 const glassKey='glass/v1/'+self.key;
 const normalizeGlass=v=>Object.fromEntries(Object.keys(defaults).map(k=>[k,
  Number.isInteger(v?.[k])?Math.max(0,Math.min(100,v[k])):defaults[k]]));
 let glass=normalizeGlass(null),glassBusy=false;
 function paintGlass(values){
  for(const name of Object.keys(surfaces))root.style.setProperty('--mo-'+name+'-a',String((100-values[name])/100))
 }
 const glassReady=decoration(glassKey).then(data=>{
  if(alive){glass=normalizeGlass(data);paintGlass(glass)}
 }).catch(()=>{if(alive)paintGlass(glass)});
 function endPreview(){
  layer.classList.remove('mo-adjust','mo-peeking');
  root.classList.remove('mo-clear');
  paintGlass(glass)
 }
 async function glassEditor(){
  const previous=layer.firstChild;
  await glassReady;
  if(!alive||mode!=='settings'||previous!==layer.firstChild||glassBusy)return;
  let part='all';
  const pending={...glass},names={all:'全部',...surfaces};
  modal('glass','模块透明度','<div class="mo-parts">'+Object.entries(names).map(([k,t])=>
    '<button type="button" data-surface="'+k+'">'+t+'</button>').join('')+'</div>'+
    '<label class="mo-level"><input type="range" min="0" max="100" step="1"><output></output></label>'+
    '<div class="mo-preview"><button type="button" class="dy-quiet" data-reset>恢复默认</button>'+
    '<button type="button" class="dy-pill" data-peek>按住看背景</button>'+
    '<button type="button" class="mo-button" data-save>保存</button></div>','mo-glass');
  layer.classList.add('mo-adjust');
  const panel=layer.firstChild,bar=panel.querySelector('input'),out=panel.querySelector('output');
  function update(){
   for(const b of panel.querySelectorAll('[data-surface]'))b.setAttribute('aria-pressed',String(b.dataset.surface===part));
   const values=Object.values(pending),mixed=part==='all'&&values.some(v=>v!==values[0]);
   bar.value=part==='all'?Math.round(values.reduce((a,b)=>a+b)/values.length):pending[part];
   bar.setAttribute('aria-label',names[part]+'透明度');
   out.value=mixed?'分别设置':bar.value+'%';
   bar.setAttribute('aria-valuetext',out.value);
   paintGlass(pending)
  }
  for(const b of panel.querySelectorAll('[data-surface]'))b.onclick=()=>{part=b.dataset.surface;update()};
  bar.oninput=()=>{
   for(const k in surfaces)if(part==='all'||part===k)pending[k]=+bar.value;
   update()
  };
  panel.querySelector('[data-reset]').onclick=()=>{Object.assign(pending,defaults);update()};
  const peek=panel.querySelector('[data-peek]');
  function preview(on){
   if(mode!=='glass'||layer.firstChild!==panel)return;
   layer.classList.toggle('mo-peeking',on);
   root.classList.toggle('mo-clear',on)
  }
  peek.onpointerdown=e=>{if(e.isPrimary){peek.setPointerCapture(e.pointerId);preview(true)}};
  peek.onlostpointercapture=peek.onpointerup=peek.onpointercancel=peek.onblur=()=>preview(false);
  peek.onkeydown=e=>{if(e.key===' '||e.key==='Enter')preview(true)};
  peek.onkeyup=()=>preview(false);
  panel.querySelector('[data-save]').onclick=async()=>{
   if(glassBusy)return;
   const next={...pending};
   glassBusy=true;
   try{
    await decoration(glassKey,next);
    if(!alive)return;
    glass=next;paintGlass(next);
    if(layer.firstChild===panel)close();
    notice('透明度已保存')
   }catch(e){if(alive)fail(e)}finally{glassBusy=false}
  };
  update()
 }
 function wall(){
  let html=decorHTML(decor);
  $('.mo-wall').innerHTML=html;
  $('.mo-front').innerHTML=decorHTML(decor,'front');
  root.classList.toggle('mo-dressed',!!html);sideCalendar()
 }
 function decorate(){
  modal('decorate','背景与贴纸','<div id="mo-art"></div>','mo-art');
  mountDecor(find('mo-art'),{value:decor,cancel:()=>close(),
   choose:async()=>{const r=await capture('photo');return r?local(r):''},
   save:async v=>{
    try{decor=await decoration(self.key,v);wall();if(mode==='decorate')close();notice('装饰已保存')}
    catch(e){fail(e)}
   }})
 }
 // Keep one scrollable timeline. Only wider screens fetch the compact month.
 let sideMonth='',sideQuery='',sideTicket=0;
 function sideCalendar(refresh=false){
  const target=find('mo-side-month');
  if(!alive)return;
  if(!ready||root.clientWidth<950||!target.getClientRects().length){
   sideTicket++;sideQuery='';target.replaceChildren();return
  }
  const current=sideMonth||localDate(Date.now()).slice(0,7);
  const key=pair+'/'+current+'/'+(d.peer?.name||'');
  if(!refresh&&key===sideQuery)return;
  sideQuery=key;
  const ticket=++sideTicket;
  ask('calendar',{month:current,offset:-new Date(current+'-15T12:00:00').getTimezoneOffset()}).then(info=>{
   if(!alive||ticket!==sideTicket)return;
   mountCalendar(target,{month:current,days:info.days,me:self.name,peer:pair?who(false).name:'',
    change:m=>{sideMonth=m;sideCalendar()},select:date=>show(date)})
  }).catch(()=>{if(ticket===sideTicket){sideQuery='';target.replaceChildren()}})
 }
 async function calendar(){
  const ticket=++calTicket,current=month;
  if(mode!=='calendar')modal('calendar','心情日历','<div id="mo-month"></div>','mo-calendar');
  const target=find('mo-month');
  const draw=days=>mountCalendar(target,{month:current,days,me:self.name,peer:pair?who(false).name:'',
   change:m=>{month=m;calendar()},select:date=>{close();show(date)}});
  draw([]);
  if(!ready)return;
  try{
   const info=await ask('calendar',{month:current,offset:-new Date(current+'-15T12:00:00').getTimezoneOffset()});
   if(ticket===calTicket&&target.isConnected)draw(info.days)
  }catch(e){fail(e)}
 }
 function show(date=''){
  loadTicket++;loading=false;checking=false;silence();detachGallery();selected=date;posts=[];more=false;commenting='';scroll.scrollTop=0;feed.innerHTML='';head();
  if(ready)load();else d.retry()
 }
 async function act(el){
  const k=el.dataset.day,i=+el.dataset.i;
  const pid=el.closest('[data-post]')?.dataset.post;
  const post=posts.find(p=>p.id===pid);
  if(posting)return;
  switch(k){
   case 'close':return close();
   case 'all':return show();
   case 'more':if(!loading)return load(true);return;
   case 'retry':if(d.status==='online')load();else d.refresh();return;
   case 'settings':return settings();
   case 'archive':return archive();
   case 'tick':case 'unshare':{
    const date=el.closest('[data-date]').dataset.date,row=d.rows().find(r=>r.mine&&r.entry.date===date);
    if(!row)return;
    const e=structuredClone(row.entry);if(k==='tick')e.items[i].done=!e.items[i].done;
    if(d.save(e,k==='tick'&&row.shared))archive();return
   }
   case 'decorate':return decorate();
   case 'glass':return glassEditor();
   case 'calendar':month=(selected||localDate(Date.now())).slice(0,7);return calendar();
   case 'compose':return compose();
   case 'photo':return add(k);
   case 'mood':
    draft.mood=draft.mood===i?null:i;
    for(const b of layer.querySelectorAll('[data-day=mood]'))b.setAttribute('aria-pressed',String(+b.dataset.i===draft.mood));
    buzz(8);return;
   case 'publish':return publish(el);
   case 'discard':draft=null;return close();
   case 'dropPhoto':draft.images.splice(i,1);return picks();
   case 'dropVoice':silence();draft.audio=null;return picks();
   case 'hear':return listen(el,local(draft.audio));
   case 'listen':return listen(el);
   case 'zoom':return zoom(post,i);
   case 'prevImg':case 'nextImg':{
    const v=find('mo-view'),p=posts.find(a=>a.id===v.dataset.post);
    if(!p)return close();
    const n=p.media.filter(a=>a.mime==='image/jpeg').length;
    return zoom(p,(+v.dataset.index+n+(k==='prevImg'?-1:1))%n)
   }
   case 'thread':case 'expand':{
    if(!post)return;
    const isThread=k==='thread',opened=isThread?threads:expanded;
    const box=el.closest(isThread?'.mo-thread':'.mo-copy');
    const was=opened.has(pid);
    if(was)opened.delete(pid);else opened.add(pid);
    box.innerHTML=isThread?thread(post):bodyText(post);
    if(was&&box.getBoundingClientRect().top<find('mo-head').getBoundingClientRect().bottom)
     box.closest('article').scrollIntoView({block:'start'});
    return
   }
   case 'comment':{
    if(commentLock)return;
    if(!post)return;
    return replyTo(el,commenting===pid?'':pid)
   }
   case 'send':{
    const text=find('mo-reply').value.trim();if(!text||commentLock)return;
    commentLock=true;
    try{
     await ask('comment',{id:pid,text});replyDrafts.delete(pid);commenting='';checking=false;buzz(9);await load()
    }finally{commentLock=false}
    return
   }
   case 'erase':case 'uncomment':{
    const comment=k==='uncomment';
    modal('remove',comment?'删除这条评论？':'删除这条动态？','<p class="dy-help">删除后无法恢复。</p>'+
     btn('remove','确认删除','dy-primary dy-red','data-op="'+(comment?'uncomment':'delete')+'" data-id="'+(comment?el.dataset.id:pid)+'"'));return
   }
   case 'remove':{
    el.disabled=true;
    try{await ask(el.dataset.op,{id:el.dataset.id});
     if(el.dataset.op==='delete')replyDrafts.delete(el.dataset.id);
     close();await load()}
    finally{el.disabled=false}
    return
   }
   case 'reminders':return reminders();
   case 'pin':case 'exact':case 'notifications':if(!dayNative(k))notice('请在安卓系统中操作');return;
   case 'clearmorning':case 'clearevening':find('day-'+k.slice(5)).value='';return;
   case 'saveReminders':{
    const cfg={morning:find('day-morning').value,evening:find('day-evening').value,lead:+find('day-lead').value};
    if(!dayNative('configure',cfg))return notice('请重新点按保存');
    close();notice('已保存提醒');return
   }
   case 'pair':return pairPanel();
   case 'invite':d.send('invite');return;
   case 'cancelInvite':d.send('cancel');return;
   case 'join':{
    const code=find('day-join').value.replace(/\s/g,'');
    if(!/^\d{8}$/.test(code))return notice('请输入对方的 8 位邀请码');
    d.send('join',{code});return
   }
   case 'copy':
    if(!d.code||Date.now()>=d.expires)return notice('邀请码已过期');
    if(window.Duo?.copy)window.Duo.copy(d.code);
    else if(navigator.clipboard)await navigator.clipboard.writeText(d.code);
    else return notice('请长按复制邀请码');
    notice('邀请码已复制');return;
   case 'unlink':return modal('unlink','解除绑定？','<p class="dy-help">彼此将无法再看到对方的动态。各自保留自己发布的动态，双方在已分享动态下的旧评论会清除。此操作不影响游戏存档。</p>'+btn('unlinkYes','确认解除','dy-primary dy-red'));
   case 'unlinkYes':d.send('unlink');return
  }
 }
 function click(e){
  const el=e.target.closest('[data-day]');
  if(el&&!el.disabled&&(!mode||layer.contains(el)))act(el).catch(fail);
  else if(e.target===layer&&!['compose','decorate'].includes(mode))close()
 }
 function remember(e){
  if(e.target.id==='mo-reply'&&commenting)replyDrafts.set(commenting,e.target.value)
 }
 function enter(e){
  if(e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  const k=e.target.id==='mo-reply'?'send':e.target.id==='day-join'?'join':'';
  if(k){e.preventDefault();$('[data-day='+k+']')?.click()}
 }
 function adjust(e){
  if(playing&&e.target?.dataset?.level==='game')playing.player.volume=outputLevel('game')
 }
 document.addEventListener('input',adjust);
 function visibility(){if(document.hidden)silence();else d.collect()}
 const fit=()=>{root.style.setProperty('--dy-height',root.clientHeight+'px');sideCalendar()};
 const resize=window.ResizeObserver?new ResizeObserver(fit):null;
 resize?.observe(root);fit();
 if(!reading){
  root.addEventListener('input',remember);root.addEventListener('click',click);root.addEventListener('keydown',enter);
  window.addEventListener('duoDay',dayEvent);document.addEventListener('visibilitychange',visibility);
  dayNative?.('opened')
 }
 decoration(self.key).then(v=>{if(alive&&v&&!decor){decor=v;wall()}}).catch(()=>{});
 head();d.start();
 function stop(){
  document.removeEventListener("input",adjust);
  alive=false;hold?.destroy();hold=null;cancelCapture();off();resize?.disconnect();
  window.removeEventListener('duoDay',dayEvent);document.removeEventListener('visibilitychange',visibility);
  root.removeEventListener('input',remember);root.removeEventListener('click',click);root.removeEventListener('keydown',enter);d.stop()
 }
 stop.open=target=>{
  if(posting||mode==='compose')return;
  close();
  if(/^sky[0-6]$/.test(target)||target==='compose'||target==='evening'){
   compose();if(target.startsWith('sky')&&draft.mood!==+target.slice(-1))$('[data-day=mood][data-i="'+target.slice(-1)+'"]').click()
  }else if(/^20\d\d-\d\d-\d\d$/.test(target))show(target);
  else show()
 };
 if(reading)stop.followDate=date=>{
  if(ready&&pair&&selected!==date)show(date)
 };
 stop.back=()=>{if(mode)close();else if(commenting)replyTo();else if(selected)show();else return false;return true};
 return stop
}
