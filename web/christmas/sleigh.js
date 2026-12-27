/* The midnight post. All coordinates are relative to the sleigh's gold keel.
   Rasterize the painted parts once. The rig and reins move independently. */
(() => {
'use strict';
const {sin,cos,PI}=Math, tau=PI*2;
const ink='#56212c', cream='#fff4cc', gilt='#ffdb7a';
const trim=['#fff9c6','#ffcb54','#b15113','#ffdf80'];
const fur=['#fffde9','#fff2d1','#dfb3ac','#ac7891'];
const vel=['#ff8b62','#da1e28','#9a1029','#560e2b'];
let c;
function linear(x,y,X,Y,colors){
 const g=c.createLinearGradient(x,y,X,Y);
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
 return g;
}
function ball(x,y,r,colors){
 const g=c.createRadialGradient(x-r*.28,y-r*.36,r*.03,x,y,r);
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
 return g;
}
function finish(f,s,w){
 if(f){c.fillStyle=f;c.fill()}
 if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke()}
}
function oval(x,y,r,b,f,s,w=1,theta=0){
 c.beginPath();c.ellipse(x,y,r,b,theta,0,tau);finish(f,s,w);
}
function pen(d,f,s,w=1){
 const p=new Path2D(d);
 if(f){c.fillStyle=f;c.fill(p)}
 if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke(p)}
}
function wire(d,s,w=1){pen(d,null,s,w)}
function at(x,y,a,fn){
 c.save();c.translate(x,y);c.rotate(a);fn();c.restore();
}
function star(x,y,r,color){
 c.beginPath();c.moveTo(x,y-r);
 c.quadraticCurveTo(x+.08*r,y-.08*r,x+.77*r,y);
 c.quadraticCurveTo(x+.08*r,y+.08*r,x,y+r);
 c.quadraticCurveTo(x-.08*r,y+.08*r,x-.77*r,y);
 c.quadraticCurveTo(x-.08*r,y-.08*r,x,y-r);
 finish(color);
}
function pearl(x,y,r){oval(x,y,r,r,ball(x,y,r,trim),'#99400b',.8);oval(x-r*.37,y-r*.48,r*.22,r*.17,'#fff')}
function gift(x,y,w,h,a,shade){
 at(x,y,a,()=>{
   c.fillStyle=linear(0,0,w,h,shade);c.fillRect(0,0,w,h);c.fillRect(-1,-2,w+2,8);
   c.fillStyle='#670e3833';c.fillRect(0,6,w,2);
   const ribbon=linear(w*.36,0,w*.59,0,trim);
   c.fillStyle=ribbon;c.fillRect(w*.36,-2,w*.23,h+2);
   for(let i of [-1,1]){
     oval(w*.47+i*6,-6,7,3,null,'#f8b442',3,i*-.6);
     oval(w*.47+i*6,-6,7,3,null,cream,.8,i*-.6);
   }
   pearl(w*.47,-3,3.6);
 });
}
function parcelBag(){
 c.save();
 c.clip(new Path2D('M-172 -160H-35V-29H-113Q-131 -34 -143 -75L-157 -86Z'));
 pen('M-141 -31 Q-170 -84 -124 -109 L-141 -133 Q-120 -141 -115 -131 Q-97 -151 -88 -129 L-104 -108 C-36 -97 -69 -46 -76 -30Z',linear(-138,-105,-102,-54,['#ed5950','#93204d','#510f3b']),ink,2);
 wire('M-125 -110Q-112 -114 -102 -108','#ffbe46',5);
 gift(-147,-105,36,48,-.18,['#83eecb','#006d62','#084761']);
 gift(-106,-106,37,45,-.14,['#fff588','#ea8124','#cf4131']);
 gift(-134,-72,53,40,-.21,['#e57071','#9a1933']);
 c.restore();
}
// An iris in shadow below the lid, with warm reflected light from the sleigh.
function eye(x,y,zoom,color,blink,lashes=false){
 at(x,y,-.07,()=>{
   c.scale(zoom,zoom);
   if(blink){
     wire('M-8 2Q-1 -5 7 1','#6b2c25',3);
     wire('M-10 -1l-3 -2 M-10 3l-3 1','#ac4934',1.1);
     return;
   }
   const line='M-8 1C-9 -10 3 -14 7 -4Q10 3 6 7C2 10 -8 9 -8 1';
   pen(line,linear(0,-8,0,7,['#d0b9bd','#fff8ec','#fff5d6']),'#b65b43',.8);
   oval(.9,.2,6.4,8.4,linear(0,-6,0,9,['#160f21','#322032',color]),'#431b29',.65);
   oval(.8,-.6,4.9,6,'#20152b');
   wire('M-3 5Q0 9 4 6',color,1.1);
   oval(-2.2,-3.2,2.5,2.7,'#fffcf3');oval(3.6,2.7,1.25,1.25,'#fffbd9');
   pen('M-9 2C-11 -11 5 -16 8 -2C4 -12 -7 -9 -9 2','#4c1a1e');
   if(lashes)pen('M-6 -7Q-9 -5 -12 -9Q-12 -4 -8 -4Q-10 -2 -13 -4Q-11 0 -8 -1Z','#451327');
 });
}
function santa(){
 // Wool cap flops behind him. Peach bounce light under the brim.
 pen('M-56 -136 C-66 -157 -95 -140 -94 -153 C-71 -208 -8 -198 5 -152Z',linear(-51,-192,-36,-143,vel),ink,1.6);
 wire('M-86 -162 Q-65 -185 -43 -182 M-75 -155 Q-61 -167 -53 -162','#ffce8d',1.6);
 oval(-95,-146,14,15,ball(-95,-146,15,fur));
 oval(-68,-129,14,22,ball(-68,-129,22,fur));
 oval(-33,-69,54,51,ball(-33,-69,54,vel),ink,1.5);
 pen('M-34 -91L-13 -94L-16 -33L-31 -34Z',linear(-34,-80,-13,-80,fur));
 at(6,-80,.34,()=>{
   oval(12,1,36,16,linear(0,-17,1,18,vel),ink,1.5);
   oval(40,-1,8,19,linear(38,-18,41,17,fur));
   oval(55,-4,14,13,ball(55,-4,14,['#88ca88','#20604c','#122f34']));
   oval(53,-14,10,5,'#407962',null,1,.25);
 });
 // Cheek planes and warm reflected light around the ears.
 oval(-26,-125,43,41,ball(-21,-125,48,['#fff4b9','#ffbc7f','#e87151','#a63a36']),ink,1);
 oval(-64,-123,10,12,ball(-64,-123,12,['#ffbc84','#d84b3d']));
 wire('M-70 -124Q-68 -133 -61 -126Q-67 -127 -65 -120','#c74933',1.8);
 pen('M-65 -146C-75 -120 -58 -126 -58 -111Q-57 -102 -73 -107C-68 -95 -79 -92 -83 -95Q-84 -81 -66 -81Q-68 -71 -56 -68C-36 -64 -45 -51 -52 -52Q-35 -45 -24 -58C-12 -49 4 -54 4 -65Q25 -67 22 -83Q39 -93 22 -104L18 -123Q-4 -94 -47 -116Q-58 -126 -49 -146Z',linear(-22,-120,-42,-51,fur),'#b06559',1.2);
 pen('M-53 -112Q-53 -99 -69 -102Q-65 -93 -74 -89Q-60 -83 -54 -93C-59 -73 -29 -79 -42 -60Q-26 -60 -23 -75Q-14 -60 -5 -65Q-15 -66 -2 -83C9 -78 19 -86 18 -101Z',linear(-38,-108,-25,-65,['#d99983','#ffeaca','#fffce9']));
 wire('M-59 -106Q-79 -95 -61 -92 M-48 -81Q-46 -74 -33 -73 M3 -80Q20 -80 21 -90','#fffde6',1.8);
 oval(-13,-99,16,12,'#802538');
 pen('M-27 -98Q-11 -106 2 -101Q-6 -83 -20 -91Z','#4d132b');
 pen('M-22 -92Q-14 -98 -6 -92Q-13 -85 -22 -92','#ff766b');
 for(const x of [-43,7]){
   oval(x,-117,16,12,ball(x,-117,16,['#fc6761','#f87055','#f8785300']));
   oval(x-3,-119,3,1.4,'#ffe08c');
 }
 wire('M-60 -125L-44 -120 M-20 -120Q-14 -126 -10 -120','#ffdd86',2);
 for(const [x,d] of [[-32,1],[2,-1]]){
   eye(x,-132,.87,'#41b8bb',false);
   at(x,-145,.14*d,()=>{
     c.scale(d,1);
     pen('M-13 6C-10 -4 -3 -5 6 -4Q12 -3 9 2Q5 6 0 2Q-7 -1 -13 6',linear(0,-5,0,4,['#fffdf2','#fff1cc','#d89271']));
   });
   oval(x,-118,13,9,'#ffeaa247','#a65021',2.4,-d*.15);
   oval(x,-119,13,9,null,'#fff3a3',1.45,-d*.15);
   wire('M'+(x-10)+' -119q1 -4 6 -5','#fffef0',1.8);
 }
 for(const i of [-1,1]){
   c.save();c.translate(-14,-112);c.scale(i,1);
   pen('M-2 3C3 -7 14 -2 22 1Q30 4 34 -5C39 8 27 17 17 15Q6 15 -2 3',linear(0,-3,0,16,fur),'#b5796366',.8);
   pen('M3 4C10 -2 23 13 32 3Q29 13 17 10Q7 4 3 4','#fffbe9');
   c.restore();
 }
 oval(-14,-115,12,9,ball(-14,-115,12,['#ffdf9e','#ff7655','#b63530']));
 oval(-18,-118,3.6,1.8,'#fff6cc',null,1,-.29);
 at(-25,-156,.06,()=>{
   pen('M-43 5 Q-44 -16 -19 -16 Q37 -21 41 0 Q47 17 31 12 Q-1 4 -32 16 Q-43 20 -43 5',linear(0,-15,2,14,fur),'#bf7b6b',1);
   for(let i=0;i<11;i++)oval(-36+i*7,-6-sin(i*.3)*6,7,5,'#fff7dd');
 });
 pen('M-58 -157Q-69 -152 -76 -166L-70 -165L-69 -170Q-59 -169 -56 -161Q-48 -173 -37 -170L-39 -166L-34 -164Q-42 -154 -58 -157',linear(-59,-169,-56,-156,['#5db079','#15453d']),gilt,.5);
 for(const [x,y] of [[-60,-160],[-53,-161],[-57,-155]]){
   oval(x,y,4,4,ball(x,y,4,vel));oval(x-1,y-1,.95,.9,'#fff4da');
 }
}
function wink(){
 oval(-32,-134,9,8,linear(0,-141,0,-125,['#f9b576','#ffcb8c','#ffa871']));
 eye(-32,-134,.85,'',true);
}
function sleeve(){
 oval(-1,-16,17,26,linear(-17,-16,16,-16,vel),ink,1.2);
 wire('M-11 -15Q-5 -23 12 -24','#ff8559',1.6);
 oval(0,-34,19,8,linear(-17,-35,16,-36,fur));
 const mitten=ball(0,-50,18,['#74c889','#277754','#103742']);
 oval(-1,-52,14,17,mitten,ink,1);
 oval(10,-49,10,6,mitten,null,1,-.94);
 wire('M-12 -54Q-8 -70 3 -66 M-13 -44Q-4 -39 8 -44','#aae3a0',1.4);
 for(let k=0;k<6;k++)at(-2,-54,tau*k/6,()=>wire('M0 0V-8M-2 -6L0 -4L2 -6',cream,1));
 pearl(-2,-54,2);
}
function lantern(){
 wire('M81 -80Q91 -85 89 -100Q88 -108 83 -103Q80 -98 87 -98',gilt,2.3);
 pen('M78 -103H98L95 -87H80Z',ball(88,-95,10,['#fffbe4','#ffea82','#ff9220']),ink,1.5);
 wire('M84 -103V-88 M93 -103V-88 M78 -88H97','#943f20',1.5);
 pen('M75 -102L88 -111L101 -102Z',linear(77,-105,100,-105,teams[1]),gilt,1.4);
 pearl(88,-111,2.6);
 star(88,-96,7,'#ffffdb');
}
function boat(){
 // Forged runners, curlicues, holly enamel and gilded gunwale.
 const runner='M-157 -14 C-178 -15 -172 0 -144 0 L39 0 C113 0 119 -54 95 -50 C72 -46 92 -27 94 -40 M-62 -35 Q-60 -4 -91 0 M5 -37 Q1 -13 28 0';
 wire(runner,'#8d301b',7);
 wire(runner,linear(0,-19,0,4,trim),4.7);
 const hull='M-156 -88 C-116 -83 -105 -45 -36 -54 S35 -95 85 -82 C63 -63 97 -9 7 -13 L-94 -13 Q-136 -9 -140 -60Z';
 pen(hull,linear(-33,-74,-34,-11,vel),'#852d1c',5);
 wire(hull,linear(-29,-83,-32,-6,trim),4.3);
 wire('M-153 -89 C-107 -74 -105 -44 -36 -53 Q15 -57 53 -79 Q67 -85 86 -83','#fff2aa',2.4);
 for(let [x,y] of [[-155,-88],[84,-83]])pearl(x,y,6);
 wire('M-117 -44 Q-88 -22 -50 -33 Q25 -36 64 -64 Q59 -30 10 -28 Q15 -40 28 -31 M-92 -44 Q-92 -25 -108 -31','#ffcb5e',2.2);
 wire('M-106 -21L2 -21','#f99646',1.3);
 for(let i=0;i<7;i++)pearl(-96+i*15,-25,1.8);
 oval(-41,-39,20,19,linear(-41,-59,-40,-21,trim),'#9f4020',1.2);
 oval(-41,-39,15,15,ball(-41,-39,15,['#62aa7a','#06544d','#053043']),cream,.8);
 star(-41,-39,14,gilt);star(-41,-39,8,'#fffbe7');
 for(let i of [-1,1])star(-41+31*i,-40-2*i,5,cream);
}
const coats=[
 ['#ffe2a1','#ed9c54','#b45426','#70342c'],
 ['#ffdda4','#bb6b3d','#803832','#4d2636'],
 ['#fff4c6','#ffc770','#d06e31','#8d3620'],
];
const teams=[['#febaaa','#d51934','#770f42'],['#b7f3c3','#1e8f80','#153761'],['#ff9d72','#e12a2a','#a00c29']];
function body(i){
 const tone=coats[i],silk=teams[i];
 // Flag tail, rounded fawn body and contrasting breast.
 pen('M-27 -2 Q-52 -6 -49 -23 Q-28 -25 -24 -6Z',linear(-36,-24,-43,-4,fur),tone[3],1);
 pen('M-26 -1 Q-47 -11 -46 -23 Q-28 -20 -26 -1',linear(-40,-21,-39,-5,tone));
 pen('M-35 1 C-36 -20 -15 -23 -4 -19 C12 -13 7 -53 30 -46 C49 -38 42 -4 29 9 C17 24 -30 30 -35 1',linear(-2,-23,-6,23,tone),tone[3],1.6);
 pen('M-18 14 Q-4 8 10 5 Q20 0 22 -24 L40 -34 Q50 -15 38 -13 L43 -14 Q38 7 24 9 Q10 21 -18 14',linear(26,-21,36,12,fur));
 for(let [x,y] of [[-24,-10],[-16,-13],[-13,-6],[-5,-9],[-20,-4]])oval(x,y,2.8,1.9,cream);
 const belt='M-6 -18 Q-18 -6 -8 19 M-9 0 L22 -10';
 wire(belt,tone[3],7);wire(belt,linear(-6,-13,-9,12,silk),5);
 pearl(-11,0,4);
 // A two-tailed scarf and sleigh bell.
 pen('M10 -28 C-12 -20 -5 -39 -36 -31 L-28 -25 L-38 -19 C-12 -27 -11 -13 14 -16Z',linear(-4,-34,-7,-16,silk));
 wire('M-24 -30l-3 8',gilt,2);
 pen('M11 -31 Q26 -21 47 -28 L48 -19 Q33 -10 8 -20Z',linear(8,-24,45,-20,silk),tone[3],1.5);
 wire('M10 -21Q28 -12 46 -20',gilt,1.7);
 pearl(34,-12,6.5);
 wire('M34 -6L33 -10','#692a15',1.5);
}
function head(i){
 const tone=coats[i];
 // Asymmetric branched velvet antlers and pink ears.
 for(let side of [1,-1]){
   c.save();c.scale(side,1);
   const ant=i===1?'M12 -18Q7 -35 22 -53 M14 -42 Q24 -39 28 -45 M12 -35 Q4 -40 6 -49':
    'M12 -17 C8 -44 32 -34 33 -54 M15 -34 Q7 -43 14 -52 M28 -42 Q19 -46 23 -55';
   wire(ant,'#542733',7);wire(ant,linear(11,-55,6,-26,['#fff4be','#dc9249','#85371e']),5);
   pen('M20 -12 Q25 -29 47 -25 Q44 -4 21 -5Z',linear(28,-26,38,-8,tone),tone[3],1.3);
   pen('M23 -10 Q27 -20 42 -22 Q40 -9 23 -10',linear(35,-22,38,-10,['#ffce99','#ec7263']));
   c.restore();
 }
 const p='M-31 0 C-32 -24 -9 -35 13 -28 C38 -22 39 13 20 19 C0 31 -31 27 -31 0';
 pen(p,ball(0,-3,34,tone),tone[3],1.6);
 pen('M-16 -24 Q-10 -35 6 -33 L3 -38 Q16 -37 18 -22 Q10 -27 4 -23 L6 -19 Q-3 -23 -16 -17 L-12 -23Z',linear(0,-34,0,-16,tone));
 for(let [x,y] of [[0,-17],[6,-15],[-6,-15]])oval(x,y,1.8,2.6,cream);
 oval(-21,7,10,6,ball(-21,7,11,['#ffaba1','#f58166','#f5675200']));
 oval(25,5,8,6,ball(25,5,10,['#ffaba1','#f58166','#f5675200']));
 oval(9,12,21,13,linear(7,1,9,26,fur));
 if(i===1)wire('M8 10V14Q14 17 19 11M8 14Q5 17 -1 13','#733032',1.8);
 else{
   pen('M-1 13Q9 17 19 11C16 23 4 26 -1 13','#521e29');
   pen('M4 18Q9 15 14 18Q9 24 4 18','#ff7a75');
 }
 for(const [x,scale] of [[-10,1.11],[20,.95]]){
   eye(x,-1,scale,['#da8744','#79c5ad','#91bede'][i],false,i===1&&x<0);
   at(x-1,-14,x<0?-.31:.34,()=>pen('M-6 1Q-2 -4 5 -1Q7 0 5 1Q-2 0 -6 2',tone[3]));
 }
 for(const [x,y] of [[-22,5],[-18,9],[-25,9],[26,7],[30,5]])oval(x,y,1.25,.87,'#ffeeb4');
 const gloss=i===2?['#fff092','#ff6255','#ed1820','#9d1331']:['#ce8059','#6a3634','#3c1a2c'];
 oval(9,6,8.8,6.8,ball(9,6,8.8,gloss),i===2?'#ffe48a':tone[3],1);
 oval(6,3,3,1.7,'#fff8cd',null,1,-.35);
 if(i===1){
   at(-24,-25,-.38,()=>{
     pen('M0 0Q-16 -16 -14 -1Q-16 11 0 0Q15 12 13 -2Q14 -15 0 0',linear(0,-8,0,7,vel),ink,1);
     wire('M-10 -5Q-6 -4 -1 0L9 -4','#ffb682',1.3);
     pearl(0,0,4);
   });
 }
}
function leg(i,far){
 const t=coats[i],color=far?t[3]:t[2];
 pen('M-9 -4 Q-12 3 -3 17 L-2 27 L5 27 Q4 18 8 11 Q12 -2 5 -4Z',
   far?color:linear(-7,0,7,-3,[color,t[1],color]));
 pen('M-3 18L6 19L5 27L-2 27Z',far?'#c5a38a':cream);
 pen('M-3 23L6 24 Q10 28 7 32 L-3 32Z','#412335','#391d28',1);
 wire('M4 25L6 29','#bc8463',1);
}
function shade(){
 const g=c.createRadialGradient(0,0,0,0,0,50);
 for(const [p,x] of [[0,'#fffbcd'],[.06,'#ffed98e0'],[.2,'#ffb54c98'],[.53,'#ff8f3d36'],[1,'#ff843c00']])g.addColorStop(p,x);
 c.fillStyle=g;c.fillRect(-50,-50,100,100);
}
let rig,releaseTimer;
function release(){
 rig=null;
 clearTimeout(releaseTimer);
 releaseTimer=undefined;
}
function paint(){
 // Shared atlas keeps the whole procession on one texture. Leave four
 // units between parts so filtered edges cannot bleed into their neighbours.
 const r=2.5,sheet=document.createElement('canvas');
 sheet.width=464*r;sheet.height=418*r;
 c=sheet.getContext('2d');c.scale(r,r);c.lineCap=c.lineJoin='round';
 function sprite(u,v,x,y,w,h,fn){
   c.save();c.translate(u-x,v-y);fn();c.restore();
   return ()=>c.drawImage(sheet,u*r,v*r,w*r,h*r,x,y,w,h);
 }
 const vehicle=sprite(0,0,-180,-205,300,220,()=>{parcelBag();santa();boat();lantern()});
 const winking=sprite(304,99,-46,-144,28,20,wink);
 const arm=sprite(304,0,-23,-74,50,92,sleeve);
 const animals=coats.map((_,i)=>({
   body:sprite(i*114,224,-54,-56,110,90,()=>body(i)),
   head:sprite(i*114,318,-50,-62,102,95,()=>head(i)),
   near:sprite(344,224+i*52,-14,-10,30,48,()=>leg(i,false)),
   far:sprite(378,224+i*52,-14,-10,30,48,()=>leg(i,true)),
 }));
 const glow=sprite(358,0,-50,-50,100,100,shade);
 c=null;
 return {vehicle,arm,animals,glow,winking};
}
function gleam(x,y,rx,ry){
 c.save();c.translate(x,y);c.scale(rx/50,ry/50);rig.glow();c.restore();
}
function run(i,p){
 const a=rig.animals[i];
 // Hind legs kick back as the front hooves reach. Far pair trails by ~75°.
 for(const depth of [0,1]){
   const phase=p+depth*1.3;
   const stretch=sin(phase)*.95;
   const limb=depth?a.near:a.far;
   at(-20+(1-depth)*7,5,.58+stretch,limb);
   at(18+(1-depth)*7,4,-.54-stretch+.21*cos(phase),limb);
   if(!depth)a.body();
 }
 const nod=-.1+.09*sin(p+.8);
 at(31,-43+2.4*cos(p),nod,a.head);
 if(i===2){c.globalAlpha*=.6+.1*sin(p);gleam(41,-38,25,25)}
}
function arc(t,w,h){
 const q=Math.min(1,t/.68),z=Math.max(0,(t-.68)/.32);
 const s=Math.min(w/415,h/482)*(.071+.929*q*q+z*.88);
 const x=w*(.045+.455*(.19*q+.81*q*q*q)+.57*z+.91*z*z);
 const y=h*(.49-.22*Math.pow(1-q,1.4)+.065*sin(2.9*PI*q)*sin(PI*q)-.09*z-.57*z*z);
 const pitch=.087*sin((q-1)*tau*1.35)-.044-.37*z;
 return {x,y,s,pitch};
}
const colors=[['#fff6c6','#ffbb6c','#ffe7b9'],['#fff9c7','#ffbcd4','#f4f4ff'],['#fff7bd','#a8ffef','#c5edff']];
const fract=v=>v-Math.floor(v);
const motes=Array.from({length:142},(_,i)=>({
 drift:sin(i*42.5),clock:fract(7.3*cos(i*45)),vel:2.1+fract(72.3*sin(i*5))*1.6,
 size:1+fract(42*sin(i*27))*2.9
}));
function trail(t,w,h,palette){
 const alpha=c.globalAlpha;
 // Two soft, tapering streams converge at the runners. Tracing the same
 // path in the past keeps the dust suspended as the team surges forward.
 const front=arc(t,w,h),rear=arc(Math.max(0,t-.23),w,h);
 const taper=linear(front.x-96*front.s,front.y,rear.x-186*rear.s,rear.y,[palette[0],palette[1],'#ffcc7500']);
 for(const strand of [-1,1]){
   c.beginPath();
   for(let j=0;j<=25;j++){
     const age=j/25;
     const u=Math.max(0,t-.23*age);
     const {x,y,s}=arc(u,w,h);
     const px=x-s*(96+90*age);
     const py=y+s*(6+strand*age*29*sin(age*9-t*31));
     if(j)c.lineTo(px,py);else c.moveTo(px,py);
   }
   const radius=front.s;
   c.globalAlpha=alpha*.15;c.lineWidth=radius*7;c.strokeStyle=taper;c.stroke();
   c.globalAlpha=alpha*.42;c.lineWidth=radius*1.1;c.strokeStyle=taper;c.stroke();
 }
 for(let i=0;i<motes.length;i++){
   const m=motes[i],age=fract(m.clock+t*m.vel),born=t-age/m.vel;
   if(born<0)continue;
   const {x,y,s}=arc(born,w,h);
   const px=x+s*(12-170*m.clock-108*age);
   const py=y+s*((25+42*age)*m.drift+95*age*age);
   const pulse=.6+.4*cos(91*t+m.clock*35);
   c.globalAlpha=alpha*(1-age)*(.56+.44*pulse);
   const r=(m.size*s+.44)*(.65+.58*pulse);
   if(i%7===0){gleam(px,py,6*r,6*r);star(px,py,r*1.6,cream)}
   else oval(px,py,r*.68,r*.68,palette[i%3]);
 }
 c.globalAlpha=alpha;
}
function cast(i,p){
 return {x:162+138*i+5*cos(p),y:-62-8*i+10*sin(p),p};
}
function caravan(t,s,alpha){
 const phase=t*tau*10;
 const pack=[cast(0,phase),cast(1,phase+1.52),cast(2,phase+3.2)];
 c.globalAlpha=alpha*.58;gleam(19,-74,315,167);gleam(193,-61,312,117);
 c.globalAlpha=alpha;
 let px=55,py=-67;
 for(let i=0;i<3;i++){
   const f=pack[i],ex=f.x-9,ey=f.y,mid=(px+ex)/2;
   for(let j=0;j<2;j++){
     c.beginPath();c.moveTo(px,py+j*5);
     c.quadraticCurveTo(mid,Math.max(py,ey)+20+j*12+sin(f.p)*6,ex,ey);
     c.strokeStyle='#702332';c.lineWidth=3;c.stroke();
     c.strokeStyle=gilt;c.lineWidth=1.65;c.stroke();
   }
   px=ex;py=ey;
 }
 for(let i=2;i>=0;i--){
   const f=pack[i];
   at(f.x,f.y,.105*cos(f.p),()=>run(i,f.p));
   c.globalAlpha=alpha;
   if(s>.16){
     gleam(f.x+34,f.y-11,29,28);
     star(f.x+34,f.y-11,4+2*sin(f.p),cream);
   }
 }
 rig.vehicle();
 if(t>.644&&t<.675)rig.winking();
 gleam(88,-96,23+3*sin(phase*2),22);
 at(-65,-83,-.78+.45*cos(phase*.72),rig.arm);
 gleam(-63,0,172,21);gleam(5,0,116,12);
 for(let [x,y] of [[84,-82],[-40,-39],[-156,-87],[-148,-7],[96,-42]]){
   const v=(1+sin(x+phase*.45))*.5;
   gleam(x,y,42*v+10,42*v+10);star(x,y,4+10*v,'#fffed8');
 }
}
window.drawSleigh=function(ctx,progress,width,height,theme){
 if(progress>=1&&rig)release();
 if(!(progress>0&&progress<1&&width>0&&height>0))return;
 if(!rig){
   rig=paint();
   // A skipped delivery may never request the last frame. Avoid holding
   // the atlas throughout the rest of the visit in that case.
   releaseTimer=setTimeout(release,15000);
 }
 const t=progress,palette=colors[theme]||colors[0];
 const {x,y,s,pitch}=arc(t,width,height);
 c=ctx;c.save();
 try{
   const alpha=c.globalAlpha*Math.min(1,t/.067,(1-t)/.07);
   c.globalAlpha=alpha;
   trail(t,width,height,palette);
   c.translate(x,y);c.rotate(pitch);c.scale(s,s);
   c.lineCap=c.lineJoin='round';
   c.imageSmoothingEnabled=true;
   caravan(t,s,alpha);
   // The post separates from the runner at t=.68. Let the caller
   // own envelope motion, placement, and hit testing from this point.
   const strength=Math.max(0,1-Math.abs(t-.68)/.079);
   if(strength>0){gleam(0,0,128*strength,100*strength);star(0,0,47*strength,'#fffbe0')}
 }finally{c.restore();c=null}
};
})();
