// Touch layout and artwork for the two SWF games. All dimensions after the
// frame rectangle are expressed on a 720-unit-high surface in either orientation.
import {applyCustom,scaleControl} from './custom.js';
import {isTablet,tabletDeck} from './tablet.js';

const TAU=Math.PI*2;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const circle=(x,y,r,k)=>({x,y,r,k});
export function layout(id,W,H,safe,custom){
 const ice=id==='ice',ratio=ice?1:550/400,unit=H/720,L=W/unit;
 if(isTablet())return controls(tabletDeck(W,H,safe,ratio,ice),custom);
 // Keep the complete stage in the center. Only the controls and their labels
 // move around the cutout. The artwork still reaches all four screen edges.
 const slot=Math.min(720*ratio,L-2*Math.min(L*.14,144));
 const x=(L-slot)/2,w=slot*unit,h=w/ratio;
 const inset=(key,max)=>clamp((safe?.[key]||0)/unit,0,Math.max(0,max));
 const left=inset('left',x-66),right=inset('right',x-66);
 const top=inset('top',115),bottom=inset('bottom',115);
 const v=(720-top-bottom)/720,at=y=>top+v*y;
 const a=x-left,b=x-right,broad=a>=204,wide=b>=204;
 const cx=left+Math.min(a/2,221),rx=L-right-Math.min(b/2,221);
 const r=ice?Math.min(a*.449,(broad?151:102)*v):Math.min(a*.47,143*v);
 const stick=circle(cx,at(ice?488:480),ice?r:Math.min(196*v,Math.max(116*v,r*1.6)),0);
 const action=[];
 if(ice)action.push(circle(rx,at(465),Math.min(136*v,b*.38),16));
 else{
  const s=clamp((b-180)/108,0,1),R=Math.min((wide?110:76)*v,b*.39,b*.32+Math.max(0,198-b)*.18);
  action.push(circle(rx+10*s,at(549),R,16),
              circle(rx+45*s,at(wide?357-s*10:383),Math.min((wide?80:64)*v,b*.402,54+.23*(b-145)),32),
              circle(rx-51*s,at(wide?198:241),Math.min((wide?68:57)*v,b*.38,51+.15*(b-145)),48))
 }
 const sound=circle(broad?left+Math.min(a-55,216):cx,at(broad?61:652),Math.min(35,a*.39),'sound');
 const pause=circle(wide?L-right-Math.min(b-55,216):rx,at(wide?61:132),Math.min(wide?35:29,b*.39),64);
 const zone={left,right:L-right,top:at(wide?113:176),bottom:at(710),
   start:L-x-Math.min(163,slot*.155),end:Math.max(x,Math.min(L*.445,x+368)),joyTop:at(119)};
 const l={x:x*unit,y:(H-h)/2,w,h,unit,L,edge:L-x,side:x,broad,cx,ice,stick,action,pause,sound,zone,
   rx,a,b,top,v,fitKey:[L,left,right,top,bottom].join('/')};
 l.safe={left,right,top,bottom};
 return controls(l,custom)
}
function controls(l,custom){
 const {ice,stick,action,pause,sound,L,zone}=l,left=zone.left;
 if(ice){
  // The editor mutates the very same objects used by input and drawing.
  stick.text='摇杆';action[0].text='造冰 · 破冰';pause.text='暂停';sound.text='声音';
  l.buttons=[action[0],pause,sound];
  applyCustom(l,custom);
  return l
 }
 // Keep the first three keys in the original order. Older saves have
 // only those three [x,y] positions, with no size or idle stick.
 l.base=[...action,stick,pause,sound];
 l.stick=fitStick(l,stick,stick.x,stick.y);
 const legacy=Array.isArray(custom),keys=legacy?custom:custom?.keys;
 const pair=(p,n)=>Array.isArray(p)&&p.length===n&&p.every(Number.isFinite);
 if(!legacy&&pair(custom?.stick,3)){
  const [u,t,scale]=custom.stick;
  l.stick=fitStick(l,sized(l,3,scale),left+u*(zone.end-left),zone.joyTop+t*(zone.bottom-zone.joyTop))
 }
 if(Array.isArray(keys)&&keys.length===3&&keys.every(p=>pair(p,legacy?2:3))){
  const placed=keys.map(([u,t,scale=1],i)=>fitAction(l,sized(l,i,scale),
   zone.start+u*(zone.right-zone.start),zone.top+t*(zone.bottom-zone.top)));
  if(fits(placed))l.action=placed;
  else if(!legacy){
   // When a cutout or aspect ratio changes, preserve sizes and move
   // neighbours by the minimum amount needed before falling back.
   l.action=separate(l,placed)??separate(l,placed.map((a,i)=>({...action[i],r:a.r})))??action
  }
 }
 for(const [i,name] of [[4,'pause'],[5,'sound']]){
  const p=custom?.[name];
  if(pair(p,3))fitUtility(l,i,p[0]*L,p[1]*720,p[2]*100)
 }
 if(l.tablet)alignUtilities(l);
 return l
}
// Pause and audio are independent of the v2 three-key solver. Fit just
// the utility being edited; never move a player's attack keys to make room.
export function fitUtility(l,i,x,y,percent){
 const name=i===4?'pause':'sound',b={...l[name],baseR:l.base[i].r,x,y};
 const pct=percent??100*b.r/b.baseR;
 const r=b.baseR*clamp(pct/100,.6,1.6);
 b.x=i===4?Math.max(l.zone.start+r,x):Math.min(l.zone.end-r,x);
 const other=i===4?l.sound:l.pause;
 if(!scaleControl({...l,buttons:[...l.action,other,b]},b,pct))return false;
 l[name]=b;return true
}
export function alignUtilities(l){
 for(const [i,a] of [[4,l.pause],[5,l.sound]])
  if([l.stick,...l.action].some(b=>near(a,b.x,b.y)<a.r+b.r+1))
   fitUtility(l,i,a.x,a.y)
}
export function fitAction({zone:z},a,x,y){
 return {...a,x:clamp(x,z.start+a.r,z.right-a.r-2),y:clamp(y,z.top+a.r,z.bottom-a.r)}
}
function stickFloor(l){
 const sound=l.base[5];
 return l.broad?l.zone.bottom:Math.min(l.zone.bottom,sound.y-sound.r-10)
}
export function fitStick(l,a,x,y){
 const z=l.zone;
 return {...a,x:clamp(x,z.left+a.r,z.end-a.r),y:clamp(y,z.joyTop+a.r,stickFloor(l)-a.r)}
}
export function fits(keys){
 return keys.every((a,i)=>keys.every((b,j)=>j===i||near(a,b.x,b.y)>=a.r+b.r-2))
}
export function positions({zone:z,action,stick,base,pause,sound,L}){
 return {v:2,stick:[(stick.x-z.left)/(z.end-z.left),(stick.y-z.joyTop)/(z.bottom-z.joyTop),stick.r/base[3].r],
  pause:[pause.x/L,pause.y/720,pause.r/base[4].r],sound:[sound.x/L,sound.y/720,sound.r/base[5].r],
  keys:action.map((a,i)=>[(a.x-z.start)/(z.right-z.start),(a.y-z.top)/(z.bottom-z.top),a.r/base[i].r])}
}
export function scaleMax(l,i){
 if(i>=4)return 160;
 const z=l.zone,space=i===3?Math.min(z.end-z.left,stickFloor(l)-z.joyTop):Math.min(z.right-z.start-2,z.bottom-z.top);
 return Math.min(160,Math.floor(50*space/l.base[i].r))
}
function sized(l,i,scale){
 const a=l.base[i];
 return {...a,r:a.r*clamp(scale,.6,scaleMax(l,i)/100)}
}
// Only the editor and a change of screen shape need this solver. Clamp
// after each push so a fixed edge passes the remaining motion to its peer.
function separate(l,actions){
 const out=actions.map(a=>fitAction(l,a,a.x,a.y));
 for(let pass=0;pass<24;++pass){
  if(fits(out))return out;
  for(let i=0;i<2;i++)for(let j=i+1;j<3;j++){
   const a=out[i],b=out[j],d=near(a,b.x,b.y),overlap=a.r+b.r+2-d;
   if(overlap<=0)continue;
   const dx=d?(a.x-b.x)/d:0,dy=d?(a.y-b.y)/d:1;
   out[i]=fitAction(l,a,a.x+dx*overlap/2,a.y+dy*overlap/2);
   out[j]=fitAction(l,b,b.x-dx*overlap/2,b.y-dy*overlap/2)
  }
 }
 return fits(out)?out:null
}
export function sizeControl(l,i,percent){
 if(i>=4){
  const b=i===4?l.pause:l.sound;
  return fitUtility(l,i,b.x,b.y,percent)
 }
 const old=i===3?l.stick:l.action[i],a=sized(l,i,percent/100);
 if(i===3){l.stick=fitStick(l,a,old.x,old.y);alignUtilities(l);return true}
 const next=separate(l,l.action.map((x,j)=>j===i?{...old,r:a.r}:x));
 if(!next)return false;
 l.action=next;alignUtilities(l);
 return true
}
function state(fx){
 return fx.mem.pad??={touches:new Map(),mask:0,dx:0,dy:0,host:false,art:null}
}
export function reset(fx){
 const p=fx.mem.pad;if(!p)return;
 p.touches.clear();p.mask=p.dx=p.dy=0;p.floating=null
}
function near(b,x,y){return Math.hypot(b.x-x,b.y-y)}
function faceAt(l,x,y,extra){
 let best=Infinity,key=0;
 for(const a of l.action){
  const dist=l.ice?iceDistance(a,x,y):near(a,x,y);
  if(dist<a.r+extra&&dist/a.r<best){key=a.k;best=dist/a.r}
 }
 return key
}
// Measure the ice key against its bevelled square, not an inscribed disc.
function iceDistance(a,x,y){
 const dx=Math.abs(x-a.x),dy=Math.abs(y-a.y);
 return Math.max(dx,dy,(dx+dy)*.625)
}
function iceTarget(l,p,x,y){
 // Do not extend invisible hit regions onto the movie's menu. Controls
 // deliberately moved over the movie still respond across their full face.
 const outside=x<l.side||x>l.edge||l.tablet&&(y*l.unit<l.y||y*l.unit>l.y+l.h);
 let best=Infinity,target;
 for(const a of l.buttons){
  if(a===l.pause&&!p.host)continue;
  const ice=a.k===16,d=ice?iceDistance(a,x,y):near(a,x,y);
  if(d<=a.r+(outside?(ice?21:8):0)&&d/a.r<best){
   target=a;best=d/a.r
  }
 }
 const s=l.stick,d=near(s,x,y);
 // An enlarged default ring can cross into the movie on a tablet.
 // A menu tap in that overlap still belongs to the original stage.
 if(!outside&&s.x<l.side&&x-s.x>s.r*.38)return target;
 if(d<=s.r&&d/s.r<best)return s;
 if(!target&&outside&&Math.abs(x-s.x)<s.r+34&&Math.abs(y-s.y)<s.r+40)return s;
 return target
}
function direction(ice,dx,dy,old){
 const x=Math.abs(dx),y=Math.abs(dy);
 // Let a small flick from the center start a step. Keep a smaller
 // release radius so thumb jitter at the threshold cannot chatter.
 const dead2=ice?(old ? .005776 : .010):(old ? .010 : .022);
 if(x*x+y*y<dead2)return 0;
 const h=dx<0?4:8,v=dy<0?1:2;
 if(ice)return x>y*(old&12 ? .84 : old&3 ? 1.19 : 1)?h:v;
 return (x>y*(old&12 ? .36 : .45)?h:0)|(y>x*(old&3 ? .36 : .45)?v:0)
}
export function press(id,fx,l,e){
 const p=state(fx),x=e.x/l.unit,y=e.y/l.unit,s=l.stick;
 let t=p.touches.get(e.id);
 if(e.type==='down'){
  if(t)return;
  // The original map/character picker can use the very edges of the
  // movie. On tablets with on-screen controls, leave those menus tappable.
  if(onMovie(l,x,y)&&movieMenu(l,fx))return;
  const target=l.ice?iceTarget(l,p,x,y):null;
  if(l.ice&&!target)return;
  if(l.ice?target===l.sound:near(l.sound,x,y)<l.sound.r+8){
   fx.buzz?.(7);return 'sound'
  }
  if(l.ice?target===l.pause:p.host&&near(l.pause,x,y)<l.pause.r+8)t={kind:'pause',key:64};
  else if(l.ice?target===s:x<l.zone.end&&y>l.zone.joyTop){
   for(const held of p.touches.values())if(held.kind==='joy')return l.ice&&x>=l.side&&x<=l.edge?'defer':undefined;
   t={kind:'joy',key:0};
   if(!l.ice){
    t.stage=l.tablet?onMovie(l,x,y):x>=l.side;
    p.floating={x,y,r:s.r}
   }
  }else if(l.ice||faceAt(l,x,y,x<l.edge?0:21))t={kind:'face',key:0};
  else return;
  p.touches.set(e.id,t)
 }
 if(!t)return;
 if(e.type==='cancel'||e.type==='up'){
  p.touches.delete(e.id);
  if(t.kind==='joy'){
   p.dx=p.dy=0;p.floating=null;
   if(t.stage&&!t.moved&&e.type==='up')return 'tap'
  }
 }else if(t.kind==='joy'){
  const origin=p.floating||s;
  // One contact owns a single immutable point, even at the edge of
  // the display. Only the thumb cap is limited to its travel radius.
  const radius=l.ice?Math.min(s.r,151):67;
  const dx=(x-origin.x)/radius,dy=(y-origin.y)/radius;
  // Use the old fixed dead zone for a prompt start. The cap follows
  // a much longer stroke, independent of the direction threshold.
  const m=Math.max(s.r*.75/radius,Math.hypot(dx,dy));
  t.key=direction(l.ice,dx,dy,t.key);
  if(t.key)t.moved=true;
  p.dx=t.key?dx/m:0;p.dy=t.key?dy/m:0;
  if(e.type==='down'&&t.stage)return 'defer'
 }else if(t.kind==='face'){
  const key=faceAt(l,x,y,26);
  if(!l.ice&&key===48&&fx.mem.statue)t.rescue=true;
  // Keep the release paired with the original face, even if its label
  // returns to 必杀 while this finger is still touching the screen.
  t.key=t.rescue?(key===48?128:0):key
 }
 let mask=0;
 for(const held of p.touches.values())mask|=held.key;
 if(mask===p.mask){
  // An idle stick or a second finger over a held button must not also
  // click the underlying movie when the player moved it onto the stage.
  if(e.type==='down'&&x>=l.side&&x<=l.edge)return 'defer';
  return
 }
 const rising=mask&~p.mask;
 if(rising&112)fx.buzz?.(t.key===48?21:10);
 else if((rising&15)&&!(p.mask&15))fx.buzz?.(5);
 p.mask=mask;
 return mask
}

function ramp(c,y,h,...colors){
 const g=c.createLinearGradient(0,y,0,y+h);
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g
}
function fill(c,f,b,line=1){
 if(f){c.fillStyle=f;c.fill()}
 if(b){c.strokeStyle=b;c.lineWidth=line;c.stroke()}
}
function disc(c,x,y,r,f,b,line){
 c.beginPath();c.arc(x,y,r,0,TAU);fill(c,f,b,line)
}
function shape(c,a,f,b,line){
 c.beginPath();c.moveTo(a[0],a[1]);
 for(let i=2;i<a.length;i+=2)c.lineTo(a[i],a[i+1]);
 c.closePath();fill(c,f,b,line)
}
function path(c,d,f,b,line=1){
 const a=new Path2D(d);
 if(f){c.fillStyle=f;c.fill(a)}
 if(b){c.strokeStyle=b;c.lineWidth=line;c.stroke(a)}
}
function label(c,str,x,y,n,fg,w,stroke=null){
 c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle';
 c.font='bold '+n+'px "Noto Sans CJK SC","Microsoft YaHei",sans-serif';
 if(stroke){c.strokeStyle=stroke;c.lineWidth=3;c.lineJoin='round';c.strokeText(str,x,y,w)}
 c.fillText(str,x,y,w)
}
function rect(c,x,y,w,h,f){c.fillStyle=f;c.fillRect(x,y,w,h)}
function glow(c,x,y,r,col){
 const g=c.createRadialGradient(x,y,0,x,y,r);
 g.addColorStop(0,col);g.addColorStop(1,'#00000000');
 rect(c,x-r,y-r,r*2,r*2,g)
}
function gold(c,y,r){
 return ramp(c,y-r,r*2,'#ffedaf','#c1843e','#f6c474','#8e4727','#f7c779')
}
function leaf(c,x,y,t,s,f){
 c.save();c.translate(x,y);c.rotate(t);c.scale(s,s);
 path(c,'M0 0 Q-2 -11 -19 -15 Q-15 -1 0 0',f);
 path(c,'M-1 -1 Q-7 -5 -14 -12',null,'#884716',.9);c.restore()
}
function spartan(c){
 c.save();c.lineJoin='round';
 for(const d of [-1,1]){
  c.save();c.scale(d,1);
  path(c,'M0 40Q-51 45 -66 -14',null,'#d79842',2.5);
  for(let i=0;i<6;i++){
   const a=i*.229+.09,x=-68*Math.sin(a),y=-27+67*Math.cos(a);
   leaf(c,x,y,a-.34,1,'#f8c675');
   leaf(c,x,y,a-1.31,.76,'#ba7737')
  }
  c.restore()
 }
 path(c,'M-31 -17Q-40 -38 -50 -33Q-25 -67 18 -48L43 -28L28 -14Q9 -36 -31 -17',ramp(c,-52,43,'#ff9672','#d94532','#882429'),'#26131a',2);
 for(let i=0;i<5;i++){
  c.save();c.translate(-9,-17);c.rotate(i*.36-.72);
  shape(c,[0,-37,4,-37,2,-11],'#8d2527');c.restore()
 }
 path(c,'M-31 -4Q-22 -40 3 -35Q33 -32 30 -5L28 2L23 3L28 29L13 35L6 10L19 4L20 -2L6 3L2 22L-4 22L-6 3L-20 -3L-19 4L-6 10L-13 35L-29 27L-23 1L-31 1Z',gold(c,0,40),'#2d1711',3);
 path(c,'M0 -34Q-2 -24 0 17L-6 1L-26 -8L-5 -4Z','#ffeba4');
 path(c,'M-26 -11Q-21 -23 -10 -27M-26 -8L-8 -3M10 -4L22 -8',null,'#fff2b2',2);
 c.restore()
}
function greek(c,w,right){
 rect(c,0,0,w,720,ramp(c,0,720,'#25191c','#59301f','#a95226','#693526','#22151b'));
 glow(c,w*.58,340,268,'#ffa9427a');
 const cx=w*.52;
 disc(c,cx,342,Math.min(w*.31,85),'#ffc46e66');
 for(let n=0;n<3;n++){
  const y=[379,398,485][n],a=[0,760,0,y];
  for(let x=0;x<w+24;x+=21)a.push(x,y+Math.sin(x/51+n*4)*37+Math.cos(x*20)*18);
  a.push(w,760);shape(c,a,['#612a27a1','#442023b6','#200f13a8'][n])
 }
 // Temples, broken column drums and distant birds.
 const X=right?w*.8:w*.14;
 c.save();c.translate(X,303);c.scale(right ? .74 : .91,right ? .74 : .91);
 const stone='#4d2320b0';
 shape(c,[-85,0,0,-39,85,0],stone);
 rect(c,-78,0,156,10,stone);
 for(let i=-3;i<=3;i++){
  rect(c,i*21-5,10,11,102,stone);rect(c,i*21-8,10,17,8,stone);
  rect(c,i*21-9,100,18,12,stone)
 }
 rect(c,-82,112,164,7,stone);rect(c,-87,119,174,7,stone);c.restore();
 for(let n=0;n<4;n++){
  c.save();c.translate(w*.42+Math.sin(n*12)*w*.4,265+Math.sin(n*8)*30);
  const k=.35+n*.2;c.scale(k,k);
  path(c,'M-14 -4 Q-5 -6 0 0 Q6 -9 16 -6 Q3 -2 0 4 Q-6 -2 -14 -4','#5b3026ba');c.restore()
 }
 for(let k=0;k<w*6;k++){
  const x=((k*271301)%1999)/2000*w,y=(k*55163)%720;
  rect(c,x,y,1+k%6,1,k%2?'#ffde8b15':'#0000001c')
 }
 const edge=right?5:w-6;
 rect(c,edge-5,0,10,720,'#291011');rect(c,edge-3,0,5,720,gold(c,360,362));
 rect(c,edge+(right?5:-6),0,1.5,720,'#be8550');
 for(const y of [28,344,690]){
  shape(c,[edge,y-15,edge+5,y,edge,y+15,edge-5,y],gold(c,y,15),'#4c200e',2)
 }
 rect(c,0,680,w,40,'#271414');
 for(let x=right?6:0;x<w-30;x+=32){
  c.save();c.translate(x,692);
  path(c,'M0 16V0H24V12H9V6H16M32 0V20H0',null,'#a15a31',3.5);
  c.restore()
 }
 rect(c,0,680,w,2,'#e7ab5e');rect(c,0,684,w,1,'#c68039')
}
function oct(c,x,y,w,h,s,f,b,line=2){
 shape(c,[x+s,y,x+w-s,y,x+w,y+s,x+w,y+h-s,x+w-s,y+h,x+s,y+h,x,y+h-s,x,y+s],f,b,line)
}
function crystal(c,x,y,r,f,h){
 c.save();c.translate(x,y);c.scale(r/42,r/42);
 for(let j=0;j<6;j++){
  c.rotate(TAU/6);rect(c,-3,0,6,41,f);
  shape(c,[-2,27,-14,16,-14,24,-2,35,2,35,14,24,14,16,2,27],f)
 }
 shape(c,[-9,-5,0,-11,9,-5,9,5,0,11,-9,5],h);c.restore()
}
function snow(c,w,right){
 rect(c,0,0,w,720,ramp(c,0,720,'#152654','#27568e','#4cb6d7','#2486ba','#1a5089'));
 const edge=right?0:w-10;
 for(let k=0;k<120;k++){
  const x=(3693*k%997)/997*w,y=(919*k%313)/313*530;
  rect(c,x,y,k%7===0?7:3,k%7===0?7:3,'#b0efff44')
 }
 for(let n=0;n<10;n++)crystal(c,(n*317%701)/701*w,(n*991%1473)/1473*590,10+n*2,'#d0fbff27','#fcffff22');
 for(let n=0;n<2;n++){
  const h=520+n*96;
  for(let x=0;x<w;x+=9){
   const y=Math.round((h+Math.sin(x/70+2*n)*62+Math.sin(x/31)*27)/9)*9;
   rect(c,x,y,9,720-y,n?'#225590':'#398db8');
   rect(c,x,y,9,23,n?'#73c9e6':'#87dceb');
   rect(c,x,y,9,9,n?'#c8f5ff':'#b0f9ff')
  }
 }
 for(let i=0;i<4;i++){
  c.save();c.translate(w*((i*11%17)/17),620+Math.sin(i*23)*24);
  const s=(4+i)*.5;c.scale(s,s);c.rotate(i%2?.33:-.21);
  const f=['#ff967c','#ef6286','#38dacf','#9367e7'][i];
  rect(c,-5,-22,10,46,'#152955');rect(c,-4,-21,8,46,f);
  for(let i=0;i<4;i++)shape(c,[-4,i*9-19,4,i*9-16,4,i*9-12,-4,i*9-15],'#fef6e4');
  rect(c,-2,-21,5,2,'white');rect(c,-4,-20,1,38,'#fffd');
  c.restore()
 }
 rect(c,0,666,w,54,'#123461');rect(c,0,669,w,51,'#398ab4');
 for(let x=0;x<w;x+=16){
  const y=660+Math.sin(x*33)*5;
  rect(c,x,y,16,7+(x*13%31),'#86eaff');
  rect(c,x,y-2,16,11,'#ffffff');rect(c,x,y+9,16,8,'#b6f6ff')
 }
 rect(c,edge,0,10,720,'#13244a');rect(c,edge+3,0,4,720,'#79daf5');rect(c,edge+(right?8:-2),0,3,720,'#bff8fe');
 for(let y=13;y<720;y+=62)rect(c,edge+3,y,4,19,'#ecffff')
}
function gelato(c,x,y,guest){
 c.save();c.translate(x,y);
 for(const d of [-1,1]){
  c.save();c.scale(d,1);c.translate(69,1);
  crystal(c,0,0,21,'#82e7ff','#fbffef');
  rect(c,17,-29,6,15,'#9becf6');rect(c,12,-24,16,5,'#fffbe3');c.restore()
 }
 const lines=['       xx       ','      xwwx      ','     xwwlcx     ','    xxwwllcx    ','   xwwwllllcx   ','  xwwllxxxcccx  ','  xwwllwaaccxx  ',' xwwllllllllccx ',' xwlllllllllccx ','xwwlxxllllxxlccx','xwllxxllllxxlccx','xlllaalxxlaalccx','xlccllllllllcccx',' xcclccclccccc x','  xxxxccccxxxx  ','      xxxx      '];
 const map={x:'#112147',w:'#fffef2',l:guest?'#ffafcc':'#ffdf92',c:guest?'#f2558a':'#ff9e48',a:'#fa5683'};
 lines.forEach((line,i)=>{for(let j=0;j<16;j++)if(map[line[j]])rect(c,(j-8)*6,(i-8)*6,6,6,map[line[j]])});
 c.restore()
}
function emblem(c,l,host){
 c.save();c.translate(l.cx,l.top+(l.broad?163:170)*l.v);const z=Math.min(1.2*l.v,l.a/199);c.scale(z,z);
 if(l.ice)gelato(c,0,0,!host);else spartan(c);
 c.restore()
}
function body(c,l,host){
 const {L,edge,side,ice}=l;
 for(const right of [false,true]){
  c.save();c.translate(right?edge:0,0);
  c.beginPath();c.rect(0,0,side,720);c.clip();
  if(ice)snow(c,side,right);else greek(c,side,right);
  c.restore()
 }
 emblem(c,l,host);
 if(ice){
  c.save();c.translate(l.rx,l.top+204*l.v);
  const s=Math.min(l.v,l.b/260);c.scale(s,s);
  for(const d of [-1,1]){
   c.save();c.scale(d,1);c.translate(46,-7);c.rotate(.39);
   rect(c,-5,12,10,58,'#113051');rect(c,-3,12,6,56,'#ffaa63');
   oct(c,-28,-49,56,93,10,'#101f51');
   oct(c,-23,-44,46,82,8,d===1?'#fd647b':'#ffb636');
   rect(c,-21,-39,41,11,d===1?'#ff9298':'#ffdb73');
   rect(c,-17,-32,6,55,'#fff8ec');rect(c,12,-24,6,54,'#280e4633');
   for(let n=0;n<6;n++)rect(c,(n*29%20)-7,8*n-26,5,6,n%2?'#fff':'#344884');c.restore()
  }
  crystal(c,0,34,34,'#efffff','#67eafe');c.restore()
 }
}
// Only the two margins are stored. The movie, stick, buttons and latency
// badge change independently and never invalidate these textures.
function bezel(c,l,p,fx,info){
 const {side,edge}=l,host=p.host;
 let a=p.art;
 if(!a||a.fitKey!==l.fitKey||a.host!==host||a.ice!==l.ice){
  const el=globalThis.document?.createElement?.('canvas');
  if(!el){body(c,l,host);status(c,l,p,fx,info);return}
  const w=Math.ceil(side);
  el.width=w*2;el.height=720;
  const g=el.getContext('2d');
  g.lineJoin='round';
  body(g,{...l,edge:w,rx:l.rx-edge+w},host);
  const badge=document.createElement('canvas');
  badge.width=218;badge.height=116;
  a=p.art={el,badge,fitKey:l.fitKey,host,w,ice:l.ice}
 }
 c.drawImage(a.el,0,0,side,720,0,0,side,720);
 c.drawImage(a.el,a.w,0,side,720,edge,0,side,720);
 const x=l.cx-109,y=l.top+l.v*(l.broad?255:240)-32;
 const ping=fx.solo?0:Math.round(info.latency||0);
 const compact=l.stick.y-l.stick.r<y+108;
 if(a.ping!==ping||a.solo!==fx.solo||a.compact!==compact){
  const g=a.badge.getContext('2d');
  g.clearRect(0,0,a.badge.width,a.badge.height);
  g.save();g.translate(-x,-y);g.lineJoin='round';
  status(g,l,p,fx,info);g.restore();
  a.ping=ping;a.solo=fx.solo;a.compact=compact
 }
 c.drawImage(a.badge,x,y)
}
function status(c,l,p,fx,info){
 const {cx,ice,broad}=l,host=p.host,x=cx,y=l.top+l.v*(broad?255:240);
 const z=clamp(l.a-26,62,204),color=ice?'#ddffff':'#ffdf8a',dark=ice?'#0c2352':'#27111b';
 const compact=!fx.solo&&z>=92&&l.stick.y-l.stick.r<y+76;
 const title=fx.solo?'单人 · 一号':host?'房主 · 一号':'搭档 · 二号';
 oct(c,x-z/2,y-24,z,48,ice?8:20,dark,ice?'#9debff':'#c5884d',2);
 if(compact){
  const n=Math.round(info.latency||0);
  label(c,host?'一号':'二号',x-z*.239,y,24,color,z*.39);
  label(c,n>0?Math.min(n,999)+' ms':'联机',x+z*.19,y+1,22,n<86?'#91f7bd':n<160?'#ffdc6e':'#ff948c',z*.47);
  return
 }
 label(c,z<92?(host?'一号':'二号'):title,x,y,26,color,z-14);
 if(!fx.solo&&z>=92){
  const n=Math.round(info.latency||0),col=n<=85?'#91f7bd':n<160?'#ffdc6e':'#ff948c';
  const baseline=y+Math.min(45,l.v*48);
  const a=n>99?52:42;
  for(let k=0;k<3;k++)rect(c,x-a+8*k,baseline+7-5*k,5,6+5*k,col);
  label(c,n>0?Math.min(n,999)+' ms':'联机',x+13,baseline+5,21,'#fff8ed',z-39,dark)
 }
}
function utility(c,b,ice,sound,active){
 c.save();c.translate(b.x,b.y);
 disc(c,0,0,b.r,active&&!sound?'#f8d17a':ice?'#132c57':'#28181c',ice?'#8ddfff':'#d59450',2.5);
 c.scale(b.r/35,b.r/35);
 const f=active&&!sound?'#351521':ice?'#dcf9ff':'#ffe5a6';
 if(sound){
  path(c,'M-12 13V-12L14 -18V4H9V-9L-7 -5V13Z',f);
  disc(c,6,6,8,f);disc(c,-15,13,8,f);
  if(active)path(c,'M-22 -21L21 22',null,'#ff5d70',6)
 }else{
  rect(c,-11,-13,8,26,f);rect(c,3,-13,8,26,f)
 }
 c.restore()
}
function compact(c,l,p,editing){
 for(const b of [l.sound,l.pause]){
  const sound=b===l.sound;
  if(!sound&&!p.host&&!editing)continue;
  const active=sound?!p.sound:!!(p.mask&64);
  const key=sound?'music':'pause';
  c.globalAlpha=!editing&&b.x+b.r>l.side&&b.x-b.r<l.edge ? .76:1;
  let icon=p[key];
  if(!icon||icon.r!==b.r||icon.ice!==l.ice){
   icon=p[key]={r:b.r,ice:l.ice,size:Math.ceil(b.r+4)}
  }
  if(!icon[active]&&globalThis.document?.createElement){
   const img=document.createElement('canvas'),size=icon.size;
   img.width=img.height=size*2;
   utility(img.getContext('2d'),{x:size,y:size,r:b.r},l.ice,sound,active);
   icon[active]=img
  }
  if(icon[active])c.drawImage(icon[active],b.x-icon.size,b.y-icon.size);
  else utility(c,b,l.ice,sound,active)
 }
}
function rivet(c,x,y){
 disc(c,x,y,5,'#5b3424','#eaba68');disc(c,x-.5,y-1,3,'#fac778');
 path(c,'M'+(x-2)+' '+(y+1)+'l4 -3',null,'#81452e',1.3)
}
// Two fine contrasting strokes keep the cue legible over both snow and
// shadows. Neither the stationary ring nor the travelling cap has a fill.
function outline(c,ink,width){
 c.lineWidth=width+2.8;c.strokeStyle='#090f22bc';c.stroke();
 c.lineWidth=width;c.strokeStyle=ink;c.stroke()
}
function chevrons(c,r,mask,ink,w){
 c.beginPath();
 for(let i=0;i<4;i++){
  if(!(mask&[1,8,2,4][i]))continue;
  c.save();c.rotate(i*TAU/4);
  c.moveTo(-r*.085,-r*.756);
  c.lineTo(0,-r*.834);
  c.lineTo(r*.085,-r*.756);
  c.restore()
 }
 outline(c,ink,w)
}
function ring(c,r,mask,ink,w){
 c.lineCap=c.lineJoin='round';
 c.beginPath();c.arc(0,0,r,0,TAU);outline(c,ink,w);
 chevrons(c,r,mask,ink,w+1)
}
export function drawStick(c,l,p,editing){
 const {x,y,r}=p.floating||l.stick;
 const ink=l.panel?.tint||(l.ice?'#c1f9ff':'#ffdb93');
 const dirs=l.panel?.id==='slime'?12:15;
 const w=clamp(r*.015,1.9,2.8),active=!!(p.floating||p.dx||p.dy);
 c.save();c.translate(x,y);c.lineCap=c.lineJoin='round';
 c.globalAlpha=editing ? .94 : active ? .74 : .52;
 // The base moves with the first contact only. Cap motion does not
 // rasterize another large canvas, even when the direction changes.
 if(globalThis.document?.createElement){
  let base=p.ring;
  if(!base||base.r!==r||base.ink!==ink||base.dirs!==dirs){
   const img=base?.img||document.createElement('canvas'),size=Math.ceil(r+6);
   img.width=img.height=size*2;
   const g=img.getContext('2d');
   g.translate(size,size);ring(g,r,dirs,ink,w);
   base=p.ring={img,size,r,ink,dirs}
  }
  c.drawImage(base.img,-base.size,-base.size)
 }else ring(c,r,dirs,ink,w);
 // Papa's jump and duck buttons share direction bits with the ladder.
 // A simultaneous button press must not light an extra stick arrow.
 const held=(p.dx<0?4:p.dx>0?8:0)|(p.dy<0?1:p.dy>0?2:0);
 const selected=held&p.mask&dirs;
 if(selected){
  c.globalAlpha=.98;chevrons(c,r,selected,'#fff',w+1.8)
 }
 c.globalAlpha=editing||active ? .94 : .72;
 const travel=r*(l.panel ? .7 : 90/130),cap=r*(l.panel ? .32 : 39.2/130);
 c.beginPath();c.arc((p.dx||0)*travel,(p.dy||0)*travel,cap,0,TAU);
 outline(c,active?'#fff':ink,w+1);
 c.restore()
}
function insignia(c,key){
 if(key===16){
  for(const d of [-1,1]){
   c.save();c.scale(d,1);c.rotate(.8);
   path(c,'M-7 37V-40L0 -53L7 -40V37Z','#fffde5','#66201c',3);
   path(c,'M0 -48V24H6V-39Z','#aabac6');
   rect(c,-5,26,10,24,'#543828');
   path(c,'M-19 29L-14 20L0 24L14 20L19 29L0 32Z','#ffc657','#421b1a',2);
   disc(c,0,47,5,'#ffde74','#421b1a',2);c.restore()
  }
 }else if(key===32){
  for(const h of [6,-22]){
   shape(c,[-32,h+12,0,h-15,32,h+12,32,h+28,0,h+5,-32,h+28],h===6?'#91e1ff':'#ffffe3','#052c4b',2)
  }
 }else path(c,'M12 -45L-32 9L-6 7L-15 46L31 -10L5 -8L17 -45Z','#fffe99','#75372d',3)
}
function bronze(c,a,mask,mode){
 const rescue=a.k===48&&mode;
 const down=rescue?!!(mask&128):(mask&a.k)===a.k;
 c.save();c.translate(a.x,a.y);
 const scale=a.r/100;c.scale(scale,scale);
 const colors=a.k===16?['#ffc477','#de3c23','#8e1d1a','#621520']:a.k===32?['#86f6ff','#279bac','#136078','#112a4d']:['#e5afff','#9f56ab','#67216b','#43183c'];
 const dark='#251013';
 disc(c,0,6,100,dark,'#210f1666',8);
 disc(c,0,0,99,gold(c,0,100),dark,4);
 disc(c,0,0,88,'#411f19',dark,2.2);
 for(let i=0;i<4;i++){
  c.save();c.rotate((i+.5)*TAU/4);rivet(c,0,-93);c.restore()
 }
 c.translate(0,down?3:-3);
 const r=down?78:81;
 disc(c,0,0,r,down?'#ffe365':ramp(c,-r,r*2,...colors),'#26131a',3);
 disc(c,0,0,r-7,null,down?'#ffaa28':'#ffefb364',2.2);
 path(c,'M-54 -46Q-15 -89 44 -54Q-17 -77 -54 -46','#fff2bdc2');
 if(rescue){
  label(c,'长按',0,-27,32,'#fff6cb',113,dark);
  label(c,'挣脱',0,24,47,'#fffbee',131,dark);
  c.restore();return
 }
 c.save();c.translate(0,-21);c.scale(.99,.88);insignia(c,a.k);c.restore();
 label(c,a.k===16?'攻击':a.k===32?'跳跃':'必杀',0,38,a.k===16?30:34,down?'#581c0e':'#fffbde',128,down?null:dark);
 c.restore()
}
function iceKey(c,a,mask,mode){
 const pressed=mask&16;
 c.save();c.translate(a.x,a.y);c.scale(a.r/132,a.r/132);
 oct(c,-124,-108,248,244,43,'#092553','#091637',4);
 oct(c,-125,-121,250,246,40,ramp(c,-121,246,'#ffffff','#baf8ff','#37c6dc','#8bf0fc'),'#12214d',5);
 oct(c,-114,-110,228,225,37,'#2f6188','#0c2852',4);
 c.translate(0,pressed?7:-4);
 oct(c,-107,-104,214,209,34,pressed?'#ffbe3e':ramp(c,-104,209,'#ffafab','#f74577','#bc2566'),'#54234f',4);
 rect(c,-74,-100,148,7,'#fff2ddac');rect(c,-94,-76,7,36,'#fff8daa0');
 if(mode){
  const next=['complete','1p_win','2p_win','draw'].includes(mode);
  const text=mode==='guest'?'等房主确认':mode==='failed'?'重试':next?'下一关':'继续';
  path(c,'M-41 -26L-14 0L39 -59',null,'#84243f',25);
  path(c,'M-41 -30L-14 -4L39 -63',null,'#fff7c8',17);
  label(c,text,0,42,46,'#fffbee',174,'#83234e');c.restore();return
 }
 c.translate(0,-24);const dark='#151e47';
 path(c,'M-54 -36L0 -60L54 -36V34L0 57L-54 34Z','#1b8ce3',dark,6);
 shape(c,[-50,-33,0,-53,50,-33,0,-12],'#dffffa');
 shape(c,[-50,-27,-4,-7,-4,49,-50,30],'#63eaff');
 shape(c,[4,-7,50,-27,50,31,4,49],'#21c1fa');
 path(c,'M14 -50L-17 -17L3 -19L-8 4L10 0L-4 35L25 -9L9 -8L22 -29L5 -27Z',dark);
 rect(c,-43,-18,6,23,'#faffee');rect(c,-35,-16,7,7,'#ffffee');
 for(const x of [-66,64]){
  const y=x>0?17:-42;
  rect(c,x-13,y,28,7,'#ffffca');rect(c,x-2,y-10,7,28,'#ffffca')
 }
 label(c,'造冰 · 破冰',0,82,29,'#fffbee',157,'#83234e');c.restore()
}
// Narrower screens leave space above and below the undistorted 550 × 400
// movie. Bake the two strips once, outside the SWF and its input rectangle.
function templeTrim(c,l,p){
 const h=l.y/l.unit,w=l.edge-l.side;
 if(l.ice||h<15||!globalThis.document?.createElement)return;
 const W=Math.ceil(w),H=Math.ceil(h);
 let art=p.trim;
 if(!art||art.width!==W||art.height!==H*2){
  art=p.trim=document.createElement('canvas');
  art.width=W;art.height=H*2;
  const g=art.getContext('2d');
  for(const bottom of [false,true]){
   g.save();
   if(bottom){g.translate(0,H*2);g.scale(1,-1)}
   g.beginPath();g.rect(0,0,W,H);g.clip();
   rect(g,0,0,W,H,ramp(g,0,H,'#23141c','#442025','#28151a'));
   glow(g,W/2,H*.62,Math.min(180,W*.29),'#fb883741');
   for(let k=0;k<W*H/130;k++){
    rect(g,k*173%W,k*311%H,1+k%5,.85,k%2?'#ffde8b13':'#0000001d')
   }
   // A continuous key runs along the outer edge, aligned with the bronze
   // trim of each side panel. The central crest stays clear of the stage.
   const band=Math.min(30,H*.46),n=Math.round(W/32),s=W/(n*32);
   rect(g,0,0,W,band,'#241117');
   rect(g,0,band,W,1,'#b87139');
   g.save();g.translate(0,band*.16);g.scale(s,band/30);
   for(let j=0;j<n;j++){
    path(g,'M0 16V0H24V12H9V6H16M32 0V20H0',null,'#94532d',3.4);
    g.translate(32,0)
   }
   g.restore();
   rect(g,0,H-5,W,5,gold(g,H-2,3));
   rect(g,0,H-6,W,1,'#301613');
   if(H>38){
    const y=(H+band-5)/2,r=Math.min(19,(H-band-5)*.38);
    g.translate(W/2,y);
    for(const sign of [-1,1]){
     g.save();g.scale(sign,1);
     const start=4.5*r;
     shape(g,[start,0,start+22,-1,W/2-8,0,start+22,1],'#aa6838');
     g.scale(r/18,r/18);
     path(g,'M21 5Q47 11 76 -6',null,'#ca8140',1.3);
     for(let j=0;j<4;j++){
      const x=27+11*j,t=6-j*j*.67;
      leaf(g,x,t,1.83-j*.13,.55,'#d28c48');
      leaf(g,x+4,t+1,2.96-j*.12,.46,'#ad613b')
     }
     g.restore()
    }
    disc(g,0,0,r,'#2e1516','#c98946',1.7);
    for(let k=0;k<12;k++){
     g.rotate(TAU/12);
     shape(g,[-r*.13,-r*.31,0,-r*(k%2?.68:.88),r*.13,-r*.31],'#e5a95f')
    }
    disc(g,0,0,r*.27,gold(g,0,r*.27))
   }
   g.restore()
  }
 }
 c.drawImage(art,0,0,W,H,l.side,0,w,h);
 c.drawImage(art,0,H,W,H,l.side,720-h,w,h)
}

function onMovie(l,x,y){
 return x>=l.side&&x<=l.edge&&y*l.unit>=l.y&&y*l.unit<=l.y+l.h
}
function movieMenu(l,fx){
 return l.tablet&&['bladeTitle','pause','map','lick','iceTitle','iceCount','flavour','levels'].includes(fx.mem.menu)
}
function tabletArt(c,l,p,fx,info){
 const s=l.scale;
 // One small decorative plate at most, rebuilt only on a geometry change.
 if(p.deck?.layout!==l&&globalThis.document?.createElement){
  const img=document.createElement('canvas');
  img.width=Math.ceil(l.L);img.height=720;
  const g=img.getContext('2d');
  (l.ice?snow:greek)(g,l.L+12,false);
  rect(g,0,0,l.L,720,'#0907173b');
  rect(g,l.side-3,l.y/l.unit-3,l.w/l.unit+6,l.h/l.unit+6,l.ice?'#9debff':'#d69a4e');
  rect(g,l.side,l.y/l.unit,l.w/l.unit,l.h/l.unit,'#101724');
  const head=l.y/l.unit-l.top;
  if(head>67*s){
   g.save();g.translate(l.L/2,l.top+head/2);
   const z=Math.min(.84*s,head/140);
   g.scale(z,z);
   if(l.ice)gelato(g,0,0,!p.host);else spartan(g);
   g.restore()
  }
  p.deck={layout:l,img}
 }
 if(p.deck)c.drawImage(p.deck.img,0,0);
 else rect(c,0,0,l.L,720,l.ice?'#0d1d3c':'#1c1219');
 if(!l.dock&&!l.wings)return;
 const x=l.dock?(l.side+l.edge)/2:l.side*.5+l.safe.left*.5;
 const y=l.dock?l.deckFloor-48*s:l.top+243*s;
 const ping=Math.min(999,Math.round(info.latency||0));
 const text=fx.solo?'单人 · 一号':(info.host?'一号':'二号')+(ping?' · '+ping+' ms':' · 联机');
 if([l.stick,...l.action,l.sound,l.pause].some(b=>
   Math.abs(x-b.x)<b.r+63*s&&Math.abs(y-b.y)<b.r+13*s))return;
 c.save();c.translate(x,y);c.scale(s,s);
 label(c,text,0,0,20,l.ice?'#ddffff':'#ffdf8a',l.dock?190:113,'#131224');
 c.restore()
}
export function paint(c,id,fx,l,info){
 const p=state(fx);p.host=!!(info.host||fx.solo);
 if(l.panel)return l.panel.paint(c,l,p,info,fx);
 p.sound=info.sound;
 c.save();c.scale(l.unit,l.unit);c.lineJoin='round';
 if(l.tablet){tabletArt(c,l,p,fx,info);c.restore();return}
 rect(c,0,0,l.L,720,l.ice?'#0d1d3c':'#1c1219');
 templeTrim(c,l,p);
 bezel(c,l,p,fx,info);
 c.restore()
}

// Draw movable controls last so the SWF cannot cover a repositioned
// button. The surface sent over the network never includes either local HUD.
export function overprint(c,l,fx,editing=false){
 if(l.panel)return l.panel.controls(c,l,state(fx),fx,editing);
 const p=state(fx);c.save();c.scale(l.unit,l.unit);c.lineJoin='round';
 if(!editing&&movieMenu(l,fx)&&!l.dock&&!l.wings){c.restore();return}
 drawStick(c,l,p,editing);
 // Cache the button artwork, independent of its center.
 const drawKey=l.ice?iceKey:bronze;
 p.icons??={};
 for(const a of l.action){
  const special=!editing&&!l.ice&&a.k===48&&!!fx.mem.statue;
  const mode=l.ice&&!editing?fx.mem.popup||'':special;
  const pressed=special?!!(p.mask&128):(p.mask&a.k)===a.k;
  let icon=p.icons[a.k];
  if(!icon||icon.r!==a.r||icon.mode!==mode){
   icon=p.icons[a.k]={r:a.r,mode,size:Math.ceil(a.r*1.16)}
  }
  if(!icon[pressed]&&globalThis.document?.createElement){
   const image=document.createElement('canvas'),size=icon.size;
   image.width=image.height=size*2;
   const g=image.getContext('2d');g.lineJoin='round';
   drawKey(g,{...a,x:size,y:size},p.mask,mode);
   icon[pressed]=image
  }
  c.globalAlpha=!editing&&a.x-a.r<l.edge&&a.x+a.r>l.side ? (pressed ? .86 : .74) : 1;
  if(icon[pressed])c.drawImage(icon[pressed],Math.round(a.x)-icon.size,Math.round(a.y)-icon.size);
  else drawKey(c,a,p.mask,mode)
 }
 compact(c,l,p,editing);
 c.restore()
}
