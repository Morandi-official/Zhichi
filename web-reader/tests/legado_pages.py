"""Left/right paging against the packaged client with synthetic Android records.

Use the same local TLS stack as legado_browser.py. No external book or device.
"""
import os
from playwright.sync_api import expect, sync_playwright
from legado_browser import Android, Fiction, OLD, book, browser, stack, wait_saved


def flags(page):
    return page.evaluate("""()=>{
      const leaf=document.querySelector('.leaves')
      const head=leaf.querySelector('header')
      return [Number(leaf.dataset.page),Number(leaf.dataset.count),head.textContent]
    }""")


def point_visible(page,position):
    page.wait_for_function("""pos => {
      const texts=[...document.querySelectorAll('.columns .paragraph-text')];
      const p=texts.reverse().find(p=>Number(p.dataset.chapterpos)<=pos);
      if(!p)return false
      const n=Math.min(pos-p.dataset.chapterpos,p.textContent.length-1);
      const r=document.createRange();r.setStart(p.firstChild,n);r.setEnd(p.firstChild,n+1);
      const b=r.getBoundingClientRect(),clip=document.querySelector('.paper').getBoundingClientRect();
      return b.left>=clip.left-1&&b.right<=clip.right+1&&b.top>=clip.top-1&&b.bottom<=clip.bottom+1
    }""",arg=position)


def swipe(page,bt,x1,x2,y=340):
    if bt.name=='chromium':
        session=page.context.new_cdp_session(page)
        try:
            for kind,x in [('Start',x1),('Move',(x1+x2)/2),('Move',x2),('End',None)]:
                pts=[dict(id=1,x=x,y=y)] if x is not None else []
                session.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=pts))
        finally:
            session.detach()
    else:
        # Playwright exposes touch taps but not a WebKit swipe API.
        page.evaluate("""([x1,x2,y])=>{
          const el=document.querySelector('.paper')
          for(const [type,x] of [['touchstart',x1],['touchend',x2]]){
            const e=new Event(type,{bubbles:true})
            const t={clientX:x,clientY:y}
            Object.assign(e,{touches:type==='touchstart'?[t]:[],changedTouches:[t]})
            el.dispatchEvent(e)
          }
        }""",[x1,x2,y])
    page.wait_for_timeout(300)


def run(bt,uid,origin,ca,lib,key):
    phone=Android(origin,ca,key)
    phone.seed()
    with browser(bt) as b:
        ctx=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,
                          ignore_https_errors=True,service_workers='block')
        p=ctx.new_page()
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.set_default_timeout(6000)
        p.goto(origin+'/read/')
        p.locator('#pass').fill(key)
        p.locator('#enter').click()
        old=p.locator('.book').filter(has_text=OLD)
        old.click()
        expect(p.locator('.leaves')).to_be_visible()
        point_visible(p,675)
        first,n,title=flags(p)
        assert n>4 and first>1 and title=='第8章 山居'
        def tap(x):
            p.touchscreen.tap(x,365)
            p.wait_for_timeout(240)
        def keypress(k):
            p.keyboard.press(k)
            p.wait_for_timeout(250)
        def menu(name):
            if not p.locator('.tool-bar').is_visible():tap(194)
            p.locator('.tool-icon').filter(has_text=name).click()
        def set_mode(name):
            menu('设置')
            p.get_by_role('button',name=name).click()
            p.locator('.settings-title button').click()
        tap(350)
        assert flags(p)==[first+1,n,title]
        tap(46)
        assert flags(p)==[first,n,title]
        swipe(p,bt,324,86,410)
        assert flags(p)==[first+1,n,title]
        swipe(p,bt,86,324,410)
        assert flags(p)==[first,n,title]
        p.wait_for_timeout(250)
        tap(195)
        expect(p.locator('.tool-bar')).to_be_visible()
        assert flags(p)==[first,n,title]
        menu('书签')
        p.locator('.el-dialog input').fill('笔记示例')
        keypress('ArrowLeft')
        assert flags(p)==[first,n,title]
        p.locator('.el-dialog__headerbtn').click()
        expect(p.locator('.el-dialog:visible')).to_have_count(0)
        p.evaluate("""()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('.title'));
            getSelection().removeAllRanges();getSelection().addRange(r)}""")
        keypress('ArrowRight')
        assert flags(p)==[first,n,title]
        p.evaluate('getSelection().removeAllRanges()')
        p.locator('.paper').dispatch_event('wheel',dict(deltaX=90,cancelable=True))
        p.wait_for_timeout(240)
        assert flags(p)[0]==first+1
        keypress('End')
        assert flags(p)[0]==n
        # A rejected request must retain the old chapter and its last page.
        p.route('**/read/api/chapter',lambda r:r.abort(),times=1)
        keypress('ArrowRight')
        expect(p.get_by_text('章节暂时无法加载，请再次翻页重试')).to_be_visible()
        assert flags(p)==[n,n,title]
        keypress('ArrowRight')
        expect(p.locator('.leaves header')).to_have_text('第9章 山居')
        assert flags(p)[0]==1
        keypress('ArrowLeft')
        expect(p.locator('.leaves header')).to_have_text(title)
        assert flags(p)[0]==n
        state=wait_saved(lib,uid,p,lambda s:book(s).get('chapter')==7 and book(s).get('position',0)>2200)
        assert phone.sync()['books'][0]['position']==book(state)['position']
        keypress('ArrowRight')
        expect(p.locator('.leaves header')).to_have_text('第9章 山居')
        keypress('ArrowRight')
        keypress('ArrowRight')
        assert flags(p)[0]==3
        long=wait_saved(lib,uid,p,lambda s:book(s).get('chapter')==8 and book(s).get('position',0)>0)
        pos=book(long)['position']
        assert pos>100 and phone.sync()['books'][0]['position']==pos
        point_visible(p,pos)
        for w,h in [(844,390),(1280,800),(390,844)]:
            p.set_viewport_size(dict(width=w,height=h))
            p.wait_for_timeout(360)
            point_visible(p,pos)
            assert p.evaluate("window.scrollY===0 && document.documentElement.scrollWidth<=innerWidth+1")
        menu('设置')
        p.locator('.font-size .more').click()
        p.locator('.settings-title button').click()
        p.wait_for_timeout(330)
        point_visible(p,pos)
        menu('书架')
        old.click()
        point_visible(p,pos)
        print('PASS',bt.name,'tap/swipe/key, chapter boundaries, long paragraph offsets, rotate, font, reload',flush=True)
        set_mode('上下滚动')
        expect(p.locator('.leaves')).to_have_count(0)
        p.wait_for_function('scrollY>100')
        wait_saved(lib,uid,p,lambda s:s['settings'].get('legado',{}).get('paged') is False)
        menu('书架')
        expect(old).to_be_visible()
        p.reload()
        old.click()
        expect(p.locator('.content .paragraph-text').first).to_be_visible()
        p.wait_for_function('scrollY>100')
        expect(p.locator('.leaves')).to_have_count(0)
        p.wait_for_function('scrollY>100')
        set_mode('左右翻页')
        point_visible(p,pos)
        expect(p.locator('.leaves')).to_be_visible()
        wait_saved(lib,uid,p,lambda s:s['settings'].get('legado',{}).get('paged') is True)
        assert not errors,errors
        phone.disconnect()
        print('PASS',bt.name,'settings persistence and both reading modes',flush=True)


def main():
    normal=Fiction.chapter
    def long_form(source,url,**options):
        text=normal(source,url,**options)
        return ('风穿过竹林，顺着窗前的灯火吹进屋子。🌙'*230) if url.endswith('/9') else text
    Fiction.chapter=staticmethod(long_form)
    try:
        with stack() as (origin,ca,lib,keys),sync_playwright() as pw:
            for uid,bt in enumerate([pw.chromium,pw.webkit],1):
                if os.getenv('READER_BROWSER') in (None,bt.name):
                    run(bt,uid,origin,ca,lib,keys[uid-1])
    finally:
        Fiction.chapter=staticmethod(normal)


if __name__=='__main__':
    main()
