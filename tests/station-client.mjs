// Browser bridge, fake timers and pages. No network or account required.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../web/station.js',import.meta.url),'utf8')
const calls=[],notices=[],timers=new Map(),listeners=new Set()
let id=0,calling=false
const env={
 I:()=>'',E:String,TextEncoder,
 stationNative:b=>{calls.push(b);return true},
 setTimeout(f,ms){timers.set(++id,{f,ms});return id},clearTimeout(i){timers.delete(i)},
 setInterval(){},clearInterval(){},
 addEventListener(k,f){assert.equal(k,'duoStation');listeners.add(f)},
 removeEventListener(k,f){assert.equal(k,'duoStation');listeners.delete(f)}
}
runInNewContext(source.replace(/^import .+$/gm,'').replace(/^export /gm,''),env)
const take=op=>{const r=calls.shift();assert.equal(r?.op,op);return r}
async function reply(req,r){
 for(const fn of [...listeners])fn({detail:{seq:req.seq,...r}})
 await new Promise(done=>setImmediate(done))
}
const list=()=>reply(take('list'),{ok:true,rows:[{name:'测试',kind:'file',store:'mobile',id:'f',size:23,expires:Date.now()+360000,created:Date.now()}]})
async function page(){
 const cache=new Map()
 const get=k=>{
  if(!cache.has(k))cache.set(k,{
   innerText:'',value:k==='#st-store'?'mobile':'3600',
   replaceChildren(){this.innerText='';this.textContent=''},scrollIntoView(){},
   querySelector:s=>s==='*'?null:get(s),querySelectorAll:()=>[],
   close(){this.open=false},showModal(){this.open=true}
  })
  return cache.get(k)
 }
 const close=env.mountStation(get('pages'),x=>notices.push(x),()=>calling)
 const click=st=>get('.z-station').onclick({target:{closest:()=>({dataset:{st,row:0}})}})
 await reply(take('status'),{ok:true,mounts:[{id:'mobile',label:'移动'}]})
 return {get,click,close}
}
const a=await page(),stale=take('list')
a.get('.st-edit').innerText='先发出'
const posted=a.click('text')
await reply(take('text'),{ok:true});await posted
await reply(stale,{ok:true,rows:[]});await list()
assert.equal(a.get('.st-take h2 span').textContent,1)
await a.click('upload')
const file=take('upload'),old=[...timers.keys()][0]
assert.equal(timers.get(old).ms,1800000)
await reply(file,{progress:31});assert(!timers.has(old))
a.close()
await reply(file,{progress:46})
const b=await page();await list()
assert.match(b.get('span').textContent,/46%/)
assert.match(a.get('span').textContent,/31%/)
await b.click('upload');assert.equal(calls.length,0)
await reply(file,{progress:99})
assert.match(b.get('span').textContent,/正在写入/)
await b.click('stop');assert.equal(calls.length,0)
await reply(file,{ok:true});await list()
assert.equal(notices.at(-1),'已发送到中转站')
calling=true
await b.click('upload');assert(b.get('dialog').open)
assert.match(b.get('dialog').innerHTML,/结束当前智齿视频通话/)
await b.click('close');assert.equal(calls.length,0)
await b.click('row');await b.click('download')
assert.match(b.get('dialog').innerHTML,/pick-download/)
await b.click('pick-download')
const download=take('download')
assert.equal(download.id,'f')
await reply(download,{progress:99})
await b.click('stop');await b.click('stop')
assert.equal(take('stop').target,download.seq);assert.equal(calls.length,0)
b.close();await reply(download,{message:'目标位置可能有不完整文件'})
const c=await page();await list()
assert.match(c.get('.st-status').textContent,/不完整文件/)
calling=false
await c.click('upload')
const retry=take('upload')
await reply(download,{ok:true}) // A late callback cannot finish the retry.
assert.equal(calls.length,0)
const [key,timer]=[...timers.entries()][0]
timers.delete(key);timer.f()
assert.equal(take('stop').target,retry.seq)
assert.match(c.get('.st-status').textContent,/没有进度/)
await list();await reply(retry,{ok:true})
assert.equal(calls.length,0)
c.close();assert.equal(listeners.size+timers.size,0)
console.log('PASS station refresh race, transfer resume, idle timer, commit, call prompt, cancel and retry')
