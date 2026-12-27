import {themes} from './legado-themes.js';
import {createLegadoPager} from './legado-reader.js';
import {readerNative} from './profile-store.js';
import {icon} from './platform.js';
import {shelf} from './reader-shelf.js';
import {fetchPage,usable,imported,search,contents,readChapter,fetched,stopReadingRequests} from './reader-rules.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(action,text,cls='')=>'<button type="button" class="rb '+cls+'" data-read="'+action+'">'+text+'</button>';
const wrap=(id,title,body,extra='')=>'<div class="rd-heading">'+button('back',icon('back')+'<span>返回</span>')+'<h2>'+esc(title)+'</h2>'+extra+'</div><div class="rd-'+id+'">'+body+'</div>';
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem('reader.'+k))??d}catch{return d}};
function save(k,v){try{localStorage.setItem('reader.'+k,JSON.stringify(v))}catch{}}
const cardArt='<svg viewBox="0 0 300 210" role="img" aria-label="夜空下翻开的书"><defs>'+
'<linearGradient id="pageGold" x1="0" x2="0.9" y1="0" y2="0.9"><stop stop-color="#fff8e0"/><stop offset="1" stop-color="#eb9b60"/></linearGradient>'+
'<linearGradient id="cloudBook" x1="0" y1="0.6" x2="1" y2="0"><stop stop-color="#9786ed"/><stop offset=".72" stop-color="#e4dcff"/><stop offset="1" stop-color="#fef7ff"/></linearGradient></defs>'+
'<circle cx="173" cy="102" r="93" fill="#ada9ff" opacity=".09"/><path d="M168 29a32 32 0 1 0 38 44 32 32 0 0 1-38-44" fill="#ffe9ac"/>'+
'<path d="M55 111C4 76 258 48 281 79S91 152 33 134" stroke="#dacafb" stroke-dasharray="2 5" fill="none"/>'+
'<g fill="#ffeaaa"><path d="M96 30l3 11 10 3-10 3-3 12-3-12-10-3 10-3zm128 30 3 8 8 3-8 2-3 9-2-9-9-2 9-3zm38 43 2 7 6 2-6 2-2 7-2-7-7-2 7-2z"/><circle cx="83" cy="94" r="2.4"/><circle cx="136" cy="20" r="2"/><circle cx="237" cy="34" r="1.6"/></g>'+
'<g transform="translate(24 -2) rotate(-9 135 145)"><path d="M29 135Q69 108 130 135 181 106 246 128L223 181Q181 169 133 190 91 171 44 181Z" fill="#39286c" stroke="#ae95ff" stroke-width="5"/>'+
'<path d="M44 125Q98 110 136 142L133 183Q96 158 49 171Z" fill="url(#cloudBook)"/><path d="M136 139Q178 112 235 121L220 171Q176 160 133 183Z" fill="url(#pageGold)"/>'+
'<path d="M133 180Q117 140 61 123L59 93Q121 103 136 134L158 99 220 87 206 131Q161 147 133 180" fill="url(#cloudBook)"/>'+
'<path d="M133 180Q158 141 184 128L186 85Q148 96 136 134Z" fill="#fff4d6"/><path d="M170 160L161 202 176 194 184 204 194 154Z" fill="#ff916f"/></g></svg>';
let active;
const path=p=>'reader/'+p+'.json';
export function renderReader(){return '<main id="reader" class="scroll" aria-label="阅读"><div class="rd-view"></div><div class="rd-snack" role="status" hidden></div></main>'}
export function leaveReader(){active?.leave();active=null}
export function mountReader(){
 leaveReader();
 const root=document.getElementById('reader'),view=root.firstChild,snack=root.lastChild;
 let alive=true,mode='shelf',books=[],speaking=false,catalog=[],filtered=[],messages=[],matches=[],block=[],lastQuery='',filter='',incoming='',task=0,selected=null,reading=null,scrollTimer,snackTimer,pins=get('active',null),size=Math.max(15,Math.min(36,Number(get('size',20))||20)),theme=themes[get('theme',6)]?Number(get('theme',6)):6,font=Number(get('font',0))||0,line=get('line',1.95)===1.65?1.65:1.95;
 const toast=s=>{if(!alive)return;snack.textContent=s;snack.hidden=false;clearTimeout(snackTimer);snackTimer=setTimeout(()=>snack.hidden=true,3100)};
 const issue=e=>toast(e?.message||'暂时无法读取，请重试');
 const all=()=>[...books].sort((a,b)=>b.at-a.at);
 const ask=(op,arg='')=>{if(readerNative?.(op,arg))return true;toast('请在智齿安卓版中使用');return false};
 let auto=false,autoTimer;
 function schedule(){
  clearTimeout(autoTimer);
  if(!auto||!alive||mode!=='text')return;
  autoTimer=setTimeout(()=>{
   if(!auto||mode!=='text'||document.hidden)return;
   if(root.scrollTop+root.clientHeight>=root.scrollHeight-1&&reading.index===reading.toc.length-1){
    auto=false;view.querySelector('[data-read=auto]').textContent='自动翻页';return
   }
   pager.turn(1);schedule()
  },10000)
 }
 function stopAuto(){clearTimeout(autoTimer);auto=false;const b=view.querySelector('[data-read=auto]');if(b)b.textContent='自动翻页'}
 const pager=createLegadoPager(root,delta=>{if(mode==='text'&&reading)chapter(reading,reading.index+delta)});
 function hush(){if(speaking){readerNative?.('quiet');speaking=false;const btn=view.querySelector('[data-read=speak]');if(btn)btn.textContent='朗读'}}
 function cancel(){hush();task++;stopReadingRequests()}
 function show(next,html){
  if(next!=='text'&&next!=='loading')stopAuto();
  mode=next;
  root.classList.toggle('in-book',next==='text');
  root.classList.toggle('on-paper',next==='text'&&theme!==6);
  view.innerHTML=html;root.scrollTop=0
 }
 function grid(){
  const arr=all();block=arr;
  return arr.map((b,i)=>{
   const count=b.toc.length;
   const hint=(b.toc[b.index]||'正文');
   return '<div class="rd-item">'+button('book:'+i,'<span class="rd-cover shade'+(b.name.charCodeAt(0)%5)+'"><b>'+esc(b.name.slice(0,12))+'</b><i>✦</i></span>'+
    '<span class="rd-copy"><b>'+esc(b.name)+'</b><small>'+esc(hint)+'</small><em>'+(b.source?'在线':'本机')+(count?' · '+(b.index+1)+' / '+count:'')+'</em></span>')+
    (button('manage:'+i,icon('dots',18)+'<span class="sr-rd">书籍管理</span>','bare'))+'</div>'
  }).join('')
 }
 function home(preserve=false){
  if(!alive)return;
  const first=all()[0];
  const hero='<div class="rd-hero"><div><small>'+(first?'继续阅读':'今夜宜读')+'</small><h2>'+esc(first?.name||'从第一页开始')+'</h2>'+
   (first?'<p>'+esc((first.toc[first.index])||first.author||'正文')+'</p>':'<p>把喜欢的故事放进书架</p>')+
   button(first?'book:0':'pick',icon(first?'book':'plus',17)+(first?'接着读':'导入书籍'),'light')+'</div>'+cardArt+'</div>';
  const markup='<div class="rd-top"><h1>阅读</h1>'+button('sources',icon('compass',18)+'书源'+(catalog.length?' · '+catalog.length:''))+'</div>'+
   '<form class="rd-find"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg><input name="query" placeholder="搜书名或作者" aria-label="搜书名或作者" maxlength="60" enterkeyhint="search" value="'+esc(lastQuery)+'"><button>搜索</button></form>'+
   hero+'<div class="rd-top"><h2>我的书架 <small>'+all().length+'</small></h2>'+button('pick',icon('plus',18)+'导入','bare')+'</div>'+
   '<div class="rd-grid">'+grid()+'</div>'+(!first?'<div class="rd-empty">可导入 TXT、EPUB，阅读进度保存在这台设备'+button('sample','阅读示例','bare')+'</div>':'')+
   '<div class="rd-foot">'+button('credits','书源与开源许可','bare')+'</div>';
  if(preserve){
   // Keep the search IME alive when Android reloads the shelf handles.
   const parts=document.createElement('template');parts.innerHTML=markup;
   const form=view.querySelector('form');
   for(const child of [...view.children])if(child!==form)child.remove();
   const newForm=parts.content.querySelector('form');
   view.prepend(parts.content.firstElementChild);newForm.remove();view.append(parts.content)
  }else show('shelf',markup)
 }
 function updateHome(){
  if(mode!=='shelf'||!alive)return;
  const y=root.scrollTop,field=view.querySelector('input');
  if(field)lastQuery=field.value;
  home(field&&document.activeElement===field);root.scrollTop=y
 }
 async function loadBooks(){
  books=await shelf.all();updateHome()
 }
 function enabled(r){return pins?pins.includes(r.bookSourceUrl):r.enabled&&usable(r)}
 function rows(){
  filtered=catalog.filter(r=>(r.bookSourceName+' '+r.bookSourceUrl).toLowerCase().includes(filter.toLowerCase()));
  view.querySelector('.rd-sources-list').innerHTML=filtered.map((r,i)=>{
   const compatible=usable(r);
   return '<div class="rd-row"><span><b>'+esc(r.bookSourceName)+'</b><small>'+esc(r.bookSourceUrl)+'</small></span>'+
    (r.local?button('deleteRule:'+i,'移除','bare'):'')+(compatible?'<button class="rd-switch" data-read="toggle:'+i+'" role="switch" aria-label="'+esc(r.bookSourceName)+'" aria-checked="'+!!enabled(r)+'"></button>':'<small>暂不兼容</small>')+'</div>'
  }).join('')||'<p class="rd-empty">未找到匹配的书源</p>';
  counter()
 }
 function counter(){view.querySelector('#rd-counter').textContent=catalog.length+' 个书源 · 已启用 '+catalog.filter(enabled).length+' 个'}
 function sources(){
  show('sources',wrap('sources','书源管理','<div id="rd-counter"></div><p>搜索只发送给启用的站点。仅载入不含脚本的规则，网站改版可能导致部分书源失效。</p>'+
    '<div class="rd-actions">'+button('pickRules','导入 JSON')+button('reset','恢复推荐')+button('urlRules','网络导入')+'</div>'+
    '<input type="search" placeholder="筛选名称或域名" value="'+esc(filter)+'" aria-label="筛选书源"><div class="rd-sources-list"></div>'));
  view.querySelector('input').oninput=e=>{filter=e.target.value;rows()};rows()
 }
 function hits(busy){
  const count=matches.length;
  const details=busy?'正在搜索 · '+messages.length+' / '+busy:'已在 '+messages.length+' 个书源中找到 '+count+' 条结果';
  const out='<p role="status">'+details+'</p>'+
   (!busy&&!count?'<div class="rd-empty">没有结果或站点不可用，请更换书源再试</div>':'')+
   '<div class="rd-actions">'+button('sources','更换书源')+'</div>'+
   matches.map((b,i)=>button('hit:'+i,'<span><b>'+esc(b.name)+'</b><small>'+esc([b.author,b.origin].filter(Boolean).join(' · '))+'</small></span>'+icon('book',18),'rd-row')).join('');
  if(mode==='hits')view.querySelector('.rd-hits').innerHTML=out;
  else show('hits',wrap('hits','搜索「'+lastQuery+'」',out))
 }
 async function find(q){
  if(!q)return toast('请输入书名或作者');
  const group=catalog.filter(enabled).slice(0,16);
  if(!group.length){sources();toast('请先启用搜索书源');return}
  lastQuery=q;cancel();matches=[];messages=[];const token=task;
  hits(group.length);
  const todo=group.slice();
  async function worker(){
   while(todo.length&&token===task){
    const rule=todo.shift();let result=[];
    try{result=await search(rule,q)}catch{}
    if(token!==task)return;
    matches.push(...result.slice(0,18));messages.push(result.length);
    hits(messages.length<group.length?group.length:0)
   }
  }
  await Promise.all([worker(),worker(),worker()])
 }
 function list(b){
  selected=b;
  const title=b.name;
  show('chapters',wrap('chapters',title,'<div class="rd-actions">'+button('read:'+b.index,'开始阅读','fill')+(b.id&&books.some(x=>x.id===b.id)?button('remove','移出书架'):button('keep','加入书架'))+'</div>'+
   '<p>目录 · '+b.toc.length+'</p><div class="rd-list"></div>'));
  const items=view.querySelector('.rd-list');
  if(b.marks?.length){
   const tray=document.createElement('div');tray.className='rd-bookmarks';
   tray.innerHTML=b.marks.map((m,i)=>'<div>'+button('jump:'+i,'书签 · '+esc(b.toc[m.index]))+button('unmark:'+i,'移除','bare')+'</div>').join('');
   items.before(tray)
  }
  b.toc.forEach((t,i)=>{
   const el=document.createElement('button');el.dataset.read='read:'+i;
   el.textContent=t;if(i===b.index)el.className='current';items.append(el)
  });
  if(b.index>6)items.children[b.index]?.scrollIntoView({block:'center'})
 }
 function rule(b){return catalog.find(r=>r.bookSourceUrl===b.source)}
 async function choose(hit){
  cancel();const token=task;
  const existing=books.find(b=>b.source===hit.source&&b.url===hit.url);
  if(existing){list(existing);return}
  show('loading',wrap('loading',hit.name,'<p>正在读取目录…</p>'));
  try{
   const book=await contents(rule(hit),hit);
   if(token===task)list(book)
  }catch(e){if(token===task){hits(0);issue(e)}}
 }
 function record(){
  if(!reading||mode!=='text')return;
  clearTimeout(scrollTimer);
  pager.save(reading);
  reading.at=Date.now();
  shelf.update(reading).catch(issue)
 }
 function position(){
  if(reading&&mode==='text')pager.restore(reading)
 }
 async function chapter(book,i){
  if(i<0||i>=book.toc.length)return;
  record();cancel();const token=task;
  show('loading',wrap('loading',book.name,'<p>正在读取正文…</p>'));
  let content;
  try{
   content=await shelf.get(book.id,i);
   if(!content&&book.source&&task===token){
    content=await readChapter(rule(book),book.urls[i],book.urls[i+1]);
    if(content&&task===token)shelf.cache(book.id,i,content).catch(()=>toast('已打开本章，但剩余空间不足，未能缓存'))
   }
   if(!content)throw Error('没有找到这一章的内容')
  }catch(e){if(task===token){reading=null;list(book);issue(e)}return}
  if(!alive||task!==token)return;
  reading=selected=book;
  if(i!==book.index){book.scroll=0;book.durChapterPos=0;book.lineOffset=null}
  book.index=i;book.at=Date.now();
  if(!books.includes(book))books.push(book);
  shelf.update(book).catch(issue);
  show('text','<div class="rd-toolbar">'+button('back',icon('back',20)+'书架')+button('toc','目录')+button('speak','朗读')+button('settings','Aa')+'</div>'+
   '<div class="rd-preferences" hidden>'+button('smaller','字−')+button('bigger','字＋')+button('spacing','行距')+button('font','字体')+
    '<div class="rd-colors">'+themes.map((_,n)=>button('theme:'+n,'<span class="sr-rd">'+['素纸','暖笺','青竹','晴空','浅粉','银灰','夜读'][n]+'</span>','rd-color')).join('')+'</div>'+
    '<div class="rd-marks">'+button('mark','添加书签')+button('auto','自动翻页')+'</div></div>'+
   '<article><small></small><h2></h2><div class="rd-text"></div></article><div class="rd-turn">'+button('prev','上一章')+'<small>'+(i+1)+' / '+book.toc.length+'</small>'+button('next','下一章')+'</div>');
  view.querySelector('article small').textContent=book.name;
  view.querySelector('article h2').textContent=book.toc[i];
  const body=content.trim(),end=body.indexOf('\n');
  view.querySelector('.rd-text').textContent=end>0&&body.slice(0,end).trim()===book.toc[i]?body.slice(end+1).replace(/^[\r\n]+/,''):body;
  view.querySelector('[data-read=prev]').disabled=!i;
  view.querySelector('[data-read=next]').disabled=i===book.toc.length-1;
  prefs();position();schedule()
 }
 function prefs(){
  root.style.setProperty('--rsize',size+'px');root.style.setProperty('--rline',line);
  const t=themes[theme];
  root.classList.toggle('on-paper',theme!==6);
  root.style.setProperty('--rbg',t.body);root.style.setProperty('--rpg',t.content);root.style.setProperty('--rpop',t.popup);
  root.style.setProperty('--rfont',['system-ui,sans-serif','serif','KaiTi,STKaiti,cursive'][font]);
  view.querySelectorAll('.rd-color').forEach((b,n)=>{b.style.background=themes[n].content;b.setAttribute('aria-pressed',String(n===theme))});
  const b=view.querySelector('[data-read=auto]');if(b)b.textContent=auto?'停止翻页':'自动翻页';
  position()
 }
 function back(){
  if(mode==='shelf')return false;
  const panel=view.querySelector('.rd-preferences');
  if(panel&&!panel.hidden){panel.hidden=true;return true}
  record();cancel();
  if(mode==='text')reading=null;
  home();return true
 }
 async function files(name,text){
  if(name.toLowerCase().endsWith('.json')||incoming==='rules'){
   let arr;
   try{arr=imported(text)}catch{throw Error('请使用阅读书源 JSON 文件')}
   const fresh=arr.filter(r=>!catalog.some(v=>v.bookSourceUrl===r.bookSourceUrl));
   if(!fresh.length)throw Error('未发现新书源，仅支持不含脚本的 HTTPS 文本规则');
   await shelf.putRules(fresh);
   catalog.push(...fresh);
   if(!alive)return;
   sources();toast('已导入 '+fresh.length+' 个，请按需启用')
  }else{
   const b=await shelf.add(name,text);if(!alive)return;
   books.push(b);await chapter(b,0)
  }
 }
 function fileInput(kind){
  incoming=kind;parts=[];
  if(readerNative){ask('pick');return}
  const el=document.createElement('input');el.type='file';el.accept=kind==='rules'?'.json':'.txt';
  el.onchange=async()=>{try{
   const f=el.files[0];if(f.size>12582912)throw Error('文件过大');if(alive)await files(f.name,await f.text())
  }catch(e){issue(e)}};el.click()
 }
 let parts=[];
 function receive({detail:e}){
  if(!alive||!e)return;
  if(e.type==='fetch'){fetched(e);return}
  if(e.type==='speech'){
   hush();if(e.error)toast(e.error);return
  }
  if(e.type==='file'){
   if(e.error){parts=[];toast(e.error);return}
   parts.push(e.text);
   if(!e.more){const text=parts.join('');parts=[];files(e.name,text).catch(issue)}
  }
 }
 function visibility(){if(document.hidden){record();hush();stopAuto()}}
 async function click(key){
  const [op,arg]=key.split(':'),i=Number(arg);
  switch(op){
   case 'back':back();break;
   case 'pick':fileInput('book');break;
   case 'pickRules':fileInput('rules');break;
   case 'sources':cancel();filter='';sources();break;
   case 'urlRules':
    show('url',wrap('url','网络导入','<p>粘贴书源 JSON 的 HTTPS 直链。新导入的书源默认关闭，不会覆盖已有书源。</p><form class="rd-find"><input type="url" required maxlength="2048" placeholder="https://…" aria-label="书源地址"><button>导入</button></form>'));break;
   case 'sample':
    incoming='book';await files('星光落在窗台','第一章 夜航\n\n　　深夜的渡口只有一盏灯。\n\n　　她把灯放在窗台，等海湾另一头的他看见。几秒钟后，远处也亮起一颗星。\n\n　　这就是他们约好的晚安。\n\n第二章 清晨\n\n　　第一班渡船靠岸时，她看见他从人群里走出来，手里还拎着昨晚的星星。');break;
   case 'speak':
    stopAuto();if(speaking)hush();else if(ask('speak',view.querySelector('.rd-text').textContent)){
     speaking=true;view.querySelector('[data-read=speak]').textContent='停止'
    }break;
   case 'toggle':{
    const r=filtered[i],set=new Set(catalog.filter(enabled).map(v=>v.bookSourceUrl));
    if(set.has(r.bookSourceUrl))set.delete(r.bookSourceUrl);
    else{if(set.size>=16)return toast('最多同时搜索 16 个站点，请先关闭其他书源');set.add(r.bookSourceUrl)}
    pins=[...set];save('active',pins);rows();break
   }
   case 'reset':pins=null;save('active',null);rows();break;
   case 'deleteRule':{
    const url=filtered[i].bookSourceUrl;await shelf.removeRule(url);
    catalog=catalog.filter(r=>r.bookSourceUrl!==url);pins=pins?.filter(x=>x!==url)??null;
    save('active',pins);rows();break
   }
   case 'book':{
    const b=block[i];await chapter(b,b.index);break
   }
   case 'hit':await choose(matches[i]);break;
   case 'manage':list(block[i]);break;
   case 'remove':
    show('confirm',wrap('confirm','移出书架','<p>移除《'+esc(selected.name)+'》在智齿中的本地副本和阅读进度？原文件不受影响。</p>'+button('removeYes','确认移除','fill')));break;
   case 'removeYes':
    await shelf.remove(selected.id);books=books.filter(b=>b.id!==selected.id);home();break;
   case 'keep':selected.at=Date.now();await shelf.update(selected);await loadBooks();home();toast('已加入书架');break;
   case 'read':await chapter(selected,i);break;
   case 'toc':record();reading=null;list(selected);break;
   case 'prev':case 'next':await chapter(reading,reading.index+(op==='next'?1:-1));break;
   case 'settings':{const p=view.querySelector('.rd-preferences');p.hidden=!p.hidden;break}
   case 'smaller':case 'bigger':record();size=Math.max(15,Math.min(36,size+(op==='bigger'?1:-1)));save('size',size);prefs();break;
   case 'spacing':record();line=line===1.95?1.65:1.95;save('line',line);prefs();break;
   case 'theme':record();theme=i;save('theme',i);prefs();break;
   case 'font':record();font=(font+1)%3;save('font',font);prefs();toast(['系统字体','衬线字体','楷体'][font]);break;
   case 'mark':{
    record();const b=reading;const {index,scroll,lineOffset,durChapterPos,durChapterIndex}=b;
    b.marks=[{index,scroll,lineOffset,durChapterPos,durChapterIndex},...(b.marks||[]).filter(m=>m.index!==index||Math.abs(m.scroll-scroll)>.001)].slice(0,100);
    await shelf.update(b);toast('已收藏到目录书签');break
   }
   case 'unmark':selected.marks.splice(i,1);await shelf.update(selected);list(selected);break;
   case 'jump':Object.assign(selected,selected.marks[i]);await chapter(selected,selected.index);break;
   case 'auto':
    if(auto){stopAuto();break}
    hush();auto=true;view.querySelector('.rd-preferences').hidden=true;schedule();
    view.querySelector('[data-read=auto]').textContent='停止翻页';toast('每 10 秒翻页，轻触正文停止');break;
   case 'credits':{
    show('credits',wrap('credits','关于阅读','<h3>Legado with MD3</h3><p>原版由 HapeLee 与贡献者开发，采用 GPLv3。智齿移植了 3.26.34 的网页版阅读进度、翻页和七种纸张主题，另配本地书架和纯文本书源解析。书源由第三方维护，搜索关键词会发送到启用的网站。请仅阅读已获授权的内容。</p>'+'<p>github.com/HapeLee/legado-with-MD3<br>github.com/Morandi-official/Zhichi/tree/zhichi-sand-scenes-qa/web</p>'+'<pre></pre>'));
    const data=await (await fetch(path('notices'))).json();
    if(mode==='credits')view.querySelector('pre').textContent=data.text;break
   }
  }
 }
 function resize(){if(mode==='text')position()}
 root.addEventListener('click',e=>{if(auto&&e.target.closest('article')){stopAuto();toast('已停止自动翻页');return}const b=e.target.closest('[data-read]');if(b)click(b.dataset.read).catch(issue)});
 root.addEventListener('submit',async e=>{
  e.preventDefault();
  if(mode==='url'){
   const url=e.target.querySelector('input').value.trim();
   if(!/^https:\/\//i.test(url))return toast('请使用 HTTPS 地址');
   const token=task,btn=e.target.querySelector('button');btn.disabled=true;btn.textContent='导入中';
   try{const r=await fetchPage({url});if(token===task)await files('sources.json',r.text)}
   catch(err){if(token===task)issue(err)}
   finally{btn.disabled=false;btn.textContent='导入'}
  }else if(mode==='shelf')find(e.target.elements.query.value.trim()).catch(issue)
 });
 root.addEventListener('scroll',()=>{if(mode==='text'){clearTimeout(scrollTimer);scrollTimer=setTimeout(record,280)}},{passive:true});
 window.addEventListener('duoReader',receive);window.addEventListener('resize',resize);
 document.addEventListener('visibilitychange',visibility);
 home();
 loadBooks().catch(issue);
 Promise.all([fetch(path('catalog')).then(r=>r.json()),shelf.rules().catch(()=>[])]).then(([built,local])=>{
  if(!alive)return;catalog=built.concat(local.filter(r=>!built.some(b=>b.bookSourceUrl===r.bookSourceUrl)));
  if(mode==='sources')rows();else updateHome()
 }).catch(()=>toast('书源目录暂不可用'));
 active={back,leave(){record();stopAuto();cancel();alive=false;clearTimeout(scrollTimer);pager.destroy();clearTimeout(snackTimer);
  document.removeEventListener('visibilitychange',visibility);window.removeEventListener('duoReader',receive);window.removeEventListener('resize',resize)}};
 return active
}
