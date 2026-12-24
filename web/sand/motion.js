import {primaryRows,trackPitch,trackTravel} from './grains.js';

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
export const gate=90;
// Solve for the parabola that just clears the belt. A deep shelf or giant
// must not push the apex into the painting. Keep a fixed toe on touchdown.
export function arc(start,end,progress,rise=21){
 const u=clamp(progress),arch=4*u*(1-u);
 const x=mix(start.x,end.x,u);
 const ground=mix(start.y,end.y,u);
 const height=(Math.sqrt(rise)+Math.sqrt(rise+Math.abs(start.y-end.y)))**2/4;
 const y=ground-height*arch;
 const size=1-(1-u)**3;
 const squash=u>=1?Math.sin(Math.min(1,(progress-1)*2.9)*Math.PI*2)*Math.max(0,1-(progress-1)*2.9):0;
 const w=mix(start.w,end.w,size)*(1+.12*squash);
 const h=mix(start.h,end.h,size)*(1-.16*squash);
 const roll=(end.w>130 ? .055 : .085)*arch*Math.sign(end.x-start.x);
 return {x,y:y+(u===1?(end.h-h)*.5:0),w,h,ground,arch,tilt:.35*arch,roll}
}
// Choose the entry/exit side once at pickup, then track the actual carrier
// on that unwrapped path. The nominal speed only leads the throw; a change
// in occupancy, e.g. the last bucket, must never flip it across the seam.
function approach(g,b){
 // The occupancy-dependent speeds during a throw range from 1.7 to 3.2.
 const nominal=(1.7+3.2)/2;
 const lead=trackTravel(nominal,g.flightTicks);
 let branch=b.launch+lead;
 if(branch>=(g.tracks+1/trackPitch)*.5)branch-=g.tracks;
 let offset=g.carrier(b)+trackTravel(nominal,g.flightTicks-b.age);
 offset+=Math.round((branch-offset)/g.tracks)*g.tracks;
 return beltX(clamp(offset*trackPitch))
}
export function flight(l,g,b,start,age=b.age){
 const {flightTicks}=g,t=g.pos(b),progress=age/flightTicks;
 if(progress>=1&&t===null)return null;
 const x=progress<1?approach(g,b):beltX(t);
 const end={x,y:l.track-21,w:b.wide===2?157:85,h:97};
 if(!start||progress>1.35)return {...end,ground:end.y,arch:0,tilt:0,roll:0};
 return arc(onShelf(l,start,!start.row||start.tag===5,start.fired||0),end,progress)
}

// Mask the hidden return loop behind the two housings. Open the aperture
// above a rising bucket and tuck it under the gate as it approaches the belt.
export function gateBounds(a,progress){
 const u=clamp((progress-.7)*4);
 const edge=gate*u*u*(3-2*u);
 const left=Math.max(edge,a.x-a.w*.5),right=Math.min(750-edge,a.x+a.w*.5);
 // The 2-slot pail is wider than the covered section beyond the last
 // visible track. Diminish the hidden sliver before its carrier wraps.
 const fade=clamp((Math.min(a.x,750-a.x)-40)/31);
 return {left,right,edge,alpha:mix(1,fade,edge/gate)}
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
