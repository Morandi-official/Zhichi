import {primaryRows,trackPitch} from './grains.js';

const clamp=v=>Math.min(1,Math.max(0,v));
const mix=(a,b,t)=>a+(b-a)*t;
// Keep the field, belt and hand in the same coordinate system on resize.
// A sparse tray uses the available depth instead of reserving five rows.
export function layout(H,g){
 const side=Math.min(528,Math.floor((H-280)*.448/8)*8);
 const y=Math.round(154+(H-1334)*.105);
 const track=y+side+119,rows=track+103,foot=H-143;
 const lines=Math.min(primaryRows,g.level.rows.length);
 const room=foot-rows-12;
 const rowHeight=Math.min(144,Math.floor(room/lines));
 const cell=Math.min(145,656/g.q.length);
 const size=Math.min(133,rowHeight*1.19,cell*1.01);
 const first=rows+size*.56;
 return {H,x:(750-side)*.5,y,side,rows,foot,track,cell,rowHeight,size,first,count:g.q.length}
}
export function onShelf(l,b,ready,tick){
 const {cell,rowHeight,size,first,count}=l;
 const offset=b.since==null?0:b.shift*(1-clamp((tick-b.since)/15))**2;
 const h=size*b.wide*(ready?1:.83);
 const x=375+cell*(b.col+b.wide*.5-count*.5);
 const y=first+rowHeight*(b.row+offset+(b.wide-1)*.5);
 return {x,y,w:h*.889,h}
}
export const pitch=702*trackPitch;
export const beltX=t=>24+702*t;
// Intercept the moving carrier. When the return seam passes during flight,
// approach from the left instead of interpolating across the whole screen.
export function arc(start,end,progress){
 const u=clamp(progress),arch=4*u*(1-u);
 const x=mix(start.x,end.x,u);
 const ground=mix(start.y,end.y,u*u);
 const height=Math.min(224,97+Math.abs(start.y-end.y)*.135);
 const y=mix(start.y,end.y,u)-height*arch;
 const size=u*(2-u);
 const squash=u>=1?Math.sin(Math.min(1,(progress-1)*2.9)*Math.PI*2)*Math.max(0,1-(progress-1)*2.9):0;
 const w=mix(start.w,end.w,size)*(1+.12*squash);
 const h=mix(start.h,end.h,size)*(1-.16*squash);
 return {x,y:y+(end.h-h)*.45*u,w,h,ground,arch,tilt:.35*arch,roll:.085*arch*Math.sign(end.x-start.x)}
}
export function flight(l,g,b,start){
 const {flightTicks}=g,t=g.pos(b),progress=b.age/flightTicks;
 if(progress>=1&&t===null)return null;
 const tx=t===null?0:t;
 const end={x:beltX(tx),y:l.track-23,w:b.wide===2?157:85,h:97};
 if(!start||progress>1.35)return {...end,ground:end.y,arch:0,tilt:0,roll:0};
 if(progress<1){
  const speed=g.pending.length?(g.space?1.7:2.7):3.2;
  const left=(flightTicks-b.age)/60*speed/1.62;
  const at=g.offset(b.slot,b.wide)+left;
  const target=at%g.tracks;
  end.x=Math.min(716,beltX(target*trackPitch))
 }
 return arc(onShelf(l,start,true,0),end,progress)
}

// Deform artwork around its anchor without changing the touch rectangle.
// Taps between display frames still get a compressed frame and a rebound.
export function pressAmount(button,now){
 if(!button)return 0;
 const dt=now-button.at;
 if(!button.up)return 1-(1-clamp(dt/86))**3;
 if(dt>=300)return 0;
 return Math.exp(-dt/94)*Math.cos(dt*.034)*(1-clamp((dt-192)/108))
}
export function softPress(c,button,now,id,x,y,draw){
 const amount=button?.id===id?pressAmount(button,now):0;
 if(!amount){draw();return}
 c.save();c.translate(x,y+amount*3);
 c.scale(1-amount*.069,1-amount*.133);c.translate(-x,-y);
 draw();c.restore()
}
