"""Offline, two-browser test with the shipped app.js and a matching server bundle."""
import argparse
import asyncio
import contextlib
import json
import math
import mimetypes
import os
import re
import shutil
import statistics
import sys
import tempfile
import time
import zipfile
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit, unquote

from playwright.async_api import async_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from relay import Switch
from channel import Leg
from metrics import analyze


def arguments():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--apk', type=Path, required=True, help='trusted signed test APK')
    p.add_argument('--server', type=Path, required=True, help='trusted local main.cjs')
    p.add_argument('--out', type=Path, help='new report path, default a unique temp file')
    p.add_argument('--chromium', default=shutil.which('chromium'), help='path to Chromium')
    p.add_argument('--rtt', type=float, default=115, help='base round trip, ms')
    p.add_argument('--jitter', type=float, default=20, help='max extra delay per direction, ms')
    p.add_argument('--reorder', default='0.012:23', help='fraction:extra-ms, or 0:0')
    p.add_argument('--loss', type=float, default=0, help='loss fraction, default 0')
    p.add_argument('--loss-start', type=int, help='seconds into BT, omit for entire call')
    p.add_argument('--camera', type=int, default=30, help='requested synthetic source frames/s')
    p.add_argument('--hd', nargs='?', type=int, const=720, choices=(720, 1080),
                   help='simulate a 60 Hz Android camera ceiling, 720p or 1080p (requires --camera 60)')
    p.add_argument('--lobby', type=int, default=10, help='lobby stage duration in seconds')
    p.add_argument('--bt', type=int, default=36, help='BT stage duration in seconds')
    p.add_argument('--frames', required=True, type=Path, help='local pictures.py output')
    p.add_argument('--mbps', type=float, default=12, help='BT media downlink rate in Mbit/s')
    p.add_argument('--shift', type=str, default='', help='BT seconds and new rates e.g. 8:4,18:12')
    p.add_argument('--guest-landscape', action='store_true', help='use a landscape 812 x 375 guest window')
    p.add_argument('--capture-ms', type=int, default=24, help='synthetic capture cost (0..80 ms)')
    a = p.parse_args()
    if not (0.5 <= a.mbps <= 100 and 0 <= a.capture_ms <= 80):
        p.error('check --mbps and --capture-ms')
    if not a.frames.is_file() or a.frames.stat().st_size>12*1024*1024:
        p.error('expected filmstrip from pictures.py')
    try:
        plan={}
        for change in a.shift.split(',') if a.shift else []:
            first,last=change.split(':')
            pos,rate=int(first),float(last)
            if pos in plan or not 0<=pos<a.bt or not .5<=rate<=100:
                raise ValueError()
            plan[pos]=rate
        a.shift=plan
    except ValueError:
        p.error('check --shift index and rate')
    try:
        fraction, extra = map(float, a.reorder.split(':'))
    except ValueError:
        p.error('reorder must be fraction:milliseconds')
    if not (0 <= fraction <= 1 and 0 <= extra <= 500):
        p.error('reorder fraction must be in [0,1] and extra delay in [0,500]')
    if not (0 <= a.rtt <= 600 and 0 <= a.jitter <= 200 and 0 <= a.loss < .25):
        p.error('expected RTT 0..600 ms, jitter 0..200 ms, loss fraction 0..<0.25')
    if not 5 <= a.camera <= 60 or not all(5 <= n <= 240 for n in (a.lobby, a.bt)):
        p.error('expected camera 5..60 and stage durations 5..240 seconds')
    if a.hd and a.camera != 60:
        p.error('HD stress mode requires --camera 60')
    if a.loss_start is not None and not 0 <= a.loss_start < a.bt:
        p.error('loss-start must lie inside the BT stage')
    if a.out and (a.out.exists() or not a.out.parent.is_dir()):
        p.error('choose a new output file in an existing directory')
    if not a.server.is_file() or a.server.suffix != '.cjs' or not a.apk.is_file():
        p.error('expected existing APK and .cjs files')
    if not a.chromium or not Path(a.chromium).is_file():
        p.error('provide --chromium /path/to/chromium')
    a.reorder = [fraction, extra]
    return a


def quantile(xs, percentile=.5):
    vals = sorted(v for v in xs if isinstance(v, (int, float)) and math.isfinite(v))
    if not vals:
        return None
    if percentile == .5:
        return round(statistics.median(vals), 1)
    return round(vals[math.ceil(percentile * len(vals)) - 1], 1)


def dist(xs):
    return [quantile(xs), quantile(xs, .95), len(xs)]


def audio(me, other):
    # Sparse pulses are generated through a synthetic outbound audio track.
    # Match the partner's pulses against the local Web Audio graph, aligning
    # the nearest video timestamp by capture time rather than arrival time.
    rx, tx = me['stamps']['rx'], other['stamps']['tx']
    for seq in (tx, rx):
        assert all(math.isfinite(t) for t in seq)
        assert all(b-a >= 719.9 for a, b in zip(seq, seq[1:])), 'duplicate pulses'
    low, high = me['start'] + me['origin'], me['end'] + me['origin']
    frames = [(fr['at'] + me['origin'] - fr['ms'], fr['ms']) for fr in me['visibleFrames']]
    seen = set()
    latencies, skew = [], []
    for t in tx:
        if not low < t < high-950:
            continue
        picks = [r for r in rx if 0 < r-t < 950]
        if len(picks) != 1:
            continue
        capture, delay = min(frames, key=lambda pair: abs(pair[0]-t))
        if abs(capture-t) > 70:
            continue
        assert picks[0] not in seen, 'reused received pulse'
        seen.add(picks[0])
        latencies.append(picks[0]-t)
        skew.append(picks[0]-t-delay)
    assert len(skew) >= max(2, math.floor(.6*(high-low)/1000)), 'insufficient matched pulses'
    return {'audio': dist(latencies), 'audioMinusVideo': dist(skew)}


def summarize(me, other, seconds):
    rows, frames, visual = me['obs'], me['observed'], me['visibleFrames']
    assert len(rows) == seconds, 'missing RTC samples'
    assert len(visual) > 10, 'missing video stamps'
    assert len(frames) > 1, 'no remote video frame callbacks'
    span = me['end']-me['start']
    s = dict(n=len(rows), frames=len(frames),
             view=round((len(frames)-1)*1000/(frames[-1]['at']-frames[0]['at']), 1),
             made=round(me['made']*1000/span, 2), visible=round(len(visual)*1000/span, 2),
             bad=round(100*me['failed']/max(1, me['scans']), 1),
             visibleGap95=quantile([b['at']-a['at'] for a,b in zip(visual, visual[1:])], .95),
             all=dist([f['ms'] for f in visual]),
             switch=[evt['kind'] for row in rows for evt in row.get('dcEvents', [])])
    for k in 'state local remote transport lim codec encode decode'.split():
        s[k] = dict(Counter(r.get(k) or 'unknown' for r in rows))
    for k in 'srcFps txFps rxFps txh rxh kbps encMs decMs rtt jitter jbuf jtarget jmin audioJbuf packetMs'.split():
        s[k] = quantile([r.get(k) for r in rows])
    for k in 'drop nack pli lost recv freeze aIn aOut aSamples aEmitted aSilent aConceal'.split():
        s[k] = sum(r.get(k) or 0 for r in rows)
    for k in 'gap display glass'.split():
        s[k] = dist([fr[k] for fr in frames if k in fr])
    assert s['local'] == s['remote'] == {'relay': seconds}, 'not a relay-only connection'
    assert s['state'] == {'connected': seconds}, 'call disconnected'
    s.update(audio(me, other))
    return s


def env(scratch):
    return dict(PATH=os.environ['PATH'], LANG='C.UTF-8', HOME=scratch,
                TMPDIR=scratch, STATE_DIRECTORY=scratch)


@contextlib.asynccontextmanager
async def backend(path, scratch):
    proc = await asyncio.create_subprocess_exec(
        'node', str(HERE/'local.cjs'), str(path.resolve()), cwd=scratch, env=env(scratch),
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    try:
        hello = await asyncio.wait_for(proc.stdout.readline(), timeout=10)
        marker = re.fullmatch(rb'DUO (\d+) \d+\s*', hello)
        if not marker:
            raise RuntimeError('Local server startup failed, check the bundle and Node.js version')
        yield int(marker[1])
        assert proc.returncode is None, 'server exited'
    finally:
        if proc.returncode is None:
            proc.terminate()
            try:
                await asyncio.wait_for(proc.wait(), 5)
            except TimeoutError:
                proc.kill()
                await proc.wait()


@contextlib.asynccontextmanager
async def entrypoint(apk):
    # A real loopback HTTP document keeps Chromium's local address-space
    # classification intact. Only the exact index path is served.
    from aiohttp import web
    async def index(request):
        return web.Response(body=apk.read('assets/index.html'), content_type='text/html', charset='utf-8')
    app=web.Application()
    app.router.add_get('/ui/index.html',index)
    runner=web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, '127.0.0.1', 0).start()
        yield runner.addresses[0][1]
    finally:
        await runner.cleanup()


async def test_pair(browser, apk, config, switch, args, webport, video):
    # Fulfill the entire UI in memory. No HTTP server and no external fallback.
    origin = f'http://127.0.0.1:{webport}/ui/'
    errors, pages = [], []
    if args.hd:
        config = dict(config, syntheticHeight=args.hd)
        print('SYNTHETIC camera ceiling', args.hd, 'p at 60 Hz, browser codecs and app adaptation enabled', flush=True)
    probe = (HERE/'probe.js').read_text().replace('__LOOP_CONFIG__', json.dumps(config))
    probe += ";\n"+(HERE/'browse.js').read_text().replace('__CAPTURE_MS__',str(args.capture_ms))
    clock = (HERE/'clock.js').read_text().replace('REQUESTED_HZ', str(args.camera))
    clock = clock.replace('SYNTHETIC_HD', str(args.hd or 0))
    clock = clock.replace('PROBE_DURATION', str(args.lobby + args.bt + 120))
    output = {
        'settings': {k: vars(args)[k] for k in
                     ['rtt', 'jitter', 'loss', 'loss_start', 'reorder', 'camera', 'lobby', 'bt', 'mbps', 'shift','capture_ms','guest_landscape']},
        'chromium': browser.version, 'summary': {}, 'stages': {}}

    if args.hd:
        output['settings'].update(hd=args.hd, syntheticCamera=True)

    async def load(route):
        url = route.request.url
        name = unquote(urlsplit(url).path)[4:] if url.startswith(origin) else ''
        if route.request.method == 'GET' and url == origin+'index.html':
            return await route.continue_()
        key = 'assets/'+name
        if (route.request.method != 'GET' or not name or '..' in name or
                key not in apk.NameToInfo or apk.getinfo(key).file_size > 32*1024**2):
            errors.append('resource denied')
            return await route.abort()
        mime = 'text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0]
        await route.fulfill(status=200, content_type=mime or 'application/octet-stream',
                            headers={'Cache-Control': 'no-store'}, body=apk.read(key))

    async def client(width, height):
        ctx = await browser.new_context(
            viewport={'width': width, 'height': height}, permissions=['camera','microphone'],
            has_touch=True, device_scale_factor=1, reduced_motion='reduce', service_workers='block')
        await ctx.route('**/*', load)
        page = await ctx.new_page()
        await page.add_init_script(script=probe)
        await page.add_init_script(script=clock.replace('SIDE', str(len(pages))))
        pages.append(page)
        page.set_default_timeout(18000)
        page.on('pageerror', lambda e: errors.append('script error: '+e.name))
        page.on('console', lambda m: errors.append('console error') if m.type == 'error' else None)
        await page.goto(origin+'index.html', wait_until='domcontentloaded')
        await page.locator('[data-net] .ok').first.wait_for(state='attached')
        return page

    async def each(code):
        return await asyncio.gather(*(p.evaluate(code) for p in pages))

    async def stage(label, duration):
        print('Measuring', label, duration, 's', flush=True)
        await each('measure()')
        await each("""()=>{window.obs=[]; window.observed=[]; window.visibleFrames=[];
            window.start=performance.now(); window.s0=window.made;
            window.drawMs=window.sampleMs=0; window.scans=window.failed=0}""")
        begin = time.monotonic()
        for i in range(duration):
            if label=='bt' and i in args.shift:
                video.mbps=args.shift[i]
                print('BT rate changed',i,video.mbps,flush=True)
            if label == 'bt' and i == args.loss_start:
                switch.loss = args.loss
            await asyncio.sleep(max(0, begin+i+1-time.monotonic()))
            await each('measure()')
        both = await each("""()=>({stamps,origin:performance.timeOrigin,obs,observed,start,
            end:performance.now(),visibleFrames,drawMs,sampleMs,made:window.made-window.s0,
            scans,failed})""")
        if args.hd:
            for me, page in zip(both, pages):
                me['cameraModes'] = await page.evaluate('window.syntheticModes')
                assert me['cameraModes'], 'synthetic camera did not receive capture requests'
        output['stages'][label] = both
        output['summary'][label] = []
        for index, me in enumerate(both):
            summary = summarize(me, both[1-index], duration)
            output['summary'][label].append(summary)
            keys = ('made','visible','all','audio','audioMinusVideo','rtt','jbuf','nack','pli',
                    'lost','freeze','switch')
            if args.hd:
                for key in ('captureH', 'captureHz', 'maxSendHz'):
                    summary[key] = dict(Counter(str(row.get(key, 'unknown')) for row in me['obs']))
                keys += ('captureH', 'captureHz', 'maxSendHz', 'srcFps', 'txFps', 'rxFps', 'txh', 'rxh', 'lim', 'encode')
            print(label, ['host', 'guest'][index],
                  json.dumps({k:summary[k] for k in keys}), flush=True)

    async def click(page, item):
        await page.locator('[data-action="'+item+'"]:visible').first.click()

    host = await client(900,636)
    guest = await client(*( (812,375) if args.guest_landscape else (375,812) ))
    await click(host,'friends')
    await host.locator('#pages button[data-action^="create/"]').first.click()
    code = await host.locator('.room-code strong').inner_text()
    assert len(code)==6 and code.isdigit()
    await click(guest,'join')
    await guest.fill('#code',code)
    await guest.locator('#enter button').click()
    for page in pages:
        await page.locator('#duocall.cw-live.cw-mini:visible').wait_for()
        await page.wait_for_function("""()=>window.pc?.connectionState==='connected' &&
            document.querySelector('#duocall .cw-remote')?.readyState>=2""")
        await page.evaluate('watch()')
        await page.evaluate('watchClock()')
    await guest.locator('#sharedSurface .library').wait_for()
    await asyncio.sleep(2)
    await stage('lobby', args.lobby)
    clip=json.loads(args.frames.read_text())
    assert clip['width'] in (1280,1808,960,640) and len(clip['frames'])==120 and clip['gop']==30
    await host.evaluate('(source)=>loadScroll(source)',clip)
    await guest.evaluate('watchScroll()')
    await click(host, 'cinema')
    await host.locator('[data-bt="menu"]:visible').first.wait_for()
    for page in pages:
        await page.wait_for_function('()=>window.sid')
    try:
        await host.wait_for_function('()=>screenProbe.hz>0',timeout=5000)
        await host.evaluate('scrollStart()')
        await guest.wait_for_function('()=>screenProbe.read.length>2',timeout=6500)
    except Exception:
        print('AVC startup',await each('''()=>({tx:screenProbe.tx.length,draw:screenProbe.draw.length,
          read:screenProbe.read.length,bad:screenProbe.bad,modes:screenProbe.modes.slice(-4),
          decoder:!!globalThis.VideoDecoder})'''), errors[:3], flush=True)
        raise
    await stage('bt', args.bt)
    await host.evaluate('scrollStop()')
    feed,display=await each('screenProbe')
    summary=analyze(feed, display, output['stages']['bt'][1], clip['width'],clip['height'])
    output['screen']={'summary':summary,'host':feed,'guest':display,
                      'peakBacklogMs':round(video.peak_backlog_ms,1),'fixture':clip['sha256']}
    print('AVC browser',json.dumps(summary),flush=True)
    print('Stopping BT',flush=True)
    await host.locator('[data-bt="menu"]:visible').first.click()
    await host.locator('[data-bt="end"]:visible').first.click()
    await guest.locator('#sharedSurface .library').wait_for()
    for page in pages:
        await page.wait_for_function('()=>pc.connectionState==="connected"')
    print('Call intact after BT',flush=True)
    assert not errors, errors[:5]
    assert switch.count['delivered'] > 300
    output['turn'] = dict(switch.count)
    return output


async def run(args, apk, scratch):
    switch = Switch(args.rtt/2000, args.jitter/1000, args.loss if args.loss_start is None else 0,
                    (args.reorder[0], args.reorder[1]/1000))
    port = await switch.start()
    async with switch.server, backend(args.server, scratch) as signal, async_playwright() as pw:
        control,video=Leg(signal,args.rtt),Leg(signal,args.rtt,args.mbps)
        config = {'port': port, 'token': switch.token}
        flags = [
            '--disable-background-networking','--disable-component-update','--disable-sync',
            '--disable-default-apps','--disable-domain-reliability','--no-first-run',
            '--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
            '--disable-dev-shm-usage','--disable-background-timer-throttling',
            '--disable-renderer-backgrounding','--disable-gpu-compositing',
            '--disable-accelerated-2d-canvas','--disable-webgl','--allow-loopback-in-peer-connection',
            '--use-fake-device-for-media-stream=fps='+str(args.camera),
            '--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']
        browser = await pw.chromium.launch(
            executable_path=args.chromium, headless=True, env=env(scratch), args=flags)
        try:
            async with asyncio.timeout(150 + args.lobby + args.bt):
                async with entrypoint(apk) as webport, control.run() as sig, video.run() as preview:
                    config.update(signal=sig,preview=preview)
                    result = await test_pair(browser, apk, config, switch, args, webport,video)
                    await browser.close()
        finally:
            await browser.close()
        records = Counter()
        for logfile in (Path(scratch)/'performance').glob('*.jsonl'):
            for line in logfile.read_text().splitlines():
                row = json.loads(line)
                side, activity = row['side'], row['activity']
                if side in ('host','guest') and activity in ('call','bt'):
                    records[side+'-'+activity] += 1
        result['serverSamples'] = dict(records)
        if args.bt>=12:
            assert all(records[k+'-bt']>0 for k in ('host','guest')), 'missing server BT metrics'
        return result


def main():
    if not __debug__:
        raise RuntimeError('test assertions must be enabled')
    os.umask(0o077)
    args = arguments()
    with tempfile.TemporaryDirectory(prefix='media-loop-') as scratch, zipfile.ZipFile(args.apk) as apk:
        code = apk.read('assets/app.js')
        assert b'arcadeQA' not in code and b'/v1/play' in code, 'expected bundled app.js'
        clean = env(scratch)
        os.environ.clear()
        os.environ.update(clean)
        result = asyncio.run(run(args, apk, scratch))
    if args.out:
        target = args.out.open('x', encoding='utf8')
    else:
        target = tempfile.NamedTemporaryFile('w', encoding='utf8', prefix='loop-', suffix='.json', delete=False)
    with target:
        json.dump(result, target, ensure_ascii=False, allow_nan=False, separators=(',',':'))
    print('PASS', result['turn'], result['serverSamples'], target.name)


if __name__ == '__main__':
    main()
