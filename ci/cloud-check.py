"""Verify a real Android package upgrade and a second, empty emulator.
The only data routed through adb reverse is from our own generated fixture.
Do not print emulator screen text, player keys, JSON or exported bytes.
"""
import os,subprocess,time,re,secrets,hashlib,json,base64,socket,struct,sys
from pathlib import Path
pkg='cn.twoplay.arcade.unity'
if os.getenv('RUNNER_ENVIRONMENT')!='github-hosted' or os.getenv('ANDROID_SERIAL')!='emulator-5554':
    raise SystemExit('Hosted AVD required')

def adb(*args):
    return subprocess.check_output(['adb','-s','emulator-5554',*args],timeout=60,stderr=subprocess.DEVNULL).decode('utf-8','replace')
def sh(*args):return adb('shell',*args)
assert sh('getprop','ro.kernel.qemu').strip()=='1' or sh('getprop','ro.boot.qemu').strip()=='1'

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
    isolated()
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

root=Path(os.environ['RUNNER_TEMP'])
file=root/'scratch-handoff.json'
phase=sys.argv[2]
marker='{"qa_fixture":true,"levels_unlocked":[1,1,1,1,0,0,0,0,0,0,0,0]}'
assert phase in ('source','target','return')
assert sh('getprop','ro.build.version.sdk').strip()=='35'
assert sh('settings','get','global','airplane_mode_on').strip()=='1'
def isolated():
    for attempt in range(15):
        assert sh('settings','get','global','airplane_mode_on').strip()=='1'
        routes=set(re.findall(r'^default .*dev (wlan|rmnet|eth)',sh('ip','route','show','table','all'),re.M))
        if not routes:return
        if attempt==0:print('Restoring offline AVD after provisioning',sorted(routes),flush=True)
        sh('svc','wifi','disable')
        sh('svc','data','disable')
        time.sleep(1)
    raise RuntimeError('Emulator still has an external default route')
isolated()
assert Path.cwd()==root
assert __debug__

def transfer(step,archive=None):
    # Loopback only. The one-shot nonce covers each adb reverse connection.
    # Both sides enforce packet bounds and reject unrelated state.
    restart()
    nonce=secrets.token_hex(16)
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0))
        listener.listen(1)
        listener.settimeout(45)
        adb('reverse','tcp:31943','tcp:'+str(listener.getsockname()[1]))
        try:
            args=['adb','-s','emulator-5554','shell','am','instrument','-w','-e','phase',step,
                  '-e','nonce',nonce,'cn.twoplay.cloudprobe/.CloudFixture']
            with subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as proc:
                try:
                    listener.settimeout(1)
                    conn=None
                    for _ in range(45):
                        if proc.poll() is not None:break
                        try:conn,_=listener.accept();break
                        except socket.timeout:pass
                    if conn is None:raise RuntimeError('instrumentation did not connect')
                    with conn:
                        conn.settimeout(55)
                        def packet(n):
                            assert 0<n<=1500000
                            data=bytearray()
                            while len(data)<n:
                                part=conn.recv(n-len(data))
                                if not part:raise EOFError('Android test ended while reading archive')
                                data.extend(part)
                            return data
                        def frame():return json.loads(packet(struct.unpack('!I',packet(4))[0]))
                        assert frame()=={'nonce':nonce,'phase':step}
                        request={'nonce':nonce}
                        if step=='import':request.update(archive)
                        body=json.dumps(request,separators=(',',':')).encode()
                        assert 0<len(body)<=1500000
                        conn.sendall(struct.pack('!I',len(body))+body)
                        report=frame()
                        expected={'self','blade','size','sha256'}
                        if step=='export':expected.add('data')
                        assert set(report)==expected
                        user=json.loads(report['self'][1:])
                        assert user['name']=='莓果猫米露' and user['avatar']==7
                        assert re.fullmatch('[a-f0-9]{32}',user['key'])
                        assert report['blade']==marker
                        assert 0<report['size']<=1048576 and re.fullmatch('[0-9a-f]{64}',report['sha256'])
                        if step=='export':
                            raw=base64.b64decode(report['data'],validate=True)
                            assert len(raw)==report['size'] and hashlib.sha256(raw).hexdigest()==report['sha256']
                        else:
                            assert user==json.loads(archive['self'][1:])
                            if step in ('import','source-retained','target-reopen'):
                                assert report['sha256']==archive['sha256'] and report['size']==archive['size']
                        conn.sendall(b'\1')
                finally:
                    try:out=proc.communicate(timeout=12)[0]
                    except subprocess.TimeoutExpired:
                        proc.kill();proc.communicate()
                        raise RuntimeError('instrumentation timeout')
                    code=re.findall(rb'transfer=([A-Za-z0-9_-]+)',out)
                    if proc.returncode or code!=[b'ok'] or b'INSTRUMENTATION_CODE: -1' not in out:
                        raise RuntimeError('cloud-'+step+' '+str(code)[:260])
        finally:adb('reverse','--remove','tcp:31943')
    restart()
    return report

if phase=='source':
    assert not file.exists()
    uid=version(142)
    fixture('seed')
    sand(1)
    print('PASS source ci.142 native Unity level 2 and 5300 coins, confirmed twice',flush=True)
    assert 'Success' in adb('install','--no-streaming','-r','updated.apk')
    assert uid==version(145)
    sand(2)
    data=transfer('export')
    with file.open('x') as dst:json.dump(data,dst,separators=(',',':'))
    assert (file.stat().st_mode&0o777)==0o600
    print('PASS source ci.142 to ci.145 replacement kept UID, native wallet, level and opaque Blade marker',flush=True)
    print('PASS source verified Unity export checksum and size',flush=True)
elif phase=='target':
    assert version(145)
    data=json.loads(file.read_text())
    transfer('import',data)
    transfer('target-reopen',data)
    print('PASS fresh device empty destination, corrupt checksum refused, exact import, idempotent retry and cold read',flush=True)
    sand(3)
    transfer('played',data)
    print('PASS target ci.145 native Unity level 2 and 5300 coins, confirmed twice plus exact Blade marker',flush=True)
else:
    assert version(145)
    data=json.loads(file.read_text())
    transfer('source-retained',data)
    print('PASS original device reboot retained complete Unity bytes, original identity and opaque Blade marker',flush=True)
