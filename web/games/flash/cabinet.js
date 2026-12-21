// Controls stay outside the playable frame, including on nearly square tablets.
const data={
 box:[640,480,'#ff935e','#482026','街机战场', [['射击',16],['下一个',32],['上一个',64]]],
 papa:[700,416,'#ffcb64','#502f25','美食冒险', [['攻击',16],['跳跃',1],['下蹲',2]]],
 slime:[640,480,'#a9f364','#153d3d','实验基地', [['跳跃',1],['下蹲',2],['继续',16]]]
};
function fit(W,H,safe){
 const u=H/720,L=W/u;
 const a=Math.min(110,(safe?.left||0)/u),b=Math.min(110,(safe?.right||0)/u);
 const ratio=this.width/this.height;
 const w=Math.min(720*ratio,L-a-b-314),h=w/ratio;
 const side=(L-a-b-w)/2,mid=a+side/2,other=L-b-side/2;
 const buttons=this.labels.map(([text,k],i)=>({
  x:other+(i===1?1:-1)*Math.min(35,(side-152)*.22),y:[568,382,218][i],
  text,k,r:Math.min([101,78,60][i],(side*.46)-[0,8,13][i])
 }));
 buttons.push({x:mid,y:167,r:42,text:'声音',k:'sound'});
 buttons.push({x:other,y:side>235?84:113,r:34,text:'暂停',k:128});
 return {x:(a+side)*u,y:(720-h)*.5*u,w:w*u,h:h*u,panel:this,unit:u,L,
  stick:{x:mid,y:500,r:Math.min(137,side*.456)},left:a,side,end:L-b,buttons}
}
function paint(c,l,p,info,fx){
 const u=l.unit;
 c.save();c.scale(u,u);
 const g=c.createLinearGradient(0,0,0,720);
 g.addColorStop(0,'#101425');g.addColorStop(.64,this.dark);g.addColorStop(1,'#090e1c');
 c.fillStyle=g;c.fillRect(0,0,l.L,720);
 c.strokeStyle=this.tint+'18';c.lineWidth=1.5;c.beginPath();
 for(let i=-700;i<l.L;i+=46){c.moveTo(i,720);c.lineTo(i+610,0)}
 c.stroke();
 c.fillStyle=this.tint+'c0';c.fillRect(l.x/u-3,l.y/u-3,l.w/u+6,l.h/u+6);
 c.fillStyle='#111827';c.fillRect(l.x/u,l.y/u,l.w/u,l.h/u);
 const cx=l.stick.x;
 c.textAlign='center';c.textBaseline='middle';
 c.fillStyle=this.tint;c.font='bold 26px sans-serif';
 c.fillText(this.name,cx,272,l.side-10);
 c.fillStyle='#f3f6fe';c.font='bold 21px sans-serif';
 c.fillText(fx.solo?'单人':info.host?'房主 · 一号位':'搭档 · 二号位',cx,310,l.side-8);
 c.restore()
}
function disk(c,x,y,r,ink,down){
 c.beginPath();c.arc(x,y+6,r,0,Math.PI*2);c.fillStyle='#070a13';c.fill();
 const h=c.createLinearGradient(x,y-r,x,y+r);
 h.addColorStop(0,down?ink:'#4c5364');h.addColorStop(.52,down?ink:'#252d40');h.addColorStop(1,down?ink:'#121722');
 c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=h;c.fill();c.strokeStyle=ink;c.lineWidth=3;c.stroke();
 c.beginPath();c.arc(x,y,r-7,3.6,5.85);c.strokeStyle='#ffffff45';c.lineWidth=2;c.stroke()
}
function controls(c,l,p,fx){
 c.save();c.scale(l.unit,l.unit);c.textBaseline='middle';c.textAlign='center';
 const {x,y,r}=l.stick;
 disk(c,x,y,r,this.tint,false);
 for(let i=0;i<4;i++){
  c.save();c.translate(x,y);c.rotate(i*Math.PI/2);
  c.strokeStyle=p.mask&[1,8,2,4][i]?'#fff':this.tint;c.lineJoin='round';c.lineWidth=r*.065;
  c.beginPath();c.moveTo(-r*.14,-r*.65);c.lineTo(0,-r*.79);c.lineTo(r*.14,-r*.65);c.stroke();c.restore()
 }
 disk(c,x+(p.dx||0)*r*.45,y+(p.dy||0)*r*.45,r*.42,this.tint,p.mask&15);
 for(const {x,y,r,k,text} of l.buttons){
  if(k===128&&!p.host)continue;
  if(k===128&&!p.host)continue;
  const down=k==='sound'?fx.mem.mute:!!(p.mask&k);
  disk(c,x,y,r,k==='sound'||k===128?'#d1d8e8':this.tint,down);
  c.fillStyle=down?'#141824':'white';c.font='bold '+Math.min(35,Math.max(19,r*.46))+'px sans-serif';
  c.fillText(k==='sound'&&down?'静音':text,x,y+1,1.72*r)
 }
 c.restore()
}
function touch(fx,l,e){
 const p=fx.mem.pad;if(!p)return;
 const x=e.x/l.unit,y=e.y/l.unit;
 let t=p.touches.get(e.id);
 if(e.type==='down'){
  if(t)return;
  const button=l.buttons.find(a=>(p.host||a.k!==128)&&Math.hypot(a.x-x,a.y-y)<=a.r+10);
  if(button?.k==='sound')return 'sound';
  if(button)t={key:button.k};
  else if(x<l.left+l.side&&y>305&&![...p.touches.values()].some(v=>v.joy))t={key:0,joy:true};
  else return;
  p.touches.set(e.id,t)
 }
 if(!t)return;
 if(e.type==='cancel'||e.type==='up'){
  p.touches.delete(e.id);if(t.joy)p.dx=p.dy=0
 }else if(t.joy){
  const dx=x-l.stick.x,dy=y-l.stick.y,d=Math.hypot(dx,dy);
  p.dx=dx/Math.max(d,1);p.dy=dy/Math.max(d,1);
  t.key=d<l.stick.r*.13?0:((Math.abs(dx)>d*.39?(dx<0?4:8):0)|(Math.abs(dy)>d*.39?(dy<0?1:2):0))
 }
 let keys=0,stick=0;
 for(const item of p.touches.values()){
  if(item.joy)stick=item.key;
  else keys|=item.key
 }
 // An explicit jump or crouch overrides diagonal stick drift.
 const bits=keys|((keys&3)?stick&~3:stick);
 if(p.mask===bits)return;
 if(bits&~p.mask)fx.buzz?.(bits&16?10:4);
 return p.mask=bits
}
export const cabinet={};
for(const [id,[width,height,tint,dark,name,labels]] of Object.entries(data)){
 cabinet[id]={id,width,height,tint,dark,name,labels,fit,paint,controls,touch}
}
