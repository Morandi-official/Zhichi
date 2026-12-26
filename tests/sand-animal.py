"""Read-only visual evidence audit for the native sand board (requires Pillow).
Usage: python3 -IB tests/sand-animal.py FILE.apk EVIDENCE [EVIDENCE...]
An EVIDENCE dir contains the trial-1 and trial-3 directories of the fullscreen
Unity probe, or is that probe's parent dir with normal/compact/evidence.
No ADB, credentials or game APIs. Missing evidence is a failure.
"""
from pathlib import Path
from functools import lru_cache
from io import BytesIO
import argparse
import sys
from zipfile import ZipFile
from PIL import Image

@lru_cache(maxsize=16)
def art_samples(w,h):
    # Follow SandBoard.draw() precisely, including the smaller landscape /
    # tablet board and the 46-unit circular Unity pause-button cutout.
    k=min(w/750,h/1334)
    bottom=h*.5-32*k
    size=max(.35*556*k,min(556*k,bottom-213*k))
    u=size/556
    top=bottom-size+13*u
    # Do not compare the plate/banner/score, modal or its shadow. This
    # leaves the actual animal outline and fur visible across both layouts.
    end=min(h/2-535*k-2,top-98*u)
    sample=[]
    for y in range(0,max(0,int(end)),2):
        j=int((y+.5-top)/u+313)
        if j<2 or j>=216:continue
        for x in range(0,w,2):
            if ((x-w/2)/k+304)**2+(y/k-44)**2<49**2:continue
            i=int((x+.5-w/2)/u+359)
            if i<2 or i>715:continue
            center=HEAD[i,j]
            if center[3]<253:continue
            # Skip contour / texture boundaries where bilinear GPU sampling
            # could change the reference a lot with a subpixel offset.
            if any(max(abs(a-b) for a,b in zip(center,HEAD[i+dx,j+dy]))>13
                   for dx,dy in ((-1,-1),(-1,1),(1,-1),(1,1))):continue
            r,g,b=center[:3]
            paused=(r*.455+8,g*.350+47,b*.307+61)
            settled=tuple((99*v+156*c)/255 for v,c in zip(center,(16,14,33)))
            sample.append((x,y,(center[:3],paused,settled)))
    return sample

def score(file,mode):
    if not file.is_file():return (False,"missing")
    with Image.open(file,formats=["PNG"]) as im:
        w,h=im.size
        if w>4096 or h>4096:return (False,"unexpected-size")
        image=im.convert("RGB")
        px=image.load()
        frame=art_samples(w,h)
        if len(frame)<100:return (False,"insufficient-visible-fur")
        hits=0
        for x,y,options in frame:
            hits+=max(abs(b-v) for b,v in zip(px[x,y],options[mode]))<=7
        # Require visible actions too. A still in the level must not pass
        # as a settings image, a loading screen or a settlement image.
        k=min(w/750,h/1334)
        def green(x,y):
            r,g,b=px[round(w/2+x*k),round(h/2+y*k)]
            return g>145 and g-r>31 and g-b>61
        action=True
        if mode:
            x0,y0=(143,198) if mode==1 else (0,405)
            action=sum(green(x0+x,y0+y) for x in range(-107,108,4) for y in range(-27,28,4))>138
        return hits>=.82*len(frame) and action, f"{file.name} {w}x{h} matched={hits}/{len(frame)} ({hits/len(frame):.1%}) action={action}"

def check_restore(before,after):
    with Image.open(before,formats=["PNG"]) as im:
        a=im.convert("RGB")
    with Image.open(after,formats=["PNG"]) as im:
        b=im.convert("RGB")
    if a.size!=b.size:return False,"size mismatch"
    w,h=a.size
    k=min(w/750,h/1334)
    size=max(.35*556*k,min(556*k,h/2-245*k))
    u=size/556
    top=h/2-32*k-size+13*u
    count=total=0
    # No bucket has been thrown yet. The exact grid must be restored by
    # Continue. Avoid the animated pointer, score, belt and frame bevels.
    for i in range(-240,241,6):
        for j in range(56,509,6):
            pt=round(w/2+i*u),round(top+j*u)
            count+=max(abs(x-y) for x,y in zip(a.getpixel(pt),b.getpixel(pt)))<=6
            total+=1
    return count>=.995*total,f"unchanged={count}/{total} ({count/total:.1%})"

def assess(base):
    pre=base/"trial-1"
    post=base/"trial-3"
    valid=True
    print("evidence",base)
    results={}
    for tag,mode,files in (
       ("before-settings",0,sorted(pre.glob("level1-board-*.png"),reverse=True)),
       ("paused",1,[pre/"board-settings.png"]),
       ("after-continue",0,[pre/"continue-board.png"]),
       ("victory",2,sorted(post.glob("level1-progress-*.png"),reverse=True)[:6])):
        match=False;first="missing"
        for n,file in enumerate(files):
            match,note=score(file,mode)
            if n==0:first=note
            if match:
                results[tag]=file
                break
        print(" PASS" if match else " FAIL",tag,note if match else first)
        valid &= match
    if "before-settings" in results and "after-continue" in results:
        match,note=check_restore(results["before-settings"],results["after-continue"])
        print(" PASS" if match else " FAIL","restored-sand",note)
        valid &= match
    return valid

def main():
    global HEAD
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("apk",type=Path)
    ap.add_argument("evidence",type=Path,nargs="+")
    args=ap.parse_args()
    with ZipFile(args.apk) as archive:
        key="assets/sand_story/ding1.png"
        if archive.getinfo(key).file_size>2_000_000:raise ValueError("Unexpected sprite")
        with Image.open(BytesIO(archive.read(key)),formats=["PNG"]) as im:
            if im.size!=(718,368):raise ValueError("Unexpected sprite size")
            art=im.convert("RGBA")
            HEAD=art.load()
    runs=[]
    for d in args.evidence:
        if (d/"trial-1").is_dir():runs.append(d)
        elif (d/"evidence").is_dir():runs.append(d/"evidence")
        elif any((d/device).exists() for device in ("compact","normal")):
            runs.extend(d/device/"evidence" for device in ("compact","normal"))
        else:raise ValueError("No evidence in "+str(d))
    return 0 if all([assess(d) for d in runs]) else 1
if __name__=="__main__":sys.exit(main())
