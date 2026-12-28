import {icon as I,esc as E} from './platform.js'

// Only the native bridge sees storage URLs. Paths stay in memory and the
// document contains labels + integer row indexes, never clickable file URLs.
const icons={
 folder:'M3 7V5q0-1 1-1h5l3 3h8q1 0 1 1v10q0 2-2 2H5q-2 0-2-2V7Zm0 2h18',
 upload:'M12 16V3m-6 6 6-6 6 6M4 14v4q0 2 2 2h12q2 0 2-2v-4',
 download:'M12 3v13m-6-6 6 6 6-6M4 15v3q0 2 2 2h12q2 0 2-2v-3',
 file:'M6 3h8l5 5v13H5V3Zm8 0v6h5M9 13h6m-6 4h4',
 photo:'M4 4h16v16H4ZM4 17l5-5 4 4 3-3 4 4M16 8a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
 search:'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0Zm-2 5 6 6',
 remove:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'
}
const icon=(id,n=19)=>icons[id]?'<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[id]+'"/></svg>':I(id,n)
const btn=(action,title,style='',mark='')=>'<button type="button" data-drive="'+action+'" class="'+style+'">'+(mark?icon(mark):'')+title+'</button>'
const image=/\.(?:jpe?g|png|webp)$/i
const text=/\.(?:txt|md|markdown|log|json|csv|lrc|srt|vtt|ini|ya?ml|xml|html|css|js|ts|py|java|sql|conf)$/i
const validName=s=>typeof s==='string'&&s.trim()!==''&&s!=='.'&&s!=='..'&&!/[\/\\\x00-\x1f\x7f]/.test(s)
const join=(path,name)=>(path==='/'?'':path)+'/'+name
const parent=path=>path.slice(0,path.lastIndexOf('/'))||'/'
const labelTime=ms=>ms>0&&Number.isFinite(ms)?new Date(ms).toLocaleString('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):''
const pageSize=100
const pickerActions={copy:'复制到这里',move:'移动到这里',keep:'保存到这里'}
function breadcrumb(path){
 const names=path==='/'?['全部文件']:['全部文件',...path.slice(1).split('/')]
 return names.map((name,i)=>(i?I('right',14):'')+'<button type="button" data-drive="crumb" data-n="'+i+'"'+(i===names.length-1?' aria-current="location"':'')+'>'+E(name)+'</button>').join('')
}
function listing(pick=false){
 return '<div class="sd-breadcrumb"></div>'+
  (pick?'':'<div class="st-tools sd-tools"><label>'+icon('search')+'<input type="search" placeholder="搜索当前目录" aria-label="搜索当前目录" maxlength="256" autocomplete="off" spellcheck="false"></label>'+
    btn('reload','刷新','','redo')+btn('mkdir','新建文件夹','','plus')+btn('upload','上传','st-primary','upload')+'</div>')+
   '<div class="sd-rows"></div><div class="sd-result" aria-live="polite"></div>'
}
export function stationDrive({root,dialog,ask,notice,size,transfer,refresh,defaults,locked}){
 let alive=true,main,picker,action,request,writing=false
 const d=q=>dialog.querySelector(q)
 function warn(message){
  if(!alive)return
  const hint=dialog.open&&d('.sd-error')
  if(hint){hint.textContent=message;hint.scrollIntoView({block:'nearest'})}
  else notice(message)
 }
 // Both the file browser and folder chooser use the same page contract.
 // A slower response for a previous path cannot overwrite the new folder.
 function folder(host,pick=false){
  const get=q=>host.querySelector(q),crumb=get('.sd-breadcrumb'),filter=get('input'),rows=get('.sd-rows'),result=get('.sd-result')
  const view={path:'/',items:[],page:0}
  let generation=0,reading=false,error='',total=0
  const current=()=>alive&&(pick?picker===view&&dialog.open:main===view)
  const query=()=>filter?.value.trim().toLowerCase()||''
  function render(){
   const term=query(),html=[]
   view.items.forEach((item,i)=>{
    const {dir,name,modified}=item
    if(pick&&!dir||term&&!name.toLowerCase().includes(term))return
    const mark=dir?'folder':image.test(name)?'photo':'file'
    const meta=[dir?'':size(item.size),labelTime(modified)].filter(Boolean).join(' · ')
    html.push('<article><button type="button" data-drive="entry" data-n="'+i+'"><i class="sd-'+mark+'">'+icon(mark,22)+'</i><span><b dir="auto">'+E(name)+'</b>'+
      (!pick&&meta?'<small>'+E(meta)+'</small>':'')+'</span>'+(dir?I('right',16):'')+'</button>'+
      (dir&&!pick&&view.path!=='/'?'<button type="button" data-drive="options" data-n="'+i+'" aria-label="'+E(name)+' 的更多操作">'+icon('dots',21)+'</button>':'')+'</article>')
   })
   rows.innerHTML=html.join('')
   const more=view.page*pageSize<total
   result.innerHTML=error?E(error)+btn('retry','重试'):reading?'正在读取…':
    more?btn('more','加载更多 · '+view.items.length+' / '+total):
    !html.length?(term?'当前目录未找到匹配项':pick?'没有子文件夹':'这个目录还是空的'):term?'找到 '+html.length+' 项':pick?'':'共 '+total+' 项'
   if(pick){
    const path=view.path,origin=action.path
    const branch=action.dir?join(origin,action.name):null
    d('[data-drive=destination]').disabled=writing||!view.page||!!error||path==='/'||path===origin||
     !!(branch&&(branch===path||path.startsWith(branch+'/')))
   }
  }
  async function load(refresh=false){
   if(reading)return
   const seq=generation
   reading=true;error='';render()
   try{
    const r=await ask('driveList',{path:view.path,page:view.page+1,per_page:pageSize,refresh})
    if(!current()||seq!==generation)return
    if(!Array.isArray(r.rows)||!Number.isSafeInteger(r.total)||r.total<0)throw Error('目录格式异常')
    for(const row of r.rows)if(validName(row?.name)&&typeof row.dir==='boolean'&&Number.isSafeInteger(row.size))view.items.push(row)
    view.page++;total=r.total
   }catch(e){error=seq===generation?e.message:error}
   finally{
    if(current()&&seq===generation){
     reading=false;render()
     if(!error&&query()&&view.page*pageSize<total)load()
    }
   }
  }
  view.go=(path,refresh=false)=>{
   if(path!==view.path&&filter)filter.value=''
   if(pick)get('.sd-rows').scrollTop=0
   if(!pick){
    get('[data-drive=upload]').disabled=get('[data-drive=mkdir]').disabled=path==='/'
   }
   generation++;view.path=path;view.items=[];view.page=0;total=0;reading=false
   crumb.innerHTML=breadcrumb(path)
   crumb.scrollLeft=crumb.scrollWidth
   load(refresh)
  }
  view.up=()=>{if(view.path==='/')return false;view.go(parent(view.path));return true}
  view.handle=(op,n)=>{
   if(op==='crumb')view.go(view.path.split('/').slice(0,n+1).join('/')||'/')
   if(op==='reload')view.go(view.path,true)
   if(op==='more'||op==='retry')load(op==='retry')
   if(op==='entry'||op==='options'){
    const item=view.items[n]
    if(item?.dir&&op==='entry')view.go(join(view.path,item.name))
    else if(item&&!pick)details({...item,path:view.path})
   }
  }
  if(filter)filter.oninput=()=>{
   render()
   if(query()&&!error&&view.page*pageSize<total)load()
  }
  return view
 }
 function sheet(title,html){
  picker=null;request=null
  dialog.innerHTML='<h2 dir="auto">'+E(title)+'</h2>'+html+'<div class="sd-error" role="alert"></div>'
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
 }
 function close(){picker=action=request=null}
 function dismiss(){close();dialog.close()}
 const cancel=()=>btn('close','取消')
 function details(item){
  action=item
  const {name,dir}=item
  const info=[dir?'文件夹':size(item.size),labelTime(item.modified)].filter(Boolean).join(' · ')
  sheet(name,'<p>'+E(info)+'</p><div class="st-tools sd-actions">'+
   (!dir?((image.test(name)||text.test(name)?btn('preview','预览','st-primary','search'):'')+btn('download','下载','','download')+btn('share','转到中转站','','exchange')):'')+
   btn('copy','复制','','copy')+btn('move','移动','','folder')+btn('rename','重命名','','edit')+
   btn('remove','删除','sd-danger','remove')+btn('close','关闭')+'</div>')
 }
 function choose(op,item){
  action={...item,op}
  sheet(op==='keep'?'存到网盘':op==='move'?'移动到':'复制到',
   '<p dir="auto">'+E(item.name)+'</p><div class="sd-picker">'+listing(true)+'</div><div class="st-tools">'+cancel()+btn('destination',pickerActions[op],'st-primary')+'</div>')
  picker=folder(d('.sd-picker'),true)
  picker.go(main?.path||'/')
 }
 function naming(rename){
  if(!rename)action={path:main.path}
  sheet(rename?'重命名':'新建文件夹',
   '<input class="sd-name" aria-label="'+(rename?'新名称':'文件夹名称')+'" placeholder="'+(rename?'新名称':'文件夹名称')+'" maxlength="255" autocomplete="off" autocapitalize="off" spellcheck="false">'+
   '<div class="st-tools">'+cancel()+btn(rename?'save':'create',rename?'保存':'创建','st-primary')+'</div>')
  const input=d('.sd-name')
  input.value=action.name||''
  input.focus()
  if(rename)input.setSelectionRange(0,!action.dir&&input.value.lastIndexOf('.')>0?input.value.lastIndexOf('.'):input.value.length)
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();d('.st-primary').click()}}
 }
 function share(){
  const {store,ttl}=defaults()
  sheet('转到中转站','<p dir="auto">'+E(action.name)+'</p><div class="st-tools sd-share"><label>存至<select></select></label><label>保留<select></select></label></div>'+
    '<p>仅中转副本会到期清理，网盘原件不变。</p><div class="st-tools">'+cancel()+btn('send','确认中转','st-primary')+'</div>')
  const select=dialog.querySelectorAll('select')
  for(const [idx,original] of [store,ttl].entries()){
   select[idx].replaceChildren(...Array.from(original.options,v=>v.cloneNode(true)))
   select[idx].value=original.value
  }
 }
 async function preview(){
  const {path,name}=action
  const ticket={}
  sheet(name,'<div class="st-rich st-preview sd-preview">正在读取…</div><div class="st-tools">'+btn('details','返回')+btn('download','下载','st-primary','download')+'</div>')
  request=ticket
  const target=d('.sd-preview')
  try{
   const r=await ask('drivePreview',{path,name})
   if(!alive||request!==ticket||!dialog.open)return
   if(typeof r.text==='string'){
    target.textContent=r.text||'文件内容为空'
   }else if(['image/jpeg','image/png','image/webp'].includes(r.mime)&&typeof r.data==='string'&&r.data.length<=4194304&&/^[A-Za-z0-9+/]+={0,2}$/.test(r.data)){
    const photo=document.createElement('img')
    photo.alt=name
    photo.onerror=()=>{target.textContent='无法预览这张图片'}
    photo.src='data:'+r.mime+';base64,'+r.data
    target.replaceChildren(photo)
   }else throw Error('不支持此预览格式')
  }catch(e){if(request===ticket)target.textContent=e.message}
 }
 async function write(op,args,done){
  writing=true
  const buttons=dialog.querySelectorAll('button,input,select')
  buttons.forEach(el=>el.disabled=true)
  warn(op==='driveKeep'||op==='driveShare'?'正在复制文件，请稍候…':'正在处理…')
  try{
   const result=await ask(op,args)
   if(!alive)return
   dismiss();notice(result.queued?'已提交到网盘，稍后刷新查看':done)
   if(op==='driveShare')refresh(args.store)
   else if(main&&[args.dest,args.path].includes(main.path))main.go(main.path,true)
  }catch(e){
   if(!alive)return
   buttons.forEach(el=>el.disabled=false)
   warn(e.message)
  }finally{writing=false}
 }
 async function handle(hit){
  if(!alive||writing)return
  const op=hit.dataset.drive
  if(op==='close')return dismiss()
  if(op==='details')return details(action)
  if(['crumb','entry','options','reload','more','retry'].includes(op))return (picker||main)?.handle(op,+hit.dataset.n)
  if(locked())return warn('请等待当前传输完成')
  if(op==='preview')return preview()
  const {path,name,dir}=action||{}
  switch(op){
   case 'upload':return transfer('upload',{drive:true,path:main.path})
   case 'download':return transfer('download',{drive:true,path,name,size:action.size})
   case 'mkdir':case 'rename':return naming(op==='rename')
   case 'create':case 'save':{
    const title=d('.sd-name').value.trim()
    if(!validName(title))return warn('请填写有效名称，不能包含斜杠')
    if(op==='save'&&title===name)return dismiss()
    return op==='save'?write('driveRename',{path,name,newName:title},'已重命名'):write('driveMkdir',{path,name:title},'已创建文件夹')
   }
   case 'copy':case 'move':return choose(op,action)
   case 'destination':{
    const dest=picker.path
    if(action.op==='keep')return write('driveKeep',{store:action.store,id:action.id,path:dest},'已保存到网盘')
    const move=action.op==='move'
    return write(move?'driveMove':'driveCopy',{path,name,dest},move?'已移动':'已复制')
   }
   case 'share':return share()
   case 'send':{
    const [store,ttl]=dialog.querySelectorAll('select')
    return write('driveShare',{path,name,store:store.value,ttl:+ttl.value},'已发送到中转站')
   }
   case 'remove':return sheet('确认删除？','<p>'+E(name)+' 将从网盘删除。'+(dir?'仅能删除空文件夹。':'此操作无法撤销。')+'</p><div class="st-tools">'+cancel()+btn('confirm','确认删除','st-primary')+'</div>')
   case 'confirm':return write('driveRemove',{path,name,confirm:true},'已删除')
  }
 }
 return {
  show(){
   if(main)return
   root.innerHTML=listing()
   main=folder(root)
   main.go('/')
  },
  uploaded(path){if(main?.path===path)main.go(path,true)},
  keep:item=>choose('keep',item),
  handle,close,
  back(){
   if(writing)return true
   if(dialog.open){if(!picker?.up())dismiss();return true}
   return !!main?.up()
  },
  get busy(){return writing},
  dispose(){alive=false;close()}
 }
}
