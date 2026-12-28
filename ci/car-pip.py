"""Disposable API 35 car UI comparison. Output only aggregate timing and test states."""
import os
from pathlib import Path
import re
import runpy
import time
from collections import defaultdict

HERE=Path(__file__).resolve().parent
reader=runpy.run_path(str(HERE/'reader-check.py'))
probe=runpy.run_path(str(HERE/'music-probe/probe.py'))
APP=reader['APP']
CAR=APP+'/com.netease.cloudmusic.activity.CloudMusicRNActivity'
PLAYER=APP+'/com.netease.cloudmusic.'
BADGE=os.environ.get('CORNER_BADGE')=='true'
FLOAT='cn.twoplay.pipfloat'
PAD='cn.twoplay.pippad'
FIXTURE='/cn.twoplay.pipmock.PipFixture'
check,adb,sh,offline=(reader[k] for k in ('check','adb','sh','isolated'))
active=probe['resumed']
summaries=defaultdict(list)
opens=defaultdict(list)
roll=0
stage='guard'


def note(msg):
    global stage
    stage=msg
    print('CHECK',msg,flush=True)


def guard(code):
    host={'RUNNER_ENVIRONMENT':'github-hosted','GITHUB_ACTIONS':'true','GITHUB_REPOSITORY':'Morandi-official/Zhichi',
          'GITHUB_REPOSITORY_ID':'1505056345','GITHUB_REF':'refs/heads/main','GITHUB_EVENT_NAME':'workflow_dispatch',
          'GITHUB_ACTOR_ID':'204281968','GITHUB_ACTOR':'Morandi-official','GITHUB_TRIGGERING_ACTOR':'Morandi-official',
          'ANDROID_SERIAL':'emulator-5554','CONFIRM_OFFLINE_CAR':'true'}
    check(all(os.getenv(k)==v for k,v in host.items()) and os.getenv('COMPARE_159') in ('true','false'),'hosted-only')
    check(Path.cwd()==Path(os.environ['RUNNER_TEMP']),'disposable-directory')
    check(sh('getprop','ro.kernel.qemu')=='1' or sh('getprop','ro.boot.qemu')=='1','avd-only')
    check(sh('getprop','ro.build.version.sdk')=='35' and 'Physical size: 540x1200' in sh('wm','size'),'wrong-device')
    offline()
    package=sh('dumpsys','package',APP)
    name={159:'1.8.4-ci.159',166:'1.9.1-ci.166'}[code]
    check('versionCode='+str(code)+' ' in package and 'versionName='+name in package.split(),'wrong-app-build')
    if code==166:reader['guard']()
    uids=dict(re.findall(r'package:(\S+)\s+uid:(\d+)',sh('pm','list','packages','-U','cn.twoplay')))
    check(all(p in uids for p in (APP,FLOAT,PAD)) and len({uids[p] for p in (APP,FLOAT,PAD)})==3,'distinct-UIDs')
    print('PASS isolated API 35, code',code,'distinct UIDs',flush=True)


def wait(fn,seconds,label):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        done=fn()
        if done:return done
        time.sleep(.2)
    check(False,label)


def flags():
    return sh('logcat','-d','-v','raw','-s','DuoPipFixture:I','*:S',soft=True)


def stop_pip():
    sh('am','force-stop',FLOAT)
    wait(lambda:not sh('pidof',FLOAT,soft=True),8,'PiP-did-not-stop')


def pin(portrait,after=0):
    def read():
        lines=flags()
        check('unavailable' not in lines,'no-system-PiP')
        fmt=r'^pin '+str(roll)+r' (\d+) (-?\d+) (-?\d+) (-?\d+) (-?\d+)$'
        records=re.findall(fmt,lines,re.M)
        if not records:return
        t,x,y,u,v=map(int,records[-1])
        width,height=(540,1200) if portrait else (1200,540)
        if t>after and 0<=x<u<=width and 0<=y<v<=height and 64<=u-x<width*.8 and 64<=v-y<height*.9:
            return t,(x,y,u,v)
    return wait(read,12,'no-live-pinned-window')


def away(rect,x,top,bottom):
    if rect is None:return True
    a,b,c,d=rect
    return x<a-35 or x>c+35 or bottom<b-35 or top>d+35


def float_above(target):
    global roll
    roll+=1
    sh('am','start','-W','-n',FLOAT+('/cn.twoplay.pipmock.CornerBadge' if BADGE else FIXTURE),'--ei','round',str(roll))
    wait(lambda:active(target),18,'underlying-window-not-resumed')
    tick,_=pin(True)
    return pin(True,tick)


def calibrate():
    note('calibrate actual occlusion flags on the blank helper only')
    sh('logcat','-c')
    sh('am','start','-W','-n',PAD+FIXTURE,'--ei','round','1')
    wait(lambda:active(PAD),10,'no-blank-pad')
    def touch(n):
        check(active(PAD),'not-pad')
        sh('input','tap','100','300')
        def got():
            seen=re.findall(r'^mask 1 (\d+)$',flags(),re.M)
            return seen[-1] if len(seen)==n else None
        return int(wait(got,6,'no-calibration-event'))
    # A resumed window can still be underneath the launch animation.
    # The blank activity has no buttons and never performs any actions.
    time.sleep(2)
    base=touch(1)
    time.sleep(.75)
    stable=touch(2)
    print('CHECK no-PiP pad masks',base,stable,flush=True)
    check(stable in (0,2),'covered-calibration-pad')
    _,rect=float_above(PAD)
    check(away(rect,100,300,300),'covered-calibration-point')
    mask=touch(3)
    check(mask in (0,2),'directly-obstructed-pad')
    print('CHECK calibration before and after', 'TEST badge' if BADGE else 'PiP',stable,mask,flush=True)
    if BADGE:check(stable==0 and mask==2,'badge-did-not-set-partial-flag')
    stop_pip()
    sh('am','force-stop',PAD)
    return mask


def ms_p95(values):
    return round(sorted(values)[(len(values)*95-1)//100]/1e6,2) if values else 'n/a'


def summarize(code,kind,frames):
    reader['report_gfx'](str(code)+'-'+kind,frames)
    # HWUI timestamps are nanoseconds. A queue or completion delay can include
    # waiting for prior frames, synchronization or the emulator host scheduler.
    def delta(a,b):
        return ms_p95([r[b]-r[a] for r in frames if 0<r.get(a,0)<=r.get(b,0)<=r['FrameCompleted']])
    def duration(k):
        return ms_p95([r[k] for r in frames if 0<=r.get(k,-1)<10_000_000_000])
    print('CHECK stages P95 ms',code,kind,'vsync-slip',delta('IntendedVsync','Vsync'),
          'to-input',delta('Vsync','HandleInputStart'),'animation',delta('AnimationStart','PerformTraversalsStart'),
          'render-queue',delta('SyncQueued','SyncStart'),'sync',delta('SyncStart','IssueDrawCommandsStart'),
          'draw-commands',delta('IssueDrawCommandsStart','SwapBuffers'),
          'swap-to-end',delta('SwapBuffers','FrameCompleted'),'dequeue',duration('DequeueBufferDuration'),
          'queue',duration('QueueBufferDuration'),flush=True)


def studio_target(rect):
    def studio(items):
        text=reader['compact'](items)
        return '网易云' in text and '音乐阁' in text and ('我的收藏' in text or '播放进度' in text or '全部' in text)
    rows=reader['wait_for'](studio,32)
    for _ in range(3):
        for label,x,y in rows:
            if '网易云' in label and '暂时' not in label and 60<y<1110 and away(rect,x,y,y):
                return x,y
        check(away(rect,90,400,790) and reader['foreground'](),'no-safe-studio-route')
        sh('input','swipe','90','790','90','400','500')
        rows=reader['wait_for'](studio,12)
    check(False,'studio-button-obscured')


def observe_player(first,code,pip,tapped):
    # Only the explicitly opted-in first, offline, unoccluded launch may
    # acknowledge the original privacy prompt. Never select tracks or sign in.
    accepted=False
    seen=None
    end=tapped+78
    while time.monotonic()<end:
        if not active(PLAYER):
            if seen is None and code==159 and pip and time.monotonic()-tapped>12:
                check(reader['foreground'](),'baseline-left-music-room')
                pin(True)
                check('网易云' in reader['compact'](reader['screen']()),'baseline-wrong-screen')
                return
            time.sleep(.25)
            continue
        if seen is None:seen=time.monotonic()
        tree=probe['ui']()
        nodes=[n for n in tree if n.get('package')==APP]
        check(not any(n.get('package')=='com.android.permissioncontroller' for n in tree),'permission-dialog')
        labels=' '.join(s for n in nodes for s in (n.get('text',''),n.get('content-desc','')))
        if '隐私' in labels and '网易云' in labels:
            if accepted:
                # The original screen can linger while the translated process starts.
                time.sleep(.4)
                continue
            check(first and not pip,'unexpected-privacy-prompt')
            actions=('同意','同意并继续','同意并使用','我同意','同意并进入','同意并开启')
            buttons=[n for n in nodes if n.get('text','').strip() in actions and n.get('enabled')=='true']
            check(len(buttons)==1 and active(PLAYER),'unexpected-privacy-action')
            offline()
            check(not sh('pidof',FLOAT,soft=True),'popup-over-privacy')
            x,y,u,v=map(int,re.findall(r'\d+',buttons[0].get('bounds','')))
            sh('input','tap',str((x+u)//2),str((y+v)//2))
            accepted=True
            time.sleep(3)
            continue
        titles=('首页','发现','推荐','我的','歌单','搜索','播客','电台','私人FM','每日推荐','排行榜','本地音乐','收藏')
        if len(nodes)>=5 and sum(t in labels for t in titles)>=2 and active(CAR):
            check(accepted==first,'unexpected-first-launch')
            print('CHECK tap-to-observed-activity upper bound ms',round((seen-tapped)*1000),flush=True)
            return seen-tapped
        time.sleep(.4)
    check(False,'player-not-opened')

def measure(code,phase,pip,marker):
    offline()
    time.sleep(1.2)
    rect=None
    if pip:
        marker,_=pin(False,marker)
        marker,rect=pin(False,marker)
    check(active(CAR),'lost-car')
    pid=sh('pidof',APP+'.music')
    frames=reader['car_gfx'](pid)
    check(frames,'missing-new-car-frames')
    latest=max(r['IntendedVsync'] for r in frames)
    if phase=='setup':
        summarize(code,phase,frames)
        return
    summaries[code,phase+'-open'].extend(frames)
    areas=[]
    for n in probe['ui']():
        if n.get('package')!=APP or n.get('scrollable')!='true' or n.get('enabled')!='true':continue
        bounds=re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]',n.get('bounds',''))
        if not bounds:continue
        x,y,u,v=map(int,bounds.groups())
        left,top,right,bottom=max(x,220),max(y,95),min(u,1120),min(v,410)
        if right-left<260 or bottom-top<170:continue
        for col in ((left+right)//2,left+60,right-60):
            if away(rect,col,top+20,bottom-20):
                areas.append(((right-left)*(bottom-top),col,top+20,bottom-20))
                break
    if not areas:
        print('CHECK no safe offline scroll surface',phase,flush=True)
        return
    _,x,top,bottom=max(areas)
    for a,b in ((bottom,top),(top,bottom)):
        check(active(CAR) and sh('pidof',APP+'.music')==pid,'wrong-scroll-window')
        if pip:check(away(pin(False)[1],x,top,bottom),'changed-window-position')
        sh('input','swipe',str(x),str(a),str(x),str(b),'520')
        time.sleep(.4)
    check(active(CAR),'lost-car-after-scroll')
    changed=[r for r in reader['car_gfx'](pid) if r['IntendedVsync']>latest]
    if changed:summaries[code,phase+'-scroll'].extend(changed)
    else:print('CHECK no redraw after gesture',phase,flush=True)
    if pip:pin(False,marker)


def trial(code,phase,first=False):
    pip=phase in ('pip','badge')
    note('music room '+str(code)+' '+phase)
    offline()
    sh('am','force-stop',APP)
    wait(lambda:not sh('pidof',APP+'.music',soft=True),8,'player-process-not-cold')
    landing=reader['start']()
    pid=sh('pidof',APP)
    reader['tap'](landing,'我的',True)
    reader['open_profile_item']('音乐阁')
    studio_target(None)
    marker,rect=float_above(reader['MAIN']) if pip else (0,None)
    x,y=studio_target(rect)
    if pip:
        marker,rect=pin(True,marker)
        check(away(rect,x,y,y),'covered-studio-button')
    check(reader['foreground']() and sh('pidof',APP)==pid,'wrong-foreground-window')
    check(not sh('pidof',APP+'.music',soft=True),'non-cold-player')
    tapped=time.monotonic()
    sh('input','tap',str(x),str(y))
    latency=observe_player(first,code,pip,tapped)
    if latency is None:
        print('CHECK previous build stayed in studio with the separate window outside the button',flush=True)
    else:
        opens[code,phase].append(latency)
        measure(code,phase,pip,marker)
        print('PASS Android player controls via music room',code,phase,flush=True)
    if pip:stop_pip()
    if latency is not None:
        for _ in range(3):
            if reader['foreground']():break
            check(active(PLAYER),'unexpected-back-target')
            sh('input','keyevent','KEYCODE_BACK')
            time.sleep(1)
        check(reader['foreground']() and sh('pidof',APP)==pid,'no-return-to-live-host')
    check(APP not in sh('logcat','-b','crash','-d','-v','raw',soft=True),'app-crash')
    offline()


def exercise(code,first):
    guard(code)
    if first:
        result=sh('am','instrument','-w','-e','phase','seed','cn.twoplay.updateprobe/.ProfileFixture',timeout=70)
        check('fixture=ok' in result and 'INSTRUMENTATION_CODE: -1' in result,'disposable-profile')
    else:
        print('CHECK upgraded disposable install without reseeding or clearing data',flush=True)
    # Exclude one-time unpacking, consent, first-launch migration and initial
    # code-cache pressure. Each timed trial starts fresh host/player processes.
    trial(code,'setup',first)
    aux='badge' if BADGE else 'pip'
    for phase in ('plain',aux,aux,'plain'):trial(code,phase)
    for phase in ('plain',aux):
        n=len(opens[code,phase])
        print('CHECK opens',code,phase,n,'of',2,flush=True)
        if code==166 or phase=='plain':check(n==2,'missed-car-open')
        for k in ('-open','-scroll'):
            frames=summaries[code,phase+k]
            if frames:summarize(code,phase+k,frames)
    sh('am','force-stop',APP)
    offline()


def badge_reader():
    """Verify real foreground entry only. Never interact with reader onboarding here."""
    note('reader tab with visible non-touchable corner badge')
    offline()
    check(BADGE and not sh('pidof',FLOAT,soft=True),'reader-badge-precondition')
    reader['start']()
    try:
        tick,_=float_above(reader['MAIN'])
        rows=reader['hall']()
        tick,rect=pin(True,tick)
        point=reader['locate'](rows,'阅读',True)
        check(point and away(rect,point[0],point[1],point[1]),'reader-tab-obstructed')
        reader['reader_tab'](rows)
        tick,_=pin(True,tick)
        # This specific test has no reader database or consent fixture.
        # Confirm its native first-run activity *and* controls without any tap.
        def welcome():
            nodes=probe['ui']()
            texts={n.get(attr,'').strip().casefold() for n in nodes if n.get('package')==APP
                   for attr in ('text','content-desc')}
            return active(APP+'/'+reader['READER_WELCOME']) and bool(texts & {'agree & continue','同意并继续'})
        wait(welcome,32,'reader-welcome-not-visible')
        pin(True,tick)
        print('PASS bottom reader tab with partial occlusion reached native welcome, no consent action',flush=True)
    finally:
        stop_pip()
        sh('am','force-stop',APP)
    offline()


def main():
    compare=os.getenv('COMPARE_159')=='true'
    guard(159 if compare else 166)
    mask=calibrate()
    if compare:
        exercise(159,True)
        note('same AVD, same scratch signer, offline update 159 to 166')
        check('Success' in adb('install','-r','--no-streaming','smoke.apk',timeout=160),'upgrade')
        offline()
    exercise(166,not compare)
    if BADGE:badge_reader()
    print('PASS isolated', 'corner badge' if BADGE else 'picture in picture', 'calibration mask',mask,
          'No WeChat, call media, account, music playback or physical-device latency measurement.',flush=True)


if __name__=='__main__':
    try:main()
    except Exception as e:
        label=str(e) if isinstance(e,reader['ProbeError']) else type(e).__name__
        raise SystemExit('FAIL '+stage+' / '+label) from None
