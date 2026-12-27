import assert from 'node:assert/strict';
import {moods,face,mountCalendar,decorHTML,stickerPose,stickerGrip,moveLayer} from '../web/day-mood.js';

assert.equal(moods.length,10);
assert.equal(new Set(moods).size,10);
const ids=new Set();
for(let i=0;i<moods.length;i++){
 const mine=face(i,true,23),other=face(i,false,23);
 assert.match(mine,/width="23" height="23"/);
 assert.notEqual(mine.match(/points="([^"]+)"/)[1],other.match(/points="([^"]+)"/)[1]);
 for(const svg of [mine,other]){
  const id=svg.match(/<radialGradient id="([^"]+)"/)[1];
  assert(!ids.has(id));ids.add(id);
  assert(svg.includes('url(#'+id+')'));
  assert(!/https?:|foreignObject|<script|<image/.test(svg))
 }
}
for(const i of [null,-1,'0',1.5,10])assert.equal(face(i),'');
assert(!face(0,true,'"><script>').includes('<script>'));

// Exercise the same event delegates as the WebView without a DOM dependency.
const root={firstChild:{}},actions=[];
const days=[
 {date:'2024-02-01',mine:0,peer:6},
 {date:'2024-02-05',mine:null,peer:0},
 {date:'2024-02-09',mine:1,peer:null},
 {date:'2024-02-29',mine:9,peer:8},
 {date:'2024-03-01',mine:1,peer:2}
];
const render=(month,peer='伙伴')=>mountCalendar(root,{month,days,me:'<img src=x>',peer,
 change:t=>actions.push(t),select:t=>actions.push(t)});
const tap=(dataset,disabled=false)=>root.firstChild.onclick({target:{
 closest:()=>({dataset,disabled,hasAttribute:key=>Object.hasOwn(dataset,key.slice(5).replace(/-([a-z])/g,(_,x)=>x.toUpperCase()))})
}});
const count=re=>root.innerHTML.match(re)?.length||0;
render('2024-02');
assert.equal(count(/data-dm-date=/g),29);
assert.equal(count(/class="dm-stamp"/g),58);
assert.equal(count(/<radialGradient/g),6);
assert.equal(count(/<span><\/span>/g),3); // Thursday, weeks start Monday.
assert(!root.innerHTML.includes('<img'));
assert.match(root.innerHTML,/2月1日，&lt;img src=x&gt;，特别开心，伙伴，难过/);
tap({dmDate:'2024-02-29'});
tap({dmNav:'-1'});tap({dmNav:'1'});tap({dmNav:'-1'},true);
assert.deepEqual(actions,['2024-02-29','2024-01','2024-03']);
tap({dmStats:''});
assert.match(root.innerHTML,/dm-stats/);
assert.equal(count(/>1 天/g),6);
tap({dmStats:''});
assert.equal(count(/data-dm-date=/g),29);
render('2023-02','');
assert.equal(count(/class="dm-stamp"/g),28);
render('2022-01');tap({dmNav:'-1'});
assert.equal(actions.pop(),'2021-12');
render('2000-01');tap({dmNav:'-1'});
assert.equal(actions.length,3);

assert.equal(decorHTML(null),'');
const v={color:'#aabbcc',image:'data:image/webp;base64,YWJj',veil:.3,
 stickers:Array.from({length:10},(_,id)=>({id,x:11*id,y:100-id,size:19,angle:-8}))};
const before=structuredClone(v),wall=decorHTML(v);
assert.deepEqual(v,before);
assert.equal((wall.match(/class="dm-sticker"/g)||[]).length,10);
assert.match(wall,/opacity:0.7/);assert.match(wall,/background-color:#aabbcc/);
assert(!/<button|tabindex/.test(wall));
for(const image of ['https://invalid.test/bad','data:image/svg+xml;base64,YWJj','data:image/png;base64,X" onload=alert(1)']){
 const safe=decorHTML({image,color:'red;background:url(https://bad)',stickers:[{id:1,x:'"><script>',y:991,size:-22,angle:380},{id:-1},null]});
 assert(!/script|onload|https:|<img/.test(safe));
 assert.match(safe,/--dm-x:50%;--dm-y:100%;--dm-size:10;--dm-r:180deg/)
}
console.log('Mood calendar passed: 20 faces, leap dates, ownership, stats, month boundaries and local art safety');

// Back-only art from the previous release must retain its original order.
assert.equal(decorHTML(v,'front'),'');
const deck=[{id:0,x:27,y:39,front:false},{id:1,x:71,y:5,front:false},
 {id:2,x:45,y:50,front:false},{id:3,x:64,y:91,front:true}];
const move=(index,op,expected,ids)=>{
 const item=deck[index];
 assert.equal(moveLayer(deck,index,op),expected);
 assert.equal(item,deck[expected]);
 assert.deepEqual(deck.map(k=>k.id),ids);
 assert.deepEqual(deck.map(k=>Number(k.front)),deck.map(k=>Number(k.front)).sort());
};
move(0,'up',1,[1,0,2,3]);
move(1,'down',0,[0,1,2,3]);
move(0,'top',2,[1,2,0,3]);
move(2,'up',2,[1,2,0,3]);
move(2,'bottom',0,[0,1,2,3]);
move(0,'front',3,[1,2,3,0]);
move(3,'bottom',2,[1,2,0,3]);
move(2,'down',2,[1,2,0,3]);
move(2,'front',2,[1,2,0,3]);
assert.deepEqual(deck[2],{id:0,x:27,y:39,front:false});
const layered={...v,stickers:deck},over=decorHTML(layered,'front'),under=decorHTML(layered);
assert.equal((over.match(/class="dm-sticker"/g)||[]).length,1);
assert.equal((under.match(/class="dm-sticker"/g)||[]).length,3);
assert.doesNotMatch(over,/<img|<button|tabindex|background-color/);
assert.match(over,/aria-hidden="true"/);
assert.match(under,/<img/);
assert.equal(decorHTML({stickers:[{id:1,front:'yes'}]},'front'),'');
const pt=(x,y)=>({x,y});
// On a short landscape canvas Chromium redirected a center press on a
// selected lower layer to the nearby corner button at (+8,+28).
{
 const box={width:440,height:200},s={x:50,y:50,size:20.579,angle:29};
 const knob=pt(228,128);
 assert.equal(stickerGrip(s,box,pt(220,100),knob),false);
 assert.equal(stickerGrip(s,box,pt(222,110),knob),false);
 assert.equal(stickerGrip(s,box,pt(226,121),knob),true);
 assert.equal(stickerGrip(s,box,knob,knob),true);
 assert.equal(stickerGrip(s,box,pt(251,125),knob),false);
}
for(const box of [{width:400,height:800},{width:800,height:400}]){
 const s={id:1,x:50,y:50,size:20,angle:175,front:true},a=box.width/2,b=box.height/2;
 const p=(x,y)=>pt(x+a,y+b);
 const drag=stickerPose(s,box,[p(3,15)],[p(43,55)]);
 assert.equal(drag.x,50+4000/box.width);assert.equal(drag.y,50+4000/box.height);
 const pinch=stickerPose(s,box,[p(-40,0),p(40,0)],[p(0,-80),p(0,80)]);
 assert.deepEqual(pinch,{...s,size:40,angle:-95});
 const grip=stickerPose(s,box,[p(40,40)],[p(-80,80)],true);
 assert.deepEqual(grip,pinch);
 const carry=stickerPose(pinch,box,[p(0,80)],[p(40,120)]);
 assert.deepEqual(carry,{...drag,size:40,angle:-95});
 const origin=stickerPose(s,box,[p(0,0),p(40,0)],[p(0,0),p(80,0)]);
 assert.deepEqual(origin,{...s,size:40});
 const bounded=stickerPose(s,box,[p(0,0)],[p(-999,-999)]);
 assert.equal(bounded.x,4000/box.width);assert.equal(bounded.y,4000/box.height);
 assert.equal(stickerPose(s,box,[p(40,0)],[p(4,0)],true).size,10);
 assert.equal(stickerPose(s,box,[p(40,0)],[p(200,0)],true).size,65);
 assert.deepEqual(stickerPose(s,box,[p(0,0)],[p(40,0)],true),s);
 assert.equal(s.angle,175)
}
console.log('Stickers passed: legacy, layers, front/back, drag, pinch, rotation, pivot, handoff, handle, bounds');
