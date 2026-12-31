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


def layout(nodes,app,module,turn,panel=(540,1200)):
    w,h=panel[::-1] if turn else panel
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
            '时光漫步','拆开新年笺','返回智齿','圣诞来信','装点照片','点亮圣诞树','MerryChristmas','轻触绽放','隐藏界面')):
            marked=True
        if title:labels.append(title)
    disclosure=any(any(tag in x for tag in ('隐私','用户协议','使用须知','免责声明','同意','仅供','学习研究','我已阅读')) for x in labels)
    if module!='tree':marked=bool(labels)
    return covers,usable,marked,disclosure


def private_entry(reader,module,pid):
    # New installs show an in-host "Open separately" action before the
    # *third-party* agreement. Never interact with the latter.
    check,sh,app=reader['check'],reader['sh'],reader['APP']
    native=app+'/com.chinasoul.'+module+'.NativeMainActivity'
    reader['isolated']()
    title=module.upper()
    last=None
    for _ in range(6):
        check(sh('pidof',app,soft=True)==pid,'host-restarted')
        if probe['resumed'](native):
            print('CHECK',module,'direct native entry',flush=True)
            return
        if not reader['foreground']():
            time.sleep(.6)
            continue
        visible=reader['screen']()
        names=[compact(k) for k,_,_ in visible]
        intro=any('先单独打开一次'+title in k for k in names)
        buttons={ (x,y) for k,x,y in visible if compact(k)=='单独打开'+title }
        blocked=any('此设备暂不支持' in k or '暂时无法打开内置' in k for k in names)
        state=(intro,len(buttons),blocked)
        if state!=last:
            print('CHECK',module,'host introduction, private buttons, unavailable',*state,flush=True)
            last=state
        check(not blocked,'unsupported-tv')
        if intro and len(buttons)==1:
            x,y=next(iter(buttons))
            check(0<x<540 and 0<y<1200 and reader['foreground']() and
                  not probe['resumed'](native),'wrong-intro-target')
            print('CHECK',module,'mini centre, intro centre',reader['locate'](visible,'展开通话'),x,y,flush=True)
            sh('input','tap',str(x),str(y))
            print('CHECK',module,'opened private host action',flush=True)
            return
        time.sleep(.5)
    raise reader['ProbeError']('missing-private-intro')


def native_probe(reader,module,turn):
    # A modal dialog can be much smaller than the display. Verify the
    # UIAutomator rotation AND the bounds of the dialog controls. Do not
    # accept a match based only on the requested system rotation setting.
    from xml.etree import ElementTree as ET
    sh=reader['sh']
    path='/data/local/tmp/qa-tv-'+str(time.monotonic_ns())+'.xml'
    try:
        sh('uiautomator','dump',path,soft=True)
        tree=ET.fromstring(reader['adb']('exec-out','cat',path,soft=True))
    except (ET.ParseError,ValueError):
        return [],False
    finally:
        sh('rm','-f',path,soft=True)
    return list(tree.iter('node')),tree.get('rotation')==str(turn)


def tv_failure(reader,module):
    # Only class-level flags. Keep task trees and logs inside the runner.
    app=reader['APP']
    raw=reader['sh']('dumpsys','activity','activities',soft=True)
    active=' '.join(s for s in raw.splitlines() if 'resumedactivity' in s.lower())
    target=app+'/com.chinasoul.'+module+'.'
    crash=reader['adb']('logcat','-b','crash','-d','-v','raw',soft=True)
    print('CHECK',module,'host, tv, app, has-crash',
          reader['MAIN'] in active,target in active,app+'/' in active,app in crash,flush=True)
    if reader['foreground']():
        rows=reader['screen']()
        print('CHECK',module,'still-on-intro, visible-error',
              any('先单独打开一次' in t for t,_,_ in rows),
              any('暂时无法打开' in t or '暂不支持' in t for t,_,_ in rows),flush=True)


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
        if module=='tree':
            nodes,rotated=probe['ui'](),False
        else:
            nodes,rotated=native_probe(reader,module,turn)
        covers,n,marked,notice=layout(nodes,app,module,turn)
        if rotated and notice and not covers and n>=2 and marked:
            print('CHECK',module,'system rotation and bounded notice only',turn,flush=True)
            covers=True
        state=(covers,n,marked,notice)
        if previous!=state:
            print('CHECK',module,'rotation',turn,'bounds,controls,labels,notice',*state,flush=True)
            previous=state
        if covers and n>=2 and marked and probe['resumed'](target):
            return notice
    if module in ('bt','xt'):tv_failure(reader,module)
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
    if module in ('bt','xt'):private_entry(reader,module,pid)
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
    for attempt in range(7):
        check(reader['foreground'](),'not-profile')
        nodes=probe['ui']()
        labels=list(controls(nodes,app))
        if not any('偏好设置' in title or '背景音乐' in title or '游戏清晰度' in title
                   or '记录性能日志' in title for _,title,_ in labels):
            time.sleep(.5)
            continue
        for node,title,(x,y,u,v) in labels:
            if '记录性能日志' not in title or not (0<=x<u<=540 and 100<y<v<1120 and v-y>=14):continue
            # Bring the row AND the labels that follow it into the viewport.
            # On a 540 x 1200 emulator the row ends at 1084 and its hint is off screen.
            if v>860 and attempt<3:break
            if node.get('clickable')!='true' and node.get('checkable')!='true':continue
            print('CHECK toggle bounds, target, checked',x,y,u,v,expected,node.get('checked')=='true',flush=True)
            if node.get('checkable')=='true':
                check((node.get('checked')=='true')!=expected,'wrong-switch-initial')
            check(reader['foreground'](),'settings-not-front')
            sh('input','tap',str((x+u)//2),str((y+v)//2))
            time.sleep(1)
            after=list(controls(probe['ui'](),app))
            states=[item.get('checked')=='true' for item,name,_ in after if
                    '记录性能日志' in name and item.get('checkable')=='true']
            hints=''.join(title for _,title,_ in after)
            print('CHECK after switch checked, waiting, disabled',states,'等待使用网易云' in hints,'已关闭' in hints,flush=True)
            if states:check(states==[expected],'wrong-switch-after')
            # WebView's ARIA switch may have no checkable bit. A label
            # below the viewport is not an upload receipt. Assert delivery at
            # the authenticated endpoint after new inputs, both off and on.
            if '等待使用网易云' in hints:check(expected,'unexpected-enabled-hint')
            sh('input','keyevent','KEYCODE_BACK')
            rows=reader['wait_for'](lambda items: reader['locate'](items,'大厅',True) and
                                     '记录性能日志' not in reader['compact'](items))
            reader['tap'](rows,'大厅',True)
            return reader['hall']()
        sh('input','swipe','236','898','236','505','470')
        time.sleep(.6)
    raise reader['ProbeError']('no-performance-switch')


def car_panel(reader,target,turn,host,music,await_state,command,panel=(540,1200)):
    # Portrait and landscape are proved independently by system orientation,
    # original RN controls in the viewport and the actual JPEG at the guest.
    check,sh,app=reader['check'],reader['sh'],reader['APP']
    before=command('watch-state')['frames']
    w,h=panel[::-1] if turn else panel
    deadline=time.monotonic()+34
    last=None
    while time.monotonic()<deadline:
        time.sleep(.6)
        check(sh('pidof',app,soft=True)==host and sh('pidof',app+'.music',soft=True)==music,'car-orientation-restart')
        if not probe['resumed'](target):continue
        nodes,rotated=native_probe(reader,'car',turn)
        cover,usable,_,_=layout(nodes,app,'car',turn,panel)
        labels=' '.join(t for _,t,(x,y,u,v) in controls(nodes,app) if x+8<=u<=w and y+8<=v<=h)
        hits=sum(key in labels for key in ('首页','发现','推荐','我的','歌单','搜索','播客','电台','私人FM',
                                           '每日推荐','排行榜','本地音乐','收藏'))
        state=(rotated,cover,usable,hits)
        if state!=last:
            print('CHECK car orientation',turn,'rotation, viewport, controls, labels',*state,flush=True)
            last=state
        if rotated and cover and hits>=2 and usable>=2 and probe['resumed'](target):break
    else:raise reader['ProbeError']('car-orientation-ui')
    def sized(s):
        x,y=s.get('stillWidth',0),s.get('stillHeight',0)
        return s['frames']>before and x>=180 and y>=180 and abs(x*h-y*w)<.16*y*w
    received=await_state(sized,'car-preview-orientation')
    print('PASS original RN and partner preview dimensions',turn,received['stillWidth'],received['stillHeight'],flush=True)


def car_back(reader,target):
    # A fresh emulator can ship in either gesture or three-button mode.
    # ADB key events cover the Android Back dispatcher in the latter case.
    sh,check,app=reader['sh'],reader['check'],reader['APP']
    check(probe['resumed'](target),'not-car-for-back')
    gesture=sh('settings','get','secure','navigation_mode')=='2'
    if gesture:
        sh('input','swipe','1','648','252','648','260')
        time.sleep(1.4)
        if reader['foreground']():
            print('PASS system gesture from car to the live host task',flush=True)
            return
    for _ in range(3):
        if reader['foreground']():break
        check(probe['resumed'](app+'/com.netease.cloudmusic.'),'car-back-target')
        sh('input','keyevent','KEYCODE_BACK')
        time.sleep(1.2)
    check(reader['foreground'](),'car-return-failed')
    print('PASS Android Back from car to host; edge gesture unverified',flush=True)


def live_module(reader,command,await_state,host,case,landing):
    # The partner never requests login, playback of provider content or camera permissions.
    sh,check,app,tap,find=(reader[k] for k in ('sh','check','APP','tap','locate'))
    reader['isolated']()
    check(case in ('bt','xt','car','reader','tree'),'unknown-case')
    def same():
        s=command('watch-state')
        check(sh('pidof',app,soft=True)==host,'app-restarted')
        check(s['online'] and s['active'] and not s['ended'] and not s['bad'],'unexpected-disconnect')
        check(s['talk'] and not s['dropped'],'dropped-call')
        return s
    rn=app+'/com.netease.cloudmusic.activity.CloudMusicRNActivity'
    def diag(label):
        raw=sh('logcat','-d','-v','raw','-s','MotionQA:I','*:S',soft=True)
        alive=sh('pidof',app,soft=True)==host
        print('CHECK qa',label,'host',alive,'rn focused',probe['resumed'](rn),'events',
              re.findall(r'^CS[0-9]{1,3}$',raw,re.M)[-34:],'web',re.findall(r'MQ[0-9,]{5,64}',raw)[-3:],
              'host heartbeat',re.findall(r'^HQ[0-9,]{1,60}$',raw,re.M)[-3:],flush=True)
    def frames(label):
        snap=same()
        start=snap['cam']
        print('CHECK waiting for camera after',label,'starting at',start,flush=True)
        try:
            end=await_state(lambda s:(s['cam']>=start+3 and s['changes']>=snap['changes']+3) or s['dropped'],'no-moving-camera')
        except reader['ProbeError']:
            if case in ('car','tree'):
                # Query only the disposable AVD and keep aggregate counters.
                # Do not wake, rotate, or change foreground before collecting.
                diag('camera stalled')
                z=command('watch-state')
                proc=sh('dumpsys','activity','processes',app,soft=True)
                states=[v for v in proc.split('ProcessRecord{') if (host+':'+app+'/') in v[:112]]
                focus=sh('dumpsys','window','windows',soft=True)
                native=any(app+'/com.netease.cloudmusic.' in v for v in focus.splitlines() if 'mCurrentFocus=' in v)
                print('CHECK stall music focus, awake, host alive',native,'mWakefulness=Awake' in sh('dumpsys','power',soft=True),
                      sh('pidof',app,soft=True)==host,flush=True)
                print('CHECK stall host states',sorted(set(re.findall(r'(?:curProcState|setProcState|curAdj|setAdj|frozen|isFrozen|cached|cachedIdle|isCached|shouldFreeze)=(?:[0-9-]{1,5}|true|false)', ' '.join(states)))),flush=True)
                stamps=sh('logcat','-b','events','-d','-v','raw','-s','am_freeze:I','am_unfreeze:I','*:S',soft=True)
                print('CHECK freeze events host, music, renderer',sum(host+','+app+',' in u or host+','+app+']' in u for u in stamps.splitlines()),stamps.count(app+'.music'),stamps.count('sandboxed_process'),flush=True)
                raw=sh('logcat','-b','main','-d','-v','raw','-s','MotionQA:I','*:S',soft=True)
                print('CHECK samples (elapsed ms, frames produced, JPEG requests, sends, last cost, isHidden)',re.findall(r'MQ[0-9,]{5,64}',raw)[-8:],flush=True)
                time.sleep(3)
                last=command('watch-state')
                print('CHECK after stalled camera deltas camera, app previews, music heartbeat',*[last[key]-z[key] for key in ('cam','frames','music')],flush=True)
            raise
        same()
        print('CHECK relay',case,label,'frames durationMs maxGapMs count400 lastWidth lastHeight',end['cam'],end['firstToLast'],end['maxGap'],end['gaps400'],end['lastWidth'],end['lastHeight'],flush=True)
        print('PASS live media',case,label,'new call frames',end['cam']-start,flush=True)
    try:
        check(command('hg-call').get('ok'),'call-request')
        rows=reader['wait_for'](lambda r:find(r,'视频接听'),25)
        tap(rows,'视频接听')
        await_state(lambda s:s['talk'] and s['cam']>0,'no-camera')
        rows=reader['wait_for'](lambda r:find(r,'我的',True))
        pos=find(rows,'展开通话')
        if pos:
            # Only the launcher position changes while the service binds.
            # Park the draggable call preview away from the title, not at
            # the edge of its action area. Do not retry failed launches.
            stop='415' if case=='car' else '845'
            sh('input','swipe',str(pos[0]),str(pos[1]),'95',stop,'530')
            time.sleep(.6)
            rows=reader['wait_for'](lambda r:find(r,'我的',True))
        frames('before entry')
        if case=='reader':
            reader['reader_tab'](rows)
            time.sleep(11)
            check(probe['resumed'](app+'/io.legado.app.'),'reader-not-visible')
            check(not probe['resumed'](app+'/io.legado.app.ui.about.CrashReportActivity'),'reader-crashed')
            frames('on reader')
        elif case=='car':
            tap(rows,'我的',True)
            # The idle launcher and the live track intentionally share a
            # label. A tap at the centre of the old full-width launcher can
            # hit a transport key once the session comes back. Require a
            # stable, actual miniature target. Send only one tap.
            def title(rows):
                if not (find(rows,'上一首') and find(rows,'下一首')):return None
                return find(rows,'打开网易云音乐车机版')
            def enter_car():
                baseline=same()
                at=None
                for _ in range(6):
                    check(reader['foreground'](),'reentry-not-profile')
                    track_rows=reader['screen']()
                    target=title(track_rows)
                    if target and target==at:break
                    at=target
                    time.sleep(.3)
                else:raise reader['ProbeError']('mini-reentry-unstable')
                print('CHECK target centres title, tile',target,find(track_rows,'展开通话'),flush=True)
                print('CHECK buttons (previous, next), tile matches',find(track_rows,'上一首'),find(track_rows,'下一首'),[(x,y) for k,x,y in track_rows if k=='展开通话'],flush=True)
                # The portrait AVD is 228 dpi, mini call shell 108x136 dp.
                tile=find(track_rows,'展开通话')
                check(not tile or abs(tile[0]-target[0])>80 or abs(tile[1]-target[1])>100,'tap-obstructed-by-manually-positioned-tile')
                if os.getenv('CAR_VIEWPORT')=='car-contact':
                    check(reader['foreground'](),'wrong-tap-target')
                    x,y=map(str,target)
                    sh('input','swipe',x,y,x,y,'96')
                    time.sleep(.7)
                else:tap(track_rows,'打开网易云音乐车机版')
                print('CHECK single tap on stable miniature title',flush=True)
                try:
                    shared=await_state(lambda s:s['active'] and s['frames']>baseline['frames'] and s['music']>baseline['music'],'no-car-sharing')
                except reader['ProbeError']:
                    diag('no-car-sharing')
                    raise
                diag('opened')
                check(probe['resumed'](rn),'car-not-foreground')
                music=sh('pidof',app+'.music')
                check(music.isdigit(),'car-not-running')
                return shared,music
            shared,music=enter_car()
            opened_at=time.monotonic()
            def rotation(turn,label,size):
                car_panel(reader,rn,turn,host,music,await_state,command,size)
                frames(label)
            viewport=os.getenv('CAR_VIEWPORT')
            if viewport in ('car-phone','car-tablet','car-return','car-contact'):
                # The host setup uses fixed physical coordinates. Resize only
                # the foreground RN window in the tablet case, then restore them.
                # Check at least three *additional* frames after every orientation
                # and once again after the 12 s launch watchdog has elapsed.
                deadline=time.monotonic()+12
                size=(901,1275) if viewport=='car-tablet' else (540,1200)
                tablet=size[0]>=900
                try:
                    if tablet:
                        requested='%dx%d'%size
                        sh('wm','size',requested)
                        check('Override size: '+requested in sh('wm','size'),'tablet-size-unavailable')
                        values=re.findall(r'(?:Physical|Override) density: (\d+)',sh('wm','density'))
                        density=int(values[-1]) if values else 0
                        check(0<density and size[0]*160>=600*density,'tablet-density-mismatch')
                        print('CHECK tablet viewport, logical width',requested,size[0]*160//density,flush=True)
                    rotation(0,'RN portrait '+str(size[0]),size)
                    sh('wm','user-rotation','lock','1')
                    rotation(1,'RN landscape '+str(size[1]),size)
                    sh('wm','user-rotation','lock','0')
                    rotation(0,'restored RN portrait '+str(size[0]),size)
                    time.sleep(max(0,deadline-time.monotonic()))
                    check(probe['resumed'](rn),'car-exited')
                    frames('after launch watchdog')
                finally:
                    sh('wm','user-rotation','lock','0')
                    if tablet:
                        sh('wm','size','reset')
                        time.sleep(1.0)
            else:
                # Keep the phone-size emulator for activation, gesture targets,
                # and host profile checks. Exercise a tablet-sized virtual display
                # in the same process during the call, then verify the return.
                # The reported override and the guest JPEG both have to agree.
                phone=(540,1200)
                tablet=(1060,1500)
                rotation(0,'on original RN portrait window with live sharing',phone)
                try:
                    for dims in (phone,tablet):
                        if dims==tablet:
                            sh('wm','size','1060x1500')
                            check('Override size: 1060x1500' in sh('wm','size'),'tablet-size-unavailable')
                            rotation(0,'resized RN tablet portrait',dims)
                        sh('wm','user-rotation','lock','1')
                        rotation(1,'RN landscape '+str(dims[1]),dims)
                        sh('wm','user-rotation','lock','0')
                        rotation(0,'restored RN portrait '+str(dims[0]),dims)
                finally:
                    sh('wm','user-rotation','lock','0')
                    sh('wm','size','reset')
                rotation(0,'restored live phone viewport',phone)
                if viewport in ('car-jpeg','car-clock','car-bound','car'):
                    # Keep a fast path under the foreground player beyond
                    # the earlier stall as well. Retain 25 s per moving check.
                    while time.monotonic()-opened_at<180:
                        baseline=same()
                        time.sleep(10)
                        frames('sustained foreground car')
                        diag('rolling')
                        latest=same()
                        print('CHECK shared heartbeat previews changes maxChangeGap maxStillGap maxHeartbeatGap',
                              *[latest[k] for k in ('music','frames','changes','maxChangeGap','maxStillGap','maxHeartbeatGap')],flush=True)
                        check(latest['music']>baseline['music'] and latest['frames']>baseline['frames'],'stalled-car-share')
                time.sleep(12)
                check(probe['resumed'](rn),'car-exited')
                frames('after launch watchdog')
            diag('tested')
            print('PASS car shared JPEG count and heartbeat',shared['frames'],shared['music'],flush=True)
            car_back(reader,rn)
            if viewport in ('car-return','car-contact'):
                for trial in range(2,5):
                    reader['wait_for'](lambda r:find(r,'大厅',True),25)
                    frames('returned to profile '+str(trial-1))
                    # One new trusted tap per launch. A previous shared frame
                    # can never satisfy the next opening or orientation gate.
                    packet,music=enter_car()
                    print('CHECK active car visit',trial,packet['frames'],packet['music'],flush=True)
                    try:
                        rotation(0,'reentry portrait '+str(trial),size)
                        sh('wm','user-rotation','lock','1')
                        rotation(1,'reentry landscape '+str(trial),size)
                        sh('wm','user-rotation','lock','0')
                        rotation(0,'reentry return '+str(trial),size)
                    finally:
                        sh('wm','user-rotation','lock','0')
                    car_back(reader,rn)
                print('PASS four player launches during one call',flush=True)
        else:
            entry={'bt':('BT','B站'),'xt':('XT','小红书'),'tree':('星愿新年','星愿圣诞')}[case]
            label=next((k for k,x,y in rows if any(tag in compact(k) for tag in entry) and 45<y<1050),None)
            check(label,'no-app-entry')
            tap(rows,label)
            if case!='tree':private_entry(reader,case,host)
            panel(reader,case,0,host)
            if case=='tree':diag('tree portrait')
            frames('portrait')
            try:
                sh('wm','user-rotation','lock','1')
                panel(reader,case,1,host)
                frames('landscape')
            finally:
                sh('wm','user-rotation','lock','0')
            panel(reader,case,0,host)
            frames('restored portrait')
            if case=='tree':
                print('CHECK tree poses',same().get('poses',0),flush=True)
                check(same().get('poses',0)>=3,'no-tree-motion')
                sh('input','keyevent','KEYCODE_BACK')
        if case in ('reader','bt','xt'):
            # Return to the existing root task. Do not interact with third-party terms.
            sh('am','start','-W','-n',reader['MAIN'],'-f','0x24000000')
        hall=reader['wait_for'](lambda r:find(r,'大厅',True),25)
        if case=='car':tap(hall,'大厅',True)
        frames('returned to hall')
        last=same()
        print('CHECK final changes maxChangeGap maxStillGap maxHeartbeatGap',
              *[last[k] for k in ('changes','maxChangeGap','maxStillGap','maxHeartbeatGap')],flush=True)
        check(app not in reader['adb']('logcat','-b','crash','-d','-v','raw',soft=True),'application-crash')
        sh('input','keyevent','KEYCODE_HOME')
        await_state(lambda s:s['dropped'] or s['ended'],'no-real-background-stop')
        count=command('watch-state')['cam']
        time.sleep(2)
        check(command('watch-state')['cam']==count,'frames-after-background')
        print('PASS live media',case,'same process, partner and call until actual Android Home',flush=True)
    except BaseException:
        raw=sh('logcat','-b','crash','-d','-v','raw',soft=True)
        print('CHECK live media',case,'counters',command('watch-state'),
              'exceptions',re.findall(r'\b([A-Za-z0-9_.$]+(?:Exception|Error))\b',raw)[-6:],
              'frames',re.findall(r'\bat ((?:android\.|androidx\.|cn\.twoplay\.|com\.chinasoul\.|java\.)[A-Za-z0-9_.$]+)\(',raw)[:10],flush=True)
        raise


def paired_music(reader,command,only_hg=False):
    # This runs only after the existing first-run test on the disposable
    # emulator. Never open a login flow, press playback, or grant permissions.
    check,sh,app=reader['check'],reader['sh'],reader['APP']
    tap,locate=reader['tap'],reader['locate']
    reader['guard']()
    reader['isolated']()
    check(os.environ.get('HANDOFF_TEST')=='true' and os.environ.get('CONFIRM_OFFLINE_CAR')=='true',
          'no-pair-opt-in')
    host=sh('pidof',app)
    check(host.isdigit() and reader['foreground'](),'not-live-host')
    check(command('watch').get('ok'),'no-synthetic-guest')
    def await_state(when,label):
        until=time.monotonic()+25
        while time.monotonic()<until:
            state=command('watch-state')
            check(state.get('online') and not state.get('bad'),'invalid-car-share-packet')
            if when(state):return state
            time.sleep(.45)
        print('CHECK anonymous guest counters',state,flush=True)
        raise reader['ProbeError'](label)
    prompt=reader['wait_for'](lambda items:locate(items,'允许并记住') and
        '山间赤狐' in reader['compact'](items) and locate(items,'暂不允许'),30)
    tap(prompt,'允许并记住')
    watch=await_state(lambda s:s['active'] and s['views']>0,'no-active-follow')
    check(watch['frames']==0 and watch['music']==0,'frames-before-share')
    landing=reader['wait_for'](lambda r:locate(r,'我的',True) and not locate(r,'允许并记住'))
    print('PASS resumed identity, single viewer request, host consent and hall view',flush=True)
    case=os.getenv('MEDIA_CASE','none')
    if case!='none':
        return live_module(reader,command,await_state,host,case,landing)
    if not only_hg:
        tap(landing,'我的',True)
        reader['open_profile_item']('网易云')
        rn=app+'/com.netease.cloudmusic.activity.CloudMusicRNActivity'
        deadline=time.monotonic()+60
        while time.monotonic()<deadline:
            time.sleep(.8)
            if not probe['resumed'](rn):continue
            tree=probe['ui']()
            check(not any(n.get('package')=='com.android.permissioncontroller' for n in tree),'unexpected-permission')
            labels=' '.join(title for n,title,rect in controls(tree,app))
            if sum(k in labels for k in ('首页','发现','推荐','我的','歌单','搜索','播客','电台','私人FM',
                    '每日推荐','排行榜','本地音乐','收藏'))>=2 and probe['resumed'](rn):
                break
        else:raise reader['ProbeError']('paired-car-not-open')
        shared=await_state(lambda s:s['active'] and s['frames']>0 and s['music']>0,'no-music-follow')
        check(probe['resumed'](rn) and sh('pidof',app)==host,'paired-player-lost')
        print('PASS paired car activity visible and guest received a valid session-bound JPEG and heartbeat',
              shared['frames'],shared['music'],flush=True)
        # Send only Android Back, then verify the hall resumes on the same lease.
        for _ in range(3):
            if reader['foreground']():break
            check(probe['resumed'](app+'/com.netease.cloudmusic.'),'wrong-car-return-target')
            sh('input','keyevent','KEYCODE_BACK')
            time.sleep(1.3)
        check(reader['foreground']() and sh('pidof',app)==host,'pair-host-restarted')
        page=reader['wait_for'](lambda r:locate(r,'大厅',True))
        tap(page,'大厅',True)
        count=command('watch-state')['views']
        await_state(lambda s:s['active'] and s['views']>count,'no-mirror-after-player')
    runpy.run_path(str(ci/'hg-emulator.py'))['exercise'](reader,command,await_state,host)
    check(command('watch-end').get('ok'),'guest-refused-stop')
    ended=await_state(lambda s:s['ended'] and not s['active'],'follow-did-not-stop')
    time.sleep(1.3)
    final=command('watch-state')
    check(final['frames']==ended['frames'] and final['music']==ended['music'] and not final['bad'],
          'stale-shared-player')
    check(app not in reader['adb']('logcat','-b','crash','-d','-v','raw',soft=True),'player-crash')
    reader['isolated']()
    print('PASS same pairing after native return and guest stop, no later frames, no playback controls touched',flush=True)


def music(reader,counters,command):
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
    print('CHECK before relaunch',before,flush=True)
    # Exercise a cold start with the preference persisted in the app.
    sh('am','force-stop',app)
    rows=reader['test_car'](reader['start'](),True,True,back_only=True)
    time.sleep(6)
    check(counters()==before,'upload-while-opted-out')
    print('PASS no car upload while disabled across process relaunch and gestures',flush=True)
    rows=switch(reader,rows,True)
    rows=reader['test_car'](rows,True,True)
    for i in range(28):
        after=counters()
        if after['accepted']>before['accepted'] and after['frames']>before['frames']:break
        time.sleep(1)
    print('CHECK after re-enabled and launcher return',after,flush=True)
    if after['frames']<=before['frames']:
        sh('am','force-stop',app)
        reader['test_car'](reader['start'](),True,True,back_only=True)
        time.sleep(4)
        print('CHECK diagnostic cold retry after re-enabled',counters(),flush=True)
    check(not after['bad'] and after['accepted']>before['accepted'] and
          after['frames']>before['frames'],'no-resumed-upload')
    print('PASS car uploads resume only on fresh use after opting in again',flush=True)
    reader['test_car'](rows,True,True,back_only=True)
    for i in range(20):
        resumed=counters()
        if resumed['frames']>after['frames'] and resumed['latencies']>after['latencies']:break
        time.sleep(1)
    print('CHECK subsequent warm launch',resumed,flush=True)
    check(not resumed['bad'] and resumed['frames']>after['frames'] and resumed['latencies']>after['latencies'],'missing-warm-frames')
    print('PASS subsequent warm launch after resuming the Android task',flush=True)
    paired_music(reader,command)


def main(reader,counters,command):
    reader['guard']()
    reader['check'](os.getenv('CONFIRM_OFFLINE_CAR')=='true' and os.getenv('HANDOFF_TEST')=='true','unauthorized')
    sh,app=reader['sh'],reader['APP']
    check=reader['check']
    def crash_counts(stage):
        # Keep the existing all-process assertion. Only emit aggregate hints
        # to distinguish a shell/AVD fatal line from a tested app process.
        raw=sh('logcat','-d','-s','AndroidRuntime:E','libc:F','*:S',soft=True)
        if not re.search(r'FATAL EXCEPTION|Fatal signal',raw):return
        crash=reader['adb']('logcat','-b','crash','-d','-v','raw',soft=True)
        lines=[line for line in raw.splitlines() if 'FATAL EXCEPTION' in line or 'Fatal signal' in line]
        print('CHECK fatal counts',stage,'VM',sum('FATAL EXCEPTION' in l for l in lines),
            'native',sum('Fatal signal' in l for l in lines),'application',app in crash,
            'signals',[int(k) for k in re.findall(r'Fatal signal (\d{1,2})\b',raw)][:5],
            'android exception groups',[k for k in ('BadParcelableException','NullPointerException',
              'UnsatisfiedLinkError','SecurityException','IllegalStateException','OutOfMemoryError',
              'RemoteServiceException','DeadObjectException') if k in crash],flush=True)
    def hg():
        sh('am','force-stop',app)
        crash_counts('before-hg')
        reader['hongguo'](reader['start'](),False)
    cases=[('car switch and timing',lambda:music(reader,counters,command)),
           ('tree',lambda:orientation(reader,'tree',('星愿新年','星愿圣诞'))),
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
            crash_counts('after-'+name)
            failed.append(name)
        finally:
            sh('wm','user-rotation','lock','0')
            reader['isolated']()
    check(not failed,'module-failures')
