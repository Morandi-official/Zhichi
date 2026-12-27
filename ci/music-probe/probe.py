"""Offline launcher and consent check on a clean emulator."""
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

APP = 'cn.twoplay.arcade.unity'
ENTRY = APP + '/cn.twoplay.arcade.MusicProbe'
MAIN = APP + '/com.netease.cloudmusic.home.MainActivity'
SERIAL = 'emulator-5554'
XML = '/data/local/tmp/music-lab-only.xml'
STAGES = ('requested', 'factory', 'module-loaded', 'application', 'attached',
          'resources', 'precreated', 'created', 'resumed')


def require(ok, label):
    if not ok:
        raise SystemExit('BLOCKED ' + label)


def adb(*args, optional=False, seconds=15):
    result = subprocess.run(['adb', '-s', SERIAL, *args], stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=seconds)
    require(optional or result.returncode == 0, 'adb ' + args[0])
    return result.stdout.decode('utf-8', 'replace').strip()


def sh(*args, **kwargs):
    return adb('shell', *args, **kwargs)


def offline():
    require(sh('settings','get','global','airplane_mode_on') == '1', 'not in airplane mode')
    for family in ('-4','-6'):
        routes = sh('ip',family,'route','show','table','all')
        require(not re.search(r'^default .*dev (wlan|rmnet|eth)', routes, re.M), 'routable device')


def ui():
    # Never print screen contents, screenshots, or arbitrary log lines.
    if XML not in sh('uiautomator','dump',XML,optional=True):
        return []
    try:
        return list(ET.fromstring(adb('exec-out','cat',XML,optional=True)).iter('node'))
    except ET.ParseError:
        return []


def resumed(component):
    return any(component in line and 'resumedactivity' in line.lower()
               for line in sh('dumpsys','activity','activities').splitlines())


def phases():
    logs = adb('logcat','-d','-v','tag','MusicProbe:I','*:S',optional=True)
    return [p for p in STAGES if re.search(r'MusicProbe\s*:\s*'+re.escape(p)+r'\s*$', logs, re.M)]


def diagnostics():
    print('MusicProbe stages:', ','.join(phases()) or 'none', flush=True)
    frames=adb('logcat','-d','-v','raw','MusicProbe:I','*:S',optional=True)
    for f in list(dict.fromkeys(re.findall(r'UI-stall ([a-zA-Z0-9_$.:< >]+)',frames)))[:4]:
        print('CHECK stall frames',f,flush=True)
    # Only exception class names, known conditions, and code frame *identifiers*.
    logs = adb('logcat','-b','crash','-d','-v','raw',optional=True)
    hist=sh('dumpsys','activity','exit-info',APP,optional=True)
    print('MusicProbe exits:',re.findall(r'reason=(\d+\s*\([A-Z_ ]+\))',hist)[:5],flush=True)
    records=adb('logcat','-d','-v','raw',optional=True)
    print('MusicProbe observed activities:', list(dict.fromkeys(re.findall(r'com[.]netease[.]cloudmusic[.][a-zA-Z0-9_.$]+Activity',records)))[:9],flush=True)
    print('MusicProbe hints:',list(dict.fromkeys(re.findall(r'android[.]permission[.][A-Z_]+|com[.]netease[.]cloudmusic[.][a-zA-Z0-9_.$]+Service|UnsatisfiedLinkError|dlopen failed|SecurityException|NoClassDefFoundError|ActivityNotFoundException|Fatal signal|SIGSEGV|FATAL EXCEPTION|Permission Denial|signature mismatch',records)))[:24],flush=True)
    logs+='\n'+'\n'.join(line for line in records.splitlines() if 'com.netease' in line or 'Exception' in line or 'dlopen failed' in line or 'Caused by' in line)

    names = re.findall(r'\b([a-zA-Z0-9_.$]+(?:Error|Exception))\b', logs)
    print('CHECK native methods',list(dict.fromkeys(re.findall(r'No implementation found for [\w.$/]+ ([a-zA-Z0-9_.$]+)',logs)))[:5],flush=True)
    print('MusicProbe crash classes:', ','.join(dict.fromkeys(names))[:400] or 'native', flush=True)
    frames = re.findall(r'\bat ((?:com\.netease\.|com\.tencent\.|org\.xjy\.|androidx\.|cn\.twoplay\.)[\w.$<>]+)\(',logs)
    print('MusicProbe crash frames:', ','.join(dict.fromkeys(frames))[:600] or 'none', flush=True)
    for token in ('RECEIVER_EXPORTED','RECEIVER_NOT_EXPORTED','Resources$NotFoundException',
                  'Permission Denial','Unable to get provider','Unable to create application',
                  'Unable to start activity','not exported','dlopen failed','Fatal signal',
                  'signature verification','certificate mismatch','No implementation found'):
        if token in logs:
            print('MusicProbe condition:', token, flush=True)
    for name in sorted(set(re.findall(r'\blib[A-Za-z0-9_+.-]{1,64}\.so\b',logs)))[:8]:
        print('MusicProbe library:', name, flush=True)


def exercise():
    adb('logcat','-c')
    require('Error:' not in sh('am','start','-W','-n',ENTRY), 'launcher unavailable')
    for _ in range(5):
        buttons = [n for n in ui() if n.get('package') == APP and
                   n.get('text') == 'Open offline car UI' and n.get('clickable') == 'true']
        if len(buttons) == 1 and resumed(ENTRY):
            break
        time.sleep(.6)
    else:
        require(False, 'offline launcher button not visible')
    x,y,r,b = map(int,re.findall(r'\d+',buttons[0].get('bounds','')))
    offline()
    require(resumed(ENTRY), 'unexpected foreground activity')
    sh('input','tap',str((x+r)//2),str((y+b)//2))
    print('PASS opened launcher button',flush=True)
    start = time.monotonic()
    accepted=False
    prev = ()
    while time.monotonic() - start < 45:
        time.sleep(1)
        current = tuple(phases())
        if current != prev:
            print('MusicProbe observed:', ','.join(current), flush=True)
            prev = current
        if 'resumed' not in current or not ((resumed(MAIN) or resumed(APP+'/com.netease.cloudmusic.activity.CloudMusicRNActivity')) or resumed(APP+'/com.netease.cloudmusic.iot.app.Loading')):
            if time.monotonic()-start > 8 and not sh('pidof',APP+'.music',optional=True):
                require(False, 'module process exited')
            continue
        tree = ui()
        if not tree:
            continue
        nodes = [n for n in tree if n.get('package') == APP]
        labels = ' '.join(s for n in nodes for s in (n.get('text',''),n.get('content-desc','')))
        if any(t in labels.lower() for t in ('隐私','同意并继续','服务协议','隐私权','privacy',
                                             'terms of service','同意并使用')):
            print('PASS original activity resumed, consent wall present',flush=True)
            require(not accepted and '隐私' in labels and '网易云' in labels, 'ambiguous or second privacy prompt')
            # The operator explicitly authorized a single press in the offline, disposable test AVD.
            ok=[n for n in nodes if n.get('text','').strip() in ('同意','同意并继续','同意并使用','我同意','同意并进入','同意并开启') and n.get('enabled')=='true']
            if len(ok)!=1:
                print('CHECK consent button count',len(ok),flush=True)
                require(False,'specific button unavailable')
            require(not any(n.get('package') == 'com.android.permissioncontroller' for n in tree),'system permission prompt')
            offline()
            require(resumed(APP+'/com.netease.cloudmusic.iot.app.Loading') or (resumed(MAIN) or resumed(APP+'/com.netease.cloudmusic.activity.CloudMusicRNActivity')),'unexpected foreground')
            x,y,r,b=map(int,re.findall(r'\d+',ok[0].get('bounds','')))
            sh('input','tap',str((x+r)//2),str((y+b)//2))
            accepted=True
            print('PASS authorized offline privacy button pressed once',flush=True)
            time.sleep(3)
            continue
        if any(t in labels for t in ('签名不一致','环境异常','安全验证','校验失败','请下载官方','授权失败')):
            require(False, 'security or licensing notice')
        if any(t in labels for t in ('扫码登录','立即登录','登录后使用','登录后才能')):
            require(False, 'sign-in prompt')
        if any(n.get('package') == 'com.android.permissioncontroller' for n in tree):
            require(False,'permission prompt')
        if not nodes:
            denied=('isn’t responding',"isn't responding",'not responding','keeps stopping','close app','permission','not optimized','wait','update','screen','display','notifications','access','restart','stopped','allow','错误','无响应','等待','退出')
            hints=' '.join(n.get('text','').lower() for n in tree)
            print('CHECK other window',len(tree),[w for w in denied if w in hints],flush=True)
            if 'keeps stopping' in hints or 'not responding' in hints or "isn't responding" in hints:
                require(False,'stalled or crashed')
        nav = ('首页','发现','推荐','我的','歌单','搜索','播客','电台','私人FM','每日推荐','排行榜','本地音乐','收藏')
        hits = [word for word in nav if word in labels]
        print('MusicProbe original nodes:',len(nodes),'known nav:',','.join(hits) or 'none',flush=True)
        if len(hits) >= 2 and len(nodes) >= 5:
            offline()
            time.sleep(3)
            require((resumed(MAIN) or resumed(APP+'/com.netease.cloudmusic.activity.CloudMusicRNActivity')) and bool(sh('pidof',APP+'.music',optional=True)), 'main did not persist')
            require(current == STAGES, 'incomplete lifecycle')
            require(APP not in adb('logcat','-b','crash','-d','-v','raw',optional=True),'crash during launch')
            print('PASS original car MainActivity stable, offline home controls visible',flush=True)
            return
    require(False,'main UI not verified in offline conditions')


def main():
    guards = dict(GITHUB_ACTIONS='true',RUNNER_ENVIRONMENT='github-hosted',
                  GITHUB_REPOSITORY='Morandi-official/Zhichi',GITHUB_REPOSITORY_ID='1505056345',
                  GITHUB_ACTOR='Morandi-official',GITHUB_TRIGGERING_ACTOR='Morandi-official',
                  GITHUB_ACTOR_ID='204281968',GITHUB_REF='refs/heads/main',
                  GITHUB_EVENT_NAME='workflow_dispatch',ANDROID_SERIAL=SERIAL)
    require(all(os.environ.get(k)==v for k,v in guards.items()),'CI guard')
    apk = Path(os.environ['RUNNER_TEMP'])/'music-test'/'probe.apk'
    require(sys.argv[1:]==[str(apk)] and apk.is_file() and not apk.is_symlink(),'test artifact')
    require('1' in [sh('getprop',key) for key in ('ro.kernel.qemu','ro.boot.qemu')],'not an emulator')
    require(sh('getprop','ro.build.version.sdk') == '35','unexpected Android version')
    require('arm64-v8a' in sh('getprop','ro.product.cpu.abilist').split(','),'no ARM64 support')
    installed = sh('pm','list','packages','-u').splitlines()
    require(not any('package:'+pkg in installed for pkg in (APP,'com.netease.cloudmusic.iot')),
            'not a clean AVD')
    offline()
    result = adb('install','--no-streaming',str(apk),optional=True,seconds=45)
    status = re.search(r'\bINSTALL_[A-Z_]+\b', result)
    require('Success' in result, status.group(0) if status else 'install')
    try:
        offline()
        exercise()
    finally:
        offline()
        diagnostics()
        sh('am','force-stop',APP,optional=True)
        sh('rm','-f',XML,optional=True)


if __name__ == '__main__':
    try:
        main()
    except subprocess.TimeoutExpired:
        raise SystemExit('BLOCKED device command timed out')
