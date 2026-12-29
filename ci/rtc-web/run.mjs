// Actual production Phone, two isolated frame contexts, local signaling and synthetic A/V.
// getStats counters and rVFC capture time estimates cover different pipeline stages.
import {chromium} from 'playwright-core'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {availableParallelism} from 'node:os'
const site='http://127.0.0.1:43129/',root=resolve(process.argv[2],'web')
const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:[
 '--use-fake-device-for-media-stream=fps=60','--use-fake-ui-for-media-stream',
 '--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling']})
try{
 const p=await b.newPage({viewport:{width:1120,height:800}})
 console.log('BENCH Chrome',b.version(),availableParallelism(),'vCPU')
 p.on('pageerror',e=>console.error(e.name))
 p.on('console',m=>{if(/^QA [\w .,:-]{1,140}$/.test(m.text())) console.log(m.text())})
 await p.route('**/*',async route=>{
  const url=route.request().url()
  if(!url.startsWith(site))return route.abort()
  const name=new URL(url).pathname.slice(1)
  if(name==='')return route.fulfill({contentType:'text/html',body:'<style>iframe{width:46vw;height:90vh}</style><iframe src="/left"></iframe><iframe src="/right"></iframe>'})
  if(name==='left'||name==='right')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="calls/phone.css"><body>'})
  if(name==='screen.js')return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('./screen.js',import.meta.url))})
  if(name==='run.js')return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('./bench.js',import.meta.url))})
  if(!/^[a-zA-Z0-9_/-]+\.(css|js)$/.test(name)||!resolve(root,name).startsWith(root+'/'))return route.abort()
  return route.fulfill({path:resolve(root,name)}).catch(()=>route.abort())
 })
 const mode=process.env.QUALITY==='auto'?'auto':'full'
 console.log('BENCH quality',mode)
 await p.addInitScript(mode=>{window.testQuality=mode},mode)
 await p.goto(site)
 await p.evaluate(async()=>{await Promise.all(Array.from(frames,f=>f.eval("import('/run.js')")));frames[0].phone.open()})
 await p.waitForFunction(()=>Array.from(frames).every(f=>f.phone?.s?.connected&&f.phone.view.remote.readyState>=2),null,{timeout:15000})
 const share=process.env.SHARE||'off'
 let pass=true
 const reasons=[]
 function check(ok,reason){if(!ok){pass=false;reasons.push(reason)}}
 if(share!=='off')await p.evaluate(replay=>frames[1].eval("import('/screen.js').then(m=>{window.runShare=m.startScreen("+replay+")})"),share==='replay')
 console.log('BENCH concurrent synthetic AVC screen',share)
 const warm=30,duration=60
 for(let i=0;i<=warm+duration;i++){
  if(i)await p.waitForTimeout(1000)
  const d=await p.evaluate(()=>Promise.all(Array.from(frames,f=>f.report())))
  if(d.some(x=>!x))throw Error('media interrupted')
  if(i<6||i%5===0)console.log('BENCH',i,JSON.stringify(d))
 }
 if(share!=='off'){
  const m=await p.evaluate(()=>{const s=frames[1].runShare;s.stop();return s.log})
  const [a,z]=await p.evaluate(i=>[frames[1].logs.stats[i],frames[1].logs.stats.at(-1)],warm)
  const draw=m.paint.filter(x=>x[0]>=a.time&&x[0]<z.time)
  const delays=draw.map(x=>x[1]).sort((a,b)=>a-b)
  console.log('SCREEN',JSON.stringify({seen:m.seen,producerSkipped:m.skipped,repairs:m.repairs,error:m.error,
   painted:draw.length,fps:+(1000*draw.length/(z.time-a.time)).toFixed(2),
   p95:Math.ceil(delays[Math.ceil(draw.length*.95)-1]),max:Math.ceil(delays.at(-1)),late:delays.filter(t=>t>=200).length}))
  check(!m.error&&draw.length>0,'screen-data')
  check(draw.length*1000>=60*(z.time-a.time),'screen-draw-rate')
  check(delays[0]>=0&&delays.at(-1)<200,'screen-latency')
  if(m.error||!draw.length)process.exitCode=1
 }
 const result=await p.evaluate(()=>Array.from(frames,f=>f.logs))
 await p.evaluate(()=>frames[0].phone.action("end"))
 for(const [i,{frames,stats}] of result.entries()){
  const a=stats[warm],z=stats.at(-1),sec=(z.time-a.time)/1000
  const set=frames.slice(a.n,z.n),hi=set.filter(x=>x[1]===1920&&x[2]===1080)
  const delays=set.filter(x=>Number.isFinite(x[5])).map(x=>x[6]-x[5]).sort((a,b)=>a-b)
  const gaps=set.slice(1).map((x,j)=>x[6]-set[j][6]).sort((a,b)=>a-b)
  const pct=(vs,n)=>Math.round(vs[Math.ceil(vs.length*n/100)-1])
  const rate=k=>+((z[k]-a[k])/sec).toFixed(2)
  const valid=delays.length>=set.length*.95&&delays[0]>0&&delays.at(-1)<10000
  console.log('RESULT',JSON.stringify({i,sec:+sec.toFixed(2),src:rate('src'),tx:rate('tx'),rx:rate('rx'),presented:rate('presented'),played:rate('played'),dropped:rate('drop'),callbacks:set.length,fhdCallbacks:hi.length,callbackFps:+(set.length/sec).toFixed(2),estimates:delays.length,nonpositive:delays.filter(v=>v<=0).length,valid,min:pct(delays,0.01),p50:pct(delays,50),p95:pct(delays,95),p99:pct(delays,99),max:pct(delays,100),late:delays.filter(v=>v>=200).length,gap95:pct(gaps,95),gapMax:pct(gaps,100)}))
  if(!set.length||rate('rx')<1)throw Error('no media')
  check(set.length===hi.length,'resolution-'+i)
  check(z.rx-a.rx>=60*sec,'decoded-rate-'+i)
  check(z.played-a.played>=60*sec,'playout-rate-'+i)
  check(valid&&delays.length===set.length&&delays.at(-1)<200,'sample-latency-'+i)
  check(gaps.at(-1)<200,'presentation-gap-'+i)

 }
 // Success of a measurement job is distinct from a performance pass.
 console.log('TARGET',share,pass?'MET':'NOT_MET',reasons.join(','))
 if(!pass)console.log('::warning::1080p60 under 200ms not met on this runner: '+reasons.join(','))
 if(!pass&&process.env.STRICT==='true')process.exitCode=1
}finally{await b.close()}
