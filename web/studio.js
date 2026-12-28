import {id,icon as I,read,store} from './platform.js'
import {recorded} from './album.js'
import {musicNative} from './profile-store.js'
import {suites} from './score-index.js'
import {timing} from './timings.js'
const library=Object.entries(timing).flatMap(([room,[name,title,times]])=>{
 const [id,n]=room.split('-'),zone=Number(n)
 if(id!=='menu'||!suites[room])return []
 return suites[room].map((song,serial)=>({id,zone,serial,name,title,song,len:times[serial],room,key:room+'-'+serial}))
})
const dict=Object.fromEntries(library.map(q=>[q.key,q]))
const sum=library.reduce((t,x)=>t+x.len,0)
const time=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
const modes=['顺序播放','随机播放','单曲循环']
// Each start gets its own short envelope. A late stop from a seek cannot
// fade the replacement track, even when several buttons fire in one frame.
const fade=.019
function releaseVoice({source,level}){
 source.onended=null
 source.disconnect();level.disconnect()
 try{source.buffer=null}catch{}
}
function fadeOut(voice){
 const {source,level}=voice,ctx=source.context
 const now=ctx.currentTime,gain=level.gain,current=gain.value
 if(ctx.state!=='running'||current<=0){
   try{source.stop()}catch{}
   releaseVoice(voice)
   return
 }
 source.onended=()=>releaseVoice(voice)
 gain.cancelScheduledValues(now)
 gain.setValueAtTime(current,now)
 gain.linearRampToValueAtTime(0,now+fade)
 try{source.stop(now+fade+.003)}catch{releaseVoice(voice)}
}
const headButton=(a,g,t,style='',filled=false)=>'<button class="'+style+'" aria-label="'+t+'" data-track="'+a+'">'+I(g,24,filled)+'</button>'
const colours=['钢琴与长笛','拨弦与木管','单簧管与大提琴','竖琴与双簧管','圆号与长笛','钢琴与竖琴']
const under=(x)=>x.id==='menu'?'旷野组曲 · '+colours[x.serial]:x.name+' · '+x.title
function cloudButton(compact=false){
 if(!musicNative?.('available'))return ''
 const disc='<i class="cloud-disc" aria-hidden="true"></i>'
 return '<button type="button" class="'+(compact?'cloud-chip':'cloud-pass')+'" data-action="cloudMusic" aria-label="打开网易云音乐车机版">'+
   (compact?disc+'<span>网易云音乐</span>':
   '<i class="cloud-note" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M21 3.6c0-.9-.7-1.4-1.6-1.2L7.9 5A1.9 1.9 0 0 0 6.5 7v9.2c-.7-.2-1.5-.2-2.2 0-2 .4-3.3 1.9-3 3.5.3 1.7 2.2 2.6 4.3 2.1 2-.4 3.2-1.9 3.2-4V10l10-2.3V13c-.6-.1-1.4-.1-2.2.1-2 .5-3.3 2-3 3.6.4 1.6 2.3 2.6 4.3 2.1C20 18.3 21 17 21 15Z"/></svg></i>'+
   '<span><b>网易云音乐</b><small>车机版</small></span>'+disc+I('right',22))+
   '</button>'
}
export function studioCard(){
 return '<button class="musicpass" data-action="studio"><div>'+I('headphones',24)+'</div><span><b>音乐阁</b><small>旷野组曲 · '+library.length+' 首</small></span>'+I('right',22)+'</button>'+cloudButton()
}
export function studio(){
 return '<main class="scroll studio"><header><button class="round" data-action="me" aria-label="返回">'+I('back')+'</button><h1>音乐阁</h1><small>'+library.length+' 首　'+Math.round(sum/60)+' 分钟</small></header>'+
 '<section class="soundcard"><div id="songArt"></div><div class="songveil"></div>'+
 '<div class="soundtitle"><div><small id="where"></small><h2 id="tune"></h2></div><button id="likeTrack" data-track="like" aria-label="收藏歌曲"></button></div>'+
 '<div class="needle"><span id="at">0:00</span><input aria-label="播放进度" id="needle" type="range" min="0" max="1000" value="0"><span id="dur"></span></div>'+
 '<div class="transport">'+headButton('mode','loop','切换模式','diskmode')+headButton('prev','prev','上一首')+'<button id="listen" data-track="listen" aria-label="播放"></button>'+headButton('next','next','下一首')+headButton('locate','queue','定位当前歌曲','diskqueue')+'</div></section>'+
 '<div id="playlists" aria-label="播放列表"></div><div class="mixcaption"><b id="mixname"></b><small id="mixmeta"></small></div><div id="cuts"></div>'+
 '<footer>音色采样来自 Versilian Studios 的<br>VSCO 2 Community Edition（CC0）</footer></main>'
}

export function mountStudio(desk,notice,resumeMenu){
 const page=document.querySelector('.studio')
 const present=x=>typeof x==='string'&&Object.hasOwn(dict,x)
 const liked=read('tracks',[])
 const fav=new Set(Array.isArray(liked)?liked.filter(present):[])
 const saved=read('last_track')
 const resume=present(saved?.key)
 let track=resume?dict[saved.key]:library[0],mode=[1,2].includes(saved?.mode)?saved.mode:0
 let offset=Math.max(0,Math.min((track.len||120)-1,resume?Number(saved.at)||0:0)),start=0
 const bus=desk.studio(true)
 let sheet='all',playing='all',node=null,request=null,buffer=null,generation=0,drag=false,closed=false,loading=false,decoding=Promise.resolve(),history=[]
 let timer=null
 const range=id('needle')
 const listOf=code=>code==='all'?library:Array.from(fav,k=>dict[k]).reverse()
 const nameOf=code=>code==='all'?'全部':'收藏'
 const position=()=>node?Math.max(0,bus.ctx.currentTime-start):offset
 function save(){store('last_track',{mode,key:track.key,at:Math.round(position()*10)/10})}
 function update(){
   if(closed||drag)return
   const duration=buffer?.duration||track.len||0,progress=Math.min(duration,position())
   id('at').textContent=time(progress)
   id('dur').textContent=time(duration)
   range.value=duration?Math.round(1000*progress/duration):0
   range.style.setProperty('--done',(+range.value/10)+'%')
 }
 function header(){
   if(closed)return
   const liked=fav.has(track.key)
   const art=id('songArt')
   art.style.backgroundImage='url("art/studio/0.webp")'
   id('tune').textContent=track.song
   id('where').textContent=under(track)
   id('likeTrack').innerHTML=I('heart',25,liked)
   id('likeTrack').classList.toggle('like',liked)
   id('likeTrack').setAttribute('aria-pressed',String(liked))
   const listen=id('listen')
   listen.innerHTML=loading?'<i class="spin"></i>':node?I('pause',25,true):I('play',25,true)
   listen.setAttribute('aria-label',node||loading?'暂停':'播放')
   const m=page.querySelector('.diskmode')
   m.innerHTML=I(['loop','shuffle','repeat'][mode],22)
   m.setAttribute('aria-label',modes[mode])
   page.classList.toggle('spinning',!!node)
   for(const x of page.querySelectorAll('.cut.current'))x.classList.remove('current')
   page.querySelector('[data-track="'+track.key+'"]')?.classList.add('current')
   update()
 }
 function list(scroll=false){
   const tracks=listOf(sheet)
   const tabs=id('playlists'),prior=tabs.scrollLeft
   tabs.innerHTML=['all','heart'].map(k=>'<button data-track="@'+k+'" class="'+(k===sheet?'active':'')+'">'+(k==='heart'?I('heart',14,true)+' ':'')+nameOf(k)+'</button>').join('')+cloudButton(true)
   tabs.scrollLeft=prior
   const el=tabs.querySelector('.active')
   if(el.offsetLeft-tabs.scrollLeft<0 || el.offsetLeft+el.offsetWidth>tabs.scrollLeft+tabs.clientWidth)tabs.scrollLeft=el.offsetLeft-9
   id('mixname').textContent=sheet==='all'?'旷野组曲':'我的收藏'
   id('mixmeta').textContent=tracks.length+' 首'
   id('cuts').innerHTML=tracks.length?tracks.map((x,i)=>'<button class="cut'+(x===track?' current':'')+'" data-track="'+x.key+'"><span class="cutnumber">'+String(i+1).padStart(2,'0')+'</span><i class="levels"><i></i><i></i><i></i><i></i></i><span><b>'+x.song+'</b><small>'+under(x)+'</small></span>'+(fav.has(x.key)?I('heart',15,true):'')+'<small>'+time(x.len)+'</small></button>').join(''):'<p class="empty small">点亮歌名旁的爱心，收藏喜欢的曲目</p>'
   if(scroll)page.scrollTop=0
 }
 function stop(){
   ++generation
   clearInterval(timer);timer=null
   request?.abort();request=null
   loading=false
   if(node){
     offset=position()
     fadeOut(node);node=null
   }
 }
 async function play(){
   if(!bus)return notice('当前设备无法播放音乐')
   resumeMenu?.()
   stop()
   const t=track,n=generation
   const {ctx,output}=bus
   if(!buffer){
     loading=true
     const abort=new AbortController();request=abort
     header()
     try{
       const task=decoding.catch(()=>{}).then(()=>closed||n!==generation?null:recorded({...t,ctx,signal:abort.signal}))
       decoding=task.then(()=>{},()=>{})
       const next=await task
       if(closed||generation!==n)return
       if(!next)throw Error('missing')
       buffer=next;request=null
     }catch{
       if(closed||generation!==n)return
       request=null;loading=false;header();notice('这首曲目暂时无法播放');return
     }
   }
   loading=false
   if(offset>=buffer.duration-.05)offset=0
   const source=ctx.createBufferSource(),level=ctx.createGain()
   const voice={source,level}
   node=voice
   source.buffer=buffer;source.connect(level);level.connect(output)
   source.onended=()=>{
     releaseVoice(voice)
     if(closed||generation!==n||node!==voice)return
     node=null;offset=0
     if(mode===2)play()
     else next(1)
   }
   const at=ctx.currentTime,end=at+buffer.duration-offset
   level.gain.value=0
   level.gain.setValueAtTime(0,at)
   level.gain.linearRampToValueAtTime(1,at+fade)
   level.gain.setValueAtTime(1,end-fade)
   level.gain.linearRampToValueAtTime(0,end)
   start=at-offset
   source.start(at,offset)
   // No background DOM writes while paused or inside the native player.
   timer=setInterval(update,260)
   header();save()
 }
 function select(t,keepHistory=true){
   stop()
   if(t!==track){
     if(keepHistory){history.push(track);if(history.length>100)history.shift()}
     buffer=null
   }
   track=t;offset=0;drag=false
   play()
 }
 function next(d){
   const a=listOf(playing)
   if(!a.length){playing='all';return next(d)}
   let i=a.indexOf(track)
   if(mode===1&&a.length>1){
      if(d<0&&history.length)return select(history.pop(),false)
      i=(i+1+Math.floor(Math.random()*(a.length-1)))%a.length
   }else i=i<0?0:(i+d+a.length)%a.length
   select(a[i])
 }
 function onClick(e){
   const key=e.target.closest('[data-track]')?.dataset.track
   if(!key)return
   if(key.startsWith('@')){sheet=key.slice(1);list(true);return}
   if(present(key)){
     if(playing!==sheet)history=[]
     playing=sheet;select(dict[key]);return
   }
   if(key==='mode'){mode=(mode+1)%3;notice(modes[mode]);save()}
   if(key==='like'){
     if(fav.has(track.key))fav.delete(track.key);else fav.add(track.key)
     store('tracks',Array.from(fav));list()
   }
   if(key==='listen'){
     if(node||loading){stop();save()}else play()
   }
   if(key==='next'||key==='prev'){if(sheet!==playing&&listOf(sheet).length){history=[];playing=sheet}next(key==='next'?1:-1)}
   if(key==='locate'){
     if(!listOf(sheet).includes(track)){sheet='all';list()}
     const el=page.querySelector('[data-track="'+track.key+'"]')
     if(el)page.scrollTop=el.offsetTop-id('playlists').offsetHeight-12
   }
   header()
 }
 function seek(){
   const at=(+range.value/1000)*(buffer?.duration||track.len||0)
   const run=!!node||loading
   stop();offset=at;drag=false
   if(run)play()
   update();save()
 }
 range.addEventListener('input',()=>{drag=true;id('at').textContent=time((+range.value/1000)*(buffer?.duration||track.len||0));range.style.setProperty('--done',(+range.value/10)+'%')})
 range.addEventListener('change',seek)
 range.addEventListener('pointercancel',()=>{drag=false;update()})
 range.addEventListener('blur',()=>{if(drag)seek()})
 page.addEventListener('click',onClick)
 list();header()
 function leave(){
   closed=true;save();stop();buffer=null
   page.removeEventListener('click',onClick)
   desk.studio(false)
 }
 // Invalidate pending decodes as well as active sources. A foreground
 // resume must not bring the old song back on top of the car player.
 leave.pauseForMusic=()=>{
   if(closed||!node&&!loading)return
   drag=false;stop();save();header()
 }
 return leave
}
