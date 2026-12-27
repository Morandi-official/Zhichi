"""Offline synthetic timeline. No device, microphone, real account or server."""
from pathlib import Path
from urllib.parse import urlsplit
import shutil
from playwright.sync_api import sync_playwright

assets = Path(__file__).resolve().parents[1] / 'web'
if not assets.is_dir():
    assets = Path.cwd() / 'web'
fixture = Path(__file__).resolve().with_name('day-glass.html')
origin = 'https://fixture.invalid/ui/'
init = r"""
localStorage.duo_self=JSON.stringify({key:'a'.repeat(32),name:'测试',avatar:0})
window.WebSocket=class {
 constructor(){window.daySocket=this;setTimeout(()=>{this.readyState=1;this.onopen?.()},10)}
 send(raw){const {op,q}=JSON.parse(raw);if(op==='hello')setTimeout(()=>this.onmessage?.({data:JSON.stringify({op:'ack',q})}),5)}
 close(){this.readyState=3}
}
window.urls=new Set()
const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL)
URL.createObjectURL=obj=>{const u=create(obj);urls.add(u);return u}
URL.revokeObjectURL=u=>{urls.delete(u);revoke(u)}
window.records={playing:0,notes:0,requests:[],running:0,peak:0}
window.Audio=class {
 play(){records.playing++;records.notes++;this.live=true;return Promise.resolve()}
 pause(){if(this.live)records.playing--;this.live=false}
 removeAttribute(){} load(){}
}
window.waits=new Map()
window.holdPhotos=true
window.releaseAll=()=>{holdPhotos=false;for(const release of waits.values())release()}
window.releaseOne=()=>waits.values().next().value?.()
const id=n=>(''+n).padStart(32,'0')
const jpg=()=>document.createElement('canvas').toDataURL('image/jpeg').split(',')[1]
const photos=i=>Array.from({length:9},(_,j)=>({id:id(i*10+j+1),mime:'image/jpeg'}))
const post=i=>({id:id(1000+i),text:'记录 '+i,comments:[],mine:true,at:Date.now(),media:[
 ...photos(i),{id:id(5000+i),mime:'audio/mp4',duration:5}]})
window.fetch=async(url,{body,signal})=>{
 const q=JSON.parse(body)
 if(q.op==='calendar')return Response.json({pair:'',days:[]})
 if(q.op==='list'){
   const after=q.before?+q.before-999:0
   const posts=Array.from({length:12},(_,i)=>post(i+after))
   return Response.json({pair:'',posts,more:after<12})
 }
 if(q.op!=='media')throw Error('unexpected request')
 const n=+q.id, audio=n>=5000
 records.requests.push(n)
 records.peak=Math.max(records.peak,++records.running)
 try{
  if(!audio&&holdPhotos)await new Promise((resolve,reject)=>{
   waits.set(n,resolve)
   const cancel=()=>reject(new DOMException('interrupted','AbortError'))
   if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true})
  })
  if(window.retryFixture&&n===1){
   window.retryFixture=false
   return Response.json({error:'测试连接中断'}, {status:503})
  }
  return Response.json({mime:audio?'audio/mp4':'image/jpeg',data:audio?'AAAA':jpg()})
 }finally{records.running--;waits.delete(n)}
}
window.jump=i=>document.querySelectorAll('.mo-card')[i].scrollIntoView({block:'start',behavior:'instant'})
"""
def serve(route):
    path = route.request.url
    if not path.startswith(origin):
        return route.abort()
    name = urlsplit(path).path[4:]
    if not name or '..' in name or name.startswith('/'):
        return route.abort()
    f = fixture if name == 'index.html' else assets / name
    if not f.is_file():
        return route.abort()
    return route.fulfill(path=f)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=[
        '--no-sandbox', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'])
    ctx = browser.new_context(is_mobile=True, has_touch=True, locale='zh-CN',
        viewport={'width':360,'height':800}, service_workers='block')
    ctx.route('**/*', serve)
    p = ctx.new_page()
    err = []
    p.on('pageerror', lambda e:err.append(str(e)))
    p.set_default_timeout(20000)
    p.add_init_script(init)
    p.goto(origin+'index.html')
    p.locator('[data-action=day]').click()
    p.wait_for_function('waits.size>=2')
    p.evaluate('jump(5)')
    p.wait_for_timeout(220)
    # Trigger a voice note with previous gallery requests still stalled.
    p.locator('[data-day=listen]').nth(5).click()
    p.wait_for_timeout(240)
    heard = p.evaluate('records.notes')
    before=p.evaluate('''()=>{
      const s=document.querySelector('#mo-scroll').getBoundingClientRect()
      return Array.from(document.querySelectorAll('img[data-asset]')).filter(img=>{
        const r=img.getBoundingClientRect()
        return r.bottom>=s.top-150&&r.top<=s.bottom+150
      }).map(img=>+img.dataset.asset)
    }''')
    abandoned=p.evaluate('Array.from(waits.keys()).filter(n=>n<10)')
    p.evaluate('releaseOne()')
    p.wait_for_timeout(200)
    first = p.evaluate('records.requests.filter(n=>n<5000).at(-1)')
    print('Busy-queue voice starts before photos unblock',heard,'first new thumbnail',first,flush=True)
    p.evaluate('releaseAll()')
    p.wait_for_function('records.notes===1&&records.running===0')
    p.evaluate('window.savedCard=document.querySelectorAll(".mo-card")[5]')
    p.locator('[data-day=comment]').nth(5).click()
    p.locator('#mo-reply').fill('草稿')
    p.locator('[data-day=comment]').nth(5).click()
    kept = p.evaluate('savedCard.isConnected && records.playing===1')
    print('Original article and active voice retained across reply toggle',kept,flush=True)
    if p.evaluate('records.playing'):
        p.locator('[data-day=listen]').nth(5).click()
    p.locator('[data-day=comment]').nth(5).click()
    assert p.locator('#mo-reply').input_value()=='草稿'
    p.locator('[data-day=comment]').nth(5).click()
    for i in range(12):
        p.evaluate('jump(%d)'%i)
        p.wait_for_function('''i=>{
          const a=document.querySelectorAll('.mo-card')[i];
          return Array.from(a.querySelectorAll('img[data-asset]')).every(im=>im.naturalWidth>0)
        }''',arg=i)
    p.wait_for_function("document.querySelectorAll('.mo-card').length===24")
    for i in range(12,24):
        p.evaluate('jump(%d)'%i)
        p.wait_for_function('''i=>Array.from(document.querySelectorAll('.mo-card')[i].querySelectorAll('img[data-asset]')).every(im=>im.naturalWidth>0)''',arg=i)
    p.wait_for_timeout(160)
    count=p.evaluate('urls.size')
    print('Live object URLs after 24 nine-image posts',count,'peak concurrently requested',p.evaluate('records.peak'),flush=True)
    p.evaluate('jump(0)')
    p.wait_for_function("document.querySelector('img[data-asset]').naturalWidth>0")
    p.locator('[data-day=zoom]').first.click()
    p.wait_for_function("document.querySelector('#mo-view img')?.naturalWidth>0")
    p.locator('[data-day=nextImg]').click()
    p.wait_for_function("document.querySelector('#mo-view img')?.naturalWidth>0")
    p.locator('#day-layer [data-day=close]').first.click()
    assert p.evaluate('records.peak<=3')
    p.evaluate('holdPhotos=true;jump(8)')
    p.wait_for_timeout(130)
    p.locator('nav [data-action=day]').click()
    p.wait_for_function('waits.has(1)')
    assert p.evaluate('urls.size===0'),p.evaluate('urls.size')
    assert p.evaluate('records.peak<=3')
    # An interrupted request can be retried by tapping its actual image.
    # Simulate a WebView without Uint8Array.fromBase64 support.
    p.evaluate('''()=>{
        window.retryFixture=true
        window.retryStart=records.requests.filter(x=>x===1).length
        Uint8Array.fromBase64=undefined
        releaseAll()
    }''')
    p.wait_for_function("document.querySelector('img[data-asset]')?.alt==='轻点重试'")
    p.wait_for_function("records.running===0")
    assert p.evaluate('records.requests.filter(x=>x===1).length===retryStart')
    p.locator('[data-day=zoom]').first.click()
    p.wait_for_function("document.querySelector('#mo-view img')?.naturalWidth>0")
    p.locator('#day-layer [data-day=close]').first.click()
    assert p.evaluate('records.requests.filter(x=>x===1).length===retryStart+1')
    assert p.evaluate("document.querySelector('img[data-asset]').naturalWidth>0")
    print('PASS old WebView decoder, failed image retry, no automatic retry loop')
    assert not err,err
    assert heard==1 and kept and count<=32
    assert first in before and not abandoned,(first,before,abandoned)
    print('PASS bounded Day gallery, stale requests, voice priority, reply drafts, pagination, re-entry and zoom')
    browser.close()
