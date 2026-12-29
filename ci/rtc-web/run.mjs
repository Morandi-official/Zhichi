// Actual production Phone, two independent browser processes, local signaling and synthetic A/V.
// getStats counters and rVFC capture time estimates cover different pipeline stages.
import {chromium} from 'playwright-core'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {availableParallelism} from 'node:os'
const site='http://127.0.0.1:43129/',root=resolve(process.argv[2],'web')
const start=()=>chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:[
 '--use-fake-device-for-media-stream=fps=60','--use-fake-ui-for-media-stream',
 '--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling']})
const browsers=[],tabs=[]
try{
 // Two tabs in one process share a physical capture session. A second
 // 720p lease then blocks an otherwise valid 1080p track promotion.
 for(const side of ['left','right']){
 const b=await start()
 browsers.push(b)
 const p=await b.newPage({viewport:{width:516,height:720}})
 const index=tabs.push(p)-1
 await p.exposeFunction('deliver',async message=>{
   const dest=tabs[1-index]
   if(dest&&!dest.isClosed())await dest.evaluate(async m=>{
    await window.phone.event(m)
    if(m.op==='invite')window.phone.action('video')
   },message).catch(e=>{if(!dest.isClosed())throw e})
 })
 console.log('BENCH Chrome',b.version(),availableParallelism(),'vCPU')
 p.on('pageerror',e=>console.error(e.name))
 p.on('console',m=>{if(/^QA [\w .,:-]{1,140}$/.test(m.text())) console.log(m.text())})
 await p.route('**/*',async route=>{
  const url=route.request().url()
  if(!url.startsWith(site))return route.abort()
  const name=new URL(url).pathname.slice(1)
  if(name==='left'||name==='right')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="calls/phone.css"><body>'})
  if(name==='screen.js')return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('./screen.js',import.meta.url))})
  if(name==='run.js')return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('./bench.js',import.meta.url))})
  if(!/^[a-zA-Z0-9_/-]+\.(css|js)$/.test(name)||!resolve(root,name).startsWith(root+'/'))return route.abort()
  return route.fulfill({path:resolve(root,name)}).catch(()=>route.abort())
 })
 const mode=process.env.QUALITY==='auto'?'auto':'full'
 console.log('BENCH quality',mode)
 const adapter=process.env.ADAPTER==='webview'?'webview':'browser'
 console.log('BENCH adapter',adapter)
 await p.addInitScript(({mode,adapter})=>{
   window.testQuality=mode
   // Select the app's WebView codec order. The bridge deliberately
   // makes NO claims about hardware or fast camera capabilities.
   if(adapter==='webview')window.Duo={}
 },{mode,adapter})
 await p.goto(site+side)
 await p.evaluate(async()=>{await import('/run.js')})
 }
 await tabs[0].evaluate(()=>window.phone.open())
 await Promise.all(tabs.map(tab=>tab.waitForFunction(()=>window.phone?.s?.connected&&window.phone.view.remote.readyState>=2,null,{timeout:15000})))
 const share=process.env.SHARE||'off'
 let pass=true
 const reasons=[]
 function check(ok,reason){if(!ok){pass=false;reasons.push(reason)}}
 if(share!=='off')await tabs[1].evaluate(async replay=>{const m=await import('/screen.js');window.runShare=m.startScreen(replay)},share==='replay')
 console.log('BENCH concurrent synthetic AVC screen',share)
 const warm=30,duration=60
 for(let i=0;i<=warm+duration;i++){
  if(i)await tabs[0].waitForTimeout(1000)
  const d=await Promise.all(tabs.map(tab=>tab.evaluate(()=>window.report())))
  if(d.some(x=>!x))throw Error('media interrupted')
  if(i<6||i%5===0)console.log('BENCH',i,JSON.stringify(d))
 }
 if(share!=='off'){
  const m=await tabs[1].evaluate(()=>{const s=window.runShare;s.stop();return s.log})
  const [a,z]=await tabs[1].evaluate(i=>[window.logs.stats[i],window.logs.stats.at(-1)],warm)
  const delivery=m.delivery.filter(x=>x[0]>=a.time&&x[0]<z.time).map(x=>x[1]).sort((a,b)=>a-b)
  const draw=m.paint.filter(x=>x[0]>=a.time&&x[0]<z.time)
  const delays=draw.map(x=>x[1]).sort((a,b)=>a-b)
  console.log('SCREEN',JSON.stringify({seen:m.seen,producerSkipped:m.skipped,repairs:m.repairs,error:m.error,
   handoffP95:delivery.length?Math.round(delivery[Math.ceil(delivery.length*.95)-1]):null,
   receiveP95:Math.round(draw.map(x=>x[2]).sort((a,b)=>a-b)[Math.ceil(draw.length*.95)-1]),
   painted:draw.length,fps:+(1000*draw.length/(z.time-a.time)).toFixed(2),
   p95:Math.ceil(delays[Math.ceil(draw.length*.95)-1]),max:Math.ceil(delays.at(-1)),late:delays.filter(t=>t>=200).length}))
  check(!m.error&&draw.length>0,'screen-data')
  check(draw.length*1000>=60*(z.time-a.time),'screen-draw-rate')
  check(delays[0]>=0&&delays.at(-1)<200,'screen-latency')
  if(m.error||!draw.length)process.exitCode=1
 }
 const result=await Promise.all(tabs.map(tab=>tab.evaluate(()=>window.logs)))
 await tabs[0].evaluate(()=>window.phone.action("end"))
 for(const [i,{frames,stats}] of result.entries()){
  const a=stats[warm],z=stats.at(-1),sec=(z.time-a.time)/1000
  const set=frames.slice(a.n,z.n),hi=set.filter(x=>x[1]===1920&&x[2]===1080)
  const delays=set.filter(x=>Number.isFinite(x[5])).map(x=>x[6]-x[5]).sort((a,b)=>a-b)
  const gaps=set.slice(1).map((x,j)=>x[6]-set[j][6]).sort((a,b)=>a-b)
  const pct=(vs,n)=>Math.round(vs[Math.ceil(vs.length*n/100)-1])
  const rate=k=>+((z[k]-a[k])/sec).toFixed(2)
  const valid=delays.length>=set.length*.95&&delays[0]>0&&delays.at(-1)<10000
  const elapsed=k=>z[k]-a[k]
  const avg=(k,n)=>+(1000*elapsed(k)/Math.max(1,elapsed(n))).toFixed(2)
  const codecs=[...new Set(stats.slice(warm).map(s=>s.codec))]
  const rendered=Number.isFinite(a.rendered)&&Number.isFinite(z.rendered)?rate('rendered'):null
  const periods=stats.slice(warm+1).map((s,j)=>{
   const prev=stats[warm+j]
   return 1000*(s.played-prev.played)/(s.time-prev.time)
  }).sort((a,b)=>a-b)
  const fhdSeconds=stats.slice(warm+1).filter(s=>s.h===1080&&s.w===1920).length
  // Show whole-frame counts too. 60.00 rounded to two places may still
  // fall short by one or more frames over a nonintegral interval.
  const expected=Math.ceil(sec*60)
  console.log('RESULT',JSON.stringify({i,codecs,rendered,fhdSeconds,expected,rxCount:elapsed('rx'),playCount:elapsed('played'),playP05:pct(periods,5),impl:z.impl,encoderMs:avg('te','tx'),decoderMs:avg('td','rx'),sec:+sec.toFixed(2),src:rate('src'),tx:rate('tx'),rx:rate('rx'),presented:rate('presented'),played:rate('played'),dropped:rate('drop'),callbacks:set.length,fhdCallbacks:hi.length,callbackFps:+(set.length/sec).toFixed(2),estimates:delays.length,nonpositive:delays.filter(v=>v<=0).length,valid,min:pct(delays,0.01),p50:pct(delays,50),p95:pct(delays,95),p99:pct(delays,99),max:pct(delays,100),late:delays.filter(v=>v>=200).length,gap95:pct(gaps,95),gapMax:pct(gaps,100)}))
  if(!set.length||rate('rx')<1)throw Error('no media')
  check(set.length===hi.length&&fhdSeconds===duration,'resolution-'+i)
  check(z.rx-a.rx>=60*sec,'decoded-rate-'+i)
  check(z.played-a.played>=60*sec,'playout-rate-'+i)
  check(valid&&delays.length===set.length&&delays.at(-1)<200,'sample-latency-'+i)
  check(gaps.at(-1)<200,'presentation-gap-'+i)

 }
 // Success of a measurement job is distinct from a performance pass.
 console.log('TARGET',share,pass?'MET':'NOT_MET',reasons.join(','))
 if(!pass)console.log('::warning::1080p60 under 200ms not met on this runner: '+reasons.join(','))
 if(!pass&&process.env.STRICT==='true')process.exitCode=1
}finally{await Promise.all(browsers.map(b=>b.close()))}
