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
   rabbit:'兔子过河', bt:'BT 一起看', xt:'XT 一起看', call:'视频通话'};
 const date = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', hour12:false,
   month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit'});
 const when = ms => Number.isFinite(ms) ? date.format(ms) : '—';
 const number = (n, unit='') => Number.isFinite(n) ? n.toLocaleString('zh-CN') + unit : '—';
 const size = n => !Number.isFinite(n) ? '—' : n >= 1024 ? (n/1024).toFixed(1)+' GiB' : Math.round(n)+' MiB';
 const uptime = n => !Number.isFinite(n) ? '—' : (n>=86400 ? Math.floor(n/86400)+' 天 ' : '') +
   Math.floor(n%86400/3600)+' 小时 '+Math.floor(n%3600/60)+' 分钟';
 const pill = (t,on) => mk('span', t, on?'pill':'pill idle');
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
       throw new Error(['issue','closeRoom'].includes(action)
         ? '未收到操作结果。请先刷新并核对操作记录，避免重复操作。' : '连接中断，请稍后重试。');
     }
     throw e;
   } finally { clearTimeout(timeout); }
 }
 function clearModal(){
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
   for(const id of ['result','totals','health','sessions','stats','events','codes','release','issued','checked']) $(id).replaceChildren();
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
 function render(s) {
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
   $('issued').textContent=gifts.enabled?'已兑换 '+number(gifts.used)+' / '+number(gifts.total)+' 份':'兑换服务未开启';
   $('issue').hidden=!gifts.enabled;
   table('codes',['编号','金币','状态'],(gifts.items||[]).map(g=>
     [g.id,number(g.coins),pill(g.used?'已兑换':'待兑换',!g.used)]),'暂无兑换记录');
   $('download').hidden=!apk;
   if(apk) $('release').replaceChildren(mk('strong',apk.name),mk('p',size(apk.size/1048576)+' · '+when(apk.at)),
     mk('code','SHA-256　'+(apk.sha256||'—')));
   else $('release').replaceChildren(mk('p','尚无可下载的测试包'));
   table('events',['时间','操作','详情'],(s.audit||[]).map(a=>[when(a.at),a.action,a.detail]),'暂无操作记录');
 }
 async function refresh() {
   if(loading || mutating || dialog.open) return;
   loading=true;
   const turn=generation;
   $('refresh').disabled=true;
   try{
     const s=await api('status');
     if(!s || turn!==generation || dialog.open) return;
     signed=true;
     $('signin').hidden=true;
     $('desk').hidden=false;
     render(s);
     current();
   }catch(e){
     if(turn!==generation)return;
     if(signed) $('checked').textContent='更新失败，保留上一次数据。请手动刷新。';
     else $('warning').textContent=e.message;
   }finally{loading=false;$('refresh').disabled=false;}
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
   no.textContent='取消';yes.textContent=label;
   yes.className=action==='issue'?'main':'danger';
   yes.onclick=async()=>{
     if(mutating)return;
     mutating=yes.disabled=no.disabled=true;
     try{
       const result=await api(action,{...values,confirm:true});
       if(action==='issue') showCodes(result.codes);
       else{dialog.close();toast('房间已关闭。');}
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
       [[when(r.at),'ci.'+r.build,r.model,r.api,r.page?r.page+' KiB':'—',r.code?'S'+r.code:'—',r.exit||'—']]);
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
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&signed)refresh();});
 setInterval(()=>{if(signed&&!document.hidden)refresh();},30000);
 // Disable password submission until the session check has settled.
 if(location.protocol!=='https:') $('warning').textContent='请通过 HTTPS 访问管理台。';
 else refresh().finally(()=>{ $('login').querySelector('button').disabled=false; });
})();
