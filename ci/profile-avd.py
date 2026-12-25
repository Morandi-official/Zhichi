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

uid=version(98)
a=open_editor()
assert a
print('Android 15, original profile opened',flush=True)
press('换个昵称')
b=locate('editor').get('text','').strip()
assert b and a!=b and len(b)<=10
press('保存')
locate('profile')
time.sleep(2)
restart()
assert open_editor()==b
print('Edited nickname retained on old application restart',flush=True)
restart()
assert 'Success' in adb('install','--no-streaming','-r','updated.apk')
assert uid==version(100)
assert open_editor()==b
print('In-place update retained application UID and edited nickname',flush=True)
restart()
assert open_editor()==b
print('Edited nickname retained across process recreation after update',flush=True)
