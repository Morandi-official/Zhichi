"""Prepare a private local build from the user's original four-game archive.

Never load a launcher or execute code from the archive. Optionally provide
the directory of 3 WebP gameplay captures per game for the gallery.
"""
import argparse
from hashlib import sha256
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

EXPECTED='0b777909390a52b3b29f9a8284011b06c958530de9ffadd4eeb2f2ff9ed73edc'
MOVIES={'box':'games/boxhead_2play.swf','papa':'games/papa_louie_2.swf',
        'slime':'h5/slime_laboratory/assets/SlimeLaboratory_sdk.swf',
        'air':'legacy/wechat_aircraft/main.unity3d'}
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('archive',type=Path)
parser.add_argument('--gallery',type=Path)
opts=parser.parse_args()
if sha256(opts.archive.read_bytes()).hexdigest()!=EXPECTED:
    raise SystemExit('Use the original four-game archive')
root=Path('lab/extra')
root.mkdir(exist_ok=True,parents=True)
with zipfile.ZipFile(opts.archive) as z:
    for game,rel in MOVIES.items():
        (root/(game+'.swf' if game!='air' else 'main.unity3d')).write_bytes(z.read('小游戏合集/'+rel))
subprocess.run([sys.executable,'tools/zh/air/extract.py',str(root/'main.unity3d'),str(root/'air')],check=True)
art=Path('web/art/air')
art.mkdir(exist_ok=True,parents=True)
for f in (root/'air').iterdir():
    if f.suffix=='.wav' or f.suffix=='.png' and f.stem not in ('game_resume_nor','gameover','quit_nor','restart_nor'):
        shutil.copyfile(f,art/f.name)
# Private screenshots aren't distributed with the source tree. Draw a
# neutral title card on builds where none of the user's captures are available.
gallery=Path('web/previews')
gallery.mkdir(parents=True,exist_ok=True)
for game,name in [('air','飞机大战'),('box','僵尸危机 3'),('slime','史莱姆实验室'),('papa','老爹汉堡店历险记')]:
    for n in range(3):
        out=gallery/(game+'-'+str(n)+'.webp')
        if opts.gallery:
            capture=opts.gallery/out.name
            if capture.read_bytes()[8:12]!=b'WEBP':raise ValueError(out)
            shutil.copyfile(capture,out)
        elif not out.exists():
            from playwright.sync_api import sync_playwright
            with sync_playwright() as p:
                b=p.chromium.launch(executable_path='/usr/bin/chromium')
                page=b.new_page()
                import base64
                code=page.evaluate("""([name,vertical])=>{
                  const c=document.createElement('canvas');c.width=vertical?720:960;c.height=vertical?1000:600;
                  const ctx=c.getContext('2d');ctx.fillStyle='#24375e';ctx.fillRect(0,0,c.width,c.height);
                  ctx.fillStyle='#b8f5da';ctx.font='bold 60px sans-serif';ctx.textAlign='center';
                  ctx.fillText(name,c.width/2,c.height/2);
                  return c.toDataURL('image/webp').split(',')[1]
                }""",[name,game=='air'])
                out.write_bytes(base64.b64decode(code))
                b.close()
print('Extra games ready')
