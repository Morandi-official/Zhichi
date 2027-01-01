"""Fullscreen checks against the production Vue build and a private loopback stack.

Run python3 -B tests/legado_fullscreen.py after building ../legado-web. Mobile
viewports exercise real WebKit and Chromium but cannot emulate real system UI.
"""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from legado_browser import Android, OLD, browser, expect_reading, stack


def view(size):
    return dict(zip(('width','height'),size))


def verify_layout(page,selector):
    expect(page.locator(".el-loading-mask:visible")).to_have_count(0)
    page.wait_for_function("""() => Math.abs(parseFloat(getComputedStyle(document.body).height)
         - (visualViewport?.height ?? innerHeight)) < 2""")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    bad=page.locator(selector).evaluate_all("""els=>els.filter(e=>{
      const r=e.getBoundingClientRect()
      return r.width<30 || r.height<32 || r.x < -1 || r.y < -2 ||
        r.right > innerWidth+1 || r.bottom > innerHeight+2 ||
        !e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }).map(e=>[e.className,e.innerText.slice(0,10),e.getBoundingClientRect()])""")
    assert not bad,bad


def controls(page):
    if not page.locator('.tool-bar').is_visible():
        page.mouse.click(*[n//2 for n in page.viewport_size.values()])
    expect(page.locator('.tool-bar')).to_be_visible()
    verify_layout(page,'.tool-bar .tool-icon,.read-bar .tool-icon')


def capture(page,file):
    if os.getenv('READER_DEBUG'):
        page.screenshot(path=str(Path(os.environ['READER_DEBUG'])/(file+'.png')))


def check(b,bt,origin,code,mode,sizes):
    mobile=mode in ('phone','app')
    opts={}
    if mobile and bt.name=='webkit':
        opts['user_agent']=('Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) '
                            'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 '
                            'Mobile/15E148 Safari/604.1')
    ctx=b.new_context(viewport=view(sizes[0]),is_mobile=mobile,has_touch=mobile,
                      ignore_https_errors=True,**opts)
    if mode=='denied':
        ctx.add_init_script("""Element.prototype.requestFullscreen = () =>
            Promise.reject(new DOMException('not allowed','NotAllowedError'))""")
    elif mode=='app':
        ctx.add_init_script("""for(const key of ['requestFullscreen','webkitRequestFullscreen'])
          Object.defineProperty(Element.prototype,key,{value:undefined})
          Object.defineProperty(navigator,'standalone',{value:true})""")
    elif mode=='prefixed':
        ctx.add_init_script("""Object.defineProperty(Element.prototype,'requestFullscreen',{value:undefined})
           Object.defineProperty(document,'exitFullscreen',{value:undefined})""")
    page=ctx.new_page()
    page.set_default_timeout(6000)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    prefix=bt.name+'-'+mode
    print('Start',prefix,flush=True)
    try:
        page.goto(origin+'/read/')
        page.locator('#pass').fill(code)
        page.locator('#enter').click()
        old=page.locator('.book').filter(has_text=OLD)
        expect(old).to_be_visible()
        toggle=page.locator('button.fullscreen-toggle')
        expect(toggle).to_have_attribute('aria-pressed','false')
        for size in sizes:
            page.set_viewport_size(view(size))
            verify_layout(page,'.fullscreen-toggle,.book')
            capture(page,prefix+'-'+str(size[0]))
        page.set_viewport_size(view(sizes[0]))
        toggle.click()
        expect(toggle).to_have_attribute('aria-pressed','true')
        native=page.evaluate('!!(document.fullscreenElement || document.webkitFullscreenElement)')
        print(' ',prefix,'native' if native else 'immersive',flush=True)
        if mode in ('denied','app'):
            assert not native
            expect(page.locator('.fullscreen-hint')).not_to_contain_text('主屏幕')
        elif mode=='phone' and not native and bt.name=='webkit':
            expect(page.locator('.fullscreen-hint')).to_contain_text('添加到主屏幕')
        elif mode=='desktop' or bt.name=='chromium':
            assert native
        capture(page,prefix+'-expanded')
        old.click()
        expect_reading(page,8)
        expect(toggle).to_have_attribute('aria-pressed','true')
        # Exercise the existing vertical anchor test in its own mode.
        # Paged fullscreen, keyboard and turn tests live in legado_pages.py.
        if page.locator('.leaves').count():
            controls(page)
            page.locator('.tool-icon').filter(has_text='设置').click()
            page.get_by_role('button',name='上下滚动').click()
            page.locator('.settings-title button').click()
            expect(page.locator('.leaves')).to_have_count(0)
        page.wait_for_function('scrollY > 0')
        anchor=page.locator('.paragraph-text').nth(40)
        anchor.evaluate('el => el.scrollIntoView({block:"start"})')
        page.evaluate('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))')
        controls(page)
        toggle.click()
        expect(toggle).to_have_attribute('aria-pressed','false')
        controls(page)
        toggle.click()
        expect(toggle).to_have_attribute('aria-pressed','true')
        for size in sizes:
            page.set_viewport_size(view(size))
            controls(page)
            capture(page,prefix+'-rail-'+str(size[0]))
            expect_reading(page,8)
            line=anchor.bounding_box()
            assert line and -line['height'] < line['y'] < 120,(size,line)
        page.keyboard.press('Escape')
        expect(toggle).to_have_attribute('aria-pressed','false')
        controls(page)
        toggle.click()
        expect(toggle).to_have_attribute('aria-pressed','true')
        controls(page)
        page.locator('.tool-icon').filter(has_text='设置').click()
        settings=page.locator('.settings-wrapper:visible')
        expect(settings).to_be_visible()
        settings.locator('.settings-title button').click()
        expect(settings).not_to_be_visible()
        page.locator('.tool-icon').filter(has_text='书架').click()
        expect(old).to_be_visible()
        expect(toggle).to_have_attribute('aria-pressed','true')
        toggle.click()
        expect(toggle).to_have_attribute('aria-pressed','false')
        toggle.click()
        expect(toggle).to_have_attribute('aria-pressed','true')
        page.locator('#logout').click()
        expect(page.locator('#pass')).to_be_visible()
        page.wait_for_function('!(document.fullscreenElement || document.webkitFullscreenElement)')
        assert not errors,errors
        print('PASS',prefix,flush=True)
    except Exception:
        print('FAIL',prefix,errors,page.viewport_size,flush=True)
        capture(page,prefix+'-failure')
        raise
    finally:
        ctx.close()


def main():
    with stack() as (origin,ca,lib,keys), sync_playwright() as p:
        for key,bt in zip(keys,[p.webkit,p.chromium]):
            if os.getenv('READER_BROWSER') not in (None,bt.name): continue
            phone=Android(origin,ca,key)
            phone.seed()
            with browser(bt) as b:
                sizes=[('desktop',[(1280,800),(768,1024),(1024,768)]),
                       ('phone',[(390,844),(320,568),(568,320),(844,390)]),
                       ('denied',[(960,640)]),('app',[(375,812)])]
                if bt.name=='webkit': sizes.append(('prefixed',[(1280,800)]))
                for mode,viewports in sizes:
                    if os.getenv('READER_MODE') in (None,mode):
                        check(b,bt,origin,key,mode,viewports)
            phone.disconnect()


if __name__=='__main__':
    main()
