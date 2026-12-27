/*
 * SPDX-License-Identifier: GPL-3.0-only
 * Adapted 2026-12-27 from HapeLee/legado-with-MD3 3.26.34,
 * modules/web/scripts/{page-turn,chapter-progress}.test.mjs.
 * Run with node --test tests/legado-reader.mjs
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {themes} from '../web/legado-themes.js';
import {paragraphAtPosition,paragraphOffsets,getPageTurnTarget,swipeDirection,
        createLegadoPager} from '../web/legado-reader.js';

test('seven offline themes retain the original 18 textures and solid rose palette',()=>{
 assert.equal(themes.length,7);
 assert.deepEqual(themes[4],{body:'#ebcece repeat',content:'#f5e4e4 repeat',popup:'#faeceb repeat'});
 const digest=createHash('sha256');
 for(const key of ['body','content','popup'])for(const i of [0,1,2,3,5,6]){
  const encoded=themes[i][key].match(/url\(data:image\/png;base64,([\w+/=]+)\) repeat$/);
  assert.ok(encoded);
  const texture=Buffer.from(encoded[1],'base64');
  assert.equal(texture.readUInt32BE(16),50);
  assert.equal(texture.readUInt32BE(20),50);
  digest.update(texture)
 }
 assert.equal(digest.digest('hex'),'f6880b5876cd063b341e4cafddafdede91ea5abf21ba4f141bca514c71516245')
});

test('UTF-16 body positions survive emoji, entities and the final boundary',()=>{
 const paragraphs=[
  {html:'<p>A&amp;<b>😀B</b></p>',start:0,endExclusive:7},
  {html:'tail',start:7,endExclusive:12}
 ];
 for(const [at,expected] of [[2,0],[7,1],[11,1],[12,1]])assert.equal(paragraphAtPosition(paragraphs,at),expected);
 assert.equal(paragraphs[paragraphAtPosition(paragraphs,10)].start,7);
 assert.equal(paragraphAtPosition([],0),-1);
 assert.deepEqual(paragraphOffsets('甲😀\n\n乙'),[
  {start:0,endExclusive:4},{start:4,endExclusive:5},{start:5,endExclusive:6}]);
 assert.deepEqual(paragraphOffsets(''),[])
});

test('page turns retain a 100 px overlap and the intended target at loaded end',()=>{
 const first=getPageTurnTarget(120,768,4000);
 assert.deepEqual(first,{target:788,waitingAt:788});
 assert.deepEqual(getPageTurnTarget(first.target,768,4000),{target:1456,waitingAt:1456});
 assert.deepEqual(getPageTurnTarget(820,768,1000),{target:1488,waitingAt:1000});
 assert.deepEqual(getPageTurnTarget(820,90,1000),{target:821,waitingAt:821})
});

test('horizontal swipes ignore page scrolling, taps, holds and diagonal movements',()=>{
 assert.equal(swipeDirection(-140,30,230),1);
 assert.equal(swipeDirection(140,10,230),-1);
 for(const [x,y,t] of [[10,3,150],[-80,250,200],[60,45,220],[150,1,1800],[99,10,-10]])
  assert.equal(swipeDirection(x,y,t),0)
});

test('element paging, chapter boundary callbacks, text reflow and listener cleanup',()=>{
 let height=25,active=true;
 const events=new Map(),changes=[];
 const listeners={
  addEventListener(k,f){events.set(k,f)},
  removeEventListener(k,f){if(events.get(k)===f)events.delete(k)}
 };
 const text={nodeType:3,data:'正文段落\n'.repeat(100),length:500,
             parentElement:{getBoundingClientRect:()=>({left:10,top:60-root.scrollTop})}};
 const doc={...listeners,querySelector:()=>null,
  caretPositionFromPoint:()=>({offsetNode:text,offset:100}),
  createRange(){
   let offset=0;
   return {setStart(n,i){assert.equal(n,text);offset=i},setEnd(){},
           getBoundingClientRect:()=>({top:60+Math.floor(offset/5)*height-root.scrollTop})}
  }};
 const root={...listeners,isConnected:true,ownerDocument:doc,scrollHeight:3000,clientHeight:700,
  classList:{contains:()=>active},scrollTop:500,getBoundingClientRect:()=>({top:0}),
  querySelector:s=>s==='.rd-text'?{firstChild:text}:s==='.rd-toolbar'?{offsetHeight:60}:null};
 const pager=createLegadoPager(root,n=>changes.push(n));
 const book={index:0,toc:['第一章','第二章']};
 pager.save(book);
 assert.equal(book.durChapterIndex,0);
 assert.equal(book.durChapterPos,100);
 assert.equal(book.durChapterTitle,'第一章');
 height=36;
 pager.restore(book);assert.equal(root.scrollTop,720);
 pager.turn(1);assert.equal(root.scrollTop,1320);
 pager.turn(-1);assert.equal(root.scrollTop,720);
 root.scrollTop=2230;pager.turn(1);assert.equal(root.scrollTop,2300);
 pager.turn(1);assert.deepEqual(changes,[1]);
 book.index=1;book.scroll=0;pager.restore(book);assert.equal(root.scrollTop,0);
 pager.turn(-1);assert.deepEqual(changes,[1,-1]);
 events.get('keydown')({key:'PageDown',target:{},preventDefault(){}});
 assert.equal(root.scrollTop,600);
 active=false;pager.turn(-1);assert.equal(root.scrollTop,600);
 pager.destroy();assert.equal(events.size,0)
});
