"""API 35 hosted AVD, offline only. Output is restricted to fixed stage names."""
import contextlib
import os
from pathlib import Path
import re
import runpy
import sys
import time

log=sys.stdout
r=runpy.run_path(str(Path(__file__).resolve().with_name('reader-check.py')))
APP=r['APP']
sh,adb,check,isolated=r['sh'],r['adb'],r['check'],r['isolated']
tap,wait_for,locate=r['tap'],r['wait_for'],r['locate']
shelf_wait,shelf_tap=r['shelf_wait'],r['shelf_tap']
stage='runner'
probes=('guard','identity','manifest','database','initial','custom','deleted','edited','unchanged',
        'manual','collision','appended','batches','bookseed','books','offset')
aliases=('熊猫竹团','竹林里的团团','团团的竹筏','春笋小团','听雨的竹团')


def note(label):
    global stage
    stage=label
    print('CHECK',label,file=log,flush=True)


def passed(label):
    print('PASS',label,file=log,flush=True)


def guard(code):
    env={'RUNNER_ENVIRONMENT':'github-hosted','GITHUB_ACTIONS':'true','ANDROID_SERIAL':'emulator-5554',
         'GITHUB_REPOSITORY':'Morandi-official/Zhichi','GITHUB_REPOSITORY_ID':'1505056345',
         'GITHUB_REF':'refs/heads/main','GITHUB_EVENT_NAME':'workflow_dispatch','GITHUB_ACTOR_ID':'204281968',
         'GITHUB_ACTOR':'Morandi-official','GITHUB_TRIGGERING_ACTOR':'Morandi-official',
         'CONFIRM_OFFLINE_UPGRADE':'true'}
    check(all(os.getenv(k)==v for k,v in env.items()) and r['SERIAL']==env['ANDROID_SERIAL'],'hosted-only')
    check(Path.cwd()==Path(os.environ['RUNNER_TEMP']) and APP=='cn.twoplay.arcade.unity','scratch-only')
    check(os.environ['UPGRADE_VERSION'] in ('160','161') and code in ('159',os.environ['UPGRADE_VERSION']),'pin')
    check(sh('getprop','ro.kernel.qemu')=='1' or sh('getprop','ro.boot.qemu')=='1','emulator-only')
    check(sh('getprop','ro.build.version.sdk')=='35' and 'Physical size: 540x1200' in sh('wm','size'),'wrong-screen')
    name='1.8.4-ci.159' if code=='159' else os.environ['UPGRADE_NAME']
    pkg=sh('dumpsys','package',APP)
    check('versionCode='+code+' ' in pkg and 'versionName='+name in pkg.split(),'wrong-package')
    uid=re.search(r'(?:appId|userId)=(\d+)',pkg)
    check(uid is not None,'no-uid')
    isolated()
    return uid[1]


def stop():
    sh('am','force-stop',APP)
    for _ in range(15):
        if not sh('pidof',APP+':reader',soft=True) and not sh('pidof',APP,soft=True):
            return
        time.sleep(.2)
    raise r['ProbeError']('busy')


def probe(phase):
    check(phase in ('seed','seed159','checkpoint159','before','after','repeat'),'phase')
    guard('159' if phase in ('seed','seed159','checkpoint159') else os.environ['UPGRADE_VERSION'])
    stop()
    profile=phase=='seed'
    target='cn.twoplay.updateprobe/.ProfileFixture' if profile else 'cn.twoplay.shelfprobe/.ShelfFixture'
    result=sh('am','instrument','-w','-e','phase',phase,target,timeout=75)
    if not profile:
        for marker in probes:
            if 'shelfcheck='+marker in result:
                note('instrumentation '+marker)
                raise r['ProbeError']('fixture')
    check(('fixture=ok' if profile else 'shelfcheck=ok') in result and 'INSTRUMENTATION_CODE: -1' in result,
          'probe-failed')
    stop()
    isolated()


def profile(alias=None):
    tap(r['start'](),'我的',True)
    wait_for(lambda rows: '等级' in r['compact'](rows))
    if alias is None:
        note('edit avatar and nickname in the previous client')
        r['open_profile_item']('等级')
        rows=wait_for(lambda a: locate(a,'熊猫竹团') and locate(a,'换个昵称'))
        tap(rows,'熊猫竹团')
        rows=wait_for(lambda a: locate(a,'换个昵称') and locate(a,'保存'))
        tap(rows,'换个昵称')
        tap(wait_for(lambda a: locate(a,'保存')),'保存')
        time.sleep(2)
    def matches(a):
        text=r['compact'](a)
        return '等级' in text and '换个昵称' not in text and any(s in text for s in aliases)
    rows=wait_for(matches)
    actual=next(s for s in aliases if s in r['compact'](rows))
    check(alias is None or alias==actual,'alias-changed')
    tap(rows,'大厅',True)
    return actual,r['hall']()


def reader(landing,initial=False,first_books=False):
    isolated()
    sh('logcat','-c')
    tap(landing,'阅读',True)
    if initial or first_books:
        r['native'](first_books)
        r['seeded']()
        if initial:
            return
        return shelf_wait(r['at_fixture_shelf'],60)
    rows=shelf_wait(lambda a,b: r['at_fixture_shelf'](a,b) or r['at_fixture_paragraph'](a,b),75)
    r['seeded']()
    return rows


def search(rows):
    query=r['QUERY']
    r['shelf_query'](r['shelf_open'](rows),query)
    rows=shelf_wait(lambda a,b: '已搜2本·6章·2处' in b and
                    all(x in b for x in ('cloudelm','dunerose','amberdock','silverpier')) and
                    any('mooncord' in s and query in s for s,_,_ in a))
    snippet=next(s for s,_,_ in rows if 'mooncord' in s and query in s)
    shelf_tap(rows,snippet)
    shelf_wait(r['at_fixture_paragraph'],55)
    r['leave_paragraph']()


def reopen(rows):
    if r['at_fixture_paragraph'](rows,r['shelf_text'](rows)):
        rows=r['leave_paragraph']()
    if not r['shelf_find'](rows,'cloudelm',False):
        shelf_tap(rows,'bookshelf' if r['shelf_find'](rows,'bookshelf') else '书架')
        rows=shelf_wait(r['at_fixture_shelf'])
    shelf_tap(rows,'cloudelm',False)
    shelf_wait(r['at_fixture_paragraph'],55)
    r['leave_paragraph']()


def main():
    code=os.environ['UPGRADE_VERSION']
    note('previous build and disposable offline profile')
    uid=guard('159')
    probe('seed')
    alias,landing=profile()
    note('first native reader launch in previous build')
    reader(landing,initial=True)
    note('verify 39 enabled rules and simulate user edits on a stopped reader')
    probe('seed159')
    passed('edited profile, 39 native presets, one deletion, one edit, two user imports and two cached books')
    note('previous build search and third chapter page')
    search(reader(r['start'](),first_books=True))
    probe('checkpoint159')
    passed('previous client saved the matched paragraph and left the other book untouched')
    note('in-place update without clearing storage')
    check('Success' in adb('install','--no-streaming','-r','smoke.apk',timeout=180),'install')
    check(guard(code)==uid,'uid-changed')
    probe('before')
    passed('same UID, identity, avatar, nickname, source customizations and exact position before reader migration')
    note('profile and first reader entry after update')
    _,landing=profile(alias)
    reader(landing)
    probe('after')
    passed('exact position and source choices retained, eight appended, existing user rule wins on URL collision')
    note('second cold start and reopening the book without searching')
    _,landing=profile(alias)
    reopen(reader(landing))
    probe('repeat')
    check(guard(code)==uid,'uid-changed')
    passed('matched paragraph reopened from shelf, untouched book, profile and sources intact, no duplicate import')
    passed('offline in-place reader upgrade complete')


if __name__=='__main__':
    # No command output, traces, source identifiers, names or UI text in CI.
    with open(os.devnull,'w') as sink,contextlib.redirect_stdout(sink),contextlib.redirect_stderr(sink):
        try:
            main()
        except BaseException:
            print('FAIL',stage,file=log,flush=True)
            raise SystemExit(1) from None
