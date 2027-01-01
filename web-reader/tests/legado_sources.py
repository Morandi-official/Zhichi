"""Check automatic multi-source search against deterministic synthetic providers.

Only loopback TLS is used. A delayed response is released by the test, never
by a wall-clock performance threshold. The real search UI and JS are unmodified.
"""
from collections import defaultdict
import re

from playwright.sync_api import Error, sync_playwright, expect
from legado_browser import browser, stack


def run(bt,origin):
    ids=[4,1,2,7,8,15,18,27,44,50,74,75,76,573,*range(1001,1025)]
    entries=[dict(id=i,name='书源'+str(i),host='books.example.org',
                  custom=74<=i<=573,retired=i==4,enabled=i!=74,web=i!=75) for i in ids]
    settings=dict(source=4,hiddenSources=[1,1002,573])
    session=dict(user='synthetic',revision=1,sources=entries,
                 state=dict(shelf=[],settings=settings))
    by_key=defaultdict(list)
    held=defaultdict(list)
    errors=[]
    first='雨中月'
    old='旧关键词'
    replacement='新关键词'
    expected=set(ids)-{4,1,1002,573,74,75}
    assert len(expected)>18
    def result(keyword):
        # All providers return the same title, author and opaque ticket.
        # Keys must still be distinct per provider.
        return dict(results=[dict(name=keyword,author='作者',url='mock')])
    def search(r):
        data=r.request.post_data_json
        sid,keyword=data['source'],data['key']
        by_key[keyword].append(sid)
        if (keyword==first and sid==1001) or keyword==old:
            held[keyword].append(r)
            return
        if keyword=='只搜一家' and len(by_key[keyword])<=2:
            r.fulfill(status=429,json={'error':'暂忙'})
            return
        if keyword==first and sid==44:
            r.fulfill(status=503,json={'error':'此站暂时不可用'})
            return
        r.fulfill(json=result(keyword))
    with browser(bt) as b:
        c=b.new_context(ignore_https_errors=True,service_workers='block')
        p=c.new_page()
        p.set_default_timeout(6500)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.route('**/read/api/session',lambda r:r.fulfill(json=session))
        p.route('**/read/api/search',search)
        p.goto(origin+'/read/')
        key=p.locator('.search-input input')
        books=p.locator('.book')
        def submit(value):
            key.fill(value)
            key.press('Enter')
        def done(keyword,sources,missing=0,retries=()):
            n=len(sources)
            expect(p.locator('.search-more')).to_contain_text(
                re.compile(rf'\b{n}\s*/\s*{n}\b'),timeout=14000)
            expect(books).to_have_count(n-missing)
            expect(books.filter(has_text=keyword)).to_have_count(n-missing)
            assert sorted(by_key[keyword])==sorted([*sources,*retries]),by_key[keyword]
            expect(p.get_by_text('搜索更多书源',exact=True)).to_have_count(0)
        def refresh():
            p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            expect(books).to_have_count(0)
        # Retired single-site selection falls back to enabled sources.
        # One quick result should be visible before the slow site responds.
        submit(first)
        expect(books.first).to_be_visible()
        assert len(held[first])==1 and 44 in by_key[first]
        held[first].pop().fulfill(json=result(first))
        done(first,expected,missing=1)
        expect(p.locator('.search-more')).to_contain_text('1 个暂不可用')
        assert len(set(books.locator('.last-chapter').all_text_contents()))==len(expected)-1
        # Discovery metadata can change without any shelf revision change.
        next(i for i in entries if i['id']==1001)['retired']=True
        expected.remove(1001)
        refresh()
        assert len(by_key[first])==len(expected)+1
        # Block the whole first wave. Changing the query must release those
        # worker slots immediately and discard any late results or progress.
        with p.expect_request(lambda r:r.url.endswith('/api/search') and r.post_data_json['key']==old):
            submit(old)
        for _ in range(40):
            if len(held[old])>=4:break
            p.wait_for_timeout(50)
        p.wait_for_timeout(100)
        assert len(held[old])==4,len(held[old])
        submit(replacement)
        expect(books.filter(has_text=replacement).first).to_be_visible()
        old_seen=list(by_key[old])
        for route in held.pop(old):
            try:
                route.fulfill(json=result(old))
            except Error as e:
                if 'abort' not in str(e).lower() and 'cancel' not in str(e).lower():
                    raise
        done(replacement,expected)
        assert by_key[old]==old_seen
        expect(books.filter(has_text=old)).to_have_count(0)
        # An explicit personal source still has single-provider semantics.
        session['revision']=2
        settings['source']=76
        refresh()
        expect(p.locator('#sources')).to_contain_text('书源76')
        submit('只搜一家')
        done('只搜一家',{76},retries=(76,76))
        session['revision']=3
        settings['hiddenSources']=ids
        refresh()
        submit('全部关停')
        expect(p.get_by_text('当前没有启用的书源',exact=False)).to_be_visible()
        assert not by_key['全部关停'] and not errors,(by_key['全部关停'],errors)
        print('PASS',bt.name,'automatic full search, slow/failing providers, same titles,',
              'retired/disabled rules, refresh, cancellation, single provider and empty fallback')


if __name__=='__main__':
    with stack() as (origin,*_),sync_playwright() as pw:
        for bt in (pw.chromium,pw.webkit):run(bt,origin)
