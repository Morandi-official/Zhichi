"""Offline smoke test of the shipped Android UI on a disposable API 35 AVD.
Use accessibility and two synthetic offline books only. Never export any Android
screenshots, source contents, profiles, window trees or logcat.
"""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import time
from xml.etree import ElementTree as ET
from zipfile import ZipFile

SERIAL = 'emulator-5554'
APP = 'cn.twoplay.arcade.unity'
MAIN = APP + '/cn.twoplay.arcade.MainActivity'
HG = APP + '/com.hongguotv.nativeapp.MainActivity'
LABELS = ('大厅', '阅读', '日常', '我的')
TITLE = '星光落在窗台'
SECOND = '第二章清晨'
last_status = None
stage = 'runner guard'


class ProbeError(Exception):
    """Use only fixed status messages. Subprocess output stays on the AVD runner."""


def check(test, code):
    if not test:
        raise ProbeError(code)


def step(name):
    global stage
    stage = name
    print('CHECK', stage, flush=True)


def adb(*args, timeout=40, soft=False):
    p = subprocess.run(['adb', '-s', SERIAL, *args], timeout=timeout,
                       stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    if p.returncode and soft:
        return ''
    check(p.returncode == 0, 'adb-failed')
    return p.stdout.decode('utf-8', 'replace').strip()


def sh(*args, **kw):
    return adb('shell', *args, **kw)


def isolated():
    check(sh('settings', 'get', 'global', 'airplane_mode_on') == '1', 'airplane-mode')
    for family in ('-4', '-6'):
        routes = sh('ip', family, 'route', 'show', 'table', 'all')
        check(not re.search(r'^default .*dev (wlan|rmnet|eth)', routes, re.M), 'external-route')


def guard():
    required = {'RUNNER_ENVIRONMENT': 'github-hosted', 'GITHUB_ACTIONS': 'true',
                'GITHUB_REPOSITORY': 'Morandi-official/Zhichi', 'GITHUB_REPOSITORY_ID': '1505056345',
                'GITHUB_REF': 'refs/heads/main', 'GITHUB_EVENT_NAME': 'workflow_dispatch',
                'GITHUB_ACTOR_ID': '204281968', 'GITHUB_ACTOR': 'Morandi-official',
                'GITHUB_TRIGGERING_ACTOR': 'Morandi-official', 'ANDROID_SERIAL': SERIAL}
    check(all(os.environ.get(k) == v for k, v in required.items()), 'hosted-only')
    check(Path.cwd() == Path(os.environ['RUNNER_TEMP']), 'scratch-only')
    check(sh('getprop', 'ro.kernel.qemu') == '1' or sh('getprop', 'ro.boot.qemu') == '1', 'emulator-only')
    check(sh('getprop', 'ro.build.version.sdk') == '35', 'wrong-api')
    check('Physical size: 540x1200' in sh('wm', 'size'), 'wrong-panel')
    package = sh('dumpsys', 'package', APP)
    version = os.environ.get('READER_VERSION', '166')
    check(version in ('166', '185'), 'unreviewed-reader-version')
    check('versionCode='+version+' ' in package and
          'versionName=1.9.1-ci.'+version in package.split(), 'wrong-version')
    isolated()


def foreground():
    data = sh('dumpsys', 'activity', 'activities')
    return any(MAIN in line and 'ResumedActivity' in line for line in data.splitlines())


def screen():
    # Dump with the exact stock UIAutomator service, only on the synthetic AVD.
    if not foreground():
        return []
    global last_status
    path = '/data/local/tmp/reader-' + str(time.monotonic_ns()) + '.xml'
    sh('uiautomator', 'dump', path, soft=True)
    raw = adb('exec-out', 'cat', path, soft=True)
    try:
        root = ET.fromstring(raw[raw.index('<hierarchy'):raw.rindex('</hierarchy>')+12])
    except (ValueError, ET.ParseError):
        if last_status != 'empty':
            print('CHECK no current hierarchy', flush=True)
        last_status = 'empty'
        return []
    if root.find(".//node[@package='android'][@text='Viewing full screen']") is not None:
        hint = root.find(".//node[@package='android'][@text='Got it'][@resource-id='android:id/ok'][@enabled='true']")
        if hint is not None:
            xy = list(map(int, re.findall(r"-?[0-9]+", hint.get("bounds", ""))))
            if len(xy) == 4 and 0 < xy[0] < xy[2] <= 540 and 0 < xy[1] < xy[3] <= 1200:
                print('CHECK Android fullscreen tutorial', flush=True)
                sh('input', 'tap', str((xy[0]+xy[2])//2), str((xy[1]+xy[3])//2))
                return []
    items = []
    for n in root.iter('node'):
        if n.get('package') != APP or n.get('enabled') != 'true':
            continue
        b = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
        if not b:
            continue
        x0, y0, x1, y1 = map(int, b.groups())
        if not (0 <= x0 < x1 <= 540 and 0 <= y0 < y1 <= 1200):
            continue
        if (n.get('checkable') == 'true' or n.get('class') == 'android.widget.Switch') and x0 > 315:
            items.append(('#switch', (x0+x1)//2, (y0+y1)//2))
        for attr in ('text', 'content-desc'):
            label = n.get(attr, '').strip()
            if label:
                items.append((label, (x0+x1)//2, (y0+y1)//2))
    ids = LABELS + ('建房', '加入房间', '阅读示例', '书源', '恢复推荐', '目录', '接着读', '返回', '下一章', TITLE, SECOND)
    status = (len(root.findall('.//node')), len(items), sum(t == '#switch' for t, x, y in items),
              tuple(i for i, k in enumerate(ids) if k in compact(items)))
    if status != last_status:
        print('CHECK nodes, labels, switches, present indexes', *status, flush=True)
        last_status = status
    return items


def locate(items, label, nav=False):
    return next(((x, y) for name, x, y in items if name == label and (not nav or y > 930)), None)


def wait_for(predicate, seconds=50):
    end = time.monotonic() + seconds
    seen = False
    while time.monotonic() < end:
        rows = screen()
        if rows:
            seen = True
            if predicate(rows):
                return rows
        time.sleep(.65)
    if not foreground():
        raise ProbeError('not-foreground')
    raise ProbeError('expected-ui-missing' if seen else 'empty-accessibility-tree')


def tap(rows, label, nav=False):
    pt = locate(rows, label, nav)
    check(pt and foreground(), 'wrong-tap-target')
    sh('input', 'tap', *map(str, pt))
    time.sleep(.7)


def hall():
    rows = wait_for(lambda r: all(locate(r, k, True) for k in LABELS) and
                    locate(r, '建房') and locate(r, '加入房间'))
    xs = [locate(rows, k, True)[0] for k in LABELS]
    check(all(a < b for a, b in zip(xs, xs[1:])), 'tab-order')
    check(not locate(rows, '好友房间', True), 'old-tab')
    return rows


def start():
    isolated()
    sh('input', 'keyevent', 'KEYCODE_WAKEUP')
    sh('wm', 'dismiss-keyguard')
    sh('am', 'start', '-W', '-a', 'android.intent.action.MAIN', '-c',
       'android.intent.category.LAUNCHER', '-f', '0x10200000', '-n', MAIN)
    return hall()


# Release 1.9.0 and the previous candidate use the same 48 exact rules.
# Pin their complete serialized bytes, including order and enablement.
LEGACY_SHA256 = '651be86f571a8d2407824df7b45af083d9f11c4ca5529f83296556c70990f0b2'


def serialized(rows):
    return json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode('utf-8')


def expected_sources():
    # Reconstruct from the workflow's pinned Git checkout. Do not execute
    # application code, import the packager, or trust a count from the APK.
    web = Path(os.environ['GITHUB_WORKSPACE'])/'source'/'web'

    def declared(name):
        text = (web/name).read_text('utf-8')
        check(text.startswith('export default '), 'catalogue-declaration')
        return json.loads(text[len('export default '):])

    rules = declared('reader-catalog.js')
    verified = declared('reader-verified.js')
    check(sha256(serialized(rules)).hexdigest() == verified['catalogSha256'], 'catalogue-base')
    extra = verified['supplement']
    canonical = json.dumps(extra, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode('utf-8')
    check(sha256(canonical).hexdigest() == verified['supplementSha256'], 'catalogue-supplement')
    selected = [rules[i-1] for i in verified['passed']] + [e['source'] for e in extra]
    # Need at least one URL collision and another non-colliding addition.
    check(len(selected) >= 50, 'catalogue-not-expanded')
    return serialized([dict(row, enabled=True, customOrder=i) for i,row in enumerate(selected)])


def checked_sources(path, version):
    key = 'reader/sources.json'
    with ZipFile(path) as package:
        check(package.namelist().count(key) == 1, 'missing-single-catalogue')
        check(2 <= package.getinfo(key).file_size <= 1024*1024, 'catalogue-size')
        raw = package.read(key)
    check(version in ('161', '166', '185'), 'unreviewed-catalogue')
    rows = json.loads(raw)
    check(isinstance(rows, list) and len(rows) >= 48, 'no-sources')
    check(sha256(serialized(rows[:48])).hexdigest() == LEGACY_SHA256, 'legacy-rule-changed')
    if version == '185':
        check(len(rows)==73 and sha256(raw).hexdigest()=='88f35215ae850c575b7c5c5d282a109f097ae7dc9efcc8f6afc7bc2ba1485380' and raw == expected_sources(), 'candidate-rule-mismatch')
    else:
        check(len(rows) == 48 and sha256(raw).hexdigest() == LEGACY_SHA256, 'legacy-rule-mismatch')
    check(all(r.get('enabled') is True and r['customOrder'] == i for i,r in enumerate(rows)),
          'default-source-flags')
    urls = [r['bookSourceUrl'] for r in rows]
    check(all(k.startswith('https://') and len(k) < 512 for k in urls), 'source-endpoint')
    check(len({k.lower().rstrip('/') for k in urls}) == len(rows), 'duplicate-sources')
    return urls, raw


def catalogue():
    with ZipFile('smoke.apk') as package:
        path='reader/hongguo.apk'
        check(package.namelist().count(path)==1, 'missing-single-hongguo')
        check(0<package.getinfo(path).file_size<=16*1024*1024, 'hg-size')
        check(sha256(package.read(path)).hexdigest()==package.read(path+'.sha256').decode('ascii'),'hg-sha')
        check(not any(n.startswith('assets/') and n.endswith('.apk') for n in package.namelist()),'unexpected-asset-apk')
    _, raw = checked_sources('smoke.apk', os.environ.get('READER_VERSION', '166'))
    rows = json.loads(raw)
    recommended = [r['bookSourceName'] for r in rows]
    check(all(isinstance(name, str) and name.strip() for name in recommended), 'empty-source-name')
    return len(rows), recommended


def compact(rows):
    return ''.join(''.join(k.split()) for k, x, y in rows)


def source_label(rows, count):
    return next((k for k, x, y in rows if ''.join(k.split()) == '书源·' + str(count)), None)


def source_settings(count, recommended):
    rows = wait_for(lambda r: locate(r, '阅读示例') and source_label(r, count))
    tap(rows, source_label(rows, count))

    def counter(r, n):
        return re.search(str(count) + r'个书源·已启用' + str(n) + r'(?!\d)', compact(r))

    total = len(recommended)
    rows = wait_for(lambda r: locate(r, '恢复推荐') and counter(r, total))
    # The right-hand controls expose role=switch. Some WebView releases
    # flatten that role but retain the accessible name on the button.
    target = next(((x, y) for k, x, y in rows if x > 345 and 260 < y < 970
                   and (k == '#switch' or k in recommended)), None)
    check(target and foreground(), 'source-switch')
    sh('input', 'tap', *map(str, target))
    changed = wait_for(lambda r: counter(r, total-1))
    tap(changed, '恢复推荐')
    restored = wait_for(lambda r: counter(r, total))
    tap(restored, '返回')
    print('PASS packaged sources, toggle and restore', count, total, flush=True)


def reading(rows, text):
    return locate(rows, '目录') and text in compact(rows) and not locate(rows, '大厅', True)


def next_chapter():
    for _ in range(9):
        rows = wait_for(lambda r: locate(r, '目录'))
        pt = locate(rows, '下一章')
        if pt and pt[1] < 1140:
            tap(rows, '下一章')
            return
        check(foreground(), 'reader-scroll')
        sh('input', 'swipe', '258', '920', '258', '384', '360')
    raise ProbeError('missing-next-chapter')


def reader_tab(rows, from_old=False):
    """Tap once, require the packaged native task. Never press a fallback link."""
    isolated()
    tap(rows, '阅读', True)
    deadline=time.monotonic()+35
    while time.monotonic()<deadline:
        resumed=[line for line in sh('dumpsys','activity','activities').splitlines()
                 if 'ResumedActivity' in line]
        if any(APP+'/'+name in line for name in (READER_MAIN,READER_WELCOME) for line in resumed):
            return
        check(not any('io.legado.app.ui.about.CrashReportActivity' in line for line in resumed),
              'reader-crash-report')
        if not from_old and any(MAIN in line for line in resumed):
            current=screen()
            check('我的书架' not in compact(current) or '书源' not in compact(current),
                  'reader-tab-fell-back-to-prior-shelf')
        time.sleep(.35)
    raise ProbeError('reader-tab-did-not-launch-native')


def back_to_host():
    for _ in range(4):
        if foreground():return
        check(shelf_foreground(), 'reader-back-target')
        sh('input','keyevent','KEYCODE_BACK')
        time.sleep(.55)
    check(foreground(), 'reader-host-not-resumed')


def native(reopen):
    step("native reader shelf")
    last=None
    started=False
    misses=0
    deadline=time.monotonic()+100
    while time.monotonic()<deadline:
        time.sleep(2)
        path = '/data/local/tmp/reader-ui.xml'
        if 'dumped' not in sh('uiautomator','dump',path,soft=True).lower():continue
        try: tree=ET.fromstring(sh('cat',path,soft=True))
        except ET.ParseError: continue
        nodes=list(tree.iter('node'))
        def label(n):return (n.get('text') or n.get('content-desc') or '').lower()
        texts={label(n) for n in nodes if n.get('package')==APP}
        activity=sh('dumpsys','activity','activities')
        is_main=any(APP+'/'+READER_MAIN in s and 'ResumedActivity' in s for s in activity.splitlines())
        target=next((a for a in ('cn.twoplay.arcade.MainActivity','io.legado.app.ui.main.MainActivity','io.legado.app.ui.welcome.WelcomeActivity','io.legado.app.ui.about.CrashReportActivity') if any(a in row and 'ResumedActivity' in row for row in activity.splitlines())), 'other')
        state=(target,len(nodes),sorted(texts.intersection({'agree & continue','next','done','finish','允许','书架','bookshelf','my','me','profile','explore','rss','crash report','restart app','我的','大厅','welcome','skip','ok','grant','allow'})))
        if last!=state:print('CHECK reader activity, nodes, known labels',*state,flush=True);last=state
        if target.endswith('WelcomeActivity'):started=True
        if started and target=='cn.twoplay.arcade.MainActivity':misses+=1
        if target.endswith('CrashReportActivity') or misses>1:
            errors=sh('logcat','-d','-v','brief','-s','AndroidRuntime:E','ActivityTaskManager:I','libc:F','DEBUG:F','art:E','ActivityManager:I',soft=True)
            for row in errors.splitlines()[-420:]:
                if any(k in row for k in ('Caused by:','FATAL EXCEPTION','Fatal signal','tombstone','Exception:','java.lang.','native crash','Process cn.twoplay.arcade.unity:reader','io.legado.app.ui.','ReaderBootstrap','NoClassDef','SecurityException','AndroidRuntime','VerifyError','UnsatisfiedLinkError')):
                    print('DIAG',re.sub(r'(/data/|https?://)\S+','[path]',row.split(' extras')[0])[:208],flush=True)
            print("reader still alive",bool(sh('pidof',APP+':reader',soft=True)),flush=True)

            errors=sh('logcat','-d','-s','AndroidRuntime:E',soft=True)
            print('ERROR classes', re.findall(r'(?:Caused by: )([a-zA-Z.]+(?:Exception|Error))',errors)[-6:],flush=True)
            raise ProbeError('native-crash-report')
        if is_main and len(nodes)>5 and texts.intersection({'bookshelf','书架'}) and shelf_foreground():
            print('PASS integrated Legado main activity and accessible bookshelf',flush=True)
            return
        allowed={'agree & continue','skip','done','finish','完成','确定','continue','同意并继续','ok','deny','don’t allow',"don't allow","not now","later","got it","next"}
        for n in reversed(nodes):
            if label(n) in allowed:
                if reopen and label(n)=='agree & continue':raise ProbeError('consent was not saved')
                x,y,b,r=map(int,re.findall(r'\d+',n.get('bounds')))
                sh('input','tap',str((x+b)//2),str((y+r)//2))
                break
    raise ProbeError('missing-native-shelf')

def seeded():
    for _ in range(20):
        logs=sh('logcat','-d','-s','ReaderSeeds:I','*:S',soft=True)
        check('unavailable' not in logs,'native-source-transaction-failed')
        if 'ready' in logs:
            print('PASS native catalogue ready inside packaged reader',flush=True)
            return
        time.sleep(.5)
    raise ProbeError('native-source-transaction-missing')

# Only inspect known public controls, never print arbitrary labels, accounts,
# web data, player addresses, screenshots or unrestricted logs.
HG_NAV = {
    'home': ('首页','首頁','home'), 'search': ('搜索','搜尋','search'),
    'rank': ('排行榜','rankings','ranking'), 'mine': ('我的','mine'),
    'settings': ('设置','設置','settings'), 'exit': ('退出不看了','exit','退出'),
    'stay': ('再看一会儿','再看一會兒','keep watching'),
    'backup': ('本地备份','本地備份','local backup'),
    'cancel': ('取消','cancel'), 'brand': ('红果tv','紅果tv','hongguotv','hongguo tv'),
    'retry': ('重试','重試','retry'), 'later': ('稍后','later'),
}
def hg_foreground():
    return any(HG in line and 'ResumedActivity' in line
               for line in sh('dumpsys','activity','activities').splitlines())

def hg_diagnostics():
    logs=sh('logcat','-d','-v','brief','-s','AndroidRuntime:E','ActivityTaskManager:W','art:E','libc:F','*:S',soft=True)
    classes=re.findall(r'\b([a-zA-Z.$]+(?:Exception|Error))\b',logs)
    tags=('FATAL EXCEPTION','Fatal signal','Resources$NotFoundException','Cannot create Hongguo activity',
          'ClassNotFoundException','NoSuchMethodError','VerifyError','Unable to instantiate activity',
          'Unable to start activity','InflateException','UnsatisfiedLinkError','ANR in '+APP,'SecurityException')
    traces=re.findall(r'at ((?:android\.|cn\.twoplay\.|com\.hongguotv\.|java\.)[A-Za-z0-9.$_]+)\(',logs)
    print('DIAG HG known categories',[i for i,t in enumerate(tags) if t in logs],
          'exception types',classes[-8:],'frames',traces[:12],flush=True)

def hg_tree():
    path='/data/local/tmp/hg-'+str(time.monotonic_ns())+'.xml'
    sh('uiautomator','dump',path,soft=True)
    try:root=ET.fromstring(adb('exec-out','cat',path,soft=True))
    except ET.ParseError:return {},0,False
    hits={}
    native=0
    # The phone follows the user rotation. A clipped portrait layout must
    # never count as a correct landscape catalogue (or vice versa).
    wide=tall=False
    for node in root.iter('node'):
        coords=list(map(int,re.findall(r'-?[0-9]+', node.get('bounds',''))))
        if len(coords)!=4:continue
        x,y,r,b=coords
        if not ((0<=x<r<=1200 and 0<=y<b<=540) or
                (0<=x<r<=540 and 0<=y<b<=1200)):continue
        point=((x+r)//2,(y+b)//2)
        if node.get('package')=='android' and node.get('resource-id')=='android:id/ok' and node.get('text')=='Got it':
            if any(n.get('text')=='Viewing full screen' for n in root.iter('node')):
                hits['fullscreen']=point
        if node.get('package')!=APP:continue
        if r>850:wide=True
        if b>850:tall=True
        if node.get('class','').startswith('android.widget.'):native+=1
        for label in (node.get('text',''),node.get('content-desc','')):
            text=' '.join(label.lower().split()).strip()
            for alias,allowed in HG_NAV.items():
                if text in allowed:hits.setdefault(alias,point)
    return hits,native,(wide if wide!=tall else None)

def hg_wait(limit=50,landscape=False):
    until=time.monotonic()+limit
    last=None
    while time.monotonic()<until:
        time.sleep(.8)
        if not hg_foreground():continue
        hits,n,wide=hg_tree()
        status=(n,wide,tuple(sorted(hits)))
        if last!=status:print('CHECK HG native views, landscape, known labels',*status,flush=True);last=status
        if 'fullscreen' in hits:
            sh('input','tap',*map(str,hits['fullscreen']))
            continue
        if 'backup' in hits and 'cancel' in hits:
            sh('input','tap',*map(str,hits['cancel']))
            continue
        if n>=5 and wide is landscape and 'home' in hits and len(set(hits)&{'search','rank','mine','settings'})>=1:
            return hits
    raise ProbeError('native-catalogue-missing' if hg_foreground() else 'native-window-lost')

def hongguo(rows,reopen):
    step('Hongguo TV '+('reopen' if reopen else 'from hall'))
    current=sh('pidof',APP)
    check(current.isdigit(),'host-process')
    choice=next((k for k,x,y in rows if '红果TV' in ''.join(k.split()) and y<1030),None)
    check(choice,'no-short-drama-entry')
    tap(rows,choice)
    hits=hg_wait()
    check(current==sh('pidof',APP),'process-restarted')
    print('PASS Hongguo TV visible native catalogue in portrait',flush=True)
    if not reopen:
        step('Hongguo TV catalogue follows phone rotation')
        try:
            sh('wm','user-rotation','lock','1')
            hg_wait(40,landscape=True)
            check(hg_foreground() and sh('pidof',APP)==current,'hg-landscape')
        finally:
            sh('wm','user-rotation','lock','0')
        hg_wait(40,landscape=False)
        check(hg_foreground() and sh('pidof',APP)==current,'hg-return-portrait')
        print('PASS Hongguo TV portrait, landscape and restored portrait navigation',flush=True)
    if not reopen:
        step('Hongguo TV home and task resume')
        sh('input','keyevent','KEYCODE_HOME')
        time.sleep(2)
        check(not hg_foreground() and current==sh('pidof',APP),'task-not-background')
        sh('am','start','-W','-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER',
           '-f','0x10200000','-n',MAIN)
        hg_wait(40)
        check(current==sh('pidof',APP),'resume-restarted')
        print('PASS Hongguo TV paused and resumed in the original task',flush=True)
    step('Hongguo TV Android back and exit dialog')
    saw_confirmation=False
    for _ in range(6):
        if foreground():break
        check(hg_foreground(),'unexpected-on-back')
        sh('input','keyevent','KEYCODE_BACK')
        time.sleep(.9)
        if foreground():break
        hits,_,_=hg_tree()
        if 'exit' in hits and 'stay' in hits:
            saw_confirmation=True
            if reopen:
                # Test cancelling once, then leave through the same native button.
                sh('input','tap',*map(str,hits['stay']))
                hg_wait(20)
                reopen=False
                continue
            sh('input','tap',*map(str,hits['exit']))
            break
    check(saw_confirmation,'no-exit-dialog')
    time.sleep(1.5)
    if hg_foreground():
        hits,n,wide=hg_tree()
        print('CHECK post-tap visible',tuple(sorted(hits)),n,wide,flush=True)
        if 'exit' in hits:raise ProbeError('exit-button-first-tap-not-triggered')
    if not foreground():
        print('CHECK after exit tasks, HG, hall, app alive',hg_foreground(),foreground(),current==sh('pidof',APP),flush=True)
    rows=hall()
    check(current==sh('pidof',APP),'return-restarted')
    check(not re.search(r'FATAL EXCEPTION|Fatal signal',sh('logcat','-d','-s','AndroidRuntime:E','libc:F','*:S',soft=True)),'native-fatal')
    isolated()
    return rows

BOOK_CHIP = '搜正文'
SHEET = '书架全文搜索'
QUERY = 'blueorchid'
SHELF_TITLES = ('dunerose', 'cloudelm')
READER_MAIN = 'io.legado.app.ui.main.MainActivity'
READER_WELCOME = 'io.legado.app.ui.welcome.WelcomeActivity'


def shelf_fixture(phase):
    """Instrument only a cold, synthetic installation, not a user's database."""
    check(phase in ('seed', 'progress', 'media'), 'fixture-phase')
    guard()
    sh('am', 'force-stop', APP)
    check(not sh('pidof', APP + ':reader', soft=True), 'reader-busy')
    count, _ = catalogue()
    result = sh('am', 'instrument', '-w', '-e', 'phase', phase,
                '-e', 'expectedCount', str(count), 'cn.twoplay.shelfprobe/.ShelfFixture', timeout=55)
    match = re.search(r'\bshelfcheck=([a-zA-Z0-9-]+)', result)
    check(match is not None, 'shelf-fixture-unavailable')
    check(match[1] == 'ok', 'shelf-fixture-' + match[1][:48])
    check('INSTRUMENTATION_CODE: -1' in result, 'shelf-fixture-failed')
    if phase in ('seed', 'progress'):
        print('PASS', 62 if count==73 else count, 'enabled packaged sources in native reader database of', count, 'pinned IDs', phase, flush=True)
    sh('am', 'force-stop', APP)
    isolated()


def shelf_foreground():
    activity = sh('dumpsys', 'activity', 'activities')
    return any(APP+'/'+READER_MAIN in s and 'ResumedActivity' in s for s in activity.splitlines())


def clean_label(n):
    return ''.join(n.split()).casefold()


def shelf_nodes():
    if not shelf_foreground():
        return []
    path = '/data/local/tmp/reader-ui.xml'
    if 'dumped' not in sh('uiautomator', 'dump', path, soft=True).lower():
        return []
    try:
        tree = ET.fromstring(adb('exec-out', 'cat', path, soft=True))
    except (ValueError, ET.ParseError):
        return []
    cells = []
    for node in tree.iter('node'):
        if node.get('package') != APP or node.get('enabled') != 'true':
            continue
        bounds = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
        if bounds is None:
            continue
        x, y, u, v = map(int, bounds.groups())
        if not (0 <= x < u <= 540 and 0 <= y < v <= 1200):
            continue
        center = ((x+u)//2, (y+v)//2)
        if node.get('class') == 'android.widget.EditText':
            cells.append(('#input', *center))
        for attr in ('text', 'content-desc'):
            text = clean_label(node.get(attr, ''))
            if text:
                cells.append((text, *center))
    return cells


def shelf_text(rows):
    return ' '.join(label for label, _, _ in rows)


def shelf_find(rows, text, exact=True):
    target = clean_label(text)
    return next(((x, y) for s, x, y in rows if s == target or not exact and target in s), None)


def shelf_tap(rows, text, exact=True):
    point = shelf_find(rows, text, exact)
    check(point and shelf_foreground(), 'shelf-control-unavailable')
    sh('input', 'tap', *map(str, point))
    time.sleep(.55)


def shelf_wait(predicate, seconds=35):
    end = time.monotonic() + seconds
    last = None
    while time.monotonic() < end:
        rows = shelf_nodes()
        blob = shelf_text(rows)
        # Log only fixed fixture controls and aggregate counts.
        flags = (BOOK_CHIP, SHEET, '#input', '搜索', '未找到', *SHELF_TITLES,
                 'amberdock', 'silverpier', QUERY, 'mooncord', 'sunwire',
                 '正在搜索书架', '没有可搜索', '已缓存的正文', '暂时无法定位', '搜索暂不可用', 'bookshelf', 'booksource', 'explore', 'latest', 'settings', 'cancel', '书架', 'search', 'rss', 'menu','lost','download','empty','permission','allow','tip','edit','bookgroup','author','delete','shelf','ok','confirm','crash','report','exit','newversion','save','cloud','note','read','remove','update','restart','close','retry','upload','share','network','error','login','sync','ignore','select','internet','permission','agree','group','remind','books','backup','always','yes','no','configuration','automatic','next','enable','show','open','battery','switch','progress','page')
        counts = re.search(r'已搜(\d+)本·(\d+)章·(\d+)处', blob)
        state = (len(rows), tuple(i for i, s in enumerate(flags) if s in blob),
                 counts.groups() if counts else ())
        if state != last:
            print('CHECK shelf nodes, flags, search counts', *state, flush=True)
            last = state
        if not rows:
            time.sleep(.6)
            continue
        for text, failure in [('暂时无法定位', 'reader-navigation'),
                              ('搜索暂不可用', 'native-reader-api'),
                              ('没有可搜索的书', 'shelf-filter'),
                              ('没有已缓存的正文', 'native-cache')]:
            if text in blob:
                raise ProbeError(failure)
        if predicate(rows, blob):
            return rows
        time.sleep(.6)
    if not shelf_foreground():
        dump=sh('dumpsys','activity','activities')
        tree=ui_exception=''
        path='/data/local/tmp/reader-ui.xml'
        sh('uiautomator','dump',path,soft=True)
        try:
            tree=ET.fromstring(adb('exec-out','cat',path,soft=True))
            ui_exception=' '.join(n.get('text','') for n in tree.iter('node') if n.get('package')==APP)
        except ET.ParseError:pass
        directory='/sdcard/Android/data/'+APP+'/cache/crash'
        reports=sh('ls','-1t',directory,soft=True).splitlines()
        if reports and re.fullmatch(r'crash-[0-9_.:-]+[.]log',reports[0]):
            ui_exception+=' '+sh('cat',directory+'/'+reports[0],soft=True)
        print('CHECK theme failure',re.findall(r'(?:inflating class |Binary XML file line #|layout/|For input string: ")[@?0-9a-zA-Z_/:+.# -]{1,98}',ui_exception)[:6],flush=True)
        print('CHECK native report types',list(dict.fromkeys(re.findall(r'\b[\w.$]+(?:Exception|Error)\b',ui_exception)))[:8],flush=True)
        print('CHECK native report stack',list(dict.fromkeys(re.findall(r'\bat ([a-zA-Z_$][\w.$<>]+)\((?:[^)]{1,80}?:)?([0-9]+)\)',ui_exception)))[-25:],flush=True)
        print('CHECK active',re.findall(r'(?:io[.]legado[.]|cn[.]twoplay[.])[a-z0-9A-Z_.$]*Activity',str([x for x in dump.splitlines() if 'ResumedActivity' in x]))[:3],flush=True)
        logs=adb('logcat','-d','-v','raw',soft=True)
        print('CHECK exception names',list(dict.fromkeys(re.findall(r'\b[\w.$]+(?:Exception|Error)\b',logs)))[-18:],flush=True)
        print('CHECK code locations',list(dict.fromkeys(re.findall(r'\bat ([a-zA-Z_$][\w.$<>]+)\((?:[^)]{1,80}?:)?([0-9]+)\)',logs)))[-40:],flush=True)
        print('CHECK reader foreground lost, in hall:',foreground(),'reader alive:',bool(sh('pidof',APP+':reader',soft=True)),flush=True)
    check(shelf_foreground(), 'reader-not-foreground')
    raise ProbeError('reader-expected-ui-missing')


def at_fixture_shelf(rows, blob):
    return shelf_find(rows, BOOK_CHIP) and SHEET not in blob and all(t in blob for t in SHELF_TITLES)


def shelf_open(rows):
    shelf_tap(rows, BOOK_CHIP)
    return shelf_wait(lambda r, b: SHEET in b and shelf_find(r, '#input')
                      and shelf_find(r, '关闭') and shelf_find(r, '搜索'))


def shelf_query(rows, query):
    check(query in (QUERY, 'mistysunrise'), 'fixture-query')
    shelf_tap(rows, '#input')
    sh('input', 'text', query)
    rows = shelf_wait(lambda r, b: shelf_find(r, query) and SHEET in b and shelf_find(r, '搜索'))
    shelf_tap(rows, '搜索')


def at_fixture_paragraph(rows, text):
    # Distinguish the native reader's actual text from a snippet in the dialog.
    return (not shelf_find(rows, BOOK_CHIP) and SHEET not in text and not shelf_find(rows, '#input')
            and 'mooncord' in text and QUERY in text and 'sunwire' not in text)


def leave_paragraph():
    # Let the native reader commit its page position on navigation away.
    time.sleep(1.6)
    check(shelf_foreground(), 'reader-back-not-foreground')
    sh('input', 'keyevent', 'KEYCODE_BACK')
    # MainRouteHome may be showing another tab. Do not issue a second
    # back while the first transition is still restoring the compose tree.
    rows=shelf_wait(lambda r,b: shelf_find(r, BOOK_CHIP) and SHEET not in b and
                    ('bookshelf' in b or '书架' in b), 22)
    print('PASS returned from the native page with a single back action',flush=True)
    time.sleep(1.6)
    return rows


def search_fixture_books():
    step('two offline synthetic books on native shelf')
    rows = shelf_wait(at_fixture_shelf)
    if os.environ.get('READER_VERSION') == '185':
        step('explicit native reader sync entry without network or credentials')
        sync = shelf_wait(lambda rows, blob: shelf_find(rows, '同步') and at_fixture_shelf(rows,blob))
        shelf_tap(sync,'同步')
        controls = shelf_wait(lambda rows, blob: '查看我的阅读码' in blob and '连接网页书架' in blob and '#input' in blob and '下一步' in blob)
        shelf_tap(controls, '查看我的阅读码')
        shelf_wait(lambda rows, blob: '我的阅读码' in blob and '关闭' in blob and
                   ('账号绑定' in blob or '确认账号' in blob or '请检查网络' in blob))
        sh('input','keyevent','4')
        rows=shelf_wait(at_fixture_shelf)
        print('PASS native reader pairing UI with no account or upload before explicit confirmation',flush=True)
    step('native search no matches and close')
    shelf_query(shelf_open(rows), 'mistysunrise')
    rows = shelf_wait(lambda r, b: '未找到' in b and '已搜2本·6章·0处' in b)
    shelf_tap(rows, '关闭')
    # Compose can rebind the bookshelf after keyboard dismissal. Require the
    # actual entry to reopen, then verify both books against full results.
    rows = shelf_wait(lambda r, b: shelf_find(r, BOOK_CHIP) and SHEET not in b and '#input' not in b)
    print('PASS offline no-match search across six chapters, sheet closes and reopens', flush=True)

    step('native search two books and two matching paragraphs')
    shelf_query(shelf_open(rows), QUERY)
    rows = shelf_wait(lambda r, b: '已搜2本·6章·2处' in b and
                      all(label in b for label in (*SHELF_TITLES, 'amberdock', 'silverpier'))
                      and any('mooncord' in s and QUERY in s for s, _, _ in r))
    print('PASS both independent books and correct chapter labels in results', flush=True)

    step('shelf query edit invalidates hits and restarts a fresh search')
    # Move to the end explicitly. The centre of an EditText is not a
    # reliable cursor position across Android font and display settings.
    for key, query in (('KEYCODE_X', QUERY + 'x'), ('KEYCODE_DEL', QUERY)):
        shelf_tap(rows, '#input')
        sh('input', 'keyevent', 'KEYCODE_MOVE_END')
        sh('input', 'keyevent', key)
        rows = shelf_wait(lambda r, b: SHEET in b and shelf_find(r, '#input')
                          and shelf_find(r, query) and shelf_find(r, '搜索')
                          and '搜索书架上的本地书' in b and '已搜' not in b
                          and not any(s in b for s in ('未找到', '继续搜索', 'amberdock',
                                                       'silverpier', 'mooncord', 'sunwire')))
        shelf_tap(rows, '搜索')
        if query != QUERY:
            rows = shelf_wait(lambda r, b: '未找到' in b and '已搜2本·6章·0处' in b
                              and shelf_find(r, query) and not any(s in b for s in SHELF_TITLES))
        else:
            rows = shelf_wait(lambda r, b: '已搜2本·6章·2处' in b and
                              all(s in b for s in (*SHELF_TITLES, 'amberdock', 'silverpier'))
                              and any('mooncord' in s and QUERY in s for s, _, _ in r))
    print('PASS editing clears stale hits before submit and restores both matches after rescan', flush=True)

    step('click a matching paragraph in chapter three')
    snippet = next(s for s, _, _ in rows if 'mooncord' in s and QUERY in s)
    shelf_tap(rows, snippet)
    shelf_wait(at_fixture_paragraph, 55)
    print('PASS native body reached the matching paragraph, not a chapter heading or search snippet', flush=True)
    step('native search return, persistent chapter and nonzero offset')
    try:
        leave_paragraph()
    except ProbeError:
        print('CHECK verifying database progress even if return failed',flush=True)
        shelf_fixture('progress')
        print('PASS progress after foreground lost', flush=True)
        raise
    shelf_fixture('progress')
    print('PASS native progress near the match and no change to the other book', flush=True)

    step('open the saved position from the bookshelf after cold restart')
    sh('logcat', '-c')
    tap(start(), '阅读', True)
    seeded()
    rows = shelf_wait(lambda r, b: at_fixture_shelf(r, b) or at_fixture_paragraph(r, b), 55)
    if at_fixture_paragraph(rows, shelf_text(rows)):
        rows = leave_paragraph()
    if not shelf_find(rows, 'cloudelm', False):
        tab='bookshelf' if shelf_find(rows,'bookshelf') else '书架'
        shelf_tap(rows,tab)
        rows=shelf_wait(at_fixture_shelf)
    shelf_tap(rows, 'cloudelm', False)
    shelf_wait(at_fixture_paragraph, 55)
    print('PASS reopening from the original shelf resumed the matched paragraph', flush=True)
    step('reader back to original shelf and app hall')
    leave_paragraph()
    for _ in range(4):
        sh('input', 'keyevent', 'KEYCODE_BACK')
        time.sleep(.55)
        if foreground():
            break
    hall()
    isolated()
    print('PASS reader back to shelf, app hall and airplane mode still enabled', flush=True)


def open_profile_item(wanted):
    """Only use the requested visible control inside our offline profile."""
    for _ in range(6):
        check(foreground(), 'profile-not-active')
        rows=screen()
        if rows:
            match=next(((x,y) for label,x,y in rows if wanted in label and 80<y<1050),None)
            if match:
                check(foreground(),'profile-changed')
                sh('input','tap',*map(str,match))
                return
            sh('input','swipe','275','939','275','555','420')
        time.sleep(.5)
    raise ProbeError('missing-profile-item')


def station_profile(landing):
    step('offline transfer form and separate original bookshelf')
    isolated()
    tap(landing,'我的',True)
    open_profile_item('网盘与中转')
    rows=wait_for(lambda r: '网盘与中转' in compact(r) and '登录OpenList' in compact(r)
                  and locate(r,'登录'))
    check(not any(x in compact(rows) for x in ('需要在新版','请求超时','正在连接')), 'station-bridge')
    # Inspect only the signed-out form. Never submit credentials or choose files.
    check(foreground(),'station-not-in-host')
    sh('input','keyevent','KEYCODE_BACK')
    wait_for(lambda r: locate(r,'我的',True) and '登录OpenList' not in compact(r))
    open_profile_item('原书架')
    rows=wait_for(lambda r: locate(r,'大厅',True) and '我的书架' in compact(r) and '书源' in compact(r))
    step('reader tab while original shelf tab already selected')
    reader_tab(rows,from_old=True)
    native(True)
    back_to_host()
    rows=wait_for(lambda r: locate(r,'大厅',True))
    tap(rows,'大厅',True)
    isolated()
    print('PASS selected reader tab on prior shelf still opens Legado',flush=True)
    print('PASS My, OpenList signed-out controls, Android back, existing original shelf and hall',flush=True)
    return hall()


def gfx_frames(raw,pid):
    """Use the API 35 column names, not positions from older versions of HWUI."""
    active=section=False
    fields=[]
    frames=[]
    for line in raw.splitlines():
        line=line.strip()
        match=re.search(r'Graphics info for pid (\d+)\b',line)
        if match:
            active=match[1]==pid
            section=False
        if not active:
            continue
        if line=='---PROFILEDATA---':
            section=not section
            fields=[]
            continue
        if not section:continue
        items=line.rstrip(',').split(',')
        if 'IntendedVsync' in items and 'FrameCompleted' in items:
            fields=items
            continue
        if not fields or len(items)!=len(fields):continue
        try:
            row=dict(zip(fields,map(int,items)))
        except ValueError:
            continue
        start,end=row['IntendedVsync'],row['FrameCompleted']
        if row.get('Flags')==0 and 0<start<end<start+30_000_000_000:
            frames.append(row)
    return frames


def car_gfx(pid,required=True):
    check(re.fullmatch(r'[1-9]\d*',pid) and sh('pidof',APP+'.music',soft=True)==pid,'car-pid')
    # Query only the current disposable player. Package fallback is filtered
    # back to the exact process ID, excluding the host, reader and TV windows.
    for target in (pid,APP+'.music',APP):
        result=gfx_frames(sh('dumpsys','gfxinfo',target,'framestats',soft=True),pid)
        if result:return result
    if required:raise ProbeError('player-frame-stats-unavailable')
    return []


def report_gfx(tag,frames):
    def pct(values,p):
        return round(sorted(values)[(len(values)*p-1)//100]/1e6,2) if values else 'n/a'
    def elapsed(start,end):
        return [r[end]-r[start] for r in frames
                if 0<r.get(start,0)<=r.get(end,0)<=r['FrameCompleted']]
    total=elapsed('IntendedVsync','FrameCompleted')
    deadlines=[r for r in frames if r['IntendedVsync']<r.get('FrameDeadline',0)<r['IntendedVsync']+1_000_000_000]
    print('CHECK car HWUI ms',tag,'n',len(total),'p50',pct(total,50),'p95',pct(total,95),
          'max',pct(total,100),'missed',sum(r['FrameCompleted']>r['FrameDeadline'] for r in deadlines),
          'deadlines',len(deadlines),'input-phase-p95',pct(elapsed('HandleInputStart','AnimationStart'),95),
          'layout-p95',pct(elapsed('PerformTraversalsStart','DrawStart'),95),
          'draw-p95',pct(elapsed('DrawStart','SyncQueued'),95),flush=True)


def measure_car(probe,car,phase,prior_pid,cutoff):
    # No audio, no search terms and no taps on the player's catalogue.
    # Frame timings describe this translated AVD only, not touch-to-photon.
    isolated()
    pid=sh('pidof',APP+'.music')
    opening=[r for r in car_gfx(pid) if pid!=prior_pid or r['IntendedVsync']>cutoff]
    check(opening,'no-new-player-frames')
    report_gfx(phase,opening)
    active=probe['resumed']
    if not active(car):raise ProbeError('car-window-lost')
    areas=[]
    for n in probe['ui']():
        if n.get('package')!=APP or n.get('scrollable')!='true' or n.get('enabled')!='true':
            continue
        bounds=re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]',n.get('bounds',''))
        if not bounds:continue
        x,y,u,v=map(int,bounds.groups())
        left,top,right,bottom=max(x,220),max(y,95),min(u,1120),min(v,410)
        if right-left>=260 and bottom-top>=170:
            areas.append(((right-left)*(bottom-top),(left+right)//2,top+20,bottom-20))
    if not areas:
        print('CHECK car no visible offline scroll area',phase,flush=True)
        return
    _,x,top,bottom=max(areas)
    latest=max(r['IntendedVsync'] for r in opening)
    repetitions=3 if os.getenv('HANDOFF_TEST')=='true' else 1
    for a,b in ((bottom,top),(top,bottom))*repetitions:
        check(active(car) and sh('pidof',APP+'.music')==pid,'car-scroll-target')
        sh('input','swipe',str(x),str(a),str(x),str(b),'520')
        time.sleep(.4)
    check(active(car),'car-scroll-window')
    changed=[r for r in car_gfx(pid) if r['IntendedVsync']>latest]
    if changed:report_gfx(phase+'-scroll',changed)
    else:print('CHECK car offline panel did not redraw',phase,flush=True)
    isolated()


def car_window_snapshot(tag,probe,car,loading,nodes):
    # Restrict diagnostics to an offline test in the disposable AVD.
    # Do not emit accessibility trees, URLs, identifiers or arbitrary text.
    isolated()
    sample=[]
    chips=[]
    for n in nodes:
        bounds=n.get('bounds','')
        if not re.fullmatch(r'\[\d+,\d+\]\[\d+,\d+\]',bounds):continue
        cls=n.get('class','').split('.')[-1]
        if not re.fullmatch('[A-Za-z]{1,25}',cls):cls='View'
        flags=('C' if n.get('clickable')=='true' else '')+('S' if n.get('scrollable')=='true' else '')
        if len(sample)<24:sample.append(cls+flags+bounds)
        for key in ('text','content-desc'):
            label=n.get(key,'').strip()
            if re.fullmatch(r'[一-龥]{1,8}',label) and label not in chips and len(chips)<14:chips.append(label)
    print('CHECK car display',tag,'RN, loading, nodes, short menu',probe['resumed'](car),
          probe['resumed'](loading),len(nodes),chips,flush=True)
    for i in range(0,len(sample),6):
        print('CHECK car viewport',tag,*sample[i:i+6],flush=True)


def test_car(landing,reopen=False,warm=False,back_only=False):
    check(os.getenv('CONFIRM_OFFLINE_CAR')=='true','no-car-opt-in')
    step('original car UI from signed-in fixture profile, offline')
    import runpy
    probe=runpy.run_path(str(Path(__file__).resolve().parent/'music-probe/probe.py'))
    car=APP+'/com.netease.cloudmusic.activity.CloudMusicRNActivity'
    loading=APP+'/com.netease.cloudmusic.iot.app.Loading'
    active=probe['resumed']
    phase='warm-reentry' if warm else 'second-cold' if reopen else 'first-open'
    isolated()
    sh('logcat','-c')
    pid=sh('pidof', APP)
    opened=False
    def counts(stage):
        stack=[x for x in sh('dumpsys','activity','activities').splitlines() if re.search(r'Hist\s*#',x)]
        print('CHECK music activity counts',stage,len(stack),sum(MAIN in x for x in stack),sum(car in x for x in stack),flush=True)
    counts('before')
    try:
        tap(landing,'我的',True)
        previous=sh('pidof',APP+'.music',soft=True)
        cutoff=max((r['IntendedVsync'] for r in car_gfx(previous,False)),default=0) if previous else 0
        open_profile_item('网易云')
        accepted=False
        inspect_car=(os.getenv('MEDIA_CASE')=='car' and os.getenv('HANDOFF_TEST')=='true' and
                     os.getenv('RUNNER_ENVIRONMENT')=='github-hosted')
        consent=None
        previous_rect=None
        taps=0
        captured=False
        end=time.monotonic()+70
        while time.monotonic()<end:
            time.sleep(.8)
            if accepted and not sh('pidof',APP+'.music',soft=True):
                raise ProbeError('original-player-exited')
            if not (active(car) or active(loading)):
                continue
            tree=probe['ui']()
            if not tree:continue
            nodes=[n for n in tree if n.get('package')==APP]
            labels=' '.join(s for n in nodes for s in (n.get('text',''),n.get('content-desc','')))
            check(not any(n.get('package')=='com.android.permissioncontroller' for n in tree),'system-permission')
            if inspect_car and '隐私' in labels and '网易云' in labels:
                # Hosted, offline first-use consent only. Never press a
                # second dialog, a system prompt or a different button.
                check(not reopen,'privacy-on-reentry')
                buttons=[n for n in nodes if n.get('text','').strip() in ('同意','同意并继续','同意并使用','我同意','同意并进入','同意并开启')
                         and n.get('enabled')=='true' and n.get('clickable')=='true']
                check(len(buttons)==1,'privacy-screen')
                text=buttons[0].get('text','').strip()
                if consent is None:consent=(text,labels)
                check(consent==(text,labels),'changed-privacy-screen')
                bounds=buttons[0].get('bounds','')
                check(re.fullmatch(r'\[\d+,\d+\]\[\d+,\d+\]',bounds),'privacy-bounds')
                x,y,u,v=map(int,re.findall(r'\d+',bounds))
                w=sh('dumpsys','window','windows',soft=True)
                top=' '.join(line for line in w.splitlines() if 'mCurrentFocus' in line)
                print('CHECK car privacy LaunchDialog, foreground, bounds, taps',
                      'LaunchDialog' in w,APP in top,bounds,taps,flush=True)
                car_window_snapshot('pre-consent' if not taps else 'same-consent',probe,car,loading,nodes)
                # The sliding sheet can change its bounds between the first
                # accessibility event and dispatch. Require two equal reads.
                rect=(x,y,u,v)
                if rect!=previous_rect:
                    previous_rect=rect
                    continue
                check(taps<2,'same-privacy-unresponsive')
                left,right=max(8,x),min(532,u)
                top,bottom=max(16,y),min(1132,v)
                check(right-left>=24 and bottom-top>=20,'consent-not-visible')
                isolated()
                probe['offline']()
                check(active(loading) or active(car),'wrong-music-window')
                sh('input','tap',str((left+right)//2),str((top+bottom)//2))
                taps+=1
                accepted=True
                previous_rect=None
                time.sleep(3)
                continue
            if not inspect_car and not accepted and '隐私' in labels and '网易云' in labels:
                check(not reopen, 'privacy prompt appeared again')
                buttons=[n for n in nodes if n.get('text','').strip() in ('同意','同意并继续','同意并使用','我同意','同意并进入','同意并开启') and n.get('enabled')=='true']
                check(len(buttons)==1,'privacy-screen')
                isolated()
                probe['offline']()
                check(active(loading) or active(car),'wrong-music-window')
                x,y,u,v=map(int,re.findall(r'\d+',buttons[0].get('bounds','')))
                sh('input','tap',str((x+u)//2),str((y+v)//2))
                accepted=True
                print('PASS authorized single car privacy dialog in disposable emulator',flush=True)
                time.sleep(3)
                continue
            hits=sum(1 for t in ('首页','发现','推荐','我的','歌单','搜索','播客','电台','私人FM','每日推荐','排行榜','本地音乐','收藏') if t in labels)
            print('CHECK car controls',len(nodes),hits,flush=True)
            if inspect_car and (accepted or reopen) and not captured:
                car_window_snapshot('post-consent',probe,car,loading,nodes)
                print('CHECK car LaunchDialog after consent',
                      'LaunchDialog' in sh('dumpsys','window','windows',soft=True),flush=True)
                captured=True
            if active(car) and hits>=2 and len(nodes)>=5:
                time.sleep(4)
                check(active(car) and sh('pidof',APP+'.music',soft=True),'player-gone')
                check(accepted or reopen,'no-first-launch')
                if inspect_car and not reopen:
                    print('PASS portrait first-run consent reached original RN, taps',taps,flush=True)
                opened=True
                print('PASS original car RN home alive with navigation controls',flush=True)
                break
        check(opened,'native-car-unavailable')
        counts('during')
        measure_car(probe,car,phase,previous,cutoff)
        isolated()
        if not reopen or back_only:
            # First exercise Android back and an immediate second open in the
            # same host process, without relaunching the app or clearing data.
            for _ in range(3):
                if foreground():break
                check(active(APP+'/com.netease.cloudmusic.'),'unexpected-player-window')
                sh('input','keyevent','KEYCODE_BACK')
                time.sleep(1)
            check(foreground() and sh('pidof',APP)==pid,'music-back-to-host')
            rows=wait_for(lambda r:locate(r,'大厅',True))
            tap(rows,'大厅',True)
            print('PASS direct Android back from original car UI to live shell',flush=True)
            if back_only:return hall()
            rows=test_car(hall(),True,True)
            print('PASS in-session car reentry without repeated privacy prompt',flush=True)
            sh('am','force-stop',APP)
            isolated()
            rows=test_car(start(),True)
            print('PASS second cold start, original player navigation and no repeated consent',flush=True)
            return rows
        sh('input','keyevent','KEYCODE_HOME')
        time.sleep(2)
        check(not active(car),'background')
        check(sh('pidof',APP)==pid,'shell-restarted')
        for _ in range(3):
            # Resume the same task exactly like an Android launcher icon.
            sh('am','start','-W','-a','android.intent.action.MAIN','-c',
               'android.intent.category.LAUNCHER','-f','0x10200000','-n',MAIN)
            time.sleep(1)
            if foreground():break
            if active(car):
                sh('input','keyevent','KEYCODE_BACK')
                time.sleep(1)
                if foreground():break
        check(foreground(),'return-to-shell')
        check(APP not in sh('logcat','-b','crash','-d','-v','raw',soft=True),'car-crash')
        rows=wait_for(lambda r:locate(r,'大厅',True))
        tap(rows,'大厅',True)
        print('PASS back to original shell from music',flush=True)
        return hall()
    except ProbeError:
        trace=adb('logcat','-b','crash','-d','-v','raw',soft=True)
        print('CHECK crash class',re.findall(r'\b[A-Za-z0-9_.$]+(?:Exception|Error)\b',trace)[:12],flush=True)
        print('CHECK crash methods',re.findall(r'\bat ([A-Za-z0-9_.$<>]+)\(',trace)[:12],flush=True)
        print('CHECK affected thread',re.findall(r'\bname: ([a-zA-Z0-9_. -]+) +>>>|Fatal signal [0-9]+ [(]([A-Z]+)[)]',trace)[:4],flush=True)
        print('CHECK frames',re.findall(r'#[0-9]+ +pc +[0-9a-f]+ +[^\n ]*/(lib[A-Za-z0-9_.+-]+[.]so) *(?:\(([A-Za-z0-9_:$]+))?',trace)[:19],flush=True)
        probe['diagnostics']()
        raise


def main():
    guard()
    count, recommended = catalogue()
    step('synthetic offline profile')
    seed = sh('am', 'instrument', '-w', '-e', 'phase', 'seed',
              'cn.twoplay.updateprobe/.ProfileFixture', timeout=70)
    check('fixture=ok' in seed and 'INSTRUMENTATION_CODE: -1' in seed, 'profile-seed')
    sh('am', 'force-stop', APP)
    step('four tabs and inline room actions')
    allow_car=os.getenv('CONFIRM_OFFLINE_CAR')=='true'
    step('reader tab as first interaction on a fresh cold launch')
    sh('logcat','-c')
    reader_tab(start())
    native(False)
    seeded()
    back_to_host()
    landing=station_profile(hall())
    if allow_car:
        landing=test_car(landing)
    sh('logcat','-c')
    landing=hongguo(landing,False)
    landing=hongguo(landing,True)
    print('PASS Hongguo TV two launches, return to portrait hall, original app process alive',flush=True)
    isolated()
    step('native reader after media launches')
    reader_tab(landing)
    native(True)
    back_to_host()
    hall()
    step('seed two synthetic books with six chapters in the cold AVD')
    shelf_fixture('seed')
    step('open native from the cold seeded hall')
    sh('am','force-stop',APP)
    sh('logcat','-c')
    reader_tab(start())
    native(True)
    seeded()
    isolated()
    print('PASS cold seeded launch, without reinstall or network',flush=True)
    search_fixture_books()
    if allow_car:
        step('private automotive service on offline emulator')
        shelf_fixture('media')
        print('PASS private media service, browser root and session token without account or playback',flush=True)
    print('PASS offline single APK Hongguo TV and Legado regression',flush=True)

if __name__=='__main__':
    try:main()
    except Exception as e:
        reason=str(e) if isinstance(e,ProbeError) else type(e).__name__
        if stage.startswith('Hongguo') and not isinstance(e,subprocess.TimeoutExpired):
            try:hg_diagnostics()
            except Exception:pass
        raise SystemExit('FAIL '+stage+' / '+reason) from None
