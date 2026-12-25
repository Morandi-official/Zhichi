// Positions are in eye space. Each cluster has an inclined plane, a dust lane,
// star forming knots and a central bulge. The lens actually travels among them.
let forward=0,goal=0,universe=[],lens=[0,0,0],cosmobuffer,cosmoprogram,at=[],viewport,cam,res,look,baseCount=0;
function cosmos(){
 const p=rng(seed[v]+472), bell=()=>p()+p()+p()-1.5, rand=a=>a[p()*a.length|0];
 const S=min(W,H),sx=W/S,sy=H/S;
 let a=universe=[],near=[],cache={};
 function star(x,y,z,r,col,lum,dark=0){
  const f=cache[col]||(cache[col]=rgb(col));
  a.push(x,y,z,r,f[0],f[1],f[2],lum,dark);
 }
 const clean=['fff8ed','fff2dc','f1faff','94b8ff','c1e6ff','cfa6ff'];
 const gold=['fff6cd','ffbc72','f68d67','ffdfa0'];
 const arms=[['627eff','82d7ff','bedaff','ff997c'],['448dff','40e2ff','9cf3ed','cdbeff'],['717aff','dea2fa','ff859c','f3b6ff']][v];
 const X=(v===0?-.21:v===1?.206:-.201)*sx,Y=(v===0?(sy>1?-.153:-.22):v===1?-.21:.162)*sy;
 lens=[X*6,Y*6,6];
 function spiral(cx,cy,cz,rad,tilt,inc,count,sw){
  const co=cos(tilt),si=sin(tilt),a0=cos(inc),a1=sin(inc);
  function pt(x,y,z,size,col,lum,dark){
   let q=y*a0+z*a1;
   star(cx+(x*co-q*si)*rad,cy+(x*si+q*co)*rad,cz+(y*a1-z*a0)*rad,size,col,lum,dark)
  }
  let unit=rad*435,countFactor=count/16000;
  // diffuse disk and core
  for(let i=0;i<1250*countFactor;i++){
   let d=p()**1.6,t=p()*TAU;
   pt(cos(t)*d,sin(t)*d,bell()*.095,(.14+p()*.41)*unit,rand(d<.31?gold:arms),.003+p()*.007)
  }
  for(let i=0;i<count*.26;i++){
   let d=p()**2.2*.36,t=p()*TAU;
   pt(cos(t)*d,sin(t)*d,bell()*(.008+d*.4),(p()<.88?.014:.086)*unit,rand(d<.05?clean:gold),.016+p()**3*.067)
  }
  for(let j=0;j<2;j++){
   for(let n=0;n<155*countFactor;n++){
    let d=.075+.89*p()**.81,phi=sw*(d*3.61+1.08*Math.log(d+.27))+Math.PI*j;
    let x=d*cos(phi),y=d*sin(phi),c=rand(arms),s=.023+p()*.071;
    pt(x,y,bell()*.048,s*3.8*unit,c,.026);
    for(let i=0,b=p()**2*54;i<b;i++){
     pt(x+bell()*s,y+bell()*s,bell()*.031,(.006+p()*.011)*unit,rand(p()<.39?clean:arms),.026+.16*p()**2)
    }
   }
   for(let i=0;i<count*.31;i++){
    let d=.036+.98*p()**.83,phi=sw*(d*3.61+1.08*Math.log(d+.27))+.43*bell()+Math.PI*j,
    s=.023+.14*d,b=.011+bell()*.015;
    pt((d+s*bell())*cos(phi),(d+s*bell())*sin(phi),bell()*.055,max(.005,b)*unit,rand(d<.24?gold:p()<.78?arms:clean),.034+.51*p()**7)
   }
  }
  // Occlusion in front of the luminous arms
  for(let i=0;i<count*.085;i++){
   let d=.09+.75*p(),phi=sw*(d*3.61+1.08*Math.log(d+.27)-.36)+.24*bell()+Math.PI*(i%2);
   pt((d+.012*bell())*cos(phi),(d+.012*bell())*sin(phi),bell()*.04-.04,(.025+p()*.14)*unit,'291923',.027+p()*.086,1)
  }
  pt(0,0,0,unit*.53,'ffa24a',.29);pt(0,0,0,unit*.12,'ffe5ae',.64);pt(0,0,0,unit*.042,'fffce9',.89)
 }
 spiral(...lens,1.38,[.29,-.68,.09][v],[1.32,.94,.74][v],18100,v===2?-1:1);
 spiral(.307*sx*4.2,.188*sy*4.2,4.2,.57,-.88,.76,5900,-1);
 spiral(.382*sx*11,-.26*sy*11,11,.47,.64,1.35,3100,1);
 // Dust and a few open clusters with independent motion at different distances.
 const blue=['748bfe','766ca6','c44796','ff9751','60bcff'];
 for(let i=0;i<3600;i+=2){
  let z=1.1+11*p(),x=bell()*z*sx,y=bell()*z*sy;
  if(i<2460){
   x=(p()-.5)*z*sx*1.86;
   y=-x*.59+.096*z*sin(x*1.7/z+z*.86)+bell()*.14*z;
   let h=p()<.53;
   star(x,y,z,(.03+.29*p())*435*z,h?'210f25':rand(blue),h?.03+p()*.086:.02+p()*.019,h?1:0)
  }else star(x,y,z,.82+5.7*p()**2,rand(clean),p()*.73)
 }
 baseCount=universe.length/9;
 for(let i=0;i<6320;i++){
   const z=.34+p()*8.9,u=bell()*sx*z*.8,w=bell()*sy*z*.9;
   let x=u,y=w;
   if(p()<.47){x+=lens[0]*(1-z/9);y+=lens[1]*(1-z/9)}
   const co=rand(p()<.86?clean:gold),r=.47+4.6*p()**3;
   if(i%24===0)star(x,y,z,10*r,co,.159);
   star(x,y,z,r,co,.32+.76*p()**2)
 }
 if(gl){
   gl.bindBuffer(gl.ARRAY_BUFFER,cosmobuffer);
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(universe),gl.STATIC_DRAW)
 }
}
function floatLens(){
 const dive=S(.4,.94,zoom),phase=(.145+.027*sin(clock*.175)+.824*forward)*dive,pan=sin(gal*.31+.152*clock)*.09;
 let d=phase*5.29-(1-dive)*11.1+.047*sin(clock*.56),m=phase*(1.12-.12*phase);
 return [lens[0]*m+pan+.08*sin(phase*Math.PI),lens[1]*m+.057*sin(clock*.21+gal*.13)-.064*phase,d]
}
function optics(){
 cosmoprogram=gl.createProgram();
 for(let [k,source] of [[gl.VERTEX_SHADER,`
  precision highp float;
  attribute vec4 loc, color;
  attribute float absorbs;
  uniform vec3 eye,detail;
  uniform vec4 dims, lensFX;
  varying vec4 light;
  void main(){
   vec3 q=loc.xyz-eye;
   float z=max(.12,q.z),r=clamp(loc.w*dims.z/435./z,.68,128./dims.w);
   vec2 uv=q.xy/z*dims.z/dims.xy;
   uv=uv*detail.z+detail.xy/dims.xy;
   gl_Position=vec4(uv.x*2.,-uv.y*2.,0.,1.);
   gl_PointSize=min(lensFX.w,r*dims.w*pow(detail.z,.55));
   float show=smoothstep(.13,1.,q.z)*smoothstep(.32,.8,lensFX.x);
   float flicker=sin(loc.z*144.+lensFX.y*(.8+.7*cos(loc.y)));
   float a=show*lensFX.z*color.a*(1.+(.16*flicker)*(1.-smoothstep(1.2,6.,r)));
   light=vec4(color.rgb*a,a*absorbs);
  }`],[gl.FRAGMENT_SHADER,`
  precision mediump float;
  varying vec4 light;
  void main(){
   vec2 pos=(gl_PointCoord-.5)*2.;
   float u=max(0.,1.-dot(pos,pos));
   gl_FragColor=light*(u*u*u*(.29+.71*u*u*u));
  }`]]){
  let s=gl.createShader(k);gl.shaderSource(s,source);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  gl.attachShader(cosmoprogram,s);gl.deleteShader(s)
 }
 gl.linkProgram(cosmoprogram);
 if(!gl.getProgramParameter(cosmoprogram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(cosmoprogram));
 look=gl.getUniformLocation(cosmoprogram,'detail');cam=gl.getUniformLocation(cosmoprogram,'eye');viewport=gl.getUniformLocation(cosmoprogram,'dims');res=gl.getUniformLocation(cosmoprogram,'lensFX');
 at=['loc','color','absorbs'].map(x=>gl.getAttribLocation(cosmoprogram,x));
 cosmobuffer=gl.createBuffer();
 try{orbitalPainter=initOrbitalPainter()}catch(err){
   orbitalPainter=null;console.warn('Planet shader unavailable',String(err))
 }
}
function planets(near){
 if(!gl||zoom<.32)return;
 gl.useProgram(cosmoprogram);gl.bindBuffer(gl.ARRAY_BUFFER,cosmobuffer);
 const skip=light?3:1;
 for(let j=0;j<5;j++)gl.disableVertexAttribArray(j);
 at.forEach((a,i)=>{gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,i===2?1:4,gl.FLOAT,false,36*skip,16*i)});
 gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 gl.uniform4f(res,zoom,clock,skip===1?1:1.72,light?31:66);gl.uniform4f(viewport,W,H,min(W,H),animD);
 gl.uniform3f(look,panX,panY,mag);gl.uniform3fv(cam,floatLens());
 let offset=near?Math.ceil(baseCount/skip):0;
 gl.drawArrays(gl.POINTS,offset,Math.max(0,Math.floor((near?universe.length/9:baseCount)/skip)-offset))
 if(near&&orbitalPainter&&zoom>.52)paintOrbit()
}
function core(){
 gl.useProgram(pr);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.blendFunc(gl.ONE,gl.ONE);
 ['tree','bulb','disk','dust','seed'].forEach((name,i)=>{let a=gl.getAttribLocation(pr,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,4,gl.FLOAT,false,80*stepStars,16*i)})
}
function detail(c){
 if(zoom<.42)return;
 let [x,y,z]=floatLens(),sz=min(W,H),s=S(.42,.89,zoom),q=clock*.52;
 c.save();c.globalCompositeOperation='lighter';
 if(!gl){
  for(let j=0;j<universe.length;j+=72){
   const d=universe[j+2]-z;if(d<.3||universe[j+8])continue;
   let xx=M+sz*(universe[j]-x)/d,yy=.5*H+sz*(universe[j+1]-y)/d;
   if(xx<0||yy<0||xx>W||yy>H)continue;
   let r=clamp(universe[j+3]*sz/(d*1200),.32,3.2);
   c.globalAlpha=clamp(universe[j+7]*s*1.15);
   dot(c,xx,yy,r,(j%4===0)?icy[v]:'#9fbfff')
  }
 }
 for(let [cx,cy,cz,r,col] of [[...lens,1.34,'#ffdba0'],[.307*W/sz*4.2,.188*H/sz*4.2,4.2,.57,'#9fc5ff'],[.382*W/sz*11,-.26*H/sz*11,11,.47,'#ffc68c']]){
  let d=cz-z;if(d<.2)continue;
  let xx=M+sz*(cx-x)/d,yy=H*.5+sz*(cy-y)/d,rr=r*sz/d;
  c.globalAlpha=s*S(.21,.67,d);
  halo(c,xx,yy,rr*.71,col,.136,.61,.31);
  halo(c,xx,yy,rr*.158,'#fff4dc',.23,.83);
  glint(c,xx,yy,min(6,rr*.034),'#ffffed',.44+.15*sin(q),.22);
 }
 c.restore();
}
function coast(dt){
 if(!zoom)forward=goal=0;
 if(zoom>.02&&zoom<.9999&&way===0)goal*=exp(-dt*3);
 if(reduce.matches)forward=goal;else forward+=(goal-forward)*(1-exp(-dt*4.9));
 if(abs(goal-forward)<1e-5)forward=goal;
}
function advance(x){
 if(zoom<.76||!way||abs(x)<.00001)return;
 goal=clamp(goal+x);
 act.textContent=goal>.30?'下滑远眺 · 轻点返回':'上滑穿越星系 · 轻点返回'
}

// A small opaque pass after the star clouds. The sphere, ring plane, ring
// shadow and terminator are analytic. Only their projected tiles are shaded,
// never a full-screen ray march. All views use the same seeded grain atlas.
let orbitalPainter;
function initOrbitalPainter(){
 const shader=gl.createProgram();
 const vert=`
 attribute vec2 corner;
 uniform vec4 tile;
 uniform vec4 optics;
 varying highp vec2 point;
 void main(){
  point=corner*optics.x;
  vec2 p=tile.xy+point*tile.zw;
  gl_Position=vec4(p.x,-p.y,0.,1.);
 }`;
 const frag=`
 precision highp float;
 varying highp vec2 point;
 uniform vec4 optics;  // half tile, radial pixel, opacity, class
 uniform vec4 orbit;   // angle, tangent of ring inclination, spin and time
 uniform vec3 sun;
 uniform sampler2D grain;
 float rim(float a,float b,float x){return 1.-smoothstep(a,b,x);}
 vec3 tex(vec2 p){return texture2D(grain,p*(1./256.)).rgb-.5;}
 // Project noise from a rotating tangent basis. Different views of the
 // same hemisphere stay registered during pinch, pan and orbital motion.
 vec3 relief(vec3 n,float scale){
   // Rotate the projection at each octave so no shared planar distortion
   // can streak along a limb. Five filtered taps even on a 5x close-up.
   vec3 p=n*scale;
   vec3 a=tex(p.xy+vec2(.48,.57)*p.z);
   vec3 b=tex(vec2(p.y-p.z,p.x+.45*p.z)*1.97+17.1);
   vec3 c=tex((p.xz-.64*p.y)*5.73+32.1);
   vec3 d=tex(vec2(p.x-p.y,p.y+p.z)*9.3+97.);
   vec3 e=tex((p.xy-.61*p.z)*35.87-27.);
   return a*.68+b*.47+c*.33+d*.22+e*.13;
 }
 // Warm giant. A broad C ring, dense B ring and thin outer strands.
 float density(float d,float aa){
   float t=tex(vec2(54.*d,103.)).x;
   float strands=tex(vec2(207.*d,155.)).g;
   float col=.77+.28*t+.10*strands+.043*sin(83.*d)*rim(.01,.055,aa);
   float band=smoothstep(1.19-aa,1.42+aa,d)*.38+
       smoothstep(1.42-aa,1.46+aa,d)*.57;
   band*=rim(2.15-aa,2.168+aa,d);
   band*=1.-.92*smoothstep(1.765-aa,1.784+aa,d)*rim(1.836-aa,1.85+aa,d);
   band*=1.-.68*smoothstep(2.074-aa,2.079+aa,d)*rim(2.094-aa,2.10+aa,d);
   return clamp(col*band+.115*rim(.009,.017+aa,abs(d-2.265)),0.,1.);
 }
 void main(){
   float type=optics.w;
   bool amber=type<.5;
   bool ocean=type>.5&&type<1.5;
   bool ember=type>1.5&&type<2.5;
   float aa=optics.y;
   float q=length(point);
   if(q>(amber?2.36:1.22)+aa)discard;
   vec2 w=vec2(cos(orbit.x),sin(orbit.x));
   vec2 r=vec2(dot(w,point),dot(vec2(-w.y,w.x),point));
   vec3 n=vec3(r,sqrt(max(0.,1.-q*q)));
   float tilt=orbit.y;
   vec3 pole=normalize(vec3(0.,1.,-1./tilt));
   float h=dot(n,pole);
   vec3 l=normalize(vec3(dot(w,sun.xy),dot(vec2(-w.y,w.x),sun.xy),sun.z));
   float mu=dot(n,l),day=smoothstep(-.145,.22,mu);
   vec3 color=vec3(0.);
   vec3 air=amber?vec3(1.,.74,.39):(ocean?vec3(.27,.84,1.):vec3(1.,.21,.064));
   if(type>2.5)air*=.18;
   float ring=0.;
   vec3 reflected=vec3(0.);
   if(amber){
      vec3 j=vec3(r,r.y*tilt);
      float d=length(j);
      float size=aa*(1.+.53*tilt);
      ring=density(d,size);
      // Obscure the far side and project the giant's penumbra over the rings.
      if(j.z<0.)ring*=smoothstep(1.-aa,1.+aa,q);
      float u=dot(l,j);
      float shadow=u<0.?smoothstep(.93,1.045,length(j-u*l)):1.;
      reflected=mix(vec3(.64,.44,.31),vec3(1.,.89,.68),
        clamp(.47+.28*cos(d*21.)+tex(vec2(75.*d,68.)).g*.46,0.,1.));
      reflected*=mix(vec3(.14,.109,.127),vec3(1.04,1.01,.98),shadow);
   }
   if(q<1.+aa){
      float cs=cos(orbit.z),sn=sin(orbit.z);
      vec3 local=vec3(n.x,h,dot(n,vec3(0.,-pole.z,pole.y)));
      vec3 g=vec3(local.x*cs-local.z*sn,local.y,local.x*sn+local.z*cs);
      float edge=pow(1.-n.z,2.);
      vec3 diffuse=vec3(0.),emit=vec3(0.);
      if(amber){
         vec3 wind=relief(g*vec3(.62,1.6,.62),6.1);
         float lat=h+.037*wind.y+.015*wind.x;
         float band=tex(vec2(lat*12.2,32.)).r*.77+tex(vec2(lat*34.,62.)).g*.55+
             .19*sin(lat*23.+1.2)+.11*sin(lat*64.)+.12*wind.z;
         float swirl=tex(vec2(lat*115.,n.x*2.)).x;
         diffuse=mix(vec3(.61,.337,.203),vec3(1.,.918,.744),
                   smoothstep(-.61,.58,band+.105*swirl));
         diffuse=mix(diffuse,vec3(.56,.40,.28),.53*smoothstep(.66,1.,abs(h)));
         float t=-h/dot(l,pole);
         if(t>0.)diffuse*=1.-.72*density(length(n+t*l),max(aa*2.,.007));
      }else if(ocean){
         vec3 land=relief(g,4.24);
         float d=land.x+.14*land.z;
         float ice=smoothstep(.04,.137,d+.88*smoothstep(.53,.96,abs(h)));
         vec3 sea=vec3(.014,.084,.215)+vec3(.024,.28,.36)*smoothstep(-.37,.1,d);
         diffuse=mix(sea,vec3(.62,.843,.892)+.54*land.y,ice);
         float reflection=pow(max(dot(reflect(-l,n),vec3(0.,0.,1.)),0.),55.);
         diffuse+=vec3(.81,.92,1.)*reflection*(1.-ice);
         vec3 winds=relief(g*vec3(1.18,1.75,1.)+land*.097,5.72);
         float clouds=smoothstep(.04,.53,winds.z+winds.x*.26);
         diffuse=mix(diffuse,vec3(.97,.99,1.),clouds*.83);
         float lat=h+.067*land.g+.025*sin(16.*g.x+orbit.w*.36)-.53;
         float curtain=tex(vec2(44.*g.x,orbit.w*.43)).g;
         float aurora=exp(-abs(lat)*18.)*(.54+.64*curtain);
         emit=mix(vec3(.08,1.,.68),vec3(.42,.09,.84),smoothstep(-.02,.089,lat))
           *aurora*(1.-day)*(.84+.146*sin(orbit.w*.85+g.x*19.));
      }else{
         vec3 rock=relief(g,4.61);
         vec3 ore=relief(g*2.73+rock*.087,5.16);
         float crag=.73*rock.z+.64*ore.x;
         diffuse=mix(vec3(.141,.068,.08),vec3(.68,.355,.279),
             smoothstep(-.45,.58,crag));
         if(ember){
            float crack=abs(rock.g+.34*ore.g+.37*rock.r);
            float fissure=exp(-crack*29.)*smoothstep(-.11,.3,rock.r);
            float lake=smoothstep(.29,.52,rock.x-.47*ore.z);
            float heat=clamp(.94*fissure+lake,0.,1.);
            emit=vec3(1.,.087,.015)*(heat+sqrt(heat)*.37)+
                  vec3(.32,.64,.18)*heat*heat*(.96+.04*sin(orbit.w*2.+27.*rock.g));
         }else{
            diffuse=vec3(.58,.53,.48)*(.89+crag+rock.r*.29);
            if(type>3.5)diffuse*=vec3(.89,1.16,1.48);
         }
      }
      float direct=day*(.13+.91*sqrt(max(mu,0.)));
      vec3 ambient=vec3(.036,.046,.09)*(.54+edge*.77);
      color=diffuse*(ambient+direct)+emit+vec3(.008,.011,.028);
      color+=air*edge*clamp(.51+1.21*mu,.035,.98);
      if(ocean)color+=air*.234*day;
   }
   float disc=rim(1.-aa,1.+aa,q);
   float mist=exp(-max(0.,q-1.)*28.)*clamp(.28+mu,.025,.68);
   vec4 sphere=vec4(color*disc+air*mist*(1.-disc),disc);
   vec4 rgba=mix(sphere,vec4(reflected,1.),ring);
   gl_FragColor=rgba*optics.z;
 }`;
 for(const [kind,s] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
   const sh=gl.createShader(kind);
   gl.shaderSource(sh,s);gl.compileShader(sh);
   if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
   gl.attachShader(shader,sh);gl.deleteShader(sh)
 }
 gl.linkProgram(shader);
 if(!gl.getProgramParameter(shader,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(shader));
 const seed=rng(1937731),data=new Uint8Array(256*256*4);
 for(let i=0;i<data.length;i++)data[i]=(seed()*256)|0;
 const atlas=gl.createTexture();
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,atlas);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.generateMipmap(gl.TEXTURE_2D);
 const quad=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,quad);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
 const loc={};for(let k of ['tile','optics','orbit','sun','grain'])loc[k]=gl.getUniformLocation(shader,k);
 return {shader,quad,atlas,loc,slot:gl.getAttribLocation(shader,'corner')}
}
function orbitalScene(render){
 const side=min(W,H),far=7.01,depth=floatLens()[2];
 // Focus stays inside the view as the dolly moves. The large-scale stars
 // drift past first, then the planet and its miniature orbital system.
 const f=S(.03,.99,forward),perspective=(far-.77)/(far-depth);
 const x=mix([.724,.273,.708][v],[.525,.373,.627][v],f)*W+side*.019*sin(gal*.72);
 const y=mix([.403,.612,.362][v],[.524,.553,.483][v],f)*H+side*.009*sin(gal*.52);
 const r=side*[.062,.079,.073][v]*perspective;
 const tilt=[-.38,.39,-.51][v]+.087*sin(gal*.33);
 const rise=[2.86,4.13,3.36][v];
 const scene=clock*.022+gal*.13;
 const moons=v===0?[[2.69,.153,.28,.68],[2.53,.094,2.71,.76]]:
 v===1?[[1.81,.254,1.03,.66],[2.53,.111,3.1,-.29]]:
 [[1.78,.25,2.72,.31],[2.26,.088,5.06,.66]];
 function satellites(near){
  for(let i=0;i<moons.length;i++){
    let [dr,sz,a,b]=moons[i];
    a+=scene*(i===0?1.12:.74);
    const z=sin(a);
    if((z>0)!==near)continue;
    const h=tilt+b*(v===0?.04:1),dx=dr*cos(a),dy=dr*z*(v===0?.33:.65);
    render(x+r*(dx*cos(h)-dy*sin(h)),y+r*(dy*cos(h)+dx*sin(h)),r*sz*(1+z*.092),v===1?4:3,h,3.3)
  }
 }
 satellites(false);render(x,y,r,v,tilt,rise);satellites(true)
}
function paintOrbit(){
 const {shader,quad,atlas,loc,slot}=orbitalPainter;
 gl.useProgram(shader);gl.bindBuffer(gl.ARRAY_BUFFER,quad);
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,atlas);
 for(const a of at)gl.disableVertexAttribArray(a);
 gl.enableVertexAttribArray(slot);gl.vertexAttribPointer(slot,2,gl.FLOAT,false,0,0);
 gl.uniform1i(loc.grain,0);
 gl.uniform3f(loc.sun,v===1?.76:-.81,v===2?.29:-.51,v===1?.29:.152);
 const alpha=S(.52,.914,zoom);
 orbitalScene((x,y,r,b,h,tilt)=>{
   const size=r*mag*animD,extent=b===0?2.36:1.235,edge=r*mag*extent+2;
   x=M+(x-M)*mag+panX;y=H*.5+(y-H*.5)*mag+panY;
   if(size<.7||x+edge<0||x-edge>W||y+edge<0||y-edge>H)return;
   gl.uniform4f(loc.tile,x*2/W-1,y*2/H-1,r*mag*2/W,r*mag*2/H);
   gl.uniform4f(loc.optics,extent,min(.36,.81/size),alpha,b);
   gl.uniform4f(loc.orbit,h,tilt,clock*.017+gal*.27,clock);
   gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
 });
 gl.disableVertexAttribArray(slot)
}
function drawOrbitFallback(c){
 if(zoom<=.52)return;
 c.save();c.globalAlpha=S(.52,.914,zoom);
 orbitalScene((x,y,r,b,h,tilt)=>{
    c.save();c.translate(x,y);c.rotate(h);
    const k=b>2?'#b8bfd1':['#e9ba78','#6dcfff','#f77540'][b];
    const side=v===1?1:-1;
    const g=c.createRadialGradient(side*.68*r,-r*.51,.02*r,0,0,1.16*r);
    g.addColorStop(0,'#fffbe5');g.addColorStop(.28,k);g.addColorStop(.72,'#0c0e26');g.addColorStop(1,'#090812');
    function ring(a,b){
      for(const [d,width] of [[1.57,.31],[1.89,.11],[2.03,.09]]){
       c.beginPath();c.ellipse(0,0,r*d,r*d/tilt,0,a,b);
       c.strokeStyle='#ecc993ad';c.lineWidth=r*width*.54;c.stroke()
      }
    }
    if(b===0)ring(Math.PI,TAU);
    dot(c,0,0,r,g);
    if(b<3){
     c.save();c.clip();c.scale(r,r);
     if(b===0){
      for(let n=-9;n<10;n++){
       c.beginPath();c.moveTo(-1,n*.1);c.quadraticCurveTo(0,n*.11+.45,1,n*.1);
       c.lineWidth=n%3===0?.06:.03;
       c.strokeStyle=n%2?'#fff4cf36':'#56240240';c.stroke()
      }
     }else{
      const rand=rng(b*5751),offset=sin(gal*.41+clock*.021)*.24;
      c.lineCap='round';
      for(let n=0;n<48;n++){
       let x=1.5*rand()-.75+offset,y=1.5*rand()-.75;
       const wind=rand()*TAU;
       c.beginPath();c.moveTo(x,y);
       for(let j=1;j<=23;j++){
        x+=(rand()-.5)*.095+.019*cos(wind);
        y+=(rand()-.5)*.076+.019*sin(wind);
        c.lineTo(x,y)
       }
       if(b===1){
        c.lineWidth=.08+rand()*.1;c.strokeStyle='#dcf4ff13';c.stroke();
        c.lineWidth=.032;c.strokeStyle='#dcf4ff26';c.stroke()
       }else{
        c.lineWidth=.052;c.strokeStyle='#e573361f';c.stroke();
        c.lineWidth=.007;c.strokeStyle='#ff792db7';c.stroke()
       }
      }
      if(b===1){
       c.beginPath();c.moveTo(-1,.53);
       for(let j=-1;j<.26;j+=.018)c.lineTo(j,.5+sqrt(1-j*j)*.23+.032*rand()+.017*sin(16*j+clock*.3));
       c.lineWidth=.115;c.strokeStyle='#37fce822';c.stroke();
       c.lineWidth=.033;c.strokeStyle='#37fce88d';c.stroke()
      }
     }
     c.restore()
    }
    if(b===0)ring(0,Math.PI);c.restore()
 });
 c.restore()
}

// The constellation overlay sits on a separate 2D layer. Remove only the
// opaque disks here so distant stars cannot shine through an eclipsing limb.
function maskOrbit(c){
 if(zoom<=.52)return;
 if(!gl||!orbitalPainter){drawOrbitFallback(c);return}
 c.save();c.globalCompositeOperation='destination-out';c.globalAlpha=S(.52,.914,zoom);
 c.fillStyle='#000';c.beginPath();
 orbitalScene((x,y,r)=>{c.moveTo(x+r,y);c.arc(x,y,r,0,TAU)});
 c.fill();c.restore()
}
