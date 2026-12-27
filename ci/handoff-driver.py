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
                          env={'PATH':os.environ['PATH'],'HOME':str(Path.cwd())},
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
            runpy.run_path(str(ci/'transfer-ui.py'))['main'](reader)
            for _ in range(25):
                server.stdin.write('status\n')
                server.stdin.flush()
                row=json.loads(server.stdout.readline())
                if row['arrivals']>=2 and row['saves']>0:break
                time.sleep(.4)
            check(row['retired'] and row['claims']==1 and row['arrivals']>=2 and row['saves']>0,'unverified session')
            print('PASS old device retired, one recovery, new device authenticated twice and cloud save request verified',flush=True)
            reader['isolated']()
        finally:
            os.environ.pop('QA_GRANT',None)
            if routed:adb('reverse','--remove','tcp:29443',soft=True)
            if server.poll() is None:
                server.stdin.write('stop\n')
                server.stdin.flush()
                try:server.wait(timeout=7)
                except subprocess.TimeoutExpired:server.terminate()
if __name__=='__main__':
    try:run()
    except BaseException as e:
        msg=str(e) if isinstance(e,reader['ProbeError']) else 'ui check' if isinstance(e,SystemExit) else 'runner exception'
        label=msg if re.fullmatch('[a-z -]{1,55}',msg) else 'unexpected failure'
        sys.exit('FAIL handoff test / '+label)
