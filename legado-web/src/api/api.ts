/**
 * Keep Legado's chapter and book model, adapting the trusted companion API.
 * The browser receives user-bound opaque URL tickets, never upstream URLs.
 */
import { ElMessage } from 'element-plus'
import type { webReadConfig } from '@/web'
import type { BaseBook, Book, BookChapter, BookProgress, SeachBook } from '@/book'
import { session, source, enabled, selected, request, live, touch, locked, flush, type Novel } from './session'

export type ReaderWebParagraph = { html: string; start: number; endExclusive: number }
export type ReaderWebChapter = { title: string; characterCount: number; paragraphs: ReaderWebParagraph[] }
type Link={name:string,url:string,author?:string}
const ok=<T>(data:T)=>({data:{data,isSuccess:true,errorMsg:''}})
const fail=<T>(data:T,e:unknown)=>({data:{data,isSuccess:false,errorMsg:(e as Error).message||'暂时无法获取章节'}})
const found=new Map<string,Novel>()
const lists=new Map<string,BookChapter[]>()
// A retired or missing single-source selection falls back to the enabled
// list. Explicitly disabled sites must never be re-enabled by that fallback.
const priority=[1,1001,44,1002,7,15,50,1003,2,8,18,27]
export const searchSources=computed(()=>{
  if(selected.value)return [selected.value.id]
  const active=new Set(session.value.sources.filter(enabled).map(s=>s.id))
  return [...new Set([...priority.filter(id=>active.has(id)),...active])]
})
export const searchInfo=ref({done:0,total:0,failed:0,loading:false,plan:''})
let current:AbortController|undefined
function hash(s:string){
  let n=1771
  for(let i=0;i<s.length;i++)n=(Math.imul(n,31)+s.charCodeAt(i))>>>0
  return n.toString(36)
}
function entry(n:Novel):Book{
  const src=source(n.source)
  return {
    name:n.name,author:n.author||'',bookUrl:n.id,tocUrl:n.id,
    origin:String(n.source),originName:src?.name||'',
    durChapterIndex:n.chapter||0,durChapterPos:n.position||0,
    durChapterTitle:n.title,durChapterTime:n.updated||0,totalChapterNum:n.total||0,
    latestChapterTitle:lists.get(n.id)?.at(-1)?.title,
    lastCheckTime:n.updated||0,type:0,group:0,latestChapterTime:0,lastCheckCount:0,
    canUpdate:true,order:0,originOrder:0,syncTime:n.updated||0
  }
}
const getReadConfig=async()=>{
  const cfg=session.value.state.settings.legado
  if(cfg && Number.isInteger(cfg.theme) && cfg.theme>=0 && cfg.theme<7 && cfg.spacing){
    return JSON.parse(JSON.stringify(cfg)) as webReadConfig
  }
}
function saveReadConfig(config:webReadConfig){
  if(locked()||!session.value.user)return
  session.value.state.settings.legado=JSON.parse(JSON.stringify(config))
  touch()
}
async function getBookShelf(){
  return ok(session.value.state.shelf.map(entry))
}
export function cancelSearch(){
  current?.abort();current=undefined
  searchInfo.value.loading=false
}
// Limit active connections, never the number of sources the user can see.
// Keep one HTTP/1.1 connection free for opening a result while searches run.
const parallel = 4
function pause(ms:number,signal:AbortSignal){
  return new Promise<void>(resolve=>{
    const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve()}
    const timer=setTimeout(done,ms)
    signal.addEventListener('abort',done,{once:true})
    if(signal.aborted)done()
  })
}
async function search(query:string,receive:(s:SeachBook[])=>void){
  cancelSearch()
  const run=current=new AbortController()
  const waiting=searchSources.value.slice()
  const existing=new Map(session.value.state.shelf.map(b=>[b.source+':'+b.url,b.id]))
  const count=waiting.length
  found.clear()
  searchInfo.value={loading:true,total:count,failed:0,done:0,plan:waiting.join(',')}
  async function lookup(id:number,index:number){
    for(let attempt=0;;attempt++){
      try {
        return await request<{results:Link[]}>('search',{key:query,source:id},run.signal)
      } catch(e){
        // Two readers may briefly occupy all upstream slots. Stagger retries
        // instead of letting one busy response permanently skip the source.
        if(run.signal.aborted||attempt>=2||(e as {status?:number})?.status!==429) throw e
        await pause(650*(1+index)+500*attempt,run.signal)
        if(run.signal.aborted) throw e
      }
    }
  }
  const worker=async(index:number)=>{
    while(!run.signal.aborted&&waiting.length){
      const id=waiting.shift()!
      try{
        if(!enabled(source(id)))continue
        const data=await lookup(id,index)
        if(run!==current)return
        if(!enabled(source(id)))continue
        const list:SeachBook[]=[]
        for(const item of data.results){
          const ident=existing.get(id+':'+item.url)||
            'b'+id+'-'+hash(item.url)+'-'+hash([...item.url].reverse().join(''))
          if(found.has(ident))continue
          const n={id:ident,name:item.name,author:item.author||'',source:id,url:item.url}
          found.set(ident,n)
          list.push({...entry(n),respondTime:0,time:0,chapterWordCount:0})
        }
        if(list.length)receive(list)
      }catch(e){
        if(run!==current)return
        searchInfo.value.failed++
        if(count===1)ElMessage.error((e as Error).message)
      }finally{if(run===current)searchInfo.value.done++}
    }
  }
  await Promise.all(Array.from({length:Math.min(count,parallel)},(_,index)=>worker(index)))
  if(run===current){searchInfo.value.loading=false;current=undefined}
}
async function getChapterList(id:string){
  try{
    const n=live(id)||found.get(id)
    if(!n)throw Error('请从书架重新打开这本书')

    const {chapters}=await request<{chapters:Link[]}>('toc',{source:n.source,url:n.url})
    if(!chapters?.length)throw Error('暂时没有可读章节，请换源重试')
    const list=chapters.map((c,index)=>({url:c.url,title:c.name,index,bookUrl:id,baseUrl:'',isVolume:false,isVip:false,isPay:false}))
    if(lists.size>=7)lists.delete(lists.keys().next().value!)
    lists.set(id,list)
    return ok(list)
  }catch(e){return fail<BookChapter[]>([],e)}
}
async function getBookContent(id:string,index:number,signal?:AbortSignal){
  try{
    const n=live(id)||found.get(id)
    const chapter=lists.get(id)?.[index]
    if(!chapter||!n)throw Error('目录有变化，请从书架重新进入')
    const {text}=await request<{text:string}>('chapter',{source:n.source,url:chapter.url},signal)
    if(!text.trim())throw Error('暂无正文，请换源重试')
    const paragraphs:ReaderWebParagraph[]=[]
    for(const row of text.matchAll(/[^\r\n]+/g)){
      const html=row[0].trim()
      if(!html)continue
      const start=row.index!+row[0].indexOf(html)
      paragraphs.push({html,start,endExclusive:start+html.length})
    }
    return ok<ReaderWebChapter>({paragraphs,title:chapter.title,characterCount:text.length})
  }catch(e){return fail<ReaderWebChapter>({paragraphs:[],title:'',characterCount:0},e)}
}
async function saveBook(book:BaseBook){
  if(live(book.bookUrl))return ok('')
  const n=found.get(book.bookUrl)
  if(!n||locked())throw Error('条目已更新，请重新搜索')
  if(session.value.state.shelf.length>=1500)throw Error('书架已满，请先整理')
  session.value.state.shelf.unshift({...n,updated:Date.now(),bookmarks:[]})
  touch(100)
  return ok('')
}
async function deleteBook(book:BaseBook){
  if(locked())return fail('',Error('请先确认进度'))
  const state=session.value.state
  state.shelf=state.shelf.filter(n=>n.id!==book.bookUrl)
  touch(0,state.shelf.length===0)
  await flush()
  return ok('')
}
function saveBookProgressWithBeacon(progress:BookProgress,id:string){
  const n=live(id)
  if(!n||locked())return
  const list=lists.get(id)
  if(!list?.[progress.durChapterIndex])return
  if(n.chapter===progress.durChapterIndex && n.position===progress.durChapterPos && n.title===progress.durChapterTitle && n.total===list.length)return
  const moved=n.chapter!==progress.durChapterIndex||n.position!==progress.durChapterPos
  Object.assign(n,{chapter:progress.durChapterIndex,position:progress.durChapterPos,title:progress.durChapterTitle,total:list.length})
  if(moved){n.updated=Date.now();delete n.progress}
  touch(800)
  if(document.hidden)return flush()
}
export default {saveBookProgressWithBeacon,getBookShelf,getReadConfig,saveReadConfig,saveBook,deleteBook,search,getChapterList,getBookContent}
