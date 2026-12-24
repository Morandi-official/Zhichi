// Project the flared plastic shell, rolled lip and inset base separately.
// Coordinates are relative to the 202 × 226 selectable silhouette. Keeping
// the airborne poses in a bounded cache avoids per-frame gradient creation.
import {colors} from './grains.js';

const shelf=new Map(),poses=new Map();
let gravel;
const pose=tilt=>Math.round(Math.max(-1,Math.min(1,tilt))*8);
// One projection for both the fill mask and the incoming grains. It follows
// the squash at touchdown and the different width of a two-slot bucket.
export function opening({x,y,w,h,tilt=0}){
 const depth=pose(tilt)/8;
 return {x,y:y+(-31+10*depth)*h/208,rx:66*w/184,ry:(73+12*depth)*.75*h/208}
}
function enamel(index,ready,step){
 const tile=document.createElement('canvas');
 tile.width=208;tile.height=232;
 const g=tile.getContext('2d');
 g.translate(104,116);
 const rgb=parseInt(colors[index].slice(1),16);
 const r=rgb>>16,gc=(rgb>>8)&255,b=rgb&255;
 const shade=(l,green=l,blue=green)=>
  'rgb('+Math.round(r*l)+','+Math.round(gc*green)+','+Math.round(b*blue)+')';
 const sun=shade(1.14),sky=shade(.845,.77,.77),side=shade(.8,.72,.72);
 const edge=ready?'#050203':shade(.57,.47,.46);
 const depth=(step??0)/8,ry=73+12*depth,y=-31+10*depth;
 const x0=88,base=104-4*depth;
 function fill(c){g.fillStyle=c;g.fill()}
 function stroke(c,w){g.lineWidth=w;g.strokeStyle=c;g.stroke()}
 function oval(x,y,rx,ry){
  g.beginPath();g.ellipse(x,y,rx,ry,0,0,2*Math.PI)
 }
 function grad(a,stops){
  for(const [p,c] of stops)a.addColorStop(p,c);
  return a
 }
 function shell(){
  g.beginPath();g.moveTo(-80,y+27);
  g.lineTo(-69,base-56);
  g.bezierCurveTo(-65,base-23,-38,base,0,base);
  g.bezierCurveTo(38,base,65,base-23,69,base-56);
  g.lineTo(80,y+27);g.closePath()
 }
 function lip(){
  g.beginPath();g.moveTo(-85,y-8);g.lineTo(85,y-8);
  g.bezierCurveTo(94,y-8,94,y+18,85,y+18);g.lineTo(-85,y+18);
  g.bezierCurveTo(-94,y+18,-94,y-8,-85,y-8);g.closePath()
 }
 // Paint the outline behind the complete object. The picked bucket has
 // neither the black selection silhouette nor a shadow tied to its bottom.
 if(step===null){
  g.lineJoin='round';
  shell();stroke(edge,18);
  lip();stroke(edge,18);
  oval(0,y+3,x0,ry+5);stroke(edge,18)
 }
 shell();
 fill(grad(g.createLinearGradient(-77,0,77,0),[
  [0,shade(.71,.62)],[.22,side],[.55,shade(.84,.76)],[.8,side],[1,shade(.72,.65)]
 ]));
 lip();fill(grad(g.createLinearGradient(0,y-8,0,y+19),[
  [0,'#657180'],[.45,'#c5c1b5'],[.7,'#8e9aa4'],[1,'#495159']
 ]));
 oval(0,y+6,x0,ry+2);fill(shade(.75,.68));
 // Shading follows the curvature of the rim and a recessed bottom disc.
 g.save();g.translate(0,y);g.scale(1,ry/x0);
 oval(0,0,x0,x0);
 fill(grad(g.createRadialGradient(-5,-8,55,0,0,x0),[
  [0,shade(1.01,.99)],[.48,sun],[.83,sun],[.96,shade(1.09,1.07)],[1,shade(.92,.86)]
 ]));
 oval(0,0,70,70);
 fill(grad(g.createRadialGradient(0,0,61,0,0,70),[
  [0,sky],[.59,shade(.935,.865)],[1,sun]
 ]));
 oval(0,0,66,66);g.clip();
 fill(grad(g.createLinearGradient(-66,-10,66,16),[
  [0,shade(.95,.91)],[.26,shade(.87,.8)],[.64,sky],[1,shade(.84,.76)]
 ]));
 oval(0,82-23*depth,56,53);fill(sun);
 g.restore();
 if(!ready&&step===null){
  g.globalCompositeOperation='source-atop';
  g.fillStyle='#43273d36';g.fillRect(-104,-116,208,232)
 }
 return tile
}

// All 18 colours share a shallow relief mask. The base pigment shows
// through the mask without rerasterizing every grain for each new pot.
function bed(){
 if(gravel)return gravel;
 const tile=document.createElement('canvas');
 tile.width=132;tile.height=112;
 const g=tile.getContext('2d');
 g.ellipse(66,56,65,55,0,0,2*Math.PI);g.clip();
 let seed=66;
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
 for(let j=-1;j<11;j++)for(let i=-1;i<12;i++){
  g.save();g.translate(6+12*i+rand()*7,5+11*j+rand()*7);g.rotate(rand()-.5);
  const w=8+rand()*7;
  g.fillStyle='#321b4558';g.fillRect(-w/2,-2,w,10);
  g.clearRect(-w/2,-6,w,10);
  g.fillStyle=rand()<.35?'#45255427':'#fffbe03b';g.fillRect(-w/2,-6,w,10);
  g.restore()
 }
 return gravel=tile
}

export function drawPail(c,b,x,y,w,h,front=true,tilt=0,lift=0){
 const resting=lift<=0;
 const cache=resting?shelf:poses;
 const step=resting?null:pose(tilt);
 const key=b.color*20+(resting?Number(front):step+8);
 let tile=cache.get(key);
 if(!tile){
  if(cache.size>=36)cache.delete(cache.keys().next().value);
  tile=enamel(b.color,front,step);cache.set(key,tile)
 }
 c.save();
 if(resting){
  c.fillStyle='#39230634';
  c.beginPath();c.ellipse(x-w*.116,y+h*.329,w*.455,h*.347,-.35,0,2*Math.PI);c.fill()
 }
 const sx=w/(resting?202:184),sy=h/(resting?226:208);
 const alpha=c.globalAlpha;
 if(!front&&resting)c.globalAlpha=alpha*.92;
 c.drawImage(tile,x-104*sx,y-116*sy,208*sx,232*sy);
 c.globalAlpha=alpha;
 if(!resting&&b.full>0&&b.qty<b.full){
  const ratio=1-Math.max(0,b.qty)/b.full;
  const mouth=opening({x,y,w,h,tilt});
  const rx=(56+10*ratio)*sx,ry=(45+10*ratio)*sy;
  const level=mouth.y+(68-66*ratio)*sy;
  c.save();c.beginPath();
  c.ellipse(x,mouth.y,mouth.rx,mouth.ry,0,0,2*Math.PI);c.clip();
  c.beginPath();c.ellipse(x,level,rx,ry,0,0,2*Math.PI);
  c.fillStyle=colors[b.color];c.fill();
  if(b.color===4||b.color===11||b.color===12||b.color===13)c.globalAlpha=alpha*.64;
  c.drawImage(bed(),x-rx,level-ry,rx*2,ry*2);
  c.restore()
 }
 // Labels retain their screen size when a pot shrinks to fit the conveyor.
 const n=Math.min(w*(resting ? .24 : .34),h*(resting ? .25 : .31));
 c.font='900 '+n+'px Arial,sans-serif';
 c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
 c.strokeStyle='#040203';c.lineWidth=n*.18;c.fillStyle='white';
 const label=String(b.qty),line=y+h*(resting ? .385 : .475);
 c.strokeText(label,x,line,w*.83);c.fillText(label,x,line,w*.83);
 c.restore()
}

// A small ring of simulation ticks belongs to one pot. Drawing at 30, 60
// or 120 Hz, pausing, resizing, and turning a corner all use the same clock.
// Never keep screen-space targets after the pot disappears or merges.
export const pourTicks=8;
export class GrainTrail {
 constructor(){
  this.rows=Array.from({length:pourTicks+1},()=>({tick:-100,n:0,x:new Uint8Array(3)}))
 }
 collect(tick,n,columns){
  const row=this.rows[tick%this.rows.length];
  row.tick=tick;row.n=n;
  row.x[0]=columns[0];
  row.x[1]=columns[n>>1];
  row.x[2]=columns[n-1]
 }
 pending(tick){
  let n=0;
  for(const row of this.rows)if(tick-row.tick<pourTicks)n+=row.n;
  return n
 }
 draw(c,l,a,tick,color){
  const m=opening(a),cell=l.side/80,top=l.y+l.side-cell*.5;
  for(const row of this.rows){
   const dt=tick-row.tick;
   if(dt>pourTicks)continue;
   const t=dt/pourTicks,side=(1-t)**2;
   const y=top+(m.y-top)*t*t;
   for(let i=0;i<Math.min(row.n,3);i++){
    // Keep the last grains inside the lip, even when a boosted bucket
    // drew sand twenty columns back from the detection edge.
    const seed=(row.tick*7+i*11)%23;
    const dst=m.x+m.rx*(seed-11)/28;
    const src=l.x+cell*(row.x[i]+.5);
    const x=dst+(src-dst)*side,r=cell*(.49+.025*(seed%7)-.12*t);
    c.fillStyle=color;c.fillRect(x-r,y-r,r*2,r*2);
    c.fillStyle=seed%2?'#391a4740':'#ffffff77';c.fillRect(x-r,y-r,r*2,r*.76)
   }
  }
 }
}
