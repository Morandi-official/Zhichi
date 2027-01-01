"""Use a synthetic discovery list to check the real web search scheduler."""
from playwright.sync_api import sync_playwright, expect
from legado_browser import browser, stack


def run(bt,origin):
    ids=[4,1,2,7,8,15,44,50,74,573,1001,1002,1003]
    entries=[dict(id=i,name='书源'+str(i),host='books.example.org',
                  custom=74<=i<=573,retired=i==4,enabled=i!=74) for i in ids]
    settings=dict(source=4,hiddenSources=[1,1002,573])
    session=dict(user='synthetic',revision=1,sources=entries,
                 state=dict(shelf=[],settings=settings))
    log=[]
    def search(r):
        data=r.request.post_data_json
        log.append(data['source'])
        r.fulfill(json=dict(results=[dict(name=data['key'],author='作者',url='mock')]))
    with browser(bt) as b:
        c=b.new_context(ignore_https_errors=True,service_workers='block')
        p=c.new_page()
        p.set_default_timeout(5000)
        p.route('**/read/api/session',lambda r:r.fulfill(json=session))
        p.route('**/read/api/search',search)
        p.goto(origin+'/read/')
        key=p.locator('.search-input input')
        key.fill('雨中月')
        key.press('Enter')
        expect(p.locator('.book')).to_have_count(6)
        assert sorted(log)==sorted([1001,44,7,15,50,1003]),log
        log.clear()
        next(i for i in entries if i['id']==1001)['retired']=True
        p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(p.locator('.book')).to_have_count(0)
        assert log==[]
        key.press('Enter')
        expect(p.locator('.book')).to_have_count(6)
        assert sorted(log)==sorted([44,7,15,50,1003,2]),log
        log.clear()
        session['revision']=2
        settings['hiddenSources']=ids
        p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(p.locator('.book')).to_have_count(0)
        key.press('Enter')
        expect(p.get_by_text('当前没有启用的书源',exact=False)).to_be_visible()
        assert not log
        print('PASS',bt.name,'retired, unavailable, hidden, new IDs, same-revision refresh and empty fallback')


if __name__=='__main__':
    with stack() as (origin,*_),sync_playwright() as pw:
        for bt in (pw.chromium,pw.webkit):run(bt,origin)
