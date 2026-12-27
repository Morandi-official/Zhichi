"""Run on an APK you built and authenticated.
Example: python3 -IB tools/legado/touch.py --apk path/to/file.apk --sha256 EXPECTED
Requires Playwright and Chromium. Reads the actual packaged assets and injects
only a generated text file through the browser's import dialog.
"""
import argparse
import hashlib
import mimetypes
import os
from pathlib import Path
import shutil
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
import zipfile

from playwright.sync_api import sync_playwright, expect

VIEWS = {'phone': (390, 844), 'tablet': (1024, 768)}
TITLE = '渡口读本'
ONE, TWO = '第一章 渡口', '第二章 归航'
TEXT = '\n'.join([ONE, *(
    f'第{i:03}段　风沿着旧河道吹来，岸边的柳枝轻轻摇晃。远处传来一声汽笛，渡船缓缓停在木桥边。'
    for i in range(1, 161)), TWO, '太阳升起，最后一盏航灯熄灭。'])
TIMEOUT = 20000


def check(ok, label):
    if not ok:
        raise AssertionError(label)


def asset_server(z, issues):
    assets = {x: z.read('assets/' + x) for x in
              ('index.html', 'style.css', 'app.js', 'reader/catalog.json', 'reader/notices.json')}

    class Packaged(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            path = urlparse(self.path).path
            name = path.removeprefix('/ui/')
            if not path.startswith('/ui/') or '..' in name.split('/'):
                self.send_error(404)
                return
            if name not in assets:
                try:
                    assets[name] = z.read('assets/' + name)
                except KeyError:
                    issues.append('unavailable packaged asset')
                    self.send_error(404)
                    return
            body = assets[name]
            self.send_response(200)
            self.send_header('Content-Type', mimetypes.guess_type(name)[0] or 'application/octet-stream')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    server = ThreadingHTTPServer(('127.0.0.1', 0), Packaged)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


# Read-only layout probes. Record the first visible body character below
# the floating toolbar independently of the reader's saved progress API.
SNAP = """() => {
 const r=document.querySelector('#reader.in-book'), a=r.querySelector('article');
 const t=a.querySelector('.rd-text').firstChild, range=document.createRange();
 const edge=r.querySelector('.rd-toolbar').getBoundingClientRect().bottom;
 function y(i){range.setStart(t,i);range.setEnd(t,i+1);return range.getBoundingClientRect().top-edge}
 let lo=0,hi=t.length;
 while(lo<hi){const i=(lo+hi)>>1; if(y(i)<0)lo=i+1;else hi=i}
 const rect=a.getBoundingClientRect(),top=Math.max(edge,rect.top),bottom=Math.min(innerHeight,rect.bottom);
 return {title:a.querySelector('h2').innerText,scroll:r.scrollTop,height:r.clientHeight,
         limit:r.scrollHeight-r.clientHeight,offset:lo,line:parseFloat(getComputedStyle(a).lineHeight),
         x:(rect.left+rect.right)/2,y:(top+bottom)/2,width:rect.width}
}"""

TRACE = """() => {
 const log=window.touchTrace=[];
 for (const ev of ['touchstart','touchmove','touchcancel','touchend']) {
   document.addEventListener(ev, e => {
     const p=e.changedTouches[0];
     log.push([e.type,e.isTrusted,e.timeStamp,p.clientX,p.clientY,!!e.target.closest('article')])
   },{capture:true,passive:true})
 }
}"""


def swipe(p, cdp, dx):
    pos = p.evaluate(SNAP)
    x, y = round(pos['x'] - dx / 2), round(pos['y'])
    p.evaluate('window.touchTrace.length = 0')
    # Feed the browser touch stream (including moves) rather than invoking
    # JavaScript listeners. Give the stream 180ms of device time so runner
    # contention cannot convert an ordinary swipe into a long press.
    start = time.time()
    for i, op in enumerate(('touchStart', 'touchMove', 'touchMove', 'touchMove', 'touchEnd')):
        points = [] if i == 4 else [dict(x=round(x + dx * i / 3), y=y,
                                        radiusX=3, radiusY=3, force=.65, id=1)]
        cdp.send('Input.dispatchTouchEvent', dict(type=op, touchPoints=points, timestamp=start+i*.045))
    p.wait_for_timeout(200)
    log = p.evaluate('window.touchTrace?.map(e => Array.from(e))')
    if not log:
        state=p.evaluate('''() => [performance.getEntriesByType('navigation')[0]?.type,
             document.querySelector('nav [aria-current=page]')?.innerText]''')
        raise RuntimeError(f'No touch stream for {dx}px. Browser state {state}')
    check(len(log) >= 3 and log[0][0] == 'touchstart' and log[-1][0] == 'touchend'
          and all(ev[1] and ev[5] for ev in log), f'not a trusted article swipe: {log}')
    check(abs(log[-1][3] - log[0][3] - dx) <= 2, f'wrong touch distance: {log}')
    check(0 < log[-1][2] - log[0][2] < 800, f'wrong touch time: {log}')


def exercise(p, cdp, url, device):
    action = lambda key: p.locator(f'#reader [data-read="{key}"]')
    btn = lambda name: p.get_by_role('button', name=name, exact=True)
    heading = p.locator('#reader article h2')

    def hit(locator):
        # locator.tap can silently scroll a sticky toolbar to the
        # center, invalidating the very position we are checking.
        expect(locator).to_be_visible()
        point = locator.evaluate('''el => {
            const b=el.getBoundingClientRect(), x=b.left+b.width/2, y=b.top+b.height/2;
            return el.contains(document.elementFromPoint(x,y))?[x,y]:null
        }''')
        check(point, 'tap target not exposed '+str(locator))
        p.touchscreen.tap(*point)
        p.wait_for_timeout(100)

    def report(label):
        print('PASS', device, label, flush=True)

    def compare(before, after, why):
        check(before['title'] == after['title'] and abs(before['scroll'] - after['scroll']) <= 2
              and before['offset'] == after['offset'],
              f"{why}: {before['scroll']}/{before['offset']} -> {after['scroll']}/{after['offset']}")

    def enter():
        hit(btn('阅读'))
        expect(p.locator('nav [aria-current=page]')).to_have_text('阅读')
        p.evaluate(TRACE)

    def page(dx, direction):
        before = p.evaluate(SNAP)
        swipe(p, cdp, dx)
        now = p.evaluate(SNAP)
        target = before['scroll'] + direction * (before['height'] - 100)
        check(now['title'] == ONE and abs(now['scroll'] - target) <= 2,
              f"swipe {dx}px: expected {target}, found {now['scroll']}")
        if direction:
            check(direction*(now['offset'] - before['offset']) > 0, 'visible body did not advance')
        else:
            compare(before, now, 'short drag moved the page')
        return now

    # Launch the shell as the first page, like Android WebView. Desktop
    # Chromium otherwise converts wide right swipes into Back to about:blank.
    with p.expect_navigation(wait_until='domcontentloaded'):
        p.evaluate('url => location.replace(url)', url)
    check(p.evaluate('history.length') == 1, 'unexpected browser history')
    enter()
    with p.expect_file_chooser() as pick:
        hit(btn('导入书籍'))
    pick.value.set_files({'name': TITLE+'.txt', 'mimeType': 'text/plain', 'buffer': TEXT.encode()})
    expect(heading).to_have_text(ONE)
    expect(p.locator('#reader .rd-text')).to_contain_text('第160段')
    initial = p.evaluate(SNAP)
    check(initial['scroll'] == 0 and initial['limit'] > 6*initial['height'], 'not a long opening chapter')
    length = round(initial['width']*.46)
    first = page(-length, 1)
    page(-30, 0)
    page(30, 0)
    compare(initial, page(length, -1), 'return to opening')
    compare(first, page(-length, 1), 'first page repeat')
    marked = page(-length, 1)
    report(f"trusted left/right, ±30px ignored, page height {first['scroll']}px")
    hit(action('settings'))
    hit(action('mark'))
    expect(p.locator('.rd-snack')).to_have_text('已收藏到目录书签')
    hit(action('settings'))
    compare(marked, p.evaluate(SNAP), 'toolbar moved position')
    saved = page(-length, 1)
    hit(action('back'))
    hit(btn('接着读'))
    expect(heading).to_have_text(ONE)
    compare(saved, p.evaluate(SNAP), 'shelf resume')
    report(f"shelf retained scroll {saved['scroll']}px, visible UTF-16 offset {saved['offset']}")
    p.reload(wait_until='domcontentloaded')
    enter()
    hit(btn('接着读'))
    expect(heading).to_have_text(ONE)
    compare(saved, p.evaluate(SNAP), 'reload resume')
    report('same text position after full page reload')
    hit(action('toc'))
    expect(action('jump:0')).to_contain_text(ONE)
    hit(action('read:1'))
    expect(heading).to_have_text(TWO)
    hit(action('toc'))
    hit(action('jump:0'))
    expect(heading).to_have_text(ONE)
    compare(marked, p.evaluate(SNAP), 'saved bookmark')
    report(f"cross-chapter bookmark restored exact offset {marked['offset']}")
    # A reflow changes the global scroll distance. The marked character
    # should stay in the same line band beneath the sticky toolbar.
    hit(action('settings'))
    for key in ('bigger','spacing'):
        hit(action(key))
        y = p.evaluate('''off => {
            const t=document.querySelector('.rd-text').firstChild, r=document.createRange();
            r.setStart(t,off);r.setEnd(t,off+1);
            return r.getBoundingClientRect().top-document.querySelector('.rd-toolbar').getBoundingClientRect().bottom
        }''', marked['offset'])
        check(-marked['line'] <= y <= 2*marked['line'], f'anchor after {key}: {y}')
    hit(action('settings'))
    report('same visible text after font and line spacing changes')
    hit(action('toc'))
    hit(action('unmark:0'))
    expect(action('jump:0')).to_have_count(0)
    hit(action('read:1'))
    expect(heading).to_have_text(TWO)
    swipe(p, cdp, length)
    expect(heading).to_have_text(ONE)
    compare(initial, p.evaluate(SNAP), 'previous chapter')
    p.reload(wait_until='domcontentloaded')
    enter()
    hit(btn('接着读'))
    expect(heading).to_have_text(ONE)
    hit(action('toc'))
    expect(btn(ONE)).to_be_visible()
    expect(action('jump:0')).to_have_count(0)
    report('bookmark removal and swipe back over chapter boundary')


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apk', type=Path, required=True)
    parser.add_argument('--sha256', required=True)
    parser.add_argument('--device', choices=tuple(VIEWS), action='append')
    parser.add_argument('--chromium', default=os.getenv('CHROMIUM') or shutil.which('chromium'))
    args = parser.parse_args()
    digest = hashlib.sha256()
    with args.apk.open('rb') as f:
        for buf in iter(lambda: f.read(1048576), b''):
            digest.update(buf)
    check(digest.hexdigest() == args.sha256.lower(), 'unexpected APK digest')
    print('PASS pinned APK', digest.hexdigest(), flush=True)
    issues = []
    expect.set_options(timeout=TIMEOUT)
    with zipfile.ZipFile(args.apk) as z, asset_server(z, issues) as server, sync_playwright() as pw:
        url = f'http://127.0.0.1:{server.server_port}/ui/index.html'
        browser = pw.chromium.launch(executable_path=args.chromium, headless=True, args=[
            '--disable-gpu', '--disable-background-networking', '--no-proxy-server',
            '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        try:
            for device in args.device or VIEWS:
                width, height = VIEWS[device]
                ctx = browser.new_context(viewport={'width': width, 'height': height},
                                          locale='zh-CN', is_mobile=True, has_touch=True, service_workers='block')
                try:
                    print('CHECK', device, width, height, flush=True)
                    p = ctx.new_page()
                    p.on('pageerror', lambda e: issues.append(device+' JavaScript error '+e.name))
                    p.set_default_timeout(TIMEOUT)
                    cdp = ctx.new_cdp_session(p)
                    cdp.send('Network.enable')
                    cdp.send('Network.setBlockedURLs', {'urls':['https://*', 'ws://*', 'wss://*']})
                    exercise(p, cdp, url, device)
                except Exception as exc:
                    issues.append(device+' '+type(exc).__name__+' '+str(exc)[:450])
                    print('FAIL', issues[-1], flush=True)
                finally:
                    ctx.close()
        finally:
            browser.close()
            server.shutdown()
    check(not issues, ' / '.join(issues[:5]))
    print('PASS signed reader touch checks', flush=True)


if __name__ == '__main__':
    run()
