import {icon as I,esc as E} from './platform.js'
import {stationNative} from './profile-store.js'
import {cleanHTML} from './station-rich.js'

let sequence=0
const size=n=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB'
const time=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})
const left=t=>t<60000?'即将清理':t<3600000?Math.ceil(t/60000)+' 分钟后清理':t<86400000?Math.ceil(t/3600000)+' 小时后清理':Math.ceil(t/86400000)+' 天后清理'
const button=(op,title,style='')=>`<button type="button" data-st="${op}" class="${style}">${title}</button>`
export function stationView(){
 return `<main class="scroll z-station">
  <header><button class="round" data-action="me" aria-label="返回我的">${I('back')}</button><h1>文件中转站</h1>
   <span>OpenList</span></header><section aria-live="polite" class="st-state">正在连接…</section>
  <div class="st-body"></div><dialog></dialog></main>`
}
function signedIn(mounts){
 return `<section class="st-card">
 <div class="st-tools"><label>存至<select id="st-store">${mounts.map(m=>`<option value="${E(m.id)}">${E(m.label)}</option>`).join('')}</select></label>
 <label>保留<select id="st-ttl"><option value="600">10 分钟</option><option value="3600" selected>1 小时</option><option value="86400">1 天</option><option value="604800">7 天</option></select></label></div>
 <div class="st-edit st-rich" contenteditable="true" role="textbox" aria-multiline="true" aria-label="中转文字" spellcheck="false"></div>
 <div class="st-tools">${button('upload',I('exchange',18)+' 选文件发送')}${button('text','发送文字','st-primary')}</div>
 <div class="st-status" aria-live="polite"></div>
 </section><section class="st-take">
 <div class="st-tools"><h2>待取内容 <span></span></h2>${button('refresh',I('redo',17)+' 刷新')}</div>
 <div class="st-info"></div><div class="st-list"></div></section>
 <footer>到期自动清理 ${button('logout','退出 OpenList')}</footer>`
}
const loginView=`<form class="st-card st-login" autocomplete="off">
 <div class="st-symbol">${I('exchange',30)}</div>
 <h2>登录 OpenList</h2><p>使用中转站所属的管理员账号。登录只在本次使用期间有效。</p>
 <label>账号<input name="username" required maxlength="512" spellcheck="false" autocapitalize="off" autocomplete="off"></label>
 <label>密码<input name="password" type="password" required maxlength="512" autocomplete="off"></label>
 <details><summary>动态验证码（如已启用）</summary>
 <input name="otp_code" aria-label="动态验证码" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="one-time-code"></details>
 <button type="submit" class="st-primary">登录中转站</button></form>`
function paste(e){
 e.preventDefault()
 const ed=e.currentTarget,d=e.clipboardData,sel=getSelection()
 if(!d||!sel?.rangeCount)return
 const range=sel.getRangeAt(0)
 if(!ed.contains(range.commonAncestorContainer))return
 const raw=d.getData('text/html'),text=d.getData('text/plain')
 let content
 try{if(raw)content=cleanHTML(raw)}catch{}
 if(!content?.textContent?.trim())content=document.createTextNode(text)
 const f=document.createDocumentFragment()
 if(content.nodeType===1)f.append(...content.childNodes)
 else f.append(content)
 const last=f.lastChild
 if(!last)return
 range.deleteContents();range.insertNode(f);range.setStartAfter(last);range.collapse(true)
 sel.removeAllRanges();sel.addRange(range);ed.dispatchEvent(new Event('input'))
}
async function copy(pre){
 const sel=getSelection(),range=document.createRange()
 range.selectNodeContents(pre);sel.removeAllRanges();sel.addRange(range)
 try{if(document.execCommand('copy'))return;await navigator.clipboard.writeText(pre.innerText)}
 finally{sel.removeAllRanges()}
}
export function mountStation(pages,notice){
 const page=pages.querySelector('.z-station'),find=q=>page.querySelector(q),body=find('.st-body'),msg=find('.st-state'),dialog=find('dialog')
 const pending=new Map(),cache=new Map(),errors=new Set(),loading=new Set()
 let mounts=[],open=true,busy=0,epoch=0,shift=0,active,shown=[],lastRefresh=0
 const now=()=>Date.now()+shift
 function ask(op,args={},progress){
  return new Promise((resolve,reject)=>{
   const seq=++sequence
   if(!stationNative?.({...args,seq,op})){reject(Error('此操作需要在新版智齿中完成'));return}
   if(progress)busy=seq
   const timeout=setTimeout(()=>{pending.delete(seq);reject(Error('请求超时，请刷新后查看'))},progress?1800000:60000)
   pending.set(seq,{resolve,reject,timeout,progress})
  })
 }
 function reply({detail:r}){
  const job=pending.get(r?.seq)
  if(!job)return
  if(Number.isFinite(r.progress)){job.progress?.(r.progress);return}
  clearTimeout(job.timeout);pending.delete(r.seq)
  if(r.now)shift=r.now-Date.now()
  if(r.ok)job.resolve(r)
  else{
   if(r.signedOut&&mounts.length)login(r.message)
   job.reject(Error(r.message||'请稍后重试'))
  }
 }
 function login(message=''){
  if(!open)return
  epoch++;mounts=[];shown=[];active=null;busy=0;errors.clear();loading.clear();cache.clear()
  dialog.close();dialog.replaceChildren()
  msg.textContent=message;body.innerHTML=loginView
  find('form').onsubmit=async e=>{
   e.preventDefault()
   const form=e.target,submit=form.querySelector('button')
   if(submit.disabled)return
   submit.disabled=true;msg.textContent='正在登录…'
   const data=Object.fromEntries(new FormData(form))
   form.elements.password.value='';form.elements.otp_code.value=''
   try{ready((await ask('login',data)).mounts)}
   catch(e){msg.textContent=e.message;submit.disabled=false}
  }
 }
 function ready(stores){
  if(!open)return
  if(!stores?.length)return login()
  msg.textContent='';mounts=stores;body.innerHTML=signedIn(mounts)
  const ed=find('.st-edit')
  ed.onpaste=paste;ed.ondrop=e=>e.preventDefault()
  ed.oninput=()=>{find('[data-st=text]').disabled=busy!==0||!ed.innerText.trim()}
  ed.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();find('[data-st=text]').click()}}
  ed.oninput();refresh()
 }
 function draw(){
  if(!open||!mounts.length)return
  const labels=new Map(mounts.map(m=>[m.id,m.label]))
  const at=now()
  shown=[...cache.values()].flat().filter(r=>r.expires>at).sort((a,b)=>b.created-a.created)
  find('.st-info').textContent=[errors.size?[...errors].map(k=>labels.get(k)).join('、')+' 读取失败，请刷新':'',loading.size?'正在读取 '+[...loading].map(k=>labels.get(k)).join('、'):''].filter(Boolean).join(' · ')
  find('.st-take h2 span').textContent=shown.length
  find('.st-list').innerHTML=shown.map((r,i)=>`<article>
   <button type="button" data-st="row" data-row="${i}"><i>${I(r.kind==='file'?'bag':'edit',20)}</i>
   <span><b>${E(r.kind==='text'?(r.name==='富文本.html'?'富文本':'文字')+' · '+time(r.created):r.name)}</b>
   <small>${E(labels.get(r.store))} · ${size(r.size)} · ${left(r.expires-at)}</small></span>${I('right',18)}</button></article>`).join('')||(!loading.size&&!errors.size?'<p>还没有待取内容</p>':'')
  if(active&&active.expires<=at){dialog.close();notice('这条中转内容已过期')}
 }
 async function refresh(only){
  lastRefresh=Date.now()
  const token=epoch
  await Promise.all(mounts.filter(m=>!only||only===m.id).map(async({id:store})=>{
   if(loading.has(store))return
   loading.add(store);draw()
   try{
    const r=await ask('list',{store})
    if(token===epoch){cache.set(store,r.rows);errors.delete(store)}
   }catch{if(token===epoch)errors.add(store)}
   finally{if(token===epoch){loading.delete(store);draw()}}
  }))
 }
 function show(item){
  active=item
  const file=item.kind==='file'
  dialog.innerHTML=`<h2>${E(item.name)}</h2><p>${size(item.size)} · ${left(item.expires-now())}</p>
    ${file?'':'<div class="st-rich st-preview" dir="auto">正在读取…</div>'}
    <div class="st-tools">${button('remove','删除')}${button('close','关闭')}
    ${file?button('download','另存为','st-primary'):button('copy',I('copy',16)+' 复制','st-primary')}</div>`
  dialog.showModal()
  if(file)return
  const pre=find('.st-preview'),copy=find('[data-st=copy]')
  copy.disabled=true
  ask('read',{id:item.id,store:item.store}).then(r=>{
   if(item!==active)return
   if(r.rich){const out=cleanHTML(r.text);pre.replaceChildren(...out.childNodes)}
   else pre.textContent=r.text
   copy.disabled=false
  }).catch(e=>{pre.textContent=e.message})
 }
 dialog.onclose=()=>{if(!dialog.open){active=null;dialog.replaceChildren()}}
 async function perform(op){
  const ed=find('.st-edit'),status=find('.st-status')
  const file=op==='upload'||op==='download'
  const item=active
  const b=item?{store:item.store,id:item.id,name:item.name,size:item.size,confirm:op==='remove'}:{store:find('#st-store').value,ttl:+find('#st-ttl').value}
  if(op==='text'){
   b.rich=!!ed.querySelector('*');b.text=b.rich?cleanHTML(ed.innerHTML).innerHTML:ed.innerText
   if(new TextEncoder().encode(b.text).length>1048576)throw Error('文字最多 1 MB，请分段发送')
  }
  if(dialog.open)dialog.close()
  busy=-1
  body.querySelectorAll('button,select').forEach(n=>n.disabled=true)
  ed.contentEditable='false'
  status.innerHTML='<span></span>'+(file?button('stop','取消传输'):'')
  const state=status.querySelector('span')
  state.textContent=file?'等待选择文件…':'正在处理…'
  const token=epoch
  try{
   await ask(op,b,file?v=>{state.textContent=v>=99?'正在完成传输…':'正在传输 '+v+'%'}:null)
   if(op==='text')ed.replaceChildren()
   if(op==='logout')return
   if(op==='remove')cache.set(b.store,(cache.get(b.store)||[]).filter(x=>x.id!==item.id))
   notice(op==='download'?'文件已保存':op==='remove'?'已删除':'已发送到中转站')
   if(op!=='download')await refresh(b.store)
  }finally{
   if(op==='logout')login()
   else if(token===epoch){
    busy=0;status.replaceChildren();ed.contentEditable='true'
    body.querySelectorAll('button,select').forEach(n=>n.disabled=false);ed.oninput()
   }
  }
 }
 page.onclick=async e=>{
  const hit=e.target.closest('[data-st]'),op=hit?.dataset.st
  if(!hit||hit.disabled)return
  try{
   if(op==='stop'&&busy>0){
    stationNative({seq:++sequence,op:'stop',target:busy});hit.disabled=true;hit.textContent='正在取消…';return
   }
   if(busy)return
   if(op==='row')show(shown[+hit.dataset.row])
   else if(op==='close')dialog.close()
   else if(op==='refresh')await refresh()
   else if(op==='remove')dialog.innerHTML=`<h2>删除这条内容？</h2><p>${E(active.name)} 将从中转站删除，其他设备也无法再取件。</p><div class="st-tools">${button('close','取消')}${button('confirm','确认删除','st-primary')}</div>`
   else if(op==='copy'){await copy(find('.st-preview'));dialog.close();notice('已复制')}
   else if(['upload','text','download','confirm','logout'].includes(op))await perform(op==='confirm'?'remove':op)
  }catch(e){notice(op==='copy'?'复制失败，请长按文字选取':e.message)}
 }
 addEventListener('duoStation',reply)
 ask('status').then(r=>ready(r.mounts)).catch(e=>login(e.message))
 const timer=setInterval(()=>{
  if(document.hidden||busy||!mounts.length)return
  if(Date.now()-lastRefresh>90000&&!dialog.open)refresh()
  else if(active&&active.expires<=now()||shown.some(r=>r.expires<=now()))draw()
 },4000)
 const close=()=>{
  open=false;epoch++;clearInterval(timer);removeEventListener('duoStation',reply)
  dialog.close();body.replaceChildren()
  for(const job of pending.values())clearTimeout(job.timeout)
  pending.clear()
 }
 close.back=()=>{if(!dialog.open)return false;dialog.close();return true}
 return close
}
