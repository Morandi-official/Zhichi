"""Test a local, unpublished Day draft. No uploads, real media or accounts."""
import json,os,re,runpy,subprocess,sys,time
from pathlib import Path
from xml.etree import ElementTree as ET

ci=Path(__file__).resolve().parent
r=runpy.run_path(str(ci/'reader-check.py'))
adb,sh,check,wait,locate=[r[k] for k in ('adb','sh','check','wait_for','locate')]
bubble='cn.twoplay.dayprobe'
pickers={'com.android.providers.media.module','com.google.android.providers.media.module',
         'com.android.providers.media','com.android.providers.media.photopicker',
         'com.android.documentsui','com.google.android.documentsui'}
def setup():
    sh('pm','grant',bubble,'android.permission.RECORD_AUDIO')
    sh('cmd','appops','set',bubble,'SYSTEM_ALERT_WINDOW','allow')
    sh('am','start','-W','-n',bubble+'/.DayBubble')
    for _ in range(18):
        if 'FIXTURE_READY' in sh('logcat','-d','-v','raw','-s','DayProbe:I','*:S').splitlines():break
        time.sleep(.5)
    else:raise r['ProbeError']('fixture-not-ready')
    overlay()
    print('PASS separate overlay package and synthetic image',flush=True)

def overlay():
    # A mere grant does not prove the window is actually present.
    for _ in range(8):
        data=sh('dumpsys','window','windows')
        parts=re.split(r'(?m)^\s*Window #\d+',data)
        if any(('DayProbeBubble' in p or bubble in p) and ('APPLICATION_OVERLAY' in p or 'ty=2038' in p) and
               'mHasSurface=true' in p and 'isOnScreen=false' not in p for p in parts):return
        time.sleep(.35)
    raise r['ProbeError']('floating-window-not-visible')

def pick_image():
    path='/data/local/tmp/day-fixture-picker.xml'
    selected=False
    for attempt in range(12):
        time.sleep(.8)
        if r['foreground']():
            if selected:return
            continue
        try:
            sh('uiautomator','dump',path,soft=True)
            raw=adb('exec-out','cat',path,soft=True)
            root=ET.fromstring(raw[raw.index('<hierarchy'):raw.rindex('</hierarchy>')+12])
        except (ValueError,ET.ParseError):
            continue
        finally:sh('rm','-f',path,soft=True)
        tiles=[];ok=[];intro=[];classes=set()
        for node in root.iter('node'):
            if node.get('package') not in pickers or node.get('enabled')!='true':continue
            coords=list(map(int,re.findall(r'-?\d+',node.get('bounds',''))))
            if len(coords)!=4:continue
            x,y,u,v=coords
            if not (0<=x<u<=540 and 0<=y<v<=1200):continue
            label=(node.get('text','')+' '+node.get('content-desc','')).strip().lower()
            rid=node.get('resource-id','').split('/')[-1]
            classes.add(node.get('class',''))
            point=(str((x+u)//2),str((y+v)//2))
            if label in ('got it','知道了','ok','确定','continue','继续','allow','允许','明白了') and not selected:intro.append(point)
            if selected and (label in ('ok','choose','add','done','确定','完成','添加') or label.startswith('add (')):ok.append(point)
            tile=('thumbnail' in rid or 'dayfixture' in label or
                  re.search('photo taken|photo,|image taken|picture taken|照片|拍摄于',label) or
                  node.get('class')=='android.widget.ImageView' or
                  node.get('clickable')=='true' and abs((u-x)-(v-y))<30)
            if tile and min(u-x,v-y)>=90 and max(u-x,v-y)<295 and x<240 and y>110:
                tiles.append((y,x,point))
        print('CHECK picker candidates',len(tiles),len(ok),len(intro),len(classes),flush=True)
        if intro:point=intro[0]
        elif selected and ok:point=ok[0]
        elif tiles and not selected:point=min(tiles)[-1];selected=True
        else:continue
        if not r['foreground']():sh('input','tap',*point)
    raise r['ProbeError']('picker-no-return')

def test():
    rows=wait(lambda rows:locate(rows,'日常',True))
    r['tap'](rows,'日常',True)
    rows=wait(lambda rows:locate(rows,'发动态') or locate(rows,'记录这一刻…'))
    r['tap'](rows,'发动态' if locate(rows,'发动态') else '记录这一刻…')
    rows=wait(lambda rows:locate(rows,'照片') and locate(rows,'按住说话'))
    print('PASS day composer attached',flush=True)
    # Voice first, so both the synthetic audio and its play control must
    # survive round-trip to a separate system photo picker process.
    x,y=locate(rows,'按住说话')
    overlay()
    check(r['foreground']() and y>160,'voice-touch-area')
    sh('input','swipe',str(x),str(y),str(x),str(y),'2600')
    def voice(rows):return any('删除录音' in label for label,_,_ in rows) and any('秒语音' in label for label,_,_ in rows)
    def photo(rows):return any('移除照片' in label for label,_,_ in rows)
    rows=wait(lambda rows:voice(rows) and locate(rows,'照片'),seconds=30)
    print('PASS recorder touch and release produced a local clip under overlay',flush=True)
    overlay()
    check(locate(rows,'照片')[1]>160,'picker-touch-area')
    r['tap'](rows,'照片')
    pick_image()
    print('PASS system picker selected synthetic thumbnail',flush=True)
    rows=wait(lambda rows:voice(rows) and photo(rows),seconds=45)
    overlay()
    print('PASS image returned to same draft with voice intact',flush=True)
    r['tap'](rows,'删除录音')
    rows=wait(lambda rows:locate(rows,'按住说话') and photo(rows) and not voice(rows))
    r['tap'](rows,'移除照片')
    wait(lambda rows:locate(rows,'按住说话') and locate(rows,'照片') and not voice(rows) and not photo(rows))
    r['isolated']()
    print('PASS both attachments removed independently, draft never submitted',flush=True)

    exercise_call(voice,photo)

def marks():
    return sh('logcat','-d','-v','raw','-s','DayProbe:I','*:S').splitlines()

def live():
    sample=marks()
    time.sleep(.64)
    delta=marks()[len(sample):]
    check(any(s.startswith('MIC_LIVE_') for s in delta),'probe-input-not-live')
    return len(sample)

def monitor(until):
    # Android's optional counters, only for the tested package, never logs
    # any service output, session, client ID, text, UID, data or full trace.
    n=[0,0]
    while time.monotonic()<until:
        raw=sh('dumpsys','audio',soft=True,timeout=12)
        for row in raw.splitlines():
            if r['APP'] not in row or 'session:' not in row:continue
            m=re.search(r'\bsilenced\s*[:=]\s*(true|false)\b',row,re.I)
            if m:n[int(m[1].lower()=='true')]+=1
        del raw
        time.sleep(.15)
    return n

def exercise_call(voice,photo):
    from concurrent.futures import ThreadPoolExecutor
    r['guard']()
    print('CHECK start separate voice communication client after ordinary draft',flush=True)
    sh('am','start','-W','-n',bubble+'/.DayBubble','--ez','hold','true')
    for _ in range(25):
        if 'CALL_BACKGROUND' in marks() and r['foreground']():break
        time.sleep(.5)
    else:raise r['ProbeError']('probe-call-or-return')
    overlay()
    live()
    print('PASS probe voice source active, simulated communication mode',
          'MIC_LIVE_COMM' in marks(),flush=True)
    rows=wait(lambda rows:locate(rows,'按住说话') and locate(rows,'照片') and not photo(rows) and not voice(rows),seconds=26)
    check(locate(rows,'照片')[1]>160,'picture-button-under-overlay')
    start=live()
    r['tap'](rows,'照片')
    pick_image()
    rows=wait(lambda rows:photo(rows) and locate(rows,'按住说话') and not voice(rows),seconds=40)
    during=marks()[start:]
    live()
    check(sum(s.startswith('MIC_LIVE_') for s in during)>=5,'photo-without-live-input')
    print('PASS real system image picker under a separate active microphone, live observations',
          sum(s.startswith('MIC_LIVE_') for s in during),flush=True)
    overlay()
    x,y=locate(rows,'按住说话')
    check(r['foreground']() and y>160,'record-button-under-overlay')
    start=live()
    print('CHECK press Day recorder while communication owns mic',flush=True)
    muted=blocked=recording=False
    with ThreadPoolExecutor(max_workers=2) as pool:
        hold=pool.submit(sh,'input','swipe',str(x),str(y),str(x),str(y),'5200')
        states=pool.submit(monitor,time.monotonic()+5)
        time.sleep(.28)
        for _ in range(3):
            # Observe the actual WebView notice before it fades. Only fixed
            # boolean categories leave this process.
            txt=''.join(name for name,_,_ in r['screen']())
            muted|='系统已将本次录音静音' in txt
            blocked|=any(t in txt for t in ('麦克风暂不可用','请先结束通话','未获麦克风权限','录音被中断','麦克风启动超时'))
            recording|='松开结束' in txt
            if hold.done():break
        hold.result()
        samples=states.result()
    delta=marks()[start:]
    counts=[sum(s.startswith('MIC_'+flag+'_') for s in delta) for flag in ('LIVE','SILENCED','INACTIVE')]
    print('CHECK probe active, silenced, inactive observations',*counts,flush=True)
    print('CHECK optional client sound-enabled/silenced samples',*samples,flush=True)
    print('CHECK WebView recording, Android mute notice, busy notice',recording,muted,blocked,flush=True)
    check(sum(counts[:2])>=6,'probe-lost-on-voice')
    time.sleep(1)
    def settled(q):return photo(q) and (voice(q) or locate(q,'按住说话'))
    rows=wait(settled,seconds=24)
    overlay()
    if voice(rows):
        check(not (muted or blocked or samples[1]),'clip-despite-policy-block')
        print('PASS Android allowed local recording while another client was open; audio content untested',flush=True)
        r['tap'](rows,'删除录音')
        rows=wait(lambda q:photo(q) and not voice(q) and locate(q,'按住说话'))
    else:
        check(muted or blocked or samples[1],'no-policy-evidence')
        check(not any('删除录音' in name or '秒语音' in name for name,_,_ in rows),'residual-voice')
        print('PASS policy block left no pending clip and image stayed in draft',flush=True)
    r['tap'](rows,'移除照片')
    wait(lambda q:locate(q,'照片') and locate(q,'按住说话') and not photo(q) and not voice(q))
    r['isolated']()
    print('PASS draft cleared, no post or media uploaded',flush=True)

def run():
    r['guard']()
    sh('pm','grant',r['APP'],'android.permission.RECORD_AUDIO')
    with subprocess.Popen(['node',str(ci/'handoff-fixture.mjs'),str(ci.parent/'test-server')],
            env={'PATH':os.environ['PATH'],'HOME':str(Path.cwd()),'QA_SHARE':'false'},
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True) as server:
        routed=False
        try:
            ready=json.loads(server.stdout.readline())
            port=ready['port']
            check(type(port)==int and 1024<port<65536 and re.fullmatch('[a-zA-Z0-9]{12}',ready['code']),'fixture-unavailable')
            adb('reverse','--no-rebind','tcp:29443','tcp:'+str(port))
            routed=True
            runpy.run_path(str(ci/'transfer-ui.py'))['Transfer'](r).run(ready['code'])
            setup()
            test()
        finally:
            sh('am','force-stop',bubble,soft=True)
            if routed:adb('reverse','--remove','tcp:29443',soft=True)
            if server.poll() is None:
                server.stdin.write('stop\n');server.stdin.close()
                try:server.wait(timeout=6)
                except subprocess.TimeoutExpired:server.terminate()
if __name__=='__main__':
    try:run()
    except BaseException as e:
        import traceback
        msg=str(e) if isinstance(e,r['ProbeError']) else 'runner-exception'
        lines=[(Path(row.filename).name,row.lineno) for row in traceback.extract_tb(e.__traceback__)
               if Path(row.filename).resolve().parent==ci]
        print('CHECK error type and source',type(e).__name__,lines[-5:],flush=True)
        sys.exit('FAIL '+(msg if re.fullmatch(r'[a-z -]{1,55}',msg) else 'day-draft-test'))
