"""Test only an isolated hosted Android emulator. Never log screen text or a player name."""
import os,subprocess,time,re,secrets,xml.etree.ElementTree as ET
from pathlib import Path

pkg='cn.twoplay.arcade.unity'
if os.getenv('RUNNER_ENVIRONMENT')!='github-hosted' or os.getenv('ANDROID_SERIAL')!='emulator-5554':
    raise SystemExit('Hosted AVD required')

def adb(*args):
    return subprocess.check_output(['adb','-s','emulator-5554',*args],timeout=60,stderr=subprocess.DEVNULL).decode('utf-8','replace')
def sh(*args):return adb('shell',*args)
assert sh('getprop','ro.kernel.qemu').strip()=='1' or sh('getprop','ro.boot.qemu').strip()=='1'

def screen():
    path='/data/local/tmp/qa-'+secrets.token_hex(8)+'.xml'
    try:
        sh('uiautomator','dump',path)
        data=adb('exec-out','cat',path)
        if '<hierarchy' not in data or '</hierarchy>' not in data:return []
        tree=ET.fromstring(data[data.index('<hierarchy'):data.rindex('</hierarchy>')+12])
        if tree.find(".//node[@package='android'][@text='Viewing full screen']") is not None:
            tutorial=tree.find(".//node[@package='android'][@text='Got it'][@resource-id='android:id/ok'][@enabled='true']")
            if tutorial is not None:
                tap_node(tutorial)
                return []
        return [e for e in tree.iter('node') if e.get('package')==pkg and e.get('enabled')=='true']
    except (ET.ParseError,subprocess.SubprocessError):return []

def label(e):return (e.get('text','')+' '+e.get('content-desc','')).strip()
def locate(which):
    for _ in range(8):
        nodes=screen()
        for e in nodes:
            text=label(e)
            if which=='editor' and e.get('class','').endswith('.EditText'):return e
            if which=='profile' and '等级' in text and '星光' in text:return e
            if which=='profile' and '等级' in text:return e
            if which in [e.get('text','').strip(),e.get('content-desc','').strip()]:return e
        time.sleep(1)
    raise SystemExit('Missing QA control '+which)
def press(which):
    tap_node(locate(which))

def tap_node(node):
    x,y,a,b=map(int,re.findall(r'\d+',node.get('bounds')))
    assert 0<=x<a<=540 and 0<=y<b<=1200
    sh('input','tap',str((x+a)//2),str((y+b)//2))
    time.sleep(.8)

def open_editor():
    sh('wm','dismiss-keyguard')
    sh('am','start','-W','-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER',
       '-f','0x10200000','-n',pkg+'/cn.twoplay.arcade.MainActivity')
    time.sleep(4)
    press('我的')
    press('profile')
    return locate('editor').get('text','').strip()
def version(n):
    data=sh('dumpsys','package',pkg)
    assert ('versionCode='+str(n)+' ') in data
    return re.search(r'(?:appId|userId)=(\d+)',data)[1]
def restart():
    sh('am','force-stop',pkg)
    time.sleep(1)

import importlib.util
spec=importlib.util.spec_from_file_location('probe',Path(__file__).with_name('sand-probe.py'))
p=importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)
p.SAFE=True
p.WIDTH,p.HEIGHT=w,h=tuple(map(int,re.findall(r'(\d+)x(\d+)',sh('wm','size'))[-1]))
assert (w,h)==(540,1200) and p.OPENING==5200 and p.AFTER_WIN==5300
assert p.SERIAL=='emulator-5554' and p.PKG==pkg
k=min(w/750,h/1334)
cx,cy=w/2,h/2
stage=p.stage

def check(ok,reason):
    if not ok:raise RuntimeError(reason)

def fixture(phase):
    restart()
    result=sh('am','instrument','-w','-e','phase',phase,'cn.twoplay.updateprobe/.ProfileFixture')
    check('fixture=ok' in result and 'INSTRUMENTATION_CODE: -1' in result,'fixture-'+phase+':'+str(re.findall(r'fixture=([a-z-]+)',result)))
    restart()
    print('AVD profile, local storage and synthetic slot '+phase+' passed',flush=True)

def unlock(pid):
    level=2
    def see(name,delay):
        raw=p.snap(name,pid,delay)
        check(raw,name+'-surface')
        return raw
    def action(name,x,y,delay=2.5):
        x,y=round(cx+x*k),round(y*k)
        check(0<x<w and 0<y<h and p.owner('before-'+name,pid),name+'-target')
        p.tap((x,y))
        stage('touch-'+name)
        return see(name,delay)
    def scene(raw):
        return p._Lesson(*p._lesson_pixels(raw))
    album=action('album',-w/(3*k),h/k-82,5)
    check(not p.full_home(album),'album')
    current=action('ticket',261,182)
    page=(level-1)//25
    span=min(w/k-32,938)
    row=min((h/k-493)/5,span/5+64)
    tile=(level-1)%25
    target=action('chosen',(tile%5-2)*span/5,cy/k+(tile//5-2)*row-5)
    check(target!=current,'choice')
    # Confirm on the voucher sheet. Never spend from a shop or another card.
    m=scene(target)
    def area(x,y,fun):
        return sum(fun(*m.rgb(round(cx+(x+i)*k),round(cy+(y+j)*k))) for i in range(-85,86,5) for j in range(-33,34,4))
    check(area(145,243,lambda r,g,b:g>125 and g-r>24 and g-b>48)>125,'confirm')
    replay=action('unlock',145,cy/k+243,5)
    for i in range(4):
        if p.full_home(replay):break
        replay=see('recheck-home-%d'%i,3)
    check(p.full_home(replay),'return-home')

    return replay

def wallet(raw,pid,stage_id,level,total):
    matches=0
    for i in range(8):
        if i:raw=p.snap(stage_id+'-'+str(i),pid,.85)
        if not raw or not p.full_home(raw):continue
        m=p._Lesson(*p._lesson_pixels(raw))
        if m.home_level()==level and m.wallet()==total:
            matches+=1
            if matches==2:
                print('AVD',stage_id,'native level',level,'coins',total,'confirmed twice',flush=True)
                return raw
        else:matches=0
    raise RuntimeError(stage_id+' native progress or wallet not confirmed')

def sand(n):
    restart()
    p.OUT=Path(os.getenv('RUNNER_TEMP'))/'evidence'/('round-%d'%n)
    p.OUT.mkdir()
    p.adb('shell','input','keyevent','KEYCODE_WAKEUP')
    p.adb('shell','wm','dismiss-keyguard')
    p.launcher()
    time.sleep(4)
    host=p.adb('shell','pidof',pkg).strip()
    check(re.fullmatch(rb'[0-9]+',host),'host')
    pid,home=p.full_enter(n)
    if n==1:
        wallet(home,pid,'initial',1,p.OPENING)
        home=unlock(pid)
    home=wallet(home,pid,'round-%d'%n,2,p.AFTER_WIN)
    (p.OUT/'visual-home.png').write_bytes(home)
    check(p.leave(pid,host),'exit-native')
    time.sleep(2)
    restart()

prior=int(os.environ['ZHICHI_UPGRADE_FROM'])
assert prior in (130,141)
uid=version(prior)
fixture('seed')
sand(1) # On a blank AVD, spend the real grant via the album, verify level 2 and 5,300.
a=open_editor()
assert a=='莓果猫米露'
press('换个昵称')
b=locate('editor').get('text','').strip()
assert b and a!=b and len(b)<=10
press('保存')
locate('profile')
time.sleep(2)
restart()
assert open_editor()==b
sand(2) # Confirm the previous app persisted the changed state before applying the update.
fixture('verify')
print(f'AVD prepared and restarted ci.{prior}',flush=True)
assert 'Success' in adb('install','--no-streaming','-r','updated.apk')
assert uid==version(142)
assert open_editor()==b
fixture('verify')
fixture('day-live')
print('PASS Android 15 live Day tab, real TLS, WebSocket and feed list with a disposable profile',flush=True)
# Offline scratch AVD only. Simulate an already delivered five-pass cache for this owner.
sh('cmd','connectivity','airplane-mode','enable')
fixture('wrong-replica')
assert open_editor()==b
fixture('verify')
print('PASS Android 15 restored saved owner after a conflicting synthetic replica',flush=True)
fixture('cache-five')
fixture('verify-five')
sand(3)
assert open_editor()==b
fixture('verify-five')
print('PASS owner-bound mock cache, overlay 1 to 6 and next serial unchanged for the prior spend',flush=True)
print('PASS Android 15 package replacement retained UID, edited nickname, identity, avatar, Blade marker, favorites, volumes, native Sand progression and coins',flush=True)
# Disposable AVD only. The test never binds a partner or publishes an entry.
sh('pm','grant',pkg,'android.permission.POST_NOTIFICATIONS')
fixture('day-alarm')
fixture('day-write')
fixture('day-reopen')
print('PASS Android 15 WebView Day POST and URL isolation',flush=True)
fixture('verify-five')
print('PASS Android 15 offline Day tab, mood draft, calendar, reminders, cold restart and retained identity',flush=True)

print('PASS Day widget, real RemoteViews, two-owner updates, mood shortcut, pagination and notification lifecycle',flush=True)

print(f'PASS Android 15 upgrade ci.{prior} to ci.142',flush=True)
