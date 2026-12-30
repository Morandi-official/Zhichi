"""Profile UI on either a signed bundle or the unbundled pages. No network, music or real profiles."""
import os, sys, zipfile, mimetypes
from pathlib import Path
from playwright.sync_api import sync_playwright

site='https://appassets.androidplatform.net/ui/'
apk=zipfile.ZipFile(sys.argv[1]) if len(sys.argv)>1 else None
out=os.getenv('MINI_TEST_OUT')
web=Path(__file__).resolve().parent.parent/'web'
def resource(route):
    if not route.request.url.startswith(site):
        return route.abort()
    name=route.request.url[len(site):].split('?')[0]
    assert '..' not in name and not name.startswith('/')
    try:
        raw=apk.read('assets/'+name) if apk else (web/name).read_bytes()
    except (KeyError, FileNotFoundError):
        return route.fulfill(status=404)
    if name=='index.html':
        raw=raw.replace(b'</head>',b'<meta name="duo-profile" content="local"></head>')
    route.fulfill(body=raw,content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream')

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),
        args=['--disable-background-networking','--disable-dev-shm-usage','--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND'])
    p=b.new_page(viewport={'width':393,'height':852},has_touch=True,is_mobile=True)
    p.set_default_timeout(4800)
    errors=[]
    p.on('pageerror',lambda e: (errors.append(e),print('script error',str(e)[:130])))
    p.route('**/*',resource)
    p.add_init_script("""(()=>{
      window.WebSocket=class{constructor(){throw Error('offline test')}}
      const self='0'+JSON.stringify({key:'1'.repeat(32),name:'晴天',avatar:2})
      window.DuoProfile={open:()=>JSON.stringify({self}),save:()=>true}
      window.sample={track:'T1',title:'夜航星河',artist:'灯塔与夏夜',duration:221000,pos:85000,
        playing:true,canPrev:true,canNext:true,canSeek:true,canPause:true,canPlay:true,cover:''}
      window.count=0;window.calls=[];window.trackInfo=null
      window.motion=state=>window.dispatchEvent(new CustomEvent('duoMusic',{detail:{state}}))
      window.Duo={appOrientation(){},buzz(){},musicAction(t,op){
        if(t!=='local')throw Error('Bad token')
        if(op==='open'){calls.push('open');setTimeout(()=>motion('shown'),1)}
        return true
      },musicMini(t,op,key,pos){
        if(t!=='local')throw Error('Bad token')
        if(op==='status'){count++;return JSON.stringify(trackInfo)}
        if(op==='close')return 'true'
        const s=trackInfo
        if(key!==s?.track)return 'false'
        calls.push(op)
        if(op==='next'||op==='prev'){
          s.track=op==='next'?'T2':'T1'
          s.title=op==='next'?'<回到夏天>':'夜航星河'
        }else if(op==='pause'||op==='play')s.playing=op==='play'
        else if(op==='seek')s.pos=pos
        return 'true'
      }}
    })()""")
    p.goto(site+'index.html',wait_until='domcontentloaded')
    def tap(q):p.locator('#pages '+q+':visible').first.tap()
    tap('[data-action=me]')
    idle=p.locator('button.cloud-pass')
    idle.wait_for()
    idle.tap()
    p.wait_for_function('calls.length===1')
    p.wait_for_timeout(80)
    p.evaluate("trackInfo={...sample};motion('returned')")
    root=p.locator('#pages .mini-music')
    root.wait_for()
    assert root.locator('b').inner_text()=='夜航星河'
    assert root.locator('time').first.inner_text()=='1:25'
    for w,h in [(320,650),(393,852),(852,393),(800,1132),(1132,800)]:
        p.set_viewport_size({'width':w,'height':h})
        root.scroll_into_view_if_needed()
        p.wait_for_timeout(180)
        assert root.evaluate("""r=>{const rect=r.getBoundingClientRect()
            return rect.left>=0&&rect.right<=innerWidth+1&&r.scrollWidth<=r.clientWidth+1&&
             r.querySelector('b').clientWidth>=50&&Array.from(r.querySelectorAll('button')).every(
                n=>n.clientWidth>=40&&n.clientHeight>=40)&&
             r.querySelector('.mini-keys').getBoundingClientRect().left>=r.querySelector('.mini-open').getBoundingClientRect().right-1}"""),w
        assert p.locator('.my-profile').evaluate("""r=>{
            const cells=Array.from(r.querySelectorAll('.musicpass,.cloud-pass,.device-link'),n=>n.getBoundingClientRect())
            return cells.length===5&&cells.every((a,i)=>cells.slice(i+1).every(b=>
              a.bottom<=b.top||b.bottom<=a.top||a.right<=b.left||b.right<=a.left))
        }"""),w
        if out:p.screenshot(path=str(Path(out)/('mini-'+str(w)+'.png')))
    p.set_viewport_size({'width':393,'height':852})
    for op in ('pause','play','next','prev'):
        tap('[data-mini='+op+']')
        p.wait_for_function("op=>calls.at(-1)===op",arg=op)
        p.wait_for_function("()=>!document.querySelector('[data-mini=next]').disabled")
        if op=='next':assert root.locator('b').inner_text()=='<回到夏天>'
    slider=root.locator('input')
    slider.scroll_into_view_if_needed()
    box=slider.bounding_box()
    p.touchscreen.tap(box['x']+.73*box['width'],box['y']+.5*box['height'])
    p.wait_for_function("calls.at(-1)==='seek'")
    assert 145000<p.evaluate('trackInfo.pos')<175000
    p.wait_for_function("!document.querySelector('[data-mini=next]').disabled")
    tap('.mini-open')
    p.wait_for_timeout(100)
    p.evaluate("trackInfo.title='悬浮控制 · 很长很长的歌名'.repeat(15);trackInfo.canSeek=false;motion('returned')")
    p.wait_for_function("document.querySelector('.mini-music input').disabled")
    assert root.locator('.mini-open small svg').count()==1
    assert root.evaluate('r=>r.scrollWidth<=r.clientWidth+1')
    assert p.evaluate('calls')==['open','pause','play','next','prev','seek','open']
    # Repaint, stop and navigations must not create additional operations.
    p.evaluate("trackInfo.playing=false;motion('returned')")
    root.locator('[data-mini=play]').wait_for()
    p.evaluate('duoVisibility(true)')
    p.wait_for_timeout(50)
    count=p.evaluate('count')
    p.wait_for_timeout(1350)
    assert p.evaluate('count')==count
    p.evaluate("trackInfo.playing=true;duoVisibility(false)")
    root.locator('[data-mini=pause]').wait_for()
    assert len(p.evaluate('calls'))==7
    tap('[data-action=home]')
    n=p.evaluate('count')
    p.wait_for_timeout(1400)
    assert p.evaluate('count')==n
    tap('[data-action=me]')
    root.wait_for()
    # Reproduce a physical press while the private service answers. The
    # right of the idle launcher becomes "next" in the miniature. A single
    # gesture on the original launcher must never switch tracks.
    p.set_viewport_size({'width':379,'height':842})
    p.wait_for_timeout(200)
    next_rect=root.locator('[data-mini=next]').bounding_box()
    p.evaluate('trackInfo=null')
    idle.wait_for()
    cdp=p.context.new_cdp_session(p)
    rect=idle.bounding_box()
    x=next_rect['x']+next_rect['width']*.5
    y=rect['y']+rect['height']*.5
    assert rect['x']<x<rect['x']+rect['width']
    assert next_rect['y']<y<next_rect['y']+next_rect['height']
    cdp.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=x,y=y)]))
    p.wait_for_timeout(55)
    p.evaluate("trackInfo={...sample};motion('returned')")
    p.wait_for_timeout(105)
    cdp.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
    p.wait_for_function('calls.length>7')
    assert p.evaluate('calls.slice(7)')==['open']
    p.evaluate("motion('returned')")
    root.wait_for()
    # The reverse transition must not take a transport press and open the app.
    cdp.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=x,y=y)]))
    p.wait_for_timeout(55)
    p.evaluate("trackInfo=null;for(let i=0;i<6;i++)motion('returned')")
    p.wait_for_timeout(105)
    cdp.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
    idle.wait_for()
    assert p.evaluate('calls.slice(7)')==['open']
    cdp.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=x,y=y)]))
    p.wait_for_timeout(55)
    p.evaluate("trackInfo={...sample};motion('returned')")
    p.wait_for_timeout(85)
    cdp.send('Input.dispatchTouchEvent',dict(type='touchCancel',touchPoints=[]))
    root.wait_for()
    assert p.evaluate('calls.slice(7)')==['open']
    print('PASS launcher touch survives late service attach, detach and cancel')
    # The time labels and the card's padding used to be dead tap targets.
    # They open the local player, while the range input stays independent.
    for w,h in [(393,852),(852,393),(800,1132)]:
        p.set_viewport_size({'width':w,'height':h})
        root.scroll_into_view_if_needed()
        p.wait_for_timeout(170)
        before=p.evaluate('calls.length')
        box=root.bounding_box()
        p.touchscreen.tap(box['x']+20,box['y']+box['height']-16)
        p.wait_for_function('n=>calls.length>n',arg=before)
        assert p.evaluate('n=>calls.slice(n)',before)==['open']
        p.wait_for_timeout(40)
        p.evaluate("motion('returned')")
    # A service may accept a request but never change state. The user must
    # receive feedback, and the client must not repeat it or show fake success.
    p.evaluate("""()=>{
      const old=Duo.musicMini
      Duo.musicMini=(t,op,track,pos)=>{
        if(op!=='next')return old(t,op,track,pos)
        calls.push(op)
        return 'true'
      }
      window.rejected=(track)=>dispatchEvent(new CustomEvent('duoMusicMiniRejected',{detail:{op:'next',track}}))
    }""")
    before=p.evaluate('calls.length')
    tap('[data-mini=next]')
    p.evaluate("rejected('obsolete')")
    assert root.locator('[data-mini=next]').is_disabled()
    p.wait_for_function("document.getElementById('toast').textContent.includes('尚未确认')")
    assert not root.locator('[data-mini=next]').is_disabled()
    assert p.evaluate('n=>calls.slice(n)',before)==['next']
    assert root.locator('b').inner_text()=='夜航星河'
    tap('[data-mini=next]')
    p.evaluate('rejected(trackInfo.track)')
    assert not root.locator('[data-mini=next]').is_disabled()
    assert '暂时无法操作' in p.locator('#toast').inner_text()
    print('PASS card tap phone/tablet, service timeout, delayed rejection, no accidental double skip')
    assert not errors,errors
    print('PASS profile mini launch, return, progress, local transport, seek, reentry, 5 sizes, stop observing, end')
    b.close()
