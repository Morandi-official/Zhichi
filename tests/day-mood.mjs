import assert from 'node:assert/strict';
import {moods,face,mountCalendar,decorHTML} from '../web/day-mood.js';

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
