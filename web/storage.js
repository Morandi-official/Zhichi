import {icon as I,esc as E,native} from './platform.js'
import {cloudStatus} from './cloud-saves.js'
import {catalog} from './catalog.js'
import {flashSaveGame} from './save-keys.js'

// Exact game IDs only. Never infer ownership from a prefix alone.
const archived={
 conquest:'城邦争霸',sky:'星海双翼',bastion:'双人守塔',lantern:'灯影物语',isles:'浮光群岛',kitchen:'协作送餐',
 beat:'节奏合奏',counter:'森林小店',crates:'双人推箱',fleet:'雾港海战',hockey:'气垫冰球',
 links:'连线解谜',orbit:'星轨弹射',pairs:'翻牌配对',realm:'云上领地',rift:'镜界双旅',tanks:'坦克对战'
}
const parts=[
 ['blade','双刃战士','#a697ff'],['ice','坏蛋冰淇淋','#64dbe8'],
 ['drift','漂移竞速','#fe8bbf'],['air','飞机大战','#65badc'],['box','僵尸危机 3','#f39679'],['papa','老爹汉堡店历险记','#dda8fc'],['slime','史莱姆实验室','#a7d964'],['sand','沙画消消消','#ffc669'],['rabbit','兔子过河','#7bcde8'],['music','音乐阁','#68e5bc'],['shared','原作引擎','#819efb'],['other','其他组件','#8d91ad']
]
const names={slot:'练习存档',seat:'上次选角',flash:'原作存档'}
const size=n=>{
 if(n<1024)return n+' B'
 const i=Math.min(3,Math.floor(Math.log(n)/Math.log(1024))),v=n/1024**i
 return Number(v.toFixed(v<10?2:1))+' '+['B','KB','MB','GB'][i]
}
const sum=rows=>rows.reduce((n,r)=>n+r.bytes,0)
function classify(key){
 // The Unity save is in Android PlayerPrefs. This separate receipt journal
 // must stay paired with it, even while a redemption is being settled.
 if(key==='duo_sand_unity')return {kind:'ledger',game:'sand'}
 if(['duo_sand_save','duo_sand_world','duo_sand_unity_classic'].includes(key))return {kind:'flash',game:'sand'}
 const m=/^duo_(slot|seat)_([a-z]+)$/.exec(key)
 if(m&&(Object.hasOwn(catalog,m[2])||Object.hasOwn(archived,m[2])))return {kind:m[1],game:m[2]}
 const game=flashSaveGame(key)
 if(game&&Object.hasOwn(catalog,game))return {kind:'flash',game}
 return null
}
function scan(){
 const rows=[],encoder=new TextEncoder()
 let locked=0
 try{
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i)
   if(!key)continue
   const raw=localStorage.getItem(key)
   if(raw===null)continue
   const bytes=encoder.encode(key).length+encoder.encode(raw).length,info=classify(key)
   if(!info){locked+=bytes;continue}
   const {game,kind}=info
   let label=''
   if(kind==='slot')try{
    const progress=JSON.parse(raw)?.label
    if(typeof progress==='string')label=progress.slice(0,70)
   }catch{}
   if(kind==='flash'&&game==='blade')label='含原作键位'
   if(kind==='seat'&&(raw==='0'||raw==='1'))label=raw==='0'?'一号位':'二号位'
   rows.push({key,raw,bytes,game,kind,label,old:Object.hasOwn(archived,game),name:catalog[game]?.name||archived[game]})
  }
 }catch{return {rows:[],locked:0,error:true}}
 rows.sort((a,b)=>Number(a.old)-Number(b.old)||b.bytes-a.bytes)
 return {rows,locked,error:false}
}
function stats(){
 try{
  const data=JSON.parse(native.storageStats())
  if(data.apk>0&&['apk','cache',...parts.map(([key])=>key)].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0))return data
 }catch{}
 return null
}
function donut(groups,total,title){
 let start=0
 const full=groups.reduce((n,x)=>n+x[0],0)
 const arcs=groups.map(([bytes,,color])=>{
  if(!bytes)return ''
  const len=bytes/full*100,offset=start
  start+=len
  const dash=len-Math.min(len*.08,.55)
  return '<circle cx="60" cy="60" r="52" pathLength="100" stroke="'+color+'" stroke-dasharray="'+dash+' '+(100-dash)+'" stroke-dashoffset="'+(-offset)+'"/>'
 }).join('')
 return '<div class="ds-chart"><div class="ds-ring"><svg aria-hidden="true" viewBox="0 0 120 120" fill="none" stroke-width="11"><circle cx="60" cy="60" r="52" stroke="#393d65"/>'+arcs+
 '</svg><div><small>'+title+'</small><strong>'+size(total)+'</strong></div></div><div class="ds-legend">'+groups.map(([n,name,color])=>'<div><i style="background:'+color+'"></i><span>'+name+'</span><b>'+size(n)+'</b></div>').join('')+'</div></div>'
}
const command=(id,text,attr='')=>'<button data-store="'+id+'" '+attr+'>'+text+'</button>'
const section=(name,right='')=>'<div class="ds-heading"><h3>'+name+'</h3><small>'+right+'</small></div>'
function summary(data,{rows,locked,error}){
 const bytes=sum(rows)
 let overview=''
 if(data){
  overview=donut(parts.map(([key,name,c])=>[data[key],name,c]),data.apk,'安装包')+
   '<p>包内资源随应用安装，无法单独清理。各项为估算值，实际占用以系统统计为准。</p>'
 }else if(!error){
  overview=donut([[bytes,'本机游戏','#a697ff'],[locked,'其他数据','#64dbe8']],bytes+locked,'本地记录')+
   '<p>仅统计当前设备的本地记录。安装包和应用缓存大小需在新版安卓应用中查看。</p>'
 }else overview='<p>暂时无法读取设备存储信息，请稍后刷新。</p>'
 return '<div class="ds-overview"><section class="ds-card ds-summary">'+section(data?'安装包分布':'本地记录分布','估算')+overview+'</section>'+
 (data?'<section class="ds-card ds-cache"><div><b>BT 图片缓存</b><strong>'+size(data.cache)+'</strong></div>'+
  (data.cache&&native?.clearGameCache?command('cache','清缓存'):'<small>'+(data.cache?'只读':'无需清理')+'</small>')+
  '<p>封面会按需重载，已下载的视频会保留。</p></section>':'')+
 (native?.appStorage?command('system',I('pad',19)+'查看系统应用信息'+I('right',18)):'')+'</div>'
}
function list({rows,locked,error}){
 const body=rows.map((r,i)=>{
  const {game,name,old,kind,bytes,label}=r
  if(kind==='ledger')return '<div class="ds-item ds-lock"><div><b>'+I('lock',15)+' '+E(name)+
   '</b><small>Unity 兑换账本 · 随进度备份</small></div><span>'+size(bytes)+'</span><small>只读</small></div>'
  r.type=kind==='flash'&&game==='papa'?'存档位 '+r.key.slice(-1):names[kind]
  const title=E(name)+(old?' <em>已下架</em>':'')
  return '<div class="ds-item"><div><b>'+title+'</b><small>'+r.type+(label?' · '+E(label):'')+'</small></div><span>'+size(bytes)+'</span>'+
  command('item-'+i,'删除','aria-label="删除'+E(name+r.type)+'"')+'</div>'
 }).join('')
 return '<div class="ds-local"><section class="ds-card">'+section('本机游戏记录',error?'无法读取':rows.length+' 项 · 约 '+size(sum(rows)))+
 (body||'<div class="ds-empty">'+I('save',24)+(error?'无法读取本机记录，请刷新重试':'暂无可清理的游戏记录')+'</div>')+
 (!error?'<div class="ds-item ds-lock"><div><b>'+I('lock',15)+' 其他本地记录</b><small>资料、设置、收藏与成就等</small></div><span>'+size(locked)+'</span><small>只读</small></div>':'')+
 '</section><p class="ds-note">本地记录按文本大小估算。删除只影响本机。云端已备份的存档会保留，换机时自动恢复。BT 视频请在 BT 内管理。</p>'+
 '<p class="ds-note ds-warn">'+I('help',16)+'<span>请勿在系统中清除应用数据，否则可能丢失身份和存档入口。</span></p></div>'
}
export function storage(s){
 return '<main class="scroll device-store"><header><button class="round" data-action="me" aria-label="返回我的">'+I('back')+'</button><h1>存储空间</h1>'+
 command('refresh',I('redo',20),'class="round" aria-label="刷新占用"')+'</header>'+
 (cloudStatus()?'<section class="ds-card ds-cloud"><div><b>'+I('save',18)+' 游戏云存档</b><p role="status"></p><small></small></div>'+command('backup','立即备份')+'</section>':'')+
 '<div class="ds-grid"></div>'+
 '<dialog aria-labelledby="ds-title" aria-describedby="ds-info"></dialog></main>'
}
export function mountStorage(root,notice){
 const page=root.matches?.('.device-store')?root:root.querySelector('.device-store')
 const panel=page.querySelector('.ds-grid'),dialog=page.querySelector('dialog')
 let local,data,pending=null
 function cloud(){
  const status=cloudStatus(),box=page.querySelector('.ds-cloud')
  if(!status||!box)return
  box.querySelector('p').textContent=status.text
  box.querySelector('small').textContent=status.at?'上次备份 '+new Date(status.at).toLocaleString('zh-CN',{hour12:false}):'退出游戏后自动同步，换机前请确认备份完成'
  box.querySelector('button').disabled=status.busy
 }
 cloud()
 window.addEventListener('cloud-status',cloud)
 function update(){
  pending=null
  local=scan();data=stats()
  panel.innerHTML=summary(data,local)+list(local)
 }
 function ask(item){
  pending=item||'cache'
  const title=item?'删除'+item.type+'？':'清理 BT 图片缓存？'
  const text=item?item.name+' · '+item.type+(item.label?' · '+item.label:'')+'（约 '+size(item.bytes)+'）'+
   (item.kind==='seat'?'。仅重置上次选角。':item.kind==='flash'&&item.game==='blade'?'。原作进度和键位将一并删除，无法恢复。应用内触控布局会保留。':'。删除后本机进度无法恢复。'):
   '预计可清理 '+size(data.cache)+'。保留游戏存档和 BT 已下载的视频。'
  dialog.innerHTML='<h2 id="ds-title">'+E(title)+'</h2><p id="ds-info">'+E(text)+'</p><div>'+
   command('cancel','取消','autofocus')+command('confirm',item?'确认删除':'确认清理')+'</div>'
  dialog.showModal()
 }
 function confirm(){
  const item=pending
  pending=null
  dialog.close()
  let message='清理失败，请刷新后重试'
  try{
   if(item==='cache'){
    const n=Number(native.clearGameCache())
    if(Number.isSafeInteger(n)&&n>=0)message=n?'已清理 '+size(n)+' 缓存':'本次未清理，请刷新后重试'
   }else if(item){
    const info=classify(item.key)
    if(info?.game!==item.game||info.kind==='ledger'||info.kind!==item.kind||localStorage.getItem(item.key)!==item.raw){
     message='记录已变化，请重新确认'
    }else{
     localStorage.removeItem(item.key)
     if(localStorage.getItem(item.key)===null)message='已删除'+item.name+'的'+item.type
    }
   }
  }catch{}
  update()
  notice(message)
 }
 function click(e){
  const key=e.target.closest('[data-store]')?.dataset.store
  if(!key)return
  if(dialog.open){
   if(key==='cancel'){pending=null;dialog.close()}
   else if(key==='confirm'&&pending)confirm()
   return
  }
  if(key==='backup'){window.dispatchEvent(new Event('cloud-save-now'));return}
  if(key==='refresh'){update();notice('存储信息已刷新')}
  if(key==='system'){
   if(!data){update();notice('请刷新存储信息后再试');return}
   try{native.appStorage()}catch{notice('请在系统设置中查看应用信息')}
  }
  if(key==='cache'&&data?.cache&&native?.clearGameCache){
   // Refresh the native snapshot on the requesting tap. The confirmation
   // is a separate gesture, even after returning from Android settings.
   const latest=stats()
   if(!latest?.cache){update();notice('缓存状态已变化，请重新查看');return}
   data=latest;ask(null)
  }
  if(/^item-\d+$/.test(key)){
   const item=local.rows[Number(key.slice(5))]
   if(item&&item.kind!=='ledger')ask(item)
  }
 }
 update()
 page.addEventListener('click',click)
 return ()=>{window.removeEventListener('cloud-status',cloud);page.removeEventListener('click',click);pending=null;if(dialog.open)dialog.close()}
}
