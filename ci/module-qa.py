"""Isolated Android 15 smoke checks. Use only the host-owned emulator,
its temporary enrollment and TLS loopback. Never export captures, device
identifiers, accessibility dumps, media or complete request bodies.
"""
import os
from pathlib import Path
import re
import runpy
import time

ci=Path(__file__).resolve().parent
probe=runpy.run_path(str(ci/'music-probe/probe.py')) if (ci/'music-probe/probe.py').exists() else None


def compact(value):
    return ''.join(value.split())


def controls(nodes,pkg):
    # Use actual bounds instead of assuming UIAutomator returned only visible
    # labels. Both a full-size surface and some usable controls must survive.
    for node in nodes:
        if node.get('package')!=pkg or node.get('enabled')!='true':continue
        b=re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]',node.get('bounds',''))
        if not b:continue
        x,y,u,v=map(int,b.groups())
        if x>=u or y>=v:continue
        title=compact((node.get('text') or '')+(node.get('content-desc') or ''))
        yield node,title,(x,y,u,v)


def layout(nodes,app,module,turn):
    w,h=(1200,540) if turn else (540,1200)
    covers=False
    usable=0
    marked=False
    labels=[]
    for item,title,(x,y,u,v) in controls(nodes,app):
        if u>w or v>h:continue
        if (u-x)>=w*.88 and (v-y)>=h*.75:covers=True
        if x+8>u or y+8>v:continue
        if title or item.get('scrollable')=='true' or item.get('clickable')=='true':
            usable+=1
        if module=='tree' and any(tag in title for tag in (
            '返回智齿','圣诞来信','装点照片','点亮圣诞树','MerryChristmas','轻触绽放','隐藏界面')):
            marked=True
        if title:labels.append(title)
    disclosure=any('隐私' in x or '用户协议' in x for x in labels)
    if module!='tree':marked=bool(labels)
    return covers,usable,marked,disclosure


def panel(reader,module,turn,pid):
    app=reader['APP']
    target=reader['MAIN'] if module=='tree' else app+'/com.chinasoul.'+module+'.'
    until=time.monotonic()+38
    previous=None
    # Wait for a settled UI in the new configuration and a resumed activity.
    while time.monotonic()<until:
        time.sleep(.8)
        reader['check'](reader['sh']('pidof',app,soft=True)==pid,'host-restarted')
        if not probe['resumed'](target):continue
        nodes=probe['ui']()
        covers,n,marked,notice=layout(nodes,app,module,turn)
        state=(covers,n,marked,notice)
        if previous!=state:
            print('CHECK',module,'rotation',turn,'bounds,controls,labels,notice',*state,flush=True)
            previous=state
        if covers and n>=2 and marked and probe['resumed'](target):
            return notice
    raise reader['ProbeError']('layout-not-ready' if previous else 'module-not-open')


def orientation(reader,module,entry):
    reader['isolated']()
    check,sh=reader['check'],reader['sh']
    app=reader['APP']
    sh('am','force-stop',app)
    sh('wm','user-rotation','lock','0')
    rows=reader['start']()
    pid=sh('pidof',app)
    check(pid.isdigit(),'no-host')
    choice=next((k for k,x,y in rows if any(tag in compact(k) for tag in entry) and 45<y<1050),None)
    check(choice,'module-button')
    reader['tap'](rows,choice)
    first=panel(reader,module,0,pid)
    try:
        sh('wm','user-rotation','lock','1')
        second=panel(reader,module,1,pid)
    finally:
        sh('wm','user-rotation','lock','0')
    last=panel(reader,module,0,pid)
    # These third-party start pages may legitimately require first-use
    # confirmation. Exercise the visible surface but never accept a prompt.
    if first or second or last:
        print('CHECK',module,'initial notice only, no agreement submitted',flush=True)
    if module=='tree':
        sh('input','keyevent','KEYCODE_BACK')
        reader['hall']()
        check(pid==sh('pidof',app),'tree-return-restart')
    check(app not in reader['adb']('logcat','-b','crash','-d','-v','raw',soft=True),'android-crash')
    reader['isolated']()
    print('PASS',module,'phone portrait to landscape to portrait in the original process',flush=True)


def switch(reader,rows,expected):
    reader['isolated']()
    reader['tap'](rows,'我的',True)
    reader['open_profile_item']('偏好设置')
    sh,check,app=reader['sh'],reader['check'],reader['APP']
    for _ in range(7):
        check(reader['foreground'](),'not-profile')
        nodes=probe['ui']()
        labels=list(controls(nodes,app))
        if not any('偏好设置' in title or '背景音乐' in title or '游戏清晰度' in title
                   or '记录性能日志' in title for _,title,_ in labels):
            time.sleep(.5)
            continue
        for node,title,(x,y,u,v) in labels:
            if '记录性能日志' not in title or not (0<=x<u<=540 and 100<y<v<1120 and v-y>=14):continue
            if node.get('checkable')=='true':
                check((node.get('checked')=='true')!=expected,'wrong-switch-initial')
            check(reader['foreground'](),'settings-not-front')
            sh('input','tap',str((x+u)//2),str((y+v)//2))
            time.sleep(1)
            after=list(controls(probe['ui'](),app))
            states=[item.get('checked')=='true' for item,name,_ in after if
                    '记录性能日志' in name and item.get('checkable')=='true']
            if states:check(states==[expected],'wrong-switch-after')
            sh('input','keyevent','KEYCODE_BACK')
            rows=reader['wait_for'](lambda items: reader['locate'](items,'大厅',True) and
                                     '记录性能日志' not in reader['compact'](items))
            reader['tap'](rows,'大厅',True)
            return reader['hall']()
        sh('input','swipe','268','944','268','457','450')
        time.sleep(.6)
    raise reader['ProbeError']('no-performance-switch')


def music(reader,counters):
    check,sh=reader['check'],reader['sh']
    app=reader['APP']
    check(os.getenv('CONFIRM_OFFLINE_CAR')=='true','no-car-opt-in')
    sh('am','force-stop',app)
    landing=reader['start']()
    check(counters()['requests']==0,'other-screens-uploaded')
    rows=reader['test_car'](landing)
    # Existing privacy-screen harness, warm re-entry, force-stop and cold
    # restart. No microphone permissions, real account, search, play or media.
    end=time.monotonic()+30
    last=None
    while time.monotonic()<end:
        result=counters()
        if result!=last:
            print('CHECK numeric upload counters',result,flush=True)
            last=result
        if result['bad'] or all(result[k] for k in ('starts','frames','fps','latencies')):break
        time.sleep(1)
    check(result['accepted']>0 and not result['bad'],'upload-rejected')
    check(result['starts'] and result['frames'] and result['fps'],'missing-launch-or-fps')
    check(result['latencies']>0,'missing-touch-results')
    print('PASS car RN first frame, rendered cadence and touch percentiles via authorized TLS',flush=True)
    rows=switch(reader,rows,False)
    time.sleep(2)
    before=counters()
    # Exercise a cold start with the preference persisted in the app.
    sh('am','force-stop',app)
    rows=reader['test_car'](reader['start'](),True,True)
    time.sleep(6)
    check(counters()==before,'upload-while-opted-out')
    print('PASS no car upload while disabled across process relaunch and gestures',flush=True)
    rows=switch(reader,rows,True)
    reader['test_car'](rows,True,True)
    for i in range(28):
        after=counters()
        if after['accepted']>before['accepted'] and after['frames']>before['frames']:break
        time.sleep(1)
    check(not after['bad'] and after['accepted']>before['accepted'] and
          after['frames']>before['frames'],'no-resumed-upload')
    print('PASS car uploads resume only on fresh use after opting in again',flush=True)


def main(reader,counters):
    reader['guard']()
    reader['check'](os.getenv('CONFIRM_OFFLINE_CAR')=='true' and os.getenv('HANDOFF_TEST')=='true','unauthorized')
    sh,app=reader['sh'],reader['APP']
    check=reader['check']
    def hg():
        sh('am','force-stop',app)
        reader['hongguo'](reader['start'](),False)
    cases=[('car switch and timing',lambda:music(reader,counters)),
           ('tree',lambda:orientation(reader,'tree',('星愿圣诞',))),
           ('bt',lambda:orientation(reader,'bt',('BT','B站'))),
           ('xt',lambda:orientation(reader,'xt',('XT','小红书'))),
           ('hg',hg)]
    failed=[]
    for name,exercise in cases:
        print('CHECK module',name,flush=True)
        reader['guard']()
        sh('wm','user-rotation','lock','0')
        sh('logcat','-c')
        try:
            exercise()
        except (Exception,SystemExit) as e:
            label=str(e) if isinstance(e,reader['ProbeError']) else 'smoke-check'
            label=label if re.fullmatch('[a-z -]{1,55}',label) else 'smoke-check'
            print('FAIL module',name,label,flush=True)
            failed.append(name)
        finally:
            sh('wm','user-rotation','lock','0')
            reader['isolated']()
    check(not failed,'module-failures')
