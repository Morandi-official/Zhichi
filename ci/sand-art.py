"""Check live Sand art in Android evidence, independently of input routing.
Usage: python3 -IB ci/sand-art.py SIGNED_APK BUILD_DIRECTORY
"""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
from PIL import Image
import sys


def picture(path):
    with Image.open(path,formats=['PNG']) as im:
        return im.convert('RGB')


def reference(apk,name):
    with Image.open(BytesIO(apk.read('assets/sand_story/'+name+'.png'))) as im:
        return im.convert('RGBA')


def match(im,art,x,y,w,h,ignore):
    # Match solid, slow-changing areas of the source. Edges are subject to
    # different sampling rules in the two Android GPU implementations.
    k=min(im.width/750,im.height/1334)
    px=im.load()
    tex=art.load()
    good=seen=0
    for i in range(3,art.width-3,2):
        for j in range(3,art.height-3,2):
            r,g,b,a=tex[i,j]
            if a<254 or ignore(i,j):continue
            if any(max(abs(a-b) for a,b in zip(tex[i,j],tex[i+u,j+v]))>15
                    for u,v in ((-2,-2),(2,2),(-2,2),(2,-2))):continue
            ix=int(im.width/2+k*(x+w*(i+.5)/art.width))
            iy=int(im.height/2+k*(y+h*(j+.5)/art.height))
            seen+=1
            good+=max(abs(u-v) for u,v in zip(px[ix,iy],(r,g,b)))<=25
    assert seen>40
    return good/seen


def plate(path,art,plus=False):
    im=picture(path)
    if plus:
        # Right portion of sp holds the real plus. Its top seam is covered
        # by the lower bevel of sp_2, which contains the count above it.
        return match(im,art.crop((95,0,156,80)),-356,-161,62,65,lambda x,y:y<22)
    return match(im,art,-373,-162,80,66,lambda x,y:17<x<139 and 18<y<62)


def settings(path):
    # A green Continue button is common to both game skins. The uncovered
    # Android edition has no yellow banner or orange left-hand action and
    # presents a vertical list in place of the three circular switches.
    im=picture(path)
    w,h=im.size
    k=min(w/750,h/1334)
    def sample(x,y,dx,dy,color):
        return sum(color(*im.getpixel((round(w/2+i*k),round(h/2+j*k))))
                   for i in range(x-dx,x+dx,4) for j in range(y-dy,y+dy,4))
    def amber(r,g,b):return r>182 and 54<g<226 and b<95 and r-g>12
    def lime(r,g,b):return g>130 and g-r>26 and g-b>49
    checks=[sample(0,-481,145,41,amber),sample(-143,198,109,44,amber),
            sample(143,198,109,44,lime)]
    print(path.name,'title, exit, continue',checks)
    return min(checks)>200


def check(apk,base):
    for form in ('normal','compact'):
        assert settings(base/form/'evidence/trial-1/board-settings.png')
    defeat=base/'compact/evidence/defeat'
    assert 'exit-story-passed' in (defeat/'stages.txt').read_text().split()
    for visit in ('keep','retry','home'):
        assert 'exit-'+visit+'-settings-whole-badge-ok' in (defeat/'stages.txt').read_text().split()
        files=sorted((p for p in defeat.glob('exit-'+visit+'-settings*.png')
                      if not p.stem.endswith('-opening')),key=lambda p:p.stem)
        assert files and settings(files[-1])

    full,expand=reference(apk,'sp_2'),reference(apk,'sp')
    for form in ('normal','compact'):
        d=base/form/'evidence'
        for i in range(1,4):
            sub=d/f'trial-{i}'
            before=sorted(sub.glob('level1-board-*.png'))
            after=sorted(sub.glob('bucket-*.png'))
            initial=max(plate(p,full) for p in before)
            moving=sorted((plate(p,full) for p in after),reverse=True)
            print(form,i,'capacity plate',round(initial,3),[round(x,3) for x in moving[:3]])
            assert initial>.85 and len(moving)>1 and moving[1]>.85
        if form=='normal':
            p=sorted((d/'trial-3').glob('after-next-*.png'))[-1]
            right,wrong=plate(p,expand,True),plate(p,full)
            print('level 2 unlock',round(right,3),'versus full',round(wrong,3))
            count=match(picture(p),full,-373,-212,80,66,lambda x,y:17<x<139 and 18<y<62)
            assert count>.85 and right>.85 and right>wrong+.06
        else:
            for who in ('retry','home'):
                panels=sorted((d/'defeat').glob('exit-'+who+'-over*.png'))
                best=0
                for panel in panels:
                    im=picture(panel)
                    life=match(im,reference(apk,'tli'),-230,-573,194,70,lambda x,y:18<x<65 and 12<y<55 or 78<x<180 and 17<y<50)
                    gold=match(im,reference(apk,'jbi-001'),-23,-574,192,72,lambda x,y:66<x<186 and 12<y<56)
                    best=max(best,min(life,gold))
                print('defeat',who,'wallet and lives',round(best,3))
                assert best>.78
    print('Android art checks passed')


if __name__=='__main__':
    if not __debug__:raise SystemExit("Run with Python assertions enabled")
    with ZipFile(sys.argv[1]) as apk:
        check(apk,Path(sys.argv[2]))
