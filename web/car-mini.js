import {icon} from './platform.js'
import {miniNative} from './profile-store.js'

function clock(ms){
 const s=Math.max(0,Math.floor(ms/1000))
 return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
function button(op,label,glyph=op){
 return '<button type="button" data-mini="'+op+'" aria-label="'+label+'">'+icon(glyph,20,true)+'</button>'
}

// Only mount this on the real profile, never on the partner's mirrored DOM.
// Keep the same launcher node when idle. The car's playback service owns
// the queue and clock, including while the card is unmounted.
export function mountMusicCard(pages,notice,holdMenu,active){
 const idle=pages.querySelector('button.cloud-pass')
 if(!idle||!miniNative)return null
 const card=document.createElement('section')
 card.className='cloud-pass mini-music'
 card.setAttribute('aria-label','网易云音乐 车机版')
 card.innerHTML='<button type="button" class="mini-open" data-action="cloudMusic" aria-label="打开网易云音乐车机版">'+
    '<i class="mini-art"><i class="cloud-disc"></i><img alt="" hidden></i>'+
    '<span><small>网易云音乐 '+icon('right',12)+'</small><b dir="auto"></b><em dir="auto"></em></span></button>'+
    '<div class="mini-keys">'+button('prev','上一首')+button('play','播放')+button('next','下一首')+'</div>'+
    '<div class="mini-timeline"><time></time><input aria-label="网易云播放进度" type="range" min="0" step="1"><time></time></div>'
 const find=s=>card.querySelector(s)
 const img=find('img'),title=find('b'),artist=find('em'),open=find('.mini-open')
 const prev=find('[data-mini=prev]'),play=find('[data-mini=play]'),next=find('[data-mini=next]')
 const timeline=find('.mini-timeline'),slider=find('input'),elapsed=find('time'),total=find('time:last-child')
 let state=null,timer=0,disposed=false,observing=false,pending=null,drag=null,cover='',missing=0
 const ready=()=>!disposed&&!document.hidden&&active()&&(idle.isConnected||card.isConnected)
 function schedule(ms){
  clearTimeout(timer)
  if(!disposed&&!document.hidden)timer=setTimeout(update,ms)
 }
 // The whole launcher becomes several different tap targets when native
 // metadata arrives. Keep the touched layout through the synthetic click.
 // State/track changes on a visible transport are still handled immediately.
 let held=null,releaseTimer=0,deferred=false
 function release(){
  clearTimeout(releaseTimer)
  held=null
  if(deferred){deferred=false;schedule(0)}
 }
 function press(e){
  if(!e.isPrimary||e.button!==0)return
  clearTimeout(releaseTimer)
  held=e.pointerId
 }
 function lift(e){
  if(held!==e.pointerId)return
  // A canceled scroll has no click. A completed gesture may synthesize
  // one after pointerup, or none at all if it ended outside the button.
  if(e.type==='pointercancel')release()
  else releaseTimer=setTimeout(release,400)
 }
 for(const target of [idle,card]){
  target.addEventListener('pointerdown',press,true)
  target.addEventListener('click',release,true)
 }
 window.addEventListener('pointerup',lift,true)
 window.addEventListener('pointercancel',lift,true)
 window.addEventListener('blur',release)
 function position(pos,duration){
  elapsed.textContent=clock(pos)
  total.textContent=clock(duration)
  slider.setAttribute('aria-valuetext',clock(pos)+' / '+clock(duration))
  slider.style.setProperty('--progress',100*pos/duration+'%')
 }
 function show(s){
  const changed=state?.track!==s.track
  if(changed){drag=pending=null}
  if(pending&&(pending.until<=performance.now()||pending.op==='play'&&s.playing||
    pending.op==='pause'&&!s.playing||pending.op==='seek'&&Math.abs(s.pos-pending.pos)<1500))pending=null
  if(!pending&&s.playing&&!state?.playing)holdMenu()
  state=s
  if(!card.isConnected)idle.replaceWith(card)
  card.dataset.miniTrack=s.track
  card.classList.toggle('is-playing',s.playing)
  const name=s.title||'网易云音乐',by=s.buffering?'缓冲中…':s.artist||(s.playing?'正在播放':'已暂停')
  if(title.textContent!==name)title.textContent=name
  if(artist.textContent!==by)artist.textContent=by
  if(cover!==s.cover){
   cover=s.cover
   img.hidden=true
   if(cover?.startsWith('data:image/jpeg;base64,'))img.src=cover
   else img.removeAttribute('src')
  }
  const op=s.playing?'pause':'play'
  if(play.dataset.mini!==op){
   play.dataset.mini=op
   play.setAttribute('aria-label',s.playing?'暂停':'播放')
   play.innerHTML=icon(op,22,true)
  }
  prev.disabled=!s.canPrev||!!pending
  next.disabled=!s.canNext||!!pending
  play.disabled=!(s.playing?s.canPause:s.canPlay)||!!pending
  timeline.hidden=!(s.duration>0)
  slider.disabled=!s.canSeek||!!pending&&pending.op!=='seek'
  if(!drag&&!timeline.hidden){
   slider.max=s.duration
   slider.value=pending?.op==='seek'?pending.pos:s.pos
   position(+slider.value,s.duration)
  }
 }
 function reset(){
  state=drag=pending=null
  if(card.isConnected)card.replaceWith(idle)
  cover='';img.hidden=true;img.removeAttribute('src')
 }
 function stop(){
  if(observing)miniNative('close')
  observing=false
 }
 function update(){
  clearTimeout(timer)
  if(disposed)return
  if(!ready()){
   drag=null;stop()
   // Visibility and native handoff events wake this immediately. A passive
   // follow surface may also leave without changing the Android lifecycle.
   schedule(1400);return
  }
  observing=true
  const s=miniNative('status')
  if(s?.track){
   missing=0
   if(held!==null&&!card.isConnected)deferred=true
   else show(s)
   schedule(pending?125:s.playing||s.buffering?700:1150)
  }else{
   // Changing tracks may temporarily clear the session. Avoid replacing the
   // controls mid-gesture, but never retain stale transport indefinitely.
   if(++missing>=5){
    if(held!==null&&card.isConnected)deferred=true
    else reset()
   }
   schedule(missing<=5?190:1800)
  }
 }
 function reject(){
  if(disposed||!card.isConnected)return
  pending=null
  notice('暂时无法操作，请点歌名打开网易云')
  schedule(60)
 }
 function command(op,track,pos=0){
  if(!ready()||!track||!state||track!==state.track||pending)return
  if(miniNative(op,track,pos)!==true){reject();return}
  if(op==='play'||op==='prev'||op==='next')holdMenu()
  pending={op,pos,until:performance.now()+1100}
  show(state)
  schedule(100)
 }
 img.onload=()=>{if(cover&&img.getAttribute('src')===cover)img.hidden=false}
 img.onerror=()=>{img.hidden=true}
 const keys=find('.mini-keys')
 // A new track can arrive between touch-down and click. Never redirect
 // that tap to the replacement track or invert a just-updated play state.
 let pressed
 keys.onpointerdown=e=>{
  pressed={op:e.target.closest('button')?.dataset.mini,track:state?.track}
 }
 keys.onclick=e=>{
  const key=e.target.closest('button')
  const touch=e.detail?pressed:null
  pressed=null
  if(!key||key.disabled||open.disabled||touch&&touch.op!==key.dataset.mini)return
  command(key.dataset.mini,touch?touch.track:state?.track)
 }
 slider.onpointerdown=()=>{if(!slider.disabled)drag=state?.track}
 slider.oninput=()=>{position(+slider.value,+slider.max)}
 slider.onchange=e=>{
  const track=drag
  drag=null
  if(track&&state?.canSeek)command('seek',track,Math.min(+slider.value,state.duration-1))
  else schedule(0)
 }
 slider.onpointerup=()=>{if(drag)setTimeout(()=>{drag=null},0)}
 slider.onpointercancel=()=>{drag=null;schedule(0)}
 window.addEventListener('duoMusicMiniRejected',reject)
 window.addEventListener('duoMusic',update)
 document.addEventListener('visibilitychange',update)
 schedule(0)
 function leave(){
  disposed=true;clearTimeout(timer);clearTimeout(releaseTimer);stop()
  window.removeEventListener('pointerup',lift,true)
  window.removeEventListener('pointercancel',lift,true)
  window.removeEventListener('blur',release)
  window.removeEventListener('duoMusicMiniRejected',reject)
  window.removeEventListener('duoMusic',update)
  document.removeEventListener('visibilitychange',update)
 }
 leave.refreshMusic=()=>{missing=0;schedule(0)}
 return leave
}
