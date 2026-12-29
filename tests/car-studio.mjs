// Exercise the studio handoff using a silent fake graph. No media or network.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const timers=new Set(), handlers={}, elements=new Map()
const el=()=>({
  style:{setProperty(){}}, classList:{toggle(){},add(){},remove(){}},
  querySelector:()=>el(), querySelectorAll:()=>[], setAttribute(){},
  addEventListener(type,fn){handlers[type]=fn},removeEventListener(){}
})
const ctx={
  currentTime:0,state:'running',
  createBufferSource:()=>({context:ctx,start(){},stop(){this.onended?.()},connect(){},disconnect(){}}),
  createGain:()=>({gain:{value:0,setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}})
}
const source=readFileSync(new URL('../web/studio.js',import.meta.url),'utf8')
const mount=runInNewContext(source.replace(/^import .+$/gm,'').replaceAll('export function','function')+'\nmountStudio',{
  AbortController, musicNative:()=>true, document:{querySelector:()=>el()},
  read:(k,fallback)=>fallback, store(){}, I:()=>'', id:k=>{
    if(!elements.has(k))elements.set(k,el())
    return elements.get(k)
  },
  timing:{'menu-0':['','',[30]]}, suites:{'menu-0':['test']},
  recorded:async()=>({duration:30}),
  setInterval:fn=>{timers.add(fn);return fn},clearInterval:fn=>timers.delete(fn),
})
const leave=mount({studio:()=>({ctx,output:{}})},assert.fail)
const press=()=>handlers.click({target:{closest:()=>({dataset:{track:'listen'}})}})
const settle=()=>new Promise(done=>setImmediate(done))
assert.equal(timers.size,0)
press()
leave.pauseForMusic()
await settle()
assert.equal(timers.size,0)
for(let i=0;i<3;i++){
  press()
  await settle()
  assert.equal(timers.size,1)
  ctx.currentTime++
  for(const tick of timers)tick()
  assert.equal(elements.get('at').textContent,'0:0'+(i+1))
  leave.pauseForMusic()
  assert.equal(timers.size,0)
}
press()
await settle()
assert.equal(timers.size,1)
leave()
assert.equal(timers.size,0)
console.log('PASS studio handoff, stale load cancellation, progress resume, no orphan redraws')

// Real launch guard, without a native player or music.
{
 const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8')
 let opens=0,wake,timeout
 const party={musicVisible:false}
 const harness={s:{page:'my'},party,hidden:false,membership:{locked:()=>false},
  carDiagnostics:null,prefs:{},musicNative:()=>{opens++;return true},toast:{textContent:''},
  desk:{scene(){}},unmountPage:null,setTimeout(fn,ms){timeout=ms;wake=fn;return 1},clearTimeout(){}}
 runInNewContext(app.slice(app.indexOf('let menuHeld=false'),app.indexOf('let fullGame=false')),harness)
 const label={textContent:'打开'},button={isConnected:true,querySelector:()=>label,setAttribute(){},removeAttribute(){}}
 harness.launchMusic(button);harness.launchMusic(button)
 assert.equal(opens,1);assert(button.disabled);assert(timeout>=12000)
 party.musicVisible=true;harness.finishMusicLaunch();harness.launchMusic(button)
 assert.equal(opens,1);assert(!button.disabled);assert.equal(label.textContent,'打开')
 party.musicVisible=false;harness.launchMusic(button);assert.equal(opens,2)
 wake();assert(!button.disabled);assert.equal(label.textContent,'打开')
}
