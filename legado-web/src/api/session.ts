/** Same-origin transport for the bundled Legado Web client. */
import { ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { webReadConfig } from '@/web'

export type Entry = {
  id: number, name: string, host: string, custom?: boolean, retired?: boolean,
  enabled?: boolean, web?: boolean, android?: boolean, reason?: string
}
export type Mark = {
  title: string, chapter: number, position?: number, progress?: number,
  updated?: number, note?: string, excerpt?: string
}
export type Novel = {
  id: string, name: string, author: string, source: number, url: string,
  title?: string, chapter?: number, position?: number, progress?: number,
  updated?: number, total?: number, bookmarks?: Mark[], pinned?: boolean
}
export type Shelf = {
  settings: {source?: number, hiddenSources?: number[], legado?: webReadConfig},
  shelf: Novel[]
}
type Session = {
  state: Shelf, sources: Entry[], user: string, revision: number, nativeSkipped?: number
}
const initial = (): Session => ({state:{shelf:[],settings:{}},sources:[],user:'',revision:0})
export const session = ref<Session>(initial())
export const status = ref('')
export const shelfVersion = ref(0)
export const activeBook = ref('')
export const syncing = ref(false)
export const live = (id: string) => session.value.state.shelf.find(b => b.id === id)
export const source = (id: number) => session.value.sources.find(s => s.id===id)
export const enabled = (s?: Entry) => !!s && !s.retired && s.web!==false && s.enabled!==false && !session.value.state.settings.hiddenSources?.includes(s.id)
export const selected = computed(() => {
  const s = source(session.value.state.settings.source || 0)
  return enabled(s)?s:undefined
})
const copy = <T>(v:T):T => JSON.parse(JSON.stringify(v))
const eq = (a: unknown,b: unknown) => JSON.stringify(a)===JSON.stringify(b)
const samePlace = (a?: Novel,b?: Novel) => !!a && !!b && a.chapter===b.chapter &&
  a.url===b.url && (a.position!=null && b.position!=null ? a.position===b.position : a.progress===b.progress)
let base: Shelf = initial().state
let dirty = false, resolving = false, confirmEmpty = false
let timer: number | undefined
let writing: Promise<void> | undefined
export function clearReading(){
  for(const k of ['bookUrl','bookName','bookAuthor','chapterIndex','chapterPos','isSeachBook']) sessionStorage.removeItem(k)
  localStorage.removeItem('readingRecent')
}
function end(){
  clearReading()
  session.value=initial()
  window.clearTimeout(timer)
  location.replace('./')
  location.reload()
}
class Failure extends Error {
  constructor(message:string, public status:number, public response:Session){super(message)}
}
// One JSON object per completed source. UTF-8 characters and lines may
// straddle arbitrary HTTPS chunks, including on iOS Safari.
async function readLines(body:ReadableStream<Uint8Array>, consume:(line:unknown)=>void) {
  const reader=body.getReader()
  const decoder=new TextDecoder()
  let text=''
  try {
    for(;;){
      const {value,done}=await reader.read()
      text+=decoder.decode(value,{stream:!done})
      const lines=text.split('\n')
      text=lines.pop()!
      if(text.length>256*1024)throw Error('书源响应过大')
      for(const line of lines)if(line.trim())consume(JSON.parse(line))
      if(done){
        if(text.trim())consume(JSON.parse(text))
        return
      }
    }
  } finally {
    reader.releaseLock()
  }
}
export async function request<T>(path:string, data?:unknown, signal?:AbortSignal, consume?:(line:unknown)=>void):Promise<T>{
  const controller=new AbortController()
  const abort=()=>controller.abort()
  if(signal?.aborted)abort()
  signal?.addEventListener('abort',abort,{once:true})
  const timeout=window.setTimeout(abort,consume?31000:path==='search'?16000:36000)
  try{
    const body=data===undefined?undefined:JSON.stringify(data)
    const r=await fetch('./api/'+path,{
      method:body?'POST':'GET', headers:{'X-Reader':'1','Content-Type':'application/json'},
      credentials:'same-origin',cache:'no-store',redirect:'error',
      keepalive:path==='save' && !!body && body.length<14000,
      signal:controller.signal, body
    })
    if(r.ok && consume){
      if(!r.body||!r.headers.get('content-type')?.startsWith('application/x-ndjson')){
        throw Error('当前连接无法使用流式搜索')
      }
      await readLines(r.body,consume)
      return undefined as T
    }
    const d=await r.json()
    if(!r.ok){
      if(r.status===401 && session.value.user)end()
      throw new Failure(d.error||'请求失败，请重试',r.status,d)
    }
    return d
  }catch(e){
    if(e instanceof Failure||signal?.aborted)throw e
    throw Error(controller.signal.aborted?'加载超时，请稍后重试':'无法连接阅读服务，请检查网络')
  }finally{
    clearTimeout(timeout)
    signal?.removeEventListener('abort',abort)
    if(consume)controller.abort()
  }
}
export async function enter(code?:string){
  const d=await request<Session>(code?'login':'session',code?{code}:undefined)
  if(code)clearReading()
  base=copy(d.state);session.value=d
  status.value='书架已同步'
}
export async function leave(){
  await flush()
  if(dirty||resolving)return ElMessage.warning('尚有未保存的阅读记录，请稍后重试')
  await request('logout',{});end()
}
export function touch(delay=500,empty=false){
  confirmEmpty=empty || (confirmEmpty && !session.value.state.shelf.length)
  dirty=true;status.value='正在保存…'
  window.clearTimeout(timer)
  timer=window.setTimeout(flush,delay)
}
function markKey(m:Mark){return m.updated?'t'+m.updated:m.chapter+'-'+(m.position??m.progress)}
function combineMarks(old:Mark[]=[],mine:Mark[]=[],other:Mark[]=[]){
  const out=new Map(other.map(m=>[markKey(m),m]))
  for(const m of old)if(!mine.some(x=>markKey(m)===markKey(x)))out.delete(markKey(m))
  for(const m of mine){
    const previous=old.find(x=>markKey(m)===markKey(x))
    const remote=out.get(markKey(m))
    if(eq(previous,m))continue
    if(remote && !eq(remote,m) && !eq(remote,previous))out.set(markKey(m)+'-copy',{...m,updated:Date.now()})
    else out.set(markKey(m),m)
  }
  return [...out.values()]
}
const describe=(book?:Novel)=>book?(book.title||'未读')+(book.position?' · 第 '+book.position+' 字':''):'已移除'
async function reconcile(d:Session){
  resolving=true
  try{
    const local=session.value.state
    const next=copy(d.state)
    for(const key of Object.keys(local.settings) as (keyof Shelf['settings'])[]){
      if(!eq(local.settings[key],base.settings[key]))Object.assign(next.settings,{[key]:local.settings[key]})
    }
    const ids=new Set([...base.shelf,...local.shelf].map(b=>b.id))
    let reopen=false
    for(const id of ids){
      const old=base.shelf.find(b=>b.id===id),a=live(id),b=d.state.shelf.find(b=>b.id===id)
      const changedHere=!eq(a,old),changedThere=!eq(b,old)
      const active=activeBook.value===id
      if(!changedHere && !active || eq(a,b))continue
      let chosen=a
      if(changedThere){
        if(!samePlace(a,b) && (!a || !b || (!samePlace(old,b) && (!samePlace(old,a) || active)))){
          const keep=await ElMessageBox.confirm('《'+(a||b)!.name+'》的记录有变化，请选择保留的进度。','阅读进度已更新',{
            confirmButtonText:'云端 · '+describe(b),cancelButtonText:'本机 · '+describe(a),
            showClose:false,closeOnClickModal:false,closeOnPressEscape:false,closeOnHashChange:false
          }).then(()=>true,()=>false)
          chosen=keep?b:a&&{...a,updated:Date.now()}
          if(keep && active)reopen=true
        }else if(samePlace(a,old))chosen=b
        if(a && b && chosen){
          chosen={...chosen,bookmarks:combineMarks(old?.bookmarks,a.bookmarks,b.bookmarks)}
          if(a.pinned!==old?.pinned)chosen.pinned=a.pinned
        }
      }
      next.shelf=next.shelf.filter(x=>x.id!==id)
      if(chosen)next.shelf.push(chosen)
    }
    if(d.sources)session.value.sources=d.sources
    base=copy(d.state);session.value.state=next;session.value.revision=d.revision
    dirty=!eq(base,next)
    if(dirty)touch(250)
    else status.value='书架已同步'
    shelfVersion.value++
    if(reopen)window.dispatchEvent(new Event('legado-resume'))
  }finally{resolving=false}
}
export async function flush(){
  clearTimeout(timer)
  if(writing){await writing;if(dirty)touch(500);return}
  if(!dirty||resolving||!session.value.user)return
  writing=(async()=>{
    const {state,revision}=copy(session.value)
    try{
      const d=await request<{revision:number}>('save',{revision,state,confirmEmpty:confirmEmpty&&!state.shelf.length})
      session.value.revision=d.revision;base=state
      dirty=!eq(state,session.value.state)
      if(dirty)touch(250)
      else{confirmEmpty=false;status.value='书架已同步'}
    }catch(e){
      if(e instanceof Failure&&e.status===409&&e.response.state){await reconcile(e.response);return}
      status.value='未保存，稍后重试'
      ElMessage.error((e as Error).message)
      if(!(e instanceof Failure)||e.status>=500||e.status===429)timer=window.setTimeout(flush,15000)
    }
  })()
  try{await writing}finally{writing=undefined}
}
export async function pull(notify=false){
  if(syncing.value || resolving || !session.value.user || document.hidden)return
  syncing.value=true
  try{
    if(dirty||writing)await flush()
    if(dirty||resolving)return
    const previous=session.value.revision
    const d=await request<Session>('session')
    if(!session.value.user||session.value.user!==d.user)return end()
    if(session.value.revision!==previous||d.revision<previous||writing||resolving)return
    session.value.sources=d.sources;session.value.nativeSkipped=d.nativeSkipped
    if(d.revision!==previous)await reconcile(d)
    if(notify)ElMessage.success('书架已同步')
  }catch(e){if(notify)ElMessage.error((e as Error).message)}
  finally{syncing.value=false}
}
export const locked=()=>resolving
window.addEventListener('online',()=>pull())
window.addEventListener('pageshow',e=>{if(e.persisted)pull()})
window.addEventListener('pagehide',()=>flush())
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else pull()})
window.setInterval(()=>{if(!dirty)pull()},30000)
