"""Rebuild the Jan 1 device handoff from whitelisted numerical observations."""
from pathlib import Path
import collections,json,math,statistics,runpy,re,csv,io
ROOT=Path(__file__).resolve().parent.parent
RUN=ROOT/'runs'
BASE=runpy.run_path(str(ROOT/'probe/report.py'))
D=BASE['dec'];med=BASE['med'];delta=BASE['delta'];counter=BASE['counter'];tail=BASE['tail_counter']
CAM={'camera','high','sdr','front','frontdual','frontrotate','frontleave','frontmusic','frontresume','frontswitch','speedcall','speeddual'}
TIMING={'camera','high','sdr'}
def val(x,scale=1):
    return x/scale if type(x) in (int,float) else None
def sample(x,keys):
    return ' / '.join(D(x.get(k)) for k in keys.split())
def many(x):
    return ' / '.join(D(n) for n in x)
def burst(a,keys):
    return many(med(x.get(k) for x in a) for k in keys.split())
def shift(a,b,key,d=1):return ' → '.join(D(val(s.get(key),d)) for s in (a,b))
def raw(filename):
    with filename.open(encoding='utf-8') as f:
        return [json.loads(t) for t in f if t.endswith('}\n') or t.endswith('}')]
def deltaRate(rows,key,scale=1):return val(counter(rows,key),scale)
def codecSize(rows):
    return '、'.join(dict.fromkeys(str(q['frameWidth'])+'×'+str(q['frameHeight']) for q in rows if q.get('frameWidth') and q.get('frameHeight'))) or '未测'
def pints(x):
    return max((s for s in x if isinstance(s,(float,int))),default=None)
def table(columns,lines):
    if not lines:return ''
    assert len(columns)==len(lines[0])
    def row(vals):
        assert len(vals)==len(columns)
        return '| '+' | '.join(str(x).replace('|','／').replace('\n',' ') for x in vals)+' |'
    return '\n'.join([row(columns),row(['---']*len(columns)),*(row(l) for l in lines)])+'\n'
def section(name,content):
    return '<details><summary>'+name+'</summary>\n\n'+content+'\n</details>\n'
def write_csv(path,rows):
    if not rows:return
    keys=list(dict.fromkeys(k for r in rows for k in r))
    with path.open('w',newline='',encoding='utf-8-sig') as f:
        writer=csv.DictWriter(f,fieldnames=keys)
        writer.writeheader()
        for row in rows:writer.writerow({k:(round(v,5) if isinstance(v,float) else v) for k,v in row.items()})
def loadrows():
    o=[]
    for p in sorted(RUN.glob("*.jsonl")):
        with p.open(encoding='utf8') as f:line=f.readline()
        if not line or '"build":' not in line or 'event' not in line:continue
        meta=json.loads(line)
        if meta.get('state',{}).get('build',0)<207 or meta.get('event')!='start':continue
        if not re.fullmatch('[a-zA-Z0-9_-]{1,120}',p.stem):continue
        try:r=BASE['native_item'](p)
        except json.JSONDecodeError:continue
        if r:o.append(r)
    return o
def single(o):
    tx,rx=o['TX'],o['RX'];ss=o['sys'];e=o['end'];c=o['cam'];b=o['browse']
    sec=e.get('ms',0)/1000
    g=o['g']
    aux=[s for s in ss if s.get('elapsed')];volt=med([s.get('mv') for s in ss])
    title=o['file'];tag=title.rsplit('-',4)[0]
    if not re.fullmatch(r'[a-zA-Z0-9_-]+',title):raise ValueError('invalid label')
    events=raw(RUN/(title+'.jsonl'))
    probes=[x for x in events if x['event']=='PROBE']
    def firstField(kind,field):return next((i[field] for i in probes if i.get("kind")==kind and field in i),None)
    af=next((x for x in events if x['event']=='overlayWindows'),{})
    def observed(t):
        return next((i.get('age') for i in probes if i.get('kind')=='first' and i.get('stage')==t),None)
    def delayChange(x,key):
        return x[-1][key]-x[0][key] if len(x)>=2 and key in x[0] and key in x[-1] else None
    def deviceState(k,scale=1):return val(pints(s.get(k) for s in ss),scale)
    def valOnly(v):return v if v is not None and v>=0 else None
    netMa=val(med(s.get('ua') for s in o['tests']),1000)
    m=o['mode'];loss=delta(rx,'packetsLost');n=delta(rx,'packetsReceived')
    pct=100*loss/(loss+n) if n and loss!=None else None
    measured=next((x for x in reversed(o['RX']) if x.get('frameHeight')),None)
    param=dict(file=title,tag=tag,build=o['build'],mode=m,route='摄像头计时' if m in TIMING else 'USB 合成双端' if o.get('usb') else '真前摄单机回环' if m in CAM else '合成单机回环',
        initiator='无' if m in TIMING else '手机发起' if o['host'] and o.get('usb') else '手机应答' if o.get('usb') else '发送端发起' if o['host'] else '发送端应答',
        experimentPath=o.get('path',''),view=o.get('view',''),scene=o.get('scene',''),requestedPanel=o.get('refresh'),requestedLoad=o.get('load'),preview=o.get('preview'),requested=f"{o['size']}p{o['rate']}",policy=o.get('policy',''),seedKbps=val(o['hint'].get('bps'),1000) if o.get('policy','') else o.get('seed',0),seedApplied=o['hint'].get('ok'),seconds=sec,
        cameraSize=f"{c.get('w')}×{c.get('h')}" if c else None,cameraFpsSetting=c.get('fps'),cameraPreferred=c.get('primary'),
        frameDurationMs=med(s['frameNs']/1e6 for s in o['tests'] if s.get('frameNs',0)>0),
        txFormats=codecSize(tx),rxFormats=codecSize(rx),finalRx=codecSize([measured]) if measured else None,encoderOpens=len(o['changes']) or None,
        txCodec=next((x['codec'] for x in tx if x.get('codec') not in ('unknown',None)),None),
        implementations='、'.join(o['codecs']) or None,txFps=counter(tx,'framesSent'),rxFps=counter(rx,'framesReceived'),
        txRtpEncFps=counter(tx,'framesEncoded'),rxRtpDecFps=counter(rx,'framesDecoded'),
        txKbps=deltaRate(tx,'bytesSent',125),rxKbps=deltaRate(rx,'bytesReceived',125),
        txPackets=delta(tx,'packetsSent'),rxPackets=n,packetsLost=loss,lossPercent=pct,rtx=delta(tx,'retransmittedPacketsSent'),
        queueMeanPacketMs=BASE['quotient'](tx,'totalPacketSendDelayUs','packetsSent'),
        bufferMeanFrameMs=BASE['quotient'](rx,'jitterBufferDelayUs','jitterBufferEmittedCount'),
        encodeMeanMs=BASE['quotient'](tx,'totalEncodeTimeUs','framesEncoded'),
        decodeMeanMs=BASE['quotient'](rx,'totalDecodeTimeUs','framesDecoded'),
        browseSize=f"{b.get('w')}×{b.get('h')}" if b else None,browseSetting=b.get('fps'),browseMax=b.get('capacity'),
        browseKbps=e.get('bBytes')*8/(1000*sec) if sec and e.get('bBytes') and o['build']>=203 and m!='frontleave' else None,
        browseCountedBytes=e.get('bBytes') if b else None,browseBytesComplete=int(o['build']>=203) if b else None,
        browseBusy=e.get('busy'),skips=e.get('skip'),connectedEvents=e.get('connected'),disconnectEvents=e.get('disconnect'),
        warmDisplayMaxMs=val(o['cold'].get('remote',{}).get('maxus'),1000),warmGt400=o['cold'].get('remote',{}).get('gt400'),
        firstReadyMs=o['ready'].get('age'),batteryStartC=val(ss[0].get('battery'),10),batteryEndC=val(ss[-1].get('battery'),10),
        peakC=val(pints(s.get('battery') for s in ss),10),peakThermal=pints(s.get('thermal') for s in ss),
        currentNetMa=val(med(s.get('ua') for s in o['tests']),1000),voltageMv=volt,
        batteryStartPct=ss[0].get('level'),batteryEndPct=ss[-1].get('level'),peakPssMiB=val(pints(s.get('PSS') for s in ss),1024),
        lowFreeMiB=min((s['availKB']/1024 for s in ss if s.get('availKB')),default=None),
        panelHz=','.join(map(str,o['panel'])) or None,observedWindowFrames=o['af'].get('count'),windowCoverageMisses=o['af'].get('lostWindows'),
        observedClocks=' / '.join(f"{min(vals)}–{max(vals)}" for vals in zip(*(s['cpuKHz'] for s in ss if s.get('cpuKHz')))) or None,
        capsReported=any(s.get('capKHz') for s in ss),stamp=o.get('stamp',0),renderFailures=o['mark'].get('invalid'))
    param.update(cameraOutput=firstField('burst','impl'),captureAeMin=firstField('result','min'),captureAeMax=firstField('result','max'),
        publicCeiling=max((x['max'] for x in probes if x.get('kind')=='normalrange'),default=None),
        captureProfile=' / '.join(sorted(set(str(x['h'])+'p'+str(x['fps']) for x in probes if x.get('kind')=='profile'))) or None,
        publicCodecMinNs=firstField('minframe','codecNs'),publicTexMinNs=firstField('minframe','texNs'),
        resultEis=firstField('result','eis'),resultScene=firstField('result','scene'),capturedSdr=c.get('sdr'),repeatedPts=firstField('burstdone','repeated'),
        policyEstimateBps=firstField('policy','bps'),actualSeedBps=o['hint'].get('bps'),rtcFramesLost=delta(rx,'framesDropped'),
        freezes=delta(rx,'freezeCount'),requestsKey=delta(rx,'pliCount'),nacks=delta(rx,'nackCount'),
        firstCamEncAfterLaunchMs=observed('cameraenc'),sensorObservedMs=observed('sensor'),encoderFirstMs=observed('encout'),
        decoderFirstMs=observed('decout'),updateFirstMs=observed('remote'),firstBrowseViewMs=observed('bview'),
        browseEncName=next((x.get('impl') for x in events if x['event']=='BENC'),None),
        browseDecName=next((x.get('impl') for x in events if x['event']=='BDEC'),None),
        renderSinks=o['mark'].get('total'),repeatMarks=o['mark'].get('repeat'),
        cpuPeakC=deviceState('halCPU'),socPeakC=deviceState('halSOC'),skinPeakC=deviceState('halSKIN'),
        batteryNetMw=netMa*volt/1000 if netMa!=None and volt!=None else None,
        chargeDeltaUah=delayChange(ss,'counter'),batteryStatus=ss[0].get('status'),
        rotationCount=sum(x.get('kind')=='rotate' for x in o['events']),pauseCount=sum(x.get('kind')=='pause' for x in o['events']),
        resumeCount=sum(x.get('kind')=='resume' for x in o['events']),exitShareCount=sum(x.get('kind')=='leave' for x in o['events']))
    def measuredFps(row):
        return 1000*row['intervals']/row['sampleMs'] if row.get('sampleMs') else None
    def pct(v,p):
        q=sorted(i for i in v if type(i) in (int,float))
        return q[max(0,math.ceil(len(q)*p)-1)] if q else None
    param.update(overlayFps=measuredFps(af),overlaySpanMs=af.get('span'),overlayLost=af.get('lostWindows'),
                 windowFps=measuredFps(o['af']),windowSpanMs=o['af'].get('span'),
                 networkValid=firstField('link','v'),netCell=firstField('link','cell'),netWifi=firstField('link','wifi'),
                 netVpn=firstField('link','tunnel'),netUpClass=firstField('link','up'),
                 netChanges=sum(v.get('kind')=='link' for v in probes)-1 if firstField('link','present')!=None else None,
                 fastDecoder=firstField('fastdecode','impl'),fastHW=firstField('fastdecode','hw'),
                 fastLow=firstField('fastdecode','low'),fastSkipped=firstField('faststop','skipped'),
                 fastNominal=firstField('burstformat','fps'),txAvcHW=next((r.get('hw') for r in o['caps'] if r.get('enc')),None),
                 rxAvcHW=next((r.get('hw') for r in o['caps'] if not r.get('enc')),None),
                 rttMedianMs=val(pct([u.get('rttUs') for u in tx],.5),1000),
                 rttP95Ms=val(pct([u.get('rttUs') for u in tx],.95),1000),
                 rttMaxMs=val(pints(u.get('rttUs') for u in tx),1000),transportVia=pints(u.get('via') for u in tx),
                 transportSwaps=delta(tx,'swaps'),transportDiscard=delta(tx,'pair_packetsDiscardedOnSend'),
                 relayRXJitterPeakMs=val(pints(u.get('jitterUs') for u in rx),1000),
                 rxNetworkLossPeak=pints(u.get('packetsLost') for u in rx),
                 txInitialReconfigs=sum(x.get('age',0)<o['begin'].get('age',0) for x in o['changes']) if o['changes'] else None)
    for k in ('p50','p95','p99','max','gt200','gt400'):
        param['overlay_'+k]=af.get(k);param['window_'+k]=o['af'].get(k)
    audio=[x for x in probes if x.get('kind')=='audio']
    if audio:
        for phase in range(4):
            rows=[r for r in audio if r.get('phase')==phase]
            if not rows:continue
            for field in ('bt','mode','endpoint','controlOriginal','callKeys','voiceSame','musicSame'):
                param['audio'+str(phase)+field]='-'.join(str(t) for t in sorted(set(v[field] for v in rows if field in v)))
    for k,v in o['fps'].items():param[k+'Fps']=v
    if m in ('music','frontmusic') and sec:
        switched=next((x.get('t') for x in o['events'] if x.get('kind')=='leave'),None)
        if switched and switched<sec*1000:
            param.update(leaveAtMs=switched,
              musicSurfaceBeforeFps=g.get('surface',{}).get('n',0)*1000/switched,
              textureAfterFps=g.get('remote',{}).get('n',0)*1000/(1000*sec-switched),
              combinedDisplayFps=sum(g.get(k,{}).get('n',0) for k in ['surface','remote'])/sec)
    if m=='frontleave' and b:
        switched=next((x.get('t') for x in o['events'] if x.get('kind')=='leave'),None)
        if switched:
            for k in ('browsein','browseout','boutdec','bview'):
                param[k+'BeforeFps']=g.get(k,{}).get('n',0)*1000/switched
            if o['build']>=203 and e.get('bBytes'):param['browseKbps']=e['bBytes']*8/switched
    page=next((x for x in probes if x.get('kind')=='page'),{})
    if page.get('ms'):
        for field in ('ms','bad','keys','binary','duplicate','txFailed','rxFailed','preferHw','w','h','target','blackout','peakBytes','recoveryUs','writerDrops'):
            param['web_'+field]=page.get(field)
        param['webKbps']=page['bytes']*8/page['ms']
        for d in probes:
            if d.get('kind')=='webstage':
                k='web_'+d['stage']
                if d['stage'] in ('packet','arrival','decoded','drawn','raf','jsIn','decodeIn','sink'):param[k+'Fps']=d['n']*1000/page['ms']
                for f in ('meanus','p50us','p95us','p99us','maxus','gt200','gt400'):param[k+'_'+f]=d.get(f)
    for k in ('texture','encout','decout','remote','bview'):
        if k in g:param['tail'+k+'Fps']=tail(o,k)
    for k in ('sensor','texture','remote','surface','bview'):
        if k not in g:continue
        for label in ('meanus','p50us','p95us','p99us','maxus','gt200','gt400'):
            param[k+'_'+label]=g[k].get(label)
    for k,d in o['l'].items():
        for field in ('n','meanus','p50us','p95us','p99us','maxus','unmatched'):param[k+'_'+field]=d.get(field)
    param['repeatMarks']=o['mark'].get('repeated')
    param['fixture']=o.get('link') or None
    param['overlayGenerations']=af.get('generations')
    param['overlayPct']=100*af['sampleMs']/(1000*sec) if af.get('sampleMs') and sec else None
    param['overlayFullWindowFps']=af['count']/sec if af.get('count') and sec else None
    sf=next((x for x in events if x['event']=='sharedWindows'),{})
    param['sharedFps']=measuredFps(sf)
    param['sharedFullWindowFps']=sf['count']/sec if sf.get('count') and sec else None
    param['sharedPct']=100*sf['sampleMs']/(1000*sec) if sf.get('sampleMs') and sec else None
    for k in ('p50','p95','p99','max','gt200','gt400','lostWindows','generations'):
        param['shared_'+k]=sf.get(k)
    a=[x['active'] for x in probes if x.get('kind')=='actualLayer' and 'active' in x]
    param['layerLive']=sum(a) if a else None
    param['layerChecks']=len(a) or None
    param['wire']=o.get('wire') or ('good' if o.get('scene')=='browser' else None)
    param['slotMs']=o.get('slot')
    param['sweep']=o.get('sweep')
    for k in ('cpuPct','appPct'):
        param[k]=med(s.get(k) for s in ss)
        param[k+'Max']=pints(s.get(k) for s in ss)
    caps=[min(c/m for c,m in zip(s['capKHz'],s['maxKHz']) if m>0) for s in ss if s.get('capKHz') and s.get('maxKHz') and any(s['maxKHz'])]
    param['minClockLimitPct']=min(caps)*100 if caps else None
    param['peakRssMiB']=val(pints(s.get('RSS') for s in ss),1024)
    param['requestedMotion']=int(o.get('path')=='motion')
    param['motionOffered']=firstField('motion','offered')
    param['motionActive']=firstField('motion','active')
    param['managerNames']=' / '.join(o['components']) or None
    param['warmSf']=int(bool(o.get('warmSF')))
    param['sourceRejectedPts']=firstField('sourcepts','rejected')
    param['preRollMs']=o['begin'].get('age')
    param['webMissingFrames']=firstField('panelqueue','lost')
    param['webPeakPending']=firstField('panelqueue','pendingMax')
    for kind,keys in [('sensorbatch','n advance one two four other regress invalid repeated reqLo reqHi aeLo aeHi changes'),('btbusy','full drawing notDue')]:
        for field in keys.split():param[kind+'_'+field]=firstField(kind,field)
    param['sensorFrameStepFps']=param['sensorbatch_advance']/sec if sec and param.get('sensorbatch_advance') else None
    param['windowPct']=100*o['af']['sampleMs']/(1000*sec) if o['af'].get('sampleMs') and sec else None
    param['overlayContent']=('share' if o.get('view')=='share' else 'call') if param['overlayFps'] else None
    param['webRenderTarget']='video' if o.get('sweep')==12 else 'webgl' if o.get('sweep') in (4,13) else 'offscreen' if o.get('sweep') in (11,14) else 'canvas' if page else None
    for label in ['browsein','browseout','encin','encout','decin','decout','texture','submit','enctime','cameraenc','fastdec','texclock','sensor','bgpu','bavc']:
        if label in g:
            param[label+'Repeated']=g[label].get('repeated')
            for fld in ['meanus','p50us','p95us','p99us','maxus','gt200','gt400']:param[label+'_'+fld]=g[label].get(fld)
    # A sequence gap from the sender or from a coalesced render is not network packet loss.
    for a1,a2,label in [('packet','arrival','linkDifference'),('decoded','drawn','drawDifference')]:
        def frames(l):return next((v['n'] for v in probes if v.get('kind')=='webstage' and v['stage']==l),None)
        n1,n2=frames(a1),frames(a2)
        if n1!=None and n2!=None:param[label]=n1-n2
    if m=='shareonly':
        param['route']='共享单路合成回环'
        param['initiator']='无'
        param['hasOnlyShare']=firstField('sharealone','active')
        for k in ['disconnectEvents','connectedEvents','txFps','rxFps','txKbps','rxKbps','lossPercent','txPackets','rxPackets','requestsKey','nacks','txCodec','encoderOpens']:param[k]=None
    param['earlyLayoutLayer']=firstField('actualLayer','active')
    param['cameraBridgeEncoder']=firstField('burst','impl')
    param['cameraBridgeDecoder']=firstField('fastdecode','impl')
    param['firstCameraRecordPtsMs']=observed('enctime')
    param['cameraBridgeHardware']=firstField('fastdecode','hw')
    param['cameraPTSRepeated']=g.get('enctime',{}).get('repeated')
    param['definedSensorFps']=int('sensor' in g)
    param['webCapable']=firstField('panelenv','decoder')
    param['usbCalibrations']=sum(x.get('event')=='SYNC' for x in events) if o.get('usb') else None
    if o.get('path')=='motion' and 'sensor' not in g:param['sensorFps']=None
    param['sensorFrameDurationNs']=med(s.get('frameNs') for s in o['tests'] if s.get('frameNs',0)>0)
    param['rxFormatChanges']=sum(a.get('frameWidth')!=b.get('frameWidth') for a,b in zip(rx,rx[1:]) if a.get('frameWidth') and b.get('frameWidth'))
    for stage in ('encin','encout','decin','decout','remote','texture','bview'):
        param[stage+'MaxAtMs']=g.get(stage,{}).get('maxAt')
    # A known time is available only if a measured gap straddles resume.
    delays=[hit['t']-r['t'] for r in o['events'] if r.get('kind')=='resume'
            for hit in o['events'] if hit.get('stage')=='remote' and hit.get('event')=='HITCH' and
            hit['t']-hit['gapus']/1000<=r['t']<=hit['t']]
    rail=[r for r in probes if r.get('kind')=='rail']
    if rail:
        param['railTries']=len(rail)
        param['railHits']=sum(r.get('hit',0) for r in rail)
        param['railOverlap']=sum(r.get('menuEnd',0)>r.get('pageLeft',0) for r in rail)
        param['railMinDp']=min(r.get('dp100',0) for r in rail)/100
    car=next((r for r in reversed(probes) if r.get('kind')=='drive'),None)
    if car:
        for field in ('cars','track','length','gates','starMs','moving','taps','turn','slide','up','result','places','recap','draws','steps','span','tap95us','maxus','gt200','gt400'):
            param['race_'+field]=car.get(field)
    if delays:param['resumeToTextureMs']=max(delays)
    for stage,sample in g.items():
        for fld in ['n','gaps','meanus','p50us','p95us','p99us','maxus','maxAt','repeated','gt200','gt400']:
            if fld in sample:param[stage+'_'+fld]=sample[fld]
    return param

def group(r):
    return (r['build'],r['tag'],r['mode'],r['requested'],r['initiator'])
def phases(o):
    for k,window in [('g','frame-gap'),('l','processing'),('cold','pre-roll')]:
        for name,d in o[k].items():
            count=d.get('gaps') if k=='g' else d.get('n')
            ms=d.get('ms',0)
            yield dict(file=o['file'],window=window,stage=name,n=d.get('n'),repeated=d.get('repeated'),maxAtMs=d.get('maxAt'),samples=count,unmatched=d.get('unmatched'),
                fps=o['fps'].get(name) if k=='g' else None,
                meanMs=val(d.get('meanus'),1000),p50Ms=val(d.get('p50us'),1000),p95Ms=val(d.get('p95us'),1000),
                p99Ms=val(d.get('p99us'),1000),maxMs=val(d.get('maxus'),1000),gt200=d.get('gt200'),gt400=d.get('gt400'))
    events=raw(RUN/(o['file']+'.jsonl'))
    for d in events:
        if d['event'] not in ('appWindows','overlayWindows','sharedWindows') or not d.get('intervals'):continue
        yield dict(file=o['file'],window='compositor',stage=d.get('surface','window'),n=d.get('count'),samples=d.get('intervals'),
                   unmatched=d.get('lostWindows'),fps=1000*d['intervals']/d['sampleMs'],meanMs=d['sampleMs']/d['intervals'],
                   p50Ms=d['p50'],p95Ms=d['p95'],p99Ms=d['p99'],maxMs=d['max'],gt200=d['gt200'],gt400=d['gt400'])
    for d in events:
        if d.get('kind')=='first':
            yield dict(file=o['file'],window='initial-callback',stage=d.get('stage'),firstMs=d.get('age'))
        if d.get('kind')!='webstage':continue
        page=next((x for x in events if x.get('kind')=='page'),{})
        isframe=d['stage'] in ('packet','arrival','decoded','drawn','raf','jsIn','decodeIn','sink')
        yield dict(file=o['file'],window='web-gap' if isframe else 'web-latency',stage=d['stage'],n=d['n'],samples=d.get('samples'),maxAtMs=d.get('maxAt'),
                   fps=d['n']*1000/page['ms'] if isframe and page.get('ms') else None,
                   meanMs=val(d.get('meanus'),1000),p50Ms=val(d.get('p50us'),1000),p95Ms=val(d.get('p95us'),1000),
                   p99Ms=val(d.get('p99us'),1000),maxMs=val(d.get('maxus'),1000),gt200=d.get('gt200'),gt400=d.get('gt400'))
    for d in events:
        if d.get('kind')=='initialsf':
            yield dict(file=o['file'],window='compositor-startup',stage=d.get('stage'),n=d.get('n'),firstMs=val(d.get('firstus'),1000),
                       meanMs=val(d.get('meanus'),1000),p50Ms=val(d.get('p50us'),1000),p95Ms=val(d.get('p95us'),1000),p99Ms=val(d.get('p99us'),1000),
                       maxMs=val(d.get('maxus'),1000),gt200=d.get('gt200'),gt400=d.get('gt400'))
        if d.get('kind')!='segment' or d.get('phase') not in (0,1,2):continue
        samples=d.get('n') if d['phase'] else max(0,d.get('n',0)-1)
        yield dict(file=o['file'],window=['web-startup','first-10s','after-10s'][d['phase']],stage=d['stage'],samples=samples,
                   firstMs=val(d.get('firstus'),1000),meanMs=val(d.get('meanus'),1000),p50Ms=val(d.get('p50us'),1000) if d['phase'] else None,
                   p95Ms=val(d.get('p95us'),1000) if d['phase'] else None,p99Ms=val(d.get('p99us'),1000) if d['phase'] else None,
                   maxMs=val(d.get('maxus'),1000) if samples else None,gt200=d.get('gt200'),gt400=d.get('gt400'))
def nearest(items,t):
    return min(items,key=lambda v:abs(v.get('t',0)-t)) if items else {}
def incidents(o):
    ready=o['begin'].get('age',0)
    opened=[dict(ch,t=ch['age']-ready) for ch in o['changes'] if 'age' in ch]
    systems=[s for s in raw(RUN/(o['file']+'.jsonl')) if s['event']=='system']
    for s in o['events']:
        if s['event']!='HITCH':continue
        t=s['t'];gap=s['gapus']/1000
        mid=t-gap/2;z=nearest(opened,mid)
        env=nearest(systems,mid);stat=env.get('state',{})
        q=nearest(o['tests'],mid);tx=nearest(o['TX'],mid);rx=nearest(o['RX'],mid)
        nearby=nearest([x for x in o['events'] if x.get('event')=='EVENT'],mid)
        def by(rows,key):
            pts=[r for r in rows if key in r and mid-1800<r['t']<=mid+1200]
            return delta(pts,key)
        yield dict(file=o['file'],stage=s['stage'],gapMs=gap,fromMs=t-gap,toMs=t,nearEncoderMs=z.get('t'),
                   nearestEvent=nearby.get('kind'),eventAtMs=nearby.get('t'),eventWithin=int(t-gap<=nearby['t']<=t) if nearby else None,
                   nearEncoderInsideGap=int(t-gap<=z['t']<=t) if z else None,
                   width=z.get('w'),height=z.get('h'),encoderKbps=z.get('kbps'),nearIntervalEndMs=q.get('t'),
                   **{k:q.get(k) for k in ['sensor','texture','submit','encin','encout','decin','decout','sink','remote','browseout','boutdec','bview']},
                   sentInWindow=by(o['TX'],'framesSent'),recvInWindow=by(o['RX'],'framesReceived'),
                   receivedLostInWindow=by(o['RX'],'packetsLost'),
                   rtPacketsInWindow=by(o['TX'],'retransmittedPacketsSent'),nacks=by(o['RX'],'nackCount'),keyRequests=by(o['RX'],'pliCount'),
                   sendQueueUs=by(o['TX'],'totalPacketSendDelayUs'),discard=by(o['TX'],'pair_packetsDiscardedOnSend'),
                   rttUs=tx.get('rttUs'),swaps=by(o['TX'],'swaps'),encoderCause=tx.get('cause'),targetBps=tx.get('targetBitrate'),
                   estimatedLinkBps=tx.get('available'),jitterUs=rx.get('jitterUs'),
                   nearSystemMs=env.get('t'),temperatureC=val(stat.get('battery'),10),thermal=stat.get('thermal'),
                   pssMiB=val(stat.get('PSS'),1024),freeMiB=val(stat.get('availKB'),1024),clocksKHz=' / '.join(map(str,stat.get('cpuKHz',[]))),
                   probeCostMs=stat.get('pollMs'),mediaPollMs=stat.get('codecMs'))
def cases(all_rows):
    for o in all_rows:
        name=o['file']
        local=raw(RUN/(name+'.jsonl'))
        if not local:continue
        terminated=local[-1].get('event')=='finished'
        def event(rows,key):
            return next((x for x in rows if x.get('event')==key),{})
        fail=event(local,'FAIL').get('code') or event(local,'runnerError').get('code')
        if not terminated and not fail:fail='unclosed'
        if fail=='Process crashed' and o['build']==208:fail='DriverClassNotFound'
        if fail:fail=re.sub(r'[^A-Za-z0-9_-]','_',fail)
        edge=RUN/(name+'-edge.jsonl')
        remote=raw(edge) if edge.exists() else []
        final=event(remote,'complete');transport=event(remote,'transport');clean=event(remote,'counts')
        browser=event(remote,'failure')
        def probe(k,field):
            return next((x.get(field) for x in local if x.get('kind')==k),None)
        status='complete' if o['ok'] and (not o.get('usb') or final) else 'incomplete'
        yield dict(file=name,build=o['build'],mode=o['mode'],status=status,
                   localError=fail if fail and re.fullmatch('[a-zA-Z0-9_-]{1,40}',fail) else None,
                   stamp=o['stamp'],usb=int(bool(o.get('usb'))),appConnected=o['end'].get('connected'),
                   phase=probe('usbfailed','phase'),fixtureEndpointClass=probe('usbendpoint','dynamic'),
                   fixtureLocalClient=probe('labice','client'),fixtureRelayCandidate=probe('usbdescription','relay'),
                   pcHandshake=transport.get('challenge'),phoneAlloc=transport.get('phoneAlloc'),edgeAlloc=transport.get('edgeAlloc'),
                   cleanupRoutes=clean.get('removed'),newRoutes=clean.get('paths'),
                   peerEnded=int(bool(final)) if remote else None,peerFailure=int(bool(browser)) if remote else None,
                   panelReady=probe('panelready','ready'),panelResult=probe('panelready','result'),
                   secure=probe('panelenv','secure'),webDecoder=probe('panelenv','decoder'),cameraMotionActive=probe('motion','active'))
def duplex(o):
    path=RUN/(o['file']+'-edge.jsonl')
    if not path.is_file() or not o.get('usb'):return
    a=raw(path)
    def result(k):return next((x for x in a if x.get('event')==k),{})
    peer=result('complete')
    if not peer:return
    first=peer['first'];last=peer['last'];counter=peer['counts'];wire=result('transport')
    samples=peer.get('samples') or [first,last]
    mobile=raw(RUN/(o['file']+'.jsonl'))
    sync=[x for x in mobile if x.get('event')=='SYNC']
    def change(key):
        if key not in first or key not in last:return
        return last[key]-first[key]
    def fmt(rows,prefix):
        return ' → '.join(dict.fromkeys(str(v[prefix+'frameWidth'])+'×'+str(v[prefix+'frameHeight']) for v in rows if v.get(prefix+'frameWidth') and v.get(prefix+'frameHeight')))
    rxPkts=change('rx_packetsReceived');loss=change('rx_packetsLost');ms=peer.get('nearMs')
    def bit(key):
        v=change(key)
        if v!=None and ms:return v*8/ms
    trial=dict(file=o['file'],build=o['build'],mode=o['mode'],phoneOffer=o['host'],requested=f"{o['size']}p{o['rate']}",
               simulated=o.get('link'),edgeSeedKbps=peer.get('edgeSeed',0),mobileSeedBps=o['hint'].get('bps'),measuredWindowMs=ms,
               edgeTxFormats=fmt(samples,'tx_'),edgeRxFormats=fmt(samples,'rx_'),edgeTxKbps=bit('tx_bytesSent'),edgeRxKbps=bit('rx_bytesReceived'),
               edgeTxCodec=last.get('txCodec'),edgeRxCodec=last.get('rxCodec'),
               edgeSourceFps=counter.get('src_frames_fps'),edgeCanvasSubmittedFps=peer['tx'].get('fps'),edgeEncodedFps=counter.get('tx_framesEncoded_fps'),
               edgeSentFps=counter.get('tx_framesSent_fps'),edgeReceivedFps=counter.get('rx_framesReceived_fps'),edgeDecodedFps=counter.get('rx_framesDecoded_fps'),
               edgeRvfCallbackFps=peer['display'].get('fps'),edgeMissingCallbacks=peer['missed'],edgeDropped=counter.get('rx_framesDropped'),edgeFreezeCount=counter.get('rx_freezeCount'),
               edgePackets=rxPkts,edgeLost=loss,edgeLossPercent=(loss*100/(loss+rxPkts) if rxPkts and loss!=None and rxPkts+loss>0 else None),
               edgeRetransmit=counter.get('tx_retransmittedPacketsSent'),edgeTxKeys=change('tx_keyFramesEncoded'),
               edgeDisconnect=peer.get('disconnected'),edgeInvalidMarks=peer.get('invalid'),phoneInvalidMarks=o['mark'].get('invalid'),phoneRepeatMarks=o['mark'].get('repeated'),
               edgeMinRttMs=peer['clock'][0],edgeEndRttMs=peer['clock'][2],edgeCalibrationDriftMs=peer['clock'][4],
               phoneClockRttMaxMs=val(pints(t.get('rttus') for t in sync),1000),phoneOffsetRangeMs=val(pints(t.get('widthus') for t in sync),1000),
               phoneOffsetChangeAbsMs=val(pints(abs(t['changeus']) for t in sync if 'changeus' in t),1000))
    for k in ('encodeMs','senderQueueMs','decodeMs','jitterBufferMs','rxProcessMs'):trial['edge_'+k]=counter.get(k)
    for suffix in ('Blackout','Packets','Delivered','QueueDropped','Late'):
        for side in ('phone','edge'):trial[side+suffix+'AtRelay']=wire.get(side+suffix,0)
    for k in ('n','mean','p50','p95','p99','max','gt200','gt400'):
        trial['edgeGap_'+k]=peer['display']['gap'].get(k)
        trial['edgeSenderGap_'+k]=peer['tx']['gap'].get(k)
        trial['edgeToPhone_'+k]=o['l'].get('visible',{}).get(k) if k in ('n','gt200','gt400') else val(o['l'].get('visible',{}).get(k+'us'),1000)
        trial['phoneToEdge_'+k]=peer['marker'].get(k) if o.get('stamp') and peer['marker']['n'] else None
    trial['edgeMaxGapAtMs']=peer['display'].get('maxAt')
    trial['phoneMaxGapAtMs']=o['g'].get('remote',{}).get('maxAt')
    return trial

def detail(ok,rows):
    out=ROOT/'jan-data'
    out.mkdir(exist_ok=True)
    write_csv(out/'trials.csv',rows)
    write_csv(out/'timing.csv',[item for o in ok for item in phases(o)])
    write_csv(out/'stalls.csv',[item for o in ok for item in incidents(o)])
    write_csv(out/'reconfig.csv',[dict(file=o['file'],tMs=x['age']-o['begin']['age'],width=x['w'],height=x['h'],
                kbps=x['kbps'],fps=x['fps'],name=x['impl']) for o in ok for x in o['changes']])
def quick():
    all_rows=loadrows()
    ok=[o for o in all_rows if o['ok']]
    rows=[single(o) for o in ok]
    detail(ok,rows)
    write_csv(ROOT/'jan-data'/'attempts.csv',list(cases(all_rows)))
    write_csv(ROOT/'jan-data'/'usb.csv',[v for v in map(duplex,ok) if v])
    print(len(all_rows),len(ok),'valid',sum(1 for _ in (ROOT/'jan-data').glob('*.csv')),'tables')
    return all_rows,ok,rows
if __name__=='__main__':quick()
