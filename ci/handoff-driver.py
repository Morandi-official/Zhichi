"""Exercise a disposable enrollment with the real Android/WebView lifecycle."""
import json,os,re,runpy,subprocess,sys,time
from pathlib import Path
ci=Path(__file__).resolve().parent
reader=runpy.run_path(str(ci/'reader-check.py'))
adb=reader['adb']
check=reader['check']
def run():
    reader['guard']()
    print('PASS emulator offline and installed version',flush=True)
    backend=ci.parent/'test-server'
    with subprocess.Popen(['node',str(ci/'handoff-fixture.mjs'),str(backend)],
                          env={'PATH':os.environ['PATH'],'HOME':str(Path.cwd()),
                               'QA_SHARE':os.getenv('CONFIRM_OFFLINE_CAR','false')},
                          stdout=subprocess.PIPE,stdin=subprocess.PIPE,text=True,
                          stderr=subprocess.DEVNULL) as server:
        routed=False
        try:
            first=server.stdout.readline()
            check(bool(first),'fixture not running')
            ready=json.loads(first)
            port=ready['port']
            check(type(port)==int and 1024<port<65536 and re.fullmatch('[A-Za-z0-9]{12}',ready['code']),'disposable fixture')
            adb('reverse','--no-rebind','tcp:29443','tcp:'+str(port))
            routed=True
            print('PASS app and synthetic account service on isolated TLS loopback',flush=True)
            os.environ['QA_GRANT']=ready['code']
            check(bool(re.fullmatch('[a-f0-9]{16}',ready['pass'])),'fixture password')
            os.environ['QA_OPENLIST']=ready['pass']
            def command(verb):
                check(verb in {'metrics','watch','watch-state','watch-end','hg-call','hg-exit','hg-hangup'},'unknown-command')
                server.stdin.write(verb+'\n')
                server.stdin.flush()
                return json.loads(server.stdout.readline())
            case=os.getenv('MEDIA_CASE','none')
            if case!='none' or os.getenv('FOCUS_HG')=='true':
                check(os.environ.get('CONFIRM_OFFLINE_CAR')=='true','missing-pair-opt-in')
                print('CHECK isolated paired test',case,flush=True)
                runpy.run_path(str(ci/'transfer-ui.py'))['Transfer'](reader).run(ready['code'])
                os.environ.pop('QA_GRANT',None)
                os.environ.pop('QA_OPENLIST',None)
                if case=='car':
                    page=reader['wait_for'](lambda r:reader['locate'](r,'我的',True))
                    hall=reader['test_car'](page,back_only=True)
                    reader['tap'](hall,'我的',True)
                    runpy.run_path(str(ci/'car-mini.py'))['exercise'](reader,runpy.run_path(str(ci/'module-qa.py')))
                    profile=reader['wait_for'](lambda rows:reader['locate'](rows,'大厅',True))
                    reader['tap'](profile,'大厅',True)
                    reader['hall']()
                reader['sh']('logcat','-c')
                runpy.run_path(str(ci/'module-qa.py'))['paired_music'](reader,command,True)
                reader['isolated']()
                return
            runpy.run_path(str(ci/'transfer-ui.py'))['main'](reader)
            for _ in range(25):
                server.stdin.write('status\n')
                server.stdin.flush()
                row=json.loads(server.stdout.readline())
                if row['arrivals']>=2 and row['saves']>0:break
                time.sleep(.4)
            check(row['retired'] and row['claims']==1 and row['arrivals']>=2 and row['saves']>0,'unverified session')
            print('PASS old device retired, one recovery, new device authenticated twice and cloud save request verified',flush=True)
            check(row['puts']==row['removed']==3 and row['gets']==3 and row['remaining']==0,'incomplete file test')
            print('PASS original text and file transfers plus round trip, three verified reads and no pending transfers',flush=True)
            check(row.get('valid') and row['drive']==dict.fromkeys(
                ('preview','upload','rename','mkdir','download','move','share','keep'),1),'incomplete drive test')
            print('PASS exact folder operations, native document bytes and two independent stored copies',flush=True)
            def counters():return command('metrics')
            os.environ.pop('QA_GRANT',None)
            os.environ.pop('QA_OPENLIST',None)
            if os.environ.get('CONFIRM_OFFLINE_CAR')=='true':
                runpy.run_path(str(ci/'module-qa.py'))['main'](reader,counters,command)
            reader['isolated']()
        finally:
            os.environ.pop('QA_GRANT',None)
            os.environ.pop('QA_OPENLIST',None)
            if routed:adb('reverse','--remove','tcp:29443',soft=True)
            if server.poll() is None:
                server.stdin.write('stop\n')
                server.stdin.close()
                try:server.wait(timeout=7)
                except subprocess.TimeoutExpired:server.terminate()
if __name__=='__main__':
    try:run()
    except BaseException as e:
        msg=str(e) if isinstance(e,reader['ProbeError']) else 'ui check' if isinstance(e,SystemExit) else 'runner exception'
        label=msg if re.fullmatch('[a-z -]{1,55}',msg) else 'unexpected failure'
        if label=='runner exception':
            import traceback
            safe=[(Path(row.filename).name,row.lineno) for row in traceback.extract_tb(e.__traceback__)
                  if Path(row.filename).resolve().parent==ci.resolve()]
            print('CHECK runner exception',type(e).__name__,safe[-6:],flush=True)
        sys.exit('FAIL handoff test / '+label)
