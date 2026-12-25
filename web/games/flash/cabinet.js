import {applyCustom} from './custom.js';
import {drawStick} from './pad.js';
import {isTablet,tabletDeck} from './tablet.js';

// Each device can move and scale its own controls without changing the
// movie or the transmitted image. The stick can extend over the movie.
const data={
 box:[640,480,'#ff935e','#482026','街机战场', [['射击',16],['下一武器',32],['上一武器',64]]],
 papa:[700,416,'#ffcb64','#502f25','美食冒险', [['攻击',16],['跳跃',1],['下蹲',2]]],
 slime:[640,480,'#a9f364','#153d3d','实验基地', [['跳跃',1],['压扁',2],['恢复',16]]]
};
function fit(W,H,safe,custom){
 if(isTablet()){
  const l=tabletDeck(W,H,safe,this.width/this.height);
  l.panel=this;
  this.labels.forEach(([text,k],i)=>Object.assign(l.action[i],{text,k}));
  l.sound.text='声音';l.pause.text='暂停';l.pause.k=128;l.stick.text='摇杆';
  l.buttons=[...l.action,l.sound,l.pause];
  return applyCustom(l,custom)
 }
 const u=H/720,L=W/u;
 const inset=k=>Math.max(0,Math.min(110,(safe?.[k]||0)/u));
 const a=inset('left'),b=inset('right'),top=inset('top'),bottom=inset('bottom');
 const v=(720-top-bottom)/720;
 const ratio=this.width/this.height;
 const w=Math.min(720*ratio,L-a-b-314),h=w/ratio;
 const side=(L-a-b-w)/2,mid=a+side/2,other=L-b-side/2;
 const buttons=this.labels.map(([text,k],i)=>({
  x:other+(i===1?1:-1)*Math.min(35,(side-152)*.22),y:top+v*[568,382,218][i],
  text,k,r:v*Math.min([101,78,60][i],(side*.46)-[0,8,13][i])
 }));
 buttons.push({x:mid,y:top+167*v,r:42*v,text:'声音',k:'sound'});
 buttons.push({x:other,y:top+(side>235?84:113)*v,r:34*v,text:'暂停',k:128});
 const l={x:(a+side)*u,y:(720-h)*.5*u,w:w*u,h:h*u,panel:this,unit:u,L,
  stick:{x:mid,y:top+500*v,r:Math.min(137*v,side*.456),text:'摇杆',k:0},
  left:a,side,end:L-b,buttons,safe:{left:a,right:b,top,bottom}};
 applyCustom(l,custom);
 return l
}
function stripes(c,panel,width){
 const g=c.createLinearGradient(0,0,0,720);
 g.addColorStop(0,'#101425');g.addColorStop(.64,panel.dark);g.addColorStop(1,'#090e1c');
 c.fillStyle=g;c.fillRect(0,0,width,720);
 c.strokeStyle=panel.tint+'18';c.lineWidth=1.5;c.beginPath();
 for(let i=-700;i<width+2;i+=46){c.moveTo(i,720);c.lineTo(i+610,0)}
 c.stroke()
}
function nameplate(c,panel,title,x,y,width){
 c.textAlign='center';c.textBaseline='middle';
 c.fillStyle=panel.tint;c.font='bold 26px sans-serif';
 c.fillText(panel.name,x,y,width-10);
 c.fillStyle='#f3f6fe';c.font='bold 21px sans-serif';
 c.fillText(title,x,y+38,width-8)
}
function paint(c,l,p,info,fx){
 const u=l.unit,title=fx.solo?'单人':info.host?'房主 · 一号位':'搭档 · 二号位';
 c.save();c.scale(u,u);
 // A narrow repeating texture and a small label instead of an extra
 // full-screen backing canvas. Nothing here contains movie pixels.
 let plate=p.plate;
 if(globalThis.document?.createElement&&c.createPattern&&
   (!plate||plate.panel!==this||plate.title!==title||plate.side!==l.side)){
  const tile=document.createElement('canvas'),tag=document.createElement('canvas');
  tile.width=46;tile.height=720;stripes(tile.getContext('2d'),this,tile.width);
  tag.width=184;tag.height=80;
  if(!l.tablet||l.wings)nameplate(tag.getContext('2d'),this,title,92,21,l.side);
  plate=p.plate={panel:this,title,side:l.side,tag,pattern:c.createPattern(tile,'repeat')}
 }
 if(plate?.pattern){c.fillStyle=plate.pattern;c.fillRect(0,0,l.L,720)}
 else stripes(c,this,l.L);
 c.fillStyle=this.tint+'c0';c.fillRect(l.x/u-3,l.y/u-3,l.w/u+6,l.h/u+6);
 c.fillStyle='#111827';c.fillRect(l.x/u,l.y/u,l.w/u,l.h/u);
 if(l.tablet&&l.dock){
  c.fillStyle=this.tint;c.font='bold '+20*l.scale+'px sans-serif';
  c.textAlign='center';c.textBaseline='middle';
  const mid=(l.side+l.edge)/2,cap=l.deckFloor-48*l.scale;
  if(![l.stick,...l.buttons].some(b=>Math.abs(mid-b.x)<b.r+60*l.scale&&
      Math.abs(cap-b.y)<b.r+13*l.scale))c.fillText(title,mid,cap,174*l.scale);
  if(l.y/u-l.top>65*l.scale){
   c.font='bold '+29*l.scale+'px sans-serif';
   c.fillText(this.name,mid,(l.y/u+l.top)*.5,340*l.scale)
  }
 }
 if(l.tablet&&!l.wings){c.restore();return}
 const cx=l.left+l.side/2,cy=Math.min(272,l.stick.y-l.stick.r-60);
 const coversLabel=a=>a.x-a.r<l.left+l.side&&a.y-a.r<cy+54&&a.y+a.r>cy-18;
 if(cy>l.safe.top+120&&!coversLabel(p.floating||l.stick)&&!l.buttons.some(coversLabel)){
  if(plate)c.drawImage(plate.tag,cx-92,cy-21);
  else nameplate(c,this,title,cx,cy,l.side)
 }
 c.restore()
}
function disk(c,x,y,r,ink,down){
 // A second full disc behind a translucent control obscures the movie.
 if(c.globalAlpha===1){
  c.beginPath();c.arc(x,y+6,r,0,Math.PI*2);c.fillStyle='#070a13';c.fill()
 }
 const h=c.createLinearGradient(x,y-r,x,y+r);
 h.addColorStop(0,down?ink:'#4c5364');h.addColorStop(.52,down?ink:'#252d40');h.addColorStop(1,down?ink:'#121722');
 c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=h;c.fill();c.strokeStyle=ink;c.lineWidth=3;c.stroke();
 c.beginPath();c.arc(x,y,r-7,3.6,5.85);c.strokeStyle='#ffffff45';c.lineWidth=2;c.stroke()
}
function crossesMovie(l,x,y,r){
 return x+r>l.x/l.unit&&x-r<(l.x+l.w)/l.unit&&y+r>l.y/l.unit&&y-r<(l.y+l.h)/l.unit
}
function face(c,x,y,b,ink,down,over){
 const {k,text,r}=b;
 c.globalAlpha=over?(down ? .72 : .55):1;
 disk(c,x,y,r,ink,down);
 c.globalAlpha=1;
 c.textBaseline='middle';c.textAlign='center';
 const label=k==='sound'&&down?'静音':text;
 c.font='bold '+Math.min(35,Math.max(19,r*.46))+'px sans-serif';
 if(over){
  c.strokeStyle=down?'#ffffffcb':'#0b1024ec';
  c.lineWidth=3.5;c.lineJoin='round';c.strokeText(label,x,y+1,1.72*r)
 }
 c.fillStyle=down?'#141824':'white';c.fillText(label,x,y+1,1.72*r)
}
function controls(c,l,p,fx,editing=false){
 c.save();c.scale(l.unit,l.unit);
 drawStick(c,l,p,editing);
 p.faces??={};
 for(const b of l.buttons){
  const {x,y,r,k}=b;
  if(k===128&&!p.host&&!editing)continue;
  const over=!editing&&crossesMovie(l,x,y,r);
  const down=k==='sound'?!!fx.mem.mute:!!(p.mask&k);
  const ink=k==='sound'||k===128?'#d1d8e8':this.tint;
  let art=p.faces[k];
  if(!art||art.b!==b||art.r!==r||art.over!==over){
   art=p.faces[k]={b,r,over,size:Math.ceil(r+8)}
  }
  if(!art[down]&&globalThis.document?.createElement){
   const img=document.createElement('canvas'),size=art.size;
   img.width=img.height=size*2;
   face(img.getContext('2d'),size,size,b,ink,down,over);
   art[down]=img
  }
  if(art[down])c.drawImage(art[down],x-art.size,y-art.size);
  else face(c,x,y,b,ink,down,over)
 }
 c.restore()
}
function buttonAt(l,x,y,host,onStage){
 let found,distance=Infinity;
 for(const b of l.buttons){
  if(b.k===128&&!host)continue;
  const d=Math.hypot(b.x-x,b.y-y);
  if(d<=b.r+(onStage?0:10)&&d/b.r<distance){
   found=b;distance=d/b.r
  }
 }
 return found
}
function steer(p,t,x,y,down,l){
 const {stick,panel}=l;
 const f=p.floating;
 let dx=x-f.x,dy=y-f.y,d=Math.hypot(dx,dy);
 const dead=Math.min(14,Math.max(7,f.r*.12));
 // Keep direct taps on the idle stick's direction ring. As soon as
 // the thumb drags, all motion is relative to the initial contact.
 if(down&&!t.stage){
  const radius=Math.hypot(x-stick.x,y-stick.y);
  const hasArrow=panel.id!=='slime'||Math.abs(x-stick.x)>.9*Math.abs(y-stick.y);
  if(hasArrow&&radius>=stick.r*.64&&radius<=stick.r){
   t.ring=true;dx=x-stick.x;dy=y-stick.y;d=radius
  }
 }else if(t.ring){
  if(d<dead)return;
  t.ring=false
 }
 if(d>=dead)t.moved=true;
 const ax=Math.abs(dx),ay=Math.abs(dy);
 if(panel.id==='slime'){
  // Down immediately consumes all growth. Use only the dedicated
  // vertical buttons; thumb drift must never shrink a full slime.
  dy=0;d=ax
 }else if(panel.id==='papa'){
  // A running diagonal must not start a jump. Keep deliberate vertical
  // strokes for ladders and picking up items, with a wider exit angle.
  const vertical=t.key&3;
  if(ay>ax*(vertical?1.22:1.85)){
   dx=0;d=(vertical||ay>=dead*1.55)?ay:0
  }else{dy=0;d=ax}
 }
 if(d<dead*(t.key ? .68 : 1)){t.key=p.dx=p.dy=0;return}
 const h=Math.abs(dx)>Math.abs(dy)*(t.key&12 ? .36 : .45);
 const v=Math.abs(dy)>Math.abs(dx)*(t.key&3 ? .36 : .45);
 t.key=(h?(dx<0?4:8):0)|(v?(dy<0?1:2):0);
 const travel=Math.max(d,f.r*.75);
 p.dx=dx/travel;p.dy=dy/travel
}
function touch(fx,l,e){
 const p=fx.mem.pad??={touches:new Map(),mask:0,host:!!(fx.solo||fx.mem.host)};
 const x=e.x/l.unit,y=e.y/l.unit;
 let t=p.touches.get(e.id);
 if(e.type==='down'){
  if(t)return;
  const stage=crossesMovie(l,x,y,0);
  const button=buttonAt(l,x,y,p.host,stage);
  if(button?.k==='sound')return 'sound';
  if(button)t={key:button.k,stage};
  else{
   const s=l.stick;
   const near=Math.hypot(x-s.x,y-s.y)<=s.r+8;
   const left=l.tablet?x<l.zone.end&&y>l.zone.joyTop:
    x<l.left+l.side+Math.min(140,l.w/l.unit*.15)&&y>l.safe.top+120;
   if(!near&&!left)return;
   if(p.floating)return stage?'defer':undefined;
   t={key:0,joy:true,stage};
   p.floating={x,y,r:s.r}
  }
  p.touches.set(e.id,t)
 }
 if(!t)return;
 if(e.type==='cancel'||e.type==='up'){
  p.touches.delete(e.id);
  if(t.joy){
   p.floating=null;p.dx=p.dy=0;
   if(t.stage&&!t.moved&&e.type==='up')return 'tap'
  }
 }else if(t.joy){
  steer(p,t,x,y,e.type==='down',l)
 }
 let keys=0,joy;
 for(const item of p.touches.values()){
  if(item.joy)joy=item;
  else keys=item.key&3?(keys&~3)|item.key:keys|item.key
 }
 let stick=joy?.key||0;
 // Once a face button takes over the ladder direction, don't latch
 // it again on release. Each new jump tap can then break out of cheese.
 if(joy&&l.panel.id==='papa'){
  if(keys&3)joy.blocked=stick&3;
  if(stick!==joy.blocked)joy.blocked=0;
  if(joy.blocked)stick=0
 }
 const bits=keys|((keys&3)?stick&~3:stick);
 if(p.mask===bits)return t.stage&&e.type==='down'?'defer':undefined;
 if(bits&~p.mask)fx.buzz?.(bits&16?10:4);
 return p.mask=bits
}
export const cabinet={};
for(const [id,[width,height,tint,dark,name,labels]] of Object.entries(data)){
 cabinet[id]={id,width,height,tint,dark,name,labels,fit,paint,controls,touch}
}
