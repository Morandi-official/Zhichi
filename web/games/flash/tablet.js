// The movie canvas has already been scaled up for rendering. Never use its
// backing resolution to classify phones as tablets.
export function isTablet(){
 return !!(globalThis.document?.documentElement?.classList?.contains('tablet')||
   Math.min(globalThis.innerWidth||0,globalThis.innerHeight||0)>=600)
}

// Keep the original 720-high control space (also used by the editors).
// The SWF always gets the largest *uncropped* rectangle. On tall screens
// use the free space below it for the thumbs, not two wasted side gutters.
export function tabletDeck(W,H,safe,ratio,ice=false){
 const unit=H/720,L=W/unit;
 const inset=(key,max)=>Math.max(0,Math.min(max,(safe?.[key]||0)/unit));
 const left=inset('left',L*.16),right=inset('right',L*.16);
 const top=inset('top',110),bottom=inset('bottom',110);
 const span=L-left-right,room=720-top-bottom,s=Math.min(1,span/720);
 const w=Math.min(span,room*ratio),h=w/ratio;
 const side=(span-w)/2,x=left+side,space=room-h;
 const dock=space>=204*s;
 const y=top+(dock?(space-204*s)*.52:space*.5);
 const wings=side>=126*s;
 const floor=dock?y+h+(720-bottom-y-h+204*s)/2:720-bottom;
 const a=left+Math.max(0,Math.min(side*.5-103*s,74*s));
 const b=L-right-Math.max(0,Math.min(side*.5-68*s,105*s));
 const circle=(x,y,r,k)=>({x,y,r:r*s,k});
 const stick=circle(a+110*s,floor-110*s,94,0);
 const action=ice?[circle(b-76*s,floor-103*s,58,16)]:
  dock?[circle(b-70*s,floor-72*s,52,16),
        circle(b-181*s,floor-68*s,44,32),
        circle(b-130*s,floor-159*s,39,48)]:
    [circle(b-68*s,floor-79*s,52,16),
     circle(b-55*s,floor-188*s,43,32),
     circle(b-61*s,floor-289*s,38,48)];
 const middle=left+span*.5;
 const buttonY=dock?floor-119*s:top+176*s;
 const sound=circle(dock?middle-61*s:a+49*s,buttonY,31,'sound');
 const pause=circle(dock?middle+61*s:b-49*s,buttonY,31,64);
 const zone={left,right:L-right,top:top+116*s,bottom:720-bottom-6*s,
   start:left+span*.53,end:left+span*.47,joyTop:top+116*s};
 return {tablet:true,scale:s,unit,L,ice,x:x*unit,y:y*unit,w:w*unit,h:h*unit,
  left,side:x,edge:x+w,end:L-right,top,broad:true,cx:stick.x,rx:action[0].x,
  stick,action,pause,sound,zone,dock,wings,deckFloor:floor,safe:{left,right,top,bottom}}
}
