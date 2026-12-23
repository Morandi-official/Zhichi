"""Capture the supplied, translated SWF from a local Ruffle build. No external origins."""
import base64
import mimetypes
from argparse import ArgumentParser
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=ArgumentParser(description=__doc__)
parser.add_argument('movie',type=Path)
parser.add_argument('--out',type=Path,default=Path('web/previews'))
parser.add_argument('--ruffle',type=Path,default=Path('node_modules/@ruffle-rs/ruffle'))
args=parser.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
html="""<style>*{margin:0;overflow:hidden}ruffle-player{width:720px;height:450px}</style>
<script>window.RufflePlayer={config:{
 autoplay:'on',unmuteOverlay:'hidden',allowScriptAccess:false,allowNetworking:'internal',
 openUrlMode:'deny',showSwfDownload:false,splashScreen:false,contextMenu:'off',
 logLevel:'error',letterbox:'on',scale:'showAll',polyfills:false}}</script>
<script src="/ruffle/ruffle.js"></script><body>
<script>
 const p=window.RufflePlayer.newest().createPlayer()
 document.body.appendChild(p)
 p.ruffle().load({url:'/game.swf',forceScale:true,preferredRenderer:'canvas'})
   .then(()=>{p.ruffle().traceObserver=t=>{window.scene=t}})
</script>"""

def deliver(route):
    u=route.request.url
    if u=='https://local.invalid/':
        return route.fulfill(body=html,content_type='text/html')
    if u=='https://local.invalid/game.swf':
        return route.fulfill(body=args.movie.read_bytes(),content_type='application/x-shockwave-flash')
    if u.startswith('https://local.invalid/ruffle/'):
        asset=args.ruffle/u.split('/')[-1]
        if asset.is_file() and asset.suffix in ('.wasm','.js'):
            return route.fulfill(path=str(asset),content_type=mimetypes.guess_type(asset.name)[0])
    route.abort()

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,
        args=['--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
    p=b.new_page(viewport={'width':720,'height':450},device_scale_factor=1)
    p.route('**/*',deliver)
    p.goto('https://local.invalid/')
    cdp=p.context.new_cdp_session(p)
    def capture(i,scene):
        assert p.evaluate('window.scene')=='rabbit:'+str(scene)
        shot=cdp.send('Page.captureScreenshot',{'format':'webp','quality':96})
        (args.out/f'rabbit-{i}.webp').write_bytes(base64.b64decode(shot['data']))
    def enter(y,target):
        for _ in range(4):
            p.mouse.move(355,y)
            p.wait_for_timeout(390)
            p.mouse.click(355,y,delay=390)
            p.wait_for_timeout(2100)
            if p.evaluate('window.scene')=='rabbit:'+str(target):
                return
        raise RuntimeError('Cannot enter movie scene '+str(target))
    p.wait_for_function("window.scene==='rabbit:16'",timeout=60000)
    p.wait_for_timeout(4000)
    capture(0,16)
    enter(373,23)
    p.wait_for_timeout(950)
    capture(2,23)
    enter(383,29)
    p.mouse.move(282,335)
    p.wait_for_timeout(1000)
    capture(1,29)
    b.close()
