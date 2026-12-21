"""Verify the #44369 source or the localized movie before the popup patch.

    python3 -B tools/zh/ice/popup/verify.py SOURCE.swf [--ruffle]

--ruffle uses Playwright and a local Chromium with the app's own bridge.
All requests are fulfilled from memory or local project files.
"""
from argparse import ArgumentParser
from pathlib import Path
from shutil import which
import zlib

from build import ABC, METHODS, abc_range, build, num

ROOT = Path(__file__).resolve().parents[4]
TYPES = {'help','hint1','hint2','hint3','hint4','paused','complete','1p_win','2p_win','draw','failed'}


def rejected(movie):
    try:
        build(movie)
    except ValueError:
        return
    raise AssertionError('Unexpected movie accepted')


def check(movie):
    fixed = build(movie)
    rejected(fixed)  # No double instrumentation.
    raw, out = (zlib.decompress(m[8:]) for m in (movie, fixed))
    pos, end = abc_range(raw)
    begin, stop = abc_range(out)
    assert pos == begin and raw[:pos-9] == out[:pos-9] and raw[end:] == out[stop:]
    source, result = raw[pos:end], out[begin:stop]
    old, new = ABC(source), ABC(result)
    assert old.words == new.words and old.names == new.names
    assert TYPES <= set(old.words)
    restored = result
    for name, (header, n, _) in METHODS.items():
        mark = bytes.fromhex(header)
        size = n + (8 if name == 'keyUpdates' else 13)
        site = source.index(mark + num(n)) + len(mark) + len(num(n))
        at = result.index(mark + num(size)) + len(mark) + len(num(size))
        a, b = source[site:site+n], result[at:at+size]
        if name == 'keyUpdates':
            # iffalse still reaches the original release path; if P was
            # already held the new check returns before the toggle.
            target = 19 + int.from_bytes(b[16:19], 'little')
            assert b[target:] == bytes.fromhex('5e a8 04 27 61 a8 04 47')
            assert b[19:27] == bytes.fromhex('60 a8 04 12 01 00 00 47')
            assert b[:16] == a[:16] and b[27:] == a[19:]
        else:
            assert a[:-1] == b[:-14]
            value = '60 b8 02' if name == 'frame17' else '2c c4 0a'
            assert b[-14:] == bytes.fromhex('5d 8a 01 2c 90 0f '+value+' 4f 8a 01 02 47')
        restored = restored.replace(mark + num(size) + b, mark + num(n) + a, 1)
        changed = bytearray(raw)
        changed[pos+site+n-1] ^= 1
        rejected(movie[:8] + zlib.compress(changed))
    assert restored == source
    print('Ice: original ABC pools and every unrelated byte verified. Modified inputs rejected.')
    return fixed


def play(movie):
    from playwright.sync_api import sync_playwright
    root = 'https://appassets.androidplatform.net/ui/flash/'
    files = ROOT / 'node_modules/@ruffle-rs/ruffle'
    if not (files/'ruffle.js').is_file():
        raise RuntimeError('Missing local @ruffle-rs/ruffle package')
    def serve(route):
        url = route.request.url
        if not url.startswith(root) or '..' in url:
            return route.abort()
        path = url[len(root):]
        if path == 'ice.swf':
            return route.fulfill(body=movie, content_type='application/x-shockwave-flash')
        if path in ('bridge.js', 'runtime.html'):
            file = ROOT/'web/flash'/path
        elif path.startswith('ruffle/') and path.endswith(('.wasm','.js')):
            file = files/Path(path).name
        else:
            return route.abort()
        mime = {'.wasm':'application/wasm','.js':'application/javascript','.html':'text/html'}
        return route.fulfill(body=file.read_bytes(), content_type=mime[file.suffix])

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which('chromium'), args=[
            '--disable-background-networking','--disable-component-update',
            '--host-resolver-rules=MAP * ~NOTFOUND','--enable-unsafe-swiftshader',
            '--autoplay-policy=no-user-gesture-required'])
        page = browser.new_page(viewport={'width':550,'height':550}, device_scale_factor=1)
        page.route('**/*', serve)
        page.goto(root+'runtime.html')
        page.set_default_timeout(30000)
        assert page.evaluate("""async()=>{
          window.seen=[];window.framesDrawn=0;
          const ok=await duoMovie.load('ice',null,()=>++window.framesDrawn);
          function poll(){
            const state=duoMovie.popup();
            if(state!==(seen.at(-1)??''))seen.push(state);
            requestAnimationFrame(poll)
          }
          poll();return ok
        }""")

        def frames(n):
            page.wait_for_function('n=>framesDrawn>=n', arg=page.evaluate('framesDrawn')+n)
        def tap(x,y,n):
            page.evaluate('([x,y])=>duoMovie.tap(x,y)',[x,y])
            frames(n)
        def pad(mask,seat=0):
            page.evaluate('([i,b])=>duoMovie.pad(i,b)',[seat,mask])
        def state(name):
            page.wait_for_function('name=>seen.at(-1)===name', arg=name)
        # Real two-player selection and level 1. No image matching or SWF
        # shortcuts. Wait for renders instead of assuming GPU throughput.
        frames(225)
        tap(275,490,110)
        tap(275,301,110)
        tap(275,301,45)
        tap(395,205,110)
        tap(201,178,30)
        tap(350,170,165)
        tap(122,97,50)
        tap(122,97,15)
        state('help')
        pad(16,1);frames(8);pad(0,1);frames(5)
        assert page.evaluate('seen') == ['help'], '2P must not confirm the host popup'
        pad(16);state('');pad(0);frames(25)
        pad(64);state('paused');frames(45)
        assert page.evaluate('seen') == ['help','','paused'], 'P toggled more than once'
        pad(0);frames(7);pad(64);state('');pad(0);frames(24)
        pad(64);state('paused');pad(0);frames(7);pad(16);state('');pad(0)
        assert page.evaluate('seen') == ['help','','paused','','paused','']
        browser.close()
        print('Ice: Ruffle confirmed host-only tutorial dismissal, held P, P resume and Space resume.')


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Run without -O')
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--ruffle', action='store_true')
    args = parser.parse_args()
    result = check(args.source.read_bytes())
    if args.ruffle:
        play(result)
