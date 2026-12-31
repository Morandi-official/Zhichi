"use strict";
const pane=$('#frames'),edit=$('#editor'),viewer=$('#view'),file=$('#file'),feedback=$('#feedback'),pickBtn=$('#pick'),big=$('#big');
let images=[],selected=-1,shown=0,token=0,busy=false,replaceSample=false;
function showDialog(d){if(!d.open)d.showModal()}
function see(idx){
 if(!images.length)return;
 shown=(idx+images.length)%images.length;big.src=images[shown].url;
 viewer.querySelector('footer span').textContent=(shown+1)+' / '+images.length;
 $('#prev').hidden=$('#next').hidden=images.length===1;
 showDialog(viewer)
}
viewer.addEventListener('close',()=>{big.removeAttribute('src')});
$('#prev').onclick=()=>see(shown-1);$('#next').onclick=()=>see(shown+1);
viewer.onkeydown=e=>{if(e.key==='ArrowLeft')see(shown-1);if(e.key==='ArrowRight')see(shown+1)};
let touchAt=0;
big.ontouchstart=e=>{if(e.touches.length===1)touchAt=e.touches[0].clientX};
big.ontouchend=e=>{let x=e.changedTouches[0].clientX-touchAt;if(Math.abs(x)>45)see(shown+(x<0?1:-1))};
for(let d of [edit,viewer]){
 d.querySelector('.close').onclick=()=>d.close();
 d.addEventListener('click',e=>{if(e.target!==d)return;let r=d.getBoundingClientRect();if(d===viewer||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()});
}
const treeSlots=[[.02,.206,-7],[-.249,.398,-9],[.368,.555,7],[-.424,.717,-8],[.125,.845,8]];
const skyMobile=[
 [[.48,.438,-3]],
 [[.31,.33,-6],[.666,.633,4]],
 [[.34,.285,-6],[.731,.466,5],[.37,.713,-3]],
 [[.279,.292,-5],[.731,.41,4],[.244,.531,-3],[.62,.698,6]],
 [[.265,.292,-6],[.732,.356,4],[.355,.478,-4],[.747,.592,4],[.278,.718,-3]]
];
const skyWide=[
 [[.55,.455,-4]],
 [[.289,.397,-6],[.721,.56,5]],
 [[.235,.52,-6],[.53,.697,4],[.739,.256,6]],
 [[.327,.258,-7],[.726,.362,6],[.201,.652,-4],[.621,.679,5]],
 [[.31,.271,-5],[.746,.395,5],[.457,.548,-4],[.656,.721,3],[.144,.619,4]]
];
function place(t){
 let n=images.length;if(!n||busy)return;
 let wide=W/H>=1.05,slots=(wide?skyWide:skyMobile)[n-1];
 let wh=min(R*.363,L*.135,W*.141),large=wide?min(H*(n>3?.199:n===1?.39:.29),W*(n>3?.149:.223)):min(W*(n===1?.56:n<4?.35:.29),H*(n===5?.131:n===4?.172:n===1?.32:.207));
 for(let i=0;i<n;i++){
  let b=images[i].el,[x,y,angle]=treeSlots[i],[xx,yy,aa]=slots[i],q=clock*.78+i*3.52;
  let fly=S(.063+i*.016,.48+i*.016,t),land=S(.39+i*.031,.856+i*.03,t),th=sin((fly+land)*Math.PI*.5),
   rx=sin(q)*1.2,ry=cos(q)*1.2,ratio=n<3?1:[.91,1,.885,.825,.947][i],
   hh=mix(mix(wh,wh*.54,fly),large*ratio,land),sh=v===1?hh:hh*1.10;
  let xp=mix(mix(M+x*R,W*(.5+.28*(xx-.5)),fly),xx*W,land)+th*sin(3.9*i+2.2*fly)*W*.107+rx*(land*1.8+1);
  let yp=mix(mix(T+y*L,(.193+.235*yy)*H,fly),yy*H,land)+th*cos(4*i+.4)*H*.069+ry*(land*2+1);
  // Keep each decoded image on a stable compositor layer throughout the flight.
  const span=large*ratio,high=v===1?span:span*1.1;
  if(b._size!==high||b._width!==span){
    b.style.width=span+'px';b.style.height=high+'px';b._size=high;b._width=span
  }
  // Flying through the stellar core makes room for the near dust.
  let pass=land*S(.10,.83,forward);
  let distance=1+pass*(.56+i*.122);
  xp=M+(xp-M)*distance;yp=H*.5+(yp-H*.5)*distance;
  b.style.opacity=(1-.64*th**3)*(1-S(.23+i*.083,.66+i*.075,pass));
  b.style.pointerEvents=pass>.62?'none':'';
  b.inert=pass>.62;
  b.style.transform='translate3d('+(xp-span/2)+'px,'+(yp-high/2)+'px,0) scale('+(hh/span)+') perspective(750px) rotateY('+(i%2?-46:48)*th+'deg) rotate('+(mix(angle,aa,land)+rx+(i%2?14:-12)*th)+'deg)';
 }
}

function rebuild(){
 pane.replaceChildren();
 images.forEach((item,i)=>{
  let b=C('button');b.className='photo';b.ariaLabel='放大第 '+(i+1)+' 张照片';
  let img=C('img');img.alt='';img.src=item.url;b.appendChild(img);pane.appendChild(b);item.el=b;
  b.onclick=()=>{if(performance.now()>suppressPhoto){showMenu(false);see(i)}}
 });
 if(typeof photoChange==='function')photoChange();
 $('#count').textContent=images.length+' / 5';
 $('#album span').textContent=images.length?'管理照片':'装点照片';place(zoom);slotsUI()
}
function forget(item){if(item?.url?.startsWith('blob:'))URL.revokeObjectURL(item.url)}
function slotsUI(){
 let slots=$('#slots');slots.replaceChildren();
 for(let i=0;i<5;i++){
  let box=C('div'),b=C('button'),item=images[i];box.appendChild(b);
  b.disabled=busy;b.ariaLabel=(item?'替换':'添加')+'第 '+(i+1)+' 张照片';b.onclick=()=>pick(item?i:-1);
  if(item){
   let a=C('img');a.alt='';a.src=item.url;b.appendChild(a);
   let rem=C('button');rem.className='remove';rem.textContent='×';rem.ariaLabel='移除第 '+(i+1)+' 张照片';rem.disabled=busy;
   rem.onclick=()=>{forget(images.splice(i,1)[0]);feedback.textContent='';rebuild()};box.appendChild(rem)
  }else b.innerHTML='<svg><use href="#plus"/></svg>';
  slots.appendChild(box)
 }
 let demo=images.length&&images.every(i=>i.demo);
 pickBtn.disabled=busy;pickBtn.textContent=busy?'正在读取照片…':demo?'用我的照片替换示例':images.length===5?'完成装点':'选择照片';
 $('#sample').disabled=busy;$('#sample').hidden=!!images.length&&!images.some(x=>x.demo);
 $('#sample').textContent=images.some(x=>x.demo)?'移除示例':'试用示例风景';
}
function pick(i){
 if(busy)return;
 replaceSample=i===-1&&images.length>0&&images.every(x=>x.demo);
 if(i===-1&&!replaceSample&&images.length===5){edit.close();return}
 selected=i;file.multiple=i<0;file.value='';file.click()
}
$('#album').onclick=()=>{feedback.textContent='';slotsUI();showDialog(edit)};
pickBtn.onclick=()=>pick(-1);$('#done').onclick=()=>edit.close();
async function decodePhoto(f){
 if(f.size>30*1024*1024)throw Error('大小超过 30 MB');
 if(!f.size||f.type&&!/^image\//i.test(f.type)||/svg/i.test(f.type)||/\.svgz?$/i.test(f.name))throw Error('格式不支持');
 let tmp=URL.createObjectURL(f);
 try{
   let picture=new Image();picture.decoding='async';picture.src=tmp;
   await picture.decode();
   const a=picture.naturalWidth,b=picture.naturalHeight;
   if(!(a*b))throw Error();
   let scale=min(1,2160/max(a,b)),can=C('canvas');
   can.width=max(1,Math.round(a*scale));can.height=max(1,Math.round(b*scale));
   let ctx=can.getContext('2d');ctx.fillStyle='#111327';ctx.fillRect(0,0,can.width,can.height);
   ctx.imageSmoothingQuality='high';ctx.drawImage(picture,0,0,can.width,can.height);
   let blob=await new Promise(res=>can.toBlob(res,'image/jpeg',.94));can.width=can.height=1;
   if(!blob)throw Error();return {url:URL.createObjectURL(blob)}
 }catch{throw Error('无法读取，请换用 JPG、PNG 或 WebP')}
 finally{URL.revokeObjectURL(tmp)}
}
async function applyFiles(list,index=-1,reset=false){
 if(!winterActive||duetRole==='guest'||!list.length||busy)return;
 let room=index!==-1?1:reset?5:5-images.length;let added=0,err=[];
 busy=true;slotsUI();
 try{
  for(let i=0;i<list.length;i++){
   if(added>=room){err.push('最多 5 张，已跳过多余照片');break}
   let item;
   try{item=await decodePhoto(list[i])}
   catch(e){if(!err.includes(e.message))err.push(e.message);continue}
   if(!winterActive||duetRole==='guest'){forget(item);return}
   if(reset&&!added)images.splice(0).forEach(forget);
   if(index>=0){forget(images[index]);images[index]=item}
   else images.push(item);
   added++;
  }
 }finally{
  busy=false;file.value='';feedback.textContent=err.join(' · ')||(added?'已放好 '+images.length+' 张，轻触照片可放大':'');
  rebuild()
 }
}
file.onchange=()=>applyFiles([...file.files],selected,replaceSample);
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('drop',e=>{e.preventDefault();if(!winterActive||duetRole==='guest'||viewer.open||busy)return;showDialog(edit);applyFiles([...e.dataTransfer.files],-1,images.every(x=>x.demo))});
function samples(){return [0,4,2,3,1].map(i=>({url:plates[i],demo:true}))}
$('#sample').onclick=()=>{
 if(images.length){images=images.filter(i=>!i.demo);feedback.textContent='';rebuild();return}
 images=samples();rebuild();edit.close()
};
