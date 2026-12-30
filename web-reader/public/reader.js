'use strict';
(() => {
if('scrollRestoration'in history)history.scrollRestoration='manual';
const $=s=>document.querySelector(s);
const html=document.documentElement, app=$('#app'), gate=$('#gate'), layer=$('#layer'), sheet=$('#sheet');
const el=(tag,cls='',value)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(value!==undefined)node.textContent=value;
  return node;
};
const box=(cls,...items)=>{const d=el('div',cls);d.append(...items.filter(Boolean));return d};
const paths={
  eye:'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  hidden:'M3 3l18 18M9 5Q16 3 22 12l-3 4M15 19Q8 22 2 12l3-4M10 10a3 3 0 0 0 4 4',
  find:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',back:'M10 5l-7 7 7 7M4 12h17',
  cloud:'M7 19h11a4.5 4.5 0 1 0-.6-9A6.2 6.2 0 0 0 5.2 9.6 4.8 4.8 0 0 0 7 19',
  close:'M5 5l14 14M19 5L5 19',check:'M4 12l5 5 11-11',plus:'M5 12h14M12 5v14',
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0z',
  books:'M4 3v18M8 3v18M13 5l4-1 4 15-4 1z',
  menu:'M3 5h1M3 12h1M3 19h1M8 5h13M8 12h13M8 19h13',
  type:'M3 19l6-15 6 15M5 14h8M16 19l3-8 3 8M17 16h4',
  mark:'M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1z',
  reverse:'M5 21V3L2 6M9 5h12M9 11h9M9 17h6',
  exit:'M10 4H4v16h6M10 12h12l-5-5M22 12l-5 5',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
  refresh:'M4 10A8 8 0 0 1 19 7l1 3h-5M20 14A8 8 0 0 1 5 17l-1-3h5M20 10V5M4 14v5'
};
function icon(name,size=20,solid=false){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [k,v] of Object.entries({width:size,height:size,viewBox:'0 0 24 24',fill:solid?'currentColor':'none',stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':1.7,'aria-hidden':'true'}))svg.setAttribute(k,v);
  const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',paths[name]);svg.append(p);return svg;
}
function btn(label,fn,cls='',image=''){
  const b=el('button',cls);b.type='button';
  if(image)b.append(icon(image,19));
  if(label)b.append(document.createTextNode(label));
  b.onclick=fn;return b;
}
function ic(key,label,fn){
  const b=btn('',fn,'icon',key);b.title=label;b.setAttribute('aria-label',label);return b;
}
const small=t=>el('small','',t), spacer=()=>box('spacer'), spinner=()=>el('span','spinner');
const clone=v=>JSON.parse(JSON.stringify(v));
let toastTimer;
function toast(message,ms=2600){
  clearTimeout(toastTimer);const n=$('#notice');n.hidden=false;n.textContent=message;
  toastTimer=setTimeout(()=>{n.hidden=true},ms);
}
function setPage(target){
  gate.hidden=target!=='gate';app.hidden=target!=='app';
}
let user='',state,base,revision=0,sources=[],dirty=false,saving=null,again=false,saveTimer,retry=0,emptyOK=false,saveError='';
let route='shelf',controller=null,current=null,trail=[],query='',rowResults=[],finished=0,sourceCount=0,searchFaults=0,searching=false;
const src=id=>sources.find(x=>x.id===id);
const byId=(s,id)=>s.shelf.find(b=>b.id===id);
const book=id=>byId(state,id);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
async function api(path,payload,signal,timeout=23000,keep=false){
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),timeout);
  const cancel=()=>ac.abort();
  if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
  let r,data;
  try{
    const opts={headers:{'X-Reader':'1','Accept':'application/json'},credentials:'same-origin',cache:'no-store',signal:ac.signal};
    if(payload!==undefined){opts.method='POST';opts.body=JSON.stringify(payload);opts.headers['Content-Type']='application/json'}
    if(keep&&opts.body?.length<15000)opts.keepalive=true;
    r=await fetch('./api/'+path,opts);data=await r.json();
  }catch(e){
    if(signal?.aborted)throw e;
    throw Error(ac.signal.aborted?'连接超时，请稍后重试':'网络暂不可用，请检查连接后重试');
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
  if(!r.ok){
    if(r.status===401&&user)expire();
    throw Object.assign(Error(data.error||'请求没有完成，请重试'),{status:r.status,data});
  }
  return data;
}
function reset(){
  controller?.abort();clearTimeout(saveTimer);clearTimeout(progressTimer);clearTimeout(resizeTimer);closeSheet();
  conflicts=[];dirs.clear();waiting=[];placing=false;document.body.classList.remove("reading");
  trail=[];query='';rowResults=[];user='';sources=[];state=base=current=null;app.replaceChildren();setPage('gate');
  dirty=again=emptyOK=false;retry=0;saveError='';route='shelf';setTheme();document.title='智齿阅读';
  history.replaceState({depth:0},'');window.scrollTo(0,0);
}
function expire(){reset();$('#error').textContent='登录已过期，请重新输入阅读码'}
function start(data){
  user=data.user;sources=data.sources;state=data.state;base=clone(state);revision=data.revision;
  setPage('app');history.replaceState({depth:0},'');home();
}
const pass=$('#pass'),see=$('#see'),enter=$('#enter');
see.append(icon('eye'));see.onclick=()=>{
 const hidden=pass.type==='password';pass.type=hidden?'text':'password';
 see.setAttribute('aria-label',hidden?'隐藏阅读码':'显示阅读码');see.replaceChildren(icon(hidden?'hidden':'eye'));
};
$('.note').prepend(icon('lock',14));
function loginReady(){enter.disabled=false;enter.replaceChildren('进入书房',icon('right',18))}
$('#login').onsubmit=async e=>{
 e.preventDefault();if(enter.disabled)return;
 const code=pass.value.trim().replace(/^读者[一二]\s+/,'').replace(/[\s-]/g,'').toUpperCase();
 if(!/^[A-Z0-9]{16}$/.test(code)){$('#error').textContent='请输入 16 位字母或数字，粘贴时可带短横线';pass.focus();return}
 enter.disabled=true;enter.textContent='正在登录…';$('#error').textContent='';
 try{const d=await api('login',{code});pass.value='';if(pass.type!=='password')see.click();start(d)}
 catch(e){$('#error').textContent=e.message}
 finally{loginReady()}
};
function account(){
 const status=saveError?'尚未保存 · '+saveError:dirty?'正在保存…':'书架已保存';
 const sync=btn('重新保存',async()=>{closeSheet();await flush();if(!dirty&&user)toast('书架已保存')},'row','refresh');
 const logout=btn('退出登录',async()=>{
   if(saveError&&dirty){closeSheet();toast('请先保存当前阅读进度');return}
   logout.disabled=true;
   try{await flush();if(dirty||!user)return;await api('logout',{});reset()}
   catch(e){toast(e.message)}finally{logout.disabled=false}
 },'row danger','exit');
 const group=box('scroll',box('headrow',icon('cloud'),small(status)),saveError&&sync,logout);
 openSheet(user||'我的书房',group);
}
// Three-way reconciliation retains unrelated remote edits, removed items and new bookmarks.
function reconcile(prior,mine,other){
 const merged=clone(other),clashes=[];
 for(const [k,v]of Object.entries(mine.settings))if(!eq(v,prior.settings[k]))merged.settings[k]=v;
 const ids=new Set([...prior.shelf,...mine.shelf].map(b=>b.id));
 for(const id of ids){
  const old=byId(prior,id),a=byId(mine,id),b=byId(other,id);
  if(eq(old,a))continue;
  let result=a;
  if(!eq(old,b)&&!eq(a,b)){
   if(!a||!b){clashes.push({id,mine:a,other:b});continue}
   const key=mark=>mark.chapter+'-'+mark.progress;
   const marks=new Map((b.bookmarks||[]).map(m=>[key(m),m]));
   for(const m of old?.bookmarks||[])if(!a.bookmarks?.some(item=>key(item)===key(m)))marks.delete(key(m));
   for(const m of a.bookmarks||[])if(!old?.bookmarks?.some(item=>key(item)===key(m)))marks.set(key(m),m);
   const pos=b=>b?[b.chapter,b.progress]:null;
   const both=!eq(pos(a),pos(old))&&!eq(pos(b),pos(old))&&!eq(pos(a),pos(b));
   result={...(eq(pos(a),pos(old))?b:a),bookmarks:[...marks.values()]};
   if(both)clashes.push({id,mine:result,other:{...b,bookmarks:result.bookmarks}});
  }
  replaceBook(merged,id,result);
 }
 return {merged,clashes};
}
function replaceBook(s,id,b){
 const index=s.shelf.findIndex(x=>x.id===id);
 if(index>=0)s.shelf.splice(index,1);
 if(b)s.shelf.push(clone(b));
}
let conflicts=[];
function conflictSheet(){
 if(!conflicts.length||!user)return;
 const c=conflicts[0],name=(c.mine||c.other).name;
 const select=mine=>{
  const chosen=mine?c.mine:c.other;
  replaceBook(state,c.id,chosen);
  if(!chosen&&!state.shelf.length)emptyOK=true;
  closeSheet();conflicts.shift();
  if(conflicts.length){conflictSheet();return}
  if(route==='read'&&current){placing=true;const b=book(current.id);if(b)read(b,b.chapter,b.progress);else home()}
  else if(route==='shelf')home();
  else if(route==='toc'&&current)showToc(current);
  touch(0);
 };
 const label=b=>b?(b.title||'未读')+' · '+Math.round((b.progress||0)*100)+'%':'已经移除';
 const msg=el('p','sheet-copy','《'+name+'》在另一台设备上有改动，请选择要保留的记录。');
 openSheet('保留哪份记录？',msg,
  btn('本机 · '+label(c.mine),()=>select(true),'row'),
  btn('云端 · '+label(c.other),()=>select(false),'row'));
}
function touch(delay=500){
 dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(()=>flush(),delay);
}
async function flush(){
 clearTimeout(saveTimer);
 if(saving){again=true;return saving}
 if(!user||!dirty||conflicts.length)return;
 const copy=clone(state),prior=base,who=user;
 saving=(async()=>{
  try{
   const d=await api('save',{revision,state:copy,confirmEmpty:emptyOK&&!copy.shelf.length},null,18000,true);
   if(user!==who)return;
   revision=d.revision;base=copy;saveError='';retry=0;
   dirty=!eq(copy,state);
   if(!dirty)emptyOK=false;else again=true;
  }catch(e){
   if(user!==who)return;
   if(e.status===409&&e.data.state){
    const result=reconcile(prior,state,e.data.state);
    base=clone(e.data.state);revision=e.data.revision;state=result.merged;conflicts=result.clashes;
    if(conflicts.length)conflictSheet();
    else{
      if(route==='shelf')home();
      else if(route==='read'&&current&&!book(current.id))home();
      if(eq(state,base)){dirty=false;saveError='';toast('已与云端书架同步');return}
      again=true;
    }
   }else{
    if(!saveError)toast('尚未保存 · '+e.message,4200);
    saveError=e.message;retry=Math.min(90,retry?retry*2:6);
    if(!e.status||e.status>=500||e.status===429)touch(retry*1000);
   }
  }
 })();
 try{await saving}finally{saving=null;if(again){again=false;if(dirty&&user&&!conflicts.length)touch(350)}}
}
let focusBefore=null;
function openSheet(title,...nodes){
 if(!conflicts.length||title==='保留哪份记录？'){
  if(layer.hidden)focusBefore=document.activeElement;
  clearTimeout(toastTimer);$('#notice').hidden=true;
  const closer=conflicts.length?null:ic('close','关闭',closeSheet);
  sheet.replaceChildren(box('headrow',el('h2','line',title),closer),...nodes);
  sheet.setAttribute('aria-label',title);layer.hidden=false;
  document.body.style.overflow='hidden';app.inert=true;sheet.focus({preventScroll:true});
 }
}
function closeSheet(){
 if(layer.hidden)return;
 layer.hidden=true;sheet.replaceChildren();app.inert=false;document.body.style.overflow='';
 if(focusBefore?.isConnected&&focusBefore.tagName==='BUTTON')focusBefore.focus({preventScroll:true});
 focusBefore=null;
}
$('.shade').onclick=()=>{if(!conflicts.length)closeSheet()};
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!layer.hidden&&!conflicts.length){closeSheet();return}
 if(!layer.hidden||route!=='read'||!current?.chapters||!$('#prose'))return;
 if(e.key==='ArrowRight')changeChapter(1);
 if(e.key==='ArrowLeft')changeChapter(-1);
});
function setTheme(d){
 if(d)html.dataset.theme=d;else delete html.dataset.theme;
 const color=getComputedStyle(html).getPropertyValue('--paper').trim();
 $('meta[name="theme-color"]').setAttribute('content',color);
}
function snapshot(){
 return {route,current,scroll:window.scrollY};
}
function push(){
 trail.push(snapshot());history.pushState({depth:trail.length},'');
}
function back(){if(trail.length)history.back();else home()}
window.addEventListener('popstate',e=>{
 if(!user)return;
 if(conflicts.length){history.pushState({depth:trail.length},'');return}
 const depth=Math.max(0,e.state?.depth||0);
 const prior=trail[depth];
 if(!prior){home();return}
 trail.length=depth;
 if(prior.route==='search')searchPage();
 else if(prior.route==='toc')showToc(prior.current);
 else home();
 window.scrollTo(0,prior.scroll);
});
function screen(next,info=null){
 if(route==='read'&&!conflicts.length)remember();
 controller?.abort();controller=new AbortController();
 clearTimeout(progressTimer);clearTimeout(controlsTimer);closeSheet();route=next;current=info;
 const isReader=next==='read';document.body.classList.remove('reading');
 setTheme(isReader?(state.settings.theme||'paper'):null);
 html.style.setProperty('--progress','0');
 document.title=(info?.name?info.name+' · ':'')+'智齿阅读';
 app.replaceChildren();window.scrollTo(0,0);return controller.signal;
}
const palette=[
 ['#254f55','#f2dfa9'],['#973e2d','#ffe3aa'],['#a6673a','#ffedc7'],
 ['#354567','#fff0c9'],['#6f384b','#ffdea6'],['#445c42','#ffedbd'],['#543f37','#ffe3b9']
];
function hash(s){let n=1771;for(let i=0;i<s.length;i++)n=(Math.imul(n,31)+s.charCodeAt(i))>>>0;return n}
function cover(b,index=-1){
 const i=index<0?hash(b.name):index,color=palette[i%palette.length],c=box('cover'+(index>=0?' classic':''));
 c.style.setProperty('--cloth',color[0]);c.style.setProperty('--bookink',color[1]);
 c.setAttribute('aria-hidden','true');
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 110 65');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('class','etch');
 const add=(type,attrs)=>{
  const e=document.createElementNS(svg.namespaceURI,type);
  for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);
  svg.append(e);
 };
 add('circle',{cx:i%2?21:84,cy:19,r:10,fill:'currentColor',opacity:.56});
 const hill=['M-4 33Q9 13 23 26T58 37Q71 32 93 39T125 23',
  'M-4 41Q27 11 55 34T115 28',
  'M-5 36L22 19 47 35 64 26 84 39 99 21 112 29'];
 for(let n=0;n<11;n++)add('path',{d:hill[i%3],fill:'none',stroke:'currentColor','stroke-width':.9,transform:'translate(0 '+n*3+')'});
 c.append(svg,el('strong','',b.name));
 if(index===-1)c.append(el('small','line',b.author||''));
 return c;
}
function brand(){const logo=el('img');logo.src='./icon.svg';logo.alt='';return box('brand',logo,'智齿阅读')}
function searchForm(v){
 const f=el('form','searchbox');f.setAttribute('role','search');
 const ip=el('input');ip.type='search';ip.placeholder='搜索书名';ip.setAttribute('aria-label','搜索书名');ip.maxLength=60;ip.value=v||'';ip.autocomplete='off';ip.enterKeyHint='search';
 const clear=ic('close','清除搜索词',()=>{ip.value='';clear.hidden=true;ip.focus()});clear.hidden=!v;ip.oninput=()=>{clear.hidden=!ip.value};
 const go=btn('搜索',null,'go');go.type='submit';
 f.append(box('field',icon('find',20),ip,clear,go));
 f.onsubmit=e=>{e.preventDefault();if(!ip.value.trim()){ip.focus();return}ip.blur();runSearch(ip.value.trim())};return f;
}
function bookSummary(b){
 if(!b.total)return '尚未开始';
 if(b.chapter+1===b.total&&b.progress>.985)return '已读完';
 return '第 '+(b.chapter+1)+' / '+b.total+' 章';
}
const picks=[['西游记','吴承恩'],['红楼梦','曹雪芹'],['水浒传','施耐庵'],['三国演义','罗贯中'],['儒林外史','吴敬梓'],['聊斋志异','蒲松龄']];
function home(){
 screen('shelf');
 const page=box('page');
 const source=btn(state.settings.source?src(state.settings.source)?.name?.split(/[（·]/)[0]||'书源':'书源',chooseSource,'chip','books');
 source.classList.add('short-source');
 page.append(box('bar',brand(),spacer(),source,ic('user','我的书房',account)),searchForm(''));
 const all=[...state.shelf].sort((a,b)=>(b.updated||0)-(a.updated||0));
 const last=all.find(b=>b.total);
 if(last){
  const feature=btn('',()=>{push();read(last,last.chapter,last.progress)},'hero');
  feature.append(cover(last),box('copy',small('最近阅读'),el('h2','line',last.name),el('p','sub line',last.title||bookSummary(last)),box('jump','继续阅读',icon('right',16))));
  page.append(feature);
 }else{
  const go=btn('',()=>page.querySelector('input').focus(),'hero empty');
  go.append(box('copy',el('h2','','我的书架'),el('p','sub',all.length?'已收藏 '+all.length+' 本书':'从第一本书开始'),box('jump','找本书读',icon('find',16))));
  page.append(go);
 }
 if(all.length){
  const list=box('grid');
  page.append(box('section',el('h2','','我的书架'),small(all.length+' 本'),spacer(),btn('整理',manage,'textbtn')),list);
  for(const b of all){
   const item=btn('',()=>{push();showToc(b)},'tile');
   item.append(cover(b),el('strong','',b.name),el('small','line',bookSummary(b)));
   list.append(item);
  }
 }
 const classics=box('grid');
 page.append(box('section',el('h2','','经典名著'),spacer(),small('点书名搜索')),classics);
 picks.forEach(([name,author],i)=>{
  const b=btn('',()=>{state.settings.source=0;touch();runSearch(name)},'tile');
  b.append(cover({name,author},i),el('strong','',name),small(author));classics.append(b);
 });
 app.append(page);
}
function manage(){
 const list=box('scroll');
 for(const b of state.shelf){
  const r=btn('',()=>askRemove(b,manage),'row');r.append(el('span','line',b.name),el('span','danger','移除'));list.append(r);
 }
 openSheet('整理书架',list);
}
function askRemove(b,cancel){
 openSheet('移出书架？',el('p','sheet-copy','《'+b.name+'》的阅读进度和书签也会一同移除。'),
  box('actions',btn('取消',cancel||closeSheet,'second'),btn('确认移除',()=>{
   closeSheet();replaceBook(state,b.id,null);emptyOK=!state.shelf.length;touch(0);
   if(route==='shelf')home();else if(route==='toc')showToc(b);
   toast('已移出书架');
  },'primary')));
}
// Prefer sources which returned chapter text on the deployment network.
// Keep all configured sources accessible even when a particular test failed.
const checked=[56,57,60,63,59,58,61,62,64,65,66,70,68,71,40,43,67,1,2,3,4,6,7,8,9,12,14,15,16,17,18,19,21,26,28,29,30,31,32,34,35,36,42,44,46,47,49,50,51,52,53,54,55,73];
function ranked(preferred=[]){
 const ids=[...new Set([...preferred,...checked,...sources.map(s=>s.id)])];
 return ids.map(src).filter(Boolean);
}
function chooseSource(){
 const input=el('input');input.type='search';input.placeholder='查找书源或域名';input.setAttribute('aria-label','查找书源或域名');
 const list=box('scroll');
 const available=ranked();
 const draw=()=>{
  list.replaceChildren();const term=input.value.trim().toLowerCase();
  for(const item of [{id:0,name:'多源搜索',host:'优先搜索抽测通过的 '+checked.length+' 个书源'},...available]){
   if(term&&!(item.name+' '+item.host).toLowerCase().includes(term))continue;
   const on=item.id===(state.settings.source||0);
   const r=btn('',()=>{
    closeSheet();state.settings.source=item.id;touch();
    if(route==='search')runSearch(query);else home();
   },'row'+(on?' active':''));
   const t=el('span','title');t.append(el('strong','',item.name),small(item.host+(item.id&&!checked.includes(item.id)?' · 抽测未通过':'')));r.append(t);if(on)r.append(icon('check'));list.append(r);
  }
  if(!list.childElementCount)list.append(el('p','empty-state','没有匹配的书源'));
 };
 input.oninput=draw;draw();openSheet('书源 · '+sources.length,box('field',icon('find',18),input),list);
}
let waiting=[],searchErrors=[],visible=40;
function runSearch(term){
 const previous=route;
 if(previous!=='search')push();
 query=term;rowResults=[];searchErrors=[];searchFaults=finished=0;visible=40;
 const classic=picks.some(([title])=>term.includes(title)),foreign=/^[A-Za-z]/.test(term);
 const order=foreign?[73,47,46,55]:classic?[70,68,71,40,43,67,44,64,65,50,52]:[];
 const ids=state.settings.source?[state.settings.source]:ranked(order).map(s=>s.id);
 waiting=ids.filter(id=>src(id));sourceCount=waiting.length;
 searchPage();searchMore(true);
}
function searchPage(){
 const signal=screen('search');searching=false;
 const filter=btn(src(state.settings.source)?.name||'多源搜索',chooseSource,'textbtn short-source','books');
 const main=box('page',box('bar',ic('back','返回书架',back),el('h2','line','搜索结果'),filter),searchForm(query));
 const info=box('searchnote');info.id='summary';info.setAttribute('role','status');
 const results=box('list');results.id='results';
 const more=box('wrap');more.id='more';
 main.append(info,results,more);app.append(main);drawResults(true);return signal;
}
function rowButton(info){
 const r=btn('',()=>{push();showToc(book(info.id)||info)},'row');
 const text=el('span','title');text.append(el('strong','',info.name),small([info.author,src(info.source)?.name].filter(Boolean).join(' · ')));
 r.append(cover(info),text);if(book(info.id))r.append(small('在书架'));r.append(icon('right',17));
 return r;
}
function drawResults(reset=false){
 if(route!=='search')return;
 const results=$('#results'),info=$('#summary'),more=$('#more');
 let summary=(rowResults.length?rowResults.length+' 条结果':'暂无匹配');
 if(searching)summary='正在搜索 · 已查 '+finished+' / '+sourceCount+' 个书源';
 else if(finished)summary+=' · 已查 '+finished+' 个书源';
 if(searchFaults&&!searching)summary+='，'+searchFaults+' 个暂不可用';
 if(sourceCount===1&&searchFaults)summary=searchErrors[0]||'当前书源暂不可用，请更换书源';
 info.replaceChildren();if(searching)info.append(spinner(),'  ');info.append(summary);
 if(reset)results.replaceChildren();
 if(!searching&&window.scrollY<100){
  rowResults.sort((a,b)=>Number(b.name===query)-Number(a.name===query));results.replaceChildren();
 }
 const fragment=document.createDocumentFragment();
 for(const b of rowResults.slice(results.childElementCount,visible))fragment.append(rowButton(b));
 results.append(fragment);more.replaceChildren();
 if(rowResults.length>visible)more.append(btn('显示更多结果',()=>{visible+=40;drawResults()},'second wide'));
 if(searching)more.append(btn('停止搜索',()=>{controller.abort();controller=new AbortController();searching=false;drawResults()},'textbtn wide'));
 else if(waiting.length)more.append(btn('搜索更多书源（剩余 '+waiting.length+' 个）',()=>searchMore(false),'textbtn wide'));
 else if(sourceCount===1)more.append(btn('换成多源搜索',()=>{state.settings.source=0;touch();runSearch(query)},'second wide'));
 else if(!rowResults.length)more.append(btn('重新搜索',()=>runSearch(query),'second wide','refresh'));
}
async function searchMore(first){
 if(searching)return;
 const signal=controller.signal,queue=waiting,active=new Set();searching=true;drawResults();
 const cancel=()=>{queue.unshift(...active);active.clear()};
 signal.addEventListener('abort',cancel,{once:true});
 let remaining=first?6:12;
 async function worker(){
  while(!signal.aborted&&waiting.length&&remaining>0){
   const source=waiting.shift();active.add(source);remaining--;
   try{
    const {results}=await api('search',{source,key:query},signal,16500);
    if(signal.aborted)return;
    for(const r of results){
      const id='b'+source+'-'+hash(r.url).toString(36)+'-'+hash([...r.url].reverse().join('')).toString(36);
      if(rowResults.some(x=>x.id===id))continue;
      rowResults.push({id,name:r.name,author:r.author||'',source,url:r.url});
    }
   }catch(e){
    if(signal.aborted)return;
    searchFaults++;searchErrors.push(e.message);
   }
   active.delete(source);finished++;drawResults();
  }
 }
 await Promise.all([worker(),worker(),worker()]);signal.removeEventListener('abort',cancel);
 if(!signal.aborted){searching=false;drawResults()}
}
function addBook(b){
 if(book(b.id))return book(b.id);
 if(state.shelf.length>=1500){toast('书架已满，请先移除部分书籍');return null}
 const item={id:b.id,name:b.name,author:b.author||'',source:b.source,url:b.url,updated:Date.now(),bookmarks:[]};
 state.shelf.unshift(item);emptyOK=false;touch(0);return item;
}
const dirs=new Map();
async function catalogue(info,signal){
 if(dirs.has(info.id))return dirs.get(info.id);
 const {chapters}=await api('toc',{source:info.source,url:info.url},signal,39000);
 if(!chapters?.length)throw Error('暂未找到可读章节，请换本书或换个书源');
 if(!signal.aborted){
  if(dirs.size>=10)dirs.delete(dirs.keys().next().value);
  dirs.set(info.id,chapters);
 }
 return chapters;
}
function failed(e,retry,info){
 const d=box('empty-state',el('p','',e.message),btn('重试',retry,'second','refresh'));
 d.append(btn('用其他书源搜索',()=>{
   state.settings.source=0;touch();runSearch(info.name);
 },'textbtn wide'));return d;
}
function bookPanel(b){
 const copy=box('copy',small(src(b.source)?.name||''),el('h2','',b.name),el('p','sub',b.author||''));
 return box('hero bookpanel',cover(b),copy);
}
async function showToc(info){
 const signal=screen('toc',info);
 const nav=box('bar',ic('back','返回',back),el('h2','line','书籍详情'));
 const page=box('page',nav,bookPanel(info));app.append(page);
 const panel=box('actions');
 const refreshAction=()=>{
  const saved=book(info.id);
  const launch=btn(saved?.total?'继续阅读':'开始阅读',()=>{
   push();read(info,saved?.chapter||0,saved?.progress||0);
  },'primary');
  panel.replaceChildren(saved?btn('移出书架',()=>askRemove(info),'second'):btn('加入书架',()=>{
   if(addBook(info)){refreshAction();toast('已加入书架')}
  },'second','plus'),launch);
 };
 refreshAction();page.append(panel);
 const body=box('list',box('empty-state',spinner(),' 正在获取目录…'));page.append(body);
 const refresh=ic('refresh','刷新目录',()=>{dirs.delete(info.id);showToc(info)});
 nav.append(refresh);
 try{
  const chapters=await catalogue(info,signal);
  if(signal.aborted)return;
  body.replaceChildren(...directory(info,chapters,false));
 }catch(e){if(!signal.aborted)body.replaceChildren(failed(e,()=>showToc(info),info))}
}
function directory(b,chapters,inside){
 const dir=el('div','list'),saved=book(b.id);
 const field=el('input');field.type='search';field.placeholder='查找章节名或序号';field.setAttribute('aria-label','筛选章节');
 const bar=box('field',icon('find',18),field);
 let reverse=false,marks=false,shown=0;
 const toggles=box('choices');
 const head=box('headrow',toggles,spacer());
 const set=(m)=>{marks=m;field.value='';render()};
 const chaptersTab=btn('目录 '+chapters.length,()=>set(false)),marksTab=btn('书签',()=>set(true));
 toggles.append(chaptersTab,marksTab);
 const cur=btn('定位',null,'textbtn');
 const sort=ic('reverse','切换正序或倒序',()=>{reverse=!reverse;render()});
 head.append(cur,sort);
 const list=box('scroll',dir);
 const all=chapters.map((r,i)=>({chapter:i,title:r.name}));
 function render(center=false){
  dir.replaceChildren();shown=0;
  chaptersTab.classList.toggle('active',!marks);marksTab.classList.toggle('active',marks);
  cur.hidden=marks||!saved?.total;sort.hidden=marks;
  const key=field.value.trim().toLowerCase();
  let entries=marks?[...(saved?.bookmarks||[])]:all.slice();
  if(key)entries=entries.filter(m=>m.title.toLowerCase().includes(key)||String(m.chapter+1)===key);
  if(!marks&&reverse)entries.reverse();
  if(!entries.length)dir.append(el('p','empty-state',marks&&!key?'阅读时轻点书签即可标记':'没有匹配的章节'));
  const more=btn('加载更多章节',()=>append(140),'textbtn wide');
  function append(count){
   more.remove();
   const frag=document.createDocumentFragment();
   for(const m of entries.slice(shown,shown+count)){
    const active=saved?.chapter===m.chapter;
    const row=btn('',()=>{
     if(inside)closeSheet();else push();
     if(marks)read(b,m.chapter,m.progress);
     else if(inside&&active){if(!$('#prose'))read(b,m.chapter,saved.progress)}
     else read(b,m.chapter,active?saved.progress:0);
    },'row'+(active?' active':''));
    row.append(el('span','',m.title));
    if(marks){
      row.append(small(Math.round(m.progress*100)+'%'));
      const remove=ic('close','删除书签',()=>{
       const live=book(b.id);
       if(live)live.bookmarks=live.bookmarks.filter(item=>item!==m);
       if(saved&&saved!==live)saved.bookmarks=saved.bookmarks.filter(item=>item!==m);
       touch();render();syncMark();
      });
      frag.append(box('headrow',row,remove));
    }else{
     if(active)row.append(icon('check',18));
     frag.append(row);
    }
   }
   shown+=count;dir.append(frag);if(entries.length>shown)dir.append(more);
  }
  // Limit the initial DOM even for novels with tens of thousands of chapters.
  if((inside||center)&&!marks&&saved?.total&&!key){
   const start=Math.max(0,entries.findIndex(x=>x.chapter===saved.chapter)-60);
   if(start){
    shown=start;
    const earlier=btn('加载前面的章节',()=>{
     const anchor=earlier.nextElementSibling;
     const y=anchor.getBoundingClientRect().top;
     const tail=[...dir.children].slice(1),end=shown;
     const nextStart=Math.max(0,first-140),count=first-nextStart;
     dir.replaceChildren();shown=nextStart;append(count);
     if(nextStart)dir.prepend(earlier);
     first=nextStart;more.remove();dir.append(...tail);shown=end;
     const delta=anchor.getBoundingClientRect().top-y;
     if(inside)list.scrollTop+=delta;else window.scrollBy(0,delta);
    },'textbtn wide');
    let first=start;
    dir.append(earlier);
   }
  }
  append(140);
  if(inside)list.scrollTop=0;
 }
 field.oninput=()=>render();
 function centerChapter(){
  const n=dir.querySelector('.active');
  if(!n)return;
  if(inside)list.scrollTop+=n.getBoundingClientRect().top-list.getBoundingClientRect().top-list.clientHeight/2+24;
  else n.scrollIntoView({block:'center'});
 }
 cur.onclick=()=>{marks=false;field.value='';render(true);centerChapter()};
 render();
 if(inside)requestAnimationFrame(centerChapter);
 return [head,bar,list];
}
let progressTimer,controlsTimer,resizeTimer,placing=false;
function fraction(){
 const prose=$('#prose');if(!prose)return 0;
 const visibleHeight=window.innerHeight,remaining=document.documentElement.scrollHeight-visibleHeight;
 if(remaining<=5)return 0;
 return Math.round(10000*clamp(window.scrollY/remaining,0,1))/10000;
}
function remember(){
 if(route!=='read'||placing||!$('#prose')||!user||conflicts.length)return;
 const b=book(current.id);if(!b||b.chapter!==current.chapter)return;
 const p=fraction();if(Math.abs(p-b.progress)<.00015)return;
 b.progress=p;b.updated=Date.now();touch(1600);
}
function locate(p=0){
 placing=true;
 const token=controller;
 const scroll=()=>{
  window.scrollTo(0,Math.max(0,document.documentElement.scrollHeight-window.innerHeight)*p);
  html.style.setProperty('--progress',String(p));
 };
 scroll();requestAnimationFrame(()=>{if(token===controller){scroll();placing=false}});
}
function size(){
 html.style.setProperty('--size',clamp(state.settings.size||20,15,34)+'px');
 html.style.setProperty('--typeface',state.settings.font==='sans'?'var(--sans)':'var(--serif)');
}
function prefs(){
 const field=box('controls',el('span','','字号'),spacer());
 const label=el('strong');
 function zoom(n){
  const p=fraction();
  state.settings.size=clamp((state.settings.size||20)+n,15,34);
  label.textContent=state.settings.size;
  smallFont.disabled=state.settings.size<=15;bigFont.disabled=state.settings.size>=34;
  if(n){size();touch();locate(p)}
 }
 const smallFont=btn('A−',()=>zoom(-1),'icon'),bigFont=btn('A+',()=>zoom(1),'icon large');
 smallFont.setAttribute('aria-label','减小字号');bigFont.setAttribute('aria-label','增大字号');
 field.append(smallFont,label,bigFont);zoom(0);
 const font=box('choices');
 for(const [key,name]of [['serif','宋体'],['sans','黑体']]){
  const item=btn(name,()=>{
   const p=fraction();state.settings.font=key;size();touch();locate(p);
   [...font.children].forEach(x=>x.classList.toggle('active',x===item));
  },key==='serif'?'serif':'');
  item.classList.toggle('active',(state.settings.font||'serif')===key);font.append(item);
 }
 const themes=box('controls',el('span','','背景'),spacer());
 for(const [key,name]of [['paper','暖纸'],['light','纯白'],['sage','青绿'],['ink','夜间']]){
  const item=btn('',()=>{
    state.settings.theme=key;setTheme(key);touch();themes.querySelectorAll('.dot').forEach(x=>x.classList.toggle('selected',x===item));
  },'dot');
  if(key==='paper')item.style.setProperty('--paper','#f9f5ed');
  item.dataset.theme=key;item.setAttribute('aria-label',name);item.title=name;
  item.classList.toggle('selected',(state.settings.theme||'paper')===key);themes.append(item);
 }
 openSheet('阅读设置',box('scroll',field,box('controls','字体',spacer(),font),themes));
}
function syncMark(){
 const b=current&&book(current.id),toggle=$('#bookmark');if(!toggle||!b)return;
 const idx=(b.bookmarks||[]).findIndex(m=>m.chapter===b.chapter&&Math.abs(m.progress-fraction())<.0125);
 toggle.replaceChildren(icon('mark',22,idx>=0));toggle.setAttribute('aria-label',idx>=0?'移除书签':'添加书签');
 toggle.setAttribute('aria-pressed',String(idx>=0));return idx;
}
function mark(){
 const b=book(current.id);if(!b||!$('#prose'))return;
 const idx=syncMark();
 if(idx>=0){b.bookmarks.splice(idx,1);toast('书签已移除')}
 else{
  b.bookmarks=b.bookmarks||[];
  b.bookmarks.unshift({chapter:b.chapter,title:b.title,progress:fraction()});toast('已加入书签');
 }
 syncMark();touch(0);
}
function changeChapter(offset){
 const n=current.chapter+offset;
 if(n>=0&&n<current.chapters.length)read(current,n,0);
}
function toggleControls(){
 const sel=window.getSelection();
 if(!sel||sel.isCollapsed)document.body.classList.toggle('reading');
}
function tools(top,...items){
 return box('rails '+(top?'top':'bottom'),box('tools',...items));
}
async function read(info,index=0,progress=0){
 const context={id:info.id,name:info.name,source:info.source,author:info.author,url:info.url,chapter:index};
 const signal=screen('read',context);placing=false;
 const head=tools(true,ic('back','返回',back),el('span','line',info.name),ic('books','书籍详情',()=>{
   if(trail.at(-1)?.route==='toc')back();else showToc(context);
 }));
 const article=el('article','chapter');
 article.append(box('empty-state',spinner(),' 正在翻开书页…'));app.append(head,article);
 try{
  const chapters=await catalogue(context,signal);if(signal.aborted)return;
  const old=book(info.id);
  if(old&&index===old.chapter&&old.title&&chapters[index]?.name!==old.title){
   const i=chapters.findIndex(ch=>ch.name===old.title);if(i>=0)index=i;
  }
  if(!chapters[index])throw Error('目录已变化，请重新选择章节');
  context.chapters=chapters;context.chapter=index;
  const {text}=await api('chapter',{source:info.source,url:chapters[index].url},signal,49000);
  if(signal.aborted)return;
  if(!text||!text.trim())throw Error('当前章节暂无正文，请稍后再试');
  const b=addBook(context);if(!b)throw Error('请先清理书架空间');
  Object.assign(b,{chapter:index,progress:progress||0,title:chapters[index].name,total:chapters.length,updated:Date.now()});
  touch(200);
  const prose=el('div');prose.id='prose';
  for(const paragraph of text.split(/\r?\n/)){
   const clean=paragraph.trim();if(clean)prose.append(el('p','',clean));
  }
  const heading=el('h1','',b.title);
  article.replaceChildren(small('第 '+(index+1)+' / '+chapters.length+' 章'),heading,prose);
  prose.onclick=toggleControls;
  const prev=btn('上一章',()=>changeChapter(-1),'second');
  const next=btn('下一章',()=>changeChapter(1),'primary');
  const prevTiny=ic('left','上一章',()=>changeChapter(-1)),nextTiny=ic('right','下一章',()=>changeChapter(1));
  prev.disabled=prevTiny.disabled=index===0;
  next.disabled=nextTiny.disabled=index===chapters.length-1;
  if(next.disabled)next.textContent='已到末章';
  const tail=box('read-end',prev,next);
  article.append(tail);
  const save=ic('mark','添加书签',mark);save.id='bookmark';
  const chapterList=btn('目录',()=>openSheet(context.name,...directory(context,chapters,true)),'','menu');
  app.append(box('meter'),tools(false,prevTiny,chapterList,save,btn('设置',prefs,'','type'),nextTiny));
  size();locate(progress);syncMark();
  document.title=b.title+' · '+b.name;
 }catch(e){
  if(signal.aborted)return;
  article.replaceChildren(failed(e,()=>read(context,index,progress),context));
  if(context.chapters)article.append(btn('选择其他章节',()=>openSheet(context.name,...directory(context,context.chapters,true)),'textbtn wide','menu'));
 }
}
let oldWidth=window.innerWidth;
window.addEventListener('resize',()=>{
 if(oldWidth===window.innerWidth)return;
 oldWidth=window.innerWidth;clearTimeout(resizeTimer);
 if(route!=='read'||!$('#prose'))return;
 const before=book(current.id)?.progress||0,token=controller;placing=true;
 resizeTimer=setTimeout(()=>{if(token===controller)locate(before)},90);
});
window.addEventListener('scroll',()=>{
 if(route!=='read'||placing||!$('#prose'))return;
 html.style.setProperty('--progress',String(fraction()));
 clearTimeout(progressTimer);progressTimer=setTimeout(()=>{remember();syncMark()},160);
},{passive:true});
window.addEventListener('online',()=>{if(user&&dirty)flush()});
function background(){if(user){remember();if(dirty)flush()}}
document.addEventListener('visibilitychange',()=>{if(document.hidden)background()});
window.addEventListener('pagehide',background);
window.addEventListener('pageshow',async e=>{
 if(!e.persisted||!user||dirty)return;
 try{
  const d=await api('session');
  if(d.user!==user||d.revision!==revision){reset();start(d)}
 }catch(e){if(user)toast(e.message)}
});
if('serviceWorker'in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>{});
api('session',undefined,null,9000).then(start).catch(e=>{
 if(e.status!==401)$('#error').textContent=e.message;
}).finally(loginReady);
})();
