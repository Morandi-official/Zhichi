"""Prove that the HTTPS gateway and reader render before the last source finishes."""
import threading
from playwright.sync_api import expect, sync_playwright
from legado_browser import stack, browser, Fiction, expect_reading


def test(bt):
    partial, exact, rest = threading.Event(), threading.Event(), threading.Event()
    seen = []
    with stack() as (origin, ca, lib, keys), browser(bt) as b:
        try:
            def delayed(sid, key, **options):
                seen.append(sid)
                if sid == 16:
                    title = key + '外传'
                    partial.set()
                elif sid == 15:
                    assert exact.wait(15)
                    title = key
                else:
                    assert rest.wait(20)
                    return []
                return Fiction.search(sid, title, **options)
            lib.engine.search = delayed
            ctx=b.new_context(ignore_https_errors=True, is_mobile=True, has_touch=True,
                              viewport=dict(width=390,height=844))
            p=ctx.new_page()
            p.set_default_timeout(6000)
            calls=[]
            p.on('request',lambda r:calls.append(r) if r.url.endswith('/api/search') else None)
            p.goto(origin+'/read/')
            p.locator('#pass').fill(keys[0])
            p.locator('#enter').click()
            field=p.locator('.search-input input')
            field.fill('《云端来信》')
            field.press('Enter')
            expect(p.locator('.book .name').first).to_have_text('云端来信外传')
            assert partial.is_set() and not rest.is_set()
            exact.set()
            names=p.locator('.book .name')
            expect(names).to_have_text(['云端来信','云端来信外传'])
            assert len(calls)==1 and len(calls[0].post_data_json['sources'])==41
            p.locator('.book').first.tap()
            expect_reading(p,1)
            assert not rest.is_set() and len(seen)<41, 'waited for all providers'
            print('PASS',bt.name,'partial + late exact + first chapter before pending sources',len(seen),flush=True)
        finally:
            p.close()
            rest.set()
            exact.set()
            # Let the proxy close its upstream before terminating the worker pool.
    lib.search_pool.executor.shutdown(wait=True)


if __name__=='__main__':
    with sync_playwright() as pw:
        for bt in (pw.webkit,pw.chromium):
            test(bt)
