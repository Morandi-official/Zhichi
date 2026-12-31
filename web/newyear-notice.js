// A single update insert, restricted to the actual holiday APK. This is a
// local UI preference, never a profile field or part of the cloud save.
export function newYearNotice({upgrade,locked,available,open}){
 const flag='zhichi.notice.2027.191';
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
    <p class="ny-ann-note">每幅画卷都藏着一封新年笺。想再看一次圣诞树，轻点「时光漫步」。</p>
    <div><button type="button">知道了</button><button type="button" class="ny-ann-enter">去看新年</button></div>
   </div>`;
  panel.onclose=()=>panel.remove();
  panel.querySelector('button').onclick=()=>panel.close();
  panel.querySelector('.ny-ann-enter').onclick=()=>{panel.close();if(!locked()&&available())open()};
  document.body.appendChild(panel);
  try{panel.showModal();seen()}catch{panel.remove()}
 }
 window.addEventListener('duoAuthorized',show);
 document.addEventListener('visibilitychange',show);
 show()
}
