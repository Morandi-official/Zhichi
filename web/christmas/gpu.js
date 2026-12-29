"use strict";
const vertex=`
precision highp float;
attribute vec4 tree, bulb, disk, dust, seed;
uniform vec3 view;
uniform vec4 size, camera, motion, fx;
uniform vec3 island[3];
varying vec4 paint;
void main(){
 float t=camera.x,p=motion.x,k=seed.y,q=seed.z;
 float ca=cos(camera.y),sa=sin(camera.y);
 float z=tree.z*ca+tree.x*sa;
 float front=smoothstep(-0.21,0.15,z);
 vec2 local=vec2((tree.x*ca-tree.z*sa)*size.w,(tree.y-.49)*size.z);
 local=local*(1.+.055*z);
 vec2 a=vec2(size.x*.5,camera.z)+local+vec2(0.,.034*z*size.z);
 vec2 center=size.xy*vec2(.5,.505);
 float h=seed.x;
 float rad=camera.w;
 float inc=fx.x,asp=fx.y;
 if(h>.5&&h<3.5){
  vec3 e=h<1.5?island[0]:(h<2.5?island[1]:island[2]);
  center=e.xy;rad=e.z;inc=h*1.8-.9;asp=.51;
 }
 float ph=(h>.5?t*.056:sin(t*.18)*.11)*(h>1.5?-1.:1.)+motion.z+.09*motion.y*(.5-k);
 float c=cos(ph),s=sin(ph);
 vec2 d=vec2(c*disk.x+s*disk.y,(-s*disk.x+c*disk.y)*asp+disk.z);
 vec2 b=center+rad*vec2(cos(inc)*d.x-sin(inc)*d.y,sin(inc)*d.x+cos(inc)*d.y);
 if(h>3.5)b=center+size.xy*.5*disk.xy+vec2(sin(t*.16+k*25.),cos(t*.17+q*31.))*7.;
 // First separate the tips, then catch up with the particles in perspective.
 float u=motion.y,release=smoothstep(.007+.105*(1.-tree.y)+.041*k,.34+.15*q,u);
 float turn=6.2831853*q+1.85*release+1.39*k;
 float plunge=smoothstep(.225,.814,u);
 float reach=smoothstep(.37+.18*k,.88+.106*q,u);
 float pop=4.*release*(1.-release);
 vec2 ray=vec2(cos(turn),sin(turn));
 vec2 centerRay=size.xy*vec2(.5+.067*sin(u*5.97),.23+.275*plunge);
 float nearZ=1.75+5.45*k+.51*z;
 float depth=nearZ-4.15*plunge;
 float visible=smoothstep(.24,1.05,depth);
 float perspective=1.95/max(.24,depth);
 vec2 spray=ray*(.129+.59*k*k)*size.z;
 vec2 knot=centerRay+(spray+local*.67+vec2(-size.x*.09,k*size.y*.1))*perspective;
 vec2 pos=mix(a,knot,release)+pop*(.54*spray+local*.26);
 float viewZ=mix(7.6,1.,smoothstep(.255,.985,u))+.68*disk.z*(1.-reach);
 vec2 orbit=centerRay+(b-size.xy*.5)/viewZ;
 float angle=.013*t+.34*motion.z;
 if(h>3.5){
    orbit+=size.xy*.054*vec2(sin(angle*7.+q*5.),cos(angle*6.+q*5.))*k;
 }
 orbit+=size.xy*vec2(.061,.036)*motion.w*(.77+.56*k);
 float m=smoothstep(.41+.22*k,.86+.12*q,u);
 if(k<.43){
   float reveal=smoothstep(.62,.94,u);
   pos=mix(pos,orbit,reveal);
   visible=mix(visible,1.,reveal);
 }else pos=mix(pos,orbit,reach);
 pos+=vec2(sin(1.2*t+k*21.),cos(.83*t+q*31.))*1.18*(seed.w+pop);
 pos=(pos-size.xy*.5)*view.z+size.xy*.5+view.xy;
 gl_Position=vec4(pos.x*2./size.x-1.,1.-pos.y*2./size.y,0.,1.);
 float sparkle=sin(t*(1.2+k*2.2)+q*94.)*.5+.5;
 float twinkle=.81+.31*sparkle+.73*pow(sparkle,9.)*smoothstep(.72,1.,k);
 float tunnel=release*(1.-m);
 float bright=mix(bulb.w*(.24+.76*front),dust.w,m)*twinkle;
 float px=mix(tree.w*(.93+.16*z),disk.w,m)*(1.+.19*twinkle+.31*pop);
 float scale=mix(1.,clamp(perspective,.36,4.2),tunnel);
 gl_PointSize=clamp(px*fx.w*fx.z*scale*pow(view.z,1.-.51*m),1.,65.);
 float fade=visible*(1.-.61*tunnel)*(1.-.31*m);
 paint=vec4(mix(bulb.rgb,dust.rgb,min(1.,m+.44*tunnel)),bright*fade);

}`;
const fragment=`
precision mediump float;
varying vec4 paint;
void main(){
 vec2 offset=gl_PointCoord*2.-1.;
 float r=dot(offset,offset);
 float fall=max(0.,1.-r);
 float a=paint.a*fall*fall*(.23+1.15*fall*fall*fall);
 gl_FragColor=vec4(paint.rgb*a,a);
}`;
let stepStars=1,gl=null,buf,pr,locs={},cacheSprites=new Map(),cpu;
function setupGPU(){
 gl=stage.getContext('webgl',{antialias:false,depth:false,alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:'high-performance'});
 if(!gl){cpu=stage.getContext('2d');return}
 optics();pr=gl.createProgram();
 for(const [type,body] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  let s=gl.createShader(type);gl.shaderSource(s,body);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  gl.attachShader(pr,s);gl.deleteShader(s);
 }
 gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));
 gl.useProgram(pr);gl.clearColor(0,0,0,0);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
 buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 ['tree','bulb','disk','dust','seed'].forEach((name,i)=>{let a=gl.getAttribLocation(pr,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,4,gl.FLOAT,false,80*stepStars,16*i)});
 for(let k of ['size','camera','motion','fx','view','island[0]'])locs[k]=gl.getUniformLocation(pr,k);
}
function upload(){
 if(gl){gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(pile),gl.STATIC_DRAW)}
}
function cpuDust(angle,p){
 let c=cpu,ca=cos(angle),sa=sin(angle),a0=cos(Tilt),b0=sin(Tilt),cr=gal*.1+clock*.038;
 c.resetTransform();c.clearRect(0,0,stage.width,stage.height);viewTransform(c);c.globalCompositeOperation='lighter';
 let sp=sin(cr),co=cos(cr),scale=clamp(H/820,.82,1.5);
 for(let j=0;j<pile.length;j+=60){
  let i=pile,x=i[j],y=i[j+1],z=i[j+2],dx=i[j+8],dy=i[j+9],gp=i[j+16],k=i[j+17],q=i[j+18],
  xe=(x*ca-z*sa)*R,ze=z*ca+x*sa,ye=(y-.49)*L+.034*ze*L,xx=M+xe*(1+.055*ze),yy=Y+ye*(1+.055*ze);
  let m=S(.41+.22*k,.86+.12*q,p),burst=S(.007+.105*(1-y)+.041*k,.34+.15*q,p),pop=4*burst*(1-burst),fl=1;
  if(burst){
   let a=a0,b=b0,x0=M,y0=.505*H,rad=stretch,asp=aspect;
   if(gp&&gp<4){[x0,y0,rad]=groups[gp-1];a=cos(gp*1.8-.9);b=sin(gp*1.8-.9);asp=.51}
   let u=co*dx+sp*dy,t=(co*dy-sp*dx)*asp+i[j+10];
   let theta=TAU*q+k*1.8+1.85*burst,dist=L*(.129+.59*k*k),dive=S(.225,.814,p),
      depth=1.75+5.45*k+.51*ze-4.15*dive,mag=1.95/max(.24,depth),cx=W*(.5+.067*sin(p*5.97)),cy=H*(.23+.275*dive),
      reach=k<.43?S(.62,.94,p):S(.37+.18*k,.88+.106*q,p),far=mix(5.7,1,S(.26,.941,p));
   fl=mix(S(.24,1.05,depth),1,reach)*(1-.7*burst*(1-m));
   xx=mix(mix(xx,cx+(dist*cos(theta)+xe*.67-W*.09)*mag,burst)+pop*(.54*dist*cos(theta)+.26*xe),cx+((gp===4?M*dx+M:x0+rad*(a*u-b*t))-M)/far,reach);
   yy=mix(mix(yy,cy+(dist*sin(theta)+ye*.67+k*H*.1)*mag,burst)+pop*(.54*dist*sin(theta)+.26*ye),cy+((gp===4?H*.5+H*dy/2:y0+rad*(b*u+a*t))-H/2)/far,reach)
  }
  let l=j+(m>.5?12:4),key=(i[l]*255<<16)+(i[l+1]*255<<8)+(i[l+2]*255|0);
  if(!cacheSprites.has(key)){
   const b=C('canvas');b.width=b.height=18;halo(b.getContext('2d'),9,9,9,'#'+key.toString(16).padStart(6,'0'));cacheSprites.set(key,b)
  }
  c.globalAlpha=clamp(fl*i[l+3]*mix(.32+.68*S(-.26,.1,ze),1,m)*(.92+.27*sin(k*99+clock*2)));
  let sz=scale*(1.4+i[l-1]*2.3)*(1+pop*.24);c.drawImage(cacheSprites.get(key),xx-sz/2,yy-sz/2,sz,sz)
 }
 c.globalAlpha=1;
}
let aspect;
function geometry(){
 Tilt=v===0?-Math.atan2(H*.79,W):v===1?.48:-.78;
 stretch=min(H*(W/H<.81?.87:1.02),W*(W/H<.81?1.48:.86));aspect=v===0?.27:v===1?.63:.37;
 groups=(W/H<.81?[[.126,.433,.097],[.792,.711,.128],[.652,.194,.043]]:[[.237,.579,.119],[.765,.688,.087],[.47,.267,.051]]).map(([x,y,r])=>[W*x,H*y,r*min(W,H)]);
}
function paintGPU(theta){
 if(!gl){cpuDust(theta,zoom);return}
 gl.viewport(0,0,stage.width,stage.height);gl.clear(gl.COLOR_BUFFER_BIT);
 stepStars=light===2?4:light&&zoom>.31?2:1;planets(false);core();
 gl.uniform3f(locs.view,panX,panY,mag);gl.uniform4f(locs.size,W,H,L,R);
 gl.uniform4f(locs.camera,clock,theta,Y,stretch);
 gl.uniform4f(locs.motion,prog,zoom,gal*.10,forward);
 gl.uniform4f(locs.fx,Tilt,aspect,clamp(min(H/824,W/435),.83,1.46)*(stepStars>1?2.04:1.44),animD);
 gl.uniform3fv(locs['island[0]'],groups.flat());
 gl.drawArrays(gl.POINTS,0,Math.floor(N/stepStars));planets(true)
}
stage.addEventListener('webglcontextlost',e=>{e.preventDefault()});
stage.addEventListener('webglcontextrestored',()=>{setupGPU();upload();cosmos()});
