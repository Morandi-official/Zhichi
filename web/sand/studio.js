// Layered artwork. Cache the little enamel pails, the sand palette and the
// grain texture instead of building gradients or drawing 6400 paths per frame.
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
function ellipse(c,x,y,a,b,color){
 c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,0,0,Math.PI*2);c.fill()
}
function mix(col,v){
 const rgb=parseInt(col.slice(1),16);
 return 'rgb('+[16,8,0].map(i=>{const n=(rgb>>i)&255;return Math.round(n+(v<0?n*v:(255-n)*v))}).join(',')+')'
}
function glaze(col){
 const tile=surface(136,126),c=tile.getContext('2d');
 ellipse(c,68,115,49,9,'#12295640');
 const g=c.createLinearGradient(12,0,124,0);
 for(const [x,l] of [[0,-.27],[.09,0],[.22,.33],[.46,.1],[.77,-.04],[.94,-.25],[1,.05]])g.addColorStop(x,mix(col,l));
 c.lineWidth=4;c.strokeStyle=mix(col,-.45);c.fillStyle=g;
 c.beginPath();c.moveTo(13,35);c.lineTo(24,101);
 c.bezierCurveTo(27,124,109,124,112,101);c.lineTo(123,35);c.fill();c.stroke();
 c.beginPath();c.moveTo(22,86);c.bezierCurveTo(43,109,102,105,115,84);
 c.lineTo(111,101);c.bezierCurveTo(99,122,37,120,25,102);c.fillStyle='#35164226';c.fill();
 ellipse(c,68,36,63,30,mix(col,-.44));ellipse(c,68,32,62,29,g);
 ellipse(c,68,28,60,25,mix(col,.48));
 ellipse(c,68,30,52,20,mix(col,-.37));ellipse(c,68,36,41,13,mix(col,-.17));
 ellipse(c,41,9,10,3,'#ffffffcc');ellipse(c,26,17,5,3,'#ffffffde');
 c.lineCap='round';c.beginPath();c.moveTo(32,68);c.lineTo(34,82);c.strokeStyle='#ffffff6b';c.lineWidth=6;c.stroke();
 return tile
}
const pails=colors.map(glaze);
const palette=colors.map(col=>{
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
 const a=surface(640),c=a.getContext('2d'),pixels=c.createImageData(640,640);
 const d=new Uint32Array(pixels.data.buffer);
 for(let i=0;i<d.length;i++){
  const v=Math.random()-.49;
  d[i]=(v>0?0xffffff:0x241240)|((Math.abs(v)*47)<<24)
 }
 c.putImageData(pixels,0,0);return a
}
// Reuse the UV regions from the ten conveyor materials. Pre-light the fixed
// frame and one tread when the scene changes, never on an animation tick.
function conveyor(atlas,bg){
 const frame=surface(750,196),tile=surface(120,76);
 const c=frame.getContext('2d'),t=tile.getContext('2d');
 const fill=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
 const slab=(x,y,w,h,side=false)=>c.drawImage(atlas,side?385:40,side?390:255,48,60,x,y,w,h);
 // Raised deck, lower skirt and bevels. Leave the moving bed inset.
 slab(0,1,750,193,true);
 slab(0,2,750,60);
 slab(0,68,750,93);
 fill(0,2,750,60,'#fff4d35a');
 fill(0,64,750,6,'#fffcedba');
 fill(0,69,750,2,'#42264b73');
 fill(0,146,750,10,'#fff4a04d');
 fill(0,157,750,6,'#57284250');
 fill(0,183,750,7,'#ffefaf59');
 fill(0,190,750,5,'#42264880');
 for(const x of [0,660]){
  c.save();round(c,x===0?-17:x,0,107,194,17);c.clip();
  slab(x,0,90,194,true);
  c.save();c.translate(x+45,61);c.rotate(-Math.PI/2);
  c.drawImage(atlas,167,249,146,96,-61,-45,122,90);c.restore();
  fill(x,0,90,4,'#fff6c245');
  fill(x,121,90,4,'#5a2c412e');fill(x,186,90,8,'#301d477d');
  c.restore()
 }
 // The beach lighting makes the amber caps warmer than the raw material.
 c.globalCompositeOperation='lighter';
 fill(0,2,750,155,bg===1?'#00280c':'#101414');
 fill(0,157,750,31,'#031504');
 c.globalCompositeOperation='source-over';
 fill(90,62,5,99,'#311b432a');fill(655,62,5,99,'#311b432a');
 t.drawImage(atlas,62,8,14,50,0,0,120,76);
 t.drawImage(atlas,135,16,32,32,34,12,52,52);
 t.drawImage(atlas,109,20,8,16,0,0,5,76);
 t.globalCompositeOperation='lighter';t.fillStyle='#081d27';t.fillRect(0,0,120,76);
 return {frame,tile,atlas}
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
export function paint(canvas,touch){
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
  const l=x-w/2,r=y-h/2;
  rect(l-3,r-3,w+6,h+11,h*.42,ink);rect(l,r+5,w,h,h*.4,d);
  rect(l,r,w,h,h*.4,linear(r,h,a,b));rect(l+13,r+4,w-26,5,3,'#ffffff80');
  txt(label,x,y,size,color==='ice'?ink:'white',color==='ice'?null:d,w-12);
  touch(id,x,y,w+5,h+8,run)
 }
 function conveyorBed(track,phase,stride){
  c.drawImage(machine.frame,0,track-108);
  c.save();c.beginPath();c.rect(90,track-37,570,76);c.clip();
  // Every shovel shares its carrier's origin, including after expansion.
  for(let x=24+(phase%1-1.5)*stride;x<660;x+=stride){
   const left=Math.round(x);
   c.drawImage(machine.tile,left,track-37,Math.round(x+stride)-left,76)
  }
  c.restore()
 }
 function board(g,x,y,w){
  for(let i=0;i<6400;i++)data[i]=g.grid[i]===blank?0:palette[g.grid[i]];
  t.putImageData(image,0,0);
  rect(x-16,y-12,w+32,w+34,35,'#1926458a');
  rect(x-15,y-15,w+30,w+31,35,'#fffcef');
  rect(x-6,y-6,w+12,w+12,26,'#3d5888');
  c.save();round(c,x,y,w,w,20);c.clip();
  c.fillStyle='#253857';c.fillRect(x,y,w,w);
  c.imageSmoothingEnabled=false;c.drawImage(tile,x,y,w,w);
  c.drawImage(grain,x,y,w,w);c.restore()
 }
 function pail(b,x,y,w,h,front=true){
  if(!front)c.globalAlpha=.78;
  const {tag,color}=b;
  if(tag===2||tag===3||tag===4){
   icon(({2:'wenhao',3:'bingkuai',4:'xiangzi'})[tag],x,y,w,h);
   if(b.need){
    rect(x-w*.23,y-h*.17,w*.46,h*.35,h*.13,ink);
    txt(b.need,x,y,h*.26,'white',null)
   }
  }else{
   c.drawImage(pails[color],x-w/2,y-h/2,w,h);
   txt(Math.ceil(b.qty/10),x,y+h*.126,h*.32,'white',ink,w*.62);
   if(tag===1)icon('suo',x,y-h*.24,h*.41,h*.48);
   if(tag===501)c.drawImage(art.get('key'),48,2,58,104,x-h*.16,y-h*.69,h*.33,h*.59);
   if(tag===5||b.power)txt(b.power?'★':'羽',x,y-h*.28,h*.29,'#fff9a5');
   if(b.wide===2)txt('大',x,y-h*.28,h*.18,'#fff9a5')
  }
  c.globalAlpha=1
 }
 return {c,txt,rect,icon,button,board,pail,linear,conveyorBed}
}
