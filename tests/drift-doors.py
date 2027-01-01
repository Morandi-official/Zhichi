"""Render source modules with the actual Chromium canvas and result sheet."""
from pathlib import Path
import mimetypes, os
from playwright.sync_api import sync_playwright

root='https://appassets.androidplatform.net/ui/'
source=Path(__file__).resolve().parents[1]/'web'
out=os.environ.get('DRIFT_SCREENSHOTS')
def supply(route):
    if not route.request.url.startswith(root): return route.abort()
    f=route.request.url[len(root):]
    if f=='test.html':
        return route.fulfill(content_type='text/html',body='<meta charset="utf-8"><link rel="stylesheet" href="style.css"><div id="bondBar" class="bf-float" style="position:fixed;width:161px;height:38px"></div><div id="duocall" class="cw-play cw-mini"><div class="cw-shell" style="position:fixed;width:100px;height:73px"></div></div><canvas id="board" width="1280" height="720" style="width:100%;height:100%"></canvas><div id="finish"></div>')
    if '..' in f or f.startswith('/'):return route.abort()
    try:data=(source/f).read_bytes()
    except (KeyError,FileNotFoundError):return route.abort()
    route.fulfill(body=data,content_type=mimetypes.guess_type(f)[0])
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    p=b.new_page(viewport={'width':852,'height':393},has_touch=True)
    p.route('**/*',supply)
    errors=[]
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.goto(root+'test.html')
    p.evaluate("""async()=>{
      const game=(await import('./games/drift.js')).default
      const {dialog}=await import('./views.js')
      const g=document.querySelector('canvas').getContext('2d')
      const check=v=>{if(!v)throw Error('drift screen check')}
      const fx=seat=>({seat,mem:{},alpha:1,now:0,dt:1/30,age:.03,rtt:.065,sound(){},buzz(){},quality:seat?'low':'high',reduceMotion:!!seat})
      const views=[fx(0),fx(1)]
      let s
      function draw(i){
        let f=views[i],snapshot=game.view(s,i)
        f.now=s.t
        game.draw(g,snapshot,f)
        f.prev=snapshot
      }
      function click(i,x,y){
        const a=game.touch(game.view(s,i),{type:'down',id:1,x,y},views[i])
        check(a);game.input(s,i,a)
      }
      window.startRace=(id,i)=>{
        s=game.create(231711,4,true)
        for(let j=0;j<2;j++){
          views[j]=fx(j)
          draw(j);click(j,390,630);click(j,100+372*(id%3),124+234*Math.floor(id/3))
        }
        for(let n=0;n<46;n++)game.step(s,1/30)
        check(s.phase==='grid'&&s.p.length===4&&s.id===id&&s.series.length===3)
        draw(i)
        check(g.canvas.classList.contains('drift-field'))
        const bar=document.querySelector('#bondBar').getBoundingClientRect()
        const call=document.querySelector('.cw-shell').getBoundingClientRect()
        check(bar.left>0&&bar.top>innerHeight*.13&&bar.right<innerWidth*.38)
        check(call.right<innerWidth&&call.top>innerHeight*.18&&call.left>innerWidth*.62)
      }
      const {gateFor}=await import('./games/drift/race.js')
      window.previewGate=(i,offset,charged)=>{
        const backup=s
        s=structuredClone(backup)
        s.phase='race';s.clock=12;s.t=17
        let n=1
        while(n<120&&!gateFor(s,n))n++
        const m=gateFor(s,n)
        const car=s.p[i]
        Object.assign(car,{x:m.cyan*.44,next:n,v:54,d:m.d-offset,stars:charged?3:2,star:charged?2.1:0})
        views[i].mem.gates=car.stars
        draw(i)
        s=backup
      }
      window.drive=i=>{
        // Exercise each stage and both pit selections with short state fixtures.
        for(let stage=0;stage<3;stage++){
          for(let n=0;n<200&&s.phase!=='race';n++)game.step(s,1/30)
          check(s.stage===stage&&s.phase==='race')
          for(let j=0;j<4;j++)Object.assign(s.p[j],{next:999,x:0,d:s.length-.1-j*.28,v:55,stars:7+j,perfect:3})
          game.step(s,1/30)
          if(stage<2){
            check(s.phase==='break')
            for(let j=0;j<2;j++){draw(j);click(j,160+372*j,438)}
          }
        }
        draw(i)
        check(!g.canvas.classList.contains('drift-field'))
        check(s.result&&s.result.order.length===4)
        window.score=seat=>{
          const r={game:'drift',seat,outcome:s.result,players:[{name:'青色赛车手'},{name:'<b>赛手二</b>'}]}
          document.getElementById('finish').innerHTML=dialog({room:r,page:'play'},'end')
          check(document.querySelectorAll('.race-place').length===4&&!document.querySelector('.race-place b'))
          return Array.from(document.querySelectorAll('.race-place')).map(e=>e.innerText)
        }
      }
    }""")
    for id in range(6):
        p.evaluate(f'startRace({id},{id%2})')
        if out:p.screenshot(path=Path(out)/f'grid{id}.jpg')
        p.evaluate(f'previewGate({id%2},{[30,48,20,62,10,24][id]},false)')
        if out:p.screenshot(path=Path(out)/f'gate{id}.jpg')
        p.evaluate(f'previewGate({id%2},80,true)')
        if out:p.screenshot(path=Path(out)/f'star{id}.jpg')
    p.evaluate('drive(0)')
    for w,h in [(852,393),(640,360),(1024,724),(560,300)]:
        p.set_viewport_size({'width':w,'height':h})
        for j in range(2):
            rows=p.evaluate(f'score({j})')
            assert all(word in ''.join(rows) for word in ('我','追风','星芒'))
            assert p.locator('[data-action=again]').is_visible()
            assert '漂移加速 9 次' in p.locator('.race-recap').inner_text()
            assert p.locator('.race-place').evaluate_all('els=>els.every(e=>e.scrollWidth<=e.clientWidth+1)')
            p.wait_for_timeout(330)
            if out and not j:p.screenshot(path=Path(out)/f'end{w}.jpg')
    assert not errors,errors
    b.close()
    print('PASS six grids, both seats, three stages, pit upgrades and final standings at four screen sizes')
