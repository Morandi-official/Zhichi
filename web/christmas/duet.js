"use strict";
// The parent owns the room. This document gets no connection, account or media keys.
let duetRole='solo',remote=null,onCommand=()=>{},mirrored=-1,consent=0;
const pairKey=$('#pair'),shareKey=$('#share'),privacy=$('#privacy');
$('#leave').onclick=()=>onCommand('exit');
pairKey.onclick=()=>onCommand('pair');

function dismissLayer(){
 if(post.store())return true;
 if(viewer.open){viewer.close();return true}
 if(edit.open){edit.close();return true}
 if(!menu.hidden){showMenu(false);return true}
 if(document.body.classList.contains('clean')){hide(false);return true}
 if(mag>1&&duetRole!=='guest'){fit();return true}
 return false
}
function setSharing(label){
 if(!label)delete shareKey.dataset.sharing;
 shareKey.textContent=label||'分享预览给搭档';
 shareKey.hidden=true;
 privacy.textContent=duetRole!=='host'?'照片仅自己可见，退出页面后清空。':
  '画面同步中，照片压缩预览将分享给搭档。'
}
function photoChange(){
 consent++;setSharing('');
 if(duetRole==='host'){onCommand('clear');if(images.length)publishPhotos()}
}
async function preview(img){
 await img.decode();
 const board=C('canvas'),a=img.naturalWidth,b=img.naturalHeight;
 for(const [size,quality] of [[1024,.84],[840,.76],[640,.68],[472,.6]]){
  const ratio=min(1,size/max(a,b));
  board.width=max(1,Math.round(a*ratio));board.height=max(1,Math.round(b*ratio));
  board.getContext('2d').drawImage(img,0,0,board.width,board.height);
  const blob=await new Promise(resolve=>board.toBlob(resolve,'image/jpeg',quality));
  if(blob&&blob.size<=108000){
   board.width=board.height=1;
   return new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=reject;reader.readAsDataURL(blob)
   })
  }
 }
 throw Error('preview')
}
async function publishPhotos(){
 if(duetRole!=='host'||busy)return;
 if(shareKey.dataset.sharing)return;
 const batch=++consent;
 shareKey.dataset.sharing='1';setSharing('停止分享');
 feedback.textContent='正在准备预览…';
 try{
  const result=[];
  for(const item of images){
   result.push(await preview(item.el.querySelector('img')));
   if(batch!==consent||duetRole!=='host')return
  }
  onCommand('share',result);
  feedback.textContent='正在分享 '+result.length+' 张预览'
 }catch{
  if(batch===consent){setSharing('');feedback.textContent='预览生成失败，请稍后再试'}
 }
};
function role(value){
 if(value===duetRole)return;
 consent++;remote=null;mirrored=-1;shift=0;
 if(duetRole==='guest'||value==='guest'){
  edit.close();viewer.close();images.splice(0).forEach(forget);rebuild()
 }
 duetRole=value;document.body.dataset.role=value;
 if(value==='guest'){
  showMenu(false);presses.clear();gesture=null;clearTimeout(tapTimer);tapTimer=0;
  $('.left #theme').disabled=true
 }else $('#theme').disabled=false;
 pairKey.textContent=value==='host'?'共赏中':value==='guest'?'跟随中':'一起看';
 photoChange()
}
function camera(){
 const r=n=>Math.round(n*10000)/10000;
 return [v,way,r(zoom),r(mag),r(panX/W),r(panY/H),r(rot),r(gal),r(goal),r(forward),
  r(clock),reduce.matches?1:0,viewer.open&&shareKey.dataset.sharing?shown:-1]
}
// The relay clock is translated to the local monotonic clock at receipt.
// Project only known motions. Never extrapolate a finger beyond its last target.
function followTick(dt){
 if(!remote||duetRole!=='guest')return;
 const {c,at}=remote;
 if(c[0]!==v){themeChange(c[0]);remote.jump=true}
 const age=clamp((performance.now()-at)/1000,0,5);
 const tau=remote.jump?1:1-exp(-dt*29);
 way=c[1];
 const p=clamp(c[2]+(way?age:-age)/(c[11]?.22:way?4.55:3.32));
 if(zoom!==p){
  zoom=reduce.matches?way:p;prog=S(0,1,zoom);moveCamera();words()
 }
 const m=c[3],x=c[4]*W,y=c[5]*H;
 if(abs(m-mag)>.0001||abs(x-panX)>.05||abs(y-panY)>.05){
  const done=abs(m-mag)<.005&&abs(x-panX)+abs(y-panY)<.9;
  moveLens(done?m:mix(mag,m,tau),done?x:mix(panX,x,tau),done?y:mix(panY,y,tau))
 }
 rot=mix(rot,c[6],tau);gal=mix(gal,c[7],tau);goal=c[8];
 forward=mix(forward,goal+(c[9]-goal)*exp(-4.9*age),tau);
 clock=mix(clock,c[10]+(c[11]?0:age),tau);
 if(c[12]!==mirrored){
  if(c[12]===-1){if(mirrored>=0)viewer.close();mirrored=-1}
  else if(c[12]<images.length){mirrored=c[12];see(mirrored)}
 }
 remote.jump=false
}
function postTime(){return post.clock()}
window.starScene={
 bind(fn){onCommand=fn},
 role,camera,dismissLayer,postClock:postTime,
 follow(c,age,mail){if(Number.isInteger(mail)&&mail>=0&&mail<6100)post.follow(c[0],mail+age);remote={c,at:performance.now()-age,jump:!remote}},
 clear(){
  if(duetRole!=='guest')return;
  viewer.close();mirrored=-1;images.splice(0).forEach(forget);rebuild()
 },
 append(jpeg){if(duetRole==='guest'&&images.length<5){images.push({url:'data:image/jpeg;base64,'+jpeg});rebuild()}},
 delivered(){feedback.textContent='搭档已收到 '+images.length+' 张预览'},
 insets(s){
  const px=k=>Math.max(0,Number(s?.[k])||0);
  for(const k of ['left','right','top','bottom']){
   const n=k==='bottom'?'base':k;
   const inset=max(k==='top'?14:16,px(k)+6)+'px';
   document.documentElement.style.setProperty('--'+n,s?inset:'max(env(safe-area-inset-'+k+'),'+inset+')')
  }
 },
 close(){
  post.close();consent++;onCommand=()=>{};cancelAnimationFrame(raf);clearTimeout(bakeTimer);clearTimeout(tapTimer);
  images.splice(0).forEach(forget);gl?.getExtension('WEBGL_lose_context')?.loseContext()
 }
};
