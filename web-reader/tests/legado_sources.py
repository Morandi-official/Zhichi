"""Synthetic search regression for the bundled Legado Web reader.

The test uses only loopback TLS. Route fixtures control the order of NDJSON
records and delay an obsolete request until the replacement has completed.
"""
from collections import defaultdict
import json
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
    batches=defaultdict(list)
    singles=defaultdict(list)
    held=[]
    errors=[]
    first='雨中月'
    old='旧关键词'
    replacement='新关键词'
    expected=set(ids)-{4,1,1002,573,74,75}
    assert len(expected)>18
    exact=(1003,76,1001)

    def result(keyword,author='作者'):
        # Identical opaque tickets from different providers must not collapse.
        return dict(results=[dict(name=keyword,author=author,url='mock')])

    def stream(route):
        data=route.request.post_data_json
        keyword=data['key']
        sources=data['sources']
        rows=[]
        if keyword==first:
            # Partial titles arrive first, one provider fails and the three
            # exact-title matches (including two editions) arrive last.
            for sid in sources:
                if sid==44:
                    rows.append(dict(source=sid,status=503,error='此站暂时不可用'))
                elif sid not in exact:
                    rows.append(dict(source=sid,**result(keyword+'外传')))
            for sid in exact:
                if sid in sources:
                    writer='另一作者' if sid==76 else '作者'
                    rows.append(dict(source=sid,**result(keyword,writer)))
        else:
            rows=[dict(source=sid,**result(keyword)) for sid in sources]
        # A heartbeat must neither count as a provider nor terminate a stream.
        body='\n'+'\n\n'.join(json.dumps(r,ensure_ascii=False) for r in rows)+'\n'
        route.fulfill(content_type='application/x-ndjson; charset=utf-8',body=body.encode())

    def search(route):
        data=route.request.post_data_json
        keyword=data['key']
        if 'sources' in data:
            batches[keyword].append(data['sources'])
            if keyword==old:
                held.append(route)
                return
            stream(route)
            return
        singles[keyword].append(data['source'])
        if keyword=='只搜一家' and len(singles[keyword])<=2:
            route.fulfill(status=429,json={'error':'暂忙'})
            return
        route.fulfill(json=result(keyword))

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

        def done(keyword,sources,missing=0):
            n=len(sources)
            expect(p.locator('.search-more')).to_contain_text(
                re.compile(rf'\b{n}\s*/\s*{n}\b'),timeout=14000)
            expect(books).to_have_count(n-missing)
            expect(books.filter(has_text=keyword)).to_have_count(n-missing)
            if n>1:
                assert len(batches[keyword])==1 and not singles[keyword],(batches,singles)
                assert sorted(batches[keyword][0])==sorted(sources),batches[keyword]
            expect(p.get_by_text('搜索更多书源',exact=True)).to_have_count(0)

        def refresh():
            p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            expect(books).to_have_count(0)

        # Retired single-site selection falls back to all enabled providers.
        submit('《'+first+'》')
        done(first,expected,missing=1)
        expect(p.locator('.search-more')).to_contain_text('1 个暂不可用')
        titles=books.locator('.name').all_text_contents()
        assert titles==[first]*len(exact)+[first+'外传']*(len(expected)-1-len(exact)),titles
        origins=books.locator('.last-chapter').all_text_contents()
        assert len(set(origins))==len(expected)-1
        assert origins[:len(exact)]==['书源'+str(sid) for sid in exact],origins
        assert sorted(a.strip() for a in books.locator('.author').all_text_contents()[:3])==sorted(['作者','作者','另一作者'])

        # Discovery metadata can change without a shelf revision change.
        next(i for i in entries if i['id']==1001)['retired']=True
        expected.remove(1001)
        refresh()
        assert len(batches[first])==1

        # An outstanding request must not block a replacement. No results,
        # errors, retries or progress from the previous search should leak in.
        with p.expect_request(lambda r:r.url.endswith('/api/search') and r.post_data_json['key']==old):
            submit(old)
        # The request event may precede the routing callback in WebKit.
        for _ in range(80):
            if held:break
            p.wait_for_timeout(25)
        assert len(held)==1 and not singles[old] and sorted(batches[old][0])==sorted(expected)
        submit(replacement)
        done(replacement,expected)
        try:
            stream(held.pop())
        except Error as e:
            if 'abort' not in str(e).lower() and 'cancel' not in str(e).lower():
                raise
        p.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
        assert len(batches[old])==1 and not singles[old]
        expect(books.filter(has_text=old)).to_have_count(0)
        done(replacement,expected)

        # Explicit personal selection preserves single-provider 429 retries.
        session['revision']=2
        settings['source']=76
        refresh()
        expect(p.locator('#sources')).to_contain_text('书源76')
        submit('只搜一家')
        done('只搜一家',{76})
        assert not batches['只搜一家'] and singles['只搜一家']==[76,76,76]
        session['revision']=3
        settings['hiddenSources']=ids
        refresh()
        submit('全部关停')
        expect(p.get_by_text('当前没有启用的书源',exact=False)).to_be_visible()
        assert not batches['全部关停'] and not singles['全部关停'] and not errors,errors
        print('PASS',bt.name,'one batch, heartbeat, provider failure, late exact matches,',
              'same names, disabled and retired filters, cancellation, single source retries, empty list')


if __name__=='__main__':
    with stack() as (origin,*_),sync_playwright() as pw:
        for bt in (pw.chromium,pw.webkit):run(bt,origin)
