/*
 * SPDX-License-Identifier: GPL-3.0-only
 * Legado with MD3 by HapeLee and contributors, based on gedoor/legado.
 * https://github.com/HapeLee/legado-with-MD3/tree/3.26.34/modules/web
 * Adapted 2026-12-27 from src/utils/{chapterProgress,pageTurn}.ts,
 * components/ChapterContent.vue, views/BookChapter.vue and store/bookStore.ts.
 * TypeScript helpers ported to JS. ZhiChi uses an element scroller, local
 * UTF-16 positions and passive swipe input. Books stay plain text.
 */

// Offsets are in the Android reader's UTF-16 body space.
export const paragraphAtPosition = (paragraphs,position) => {
 if(paragraphs.length===0)return -1;
 const index=paragraphs.findIndex(paragraph=>paragraph.endExclusive>position);
 return index<0?paragraphs.length-1:index
};
export const getPageTurnTarget = (start,viewportHeight,scrollEnd) => {
 const target=start+Math.max(1,viewportHeight-100);
 return {target,waitingAt:Math.min(target,scrollEnd)}
};

export function paragraphOffsets(body){
 const result=[];
 for(let start=0;start<body.length;){
  const nl=body.indexOf('\n',start);
  const endExclusive=nl<0?body.length:nl+1;
  result.push({start,endExclusive});
  start=endExclusive
 }
 return result
}

export function swipeDirection(dx,dy,elapsed){
 if(elapsed>800||elapsed<0||Math.abs(dx)<48||Math.abs(dx)<1.65*Math.abs(dy))return 0;
 return dx<0?1:-1
}

const clamp=(value,max)=>Math.max(0,Math.min(max,value));
const interactive='button, input, select, textarea, a[href], summary, [contenteditable], [role="button"]';

// A single text node avoids both active HTML and thousands of DOM nodes for
// large chapters. A Range locates the saved character inside a long paragraph.
export function createLegadoPager(root,changeChapter){
 const doc=root.ownerDocument;
 let touch=null,body=null,paragraphs=[];
 const active=()=>root.isConnected&&root.classList.contains('in-book');
 const end=()=>Math.max(0,root.scrollHeight-root.clientHeight);
 function node(){
  const text=root.querySelector('.rd-text')?.firstChild;
  if(!text||text.nodeType!==3||!text.length)return null;
  if(text!==body){body=text;paragraphs=paragraphOffsets(text.data)}
  return text
 }
 function inset(){
  // Settings float over the bottom of the page. Opening them must not
  // change the reading position stored by a bookmark or a font change.
  const tools=root.querySelector('.rd-toolbar')?.offsetHeight||0;
  return Math.min(root.clientHeight/2,tools)
 }
 function charTop(text,pos){
  const range=doc.createRange();
  range.setStart(text,pos);
  range.setEnd(text,Math.min(text.length,pos+1));
  return range.getBoundingClientRect().top
 }
 function offset(text,top){
  // The upstream observer samples the first 24px. Use the same band below
  // the sticky toolbar, retaining the exact line for reflow on small screens.
  const rect=text.parentElement.getBoundingClientRect();
  const x=rect.left+2,y=top+12;
  if(y<rect.top)return -1;
  let pos;
  if(doc.caretPositionFromPoint){
   const p=doc.caretPositionFromPoint(x,y);
   if(p?.offsetNode===text)pos=p.offset
  }else if(doc.caretRangeFromPoint){
   const p=doc.caretRangeFromPoint(x,y);
   if(p?.startContainer===text)pos=p.startOffset
  }
  if(pos==null){
   let lo=0,hi=text.length;
   while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(charTop(text,mid)<y)lo=mid+1;else hi=mid
   }
   pos=Math.max(0,lo-1)
  }
  pos=clamp(pos,text.length-1);
  if(pos>0&&/[\udc00-\udfff]/.test(text.data[pos]))pos--;
  return pos
 }
 function save(book){
  if(!active())return;
  const limit=end(),scroll=clamp(root.scrollTop,limit);
  book.scroll=scroll/Math.max(1,limit);
  book.durChapterIndex=book.index;
  book.durChapterTime=Date.now();
  book.durChapterTitle=book.toc?.[book.index]||'';
  book.durChapterPos=0;
  book.lineOffset=null;
  const text=node();
  if(!text||scroll<=0)return;
  const top=root.getBoundingClientRect().top+inset();
  const pos=offset(text,top);
  if(pos<0)return;
  book.durChapterPos=pos;
  book.lineOffset=charTop(text,pos)-top
 }
 function restore(book){
  if(!active())return;
  const limit=end(),fraction=clamp(Number(book.scroll)||0,1);
  const text=node();
  let target=limit*fraction;
  if(text&&fraction>0&&fraction<1&&book.durChapterIndex===book.index&&
      Number.isInteger(book.durChapterPos)&&Number.isFinite(book.lineOffset)){
   const p=paragraphs[paragraphAtPosition(paragraphs,book.durChapterPos)];
   const pos=clamp(Math.max(p.start,book.durChapterPos),p.endExclusive-1);
   target=root.scrollTop+charTop(text,pos)-root.getBoundingClientRect().top-inset()-book.lineOffset
  }
  root.scrollTop=clamp(target,limit)
 }
 function turn(direction){
  if(!active()||!direction)return;
  const limit=end(),start=clamp(root.scrollTop,limit);
  const {target,waitingAt}=getPageTurnTarget(start,root.clientHeight,limit);
  const next=direction>0?waitingAt:Math.max(0,start-(target-start));
  if(Math.abs(next-start)<0.5)changeChapter(direction>0?1:-1);
  else root.scrollTop=next
 }
 function begin(e){
  touch=null;
  if(!active()||e.touches.length!==1||!e.target.closest('article')||e.target.closest(interactive))return;
  const p=e.touches[0];
  touch={id:p.identifier,x:p.clientX,y:p.clientY,time:e.timeStamp,article:e.target.closest('article')}
 }
 function reset(){touch=null}
 function finish(e){
  const first=touch;reset();
  if(!first||!first.article.isConnected||e.touches.length||e.changedTouches.length!==1||
    doc.getSelection()?.isCollapsed===false)return;
  const p=e.changedTouches[0];
  if(p.identifier!==first.id)return;
  turn(swipeDirection(p.clientX-first.x,p.clientY-first.y,e.timeStamp-first.time))
 }
 function key(e){
  if(!active()||doc.hidden||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||
    e.isComposing||e.target.closest?.(interactive)||doc.querySelector('dialog[open]'))return;
  const k=e.key;
  if(!['ArrowLeft','ArrowRight','PageDown','PageUp','ArrowUp','ArrowDown',' '].includes(k))return;
  if(e.shiftKey&&k!==' ')return;
  e.preventDefault();
  if(k==='ArrowLeft'||k==='ArrowRight'){
   if(!e.repeat)changeChapter(k==='ArrowRight'?1:-1)
  }else turn(k==='PageDown'||k==='ArrowDown'||(k===' '&&!e.shiftKey)?1:-1)
 }
 root.addEventListener('touchstart',begin,{passive:true});
 root.addEventListener('touchcancel',reset,{passive:true});
 root.addEventListener('touchend',finish,{passive:true});
 doc.addEventListener('keydown',key);
 return {save,restore,turn,destroy(){
  reset();body=null;paragraphs=[];
  root.removeEventListener('touchstart',begin);
  root.removeEventListener('touchcancel',reset);
  root.removeEventListener('touchend',finish);
  doc.removeEventListener('keydown',key)
 }}
}
