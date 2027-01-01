<template>
  <div class="leaves" :data-page="current+1" :data-count="count">
    <header>{{ title }}</header>
    <div class="paper" ref="paper">
      <div class="columns" ref="columns" :style="typeStyle">
        <div class="title" data-chapterpos="0">{{ title }}</div>
        <div class="paragraph-text" v-for="p in contents" :key="p.start" :data-chapterpos="p.start">{{ p.html }}</div>
      </div>
    </div>
    <footer aria-live="polite" aria-atomic="true">
      <span>{{ current+1 }} / {{ count }}</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import type { ReaderWebParagraph } from '@api'
import type { webReadConfig } from '@/web'
import { paragraphAtPosition } from '@/utils/chapterProgress'

const props=defineProps<{
  title:string
  contents:ReaderWebParagraph[]
  fontFamily:string
  fontSize:string
  spacing:webReadConfig['spacing']
  position:number
  last:boolean
  duration:number
}>()
const emit=defineEmits<{
  position:[number]
  boundary:[-1|1]
}>()
const typeStyle=computed(()=>({
  fontFamily:props.fontFamily,
  fontSize:props.fontSize,
  letterSpacing:props.spacing.letter+'em',
  lineHeight:1+props.spacing.line,
  '--paragraph':props.spacing.paragraph+'em',
}))
const columns=ref<HTMLDivElement>()
const paper=ref<HTMLDivElement>()
const current=ref(0),count=ref(1)
const gap=32
let stride=0
let frame=0
let initial=true
let observer: ResizeObserver | undefined
let movement: Animation | undefined
let dragBy=0
let lines: HTMLElement[]=[]
let anchor=props.position

// The chapter is plain text. A single paragraph can span several pages.
// Convert its first visible UTF-16 unit to the same offset used by Legado,
// independent of type size, viewport orientation and browser pagination.
function leafAt(index:number, offset:number){
  const node=lines[index]?.firstChild
  if(!node||!node.textContent?.length||!columns.value)return 0
  const range=document.createRange()
  const n=Math.min(Math.max(0,offset),node.textContent.length-1)
  range.setStart(node,n)
  range.setEnd(node,n+1)
  const rect=range.getClientRects()[0]??lines[index].getBoundingClientRect()
  return Math.max(0,Math.floor((rect.left-columns.value.getBoundingClientRect().left+gap/2)/stride))
}
function leafFor(pos:number){
  if(pos<=0)return 0
  const i=paragraphAtPosition(props.contents,pos)
  return i<0?0:leafAt(i,pos-props.contents[i].start)
}
function offsetFor(page:number){
  if(page===0||!lines.length)return 0
  let lo=0,hi=lines.length-1
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(leafAt(mid,props.contents[mid].html.length-1)<page)lo=mid+1
    else hi=mid
  }
  const index=lo,p=props.contents[index]
  lo=0;hi=p.html.length-1
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(leafAt(index,mid)<page)lo=mid+1
    else hi=mid
  }
  return p.start+lo
}
const shift=(page:number,dx=0)=>'translateX('+(-page*stride+dx)+'px)'
function slide(dx:number){
  if(!columns.value||!stride)return
  movement?.cancel()
  const edge=dx>0?current.value===0:current.value+1===count.value
  dragBy=edge?Math.sign(dx)*Math.min(Math.abs(dx)*.2,46):Math.min(stride,Math.max(-stride,dx))
  columns.value.style.transform=shift(current.value,dragBy)
}
function settle(){
  if(dragBy)show(current.value,false,true)
}
function show(to:number,save:boolean,animate:boolean){
  const el=columns.value
  if(!el||!stride)return
  movement?.cancel()
  const from=current.value
  current.value=Math.max(0,Math.min(count.value-1,to))
  const start=shift(from,dragBy)
  dragBy=0
  el.style.transform=shift(current.value)
  if(save){
    anchor=offsetFor(current.value)
    emit('position',anchor)
  }
  if(animate&&Math.abs(from-current.value)<=1&&props.duration>0&&el.animate){
    movement=el.animate([{transform:start},{transform:shift(current.value)}],
      {duration:Math.min(190,props.duration),easing:'cubic-bezier(.2,.74,.25,1)'})
  }
}
function layout(){
  const el=columns.value
  if(!el||!paper.value)return
  const box=paper.value.getBoundingClientRect()
  if(!box.width||!box.height)return
  // The real stride includes the column gap. Derive the count from text
  // rather than scrollWidth so bottom margins never add a blank final page.
  stride=box.width+gap
  lines=Array.from(el.querySelectorAll<HTMLElement>('.paragraph-text'))
  const i=lines.length-1
  count.value=i<0?1:1+leafAt(i,props.contents[i].html.length-1)
  const last=props.last&&initial
  show(last?count.value-1:leafFor(anchor),last,false)
  initial=false
}
function queueLayout(){
  cancelAnimationFrame(frame)
  frame=requestAnimationFrame(layout)
}
function step(delta:-1|1){
  if(!stride)return
  const to=current.value+delta
  if(to<0||to>=count.value)emit('boundary',delta)
  else show(to,true,true)
}
function edge(end:boolean){
  show(end?count.value-1:0,true,false)
}
defineExpose({step,edge,slide,settle})
watch(typeStyle,queueLayout,{flush:'post'})
onMounted(()=>{
  layout()
  observer=new ResizeObserver(queueLayout)
  observer.observe(paper.value!)
  document.fonts?.addEventListener('loadingdone',queueLayout)
})
onBeforeUnmount(()=>{
  observer?.disconnect()
  document.fonts?.removeEventListener('loadingdone',queueLayout)
  cancelAnimationFrame(frame)
  movement?.cancel()
})
</script>

<style scoped>
.leaves{
  height:100%;display:grid;grid-template-rows:auto minmax(0,1fr) auto;
  padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);
  box-sizing:border-box;min-width:0;
}
header,footer{
  font:12px/1.4 system-ui,sans-serif;opacity:.72;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  padding-block:clamp(8px,1.75vh,17px);user-select:none;
}
.leaves[data-page="1"] header{visibility:hidden}
footer{text-align:right;font-variant-numeric:tabular-nums}
.paper{overflow:hidden;overflow:clip;min-width:0;min-height:0}
.columns{
  height:100%;width:100%;column-count:1;column-fill:auto;column-gap:32px;
  word-break:normal;overflow-wrap:anywhere;line-break:auto;orphans:1;widows:1;
}
.paragraph-text{margin:0 0 var(--paragraph);white-space:pre-wrap}
.paragraph-text:last-child{margin-bottom:0}
.title{font-size:1.25em;line-height:1.5;font-weight:600;margin:0 0 1.35em;letter-spacing:normal}
</style>
