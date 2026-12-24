// Layered artwork. Cache the little enamel pails, the sand palette and the
// grain texture instead of building gradients or drawing 6400 paths per frame.
import {drawPail} from './pail.js';
import {colors,blank} from './grains.js';
export const ink='#19355d',cream='#fff7dc';
export const tools=['消除','打乱','磁铁'],icons=['zt','sx','ct'];
export function surface(w,h=w){
 const c=document.createElement('canvas');c.width=w;c.height=h;return c
}
export function round(c,x,y,w,h,r){
 c.beginPath();r=Math.min(r,w*.5,h*.5);
 c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);
 c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()
}
const palette=colors.map((col,i)=>{
 if(i===15)col="#d7d4ff";
 const v=parseInt(col.slice(1),16);
 return ((v&255)<<16)|(v&65280)|(v>>>16)|0xff000000
});
export function miniature(level){
 const canvas=surface(80),c=canvas.getContext('2d'),image=c.createImageData(80,80);
 const data=new Uint32Array(image.data.buffer);
 for(let i=0;i<6400;i++)data[i]=palette[level.map.charCodeAt(i)-65];
 c.putImageData(image,0,0);return canvas
}
function dust(){
 const a=surface(80),c=a.getContext('2d'),pixels=c.createImageData(80,80);
 const d=new Uint32Array(pixels.data.buffer);
 for(let i=0;i<d.length;i++){
  const v=Math.random()-.53;
  d[i]=(v>0?0xffffff:0x241240)|((Math.max(0,Math.abs(v)-.30)*255)<<24)
 }
 c.putImageData(pixels,0,0);return a
}
// Reuse the UV regions from the ten conveyor materials. Pre-light the fixed
// frame and one tread when the scene changes, never on an animation tick.
function conveyor(atlas,bg){
 const frame=surface(750,230),tile=surface(120,76);
 const c=frame.getContext('2d'),t=tile.getContext('2d');
 const fill=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
 const slab=(x,y,w,h,side=false)=>c.drawImage(atlas,side?385:40,side?390:255,48,60,x,y,w,h);
 const light=bg===1?'#00280c':'#101414';
 fill(0,137,750,47,'#563a232f');
 fill(0,181,113,43,'#563a2336');fill(636,181,114,43,'#563a2336');
 slab(30,59,685,108,true);
 slab(47,61,661,94);
 c.globalCompositeOperation='lighter';fill(47,61,661,94,light);c.globalCompositeOperation='source-over';
 fill(66,62,616,6,'#fff5b86e');
 fill(66,144,616,6,'#fff8994d');
 fill(49,155,660,2,'#60333125');
 for(let i=0;i<2;i++){
  c.save();if(i){c.translate(750,0);c.scale(-1,1)}
  // Outer casing, inner bevel, return lip and shaded front face.
  c.beginPath();c.moveTo(82,3);c.lineTo(101,79);c.lineTo(79,140);c.fillStyle='#5024189e';c.fill();
  c.beginPath();c.moveTo(0,32);c.lineTo(83,32);c.lineTo(85,118);c.lineTo(94,153);
  c.lineTo(113,156);c.lineTo(113,193);c.lineTo(0,193);c.closePath();c.clip();
  slab(0,0,115,194,true);
  c.globalCompositeOperation='lighter';fill(0,0,115,186,bg===1?'#031504':'#0c0907');c.globalCompositeOperation='source-over';
  fill(0,181,114,8,'#fff5d74e');fill(0,189,114,4,'#3313366e');c.restore();
  const x=i?659:-7;
  c.save();round(c,x,0,98,120,8);c.clip();
  slab(x,0,98,120);
  c.globalCompositeOperation='lighter';fill(x,0,98,120,light);c.globalCompositeOperation='source-over';
  fill(x,0,98,3,'#fff7ce59');fill(x,117,98,3,'#8851414a');
  c.restore()
 }
 t.drawImage(atlas,62,8,14,50,0,0,120,76);
 t.drawImage(atlas,135,16,32,32,30,8,61,61);
 t.drawImage(atlas,109,20,8,16,0,0,6,76);
 t.globalCompositeOperation='lighter';t.fillStyle='#081d27';t.fillRect(0,0,120,76);
 const arrow=surface(55,72),a=arrow.getContext('2d');
 a.translate(27.5,36);a.rotate(-Math.PI/2);
 a.drawImage(atlas,196,273,88,50,-36,-27.5,72,55);
 a.globalCompositeOperation='lighter';a.fillStyle=light;a.fillRect(-36,-27.5,72,55);
 return {frame,tile,atlas,arrow}
}
const art=new Map(),grain=dust();
let machine;
export async function theme(bg){
 const keys=['gear','health','infinite','bghome','path','pail','pailHero','crab','friends','gift','help',
  'green','tabBar','tabActive','tabBook','tabHome','shandian','magnet','refresh','remove','sold',
  'chapter1','chapter2','chapter3','chapter4','chapter5','sfxOn','sfxOff','musicOn','musicOff',
  'vibrateOn','vibrateOff','coin','suo','wenhao','bingkuai','xiangzi','lianjieqi','key','capacity',...['bg','belt','ding',...icons].map(s=>s+bg)];
 await Promise.all(keys.map(async key=>{
  if(art.has(key))return;
  const image=new Image();image.src='art/'+key+(key.startsWith('bg')?'.jpg':'.png');
  await image.decode();art.set(key,image)
 }));
 const atlas=art.get('belt'+bg);
 if(machine?.atlas!==atlas)machine=conveyor(atlas,bg);
 // Limit decoded backgrounds to the current theme.
 for(const key of art.keys())if(!keys.includes(key))art.delete(key)
}
export function paint(canvas,touch,press){
 const c=canvas.getContext('2d',{alpha:false}),tile=surface(80),t=tile.getContext('2d');
 const image=t.createImageData(80,80),data=new Uint32Array(image.data.buffer);
 c.lineJoin='round';c.textAlign='center';c.textBaseline='middle';
 function rect(x,y,w,h,r,color){
  round(c,x,y,w,h,r);c.fillStyle=color;c.fill()
 }
 function txt(s,x,y,size,color='white',edge=ink,max=730){
  c.font='900 '+size+'px "Noto Sans CJK SC",system-ui,sans-serif';
  if(edge){c.lineWidth=Math.max(4,size*.17);c.strokeStyle=edge;c.strokeText(s,x,y,max)}
  c.fillStyle=color;c.fillText(s,x,y,max)
 }
 const linear=(y,h,a,b)=>{const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,a);g.addColorStop(1,b);return g};
 function icon(name,x,y,w,h=w){c.drawImage(art.get(name),x-w/2,y-h/2,w,h)}
 function button(id,x,y,w,h,label,run,color='blue',size=30){
  const [a,b,d]=({blue:['#5ee0ff','#2983ef','#1552ad'],gold:['#ffe776','#ffac28','#cd6624'],green:['#a3f969','#45c86c','#20805d'],ice:['#fff','#dfedff','#81a6d9']})[color];
  press(id,x,y,()=>{
  const l=x-w/2,r=y-h/2;
  rect(l-3,r-3,w+6,h+11,h*.42,ink);rect(l,r+5,w,h,h*.4,d);
  rect(l,r,w,h,h*.4,linear(r,h,a,b));rect(l+13,r+4,w-26,5,3,'#ffffff80');
  txt(label,x,y,size,color==='ice'?ink:'white',color==='ice'?null:d,w-12);
  });
  touch(id,x,y,w+5,h+8,run)
 }
 function conveyorBed(track,phase,stride){
  c.drawImage(machine.frame,0,track-108);
  c.save();c.beginPath();c.moveTo(85,track-37);c.lineTo(659,track-37);c.lineTo(659,track+11);
  c.lineTo(651,track+39);c.lineTo(94,track+39);c.lineTo(85,track+11);c.closePath();c.clip();
  for(let x=24+(phase%1-1.5)*stride;x<660;x+=stride){
   const left=Math.round(x);
   c.drawImage(machine.tile,left,track-37,Math.round(x+stride)-left,76)
  }
  c.restore();
  for(const x of [-1,660]){
   c.save();c.beginPath();c.rect(x,track-100,85,105);c.clip();
   const offset=phase%1;
   for(let j=-1;j<=1;j++){
    const dx=x+43+(offset+j-.5)*85;
    c.globalAlpha=Math.min(1,Math.max(0,(81-Math.abs(dx-x-43))/42));
    c.drawImage(machine.arrow,dx-27,track-86)
   }
   c.restore()
  }
 }
 function board(g,x,y,w){
  for(let i=0;i<6400;i++)data[i]=g.grid[i]===blank?0:palette[g.grid[i]];
  t.putImageData(image,0,0);
  rect(x-20,y-9,w+40,w+40,27,'#43271f30');
  rect(x-18,y-12,w+36,w+39,26,'#583a2947');
  rect(x-17,y-15,w+34,w+32,24,linear(y,w+17,'#fffae0','#fffbe4'));
  rect(x-10,y-8,w+20,w+17,20,'#fffff3');
  c.save();round(c,x,y,w,w,8);c.clip();
  c.fillStyle='#4c413e';c.fillRect(x,y,w,w);
  c.imageSmoothingEnabled=false;c.drawImage(tile,x,y,w,w);
  c.drawImage(grain,x,y,w,w);
  c.fillStyle=linear(y,30,'#4636193e','#46361900');c.fillRect(x,y,w,30);
  c.restore()
 }
 function pail(b,x,y,w,h,front=true,tilt=0,lift=0){
  const {tag,color}=b;
  if(tag===2||tag===3||tag===4){
   if(!front)c.globalAlpha=.85;
   icon(({2:'wenhao',3:'bingkuai',4:'xiangzi'})[tag],x,y,w,h);
   if(b.need){
    rect(x-w*.23,y-h*.17,w*.46,h*.35,h*.13,ink);
    txt(b.need,x,y,h*.26,'white',null)
   }
  }else{
   drawPail(c,b,x,y,w,h,front,tilt,lift);
   if(tag===1)icon('suo',x,y-h*.24,h*.41,h*.48);
   if(tag===501)c.drawImage(art.get('key'),48,2,58,104,x-h*.16,y-h*.69,h*.33,h*.59);
   // On the conveyor the mouth is in use. Keep badges on the side wall.
   const badgeX=lift?x+w*.34:x,badgeY=lift?y+h*.12:y-h*.28;
   if(tag===5||b.power)txt(b.power?'★':'羽',badgeX,badgeY,h*(lift ? .2 : .29),'#fff9a5');
   if(b.wide===2)txt('大',badgeX,badgeY,h*.18,'#fff9a5')
  }
  c.globalAlpha=1
 }
 return {c,txt,rect,icon,button,board,pail,linear,conveyorBed,press}
}
