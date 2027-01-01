// Only packaged into the private instrumented fixture. No account, mic,
// camera, media, persistence, remote session or game reward integration.
const board=document.getElementById('board'),ctx=board.getContext('2d',{alpha:false});
const race=game.create(231711,4,true);
const actor=i=>({seat:i,mem:{},alpha:1,now:0,dt:1/60,age:0,rtt:0,sound(){},buzz(){},quality:'high',reduceMotion:false});
const fx=[actor(0),actor(1)],seat=+board.dataset.seat,live=fx[seat];
const track=+board.dataset.track,dt=1/60;
let previous=0,buffer=0,last=-1,first=0,steps=0,draws=0,started=0;
let pending=0,delivered=0,taps=0,steered=0,drift=0,releases=0,star=0,moving=0;
let delay=0,wait=0,failed=0,places=0,overflow=-1,results=0,recap=0,run=0;
const gaps=[],touchToDraw=[];
function act(i,event){
  const cmd=game.touch(game.view(race,i),event,fx[i]);
  if(!cmd)return;
  game.input(race,i,cmd);
  return cmd;
}
function control(e){
  const r=board.getBoundingClientRect();
  const kind=e.type.slice(7),u=performance.now();
  if(e.cancelable)e.preventDefault();
  const cmd=act(seat,{type:kind,id:e.pointerId,x:1280*(e.clientX-r.left)/r.width,y:720*(e.clientY-r.top)/r.height});
  if(!cmd)return;
  if(kind==='down'){
    taps++;
    if(cmd.k==='turn'){
      if(cmd.v)steered++;
      if(cmd.slide)drift++;
      if(!pending)pending=u;
      if(e.timeStamp>0&&u>=e.timeStamp&&u-e.timeStamp<5000)wait=Math.max(wait,u-e.timeStamp);
      delay=race.t+.18;
    }
  }
  if(kind==='up'||kind==='cancel')releases++;
}
for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])board.addEventListener(type,control);
function choose(i){
  act(i,{type:'down',id:1,x:224+372*(track%3),y:209+234*Math.floor(track/3)});
}
function step(){
  if(race.phase==='pick'&&race.t>.8)for(let i=0;i<2;i++)if(race.vote[i]<0)choose(i);
  if(race.phase==='race'||race.phase==='grid'){
    for(let i=0;i<2;i++)if(i!==seat||race.t>=delay)game.input(race,i,game.bot(race,i,dt));
  }
  game.step(race,dt);
  star=Math.max(star,Math.round(1000*(race.p[seat].star||0)));
  moving=Math.max(moving,race.p.filter(p=>p.d>0).length);
  if(started)steps++;
}
function finish(){
  const room={game:'drift',seat,outcome:race.result,players:[{name:'测试甲'},{name:'测试乙'}]};
  document.getElementById('finish').innerHTML=dialog({room,page:'play'},'end');
  const rows=[...document.querySelectorAll('.race-place')];
  places=rows.length;
  recap=+!!document.querySelector('.race-recap');
  results=+!!document.querySelector('[role="dialog"].result');
  overflow=rows.filter(e=>{
    const b=e.getBoundingClientRect();
    return b.left<-.5||b.right>innerWidth+.5||b.height<1||e.scrollWidth>e.clientWidth+1;
  }).length;
}
function frame(t){
  try{
    if(previous>0)buffer+=(t-previous)/1000;
    previous=t;
    let n=0;
    while(buffer+1e-6>=dt&&!race.result&&n<18){step();buffer-=dt;n++}
    if(n||!first){
      first=first||performance.now();
      const state=game.view(race,seat);
      live.now=race.t;live.dt=Math.max(1,n)*dt;
      game.draw(ctx,state,live);live.prev=state;
      const at=performance.now();
      if(started){
        if(last>=0)gaps.push(at-last);
        draws++;last=at;
      }
      if(pending){
        delivered++;
        touchToDraw.push(Math.max(0,at-pending));pending=0;
      }
    }
    if(race.result){finish();return}
    run=requestAnimationFrame(frame);
  }catch{failed=1}
}
window.beginDrive=()=>{started=performance.now();last=-1;return 1};
window.driveReport=stop=>{
  if(stop)cancelAnimationFrame(run);
  const a=race.result?.highlights?.[seat];
  const mg=stop?gaps.slice().sort((a,b)=>a-b):[];
  const q=(v,p)=>Math.round(1000*(v[Math.max(0,Math.ceil(v.length*p)-1)]||0));
  const touch=touchToDraw.slice().sort((a,b)=>a-b);
  return [failed,race.p.length,race.id,race.length||0,Math.round(race.t*1000),race.p[seat].stars||0,
    star,moving,taps,steered,drift,releases,delivered,results,places,overflow,recap,a?.gates||0,a?.stars||0,
    draws,steps,started&&last>=started?Math.round(last-started):0,q(mg,.5),q(mg,.95),q(mg,.99),q(mg,1),
    mg.filter(v=>v>200).length,mg.filter(v=>v>400).length,q(touch,.5),q(touch,.95),q(touch,1),
    Math.round(wait*1000),Math.round(innerWidth),Math.round(innerHeight),Math.round(race.p[seat].d)];
};
run=requestAnimationFrame(frame);
