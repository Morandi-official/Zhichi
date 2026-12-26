// Android recognizers return both “下午三点半” and “15:30”. Put the
// time last so the editor can use the same parser as keyboard entry.
const digits='零一二三四五六七八九';
function number(s){
 if(!s)return 0;
 if(/^\d+$/.test(s))return Number(s);
 s=s.replace(/两/g,'二').replace(/〇/g,'零');
 if(s.includes('十')){
  const [tens,ones]=s.split('十');
  return (tens?digits.indexOf(tens):1)*10+(ones?digits.indexOf(ones):0)
 }
 return Number([...s].map(v=>digits.indexOf(v)).join(''))
}
const num='(?:[0-9]{1,2}|[一两二三四五]?十[一二三四五六七八九]?|[零〇]?[零〇一两二三四五六七八九])';
const clock=new RegExp('(^|[^0-9零〇一两二三四五六七八九十])'+
 '(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|今晚|夜里)?\\s*('+num+')\\s*'+
 '(?:[：:]\\s*([0-5]?\\d)|[点时](?:钟|半|一刻|三刻|\\s*('+num+')分|([0-5]\\d|[零〇][一二三四五六七八九]))?)'+
 '(?![0-9零〇一两二三四五六七八九十])');
function plan(s){
 const m=clock.exec(s);
 if(!m)return s;
 const rest=s.slice(m.index+m[0].length);
 // Do not turn quantities (“买一点牛奶”) or a time range into a false alert.
 if(!m[2]&&m[0].endsWith('一点')&&(/^儿/.test(rest)||/[买做喝吃加带准备多留少攒拿存]/.test(m[1])))return s;
 if(clock.test(rest))return s;
 let h=number(m[3]);
 const min=m[4]?+m[4]:m[0].endsWith('半')?30:m[0].endsWith('一刻')?15:m[0].endsWith('三刻')?45:number(m[5]||m[6]);
 if(h>23||min>59)return s;
 if((h<12&&/^(下午|傍晚|晚上|今晚|夜里)$/.test(m[2]))||(m[2]==='中午'&&h>0&&h<6))h+=12;
 if(h===12&&/^(凌晨|晚上|今晚|夜里)$/.test(m[2]))h=0;
 const time=String(h).padStart(2,'0')+':'+String(min).padStart(2,'0');
 const text=(s.slice(0,m.index)+m[1]+rest).trim();
 return text?text+' '+time:time
}
export function voicePlans(raw){
 const result=[];
 let pending='';
 for(const piece of raw.replace(/[\x00-\x09\x0b-\x1f\x7f]/g,' ').split(/[，,、；;。!！?？\n]+|\.(?=\s|$)/)){
  const text=piece.trim().replace(/[０-９]/g,v=>String(v.charCodeAt(0)-0xff10));
  if(!text)continue;
  const p=plan(text);
  if(/^\d\d:\d\d$/.test(p)){
   if(pending)result.push(pending);
   pending=p
  }else{
   result.push(pending?p+' '+pending:p);
   pending=''
  }
 }
 if(pending){
  const last=result.length-1;
  if(last>=0&&!clock.test(result[last]))result[last]+=' '+pending;
  else result.push(pending)
 }
 return result
}

export function mountVoice(root,invoke,append,notice){
 const win=root.ownerDocument.defaultView;
 const input=()=>root.querySelector('#day-item');
 const mic=()=>root.querySelector('[data-day="mic"]');
 let session,press,timer,suppress=false;
 function show(text=''){
  const speech=root.querySelector('#day-speech');
  if(speech){
   speech.hidden=!text;
   speech.textContent=text
  }
  const m=mic();
  if(m){
   m.setAttribute('aria-pressed',String(!!session));
   m.setAttribute('aria-label',session?'结束语音输入':'语音输入')
  }
 }
 function reset(){
  session=null;
  show()
 }
 function cancel(){
  const id=session?.id;
  reset();
  if(id)invoke('cancel',id)
 }
 function begin(hold){
  const field=input();
  if(!field||session)return;
  const id=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2);
  session={id,field,hold};
  show('正在准备语音输入…');
  if(invoke(hold?'hold':'start',id)===false){
   reset();
   notice('请在智齿安卓应用中使用语音输入')
  }
 }
 function stop(){
  if(!session||session.ending)return;
  session.ending=true;
  if(invoke('stop',session.id)===false)cancel()
 }
 function deliver(text){
  reset();
  const plans=voicePlans(text);
  if(plans.length)append(plans);
  else notice('没听清，请再说一次')
 }
 function event({detail:d}){
  if(!session||d?.type!=='voice'||d.id!==session.id)return;
  if(session.field!==input())return cancel();
  const text=String(d.text||'');
  const held=session.hold&&press?.held;
  switch(d.state){
   case 'error':reset();notice(text||'语音输入暂不可用');return;
   case 'cancel':reset();return;
   case 'result':
    // Some devices finalize on silence while the finger is still down.
    // Keep the slide-to-cancel gesture meaningful until release.
    if(!held)return deliver(text);
    session.final=text;
    break;
   case 'partial':session.partial=text;break;
   case 'listening':case 'starting':case 'processing':case 'external':case 'permission':break;
   default:return
  }
  session.state=d.state;
  update()
 }
 function update(){
  if(!session)return;
  if(press?.cancelled)return show('松开取消');
  const hint=session.hold?'松开完成 · 上滑取消':'轻点麦克风结束';
  switch(session.state){
   case 'permission':return show('请允许使用麦克风');
   case 'starting':return show('正在准备语音输入…');
   case 'processing':return show('正在识别…');
   case 'external':return show('请在系统语音界面说话');
   default:return show((session.final||session.partial||'请说话')+'　'+hint)
  }
 }
 function down(e){
  if(press||e.isPrimary===false||e.button!==0)return;
  suppress=false;
  const el=e.target.closest?.('[data-day="add"]');
  if(!el||el.disabled||!input()||session)return;
  const p=press={id:e.pointerId,el,field:input(),y:e.clientY,x:e.clientX};
  try{el.setPointerCapture(p.id)}catch{}
  timer=setTimeout(()=>{
   if(press!==p||p.field!==input())return;
   p.held=true;
   suppress=true;
   begin(true)
  },380)
 }
 function move(e){
  if(!press||e.pointerId!==press.id)return;
  if(!press.held){
   if(Math.hypot(press.x-e.clientX,press.y-e.clientY)>16){suppress=true;drop()}
   return
  }
  const cancelled=press.y-e.clientY>54;
  if(press.cancelled!==cancelled){press.cancelled=cancelled;update()}
 }
 function drop(){
  clearTimeout(timer);
  press=null
 }
 function lift(e){
  if(!press||e.pointerId!==press.id)return;
  const p=press;
  drop();
  if(!p.held||!session?.hold)return;
  e.preventDefault();
  if(e.type!=='pointerup'||p.cancelled||p.field!==input())return cancel();
  if(session.final!=null)return deliver(session.final);
  stop()
 }
 function menu(e){
  if(e.target.closest?.('[data-day="add"]'))e.preventDefault()
 }
 function click(e){
  const el=e.target.closest?.('[data-day]');
  if(!el)return;
  if(el.dataset.day==='mic'){
   e.preventDefault();e.stopImmediatePropagation();
   if(!el.disabled&&!press){if(session)stop();else begin(false)}
  }else if(el.dataset.day==='add'&&suppress&&e.detail!==0){
   e.preventDefault();e.stopImmediatePropagation();suppress=false
  }
 }
 function abort(){drop();cancel()}
 function key(e){if(e.key==='Escape'&&session){e.preventDefault();e.stopImmediatePropagation();abort()}}
 const handlers={pointerdown:down,pointerup:lift,pointermove:move,pointercancel:lift,lostpointercapture:lift,contextmenu:menu,click,keydown:key};
 for(const [type,fn] of Object.entries(handlers))root.addEventListener(type,fn,true);
 win.addEventListener('duoDay',event);
 const observer=new win.MutationObserver(()=>{
  if((session&&session.field!==input())||(press&&press.field!==input()))abort()
 });
 observer.observe(root.querySelector('#day-layer')||root,{childList:true,subtree:true});
 function cleanup(){
  observer.disconnect();
  win.removeEventListener('duoDay',event);
  for(const [type,fn] of Object.entries(handlers))root.removeEventListener(type,fn,true);
  abort()
 }
 cleanup.cancel=abort;
 return cleanup
}
