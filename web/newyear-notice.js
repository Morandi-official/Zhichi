// A single update insert, restricted to the actual holiday APK. This is a
// local UI preference, never a profile field or part of the cloud save.
export function newYearNotice({upgrade,locked,available,open,clock}){
 const flag='zhichi.notice.2027.190';
 function seen(){try{localStorage.setItem(flag,'1')}catch{}}
 try{if(localStorage.getItem(flag))return}catch{return}
 if(!upgrade){seen();return}
 function show(){
  if(locked()||document.hidden)return;
  window.removeEventListener('duoAuthorized',show);
  document.removeEventListener('visibilitychange',show);
  if(!available())return;
  const panel=document.createElement('dialog');
  if(!panel.showModal)return;
  panel.id='ny-update';
  panel.setAttribute('aria-labelledby','ny-update-title');
  panel.innerHTML=`
   <div class="ny-ann-art">
    <small>版本更新　·　2027 元旦</small>
    <h2 id="ny-update-title">新年，与你共赴</h2>
   </div>
   <div class="ny-ann-copy">
    <p>智齿换上了烟花和灯笼。打开「星愿新年」，和搭档一起看雪桥、赏月、迎日出。</p>
    <p class="ny-ann-date"></p>
    <div><button type="button">知道了</button><button type="button" class="ny-ann-enter">去看新年</button></div>
   </div>`;
  let timer;
  const describe=()=>{
   clearTimeout(timer);
   const when=Date.UTC(2026,11,31,16)-(clock()??Date.now());
   const copy=panel.querySelector('.ny-ann-date');
   if(when>0&&when<=10000){
    copy.textContent='跨年倒计时已经开始，快进入画卷，一起迎接 2027！';
    timer=setTimeout(describe,when+20)
   }else if(when>0){
    copy.textContent='北京时间 12 月 31 日 23:59:50，画卷里将开启 10 秒倒计时。零点一起看烟花。';
    timer=setTimeout(describe,Math.min(60000,when-10000+20))
   }else copy.textContent='三幅画卷里各藏着一封新年笺。想重温圣诞夜，轻点右上角「时光漫步」。'
  };
  const leave=()=>{clearTimeout(timer);panel.remove()};
  panel.onclose=leave;
  panel.querySelector('button').onclick=()=>panel.close();
  panel.querySelector('.ny-ann-enter').onclick=()=>{panel.close();if(!locked()&&available())open()};
  document.body.appendChild(panel);
  try{panel.showModal();describe();seen()}catch{leave()}
 }
 window.addEventListener('duoAuthorized',show);
 document.addEventListener('visibilitychange',show);
 show()
}
