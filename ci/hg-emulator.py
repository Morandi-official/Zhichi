"""Only used in the offline, ephemeral handoff variant. No physical media input."""
from pathlib import Path
import hashlib
import os
import re
import time

def inject(ci):
    # Called only in the scratch copy made by ci/build.sh, never in source.
    assert Path('private/host.txt').read_text()=='127.0.0.1:29443'
    folder=Path('android/src/cn/twoplay/arcade')
    java=(ci/'HgPlayerFixture.java').read_bytes()
    assert hashlib.sha256(java).hexdigest()=='27789e5f4343c16cc0c9e9c398d85132665537062954b039f692adc7aae5357f'
    with (folder/'HgPlayerFixture.java').open('xb') as out:out.write(java)
    bridge=folder/'MainActivity.java'
    hook='@JavascriptInterface public boolean hgReady()'
    assert bridge.read_text().count(hook)==1
    bridge.write_text(bridge.read_text().replace(hook,
        '@JavascriptInterface public void hgStep(int i){if(i>0&&i<20)android.util.Log.i("ZhichiHg","HG_STEP_"+i);}' + hook))
    web=Path('web/together.js')
    web.write_text(web.read_text().replace(" watch(channel){"," watch(channel){native.hgStep(this.sharing?1:2);")
        .replace("  c.command('invite')","  native.hgStep(3);c.command('invite')"))
    web=Path('web/cinema.js')
    web.write_text(web.read_text().replace(" invite(){return"," invite(){native.hgStep(4);return"))
    factory=folder/'HgFactory.java'
    s=factory.read_text()
    hook='public void onActivityPostCreated(Activity a,Bundle b){'
    assert s.count(hook)==1
    factory.write_text(s.replace(hook,hook+'\n            android.util.Log.i("ZhichiHg","HG_STEP_5"); HgPlayerFixture.run(a);'))
    # Exercise the real call UI, signalling, relay and lifecycle paths with
    # synthetic tracks. No camera or RECORD_AUDIO permission on this runner.
    phone=Path('web/calls/phone.js')
    s=phone.read_text()
    capture="""function getTracks(mic,video){
 native?.prepareCapture?.(mic,!!video);
 return navigator.mediaDevices.getUserMedia({audio:mic?audio:false,video})
}"""
    assert s.count(capture)==1 and s.count('const engine=nativeSupported();')==1
    config=s.replace('const engine=nativeSupported();','const engine=false;').replace(capture,"""async function getTracks(mic,video){
 const c=document.createElement('canvas');c.width=1920;c.height=1080;
 const g=c.getContext('2d'),stream=c.captureStream(30);
 let n=0;
 const timer=setInterval(()=>{
  if(!stream.active){clearInterval(timer);return}
  g.fillStyle='#135';g.fillRect(0,0,c.width,c.height);g.fillStyle='#acf';
  g.fillRect((n++*29)%1860,0,60,c.height)
 },33);
 if(mic){
  const ac=new AudioContext(),output=ac.createMediaStreamDestination();
  const source=ac.createConstantSource();source.offset.value=0;
  source.connect(output);source.start();ac.resume().catch(()=>{});
  const track=output.stream.getAudioTracks()[0];
  stream.addTrack(track);
  const clean=setInterval(()=>{if(track.readyState==='ended'){
   clearInterval(clean);source.stop();ac.close().catch(()=>{})
  }},200)
 }
 return stream
}""")
    if os.environ.get("HD_SOURCE")!="true":
        config=config.replace("c.width=1920;c.height=1080;", "c.width=320;c.height=180;").replace("(n++*29)%1860,0,60,c.height","(n++*7)%310,0,10,c.height")
    if os.environ.get('CAR_VIEWPORT') in ('car-clock','car-jpeg','car-bound','car-return','car-contact','tree-clock'):
        # A/B control. Only replace the artificial camera. Unlike captureStream,
        # these frames are independent of browser animation and hidden JS timers.
        # Do not call the relay from the clock or touch its timers/transport.
        assert os.environ['MEDIA_CASE']==('tree' if os.environ.get('CAR_VIEWPORT')=='tree-clock' else 'car')
        entry=bridge.read_text()
        hook='@JavascriptInterface public boolean hgReady()'
        assert entry.count(hook)==1
        entry=entry.replace(hook,"""
        @JavascriptInterface public void qaStartClock(){
            final WebView v=game;
            if(v==null)return;
            final long until=android.os.SystemClock.elapsedRealtime()+360000;
            final android.os.Handler tick=new android.os.Handler(android.os.Looper.getMainLooper());
            tick.post(new Runnable(){
                @Override public void run(){
                    if(v!=game||!trusted(v)||android.os.SystemClock.elapsedRealtime()>until)return;
                    long at=android.os.SystemClock.uptimeMillis()+33;
                    v.evaluateJavascript("window.qaPushFrame&&window.qaPushFrame()",ok->{
                        if("true".equals(ok))tick.postAtTime(this,at);
                    });
                }
            });
        }
        """+hook)
        bridge.write_text(entry)
        a=config.index(" const g=c.getContext('2d'),stream=c.captureStream(30);")
        b=config.index(' if(mic){',a)
        config=config[:a]+"""
 const g=c.getContext('2d'),track=new MediaStreamTrackGenerator({kind:'video'});
 const stream=new MediaStream([track]),writer=track.writable.getWriter();
 let n=0,busy=false;
 window.qaPushFrame=()=>{
  if(track.readyState==='ended'){delete window.qaPushFrame;return false}
  if(busy)return true;
  g.fillStyle='#135';g.fillRect(0,0,c.width,c.height);g.fillStyle='#acf';
  const strip=c.width*0.03125;
  g.fillRect((n++*strip*.5)%(c.width-strip),0,strip,c.height);
  const f=new VideoFrame(c,{timestamp:Math.floor(performance.now()*1000)});
  busy=true;
  writer.write(f).catch(()=>track.stop()).finally(()=>{f.close();busy=false});
  return true
 };
 native.qaStartClock();
"""+config[b:]
        if os.environ['CAR_VIEWPORT']=='car-jpeg':
            # Diagnostic control: in this build only, remove the asynchronous
            # canvas encode task for tiny synthetic JPEGs. Keep real transport,
            # headers, size limits, camera frames, deadlines and pressure checks.
            relay=Path('web/calls/relay.js')
            code=relay.read_text()
            marker='  this.sheet.toBlob(async blob=>{'
            assert code.count(marker)==1
            code=code.replace(marker,"""
  const pack=(done,type,q)=>{
   if(w*h>320*180)return this.sheet.toBlob(done,type,q);
   const url=this.sheet.toDataURL(type,q);
   if(!url.startsWith('data:image/jpeg;base64,'))return done(null);
   const raw=atob(url.slice(23)),u=new Uint8Array(raw.length);
   for(let k=0;k<u.length;k++)u[k]=raw.charCodeAt(k);
   done({size:u.length,arrayBuffer:()=>u.buffer});
  };
  pack(async blob=>{""")
            relay.write_text(code)
    if os.environ.get('CAR_VIEWPORT') in ('car','car-clock','car-bound','car-return','car-contact','tree','tree-clock'):
        entry=bridge.read_text()
        method='@JavascriptInterface public boolean hgReady()'
        entry=entry.replace(method,"""
        @JavascriptInterface public void qaCount(int t,int frames,int requests,int sent,int cost,int hidden){
            android.util.Log.i("MotionQA","MQ"+t+","+frames+","+requests+","+sent+","+cost+","+hidden);
        }
        """+method)
        bridge.write_text(entry)
        measure="""  const t=performance.now();
  const q=window.motionCounts??=( {at:t,last:0,frames:0,req:0,sent:0,cost:0} );
  q.frames++;
  if(t-q.last>=5000){
   native.qaCount(Math.round(t-q.at),q.frames,q.req,q.sent,q.cost,document.hidden?1:0);q.last=t
  }
"""
        assert config.count("  g.fillStyle='#135'")==1
        config=config.replace("  g.fillStyle='#135'",measure+"  g.fillStyle='#135'")
        if os.environ.get('CAR_VIEWPORT')=='tree-clock':
            # A camera without GPU rendering work. Same resolution, scheduling,
            # timing limits, real VideoFrame, track generator and full transport.
            a=config.index("  g.fillStyle='#135'")
            b=config.index('  busy=true;',a)
            config=config[:a]+"""
  const w=c.width,h=c.height,pixels=w*h;
  const stripe=(n++*30)%(w-60);
  const yuv=new Uint8Array(pixels*3/2);
  yuv.fill(128,pixels);yuv.fill(52,0,pixels);
  for(let i=stripe;i<pixels;i+=w)yuv.fill(196,i,i+60);
  const f=new VideoFrame(yuv,{format:'I420',codedWidth:w,codedHeight:h,timestamp:Math.floor(performance.now()*1000)});
"""+config[b:]
        relay=Path('web/calls/relay.js')
        code=relay.read_text()
        for marker,event in [
            ('  const job=this.wait={jpegAt:now};','  if(window.motionCounts)window.motionCounts.req++;'),
            ("    this.perf?.sent(w,h,3,false,buffer.byteLength,now);",
             "    if(window.motionCounts){window.motionCounts.sent++;window.motionCounts.cost=Math.round(performance.now()-now)}")]:
            assert code.count(marker)==1
            code=code.replace(marker,event+chr(10)+marker)
        # A/B in the isolated build only: try a CPU-backed rescue canvas
        # after a measured GPU readback of more than 65 ms, retaining the
        # same 230 ms deadline and the same frame content.
        if os.environ.get('MEDIA_CASE')=='tree':
            marker='if(small&&(document.hidden||document.hasFocus?.()===false)){'
            assert code.count(marker)==1
            code=code.replace(marker,'if(small&&(document.hidden||document.hasFocus?.()===false||now<this.readbackUntil)){')
            marker='   if(cost>10)this.jpegRest'
            assert code.count(marker)==1
            code=code.replace(marker,'''   if(cost>65)this.readbackUntil=performance.now()+15000;
   if(window.motionCounts)window.motionCounts.cost=Math.round(cost);
   if(cost>10)this.jpegRest''')
        relay.write_text(code)
        import runpy
        runpy.run_path(str(ci/'car-watch.py'))['instrument'](folder)
    phone.write_text(config)

def exercise(reader,command,await_state,host):
    check,sh,app=reader['check'],reader['sh'],reader['APP']
    reader['guard']()
    reader['isolated']()
    def same():
        check(sh('pidof',app,soft=True)==host,'hg-host-restarted')
        state=command('watch-state')
        check(state['online'] and state['active'] and not state['ended'] and not state['bad'],
              'hg-lost-follow')
        check(state['talk'] and not state['dropped'],'hg-lost-call')
        return state
    def marks():
        return sh('logcat','-d','-v','raw','-s','ZhichiHg:I','*:S',soft=True)
    def fail(stage):
        # Print class and method names only, no values, media, user IDs or paths.
        raw=sh('logcat','-d','-v','raw','-s','ZhichiHg:I','AndroidRuntime:E','libc:F','*:S',soft=True)
        print('CHECK player',stage,'steps',re.findall('HG_STEP_[0-9]+',raw)[-10:],'native',reader['hg_foreground'](), 'probe stages',
              [tag for tag in ('HG_READY','HG_TAP','HG_WARM','HG_PLAYER_OPEN','HG_PLAYER_OK','HG_PLAYER_FAIL') if tag in raw],
              'exceptions',re.findall(r'\b([A-Za-z0-9_.$]+(?:Exception|Error))\b',raw)[-6:],
              'frames',re.findall(r'\bat ((?:android\.|androidx\.|cn\.twoplay\.|com\.hongguotv\.|P0\.|java\.)[A-Za-z0-9_.$]+)\(',raw)[:15],
              'anonymous counters',command('watch-state'),flush=True)
        raise reader['ProbeError'](stage)
    # Synthetic paired peer calls the real WebView, which must display the
    # incoming invitation. A scripted tap answers it on the isolated AVD.
    check(command('hg-call').get('ok'),'hg-caller')
    rows=reader['wait_for'](lambda r:reader['locate'](r,'视频接听'),25)
    reader['tap'](rows,'视频接听')
    view=await_state(lambda s:s['talk'] and s['cam']>0 and not s['dropped'],'hg-no-first-call-frame')
    print('PASS video invitation accepted and synthetic camera frames reached the guest',flush=True)
    sh('settings','put','global','zhichi_hg_fixture','1')
    try:
        def hit(rows):
            return next((k for k,x,y in rows if '红果TV' in ''.join(k.split()) and y<1030),None)
        rows=reader['wait_for'](hit,25)
        # Mini video overlaps the rightmost theatre card on small screens.
        pos=reader['locate'](rows,'展开通话')
        if pos:
            sh('input','swipe',str(pos[0]),str(pos[1]),'110','830','520')
            time.sleep(.5)
            rows=reader['wait_for'](hit,10)
            print('CHECK mini moved',pos,reader['locate'](rows,'展开通话'),flush=True)
        def launch(rows):
            x,y=reader['locate'](rows,hit(rows))
            print('CHECK hg tile centre',x,y,flush=True)
            reader['tap'](rows,hit(rows))
        launch(rows)
        time.sleep(1)
        if not same()['cinema'] and not reader['hg_foreground']():
            rows=reader['screen']()
            known=['允许','接听','一起看','暂不','打开红果','同意','收起','返回','更新','关闭','取消','视频通话','发起邀请','确定']
            print('CHECK hg hall labels',[k for k in known if any(k in t for t,x,y in rows)],
                  'steps',re.findall('HG_STEP_[0-9]+',marks())[-8:],flush=True)
            if hit(rows) and 'HG_STEP_' not in marks() and not same()['cinema']:
                launch(rows)
        deadline=time.monotonic()+35
        while time.monotonic()<deadline:
            state=same()
            if state['cinema'] and 'HG_READY' in marks() and reader['hg_foreground']():break
            time.sleep(.6)
        else:fail('hg-paired-activity')
        # Dismiss the Android full-screen tutorial if this is the first entry.
        hits,_,_=reader['hg_tree']()
        if 'fullscreen' in hits:
            sh('input','tap',*map(str,hits['fullscreen']))
            time.sleep(1)
        check(reader['hg_foreground'](),'hg-no-play-target')
        same()
        def play():
            match=re.findall(r'HG_READY ([0-9]+) ([0-9]+)',marks())[-1]
            check(0<int(match[0])<540 and 0<int(match[1])<1200,'hg-probe-bounds')
            sh('input','tap',*match)
            time.sleep(.8)
        play()
        if 'HG_TAP' not in marks() and reader['hg_foreground']():
            play()
        if 'HG_TAP' not in marks():fail('hg-test-touch-missed')
        deadline=time.monotonic()+25
        while time.monotonic()<deadline:
            msg=marks()
            if 'HG_PLAYER_FAIL' in msg:fail('hg-native-player')
            state=same()
            if not state['cinema'] or not reader['hg_foreground']():fail('hg-native-return')
            if ('HG_WARM' in msg and 'HG_PLAYER_OPEN' in msg and 'HG_PLAYER_OK' in msg and state['playing']
                    and state['progress']>=400):break
            time.sleep(.5)
        else:fail('hg-no-advancing-episode')
        # A successful first draw alone did not catch delayed process exits.
        time.sleep(11)
        after=same()
        if not after['cinema'] or not reader['hg_foreground']():fail('hg-delayed-return')
        check(after['cam']>state['cam']>view['cam'],'hg-no-call-after-entry')
        check(after['progress']>state['progress']+3000,'hg-no-continuous-playback')
        print('CHECK hg synthetic source, relay arrivals',after['cam'],after['firstToLast'],after['maxGap'],after['gaps400'],after['lastWidth'],after['lastHeight'],flush=True)
        print('CHECK in-player progress ms, additional camera frames',after['progress'],after['cam']-state['cam'],flush=True)
        print('PASS paired Hongguo native play, moving episode clock and uninterrupted call ID',after['playing'],after['progress'],flush=True)
        check(command('hg-exit').get('ok'),'hg-guest-exit')
        await_state(lambda s:not s['cinema'] and s['closed'],'hg-cinema-stuck')
        reader['wait_for'](lambda r:reader['locate'](r,'大厅',True),25)
        after=same()
        await_state(lambda s:s['talk'] and s['cam']>after['cam'] and not s['dropped'],'hg-no-frames-on-return')
        check(command('hg-hangup').get('ok'),'hg-hangup')
        check(not re.search(r'FATAL EXCEPTION|Fatal signal',sh('logcat','-d','-s','AndroidRuntime:E','libc:F','*:S',soft=True)),'hg-fatal')
        print('PASS ending only cinema returned to the same host and camera stream until explicit hangup',flush=True)
    except Exception as e:
        if not isinstance(e,reader['ProbeError']) or str(e) not in ('hg-native-player','hg-native-return','hg-delayed-return','hg-paired-activity','hg-no-advancing-episode'):
            fail('hg-'+str(e) if isinstance(e,reader['ProbeError']) else 'hg-unknown')
        raise
    finally:
        sh('settings','delete','global','zhichi_hg_fixture',soft=True)
