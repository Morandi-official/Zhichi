"""A private, AVD-only MediaSession exercises local controls across the real
WebView and binder. The player's own shared service is never redirected.
Only fixed event names and counts are emitted, never accessibility trees.
"""
import hashlib
import os
from pathlib import Path
import time


def inject(ci):
    assert os.environ.get('MEDIA_CASE')=='car'
    assert Path('private/host.txt').read_text()=='127.0.0.1:29443'
    folder=Path('android/src/cn/twoplay/arcade')
    java=(ci/'CarMiniFixture.java').read_bytes()
    assert hashlib.sha256(java).hexdigest()=='013f73fc5cbe81d7cd15afc84c5b276177586f2d71908596d00a664741ef288f'
    with (folder/'CarMiniFixture.java').open('xb') as out:out.write(java)
    manifest=Path('tools/bt/package.py')
    original=manifest.read_text()
    hook='<service android:name="com.netease.cloudmusic.service.AutomotiveService"'
    assert original.count(hook)==1
    manifest.write_text(original.replace(hook,
        '<service android:name="cn.twoplay.arcade.CarMiniFixture" android:process="cn.twoplay.arcade.unity.music" '
        'android:exported="false"/>\n        '+hook))
    session=folder/'CarSession.java'
    src=session.read_text()
    marker='return mini.status(host,new ComponentName(pkg,BROWSER),'
    assert src.count(marker)==1
    # Only the *local* miniature is injected. Preserve the real session,
    # actual RN player window, shared lease and screen handoff unchanged.
    session.write_text(src.replace(marker,
        'return mini.status(host,new ComponentName(pkg,CarMiniFixture.class.getName()),'))


def exercise(reader,ui):
    check,sh,app=reader['check'],reader['sh'],reader['APP']
    reader['guard']()
    check(os.environ.get('MEDIA_CASE')=='car' and os.environ.get('CONFIRM_OFFLINE_CAR')=='true','mini-scope')
    seen=None
    def await_mark(name):
        target='MINI_'+name
        deadline=time.monotonic()+14
        while time.monotonic()<deadline:
            log=sh('logcat','-d','-v','raw','-s','ZhichiCarMini:I','*:S',soft=True)
            if target in log.splitlines():
                print('PASS isolated MediaSession',target,flush=True)
                return
            time.sleep(.3)
        raise reader['ProbeError']('mini-command-'+name.lower())
    def locate(label):
        nonlocal seen
        deadline=time.monotonic()+23
        for attempt in range(9):
            if time.monotonic()>deadline:break
            check(reader['foreground'](),'mini-not-foreground')
            rows=list(ui['controls'](ui['probe']['ui'](),app))
            present={key:any(key in name for _,name,_ in rows) for key in
                     ('上一首','播放','暂停','下一首','网易云播放进度','网易云音乐','打开网易云音乐车机版')}
            flags=tuple(present.values())
            if seen!=flags:
                print('CHECK mini accessibility, transport/seek/entry',*flags,flush=True)
                seen=flags
            def matches(item,text):
                if label=='网易云播放进度':
                    return label in text or item.get('class')=='android.widget.SeekBar'
                return text==label or (label=='打开网易云音乐车机版' and label in text)
            found=[box for item,name,box in rows if matches(item,name) and box[3]-box[1]>=10 and box[2]-box[0]>=12]
            if len(found)==1 and 78<=found[0][1] and found[0][3]<=1088:return found[0]
            if attempt in (1,3,5) and rows and (found or label=='网易云播放进度' or not present['上一首']):
                # The card grows when the progress bar appears. Use the left
                # gutter to expose its lower edge without touching the range.
                check(reader['foreground'](),'mini-not-front')
                low=found and found[0][1]<78
                y1,y2=('673','958') if low else ('958','673')
                sh('input','swipe','42',y1,'42',y2,'480')
            time.sleep(.65)
        raise reader['ProbeError']('mini-control-missing')
    def operate(label,event):
        x,y,u,v=locate(label)
        check(reader['foreground'](),'mini-wrong-command-target')
        if event=='SEEK':
            check(u-x>=120,'mini-seek-clipped')
            sh('input','swipe',str(x+11),str((y+v)//2),str((x+u)//2),str((y+v)//2),'480')
        else:
            sh('input','tap',str((x+u)//2),str((y+v)//2))
        await_mark(event)
        time.sleep(.5)
    # Do not press any controls until the isolated service itself has replied.
    await_mark('READY')
    operate('暂停','PAUSE')
    operate('网易云播放进度','SEEK')
    operate('播放','PLAY')
    operate('下一首','NEXT')
    operate('上一首','PREVIOUS')
    locate('暂停')
    print('PASS miniature actions reached independent private service without playing audio',flush=True)
