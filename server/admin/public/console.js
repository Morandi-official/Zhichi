'use strict';
(() => {
 const $ = id => document.getElementById(id);
 const mk = (tag, text, cls) => {
   const e = document.createElement(tag);
   if (cls) e.className = cls;
   if (text != null) e.textContent = text;
   return e;
 };
 const activities = {air:'飞机大战', blade:'双刃战士', box:'僵尸危机 3', ice:'坏蛋冰淇淋',
   drift:'漂移竞速', sand:'沙画消消消', papa:'老爹汉堡店', slime:'史莱姆实验室',
   rabbit:'兔子过河', bt:'BT 一起看', xt:'XT 一起看', hg:'红果一起看', call:'视频通话'};
 const date = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', hour12:false,
   month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit'});
 const when = ms => Number.isFinite(ms) ? date.format(ms) : '—';
 const number = (n, unit='') => Number.isFinite(n) ? n.toLocaleString('zh-CN') + unit : '—';
 const size = n => !Number.isFinite(n) ? '—' : n >= 1024 ? (n/1024).toFixed(1)+' GiB' : Math.round(n)+' MiB';
 const uptime = n => !Number.isFinite(n) ? '—' : (n>=86400 ? Math.floor(n/86400)+' 天 ' : '') +
   Math.floor(n%86400/3600)+' 小时 '+Math.floor(n%3600/60)+' 分钟';
 const pill = (t,on) => mk('span', t, on?'pill':'pill idle');
 let readyTimer,expiryTimer,watchInvite;
 let signed = false, loading = false, mutating = false, generation = 0, timer;
 const dialog = $('confirm');
 function toast(text) {
   clearTimeout(timer);
   $('toast').textContent = text;
   $('toast').hidden = false;
   timer = setTimeout(() => $('toast').hidden = true, 4800);
 }
 async function api(action, data={}) {
   const abort = new AbortController();
   const timeout = setTimeout(()=>abort.abort(), 18000);
   try {
     const r = await fetch('/admin/api/'+action, {
       method:'POST', credentials:'same-origin', mode:'same-origin', redirect:'error',
       cache:'no-store', signal:abort.signal, body:JSON.stringify(data),
       headers:{'Content-Type':'application/json','X-Zhichi-Admin':'1'}
     });
     const body = await r.json().catch(()=>null);
     if (r.status===401 && action!=='login') {
       if(signed) lock('会话已过期，请重新登录。');
       else if(action==='status') return null;
     }
     if (!r.ok || !body?.ok) throw new Error(body?.message || '请求失败，请稍后重试。');
     return body;
   } catch (e) {
     if (e instanceof TypeError || e.name==='AbortError') {
       throw new Error(['issue','closeRoom','grant','invite','chime'].includes(action)
         ? '未收到操作结果。请先刷新并核对操作记录，避免重复操作。' : '连接中断，请稍后重试。');
     }
     throw e;
   } finally { clearTimeout(timeout); }
 }
 function clearModal(){
   clearTimeout(readyTimer);clearTimeout(expiryTimer);watchInvite=null;
   $('title').textContent='';
   for(const id of ['content','recipient']){$(id).hidden=true;$(id).replaceChildren()}
   $('approve').disabled=false;
   $('rewards').className='';
   $('rewards').setAttribute('aria-label','新兑换码');
   $('rewards').value='';
   $('rewards').hidden=true;
   $('approve').onclick=null;
   $('description').textContent=$('problem').textContent='';
 }
 function lock(message) {
   signed=false;
   generation++;
   if (dialog.open) dialog.close();
   clearModal();
   $('desk').hidden=true;
   $('signin').hidden=false;
   $('toast').hidden=true;
   $('warning').textContent=message;
   $('login').reset();
   $('lookup').reset();
   $('chimeForm').reset();$('chimeTime').setCustomValidity('');
   clearTimeout(chimeTimer);currentChime=null;
   selected.clear();
   $('members').hidden=true;$('grantHistory').open=false;
   $('toast').textContent='';
   for(const id of ['chimeStatus','chimeClock','chimeTarget','pending','accountNote','profiles','access','ledger','result','totals','health','sessions','stats','carStats','events','codes','release','issued','checked']) $(id).replaceChildren();
 }
 function table(id, headings, rows, empty) {
   if(!rows.length) return $(id).replaceChildren(mk('p',empty,'blank'));
   const wrap=mk('div',null,'list'), t=mk('table');
   const top=t.createTHead().insertRow();
   for(const label of headings){
     const h=mk('th',label);h.scope='col';top.append(h);
   }
   const body=t.createTBody();
   for (const values of rows) {
     const row=body.insertRow();
     for(const v of values) row.insertCell().append(v??'—');
   }
   wrap.append(t);
   const prev=$(id).querySelector('.list');
   const x=prev?.scrollLeft||0, y=prev?.scrollTop||0;
   $(id).replaceChildren(wrap);
   wrap.scrollTo(x,y);
 }
 const resources=['金币','选关券','消除','打乱','磁铁'];
 const modes={native:'原生',recovery:'兼容'};
 const counts=w=>[w?.coins,w?.tickets,w?.items?.[0],w?.items?.[1],w?.items?.[2]];
 const stamp=ts=>Number.isFinite(ts)&&ts>0?when(ts):'暂无记录';
 const selected=new Map();
 function portrait(user){
   const el=mk('span',Array.from(user.name||'智')[0],'member-portrait');
   el.setAttribute('aria-hidden','true');
   const n=user.avatar;
   if(Number.isInteger(n)&&n>=0&&n<20){
     // Same inset and permanent avatar slots as web/friends.js.
     const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),img=document.createElementNS(ns,'image');
     const x=Math.round((n%5+.5)*1402/5)-137,y=Math.round((Math.floor(n/5)+.5)*1122/4)-137;
     svg.setAttribute('viewBox',[x,y,274,274].join(' '));
     img.setAttribute('href','/admin/friends.webp');
     img.setAttribute('width','1402');img.setAttribute('height','1122');
     svg.append(img);el.append(svg);
   }
   return el;
 }
 function identity(u,target){
   const el=mk('div',null,'member-head'),info=mk('div');
   info.append(mk('h3',u.name||'未同步昵称'),mk('small','ID '+u.id));
   el.append(portrait(u),info,target?mk('span',target,'mode'):pill(u.online?'在线':'离线',u.online));
   return el;
 }
 function pairTime(name,ts){
   const line=mk('span',name);
   line.append(mk('time',stamp(ts)));
   return line;
 }
 function memberCard(u){
   const el=mk('article',null,'member paper'),times=mk('div',null,'times');
   times.append(pairTime('最近上线',u.last),pairTime('同步',u.synced));
   const balance=mk('div'),head=mk('div',null,'wallet-header'),tabs=mk('div',null,'switch');
   tabs.setAttribute('role','group');tabs.setAttribute('aria-label','沙画存档');
   const progress=mk('span'),wallet=mk('dl',null,'wallet'),at=mk('small');
   const saves=mk('button','游戏存档'),grant=mk('button','发放奖励','main'),actions=mk('div',null,'member-actions');
   const device=mk('div',null,'device');
   const state=[u.device?'设备已绑定':'未绑定设备',u.build?'构建 '+u.build:null].filter(Boolean).join(' · ');
   const invite=mk('button',u.inviteExpires?'重新生成换机码':'生成换机码');
   invite.onclick=()=>inviteDevice(u);
   device.append(mk('small',u.inviteExpires?'换机码待使用 · '+when(u.inviteExpires)+' 到期':state),invite);
   if(u.inviteExpires){
     device.classList.add('pending');
     const revoke=mk('button','作废','revoke');
     revoke.onclick=()=>inviteDevice(u,true);device.append(revoke);
   }
   function select(target){
     selected.set(u.id,target);
     const w=u[target];
     Array.from(tabs.children).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===target)));
     progress.textContent=Number.isInteger(w?.passed)?'已通关 '+number(w.passed)+' 关':'待同步';
     wallet.replaceChildren(...counts(w).map((v,i)=>{
       const item=mk('div');
       item.append(mk('dt',resources[i]),mk('dd',target==='recovery'&&i===1?'—':number(v)));
       return item;
     }));
     at.textContent=(w?.at?'沙画更新于 '+stamp(w.at):'暂未收到这份沙画存档')+(target==='recovery'?' · 不支持选关券':'');
     grant.onclick=()=>sendGift(u,target);
   }
   for(const [id,label] of Object.entries(modes)){
     const button=mk('button',label);
     button.dataset.mode=id;
     button.onclick=()=>select(id);
     tabs.append(button);
   }
   head.append(tabs,progress);balance.append(head,wallet,at);
   select(selected.get(u.id)||'native');
   saves.onclick=()=>gameSaves(u);
   actions.append(saves,grant);
   el.append(identity(u),device,times,balance,actions);
   return el;
 }
 function usersView(users){
   $('members').hidden=false;
   $('access').textContent='仅限授权用户 · '+users.length+' / 2';
   $('profiles').replaceChildren(...(users.length?users.map(memberCard):[mk('p','暂未绑定用户。','blank')]));
   $('accountNote').textContent='金额和道具以最后一次同步为准。原生与兼容存档分开发放，横线表示没有数据。';
   const log=users.flatMap(u=>(u.grants||[]).map(g=>({u,g}))).sort((a,b)=>b.g.at-a.g.at);
   const pending=log.filter(({g})=>!g.claimed).length;
   $('pending').textContent=pending?'待领取 '+pending+' 笔':'';
   table('ledger',['发放时间','接收用户','沙画奖励','状态'],log.map(({u,g})=>{
     const who=mk('div',u.name||'未同步昵称'),time=mk('div',stamp(g.at));
     who.append(mk('small','ID '+u.id));
     time.append(mk('small','单号 '+g.id));
     const desc=counts(g).map((n,i)=>n>0?resources[i]+' × '+number(n):'').filter(Boolean);
     const reward=mk('div',modes[g.target]+' · '+desc.join('、'));
     if(g.claimed)reward.append(mk('small',stamp(g.claimed)+' 已到账'));
     return [time,who,reward,pill(g.claimed?'已到账':'待领取',!!g.claimed)];
   }),'还没有定向发放记录');
 }
 function memberDialog(title,u,tag){
   clearModal();
   $('title').textContent=title;
   $('recipient').hidden=false;
   $('recipient').replaceChildren(identity(u,tag));
   $('approve').hidden=true;
   $('cancel').textContent='关闭';
   $('toast').hidden=true;
   dialog.showModal();
 }
 function gameSaves(u){
   if(!signed||dialog.open||mutating)return;
   memberDialog('游戏存档',u,'');
   const list=mk('dl');
   const add=(label,value,time)=>{
     const row=mk('div'),text=mk('dd',value);
     if(time)text.append(mk('small',stamp(time)));
     row.append(mk('dt',label),text);list.append(row);
   };
   for(const save of u.saves||[])add(save.game,save.label||'已存档',save.at);
   for(const [key,mode] of Object.entries(modes)){
     const w=u[key];
     if(Number.isInteger(w?.passed))add('沙画 · '+mode,'已通关 '+number(w.passed)+' 关',w.at);
   }
   $('description').textContent=list.children.length?'这里显示已同步的存档摘要。':'暂未收到存档摘要。';
   $('content').hidden=false;$('content').append(list);
 }
 function inviteDevice(u,revoke=false){
   if(!signed||dialog.open||mutating)return;
   const label=revoke?'作废换机码':u.inviteExpires?'重新生成换机码':'生成换机码';
   memberDialog(label,u,u.device?'更换设备':'首次绑定');
   $('description').textContent=revoke
     ? '将作废 '+when(u.inviteExpires)+' 到期的换机码。已绑定的设备和存档不受影响。'
     : (u.inviteExpires?'重新生成会立即作废上一个换机码。':'')+
       (u.device?'如有旧设备，请先在「存储空间」核对备份时间。':'此账号尚未绑定设备。已卸载也可以恢复，无需登录旧设备。')+
       '请核对昵称。换机码仅限本人使用一次，10 分钟有效。绑定成功后旧登录失效，保留双人关系和已备份的数据，无法找回未上传的存档。';
   confirmMember('invite',{user:u.id,first:!u.device,expectedExpires:u.inviteExpires||0,revoke},revoke?'确认作废':label);
 }
 function displayInvite(user,{code,expires,now}){
   const r=$('rewards'),yes=$('approve'),clock=mk('p',null,'transfer-clock');
   $('title').textContent='换机码已生成';
   $('description').textContent='请仅交给上方用户。在智齿选择「使用换机码」，输入下方 12 位码后点「确认绑定」。关闭后无法再次查看完整码。';
   $('content').hidden=false;$('content').replaceChildren(clock);
   r.setAttribute('aria-label','一次性换机码');r.className='pair-code';
   r.rows=1;r.value=code;r.hidden=false;
   yes.className='main';yes.textContent='复制换机码';
   $('cancel').textContent='关闭';
   const until=Date.now()+Math.max(0,expires-now);
   function end(title){
     if(watchInvite!==check)return;
     watchInvite=null;clearTimeout(expiryTimer);
     r.value='';r.hidden=true;yes.hidden=true;yes.onclick=null;
     $('title').textContent=title;
     $('description').textContent='关闭后可查看最新设备状态。';
     $('problem').textContent='';clock.remove();
   }
   let checking=false,next=0;
   async function check(force=false){
     if(watchInvite!==check||!dialog.open)return;
     const left=Math.ceil((until-Date.now())/1000);
     if(left<=0)return end('换机码已过期');
     clock.textContent='剩余 '+Math.floor(left/60)+' 分 '+String(left%60).padStart(2,'0')+' 秒 · 仅可使用一次';
     clearTimeout(expiryTimer);expiryTimer=setTimeout(check,1000);
     if(checking||document.hidden||(!force&&Date.now()<next))return;
     checking=true;next=Date.now()+6000;
     try{
       const result=await api('users');
       if(result.users.find(u=>u.id===user)?.inviteExpires!==expires)end('换机码已使用或失效');
     }catch{end('暂时无法核对换机码状态')}
     finally{checking=false}
   }
   yes.onclick=async()=>{
     if(Date.now()>=until)return end('换机码已过期');
     try{await navigator.clipboard.writeText(r.value);if(watchInvite===check)yes.textContent='已复制'}
     catch{if(watchInvite===check){r.focus();r.select();$('problem').textContent='请手动复制选中的换机码。'}}
   };
   watchInvite=check;check();
 }
 function sendGift(u,target){
   if(!signed||dialog.open||mutating)return;
   memberDialog('发放沙画奖励',u,modes[target]);
   const tip=$('description'),yes=$('approve'),no=$('cancel'),area=$('content');
   const form=mk('form',null,'grant-fields');
   form.method='dialog';form.autocomplete='off';
   const fields=resources.map((name,i)=>{
     if(target==='recovery'&&i===1)return null;
     const label=mk('label',name),input=mk('input');
     input.type='number';input.step='1';input.min='0';input.max=i===0?'99999':'99';
     input.inputMode='numeric';input.placeholder='0';input.setAttribute('aria-label',name);
     input.oninput=()=>{$('problem').textContent=''};
     label.append(input);form.append(label);
     return input;
   });
   area.hidden=false;area.replaceChildren(form);
   tip.textContent='填入增加的数量，留空则不发放。每笔最多 99,999 金币，其他奖励每种最多 99 个。';
   no.textContent='取消';yes.hidden=false;yes.className='main';yes.textContent='核对奖励';
   yes.onclick=()=>form.requestSubmit();
   form.onsubmit=e=>{
     e.preventDefault();
     const amounts=fields.map(f=>f?.value?f.valueAsNumber:0);
     if(!amounts.some(n=>n>0)){ $('problem').textContent='请至少填写一项奖励。';return }
     const list=mk('dl',null,'amount');
     amounts.forEach((n,i)=>{
       if(!n)return;
       const row=mk('div');
       row.append(mk('dt',resources[i]),mk('dd','+ '+number(n)));list.append(row);
     });
     area.replaceChildren(list);
     $('title').textContent='确认发给这位用户？';
     $('problem').textContent='';
     tip.textContent='确认后不可撤回。对方使用新版联网，在对应存档可写时领取。';
     const request=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
     confirmMember('grant',{user:u.id,target,coins:amounts[0],tickets:amounts[1],items:amounts.slice(2),request},'确认发放');
     dialog.scrollTop=0;no.focus();
   };
 }
 function confirmMember(action,values,label){
   const yes=$('approve'),no=$('cancel');
   yes.hidden=false;yes.className=values.revoke?'danger':'main';
   no.textContent='取消';yes.textContent=label;
   // Do not allow the tap that advanced from the form to confirm the transfer.
   yes.disabled=true;
   readyTimer=setTimeout(()=>{yes.disabled=false},420);
   yes.onclick=async()=>{
     if(!signed||mutating||yes.disabled||!dialog.open)return;
     mutating=yes.disabled=no.disabled=true;
     yes.onclick=null;
     try{
       const result=await api(action,{...values,confirm:true});
       if(!signed)return;
       if(action==='grant'){
         dialog.close();
         toast('已提交发放，单号 '+result.id+'。可在发放记录中查看到账状态。');
       }else if(result.revoked){
         dialog.close();toast('换机码已作废。');
       }else displayInvite(values.user,result);
     }catch(e){
       if(signed){
         $('problem').textContent=e.message;
         yes.hidden=true;no.textContent='返回并刷新';
       }
     }finally{mutating=yes.disabled=no.disabled=false}
   };
 }
 const bjTime=ms=>new Date(ms+8*3600000).toISOString().slice(0,19).replace('T',' ');
 let currentChime=null, chimeTimer, clockOffset=0, chimeRevision=0;
 function showChime(chime,now){
   clearTimeout(chimeTimer);
   currentChime=chime;
   clockOffset=now-Date.now();
   $('chimeControls').hidden=chime===false;
   $('chimeLive').hidden=!chime;
   const status=$('chimeStatus');
   if(!chime){
     status.replaceChildren(pill(chime===false?'读取失败，请刷新':'未设置',false));
     $('chimeTarget').textContent=$('chimeClock').textContent='';
     return;
   }
   $('chimeTarget').textContent='北京时间 '+bjTime(chime.target)+' 归零';
   let phase;
   function tick(){
     const ms=chime.target-(Date.now()+clockOffset);
     if(ms<=-8000){showChime(null,Date.now()+clockOffset);return}
     const text=ms<=0?'已归零':ms<=10000?'倒计时中':'已设置';
     if(phase!==text){
       phase=text;
       status.replaceChildren(pill(text,true));
       $('cancelChime').hidden=ms<=0;
     }
     const s=Math.max(0,Math.ceil(ms/1000)),days=Math.floor(s/86400);
     const digits=[Math.floor(s%86400/3600),Math.floor(s%3600/60),s%60].map(v=>String(v).padStart(2,'0'));
     $('chimeClock').textContent=(days?days+' 天 ':'')+digits.join(':');
     chimeTimer=setTimeout(tick,Math.max(30,ms>0?(ms%1000||1000):ms+8000));
   }
   tick();
 }
 function requestChime(mode,target){
   if(currentChime===false)return;
   const expectedId=currentChime?.id??null;
   const replace=expectedId&&currentChime.target>Date.now()+clockOffset?
     '将替换原定北京时间 '+bjTime(currentChime.target)+' 的倒计时。':'';
   if(mode==='cancel'){
     if(!expectedId)return;
     ask('chime',{mode,expectedId},'取消本次倒计时？',
       '原定北京时间 '+bjTime(currentChime.target)+' 归零。「星愿新年」收到取消通知后会停止本次倒计时。','确认取消');
   }else if(mode==='now'){
     ask('chime',{mode,expectedId},'立即发起跨年倒计时？',
       replace+'请确认双方已在新版安卓 App 打开「星愿新年」并保持联网。确认后预留 5 秒同步，再倒数 10 秒。','确认发起');
   }else{
     ask('chime',{mode,target,expectedId},'定时发起跨年倒计时？',
       replace+'「星愿新年」将在北京时间 '+bjTime(target-10000)+' 开始倒数，'+bjTime(target)+' 归零。请双方届时保持在线。','确认定时');
   }
 }
 $('startChime').onclick=()=>requestChime('now');
 $('cancelChime').onclick=()=>requestChime('cancel');
 $('chimeTime').oninput=e=>e.target.setCustomValidity('');
 $('chimeForm').onsubmit=e=>{
   e.preventDefault();
   const field=$('chimeTime');
   const iso=field.value.length===16?field.value+':00':field.value;
   const target=Date.parse(iso+'+08:00');
   if(!Number.isSafeInteger(target)||bjTime(target)!==iso.replace('T',' ')||target<Date.now()+clockOffset+15000){
     field.setCustomValidity('请选择至少 15 秒后的北京时间。');field.reportValidity();return;
   }
   requestChime('schedule',target);
 };
 function render(s) {
   showChime(s.chime===undefined?false:s.chime,s.now);
   const rooms=s.rooms||[], store=s.storage||{}, gifts=s.gifts||{}, apk=s.release;
   $('checked').textContent='更新于 '+when(s.now)+' · 每 30 秒刷新';
   $('totals').replaceChildren(...[
     ['大厅与游戏连接',s.peers],['好友房间',rooms.length],['日常连接',s.day],['同步画面连接',s.previews]
   ].map(([label,n])=>{
     const a=mk('article',null,'paper');
     a.append(mk('span',label),mk('strong',number(n)));
     return a;
   }));
   $('health').replaceChildren(mk('span','已运行 '+uptime(s.uptime)),
     mk('span','进程内存 '+size(s.rss)),mk('span','磁盘可用 '+size(store.free)+' / '+size(store.total),
       store.total>0 && store.free/store.total<.1?'low':''));
   $('count').textContent=number(rooms.length);
   table('sessions',['房间标识','当前应用','在线','状态','管理'],rooms.map(r=>{
     const b=mk('button','关闭房间','danger');
     b.onclick=()=>ask('closeRoom',{id:r.id},'关闭房间 '+r.id+'？',
       '将中断「'+r.game+'」房间内 '+r.online+' 人的连接。仅在房间异常时使用。','确认关闭');
     return [r.id,r.game,number(r.online,' 人'),pill(
       r.playing ? (r.call?'游戏中 · 通话中':'游戏中') : r.call?'通话中':'等待中',r.call||r.playing),b];
   }),'当前没有好友房间');
   table('stats',['使用场景','构建号','样本','通话 FPS','同步 FPS','RTT','硬件占比','最近记录'],
     (s.metrics||[]).map(m=>[activities[m.activity]??m.activity,number(m.build),number(m.n),
       number(m.callFps),number(m.syncFps),number(m.rtt,' ms'),number(m.hw,'%'),when(m.last)]),'暂无双人性能样本');
   const tenths=x=>Number.isFinite(x)?number(x/10):'—';
   const failures=['','未能打开','进程未响应','进程退出','等待首页超时'];
   table('carStats',['采样时间','构建号','页面','启动','播放器首帧','加载首帧','交互 FPS','全程 FPS','触控 P95','最长触控','触控样本','帧耗时 P95','最长帧','屏幕 Hz','采样时长','排队 P95 · ms','布局与绘制 P95 · ms','GPU P95 · ms'],
    (s.car||[]).map(m=>[when(m.at),number(m.build),failures[m.failure]||
      ((['','加载','过渡','播放'][m.screen]||'未知')+(['',' · 竖',' · 横'][m.orient]||'')),
      m.cold===1?'冷':m.cold===0?'热':'—',number(m.start),number(m.loader),tenths(m.active10),
      tenths(m.fps10),number(m.touch95),number(m.touchMax),number(m.samples),number(m.frame95),
      number(m.frameMax),tenths(m.hz10),number(Math.round(m.span/100)/10,' 秒'),number(m.queue95),number(m.ui95),number(m.gpu95)]),'暂无网易云性能记录');
   $('issued').textContent=gifts.enabled?'已兑换 '+number(gifts.used)+' / '+number(gifts.total)+' 份':'兑换服务未开启';
   $('issue').hidden=!gifts.enabled;
   table('codes',['编号','金币','状态'],(gifts.items||[]).map(g=>
     [g.id,number(g.coins),pill(g.used?'已兑换':'待兑换',!g.used)]),'暂无兑换记录');
   $('download').hidden=!apk;
   if(apk) $('release').replaceChildren(mk('strong',apk.name),mk('p',size(apk.size/1048576)+' · '+when(apk.at)),
     mk('code','SHA-256　'+(apk.sha256||'—')));
   else $('release').replaceChildren(mk('p','尚无可下载的安装包'));
   table('events',['时间','操作','详情'],(s.audit||[]).map(a=>[when(a.at),a.action,a.detail]),'暂无操作记录');
 }
 async function refresh() {
   if(loading || mutating || dialog.open) return;
   loading=true;
   const turn=generation, revision=chimeRevision;
   $('refresh').disabled=true;
   try{
     const s=await api('status');
     if(!s || turn!==generation || revision!==chimeRevision || dialog.open) return;
     const firstLogin=!signed;
     signed=true;
     $('signin').hidden=true;
     $('desk').hidden=false;
     render(s);
     if(firstLogin&&location.hash==='#chime')$('chime').scrollIntoView();
     current();
     try{
       const result=await api('users');
       if(turn!==generation||dialog.open||!signed)return;
       const firstView=!$('profiles').childElementCount;
       usersView(result.users);
       if(firstView&&location.hash==='#members')$('members').scrollIntoView();
       current();
     }catch(e){
       if(turn!==generation||!signed||dialog.open)return;
       $('profiles').replaceChildren(mk('p','暂时无法读取用户资料。请刷新重试。','blank'));
       for(const id of ['access','pending','accountNote','ledger'])$(id).replaceChildren();
     }
   }catch(e){
     if(turn!==generation)return;
     if(signed) $('checked').textContent='更新失败，保留上一次数据。请手动刷新。';
     else $('warning').textContent=e.message;
   }finally{
     loading=false;$('refresh').disabled=false;
     if(signed&&turn===generation&&revision!==chimeRevision)refresh();
   }
 }
 $('login').onsubmit=async e=>{
   e.preventDefault();
   if(location.protocol!=='https:') { $('warning').textContent='请通过 HTTPS 访问管理台。';return; }
   const form=e.currentTarget,b=form.querySelector('button');
   if(b.disabled)return;
   b.disabled=true;$('warning').textContent='';
   try{
     const data=Object.fromEntries(new FormData(form));
     if(!data.otp_code)delete data.otp_code;
     await api('login',data);
     form.reset();
     await refresh();
   }catch(e){$('warning').textContent=e.message;}
   finally{
     form.elements.password.value=form.elements.otp_code.value='';
     b.disabled=false;
   }
 };
 $('logout').onclick=async()=>{
   if(mutating)return;
   try{await api('logout');lock('已退出管理台。');}
   catch(e){if(signed)toast('退出失败，请检查网络并重试。');}
 };
 function showCodes(codes){
   const r=$('rewards');
   $('title').textContent='兑换码已生成';
   $('description').textContent='仅显示一次。请复制并妥善保管，关闭后无法再次查看完整兑换码。';
   r.hidden=false;r.value=codes.join('\n');r.rows=Math.max(2,codes.length);
   $('approve').textContent='复制全部';
   $('cancel').textContent='已保存，关闭';
   $('approve').onclick=async()=>{
     try{await navigator.clipboard.writeText(r.value);$('approve').textContent='已复制';}
     catch{r.focus();r.select();$('problem').textContent='请手动复制选中的兑换码。';}
   };
 }
 function ask(action,values,title,description,label) {
   if(!signed||dialog.open||mutating)return;
   const yes=$('approve'),no=$('cancel');
   clearModal();
   $('toast').hidden=true;
   $('title').textContent=title;
   $('description').textContent=description;
   no.textContent=action==='chime'&&values.mode==='cancel'?'保留倒计时':'取消';yes.textContent=label;
   yes.className=action==='issue'||(action==='chime'&&values.mode!=='cancel')?'main':'danger';
   if(action==='chime'){
     yes.disabled=true;
     readyTimer=setTimeout(()=>{yes.disabled=false},350);
   }
   yes.onclick=async()=>{
     if(!signed||mutating||yes.disabled||!dialog.open)return;
     mutating=yes.disabled=no.disabled=true;
     // A status request that started before this confirmation may arrive late.
     if(action==='chime')chimeRevision++;
     try{
       const result=await api(action,{...values,confirm:true});
       if(action==='issue') showCodes(result.codes);
       else if(action==='chime'){
         if(!signed)return;
         showChime(result.chime,result.now);
         if(values.mode==='schedule')$('chimeForm').reset();
         dialog.close();
         toast(result.chime?(values.mode==='now'?'已发起倒计时。':'已定时，请核对归零时间。'):'本次倒计时已取消。');
       }else{dialog.close();toast('房间已关闭。');}
     }catch(e){
       $('problem').textContent=e.message;
       yes.hidden=true;
       no.textContent='返回并刷新';
     }finally{mutating=yes.disabled=no.disabled=false;}
   };
   yes.hidden=false;
   dialog.showModal();
 }
 $('lookup').onsubmit=async e=>{
   e.preventDefault();
   const form=e.currentTarget, turn=generation;
   const receipt=form.elements.receipt.value.trim().toUpperCase();
   $('result').textContent='正在查找…';
   try{
     const {report:r}=await api('report',{receipt});
     if(turn!==generation||!signed)return;
     table('result',['提交时间','构建号','设备','Android API','内存页','阶段','系统退出记录'],
       [[when(r.at),'构建 '+r.build,r.model,r.api,r.page?r.page+' KiB':'—',r.code?'S'+r.code:'—',r.exit||'—']]);
   }catch(err){if(turn===generation&&signed)$('result').textContent=err.message}
 };
 $('issue').onsubmit=e=>{
   e.preventDefault();
   const count=e.currentTarget.elements.count.valueAsNumber;
   ask('issue',{count,coins:500},'生成 '+count+' 份兑换码？',
     '每份 500 金币，共 '+number(count*500)+' 金币。完整兑换码只会显示一次。','确认生成');
 };
 $('cancel').onclick=()=>dialog.close();
 dialog.oncancel=e=>{if(mutating)e.preventDefault();};
 dialog.onclose=()=>{clearModal();if(signed)refresh();};
 $('download').onclick=async()=>{
   $('download').disabled=true;
   try{
     const {url}=await api('download');
     const u=new URL(url,location.href);
     if(u.origin!==location.origin || u.username || u.password || !url)throw new Error('下载地址无效');
     const link=mk('a');link.href=u.href;link.download='';link.click();
   }catch(e){if(signed)toast(e.message);}
   finally{$('download').disabled=false;}
 };
 const links=Array.from(document.querySelectorAll('nav a'));
 function current(){
   const line=matchMedia('(max-width:915px)').matches?135:48;
   const inView=links.filter(a=>$(a.hash.slice(1)).getBoundingClientRect().top<=line);
   const chosen=links.find(a=>a.hash===location.hash);
   const atEnd=window.innerHeight+window.scrollY>=document.body.scrollHeight-2;
   const sameRow=chosen&&inView.includes(chosen)&&$(chosen.hash.slice(1)).offsetTop=== $(inView.at(-1).hash.slice(1)).offsetTop;
   const active=chosen&&(sameRow||(atEnd&&$(chosen.hash.slice(1)).getBoundingClientRect().bottom>line))
     ? chosen : atEnd?links.at(-1):inView.at(-1)||links[0];
   for(const a of links){
     if(a===active)a.setAttribute('aria-current','location');
     else a.removeAttribute('aria-current');
   }
 }
 window.addEventListener('hashchange',current);
 window.addEventListener('scroll',current,{passive:true});
 $('refresh').onclick=refresh;
 window.addEventListener('pagehide',()=>{if(watchInvite){clearModal();dialog.close()}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&signed){watchInvite?.(true);refresh()}});
 setInterval(()=>{if(signed&&!document.hidden)refresh();},30000);
 // Disable password submission until the session check has settled.
 if(location.protocol!=='https:') $('warning').textContent='请通过 HTTPS 访问管理台。';
 else refresh().finally(()=>{ $('login').querySelector('button').disabled=false; });
})();
