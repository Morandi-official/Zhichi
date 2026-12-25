"use strict";
const $=s=>document.querySelector(s),TAU=Math.PI*2,{sin,cos,pow,sqrt,abs,min,max,exp}=Math;
function rng(s){return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}}
function clamp(x,a=0,b=1){return min(b,max(a,x))}
function mix(a,b,t){return a+(b-a)*t}
function S(a,b,x){let k=clamp((x-a)/(b-a));return k*k*(3-2*k)}
function C(name){return document.createElement(name)}
const names=['暖金雪夜','极光冰湖','月下花火'],seed=[198126,1973,142987],acc=['#ffd278','#8deaff','#ffbb93'],icy=['#ffe5af','#c7ffff','#ffdaf0'];
let v=+document.body.dataset.v,W,H,M,D,R,T,L,Y,clock=0,rot=0,zoom=0,way=0,prog=0,gal=0,N=0,Tilt,stretch,field=[],gems=[],baubles=[],flurries=[],meteors=[],nextComet=1.2,seeded=rng(191);
let stage=$('#shader');const world=$('#world'),back=$('#back'),space=$('#space'),front=$('#front'),ctx=front.getContext('2d'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
function surface(cv,w,h,d=1){
 cv.width=Math.round(w*d);cv.height=Math.round(h*d);
 let c=cv.getContext('2d');c.setTransform(cv.width/w,0,0,cv.height/h,0,0);return c
}
function halo(c,x,y,size,color,al=1,sq=1,tilt=0){
 c.save();c.translate(x,y);if(tilt)c.rotate(tilt);c.scale(1,sq);c.globalAlpha*=clamp(al);
 const g=c.createRadialGradient(0,0,0,0,0,size);
 g.addColorStop(0,color);g.addColorStop(.18,color+'a1');g.addColorStop(.55,color+'30');g.addColorStop(1,color+'00');
 c.fillStyle=g;c.fillRect(-size,-size,size*2,size*2);c.restore()
}
function dot(c,x,y,r,col){c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=col;c.fill()}
function glint(c,x,y,r,color,a=1,phi=0){
 if(!r||a<.01)return;
 c.save();c.globalAlpha*=clamp(a);c.translate(x,y);c.rotate(phi);
 c.beginPath();c.moveTo(0,-r);
 for(let k=0;k<4;k++){c.quadraticCurveTo(0,0,k%2?0:r*(1-k),k%2?(2-k)*r:0)}
 c.fillStyle=color;c.fill();
 dot(c,0,0,r*.17,'#fffef5');c.restore()
}
function background(c,w,h,k){
 c.fillStyle='#050919';c.fillRect(0,0,w,h);scenery(c,w,h,k)
}
function flags(){
 let r=rng(99171);flurries=[];field=[];
 for(let i=0;i<118;i++)field.push({x:r(),y:r(),d:r(),size:.45+r()**5,phase:r()*TAU});
 for(let i=0;i<90;i++)flurries.push({x:r(),y:r(),d:r(),phase:r()*TAU});
}
let pile=[],groups=[],galColors=null;
const rgb=hex=>[parseInt(hex.slice(0,2),16)/255,parseInt(hex.slice(2,4),16)/255,parseInt(hex.slice(4,6),16)/255];
function build(){
 // Seeded 3D point pairs. The first model turns around its vertical axis.
 // The second rotates in its own inclined galactic plane.
 const r=rng(seed[v]+9),pick=a=>a[r()*a.length|0],bump=()=>r()+r()+r()-1.5;
 pile=[];gems=[];baubles=[];
 const gold=['fdba51','ffedac','ffca62','ff9c30','fff9cc'], frost=['64eac7','96ffe4','78e9ff','75b4f3','e5eaff'],petal=['ffbe9c','f86776','ffb597','ffdbc2','ef7792'],wire=[gold,frost,petal][v];
 const green=['1b6c4c','228659','4eb070','56bb8c','408264','1c7371','169379','99b762'];
 const galPal=[['798eff','7fb0ff','fff2d9','ffd687','a9ccff','e4d1ff'],['56bcff','68ffe8','9cb5ff','938aff','bcfaff','afefff'],['ffbf8c','ff9587','ffa780','c6adff','f7c2fc','ffdaae']][v];
 const sampled={};function color(k){return sampled[k]||(sampled[k]=rgb(k))}
 function push(x,y,z,col,size,lum,tag=0){
  let u=r(),dist=pow(r(),.581),a=floorN(r()*2)*TAU/2+dist*6.8+.22+bump()*(.77+.073/(dist+.09)),f=bump(),gx,gy,gz,gp=0,gl,gs;
  let gc=dist<.15?pick(['fff7ed','fff4ba',...wire]):pick(galPal);
  if(u<.701){
   let q=dist*(.93+.12*f);
   gx=q*cos(a);gy=q*sin(a);gz=bump()*(.071+.064*dist);
   gl=.27+r()*.56;gs=(.74+1.31*r()**3)*(1-.27*dist)
  }else if(u<.758){
   let k=floorN(r()*3);gp=k+1;a=r()*TAU*.08+dist*5.1+(r()<.5?0:Math.PI)+bump()*.54;
   gx=dist*cos(a);gy=dist*sin(a);gz=f*.06;gl=.21+r()*.49;gs=.6+1.16*r()**4;gc=k===0?pick(wire):pick(galPal);
  }else{gx=(r()-.5)*2.3;gy=(r()-.5)*2.3;gz=f;gp=4;gl=.13+r()*.59;gs=.6+1.55*r()**6}
  pile.push(x,y,z,size,...color(col),lum,gx,gy,gz,gs,...color(gc),gl,gp,r(),r(),tag);
  if(tag===1&&gems.length<98)gems.push([x,y,z,r(),col])
 }
 function floorN(x){return Math.floor(x)}
 const point=(a,h,radius,co,sz,b,mark=0)=>push(cos(a)*radius,h,sin(a)*radius,co,sz,b,mark);
 if(v===0){
  // Boughs: long sweeping limbs growing in whorls, feathering into fine branch tips.
  for(let i=0;i<14;i++){
   let ht=(i+1)/14,height=.036+.938*ht,n=9+i*2;
   for(let k=0;k<n;k++){
    let theta=TAU*(k+r()*.49)/n+i*2.4,rad=(.07+.94*ht**.91)*(.81+.23*r()),drop=(.044+.068*ht)*(.75+r()*.48);
    for(let j=0;j<115;j++){
     let u=r()**.6,sw=bump()*min(.19,.032/(rad*.37+.035)),rr=rad*(.1+.89*u)+bump()*.026,
      h=height-drop*(1-u*u)+.025*bump()-.026*abs(sw)/.16;
     point(theta+sw+.08*sin(u*4),h,rr,pick(green),.9+r()*1.7,.135+.225*r())
    }
    for(let j=0;j<14;j++){
      let u=r()**.5;point(theta+bump()*.084,height-drop*(1-u*u)+bump()*.016,rad*(.1+.9*u),pick(gold),r()*1.45+.76,.4+r()*.43)
    }
   }
  }
 } else if(v===1){
  for(let i=0;i<24200;i++){
   const u=r()**.75,a=u*TAU*4.3+(.56+u*.19)*bump()+.63,
     rr=(.04+.95*u)*(.92+.1*bump());
   point(a,u+.052*rr*sin(a)+.016*bump(),rr,pick(frost),.93+1.4*r(),.45+.56*r())
  }
  for(let i=0;i<8500;i++){
   let a=r()*TAU,y=r()**.77;point(a,y,(.12+r()*.84)*y,pick(['5271cc','6680fc','79dced','579bea']),1.1+r()*1.25,.22+r()*.36)
  }
  for(let j=0;j<11;j++)for(let k=0;k<480;k++){
   let u=r(),a=j*TAU/11+3.05*u+.012*bump();
   point(a,u+sin(a)*u*.032,u*(.83+.17*sin(10*u+j)),pick(frost),.64+r(),.3+r()*.36)
  }
 }else{
  // Bell-shaped tiers of light with upturned petal tips.
  for(let i=0;i<8;i++){
   let q=(i+1)/8;
   for(let j=0;j<1370+i*560;j++){
    let u=r()**.59,a=r()*TAU,z=sin(a*6+2.4*i),b=sin(a*3+i);
    let y=.015+q*.94-(1-u)**2*(.115+q*.165)+(.045*z+.03*b)*q*u**3+.019*bump();
    let rr=(.075+.92*q)*(.33+.66*u+.05*bump())*(.96+.066*z);
    point(a+.53*u,y,rr,pick(petal),.9+r()*1.42,.25+r()*.5)
   }
   for(let j=0;j<1180;j++){
    let a=r()*TAU,z=sin(a*6+2.4*i),b=sin(a*3+i);
    point(a+.53,.015+q*.94+(.045*z+.03*b)*q+.005*bump(),(.075+.92*q)*(.99+.015*bump())*(.96+.066*z),pick(gold),.87+r()*1.09,.63+r()*.36)
   }
  }
 }
 // Spiralling light filaments, fairy bulbs, floating motes.
 const wraps=[4.8,4.3,3.2][v];
 for(let k=0;k<(v===1?5:3);k++){
  for(let j=0;j<2280;j++){
   const u=j/2280,a=u*TAU*wraps+(v===1?.51:-.6)+k*(v===1?.21:.042),rr=(.02+.985*u**.94)*(v===2?1.025:1.01);
   point(a,.013+.948*u+sin(a)*u*.043-k*(v===1?.002:.007)+.0037*bump(),rr+.011*bump(),pick(v===1?frost:gold),.98+r()*.93,.69+.33*r())
  }
 }
 for(let i=0;i<1820;i++){
  let a=TAU*r(),t=r()**.65;
  let col=pick(v===0?[...gold,'fe6c16','ff3636','e75e15']:wire);
  point(a,t+.035*sin(a)*t,(.052+.96*t**.92)*(.86+.22*r()),col,r()**4*3+1.24,.72+r()*.55,i%20===1?1:0)
 }
 for(let i=0;i<1650;i++){
  let a=r()*TAU,t=r(),q=.08+t*.93+.61*r()**2;
  point(a,t+.054*bump(),q,pick(wire),.68+1.68*r()**2,.35+r()*.65)
 }
 let ornamentPal=[['#f54329','#fb4b32','#ffc340','#ffe09c','#d72932'],['#9ae8fc','#f1ffff','#bdbbff'],['#fff4ae','#ff7690','#fff6ca']][v];
 for(let i=0;i<74;i++){
  let t=.09+.83*((i+r()*.31)/74)**.74,a=i*2.395+.22*r(),rad=.055+t*.995;
  baubles.push([cos(a)*rad,t+.016*sin(23*t),sin(a)*rad,.006+r()*.011,pick(ornamentPal),r()])
 }
 N=pile.length/20;
}


function fillShape(c,w,h,kind){
 c.save();c.translate(w*.5,T);c.scale(R,L);
 let r=rng(65123);
 if(kind===0){
  c.save();c.translate(0,1.037);c.scale(1/R,1/L);
  halo(c,0,0,R*.86,'#05091c',.8,.105);
  halo(c,0,0,R*.65,'#cd9237',.44,.17);
  c.fillStyle='#151210';c.fillRect(-R*.034,-L*.14,R*.068,L*.14);
  halo(c,0,0,R*.51,'#090b0d',.91,.089);
  halo(c,0,-L*.01,R*.31,'#18110c',.8,.095);
  c.restore()
 }
 let pal=[['#031f23','#073b36','#244952'],['#00214b','#135298','#319eee'],['#2a1138','#711445','#ef899e']][kind];
 for(let j=10;j>=1;j--){
  let y=j*.095+.016,ww=.922*y;
  c.globalAlpha=kind===0?.9:kind===2?.35:.20;
  let g=c.createLinearGradient(0,y,0,y-.25);
  g.addColorStop(0,pal[0]);g.addColorStop(.52,pal[1]);g.addColorStop(1,pal[2]);c.fillStyle=g;
  c.beginPath();c.moveTo(0,max(0,y*.59-.07));
  for(let k=0;k<102;k++){
   let t=k/101,s=t*2-1,l=sin(t*Math.PI*2)*.06;
   c.lineTo(s*ww*(.87+r()*.064),y+.047*y*(1-s*s)+r()*.011-.012)
  }
  c.closePath();c.fill();
 }
 // Cache the fir undercoat and vector geometry. The same seed and paths
 // are used at every crop by both the WebGL and 2D renderers.
 c.scale(.001,.001);
 const art=fillShape.ink||(fillShape.ink=[]);
 const list=art[kind]||(art[kind]=treeEtching(kind,r));
 const m=c.getTransform(),cw=c.canvas.width,ch=c.canvas.height;
 let left=-Infinity,top=left,right=Infinity,bottom=right;
 if(!m.b&&!m.c&&m.a>0&&m.d>0){
   left=(-m.e-2)/m.a;right=(cw-m.e+2)/m.a;
   top=(-m.f-2)/m.d;bottom=(ch-m.f+2)/m.d
 }
 if(!kind){
   c.globalAlpha=.93;
   c.drawImage(list.plate,-1140,-126,2280,2048/1.75)
 }
 for(const row of list){
   if(row.x1<left||row.y1<top||row.x0>right||row.y0>bottom)continue;
   for(let i=0;i<row.paint.length;i++){
    if(!row.paths[i])continue;
    c.fillStyle=row.paint[i];c.globalAlpha=row.opacity;
    c.fill(row.paths[i])
   }
 }
 c.restore()
}

// All distances are in thousandths of the existing tree radius / height.
// Group shapes by bough and paint so a close-up only submits nearby paths.
function treeEtching(kind,r){
 const rows=[],detail=rng(32417+kind*103);
 let cell;
 function batch(x0,y0,x1,y1,paint,opacity){
   rows.push(cell={x0,y0,x1,y1,paint,opacity,paths:[]})
 }
 function path(i){return cell.paths[i]||(cell.paths[i]=new Path2D())}
 function blade(i,x,y,dx,dy,width){
   let p=path(i),k=width/(sqrt(dx*dx+dy*dy)||1),a=dy*k,b=-dx*k;
   p.moveTo(x-a,y-b);p.lineTo(x+a,y+b);p.lineTo(x+dx,y+dy);p.closePath()
 }
 function bead(i,x,y,rad){
   let p=path(i);p.moveTo(x+rad*2.5,y);p.ellipse(x,y,rad*2.5,rad,0,0,TAU)
 }
 if(!kind){
   // Keep every seeded bough and needle. Replace blunt rectangular strokes
   // by tapered clusters. The reflective edges and snow stay vector-sharp.
   rows.plate=firPlate(needle=>{
   for(let j=0;j<19;j++){
    let h=1-j*.05;
    for(let k=0;k<16;k++){
      let len=h*(.69+.27*r()),x=(k%2?1:-1)*(k<4?1:r())*len,
          y=h-.04*r()-.044*h*(x/len)**2,light=r(),d=Math.sign(x);
      needle(0,0,h*1e3-120,x*1e3,(y-h+.12)*1e3,4.25);
      for(let n=1;n<=36;n++){
        let f=n/36,ax=f*x,ay=h-.12+(y-h+.12)*f,
            bx=ax+(.01+r()*.09)*d*h,by=ay+(r()-.6)*.055;
        needle(~~(r()*3),ax*1e3,ay*1e3,(bx-ax)*1e3,(by-ay)*1e3,3.6);
        for(let a=0;a<7;a++){
          let t=r(),u=ax*(1-t)+bx*t,v=ay*(1-t)+by*t;
          let col=~~(r()*(light>.79?8:5)),size=2.3+r()*3;
          needle(col,u*1e3,v*1e3,(r()*41+2)*d*h,r()*24-16,size*.72)
        }
      }
    }
   }
   // Overlapping fans of fine fir tips. A few catch snow on their lee side;
   // the silver upper needles and ochre spine pick up moonlight and garlands.
   const pine=['#032022','#0a322a','#18543b','#247758','#469a77','#dfa34f','#74bba5','#91bcce','#dbf5ec'];
   for(let tier=0;tier<22;tier++){
     let y=975-tier*41;
     for(let k=0;k<8+Math.floor(y/70);k++){
       let d=k%2?1:-1,x=(detail()*y*.81-18)*d,yy=y-detail()*41-34*(x/y)**2,
           span=(60+detail()*96)*(.24+.76*y*.001),rise=detail()*38-25,
           snow=detail()<.155,warm=detail()<.21;
       if(k===2)x=-.5*span*d;
       if((x+span*d)*d>y*.96)span=max(18,.96*y-x*d);
       batch(x-span-70,yy-61,x+span+70,yy+66,pine,.35+.23*detail());
       needle(8,x,yy,d*span,rise,3);
       needle(warm?13:12,x,yy-1,d*span,rise,.82);
       for(let n=0;n<14;n++){
         let u=(n+detail())/15,px=x+d*span*u,py=yy+rise*u,side=n%2?1:-1,
             reach=(20+detail()*20)*(1-.45*u),droop=(14+detail()*16)*(1-.6*u);
         for(let a=0;a<5;a++){
           let b=a*.19+detail()*.1,
               dx=d*(reach*(.47+b)+detail()*6),
               dy=side*droop*(1-.74*b)+rise*.17;
           needle(9+Math.floor(detail()*3)+(side<0?1:0),px,py,dx,dy,1+detail()*1.5);
           if(a===2)needle(warm?13:14,px+dx*.22,py+dy*.22,dx*.78,dy*.78,.55)
         }
         if(n%4===1){
           let bound=.61+.16*(n%3);
           blade(warm?5:6,px,py,d*reach*1.32,side*droop*bound+rise*.17,.86)
         }
         if(snow&&side<0&&n<11){
           let reach=span*.125,b=path(7);
           b.moveTo(px,py-6);b.quadraticCurveTo(px+d*reach,py-12,px+d*reach*2,py-4);
           b.quadraticCurveTo(px+d*reach,py-1,px,py-6);
           blade(8,px,py-6,d*reach*1.4,-1,1.1);
           bead(8,px+d*reach,py-8,1.1)
         }
       }
     }
   }
   })
 }else if(kind===1){
   // Faceted ice. Offset transparent shards follow the cone, with thin
   // two-tone specular edges and branching hoarfrost between them.
   const ice=['#13295c','#399dd9','#75eade','#9bc6ff','#d9ffff','#8289ea'];
   for(let j=0;j<13;j++){
    let y=926-j*69;
    for(let k=0;k<8+Math.floor(y/83);k++){
     let x=(detail()-.5)*y*1.52,yy=y-detail()*46,
         dx=(x/y*.54+detail()*.29-.16),h=19+detail()*63,w=h*(.21+detail()*.35);
     let x0=x-dx*h*1.9,y0=yy-h,tx=x+dx*h*.4,ty=yy+h*.21;
     batch(x-2*h,yy-h-15,x+2*h,yy+h*.52,ice,.046+detail()*.103);
     for(let side of [-1,1]){
       let ax=x+side*w,ay=yy-h*(.1+detail()*.25),p=path(side>0?1+(k%3):0);
       p.moveTo(x0,y0);p.lineTo(ax,ay);p.lineTo(tx,ty);p.closePath();
       blade(side>0?4:5,ax,ay,x0-ax,y0-ay,1.13);
       blade(3,ax,ay,tx-ax,ty-ay,.83)
     }
     blade(4,x0,y0,tx-x0,ty-y0,.79);
    }
   }
   for(let j=0;j<122;j++){
     let y=70+detail()**.7*880,x=(detail()-.5)*y*1.59,rr=4+detail()**2*17,angle=detail()*TAU;
     batch(x-rr*3,y-rr-3,x+rr*3,y+rr+3,ice,.17+detail()*.34);
     for(let n=0;n<6;n++){
       let a=angle+n*TAU/6,u=cos(a)*rr*2.5,v=sin(a)*rr;
       blade(n%2?2:3,x,y,u,v,1.6);
       blade(4,x,y,u,v,.8);
       for(let f of [.36,.6])for(let side of [-1,1]){
         let b=a+side*.93;
         blade(n%2?4:2,x+u*f,y+v*f,cos(b)*rr*.69,sin(b)*rr*.27,.83)
       }
       if(rr>14)bead(4,x+u,y+v,.74)
     }
     bead(4,x,y,1.22)
   }
 }else{
   // Satin petals, folded rims, fine veins and a ring of gold stamens.
   // Each cluster has one shared light direction and a subtly tilted face.
   const pink=['#84215d','#da437b','#fe8e99','#ffe6bd','#f8aec7','#ffc35e','#fff6ca'];
   for(let j=0;j<8;j++){
     let yy=135+115*j;
     for(let k=0;k<29+j*6;k++){
      let x=(detail()-.5)*yy*1.49,y=yy-detail()*101+(12+2*j)*sin(x*.015+j*2.4),
          full=k%9===2,size=full?9+detail()*11:7+detail()*15,a=detail()*TAU,
          squash=.57+detail()*.47;
      batch(x-size*4,y-size*2,x+size*4,y+size*2,pink,full?.41+detail()*.29:.19+detail()*.19);
      for(let n=0;n<(full?5:1);n++){
       let b=a+n*TAU/5,h=size*(.85+detail()*.25),
          u=cos(b)*h,v=sin(b)*h,w=full?.55:.32;
       let px=(f,s)=>x+2.52*(u*f-v*s*w),py=(f,s)=>y+(v*f+u*s*w)*squash;
       for(let e of [-1,1]){
         let p=path(e>0?(v<0?4:2):1);
         p.moveTo(x,y);p.bezierCurveTo(px(.28,.55*e),py(.28,.55*e),px(1.08,1.18*e),py(1.08,1.18*e),px(1,0),py(1,0));
         p.quadraticCurveTo(px(.65,.23),py(.65,.23),x,y);
         let q=path(e>0?3:2);
         q.moveTo(px(.45,.58*e),py(.45,.58*e));
         q.quadraticCurveTo(px(1.02,.87*e),py(1.02,.87*e),px(1,0),py(1,0));
         q.quadraticCurveTo(px(.98,.64*e),py(.98,.64*e),px(.45,.58*e),py(.45,.58*e))
       }
       blade(4,x,y,px(.86,.15)-x,py(.86,.15)-y,.58);
       if(full){
        blade(5,x,y,px(.38,0)-x,py(.38,0)-y,.85);
        bead(6,px(.38,0),py(.38,0),.87)
       }
      }
      if(full){bead(5,x,y,2.7);bead(6,x-1.7,y-.6,1.35)}
     }
   }
 }
 return rows
}

// A tapered fir sprite is only a few pixels across. Rasterize this undercoat
// once; tracing 100k individual paths again on each pan is expensive on phones.
function firPlate(draw){
 const plate=C('canvas'),width=1596,height=2048;
 plate.width=width;plate.height=height;
 const c=plate.getContext('2d'),image=c.createImageData(width,height),
       pixels=new Uint32Array(image.data.buffer);
 const colors=['06211d','09201d','153f2e','08332b','0b3025','235643','1c4d35','56726c',
               '032022','0a322a','18543b','1b6147','357b60','ae844b','44927d'].map(s=>{
   let col=parseInt(s,16);
   return (0xff000000|((col&255)<<16)|(col&65280)|(col>>16))>>>0
 });
 // Fill the two y-monotone halves. Positive and negative blades use the
 // same coverage convention. Distances use the shared tree coordinates.
 function blade(id,x,y,u,v,w){
   let k=w/(sqrt(u*u+v*v)||1),nx=v*k,ny=-u*k;
   let ax=(x-nx+1140)*.7,ay=(y-ny+126)*1.75,
       bx=(x+nx+1140)*.7,by=(y+ny+126)*1.75,
       cx=(x+u+1140)*.7,cy=(y+v+126)*1.75,t;
   if(ay>by){t=ax;ax=bx;bx=t;t=ay;ay=by;by=t}
   if(by>cy){t=bx;bx=cx;cx=t;t=by;by=cy;cy=t}
   if(ay>by){t=ax;ax=bx;bx=t;t=ay;ay=by;by=t}
   const m=(cx-ax)/(cy-ay||1),n=(bx-ax)/(by-ay||1),s=(cx-bx)/(cy-by||1);
   const col=colors[id],end=min(height,Math.ceil(cy-.5));
   for(let y=max(0,Math.ceil(ay-.5));y<end;y++){
     let a=ax+(y+.5-ay)*m,b=y+.5<by?ax+(y+.5-ay)*n:bx+(y+.5-by)*s,
         from=max(0,(min(a,b)+.5)|0),to=min(width,(max(a,b)+.5)|0);
     let offset=y*width;
     for(let i=offset+from;i<offset+to;i++)pixels[i]=col
   }
 }
 draw(blade);
 c.putImageData(image,0,0);
 return plate
}
