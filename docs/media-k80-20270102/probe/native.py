"""Drive only the signed diagnostic instrumentation. Save numeric telemetry,
not logcat dumps. No permissions are granted by this runner."""
from pathlib import Path
import argparse,json,os,re,subprocess,sys,time,threading,shlex,queue,math,statistics
APP='cn.twoplay.arcade.unity'
CAMERA={'camera','high','sdr','front','frontdual','frontrotate','frontleave','frontmusic','frontresume','frontswitch','speedcall','speeddual'}
COMP=APP+'/cn.twoplay.arcade.MediaLabDriver'
def adb(*args,timeout=12):
    return subprocess.check_output(['adb',*args],stderr=subprocess.DEVNULL,timeout=timeout).decode('utf-8','replace').strip()
def snapshot():
    t=time.monotonic()
    out=adb('shell','dumpsys battery; dumpsys thermalservice | grep -Ei "Thermal Status:|mName=(SKIN|BATTERY|CPU|SOC)," | head -10; cat /proc/meminfo | head -4; cat /proc/pressure/memory 2>/dev/null | head -2; true')
    r={}
    for key,pattern in [('battery',r'\btemperature: (\d+)'),('level',r'\blevel: (\d+)'),('counter',r'Charge counter: (\d+)'),('mv',r'(?m)^\s*voltage: (\d+)'),('status',r'\bstatus: (\d+)'),('thermal',r'Thermal Status: (\d+)'),('availKB',r'MemAvailable:\s*(\d+)'),('psi10',r'some avg10=([\d.]+)')]:
        m=re.search(pattern,out)
        if m:r[key]=float(m[1])
    for kind in ['SKIN','BATTERY','CPU','SOC']:
        vals=[float(v) for v in re.findall(r'mValue=([0-9.]+), mType=\d+, mName='+kind+r',',out,re.I)]
        if vals:r['hal'+kind]=max(vals)
    r['pollMs']=round((time.monotonic()-t)*1000)
    return r

def device():
    raw=adb('shell','dumpsys package '+APP+' | grep -E "versionCode=|versionName=|android.permission.CAMERA: granted|android.permission.RECORD_AUDIO: granted"')
    v=re.search(r'\bversionCode=(\d+)',raw)
    if not v:raise ValueError('Package')
    name=re.search(r'\bversionName=([0-9.]+-ci\.[0-9]+)\s',raw+'\n')
    return dict(build=int(v[1]),version=name[1] if name else 'unknown',camera='android.permission.CAMERA: granted=true' in raw,mic='android.permission.RECORD_AUDIO: granted=true' in raw)
def focus():
    out=adb('shell','dumpsys window | grep -E "isKeyguardShowing=|mCurrentFocus=|mFocusedApp=|mShowingLockscreen="')
    if 'isKeyguardShowing=true' in out or 'mShowingLockscreen=true' in out:return 'locked'
    if 'permissioncontroller' in out or 'com.miui.securitycenter' in out or ('com.lbe' in out and 'PermissionsActivity' in out):return 'permission'
    if 'MediaLabActivity' in out:return 'lab'
    if APP in out:return 'app'
    if 'com.android.browser' in out:return 'browser'
    if re.search('launcher|com.miui.home',out):return 'home'
    return 'other'
def availability():
    # Only count owners. No names, call data or camera stream metadata.
    a=adb('shell','dumpsys audio | grep -i "actual mode" | head -1 || true')
    s=adb('shell','dumpsys media.camera | head -24 | sed -n "/Active Camera Clients:/,/Allowed user/p" | grep -c "Camera ID:" || true')
    if re.search(r'\bMODE_(?!NORMAL\b)[A-Z_]+',a):return 'audioBusy'
    if s.isdecimal() and int(s)>0:return 'cameraBusy'
    return 'idle'
def wait_ready():
    if stop_requested():return False
    state=availability()
    if state!='idle':
        print('PhoneState',state,flush=True)
        return False
    if focus()=='locked' and 'mWakefulness=Asleep' in adb('shell','dumpsys power | grep mWakefulness= || true'):
        adb('shell','input keyevent KEYCODE_WAKEUP')
        time.sleep(.68)
    return not stop_requested()
def at_device():
    return round(float(adb('shell','cat /proc/uptime').split()[0])*1000)
def codec_names(pid):
    # Only active codec component names for this instrumentation process.
    # No device-wide media logs, file descriptors, file names or handles.
    if not str(pid).isdecimal():return []
    cmd=("dumpsys media.resource_manager | awk -v want="+str(int(pid))+
        " 'tolower($1)==\"pid:\"{on=(int($2)==want);next} "
        "tolower($1)~/^(logs?:|eventlog:|metrics:)/{exit} on{print}' | "
        "grep -ioE '(c2|omx)[.][a-zA-Z0-9_.-]{1,60}(encoder|decoder)' | head -12 || true")
    return sorted(n.lower() for n in adb('shell',cmd).splitlines() if
                  re.fullmatch(r'(?i)(?:c2|omx)[.][a-z0-9_.-]{1,60}(?:encoder|decoder)',n))
def system(pid,full,mem="local",media=False):
    value=snapshot();value['elapsed']=at_device()
    if pid:
        value.update(cpu_read(pid))
        t0=time.monotonic()
        if full and mem!='none':
            info=adb('shell','dumpsys meminfo '+('--local ' if mem=='local' else '')+str(pid)+' | grep -E "TOTAL PSS:|TOTAL RSS:|^ *TOTAL +"')
            for k in ('PSS','RSS'):
                m=re.search('TOTAL '+k+r':\s*(\d+)',info)
                if m:value[k]=int(m[1])
        value['memMs']=round((time.monotonic()-t0)*1000)
        t1=time.monotonic()
        value['codec']=codec_names(pid) if media and full else []
        value['codecMs']=round((time.monotonic()-t1)*1000)
        for name,f in [('cpuKHz','scaling_cur_freq'),('maxKHz','cpuinfo_max_freq'),('capKHz','scaling_max_freq')]:
            if not full and name!='cpuKHz':continue
            try:
                freq=adb('shell','cat /sys/devices/system/cpu/cpufreq/policy*/'+f+' 2>/dev/null')
                value[name]=[int(v) for v in freq.splitlines() if v.isdecimal()][:8]
            except subprocess.CalledProcessError:pass
    return value
def read_stage(record):
    if len(record)>3000:return
    m=re.fullmatch(r'I/ZMediaLab\s*\(\s*(\d+)\):\s*(.*)',record)
    if not m:return
    words=m[2].strip().split()
    if not words or words[0] not in {'ARMED','TEST','CAM','HIGH','READY','PERMISSION','BEGIN','END','HITCH','SRC','TX','RX','S','G','L','MARK','FAIL','CLOSED','CODEC','PLAN','EVENT','BROWSE','BENC','BDEC','BUDGET','PANEL','PROBE','SEED','COLD','LIMIT','SYNC'}:return
    row={'event':words[0]}
    for word in words[1:]:
        key,sep,v=word.partition('=')
        if sep!='=' or not re.fullmatch('[a-zA-Z0-9_]{1,38}',key):return
        if re.fullmatch(r'-?[0-9]{1,18}',v):row[key]=int(v)
        elif key in {'stage','mode','code','kind','codec','impl'} and re.fullmatch('[a-zA-Z][a-zA-Z0-9_.-]{0,60}',v):row[key]=v
        else:return
    return int(m[1]),row
def layers(video=False):
    ids=adb('shell','dumpsys SurfaceFlinger --list | grep -F MediaLabActivity || true').splitlines()
    out=[]
    for s in ids:
        # Newer Android builds wrap the layer name in RequestedLayerState{...}.
        if 'ActivityRecord' in s or 'InputConsumer' in s or 'Bounds' in s:continue
        if video:
            # Only a named independent SurfaceView from this test Activity.
            # Never fall back to the main app buffer when a layer is absent.
            pat=r'SurfaceView(?: - |\[)'+re.escape(APP)+r'/(?:cn\.twoplay\.arcade\.)?MediaLabActivity\]?(?:\(BLAST\))?#\d{1,10}\b'
            matches=re.findall(pat,s)
            for label in matches:
                if label not in out:out.append(label)
            continue
        m=re.search(re.escape(APP)+r'/(?:cn\.twoplay\.arcade\.)?MediaLabActivity#\d{1,10}\b',s)
        if m and m[0] not in out:out.append(m[0])
    # MIUI may retain older animation leashes for several seconds.
    # Prefer the newest exact app layer, never deduce a frame from display Hz.
    return sorted(out,key=lambda x:int(x.rsplit('#',1)[1]),reverse=True)[:8]
def times(label):
    value=adb('shell','dumpsys SurfaceFlinger --latency '+shlex.quote(label))
    rows=[r.split() for r in value.splitlines()]
    return sorted({int(n[1]) for n in rows if len(n)==3 and n[1].isdecimal() and 0<int(n[1])<2**62})
def pct(a,p):return round(sorted(a)[max(0,math.ceil(len(a)*p/100)-1)],3) if a else None

PAUSE=Path(__file__).with_name('pause.flag')
def stop_requested():
    return PAUSE.is_file()
def stop_lab():
    try:
        # Back is intercepted by our instrumented Activity. Do not send
        # an input event to another app if the phone was taken back.
        adb('shell','dumpsys window | grep -E "mCurrentFocus=.*cn[.]twoplay[.]arcade[.]unity/.*MediaLabActivity" >/dev/null && input keyevent 4 || true')
    except (OSError,subprocess.SubprocessError):pass

def cpu_read(pid):
    # Cumulative jiffies. Android shell can expose the app totals even if
    # per-thread counters are restricted. Never persist process identities.
    out=adb('shell','cat /proc/'+str(int(pid))+'/stat 2>/dev/null; head -1 /proc/stat 2>/dev/null; true')
    d={}
    for row in out.splitlines():
        if row.startswith(str(pid)+' ') and ')' in row:
            fields=row.rsplit(')',1)[1].split()
            if len(fields)>=22 and all(fields[i].isdecimal() for i in [11,12,21]):
                d.update(procTicks=int(fields[11])+int(fields[12]),rssPages=int(fields[21]))
        if row.startswith('cpu '):
            a=row.split()[1:9]
            if len(a)==8 and all(x.isdecimal() for x in a):
                t=sum(int(x) for x in a);d.update(allTicks=t,busyTicks=t-int(a[3])-int(a[4]))
    return d

class SurfaceSamples:
    def __init__(self,kind,write):
        self.kind=kind
        self.write=write
        self.label=self.last_label=None
        self.end=self.first=self.total=self.lost=self.changes=self.empty=0
        self.gaps=[];self.early=[];self.steady=[]
        self.pre=set();self.initial=None
    def names(self):
        if self.kind=='second':
            out=adb('shell','dumpsys SurfaceFlinger --list | grep -F ZhichiLabShareStage || true')
            pat=r'SurfaceView(?: - |\[)ZhichiLabShareStage\]?(?:\(BLAST\))?#\d{1,10}\b'
            return sorted(set(re.findall(pat,out)),key=lambda k:int(k.rsplit('#',1)[1]),reverse=True)[:4]
        if self.kind!='shared':
            return layers(self.kind=='overlay')
        out=adb('shell','dumpsys SurfaceFlinger --list | grep -F ZhichiLabShare || true')
        return list(dict.fromkeys(re.findall(r'\bZhichiLabShare(?:\(BLAST\))?#\d{1,10}\b',out)))[:4]
    def startup(self):
        values=times(self.initial) if self.initial else []
        if not values:
            for candidate in self.names():
                ts=times(candidate)
                if ts and (not values or ts[-1]>values[-1]):
                    self.initial=candidate
                    values=ts
        if values:self.pre.update(values)
    def boundary(self,mono,age):
        if not self.pre or not mono:return
        epoch=mono-age*1000000
        a=sorted(v for v in self.pre if epoch<=v<mono)
        if not a:return
        g=[(n-p)/1e6 for p,n in zip(a,a[1:])]
        self.write(dict(event='PROBE',kind='initialsf',stage=self.kind,firstus=round((a[0]-epoch)/1000),
          n=len(a),meanus=round(sum(g)*1000/len(g)) if g else None,maxus=round(max(g)*1000) if g else None,
          p50us=round(pct(g,50)*1000) if g else None,p95us=round(pct(g,95)*1000) if g else None,p99us=round(pct(g,99)*1000) if g else None,
          gt200=sum(t>200 for t in g),gt400=sum(t>400 for t in g)))
    def read(self,mono,seconds):
        stamps=times(self.label) if self.label else []
        if not stamps or stamps[-1]<=self.end or mono and stamps[-1]<mono:
            latest=max(self.end,mono-1)
            self.label=None
            for candidate in self.names():
                ts=times(candidate)
                if ts and ts[-1]>latest:
                    latest=ts[-1]
                    self.label,stamps=candidate,ts
            if not self.label:
                self.empty+=1
                return
        if mono:stamps=[v for v in stamps if mono<=v<mono+seconds*1000000000]
        if not stamps:return
        if not self.end and not mono:self.end=stamps[-1]
        new=[v for v in stamps if v>self.end]
        if not new:return
        self.empty=0
        if self.last_label!=self.label:
            self.changes+=1
            self.last_label=self.label
        continuous=not self.end or self.end in stamps
        if not continuous:
            self.lost+=1
            self.write(dict(event='frameCoverageGap',surface=self.kind,us=(new[0]-self.end)//1000))
        part=([self.end] if self.end and continuous and self.total else [])+new
        dg=[(y-x)/1e6 for x,y in zip(part,part[1:]) if y>x]
        self.gaps.extend(dg)
        if mono:
            for x,y in zip(part,part[1:]):
                (self.early if y-mono<10000000000 else self.steady).append((y-x)/1e6)
                if y-x>200000000:
                    self.write(dict(event='HITCH',stage=self.kind+'Present',t=round((y-mono)/1e6),gapus=round((y-x)/1000)))
        if not self.total:self.first=new[0]
        self.end=new[-1]
        self.total+=len(new)
        self.write(dict(event='surfaceFlinger',surface=self.kind,n=len(new),first=round(new[0]/1e6,3),last=round(new[-1]/1e6,3),
              t=round((self.end-mono)/1e6) if mono else None,max=pct(dg,100),gt200=sum(x>200 for x in dg),gt400=sum(x>400 for x in dg)))
    def finish(self,view):
        g=self.gaps
        if not g:return
        for phase,items in enumerate((self.early,self.steady),1):
            if items:self.write(dict(event='PROBE',kind='segment',stage='sf_'+self.kind,phase=phase,n=len(items),meanus=round(sum(items)*1000/len(items)),
                p50us=round(pct(items,50)*1000),p95us=round(pct(items,95)*1000),p99us=round(pct(items,99)*1000),maxus=round(max(items)*1000),gt200=sum(x>200 for x in items),gt400=sum(x>400 for x in items)))
        self.write(dict(event=('shared' if self.kind=='second' else self.kind)+'Windows',surface='shared' if self.kind in ('shared','second') else view if self.kind=='overlay' else 'window',
            generations=self.changes,lostWindows=self.lost,intervals=len(g),sampleMs=round(sum(g),3),count=self.total,span=round((self.end-self.first)/1e6,3),
            p50=pct(g,50),p95=pct(g,95),p99=pct(g,99),max=pct(g,100),gt200=sum(x>200 for x in g),gt400=sum(x>400 for x in g)))

def observe(a,tag,mode,height,rate,host,seconds,stamp,profile):
    directory=Path('runs');directory.mkdir(exist_ok=True)
    path=directory/(tag+'.jsonl')
    if path.exists():raise FileExistsError()
    if not wait_ready():return False
    before=device()
    if before['build']!=a.build or COMP not in adb('shell','pm list instrumentation '+APP):raise RuntimeError('Build')
    if a.path in ('mixed','direct') and (mode not in ('sdr','high') or a.build<200):raise ValueError('TimingOnly')
    if a.path in ('burst','paced') and (mode not in ('speedcall','speeddual') or a.build<202):raise ValueError('FastOnly')
    view=getattr(a,'view','')
    scene=getattr(a,'scene','')
    if (view or scene) and a.build<203:raise ValueError('TestBuild')
    slot=getattr(a,'slot',0)
    sweep=getattr(a,'sweep',0)
    wire=getattr(a,'wire','')
    if wire and (a.build<209 or scene!='browser'):raise ValueError('WebViewRoute')
    if a.build<219 and (mode in ('frontresume','frontswitch') or wire=='series' or sweep in (17,20,21,22) or (mode=='frontrotate' and scene=='browser')):raise ValueError('FixtureVersion')
    if mode=='frontswitch' and (scene!='browser' or seconds<20):raise ValueError('SwitchScene')
    if mode=='frontresume' and (scene or seconds<20):raise ValueError('ResumeScene')
    if wire=='series' and seconds<52:raise ValueError('RecoveryWindow')
    if mode=='shareonly' and (a.build<=214 or stamp or getattr(a,'pair',None) or getattr(a,'bridge',0) or scene not in ('','browser')):raise ValueError('NoCall')
    video_layer=view in ('layer','share','native','twins','layers') and mode!='shareonly'
    if sweep and (a.build<209 or sweep>=10 and a.build<216):raise ValueError('FixtureVersion')
    if scene in ('bt','xt') and (a.build<209 or mode not in ('frontdual','browse') or seconds<22 or stamp or getattr(a,'pair',None)):raise ValueError('LocalRailOnly')
    if a.build>=215 and scene=='drift':raise ValueError('NoRaceFixture')
    if scene=='drift' and (sweep>5 or a.build<209 or mode not in ('front','mini') or stamp or getattr(a,'pair',None)):raise ValueError('LocalRaceOnly')
    if view=='layers' and (a.build<218 or scene or mode not in ('browse','frontdual') or stamp or getattr(a,'pair',None) or getattr(a,'bridge',0)):raise ValueError('PanelLayers')
    if (sweep>=16 or wire in ('fifo','fifoResume')) and a.build<218:raise ValueError('FixtureVersion')
    if view=='twins' and (a.build<208 or scene or mode not in ('frontdual','browse','shareonly') or stamp):raise ValueError('TwinLayer')
    if slot and (a.build<208 or scene or mode not in ('frontdual','browse','shareonly')):raise ValueError('PresentationTime')
    if (view=='native' or a.path=='motion') and a.build<205:raise ValueError('MotionBuild')
    if view=='native' and stamp:raise ValueError('TextureStampOnly')
    if a.path=='motion' and (height!=720 or rate!=60 or mode not in ('front','frontdual','frontmusic','frontleave','frontrotate','frontswitch','frontresume')):raise ValueError('FrontMotionOnly')
    if view=='layer' and (stamp or mode in ('resume','music','share','frontmusic','frontleave')):raise ValueError('OverlayConflict')
    if view=='share' and mode not in ('frontdual','speeddual','browse'):raise ValueError('ShareLayer')
    policy=getattr(a,'policy','')
    if policy and (a.build<200 or a.seed):raise ValueError('Policy')
    if mode in CAMERA:
        if stamp or getattr(a,'bridge',0) or getattr(a,'pair',None):raise ValueError()
        if not before['camera']:
            print('NeedsCameraPermission',flush=True)
            return False
    foreground=a.build>198 and not getattr(a,'legacy',False)
    screen=focus()
    prior_lab=screen=='permission' and mode not in ('camera','high','sdr') and 'MediaLabActivity' in adb('shell','dumpsys activity activities | grep MediaLabActivity || true')
    if not prior_lab and screen not in ('app','browser','home','lab'):
        print('PhoneState',screen,flush=True)
        return False
    # Activity launch from an idle background package was aborted by this ROM.
    # Use its normal public launcher first. Never change system permissions.
    if not foreground and (prior_lab or screen in ('browser','home')):
        launched=adb('shell','am','start','-W','-n',APP+'/cn.twoplay.arcade.MainActivity',timeout=30)
        time.sleep(.8)
        if 'Status: ok' not in launched or focus()!='app':
            print('AppNotForeground',flush=True)
            return False
    start=time.monotonic()
    lock=threading.Lock()
    def write(d):
        with lock:
            with path.open('a',encoding='utf8') as f:f.write(json.dumps(dict(pc=round(time.monotonic()-start,3),**d),separators=(',',':'))+'\n')
    baseline=system(None,False)
    if baseline.get('battery',420)>=420 or baseline.get('thermal',3)>=3:
        print('ThermalHold',flush=True);return False
    write(dict(event='start',mode=mode,size=height,rate=rate,host=host,stamp=stamp,profile=profile,seconds=seconds,usb=bool(getattr(a,'bridge',0) or getattr(a,'pair',None)),link=getattr(a,'link',''),light=a.light,warmSF=getattr(a,'warm_sf',False),mem=a.mem,noSF=a.no_sf,noMedia=getattr(a,'no_media',True),view=view,scene=scene,slot=slot,sweep=sweep,wire=wire,refresh=a.refresh,load=a.load,path=a.path,policy=policy,seed=a.seed,preview=a.preview,state=before,system=baseline))
    print('Start',tag,mode,height,rate,host,flush=True)
    options=dict(mode=mode,size=height,rate=rate,host=host,seconds=seconds,stamp=stamp,profile=profile)
    if foreground:options['foreground']=1
    if getattr(a,'pair',None):
        if before['build']<204 or mode in CAMERA or mode=='route' or stamp and mode!='pure':raise ValueError('SyntheticOnly')
        if not re.fullmatch('[0-9a-f]{32}',a.pair) or getattr(a,'bridge',0):raise ValueError('Pairing')
        options.update(pair=a.pair)
    if getattr(a,'bridge',0):
        if before['build']<193 or not 1024<=a.bridge<=65535 or mode in ('camera','high','sdr'):raise ValueError()
        options.update(bridge=a.bridge)
    if policy:options.update(policy=policy)
    if view:options['view']=view
    if scene:options['scene']=scene
    if wire:options['wire']=wire
    if slot:options['slot']=slot
    if sweep:options['sweep']=sweep
    if a.seed:options.update(seed=a.seed)
    if a.preview==0:options.update(preview=0)
    if a.refresh:options['refresh']=a.refresh
    if a.load:options['load']=a.load
    if a.path:options['path']=a.path
    command=['adb','shell','am','instrument','-w']
    for k,v in options.items():
        if not re.fullmatch('[A-Za-z0-9]+',str(v)):raise ValueError('NonemptyArgument')
        command.extend(['-e',k,str(v)])
    command.append(COMP)
    log=subprocess.Popen(['adb','logcat','-b','main','-v','brief','-T','1','-s','ZMediaLab:I','*:S'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    records=queue.Queue()
    def reader():
        for b in log.stdout:
            data=read_stage(b.decode('ascii','ignore').strip())
            if data:records.put(data)
    threading.Thread(target=reader,daemon=True).start()
    time.sleep(.22)
    while not records.empty():records.get_nowait()
    if stop_requested():log.terminate();log.wait(4);return False
    run=subprocess.Popen(command,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    pid=None;began=closed=None;success=last=False;poll=0;systemAt=0;sampleAt=0
    surfaces=[SurfaceSamples('overlay' if video_layer else 'app',write)]
    if mode=='shareonly' and view=='twins':surfaces=[]
    if view=='layers':surfaces.append(SurfaceSamples('second',write))
    if view=='twins':surfaces.append(SurfaceSamples('shared',write))
    if video_layer and (scene=='browser' or mode in ('frontleave','frontmusic','resume','frontresume')):surfaces.append(SurfaceSamples('app',write))
    safe=False;mono=0;cancelled=False;prior={}
    failures=0;step=0;waiting=0;armedPid=0;startupAt=0
    try:
        while True:
            elapsed=time.monotonic()-start
            if not cancelled and stop_requested():
                write(dict(event='cancelled'));cancelled=True
                if not closed:stop_lab()
            if cancelled and not pid and elapsed>3 and not closed:break
            if elapsed>seconds+56+waiting:
                print('Overtime',tag,flush=True);write(dict(event='timeout'));break
            while not records.empty():
                p,r=records.get_nowait();ev=r['event']
                if ev=='ARMED' and foreground and cancelled:continue
                if ev=='ARMED' and foreground and not pid and not armedPid:
                    armedPid=p
                    write(r)
                    launch=adb('shell','am','start','-n',APP+'/cn.twoplay.arcade.MainActivity',timeout=15)
                    if 'Error:' in launch:raise RuntimeError('VisibleLaunch')
                    continue
                if armedPid and p!=armedPid:continue
                if not pid and armedPid and ev=='FAIL':
                    write(r);print('LaunchFailed',r.get('code'),flush=True)
                if not pid and ev=='TEST' and r.get('mode')==mode and r.get('height')==height:
                    pid=p
                if p!=pid:continue
                write(r)
                if ev=='PROBE' and r.get("kind")=="usbsocket" and r.get("ready")==1 and getattr(a,'pair',None):
                    a.openpair()
                if ev=='PERMISSION':
                    waiting=600
                    print('CameraPermissionRequested',flush=True)
                if ev=='BEGIN':
                    began=r.get('elapsed');mono=r.get('mono',0)
                    for sf in surfaces:sf.boundary(mono,r.get('age',0))
                    waiting=math.ceil(max(0,elapsed-5))
                if ev=='END':
                    last=True
                if ev=='CLOSED':closed=time.monotonic();success=r['ok']==1
                if ev in ('FAIL','TEST','CAM','HIGH','CODEC','BROWSE','BENC','BDEC','END','CLOSED','MARK') or (ev=='S' and r.get('sec',0)%60==0):
                    print(ev,' '.join(k+'='+str(v) for k,v in r.items() if k!='event' and (ev!='S' or k in ('sec','sensor','encout','sink','remote','bview'))),flush=True)
            if pid is None and elapsed>=12 and run.poll() is None:
                check=adb('shell','dumpsys activity starter | grep mLastStartActivityResult || true')
                if re.search(r'mLastStartActivityResult=102\b',check):
                    print('LaunchAborted',flush=True)
                    write(dict(event='runnerError',code='launchAborted'))
                    break
            if run.poll() is not None:
                if not poll:poll=time.monotonic()
                if time.monotonic()-poll>.65:break
            if closed and time.monotonic()-closed>6:break
            if getattr(a,'warm_sf',False) and pid and not began and not closed and elapsed>=startupAt and not a.no_sf:
                startupAt=elapsed+.8
                try:
                    for sf in surfaces:
                        if sf.kind!='app':sf.startup()
                except (OSError,subprocess.SubprocessError,ValueError):pass
            if pid and not closed and began and not last and not a.light:
                try:
                    if elapsed>=systemAt:
                        state=system(pid,step%3==0,a.mem,not getattr(a,'no_media',True));step+=1
                        if state.get('battery',420)>=420 or state.get('thermal',3)>=3:
                            if not cancelled:stop_lab()
                            cancelled=True;write(dict(event='thermalHold'))
                        dt=state['elapsed']-prior.get('elapsed',state['elapsed'])
                        if dt>0 and 'procTicks' in state and 'procTicks' in prior:
                            state['appPct']=round((state['procTicks']-prior['procTicks'])*1000/dt,2)
                        if prior and 'allTicks' in state and 'allTicks' in prior and state['allTicks']>prior['allTicks']:
                            state['cpuPct']=round((state['busyTicks']-prior['busyTicks'])*100/(state['allTicks']-prior['allTicks']),2)
                        prior=state
                        write(dict(event='system',state=state,t=state['elapsed']-began))
                        systemAt=elapsed+(10 if seconds>=120 else 5)
                    if not a.no_sf and elapsed>=sampleAt and mode not in ('camera','high','sdr'):
                        sampleAt=elapsed+(.60 if all(x.empty<4 for x in surfaces) else 1.0)
                        for sf in surfaces:
                            if sf.empty<4 or video_layer or mode=='shareonly' and step%3==1:sf.read(mono,seconds)
                    failures=0
                except (OSError,subprocess.SubprocessError,ValueError):
                    failures+=1
                    if failures>=4:write(dict(event='observerInterrupted'));break
            time.sleep(.09)
        if run.poll() is not None:
            data=run.stdout.read(32000).decode('utf8','ignore')
            safe=bool(re.search(r'(?m)^INSTRUMENTATION_RESULT: status=complete\s*$',data))
            if not safe:
                code=next((x for x in ('INSTRUMENTATION_FAILED','SecurityException','Process crashed','ClassNotFoundException','No instrumentation component supplied','device offline','device not found','no devices','closed','INSTRUMENTATION_ABORTED','incomplete','Permission Denial','Process died') if x in data),'MissingResult')
                print('Runner',code,flush=True);write(dict(event='runnerError',code=code))
        for sf in surfaces:sf.finish(view)
        ok=bool(success and last and safe and not cancelled)
        write(dict(event='finished',ok=ok,stats=last,closed=success,runner=safe,system=system(None,False)))
        print('Complete' if ok else 'Incomplete',tag,flush=True)
        return ok
    finally:
        if not closed and run.poll() is None and pid:stop_lab()
        for proc in (log,run):
            if proc.poll() is None:proc.terminate()
            try:proc.wait(3)
            except subprocess.TimeoutExpired:pass
        if run.poll() is None:print('RunnerPending',flush=True)
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('tag')
    ap.add_argument('--build',required=True,type=int)
    ap.add_argument('--modes',default='pure')
    ap.add_argument('--rates',default='1080p30')
    ap.add_argument('--hosts',default='1')
    ap.add_argument('--rounds',type=int,default=1)
    ap.add_argument('--seconds',type=int,default=18)
    ap.add_argument('--refresh',type=int,choices=[0,60,90,120,144],default=0)
    ap.add_argument('--load',type=int,choices=[0,30,60,90,120],default=0)
    ap.add_argument('--path',default='',choices=['','surface','canvas','off','full','small','mixed','direct','clocked','burst','paced','motion'])
    ap.add_argument('--seed',type=int,choices=[0,450,650,850,900,1200,1500,1800,2400,3000],default=0)
    ap.add_argument('--view',choices=['','panel','layer','share','native','twins','layers'],default='')
    ap.add_argument('--sweep',type=int,default=0,choices=range(0,23))
    ap.add_argument('--wire',default='',choices=['','good','weak','dip','resume','fifo','fifoResume','series'])
    ap.add_argument('--slot',type=int,default=0,choices=[0,8,12,16,20,24,28,32,36,40,48,56,65])
    ap.add_argument('--scene',choices=['','browser','bt','xt','player','drift','blade','ice'],default='')
    ap.add_argument('--policy',default='',choices=['','device','fixed','metered'])
    ap.add_argument('--preview',type=int,choices=[0,1],default=1)
    ap.add_argument('--stamp',type=int,choices=[0,1],default=0)
    ap.add_argument('--profile',choices=['plain','observe'],default='observe')
    media=ap.add_mutually_exclusive_group()
    media.add_argument('--no-media',action='store_true',dest='no_media')
    media.add_argument('--poll-media',action='store_false',dest='no_media',help='Reproduce observer overhead only')
    ap.set_defaults(no_media=True)
    ap.add_argument('--no-sf',action='store_true')
    ap.add_argument('--warm-sf',action='store_true')
    ap.add_argument('--mem',choices=['local','none','original'],default='local')
    ap.add_argument('--legacy',action='store_true')
    ap.add_argument('--light',action='store_true')
    ap.add_argument('--continue-scenarios',action='store_true')
    a=ap.parse_args()
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,50}',a.tag) or not 5<=a.seconds<=1260 or not 1<=a.rounds<=8:raise ValueError('Options')
    modes=a.modes.split(',');rates=a.rates.split(',');hosts=a.hosts.split(',')
    if any(x not in ('camera','high','sdr','front','frontdual','frontrotate','frontleave','frontmusic','frontresume','frontswitch','speedcall','speeddual','pure','mini','resume','rotate','music','share','soak','flash','browse','sender','route','shareonly') for x in modes):raise ValueError()
    if any(not re.fullmatch('(1080|720)p(30|60|90|120|144)',x) for x in rates) or not set(hosts).issubset({'0','1'}):raise ValueError()
    if any(x in CAMERA-{'high','camera'} for x in modes) and a.build<=198:raise ValueError()
    if a.build<=189 and (a.seed or not a.preview or a.refresh or a.load or a.path or any(int(x.split('p')[1])>60 for x in rates if x!='720p120') or ('720p120' in rates and 'high' not in modes)):raise ValueError()
    def suitable(m,r):
        if m in ('frontrotate','frontleave','frontmusic'):return a.build>=200 and int(r.split('p')[1])<=60
        if m=='sdr':return a.build>=200 and r in ('1080p30','1080p60','720p60')
        if m=='route':return a.build>=202 and r in ('720p30','1080p30')
        if m=='high':return r=='720p120'
        if m in ('speedcall','speeddual'):return r in ('720p30','720p60','720p90','720p120')
        return int(r.split('p')[1])<=60 or (m not in CAMERA and a.build>189)
    items=[(m,r,int(h)) for m in modes for r in rates for h in hosts if suitable(m,r)]
    if not items:raise ValueError()
    total=0
    for n in range(a.rounds):
        for i in range(len(items)):
            mode,rate,host=items[(i+n)%len(items)]
            height,hz=map(int,rate.split('p'))
            label=f'{a.tag}-{n+1}-{mode}-{rate}-{host}'
            if stop_requested():sys.exit(3)
            ok=observe(a,label,mode,height,hz,host,a.seconds,a.stamp,a.profile)
            if not ok and not a.continue_scenarios:sys.exit(2)
            if ok:total+=1
            time.sleep(1.25)
    print('Recorded',total,'of',len(items)*a.rounds)
if __name__=='__main__':
    try:main()
    except Exception as e:
        tb=e.__traceback__
        while tb.tb_next:tb=tb.tb_next
        print('ObserverError',type(e).__name__,tb.tb_lineno)
        sys.exit(1)
