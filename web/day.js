import {esc as E,icon as I,native} from './platform.js';
import {portrait} from './friends.js';
import {dayNative} from './profile-store.js';
import {mountVoice} from './day-voice.js';
import {dayStore} from './day-store.js';
import {weather,symbol,tint,wash,horizon} from './day-sky.js';

const pad=n=>String(n).padStart(2,'0');
const stamp=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const when=s=>new Date(s+'T12:00:00');
const shift=(s,i)=>{const d=when(s);d.setDate(d.getDate()+i);return stamp(d)};
const label=s=>+s.slice(5,7)+'月'+ +s.slice(8)+'日';
const week=s=>'星期'+'日一二三四五六'[when(s).getDay()];
const time=n=>pad(new Date(n).getHours())+':'+pad(new Date(n).getMinutes());
const empty=date=>({date,sky:0,end:null,items:[],note:'',after:[]});
const btn=(key,html,cls='',attr='')=>'<button type="button" data-day="'+key+'" class="'+cls+'" '+attr+'>'+html+'</button>';
const round=(key,icon,name)=>btn(key,I(icon,20),'dy-icon','aria-label="'+name+'"');
const smile=e=>e.items.length?e.items.filter(it=>it.done).length/e.items.length:0;
const profile=(p,n=36)=>portrait(p?.avatar??0,n);
function forecast(active,prefix){
 return '<div class="dy-weather">'+weather.map((t,i)=>btn(prefix+i,symbol(i)+'<span>'+t+'</span>','','style="--dy-c:'+tint(i)+'" aria-pressed="'+(i===active)+'"')).join('')+'</div>'
}
// Keep the time separate so editing the words never loses a timed plan.
function itemValue(raw,time,keep){
 let text=raw.trim();
 if(!time){
  const m=text.match(/(?:^|\s*)(上午|中午|下午|晚上|早上)?\s*([01]?\d|2[0-3])(?:[：:]([0-5]\d)|点(?:([0-5]?\d)分?|半)?)(?=\s|$)/);
  if(m&&text.replace(m[0],'').trim()){
   let h=+m[2];
   if(h<12&&['下午','晚上','中午'].includes(m[1]))h+=12;
   time=pad(h)+':'+pad(m[3]||m[4]||(/半/.test(m[0])?30:0));
   text=text.replace(m[0],' ').trim()
  }
 }
 return {text,time,done:false,keep}
}

export function mountDay(root,self,notice,buzz){
 let today=stamp(new Date()),selected='',month='',limit=24,mode='',editing,shared,ownerAtEdit;
 let lastSky,lastSun,editItem=-1,reviewDate,prevPair,seen=false,disposed=false,touchAt=0;
 const d=dayStore(self,changed,notice,{native:dayNative});
 const bell=dayNative?round('reminders','dayBell','提醒与桌面小组件'):'';
 dayNative?.('opened');
 const own=date=>d.rows().find(r=>r.mine&&r.entry.date===date);
 const find=id=>root.querySelector('#'+id);
 root.innerHTML='<div id="day-content"></div><div id="day-layer" hidden></div>';
 const layer=find('day-layer'),content=find('day-content');
 function changed(){
  if(disposed)return;
  if(seen&&d.pair!==prevPair){
   if(mode==='pair'||mode==='unlink')close();
   if(mode==='edit'||mode==='erase'||mode==='after'){
    // A draft written for a previous relationship is always kept local.
    shared=false;
    const box=find('day-share');
    if(box){box.checked=false;box.disabled=true;find('day-recipient').textContent='仅保存在本机'}
   }
   if(prevPair||mode!=='edit')notice(d.pair?'已与 '+(d.peer?.name||'伙伴')+' 绑定':'已解除绑定，本机日记保留')
  }
  if(d.status==='online'){seen=true;prevPair=d.pair}
  paint();
  if(mode==='pair')pairPanel();
  if(mode==='calendar')calendar()
 }
 function rowView(r){
  const {entry:e,mine,shared,pending,at}=r,who=mine?self:d.peer;
  const todayRow=e.date===today,yesterday=e.date===shift(today,-1);
  const mutable=mine&&(todayRow||yesterday);
  const tag=pending?'等待同步':!mine?'':shared?'已分享':'仅自己';
  const a=e.items.map((v,i)=>{
   const text=(v.time?'<time>'+E(v.time)+'</time> ':'')+E(v.text);
   const cls='dy-task'+(v.done?' is-done':'');
   return {keep:v.keep,html:mutable?btn('done'+i,text,cls,'aria-pressed="'+v.done+'"'):'<span class="'+cls+'">'+text+'</span>'}
  });
  const list=k=>a.filter(v=>v.keep===k).map(v=>v.html).join('、');
  const effect=e.end??e.sky;
  const sky='<span class="dy-chip" style="background:'+wash(e)+'">'+symbol(e.sky,16)+weather[e.sky]+(e.end!=null?I('arrow',13)+symbol(e.end,16)+weather[e.end]:'')+'</span>';
  const h=when(e.date),dt=todayRow?'今天':yesterday?'昨天':(h.getFullYear()===new Date().getFullYear()?'':h.getFullYear()+'年')+label(e.date);
  const timeLabel=stamp(new Date(at))===e.date?' · '+time(at):'';
  const title=profile(who,38)+'<div class="dy-by"><b>'+E(who?.name||'伙伴')+'</b><small>'+dt+timeLabel+(tag?' · '+tag:'')+'</small></div>';
  const pen=mine?round('edit','edit',mutable?'编辑这一天':'回顾与分享'):'';
  return '<article data-owner="'+(mine?'mine':'peer')+'" data-key="'+e.date+'" style="--dy-c:'+tint(effect)+';--dy-up:'+Math.round(smile(e)*65)+'%">'+
    '<div class="dy-author">'+title+sky+pen+'</div>'+
    (a.length?'<div class="dy-sentence">'+(list(false)?'想做的 '+list(false)+'。':'')+(list(true)?' 别忘了 '+list(true)+'。':'')+'</div>':'')+
    (e.note?'<p class="dy-note">'+E(e.note)+'</p>':'')+
    (e.after.length?'<div class="dy-reviews">'+e.after.map(b=>'<p><b>'+label(b.date)+' 回顾</b> '+E(b.text)+'</p>').join('')+'</div>':'')+
    (yesterday&&mine&&e.items.some(v=>!v.done)?btn('yesterday','整理昨天没做完的事 '+I('right',15),'dy-quiet'):'')+
    (mine&&e.end===null&&todayRow?btn('evening',I('sunrise',17)+' 记录晚安天气','dy-quiet'):'')+
    '</article>'
 }
 function paint(){
  const all=d.rows(),me=all.find(r=>r.mine&&r.entry.date===today)?.entry;
  const rows=selected?all.filter(r=>r.entry.date===selected):all;
  const partner=d.pair?profile(d.peer,25)+'<b>'+E(d.peer?.name||'已绑定')+'</b>':I('people',17)+'绑定伙伴';
  const current=me?.end??me?.sky??0;
  const sun=me?smile(me):0;
  const top='<div class="dy-hero">'+horizon(current,lastSky===current?lastSun:sun)+
   '<div class="dy-top"><h1>Day to Day</h1>'+btn('pair',partner,'dy-pill')+bell+round('calendar','calendar','查看日历')+'</div>'+
   '<div class="dy-date"><span>'+today.slice(0,4)+' 年　'+week(today)+'</span><h2>'+label(today)+'</h2>'+
   btn('compose',I(me?'edit':'plus',18)+(me?'编辑今天':'写下今天'),'dy-start')+'</div></div>';
  const status=d.status!=='online'||d.pending?btn('retry',d.status==='connecting'?'正在连接…':d.status==='offline'?'已离线 · 重连':d.pending+' 条待同步','dy-sync'):'';
  const intro=me?'':'<section class="dy-first"><h3>今天的心情，是什么天气？</h3>'+forecast(-1,'begin')+'</section>';
  const head='<div class="dy-head"><h3>'+(selected?label(selected):d.pair?'我们的日常':'我的日常')+'</h3>'+status+(selected?btn('all','查看全部 '+I('x',15),'dy-quiet'):'')+'</div>';
  const blank='<div class="dy-blank">'+(selected?'这一天还没有记录。':d.pair?'把今天的心情和计划，留给彼此。':'写下想做的事，完成后轻点划掉。<br>绑定伙伴后，你们分享的日子会出现在这里。')+'</div>';
  const from=lastSun;lastSun=sun;lastSky=current;
  content.innerHTML=top+'<div class="dy-stream">'+(selected?'':intro)+head+(rows.length?rows.slice(0,limit).map(rowView).join(''):blank)+
   (rows.length>limit?btn('more','更早的日子','dy-more'):'')+'</div>';
  if(from!==sun){
   const orb=content.querySelector('.dy-orb');
   requestAnimationFrame(()=>requestAnimationFrame(()=>{orb.style.transform='translateY('+(-48*sun)+'px)'}))
  }
 }
 function modal(name,title,body){
  const old=mode===name?layer.querySelector('.dy-panel')?.scrollTop||0:0;
  mode=name;
  root.classList.add('dy-open');layer.hidden=false;
  layer.innerHTML='<section role="dialog" aria-modal="true" aria-label="'+title+'" class="dy-panel"><div class="dy-title"><h2>'+title+'</h2>'+round('close','x','关闭')+'</div>'+body+'</section>';
  layer.firstChild.scrollTop=old;
 }
 function close(){
  voice?.cancel();mode='';layer.hidden=true;layer.innerHTML='';root.classList.remove('dy-open')
 }
 function pairPanel(){
  const value=find('day-join')?.value||'';
  const focused=document.activeElement===find('day-join');
  const offline=d.status!=='online',disabled=d.busy||offline?'disabled':'';
  const tip=offline?btn('retry',d.status==='connecting'?'正在连接…':'网络未连接，点此重试','dy-quiet'):'';
  if(d.pair){
   modal('pair','我的日常伙伴','<div class="dy-duet">'+profile(self,57)+I('heart',21,true)+profile(d.peer,57)+'</div>'+
    '<h3 class="dy-center">'+E(d.peer?.name||'已绑定')+'</h3><p class="dy-help">只有你们两人能看到分享的日记。编辑某天的日记，关掉分享后保存，即可撤回。</p>'+tip+
    btn('unlink','解除绑定','dy-danger',disabled));
  }else{
   const code=d.code?'<div class="dy-ticket"><strong id="day-code">'+d.code.slice(0,4)+' '+d.code.slice(4)+'</strong><span>一次有效 · '+time(d.expires)+' 前使用</span>'+
    '<div>'+btn('copy',I('copy',16)+' 复制邀请码','dy-quiet')+btn('cancelInvite','撤销','dy-quiet',disabled)+'</div></div>':
    btn('invite',I('plus',18)+' 生成邀请码','dy-primary',disabled);
   modal('pair','绑定日常伙伴','<p class="dy-help">把邀请码发给一个人，对方输入后即绑定。彼此分享的日记会同步到同一条时间线。已有日记保持私密。</p>'+code+tip+
    '<div class="dy-alt">或输入对方的邀请码</div><div class="dy-input"><input id="day-join" autocomplete="off" inputmode="numeric" maxlength="12" placeholder="8 位邀请码" value="'+E(value)+'">'+btn('join','绑定','dy-add',disabled)+'</div>');
   if(focused)find('day-join')?.focus()
  }
 }
 function calendar(){
  const m=when(month+'-01'),n=new Date(m.getFullYear(),m.getMonth()+1,0).getDate();
  const byDate=new Map();
  for(const {entry:e,mine} of d.rows()){
   const v=byDate.get(e.date)||[];v[mine?0:1]=wash(e);byDate.set(e.date,v)
  }
  let grid='日一二三四五六'.split('').map(v=>'<span>'+v+'</span>').join('');
  grid+='<i></i>'.repeat(m.getDay());
  for(let i=1;i<=n;i++){
   const date=month+'-'+pad(i),swatches=byDate.get(date)||[];
   grid+=btn('pick',swatches.filter(Boolean).map(c=>'<i style="background:'+c+'"></i>').join('')+'<b>'+i+'</b>',date===today?'dy-now':'',
     'data-date="'+date+'" aria-label="'+date+'" '+(date>today?'disabled':''))
  }
  modal('calendar','以前的日子','<div class="dy-month">'+round('prev','back','上个月')+month.slice(0,4)+' 年 '+ +month.slice(-2)+' 月'+btn('next',I('arrow',19),'dy-icon','aria-label="下个月" '+(month>=today.slice(0,7)?'disabled':''))+'</div><div class="dy-grid">'+grid+'</div>'+
    '<p class="dy-help">颜色来自每天的心情。'+(d.pair?'同一天的两片天空，左边是你，右边是伙伴。':'轻点日期，回顾当天的记录。')+'</p>'+btn('all','回到全部日常','dy-primary'))
 }

 function showEditor(date=today,sky){
  const row=own(date);
  editing=structuredClone(row?.entry||empty(date));
  if(sky!=null)editing.sky=sky;
  ownerAtEdit=d.pair;
  shared=!!d.pair&&(row?row.shared:true);editItem=-1;
  drawEditor()
 }
 function drawEditor(){
  const e=editing;
  const past=e.date<shift(today,-1);
  const dictate=dayNative?btn('mic',I('dayMic',21),'dy-icon dy-mic','aria-label="语音输入" aria-pressed="false"'):'';
  const hint=dayNative?'<div id="day-speech" role="status" hidden></div><div class="dy-dictate">长按 ＋ 说话，上滑取消。优先使用本机识别，系统语音服务可能联网。</div>':'';
  const input='<div id="day-plans"></div><div class="dy-input"><input id="day-item" autocomplete="off" maxlength="80" placeholder="加一件事，例如 散步 下午3点" enterkeyhint="done">'+dictate+btn('add',I('plus'),'dy-add','aria-label="添加事项"')+'</div>'+hint+
     '<div class="dy-type"><label><input type="checkbox" id="day-keep">别忘了</label><label>'+I('time',17)+'<input aria-label="时间" id="day-time" type="time"></label></div>';
  const note='<textarea wrap="soft" id="day-note" rows="3" maxlength="400" placeholder="想记下的一句话…" aria-label="一句话">'+E(e.note)+'</textarea>';
  const share='<label class="dy-publish"><span id="day-recipient">'+(d.pair&&ownerAtEdit===d.pair?'分享给 '+E(d.peer?.name||'绑定伙伴'):'仅保存在本机')+'</span><input type="checkbox" id="day-share" '+(shared?'checked ':'')+(d.pair&&ownerAtEdit===d.pair?'':'disabled')+'></label>';
  modal('edit',e.date===today?'写下今天':label(e.date)+' · '+week(e.date),
    (!past?'<h3>开始时的天气</h3>'+forecast(e.sky,'sky')+'<h3>想做的事</h3>'+input+
     '<details id="day-end" '+(e.end!=null?'open':'')+'><summary>一天结束时的天气 <span>'+(e.end==null?'选填':weather[e.end])+'</span></summary>'+forecast(e.end,'end')+'</details>'+note:
     '<p class="dy-help">过去的日子保持原样，可以补写今天的回顾。</p>')+
    (e.date<today&&e.after.length<8?'<textarea id="day-after" maxlength="200" rows="2" placeholder="补一句回顾，记在 '+label(today)+'…" aria-label="回顾"></textarea>':'')+
    share+btn('save','保存','dy-primary')+(own(e.date)?btn('erase','删除这一天','dy-danger'):''));
  plans()
 }
 function plans(){
  const el=find('day-plans');if(!el)return;
  el.innerHTML=editing.items.map((v,i)=>'<div class="dy-plan">'+btn('line'+i,(v.keep?'别忘了 · ':'')+E(v.text)+(v.time?'　'+E(v.time):''),i===editItem?'dy-active':'')+round('del'+i,'x','移除事项')+'</div>').join('')
 }
 function startItem(i=-1){
  const item=editing.items[i];editItem=i;
  find('day-item').value=item?.text||'';
  find('day-time').value=item?.time||'';
  find('day-keep').checked=!!item?.keep;
  root.querySelector('[data-day="add"]').innerHTML=I(item?'check':'plus');
  plans();if(item)find('day-item').focus()
 }
 function capture(){
  const el=find('day-item');
  if(el){
   const item=itemValue(el.value,find('day-time').value,find('day-keep').checked);
   if(!item.text){notice('写下一件想做的事');el.focus();return false}
   if(editItem>=0)editing.items[editItem]={...item,done:editing.items[editItem].done};
   else if(editing.items.length>=16){notice('一天最多 16 件事');return false}
   else editing.items.push(item);
   startItem()
  }
  return true
 }
 function saveEditor(){
  if(find('day-speech')&&!find('day-speech').hidden)return notice('请先结束语音输入，等文字显示后再保存');
  const el=find('day-item');
  if(el&&(el.value.trim()||editItem>=0)&&!capture())return;
  const note=find('day-note'),text=find('day-after')?.value.trim();
  if(note)editing.note=note.value.trim();
  const next=structuredClone(editing);
  if(text)next.after.push({date:today,text});
  const share=!!d.pair&&d.pair===ownerAtEdit&&find('day-share').checked;
  if(d.save(next,share)){
   if(selected!==next.date){selected='';root.scrollTop=0}
   buzz(12);close();paint();
   if(d.status!=='online'&&d.pending)notice('已存本机，联网后回到日常自动同步')
  }
 }
 function leftovers(){
  const row=own(shift(today,-1));
  if(!row||!row.entry.items.some(t=>!t.done)){close();return}
  reviewDate=row.entry.date;
  modal('yesterday','昨天没做完的事',row.entry.items.map((it,i)=>it.done?'':'<div class="dy-left"><strong>'+E(it.text)+'</strong><div>'+
    btn('move'+i,'挪到今天')+btn('finish'+i,'其实做了')+btn('drop'+i,'放下')+'</div></div>').join(''))
 }
 function resolve(action,index){
  const row=own(reviewDate);
  if(!row||row.entry.date!==shift(today,-1))return close();
  const old=structuredClone(row.entry),it=old.items[index];
  if(!it||it.done)return;
  if(action==='move'){
   const to=own(today),next=structuredClone(to?.entry||empty(today));
   if(next.items.length>=16)return notice('今天的事项已满');
   if(to?.shared&&!row.shared&&!mode.startsWith('confirm')){
    modal('confirm','移到分享中的日记？','<p class="dy-help">今天的日记已分享，伙伴也会看到这件事。</p>'+btn('confirm'+index,'确认移入','dy-primary'));return
   }
   next.items.push(it);
   if(!d.save(next,!!to?.shared))return
  }
  if(action==='finish')it.done=true;else old.items.splice(index,1);
  if(d.save(old,row.shared))leftovers()
 }
 function paintChoice(group,choice){
  for(const [i,b] of [...group.querySelectorAll('button')].entries())b.setAttribute('aria-pressed',String(i===choice))
 }
 function speech(parts){
  if(mode!=='edit'||!find('day-item'))return;
  const proposed=parts.map(p=>itemValue(p,'',find('day-keep').checked));
  if(proposed.some(i=>!i.text||[...i.text].length>80))return notice('一句最多 80 字，请分开说');
  if(proposed.length+editing.items.length>16)return notice('剩余位置不足，一天最多 16 件事');
  editing.items.push(...proposed);plans();buzz(10);
  notice('已加到草稿，轻点事项可以修改')
 }
 const voice=dayNative?mountVoice(root,(op,id)=>dayNative('voice',{op,id}),speech,notice):null;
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
  const clock=(key,title,i)=>'<div class="dy-setting">'+symbol(i,22)+'<label for="day-'+key+'">'+title+'</label><input id="day-'+key+'" type="time" value="'+E(cfg[key])+'">'+btn('clear'+key,I('x',15),'dy-clear','aria-label="关闭'+title+'"')+'</div>';
  const opts=[-1,0,5,10,15,30].map(v=>'<option value="'+v+'" '+(cfg.lead===v?'selected':'')+'>'+(v<0?'关闭':v===0?'准时':'提前 '+v+' 分钟')+'</option>').join('');
  const hours=clock('morning','早安计划',0)+clock('evening','晚安回顾',3)+'<div class="dy-setting">'+I('time',21)+'<label for="day-lead">我的待办</label><select id="day-lead">'+opts+'</select></div>';
  const pin=cfg.pin?btn('pin',I('plus',16)+' 添加到桌面','dy-quiet'):'<p class="dy-help">长按桌面空白处，在小组件中选择「智齿组合 · 日常」。</p>';
  modal('reminders','提醒与桌面','<div class="dy-settings">'+hours+'</div>'+
   '<div class="dy-dictate">留空关闭早晚提醒。已写计划或记录晚安，当天不再提醒。待办只提醒自己，完成即取消。</div><div id="day-permission"></div>'+
   '<section class="dy-widget-info"><h3>我们的日常</h3><p>桌面会显示自己的记录（含仅自己可见的内容）和伙伴的分享。轻点圆圈即可勾选或撤销自己的事项。</p>'+
   '<div class="dy-mini" aria-hidden="true">'+weather.map((v,i)=>'<i style="background:'+tint(i)+'">'+symbol(i,18)+'</i>').join('')+'</div>'+pin+'</section>'+
   btn('saveReminders','保存提醒','dy-primary'));
  permissions()
 }
 function dailyEvent(e){
  const type=e.detail?.type;
  if(type==='dayHelp')notice('请从系统设置或桌面小组件列表操作');
  if(type==='daySettings'||type==='dayResume')permissions();
  if(type==='daySettings'&&mode!=='reminders'){
   const c=dayNative('settings');
   if(c&&!c.granted&&(c.morning||c.evening||c.lead>=0))notice('已保存，请在系统设置中开启通知')
  }
  if(type==='dayResume')rollover()
 }
 function act(el){
  const action=el.dataset.day;
  const [,key,n]=action.match(/^([a-zA-Z]+)(\d*)$/),i=+n;
  const card=el.closest('article')?.dataset.key;
  switch(key){
   case 'reminders':return reminders();
   case 'pin':case 'exact':case 'notifications':if(!dayNative(key))notice('请在安卓系统中操作');return;
   case 'clearmorning':case 'clearevening':find('day-'+key.slice(5)).value='';return;
   case 'saveReminders':{
    const cfg={morning:find('day-morning').value,evening:find('day-evening').value,lead:+find('day-lead').value};
    if(!dayNative('configure',cfg))return notice('请重新点按保存');
    close();notice('已保存提醒');return
   }
   case 'compose':return showEditor();
   case 'begin':return showEditor(today,i);
   case 'edit':return showEditor(card);
   case 'evening':showEditor(today);find('day-end').open=true;find('day-end').scrollIntoView({block:'center'});break;
   case 'sky':editing.sky=i;paintChoice(el.parentElement,i);break;
   case 'end':editing.end=editing.end===i?null:i;paintChoice(el.parentElement,editing.end);find('day-end').querySelector('summary span').textContent=weather[editing.end]||'选填';break;
   case 'line':if(editItem!==i&&find('day-item').value.trim()&&!capture())return;startItem(i);break;
   case 'add':if(capture())find('day-item').focus();break;
   case 'del':editing.items.splice(i,1);if(editItem===i)startItem();else if(editItem>i)editItem--;plans();break;
   case 'save':return saveEditor();
   case 'erase':return modal('erase','删除这一天？','<p class="dy-help">将删除 '+label(editing.date)+' 的记录和回顾，已分享的内容也会撤回。无法恢复。</p>'+btn('eraseYes','确认删除','dy-primary dy-red'));
   case 'eraseYes':if(d.erase(editing.date)){selected='';close();paint()}break;
   case 'done':{
    const row=own(card);if(!row||card<shift(today,-1))return;
    const e=structuredClone(row.entry);if(!e.items[i])return;
    e.items[i].done=!e.items[i].done;
    if(d.save(e,row.shared))buzz(9);break
   }
   case 'yesterday':return leftovers();
   case 'move':case 'finish':case 'drop':return resolve(key,i);
   case 'confirm':return resolve('move',i);
   case 'calendar':month=(selected||today).slice(0,7);return calendar();
   case 'prev':case 'next':{
    const date=when(month+'-01');date.setMonth(date.getMonth()+(key==='prev'?-1:1));
    if(date.getFullYear()>=2000&&stamp(date)<=today)month=stamp(date).slice(0,7);
    return calendar()
   }
   case 'all':case 'pick':selected=el.dataset.date||'';limit=24;close();paint();root.scrollTop=0;break;
   case 'more':limit+=24;paint();break;
   case 'close':return close();
   case 'retry':d.retry();break;
   case 'pair':return pairPanel();
   case 'invite':d.send('invite');break;
   case 'cancelInvite':d.send('cancel');break;
   case 'join':{
    const code=find('day-join').value.replace(/\s/g,'');
    if(!/^[0-9]{8}$/.test(code))return notice('请输入对方的 8 位邀请码');
    d.send('join',{code});break
   }
   case 'copy':{
    if(!d.code||Date.now()>=d.expires)return notice('邀请码已过期');
    const code=d.code;
    if(native?.copy){native.copy(code);notice('邀请码已复制')}
    else if(navigator.clipboard)navigator.clipboard.writeText(code).then(()=>notice('邀请码已复制')).catch(()=>notice('请长按复制邀请码'));
    else notice('请长按复制邀请码');
    break
   }
   case 'unlink':return modal('unlink','解除日常绑定？','<p class="dy-help">双方分享的日记将从服务器移除，各自在本机写下的日记会保留。此操作不影响好友房间和游戏存档。</p>'+btn('unlinkYes','确认解除','dy-primary dy-red'));
   case 'unlinkYes':d.send('unlink');break
  }
 }
 function click(e){
  const el=e.target.closest('[data-day]');
  if(el&&!el.disabled&&(!mode||layer.contains(el)))act(el);
  else if(e.target===layer&&mode!=='edit')close()
 }
 function enter(e){
  if(e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  if(e.target.id==='day-item'||e.target.id==='day-join'){
   e.preventDefault();root.querySelector('[data-day='+(e.target.id==='day-item'?'add':'join')+']')?.click()
  }
 }
 function fit(){root.style.setProperty('--dy-height',root.clientHeight+'px')}
 const resize=window.ResizeObserver?new ResizeObserver(fit):null;
 resize?.observe(root);fit();
 function rollover(){
  const now=stamp(new Date());
  if(now!==today){today=now;paint()}
  if(dayNative&&!document.hidden){
   const updated=d.collect();
   if(updated.length){
    if(mode==='edit')for(const p of updated)if(editing.date===p.date){
     const i=editing.items[p.index];
     if(i&&p.text===i.text&&p.time===i.time&&p.keep===i.keep)i.done=p.done
    }
    paint()
   }
  }
 }
 function pull(e){touchAt=!mode&&root.scrollTop<=0&&e.touches.length===1?e.touches[0].clientY:-1}
 function release(e){
  if(!mode&&touchAt>=0&&!root.scrollTop&&e.changedTouches[0]?.clientY-touchAt>92){month=today.slice(0,7);calendar()}
  touchAt=-1
 }
 const events={click,keydown:enter,touchstart:pull,touchend:release};
 for(const [name,fn] of Object.entries(events))root.addEventListener(name,fn,{passive:name.startsWith('touch')});
 if(dayNative)window.addEventListener('duoDay',dailyEvent);
 document.addEventListener('visibilitychange',rollover);
 const timer=setInterval(rollover,30000);
 prevPair=d.pair;paint();d.start();
 function stop(){
  voice?.();window.removeEventListener('duoDay',dailyEvent);
  disposed=true;resize?.disconnect();clearInterval(timer);document.removeEventListener('visibilitychange',rollover);
  for(const [name,fn] of Object.entries(events))root.removeEventListener(name,fn);
  d.stop()
 }
 stop.open=target=>{
  rollover();
  if(mode==='edit'){notice('已保留正在编辑的草稿');return}
  if(mode)close();
  if(/^sky[0-6]$/.test(target))return showEditor(today,+target.slice(-1));
  if(target==='compose')return showEditor();
  if(target==='evening')return act({dataset:{day:'evening'},closest:()=>null});
  selected=/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(target)?target:'';
  limit=24;paint();root.scrollTop=0
 };
 stop.back=()=>{if(mode)close();else if(selected){selected='';paint()}else return false;return true};
 return stop
}
