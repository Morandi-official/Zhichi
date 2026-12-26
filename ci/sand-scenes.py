"""Visual sampling only on a disposable Google APIs AVD. No saved data edits.
Use the same first-run navigation and same process checks as the release test.
All scene changes, including the real collection voucher, are Android taps.
"""
import importlib.util
import sys,os,time,signal,re,traceback
from pathlib import Path
spec=importlib.util.spec_from_file_location('probe',Path(__file__).with_name('sand-probe.py'))
p=importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)
out=p.OUT
stage=p.stage
level=int(os.environ['SAND_SCENE'])
assert level in (51,56,61,66,71,76,81,86,91,96,106,2001,2046,2201,2219)
def check(ok,reason):
    if not ok:
        stage('failed-'+reason)
        raise RuntimeError(reason)
def run():
    signal.alarm(580)
    check(p.SERIAL=='emulator-5554' and any(p.adb('shell','getprop',prop).strip()==b'1' for prop in ['ro.kernel.qemu','ro.boot.qemu']),'device')
    p.SAFE=True
    p.WIDTH,p.HEIGHT=w,h=tuple(map(int,re.findall(rb'(\d+)x(\d+)',p.adb('shell','wm','size'))[-1]))
    check((w,h) in ((540,1200),(530,750)),'size')
    k=min(w/750,h/1334)
    cx,cy=w/2,h/2
    stage('requested-level-%d-%dx%d'%(level,w,h))
    p.adb('shell','input','keyevent','KEYCODE_WAKEUP')
    p.adb('shell','wm','dismiss-keyguard')
    p.launcher()
    time.sleep(3)
    pid,home=p.full_enter(1)
    def see(name,delay):
        raw=p.snap(name,pid,delay)
        check(raw,name+'-surface')
        return raw
    def touch(name,point):
        x,y=map(round,point)
        check(0<x<w and 0<y<h and p.owner('before-'+name,pid),name+'-target')
        p.tap((x,y))
        stage('touch-%s-%d-%d'%(name,x,y))
    def action(name,x,y,delay=2.5):
        touch(name,(cx+x*k,y*k))
        return see(name,delay)
    def scene(raw):
        return p._Lesson(*p._lesson_pixels(raw))
    # Start from an unplayed board. New progress comes only from using the
    # built-in voucher on this blank test account.
    check(p.full_home(home),'fresh')
    album=action('album',-w/(3*k),h/k-82,5)
    check(not p.full_home(album),'album')
    current=action('ticket',261,182)
    page=(level-1)//25
    span=min(w/k-32,938)
    row=min((h/k-493)/5,span/5+64)
    if page>=20:
        tabs=min(span,w/k-142)
        tx=(page//20+.5)*tabs/5-span/2
        current=action('chapter',tx,185,3.5)
        sample=scene(current)
        gold=sum(r>225 and g>137 and b<140 for r,g,b in
                 [sample.rgb(round(cx+(tx+x)*k),round((185+y)*k))
                  for x in range(-45,46,4) for y in range(-25,26,4)])
        check(gold>=78,'chapter-not-selected')
    for i in range(page%20):
        current=action('next%d'%i,span/2-112,h/k-87,1.2)
    tile=(level-1)%25
    target=action('chosen',(tile%5-2)*span/5,cy/k+(tile//5-2)*row-5)
    check(target!=current,'choice')
    # Confirm on the voucher sheet. Never spend from a shop or another card.
    m=scene(target)
    def area(x,y,fun):
        return sum(fun(*m.rgb(round(cx+(x+i)*k),round(cy+(y+j)*k))) for i in range(-85,86,5) for j in range(-33,34,4))
    check(area(145,243,lambda r,g,b:g>125 and g-r>24 and g-b>48)>125,'confirm')
    replay=action('unlock',145,cy/k+243,5)
    for i in range(4):
        if p.full_home(replay):break
        replay=see('recheck-home-%d'%i,3)
    check(p.full_home(replay),'return-home')
    if level==2001:
        action('all-covers',-w/(3*k),h/k-82,4)
        p.adb('shell','input','swipe',int(cx),round(h-278*k),int(cx),round(245*k),600)
        see('all-bottom',2)
        replay=action('home',0,h/k-82,4)
        check(p.full_home(replay),'album-return')
    touch('play',(cx,cy+273*k))
    ready=False
    for i,delay in enumerate((8,4,4,4,4,4)):
        raw=see('loading-%d'%i,delay)
        if scene(raw)._board_header():
            ready=True
            break
    check(ready,'native-level-header')
    still=see('still',3)
    check(scene(still)._board_header(),'settled')
    stage('board-visible')
    # Include level 106 with five columns. Pick a front pail, not a
    # specific colour, so shuffle and randomised layouts remain testable.
    point=(round(cx+(210 if level==71 else -280 if level==106 else -210)*k),round(cy+192*k))
    check(p.owner('first-bucket',pid),'tappable')
    shots=p.burst(pid,point,False)
    stage('recorded-%d-motion-frames'%len(shots))
    after=see('after',.35)
    see('travel',2)
    see('late',2.5)
    # Synchronise on actual UI states. Unity may pause before the buttons
    # have been mounted, especially during ARM translation on a hosted AVD.
    def settings(m):
        k,cx,cy=m.k,m.cx,m.cy
        def hits(x,y,dx,dy,ok):
            return sum(ok(*m.rgb(round(cx+(x+i)*k),round(cy+(y+j)*k))) for i in range(-dx,dx,4) for j in range(-dy,dy,4))
        def amber(r,g,b):return r>182 and 54<g<226 and b<95 and r-g>12
        def lime(r,g,b):return g>130 and g-r>26 and g-b>49
        return min(hits(0,-481,145,41,amber),hits(-143,198,109,44,amber),hits(143,198,109,44,lime))>200
    def until(key,raw,predicate):
        for i in range(6):
            if predicate(scene(raw)):
                stage(key+'-confirmed')
                return raw
            if i<5:raw=see(key+'-loading-'+str(i),2)
        check(False,key+'-not-confirmed')
    def is_settings(m):
        return not m._board_header() and settings(m)
    def live(m):
        return bool(m._board_header())
    paused=action('paused',-304,44,4)
    until('controls',paused,is_settings)
    check(is_settings(scene(see('paused-still',1.5))),'controls-still')
    resumed=until('board-return',action('resumed',143,cy/k+198,4),live)
    if level in (61,76,106):
        # Check that the original Unity button, not just its image, moved.
        # The disposable account may see the expansion dialog. Do not buy.
        see('slot-before',1)
        action('slot-pressed',-333,cy/k-129,3.5)
        def expanded(card):
            # Verify the centred cream dialog before touching only the X.
            cover=sum(r>226 and g>216 and b>176 for x in (-214,214)
                      for y in range(-298,190,6) for r,g,b in
                      [card.rgb(round(cx+x*k),round(cy+y*k))])
            return cover>124 and not card._board_header()
        until('visible-slot-dialog',see('slot-after',1.4),expanded)
        left=action('slot-dismiss',280,cy/k-368,3.5)
        until('board-after-dismiss',left,live)
        check(live(scene(see('slot-resume',1.5))),'game-visible')
    if level in (2046,2201,2219):
        # Test only this empty, disposable profile's free starting items.
        # Preserve the original screenshots before trying a special pail.
        see('before-prop',2)
        if level in (2201,2219):
            fx,fy=(-72,470) if level==2201 else (218,601)
            action('wing',fx,cy/k+fy,2.5)
        def prop(name,x):
            action(name+'-mode',x,h/k-74,5)
            raw=see(name+'-card',1.5)
            m=scene(raw)
            count=sum(g>160 and g>r+44 and b<159 for r,g,b in
                      [m.rgb(round(cx+i*k),round(cy+(225+j)*k))
                       for i in range(-135,136,7) for j in range(-48,49,6)])
            if count>=170:
                action(name+'-confirmed',0,cy/k+225,4)
            else:
                stage('no-confirm-'+name)
        prop('remove',-145)
        action('remove-target',70,cy/k+338,5)
        if level==2046:
            prop('shuffle',0)
            see('shuffled',4)
            prop('magnet',145)
            # The magnet targets the moving green bucket on the belt.
            # A fixed screen coordinate can hit an empty belt or the queue.
            for sample in range(12):
                m=scene(see('magnet-track-%d'%sample,.46))
                pixels=[]
                for i in range(-249,250,3):
                    r,g,b=m.rgb(round(cx+i*k),round(cy+5*k))
                    if g>94 and g>r+24 and g>b+38:
                        pixels.append(i)
                # Require a visible selection banner. The bucket continues to
                # advance during screen capture and ActivityManager checks.
                banner=sum(r>223 and g>205 and b>171 for r,g,b in
                    [m.rgb(round(cx+i*k),round(cy+111*k)) for i in range(-215,215,5)])
                if banner<48:
                    break
                if len(pixels)>=10:
                    x=pixels[len(pixels)//2]
                    if -220<x<140:
                        check(p.owner('before-belt-%d'%sample,pid),'belt-owner')
                        # All taps stay on the belt, away from controls. Keep
                        # the short burst within the current pail's path.
                        for offset in (22,72,123):
                            p.tap((round(cx+(x+offset)*k),round(cy+2*k)))
                        stage('touch-magnet-selection')
                        see('magnet-target-%d'%sample,.85)
            see('prop-result',4)
    check(p.owner('review',pid),'end-process')
    check(len(shots)>=2 and after!=still and paused!=resumed,'images')
    check((out/'throw.mp4').is_file(),'clip')
    stage('scene-captured-for-review')
if __name__=='__main__':
    try:run()
    except Exception as e:
        stage('scene-interrupted')
        (out/'probe-line.txt').write_text(type(e).__name__+' '+str([(Path(f.filename).name,f.lineno) for f in traceback.extract_tb(e.__traceback__)]))
        if p.SAFE:p.screenshot('last')
        sys.exit(1)
