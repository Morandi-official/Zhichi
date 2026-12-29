// Shared browsing is a view model. Only the local UI templates create content.
// No HTML, URLs, scripts, arbitrary selectors or synthetic input cross the wire.
import {gameOrder} from './game-order.js'
import {mountDay} from './day.js'
import * as ui from './views.js'
import {catalog} from './catalog.js'
import {icon as I,esc as E} from './platform.js'
import {life,badges,trophies} from './progress.js'
import {storage} from './storage.js'
import {suites} from './score-index.js'
import {timing} from './timings.js'
import {cabinet} from './games/flash/cabinet.js'
import {layout,paint,overprint} from './games/flash/pad.js'
import {stickSize} from './games/flash/custom.js'
import {isTablet} from './games/flash/tablet.js'

const unavailable=()=>'<section class="mi-idle">搭档正在阅读，返回大厅后继续跟随</section>'
const ids=Object.keys(catalog),routes={home:ui.home,detail:ui.detail,friends:ui.friends,lobby:ui.lobby,my:ui.my,studio:ui.studio,storage,day:ui.day,reader:unavailable}
const filters=['all','coop','versus','classic','fav'],quality=['auto','low','high']
const flags=['music','sfx','haptic','reduce','fps30','perf']
const sheets=['gameOrder','join','profile','settings','how','badge','practice','myths','picture','arrange','leave','exit','overwrite','resume','menu','emotes','error']
const targets='button,input,summary,canvas,select',encoder=new TextEncoder()
const rotatedPad=el=>el.tagName==='CANVAS'&&el.closest('.ba-turned,.fa-box.turned,.mi-turned')
const bounded=(x,max=99999999)=>Number.isSafeInteger(x)?Math.min(max,Math.max(0,x)):0
const str=(x,n=64)=>typeof x==='string'?Array.from(x).slice(0,n).join(''):''
const list=(x,n=24)=>Array.isArray(x)?x.slice(0,n):[]
const game=x=>typeof x==='string'&&Object.hasOwn(catalog,x)?x:null
const mask=(values,test)=>values.reduce((m,v,i)=>m|(test(v,i)?1<<i:0),0)
const marked=(mask,i)=>!!(bounded(mask)&(1<<i))
const norm=x=>bounded(Math.round(x*1000),1000),ratio=x=>bounded(x,1000)/1000
const q=(root,s)=>root?.querySelector(s)
const all=(root,s)=>Array.from(root?.querySelectorAll(s)||[])
const label=(root,s,n=64)=>str(q(root,s)?.textContent,n)
const put=(root,s,text)=>{const el=q(root,s);if(el)el.textContent=text}
const val=(root,s)=>Number(q(root,s)?.value)||0
const fraction=(el,axis='Top')=>{const dim=axis==='Top'?'Height':'Width';return el?norm(el['scroll'+axis]/Math.max(1,el['scroll'+dim]-el['client'+dim])):0}
const size=x=>encoder.encode(JSON.stringify(x)).length
const sections=['.scroll','.order-list,.sheet:not(.game-order),.ba-tools,.fa-tools','.snaprow,.tabs,#playlists']
const songs=suites['menu-0'],lengths=timing['menu-0'][2]
const modes=['顺序播放','随机播放','单曲循环']
const parts=['钢琴与长笛','拨弦与木管','单簧管与大提琴','竖琴与双簧管','圆号与长笛','钢琴与竖琴']
const time=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')
const subtitle=n=>'旷野组曲 · '+parts[n]
function studioState(page){
 const playlist=q(page,'[data-track="@heart"].active')?1:0
 const track=Math.max(0,songs.indexOf(label(page,'#tune')))
 const likes=all(page,'.cut').filter(x=>playlist||q(x,'svg')).map(x=>songs.indexOf(label(x,'b'))).filter(x=>x>=0)
 return [track,playlist,likes,modes.indexOf(q(page,'.diskmode')?.ariaLabel),q(page,'.spinning')?1:q(page,'#listen .spin')?2:0,
   q(page,'#likeTrack.like')?1:0,val(page,'#needle')]
}
function studioView(page,snapshot){
 const [n,filter,favs,mode,on,liked,pos]=list(snapshot)
 const i=bounded(n,5),likes=list(favs,6).filter(j=>Number.isInteger(j)&&j>=0&&j<songs.length)
 const keys=filter?likes:songs.map((_,j)=>j)
 const active=bounded(mode,2)
 q(page,'#songArt').style.backgroundImage='url("art/studio/0.webp")'
 put(page,'#tune',songs[i]);put(page,'#where',subtitle(i))
 q(page,'#likeTrack').innerHTML=I('heart',25,!!liked)
 q(page,'#likeTrack').classList.toggle('like',!!liked)
 q(page,'#listen').innerHTML=on===2?'<i class="spin"></i>':I(on?'pause':'play',25,true)
 q(page,'.diskmode').innerHTML=I(['loop','shuffle','repeat'][active],22)
 q(page,'.studio').classList.toggle('spinning',on===1)
 q(page,'#playlists').innerHTML=['全部',I('heart',14,true)+' 收藏'].map((t,j)=>'<button class="'+(j===Number(!!filter)?'active':'')+'">'+t+'</button>').join('')
 put(page,'#mixname',filter?'我的收藏':'旷野组曲');put(page,'#mixmeta',keys.length+' 首')
 q(page,'#cuts').innerHTML=keys.map((k,j)=>'<button class="cut'+(k===i?' current':'')+'"><span class="cutnumber">0'+(j+1)+'</span><i class="levels"><i></i><i></i><i></i><i></i></i><span><b>'+E(songs[k])+'</b><small>'+E(subtitle(k))+'</small></span>'+(likes.includes(k)?I('heart',15,true):'')+'<small>'+time(lengths[k])+'</small></button>').join('')||'<p class="empty small">点亮歌名旁的爱心，收藏喜欢的曲目</p>'
 put(page,'#dur',time(lengths[i]));seek(page,i,pos)
}
function seek(page,i,pos){
 const needle=q(page,'#needle'),t=ratio(pos)
 needle.value=Math.round(t*1000);needle.style.setProperty('--done',t*100+'%')
 put(page,'#at',time(t*lengths[bounded(i,5)]))
}
const memoryIds=[...ids,'watch','call','christmas']
function profileState(page){
 const d=life(),b=d.bond
 return [d.level,d.xp-d.base,d.need-d.base,b.seconds,b.days,Object.keys(b.by).length,
  mask(badges,(_,i)=>d.badges.includes(i)),+!!q(page,'.awards[open]'),
  b.recent.slice(0,8).map(x=>[memoryIds.indexOf(x.id),...x.day.split('-').slice(-2).map(Number),x.seconds])]
}
function span(t){
 const n=bounded(t),m=Math.floor(n/60)
 return m===0?n+'秒':m<60?m+'分':Math.floor(m/60)+'时'+(m%60?m%60+'分':'')
}
function profileView(page,data){
 const [level,xp,needed,seconds,days,count,earned,open,hist]=list(data)
 put(page,'.profile p','等级 '+bounded(level)+' · 星光 '+bounded(xp)+' / '+bounded(needed))
 q(page,'.strip b').style.width=Math.min(100,100*bounded(xp)/Math.max(1,bounded(needed)))+'%'
 all(page,'.numbers strong').forEach((el,i)=>{el.textContent=[span(seconds),bounded(days),bounded(count)][i]})
 q(page,'.awards').open=!!open
 const unlocked=badges.filter((_,i)=>marked(earned,i)).length
 q(page,'.awards summary small').innerHTML=unlocked+' / '+badges.length+I('right',18)
 all(page,'.medals button').forEach((el,i)=>el.classList.toggle('lit',marked(earned,i)))
 const rows=list(hist,8).map(row=>{
  const [j,m,d,t]=list(row)
  const k=Number.isInteger(j)?memoryIds[j]:null,g=catalog[k]
  const title=g?.name||({watch:'一起看',call:'视频通话',christmas:'星愿圣诞'})[k]||'曾一起玩过'
  const art=g?ui.img(k,'thumb'):'<i class="thumb together-icon">'+I(k==='watch'?'play':'heart',24)+'</i>'
  const tag=g?'button':'div'
  return '<'+tag+' class="change">'+art+'<div><b>'+E(title)+'</b><small>'+bounded(m,12)+' 月 '+bounded(d,31)+' 日</small></div><span>'+span(t)+'</span></'+tag+'>'
 }).join('')
 q(page,'.history,.empty.small').outerHTML=rows?'<div class="panel history">'+rows+'</div>':'<p class="empty small">和伙伴一起度过的时光，会留在这里</p>'
}
// Only what is already in the storage view. In particular there is no
// localStorage enumeration, native cache access or deletion handler here.
const storeNames=[...ids.map(k=>catalog[k].name),'音乐阁','原作引擎','其他组件']
const colors=['#a697ff','#64dbe8','#fe8bbf','#65badc','#f39679','#dda8fc','#a7d964','#ffc669','#7bcde8','#68e5bc','#819efb','#8d91ad']
function storeState(page){
 const rows=all(page,'.ds-item:not(.ds-lock)'),dialog=q(page,'dialog[open]')
 const visible=rows.filter(x=>{const a=x.getBoundingClientRect();return a.bottom>=0&&a.top<innerHeight})
 return [all(page,'.ds-legend b').map(x=>str(x.textContent,12)),label(page,'.ds-ring strong',12),
    label(page,'.ds-cache strong',12),label(page,'.ds-local .ds-heading small',32),label(page,'.ds-lock span',12),
    visible.slice(0,14).map(x=>{const n=label(x,'b',20),i=storeNames.indexOf(n);return [i===-1?n:i,label(x,'small',22),label(x,'span',12)]}),
    dialog?[label(dialog,'h2',18),label(dialog,'p',76),label(dialog,'[data-store=confirm]',8)]:null,
    rows.length,Math.max(0,rows.indexOf(visible[0]))]
}
function storeView(page,data){
 const [raw,total,cache,count,locked,rows,prompt,n,before]=list(data)
 const sizes=list(raw,12).map(x=>str(x,12)),apk=sizes.length>2
 const names=apk?storeNames:['本机游戏','其他数据']
 const bytes=sizes.map(s=>{const m=/^(\d+(?:\.\d+)?) (B|KB|MB|GB)$/.exec(s);return m?Number(m[1])*1024**['B','KB','MB','GB'].indexOf(m[2]):0})
 let offset=0,full=bytes.reduce((x,y)=>x+y,0)||1
 const arcs=bytes.map((v,i)=>{const l=v/full*100,a=offset;offset+=l;return '<circle cx="60" cy="60" r="52" pathLength="100" stroke="'+colors[i]+'" stroke-dasharray="'+l+' '+Math.max(0,100-l)+'" stroke-dashoffset="'+(-a)+'"/>'}).join('')
 const legend=sizes.map((v,i)=>'<div><i style="background:'+colors[i]+'"></i><span>'+E(names[i])+'</span><b>'+E(v)+'</b></div>').join('')
 const text=x=>E(str(x,40))
 const items=list(rows,14).map(row=>{
  const [i,description,amount]=list(row)
  return '<div class="ds-item"><div><b>'+text(Number.isInteger(i)?storeNames[i]:i)+'</b><small>'+text(description)+'</small></div><span>'+text(amount)+'</span><button>删除</button></div>'
 }).join('')
 const title=apk?'安装包':'本地记录'
 const space=length=>'<div style="height:'+bounded(length,100)*70+'px"></div>'
 q(page,'.ds-grid').innerHTML='<div class="ds-overview"><section class="ds-card ds-summary"><div class="ds-heading"><h3>'+title+'分布</h3><small>估算</small></div>'+
  '<div class="ds-chart"><div class="ds-ring"><svg viewBox="0 0 120 120" fill="none" stroke-width="11">'+arcs+'</svg><div><small>'+title+'</small><strong>'+text(total)+'</strong></div></div><div class="ds-legend">'+legend+'</div></div>'+
  '<p>'+(apk?'包内资源随应用安装，无法单独清理。各项为估算值，实际占用以系统统计为准。':'仅统计当前设备的本地记录。安装包和应用缓存大小需在新版安卓应用中查看。')+'</p></section>'+
  (cache?'<section class="ds-card ds-cache"><div><b>BT 图片缓存</b><strong>'+text(cache)+'</strong></div><button>清缓存</button><p>封面会按需重载，已下载的视频会保留。</p></section><button data-store="system">'+I('pad',19)+'查看系统应用信息'+I('right',18)+'</button>':'')+'</div>'+
  '<div class="ds-local"><section class="ds-card"><div class="ds-heading"><h3>本机游戏记录</h3><small>'+text(count)+'</small></div>'+
  (n?space(before)+items+space(bounded(n)-bounded(before)-list(rows,14).length):'<div class="ds-empty">'+I('save',24)+'暂无可清理的游戏记录</div>')+
  '<div class="ds-item ds-lock"><div><b>'+I('lock',15)+' 其他本地记录</b><small>资料、设置、收藏与成就等</small></div><span>'+text(locked)+'</span><small>只读</small></div></section>'+
  '<p class="ds-note">本地记录按文本大小估算。删除仅影响这台设备，服务器上的联机存档会保留。BT 视频请在 BT 内管理。</p><p class="ds-note ds-warn">请勿在系统中清除应用数据，否则可能丢失身份和存档入口。</p></div>'
 if(Array.isArray(prompt)){
  const el=q(page,'dialog')
  el.innerHTML='<h2>'+text(prompt[0])+'</h2><p>'+E(str(prompt[1],76))+'</p><div><button>取消</button><button>'+text(prompt[2])+'</button></div>'
  el.open=true
 }
}

function panelState(s,dialog,overlay){
 const k=dialog?.kind
 if(!sheets.includes(k))return null
 const p={k}
 if(k==='gameOrder')p.o=gameOrder(dialog.order,ids)
 if(k==='arrange'||k==='practice')p.g=game(dialog.arg)
 if(k==='badge'||k==='picture'||k==='myths')p.i=bounded(Number(dialog.arg),20)
 if(k==='settings'){
  p.b=mask(flags,key=>s.prefs[key]);p.q=quality.indexOf(s.prefs.quality)
  p.l=all(overlay,'.duo-faders input').map(el=>+el.value)
  p.c=bounded(s.perfCount)
  p.v=all(overlay,'.device-vitals b').map(el=>str(el.textContent,32))
  p.o=+!!q(overlay,'.device-vitals[open]')
 }
 if(k==='badge')p.a=+!!q(overlay,'.medals .lit')
 if(k==='profile'){
  p.a=Number(q(overlay,'#profile-form')?.dataset.avatar??s.self.avatar)
  p.gifts=mask(trophies(),x=>x.open);p.h=label(overlay,'#avatar-hint')
 }
 if(k==='leave')p.h=+!!q(overlay,'[data-action=leaveCall]')
 if(k==='arrange'){
   p.a=all(overlay,'[data-control]').findIndex(el=>el.getAttribute('aria-pressed')==='true')
   p.l=val(overlay,'input[type=range]')
   p.try=+!!q(overlay,'.testing');p.move=+!!q(overlay,'.moving')
   p.h=label(overlay,'.ba-tip,.fa-tip')
 }
 return p
}
// Paint only, without installing an editor, emitting button presses or
// applying anyone else's layout to the local player's settings.
function padView(root,k,p){
 const el=root.firstElementChild
 if(!el||!el.clientHeight)return
 const turn=el.clientHeight>el.clientWidth&&!isTablet()
 const w=turn?el.clientHeight:el.clientWidth,h=turn?el.clientWidth:el.clientHeight
 const width=Math.min(3200,Math.round(w*720/h)),panel=cabinet[k]
 const l=panel?panel.fit(width,720,{}):layout(k,width,720,{})
 const keys=k==='blade'?[l.stick,...l.action,l.pause,l.sound]:[l.stick,...l.buttons]
 const names=k==='blade'?['摇杆','攻击','跳跃','必杀','暂停','声音']:keys.map(b=>b.text)
 const sel=bounded(p.a,keys.length-1),selected=keys[sel]
 const level=Math.max(sel?60:0,bounded(p.l,sel?160:100))
 const keySize=sel===0?stickSize(level):level
 selected.r*=Math.min(1.6,Math.max(.6,keySize/100))
 el.innerHTML='<div class="mi-pad '+(turn?'mi-turned':'')+'"><canvas></canvas>'+
  '<section class="ba-tools '+(p.try?'testing':'')+'" '+(p.move?'hidden':'')+'><header><h2>按键布局</h2><button class="ba-try">'+(p.try?'继续调整':'试手感')+'</button></header>'+
  '<div class="ba-options">'+names.map((n,i)=>'<button aria-pressed="'+(i===sel)+'">'+E(n)+'</button>').join('')+'</div>'+
  '<div class="ba-size"><button>−</button><input class="ba-range" type="range" min="'+(sel?60:0)+'" max="'+(sel?160:100)+'" value="'+level+'"><button>＋</button><output>'+level+'%</output></div>'+
  '<p class="ba-tip">'+E(str(p.h))+'</p><div class="ba-footer"><button>取消</button><button>恢复默认</button><button class="ba-save">保存</button></div></section></div>'
 const box=q(el,'.mi-pad'),canvas=q(box,'canvas'),pic=new Image(),tools=q(box,'.ba-tools')
 box.style.width=w+'px';box.style.height=h+'px'
 q(box,'input').style.setProperty('--fill',(sel?level-60:level)+'%')
 if(k==='blade'){
  box.classList.add('ba-box')
  box.classList.toggle('small',w<680||h<310)
 }else{
  for(const control of all(box,'[class^="ba-"]'))control.className=control.className.replace('ba-','fa-')
  q(tools,'header').className='fa-head'
  q(tools,'.fa-options').classList.toggle('two',keys.length===4)
  const zoom=Math.min(2.85,Math.max(1,Math.min(w,h)/580))
  const extent=Math.min(344,Math.max(216,w*.38/zoom),(w-10)/zoom)
  tools.style.setProperty('--fa-zoom',zoom)
  tools.style.setProperty('--fa-width',extent+'px')
  tools.style.setProperty('--fa-ink',panel?.tint||'#76e7ff')
  tools.style.left='50%';tools.style.top='50%';tools.style.maxHeight=(h-10)/zoom+'px'
  tools.classList.toggle('small',extent<264||h/zoom<300)
 }
 canvas.width=width;canvas.height=720
 const ctx=canvas.getContext('2d'),fx={mem:{},solo:true}
 function draw(){
  if(!canvas.isConnected)return
  paint(ctx,k,fx,l,{host:true,latency:0,sound:true})
  if(pic.naturalWidth)ctx.drawImage(pic,l.x,l.y,l.w,l.h)
  ctx.fillStyle='#06091e84';ctx.fillRect(0,0,width,720)
  overprint(ctx,l,fx,!p.try)
  if(!p.try){
   ctx.beginPath();ctx.arc(selected.x,selected.y,selected.r+8,0,2*Math.PI)
   ctx.strokeStyle='#ffecaa';ctx.lineWidth=4;ctx.stroke()
  }
 }
 pic.onload=draw;pic.src='previews/'+k+'-2.webp';draw()
}
function renderPanel(root,s,p){
 const k=p?.k
 if(!sheets.includes(k)){root.replaceChildren();return}
 const g=game(p.g)
 let arg
 if(k==='arrange'||k==='practice'){
  if(!g||k==='arrange'&&!['ice','blade','slime','papa','box'].includes(g)){root.replaceChildren();return}
  arg=g
 }else if(k==='myths'||k==='picture'||k==='badge')arg=bounded(p.i,k==='picture'?2:k==='myths'?6:badges.length-1)
 if(k==='settings'){
  s.prefs=Object.fromEntries(flags.map((key,i)=>[key,marked(p.b,i)]))
  s.prefs.quality=quality[bounded(p.q,2)];s.perfCount=bounded(p.c)
 }
 if(!s.room&&['leave','menu','how','error'].includes(k)){root.replaceChildren();return}
 if(k==='gameOrder')arg=gameOrder(list(p.o,ids.length),ids)
 root.innerHTML=ui.dialog(s,k,arg,!!p.h)
 if(k==='arrange')padView(root,g,p)
 if(k==='badge')q(root,'.medals span')?.classList.toggle('lit',!!p.a)
 if(k==='profile'){
  put(root,'#avatar-hint',str(p.h))
  all(root,'.pick').forEach((b,i)=>{
    b.classList.toggle('chosen',i===bounded(p.a,19))
    if(i>=8){
     b.querySelector('i')?.remove()
     const locked=!marked(p.gifts,i-8)
     b.classList.toggle('locked',locked)
     if(locked)b.insertAdjacentHTML('beforeend','<i>'+I('lock',14)+'</i>')
    }
  })
  put(root,'.rowtitle h3+small',all(root,'.gifts .pick:not(.locked)').length+' / 12')
 }
 if(k==='settings'){
  const el=q(root,'.device-vitals')
  const vitals=list(p.v,4)
  if(el){
   if(!vitals.length)el.remove()
   else{
    el.open=!!p.o
    all(el,'b').forEach((b,i)=>b.textContent=str(vitals[i],32))
    put(el,'small','房主打开设置时的运行情况')
   }
  }
 }
}
function readable(d){
 if(!d||typeof d!=='object'||Array.isArray(d)||d.v!==1||typeof d.p!=='string'||!Object.hasOwn(routes,d.p))return false
 // Snapshots are small JSON trees. Validate shape before any coercion.
 const ok=(x,h)=>x==null||typeof x==='string'&&x.length<=200||typeof x==='boolean'||
  Number.isSafeInteger(x)||typeof x==='object'&&h<6&&Object.keys(x).length<=36&&
  Object.keys(x).every(k=>/^[a-zA-Z0-9]{1,12}$/.test(k)&&!['constructor','prototype','toString','valueOf'].includes(k)&&ok(x[k],h+1))
 return ok(d,0)&&size(d)<=900
}
function pageState(d,s){
 const own=s.room,room=own&&!own.solo&&Array.isArray(own.players)?{...own,seat:own.host,game:game(d.r)||own.game}:null
 if(d.p==='lobby'&&(!room||!game(room.game)))return null
 const self={name:str(d.u,15),avatar:bounded(d.a,19)}
 const focus=d.f==='tree'?'tree':game(d.f)||ids[0]
 return {page:d.p,cat:filters[bounded(d.c,4)],detail:game(d.g)||game(focus)||ids[0],focus,
   self,room,inCall:true,fav:ids.filter((_,i)=>marked(d.b,i)),prefs:{gameOrder:gameOrder(list(d.o,ids.length),ids)},
   net:'online',ping:d.n===null?null:bounded(d.n,9999),code:room?.code||''}
}
let sharedSheets
function styles(root){
 // Use the installed package's already loaded CSS without a second request
 // or an unstyled first frame. Older WebViews can still use ordinary links.
 const links=all(document,'head link[rel="stylesheet"]').filter(l=>new URL(l.href).origin===location.origin)
 if('adoptedStyleSheets' in root)try{
  sharedSheets??=links.map(link=>{
   const sheet=new CSSStyleSheet({baseURL:link.href})
   sheet.replaceSync(Array.from(link.sheet.cssRules,rule=>rule.cssText).join('\n'))
   return sheet
  })
  root.adoptedStyleSheets=sharedSheets
  return
 }catch{}
 for(const link of links)root.appendChild(link.cloneNode(false))
}
function mount(container){
 const shell=document.createElement('div')
 shell.className='mi-shell';shell.inert=true;shell.setAttribute('aria-hidden','true')
 const root=shell.attachShadow({mode:'open'})
 // Reuse packaged sheets, including responsive breakpoints and SVG artwork.
 // A separate tree keeps all IDs, forms, actions and call controls isolated.
 styles(root)
 const view=document.createElement('div');view.className='mi-view'
 view.innerHTML='<div id="pages"></div><div id="overlays"></div><div id="toast"></div><i class="mi-pointer" hidden></i><i class="mi-pointer" hidden></i>'
 root.appendChild(view);container.appendChild(shell)
 return {shell,view,pages:q(view,'#pages'),panels:q(view,'#overlays'),tips:all(view,'.mi-pointer')}
}

export class Mirror{
 constructor(container,uiState,dialog){
  this.container=container;this.s=uiState;this.dialog=dialog
  this.points=new Map();this.closed=false;this.serial=0
 }
 observe(){
  const pointer=e=>{
   const done=e.type==='pointerup'||e.type==='pointercancel'
   if(e.type==='pointerdown'){
    if(!e.target?.closest?.('#pages,#overlays'))return
    if(this.points.size>=2){
     const previous=[...this.points].find(([,p])=>p.end)
     if(previous)this.points.delete(previous[0]);else return
    }
    this.points.set(e.pointerId,{serial:this.serial=1+this.serial%65000,button:e.target.closest(targets)})
   }
   const pt=this.points.get(e.pointerId)
   if(!pt||pt.end)return
   pt.x=e.clientX;pt.y=e.clientY
   if(done)pt.end=performance.now()+210
  }
  const events=['pointerdown','pointermove','pointerup','pointercancel']
  const blur=()=>this.points.clear()
  for(const name of events)window.addEventListener(name,pointer,{capture:true,passive:true})
  window.addEventListener('blur',blur)
  this.unlisten=()=>{
   for(const name of events)window.removeEventListener(name,pointer,true)
   window.removeEventListener('blur',blur);blur()
  }
 }
 // A one-shot observer runs after layout and before presentation. Use
 // the actual new root, not the unchanged outer viewport. Either side can
 // discard an obsolete snapshot, even if its observer is already queued.
 afterProfileLayout(root,apply){
  this.cancelProfileLayout()
  if(!root||!window.ResizeObserver)return false
  const task=this.layoutTask=new ResizeObserver(()=>{
   if(this.layoutTask!==task)return
   this.cancelProfileLayout()
   if(!this.closed&&root.isConnected)apply()
  })
  this.layoutRoot=root
  task.observe(root)
  return true
 }
 cancelProfileLayout(){
  this.layoutTask?.disconnect()
  this.layoutTask=this.layoutRoot=null
 }
 read(){
  if(this.layoutTask){
   if(this.layoutRoot.isConnected)return null
   this.cancelProfileLayout()
  }
  const s=this.s
  if(this.closed||!Object.hasOwn(routes,s.page))return null
  if(!this.unlisten)this.observe()
  const page=document.getElementById('pages'),overlay=document.getElementById('overlays')
  if(!page||!overlay)return null
  // Recreate published moments through the viewer's existing pair access.
  // Never serialize post IDs, text, photos, credentials or editor contents.
  if(s.page==='day'){
   const el=q(page,'#mo-scroll')
   return {v:1,p:'day',y:[fraction(el)],date:el?.dataset.dayFilter||''}
  }
  if(s.page==='reader')return {v:1,p:'reader'}
  const modal=panelState(s,this.dialog?.(),overlay)
  const d={v:1,p:s.page,f:s.focus,g:s.detail,c:filters.indexOf(s.cat),b:mask(ids,x=>s.fav.includes(x)),o:gameOrder(s.prefs?.gameOrder,ids),
    r:s.room?.game||null,n:s.ping==null?null:bounded(Math.round(s.ping),9999),
    a:s.self.avatar,u:str(s.self.name,15)}
  if(modal)d.m=modal
  const field=q(overlay,'#name,#code')||q(page,'#code')
  if(field)d.input=str(field.value,56)
  if(s.page==='detail')d.z=bounded(life().games[s.detail]?.count)
  if(s.page==='my')d.z=profileState(page)
  if(s.page==='studio')d.z=studioState(page)
  if(s.page==='storage')d.z=storeState(page)
  const t=q(document,'#toast.on')
  if(t)d.t=str(t.textContent,48)
  d.y=sections.map((sel,i)=>fraction(q(i===1?overlay:page,sel),i===2?'Left':'Top'))
  const pane=modal||q(page,'dialog[open]')?q(page,'dialog[open]')||overlay:page
  const elements=all(pane,targets),selected=elements.indexOf(document.activeElement)
  if(selected>=0)d.k=selected
  for(const [id,pt] of this.points){
   if(pt.end<performance.now()){this.points.delete(id);continue}
   const index=elements.indexOf(pt.button),r=index<0?null:pt.button.getBoundingClientRect()
   const point=[pt.serial,norm(pt.x/innerWidth),norm(pt.y/innerHeight),+!!pt.end]
   if(r&&r.width&&r.height&&pt.x>=r.left&&pt.x<=r.right&&pt.y>=r.top&&pt.y<=r.bottom){
    // The same controller can sit rotated on a phone and upright on a tablet.
    const x=(pt.x-r.left)/r.width,y=(pt.y-r.top)/r.height
    if(rotatedPad(pt.button))point.push(index,norm(y),norm(1-x))
    else point.push(index,norm(x),norm(y))
   }
   ;(d.h??=[]).push(point)
  }
  if(size(d)>900){
   delete d.t
   if(s.page==='storage')while(d.z[5].length&&size(d)>900)d.z[5].pop()
   if(size(d)>900)delete d.input
   if(size(d)>900)delete d.h
   if(size(d)>900)delete d.z
  }
  return size(d)<=900?d:null
 }
 apply(d){
  if(this.closed||!readable(d))return false
  const s=pageState(d,this.s)
  if(!s)return false
  if(!this.shell){
   Object.assign(this,mount(this.container))
   this.resize=()=>{
    if(this.closed||!this.snapshot)return
    if(this.snapshot.m?.k==='arrange')this.panelKey=''
    this.apply(this.snapshot)
   }
   if(window.ResizeObserver){
    this.watch=new ResizeObserver(this.resize);this.watch.observe(this.container)
   }else window.addEventListener('resize',this.resize)
   for(const link of all(this.shell.shadowRoot,'link'))link.onload=this.resize
  }
  const {pages,panels,view}=this
  const z=d.p==='studio'?list(d.z,6):d.z
  const room=d.p==='lobby'?s.room:null
  const pageKey=JSON.stringify([d.p,d.f,d.g,d.c,d.b,d.o,d.a,d.u,z,!!s.room,room?.game,room?.players,room?.save,room?.restore])
  const fresh=this.pageKey!==pageKey
  if(fresh){
    this.day?.();this.day=null
    pages.innerHTML=routes[d.p](s)
    if(d.p==='day'){
     const target=q(pages,'#day')
     if(this.s.room?.bond===1){
      this.day=mountDay(target,this.s.self,()=>{},()=>{},true)
     }else target.innerHTML='<section class="mi-idle">搭档正在浏览日常</section>'
    }
    if(d.p==='my')profileView(pages,d.z)
    if(d.p==='detail'){
     const title=q(pages,'.detail-manual .rowtitle:nth-last-of-type(1)')||all(pages,'.detail-manual .rowtitle').at(-1)
     q(title,'span.muted')?.remove()
     if(title&&bounded(d.z))title.insertAdjacentHTML('beforeend','<span class="muted">已玩 '+bounded(d.z)+' 局</span>')
    }
    if(d.p==='studio')studioView(pages,d.z)
    if(d.p==='storage')storeView(pages,d.z)
    this.pageKey=pageKey;this.panelKey=''
  }else if(d.p==='studio')seek(pages,z[0],list(d.z)[6])
  // The slider thumb updates independently. Rebuilding the sheet here would
  // restart its intro and call the local device statistics bridge every tick.
  const panelKey=JSON.stringify(d.m?.k==='settings'?{...d.m,l:null,c:0}:d.m||null)
  const replaced=this.panelKey!==panelKey
  if(replaced){renderPanel(panels,s,d.m);this.panelKey=panelKey}
  for(const el of all(view,'[data-net]'))if(fresh||replaced||this.snapshot?.n!==d.n)el.innerHTML=ui.linkText(s)
  for(const el of all(view,'#code,#name'))el.value=str(d.input,56)
  if(d.m?.k==='settings')put(panels,'#perfCount',bounded(d.m.c))
  for(const [i,input] of all(panels,'.duo-faders input').entries()){
   input.value=bounded(list(d.m?.l)[i],100);input.nextElementSibling.textContent=input.value+'%'
  }
  const toast=q(view,'#toast')
  toast.textContent=str(d.t,48);toast.classList.toggle('on',!!toast.textContent)
  const mounted=fresh&&(d.p==='my'||this.snapshot?.p==='my'&&(d.p==='home'||d.p==='lobby'))
  const pending=!!this.layoutTask&&!fresh
  this.snapshot=d
  cancelAnimationFrame(this.raf)
  this.cancelProfileLayout()
  if((mounted||pending)&&this.afterProfileLayout(pages.firstElementChild,()=>{
   if(this.snapshot===d)this.place(d,true)
  }))return true
  this.place(d,fresh||replaced)
  return true
 }
 place(d,jump){
  const {view}=this
  // Keep the current nodes while scrolling. Between samples, ease on this
  // screen's own refresh clock independent of the sender's screen size.
  const y=list(d.y,3)
  if(this.day){
   this.day.followDate(typeof d.date==='string'&&/^20\d\d-\d\d-\d\d$/.test(d.date)?d.date:'')
   const sheet=document.getElementById('day-mood-style')
   if(sheet&&!q(this.shell.shadowRoot,'#day-mood-style'))this.shell.shadowRoot.append(sheet.cloneNode(true))
  }
  this.scroll=sections.map((sel,i)=>{
   const el=q(view,this.day&&i===0?'#mo-scroll':sel)
   if(!el)return null
   const x=i===2,field=x?'scrollLeft':'scrollTop',dim=x?'Width':'Height'
   const to=Math.max(0,el['scroll'+dim]-el['client'+dim])*ratio(y[i])
   return {el,field,from:el[field],to}
  }).filter(Boolean)
  const start=performance.now()
  const advance=()=>{
   if(this.closed)return
   const u=jump?1:Math.min(1,(performance.now()-start)/78)
   let more=false
   for(const item of this.scroll){
    const {el,field,from,to}=item
    if(Math.abs(to-from)<1)continue
    el[field]=from+(to-from)*u
    if(u<1)more=true
   }
   if(more)this.raf=requestAnimationFrame(advance)
  }
  advance()
  this.showPointers(d)
 }
 showPointers(d){
  const points=list(d.h,2),pane=q(this.pages,'dialog[open]')||(this.panels.childElementCount?this.panels:this.pages)
  const buttons=all(pane,targets)
  this.focus?.classList.remove('mi-focus')
  this.focus=Number.isInteger(d.k)?buttons[d.k]:null
  this.focus?.classList.add('mi-focus')
  if(!points.length){for(const tip of this.tips)tip.hidden=true;return}
  const rect=this.view.getBoundingClientRect()
  this.tips.forEach((tip,i)=>{
    const [serial,u,v,ended,n,x,y]=list(points[i],7)
    if(!serial){tip.hidden=true;return}
    let a=ratio(u)*rect.width,b=ratio(v)*rect.height
    const el=Number.isInteger(n)?buttons[n]:null,r=el?.getBoundingClientRect()
    if(r?.width&&r.height&&r.bottom>rect.top&&r.right>rect.left&&r.top<rect.bottom&&r.left<rect.right){
     const rotated=rotatedPad(el)
     a=r.left-rect.left+r.width*(rotated?1-ratio(y):ratio(x))
     b=r.top-rect.top+r.height*(rotated?ratio(x):ratio(y))
    }
    if(tip.dataset.serial!==String(serial)){
      // Start each contact at its own location, including quick taps first
      // seen at pointer-up. Never interpolate across two unrelated touches.
      tip.hidden=true
      void tip.offsetWidth
      tip.dataset.serial=String(serial)
    }
    tip.style.transform='translate3d('+a+'px,'+b+'px,0)'
    tip.classList.toggle('mi-lift',!!ended)
    tip.hidden=false
  })
 }
 close(){
  this.day?.();this.day=null
  this.closed=true;this.unlisten?.();this.watch?.disconnect()
  if(this.resize)window.removeEventListener('resize',this.resize)
  cancelAnimationFrame(this.raf)
  this.cancelProfileLayout()
  this.shell?.remove();this.points.clear();this.snapshot=null
 }
}
