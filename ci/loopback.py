"""USB-only synthetic codec exercise. Standard Python 3 + existing adb, no SDK."""
import json,math,secrets,subprocess,sys,threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

def assets(root):
    files={'loopback.mjs':Path(__file__).with_name('loopback.mjs').read_bytes()}
    for leaf in ('calls/relay.js','calls/hardware.js','calls/audio-worklet.js','spectate-media.js','games/flash/media.js'):
        files['web/'+leaf]=(root/'web'/leaf).read_bytes()
    files['']=("""<!doctype html><html lang=zh-CN><meta charset=utf-8>
    <meta name=viewport content="width=device-width, initial-scale=1">
    <title>智齿 · 本机回环测试</title>
    <style>body{background:#101629;color:white;font:16px system-ui;margin:6vw}
    h2{margin-top:6vh}canvas,video{width:45%;border-radius:10px;aspect-ratio:16/9}
    #board{width:91%} p{color:#9cdde6;line-height:1.7}</style>
    <h2 id=label>正在准备两路合成画面</h2>
    <video muted playsinline autoplay id=local></video> <canvas id=camera></canvas>
    <canvas width=640 height=360 id=board></canvas>
    <p id=scores>请让此页保持在前台约 25 秒。测试不会使用摄像头和麦克风。</p>
    <script type=module src=loopback.mjs></script></html>""").encode()
    return files

def validate(data):
    fields=set('fps kbps w h codec p50 p95 gap95 maxGap samples'.split())
    return (type(data) is list and len(data)==3 and
        all(type(d) is dict and set(d)==fields and
            all(type(x) in (int,float) and math.isfinite(x) and 0<=x<=1000000 for x in d.values())
            for d in data))

def serve(root):
    files=assets(root)
    done=threading.Event()
    prefix='/'+secrets.token_hex(16)+'/'
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def response(self,status=404,body=b'',mime='text/plain'):
            self.send_response(status)
            self.send_header('Content-Type',mime+'; charset=utf-8')
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Length',str(len(body)))
            self.send_header('Permissions-Policy','camera=(), microphone=(), geolocation=()')
            self.send_header('Content-Security-Policy',"default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'unsafe-inline'; media-src blob:; frame-ancestors 'none'")
            self.end_headers()
            if body:self.wfile.write(body)
        def do_GET(self):
            if not self.path.startswith(prefix):return self.response()
            name=self.path[len(prefix):]
            if name not in files:return self.response()
            self.response(200,files[name],'text/javascript' if name else 'text/html')
        def do_POST(self):
            if self.path!=prefix+'result' or self.headers.get('Content-Type')!='application/json':return self.response()
            n=self.headers.get('Content-Length','')
            if not n.isdecimal() or not 1<=int(n)<=2048:return self.response(400)
            try:data=json.loads(self.rfile.read(int(n)))
            except ValueError:return self.response(400)
            if validate(data):server.out=dict(zip(('call','concurrent_call','concurrent_game'),data))
            self.response(204)
            done.set()
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    server.out=None
    threading.Thread(target=server.serve_forever,daemon=True).start()
    return server,prefix,done

def adb(*args):
    return subprocess.check_output(['adb',*args],text=True,timeout=15).strip()

def main():
    root=Path(sys.argv[1]).resolve()
    server,prefix,done=serve(root)
    device=None
    try:
        port=server.server_port
        chosen=adb('reverse','--no-rebind','tcp:0','tcp:'+str(port))
        if not chosen.isdecimal() or not 1<=int(chosen)<=65535:
            raise SystemExit('This version of adb does not report an ephemeral reverse port.')
        device='tcp:'+chosen
        url='http://127.0.0.1:'+chosen+prefix
        print('Synthetic loopback running. Leave the phone browser in the foreground.',flush=True)
        adb('shell','am','start','-a','android.intent.action.VIEW','-d',url)
        if not done.wait(85) or server.out is None:raise SystemExit('Probe incomplete. Keep the browser visible.')
        print(json.dumps(server.out))
        if any(v['samples']==0 for v in server.out.values()):raise SystemExit('No matched frames in one or more channels.')
    finally:
        server.shutdown();server.server_close()
        if device and any(row.split()[-2:]==[device,'tcp:'+str(port)] for row in adb('reverse','--list').splitlines()):
            adb('reverse','--remove',device)

if __name__=='__main__':main()
