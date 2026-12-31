"""Exercise the installed package on an isolated, newly provisioned Android AVD.

Run with python3 -IB probe.py <empty-private-dir>. Pair only strict milestones
with PNGs for private inspection. Never submit diagnostics or change app storage.
"""
from functools import lru_cache
from io import BytesIO
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
from xml.etree import ElementTree as ET

PKG = "cn.twoplay.arcade.unity"
MAIN = PKG + "/cn.twoplay.arcade.MainActivity"
SAND = PKG + "/cn.twoplay.arcade.SandActivity"
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, mode=0o700, exist_ok=True)
SERIAL = os.getenv("ANDROID_SERIAL") or "emulator-5554"
SAFE = False
COUNT = 0
START = time.monotonic()
# Optional, explicitly bounded observation time for an already interactive
# first level on slow hosted ARM translation. Never extends Unity startup.
SIGN_EDGES=os.getenv("SAND_SIGN_EDGES")=="1"
FIXED_COINS=os.getenv("SAND_FIXED_COINS")=="1"
WOOD_BADGE=os.getenv("SAND_WOOD_BADGE")=="1"
WIN_CARD=os.getenv("SAND_WIN_CARD")=="1"
OPENING,PRIZE=(5200,100) if FIXED_COINS else (520,25)
AFTER_WIN=OPENING+PRIZE
CARDS=os.getenv("SAND_CARDS")=="1"
OBSERVE = 1350 if os.getenv("SAND_PROBE_SECONDS")=="1350" else 545


def adb(*args, timeout=12):
    r = subprocess.run(["adb", "-s", SERIAL, *map(str, args)], stdout=subprocess.PIPE,
                       stderr=subprocess.DEVNULL, timeout=timeout, check=False)
    return r.stdout if not r.returncode else b""


def stage(name):
    print("AVD " + name, flush=True)
    with (OUT / "stages.txt").open("a") as f:
        f.write("%.2f %s\n" % (time.monotonic()-START, name))


def screenshot(tag):
    try:
        raw = adb("exec-out", "screencap", "-p", timeout=6)
    except subprocess.TimeoutExpired:
        stage("screenshot-timeout")
        return
    if raw.startswith(b"\x89PNG\r\n"):
        (OUT / (tag+".png")).write_bytes(raw)
        return raw
    else:
        stage("screenshot-unavailable")


def lossless_png(source):
    # "screencap" can send RGBA faster than the translated emulator can
    # compress it. Accept only the precise Android 15 panel and pixel layout.
    # Do not resize, draw, interpolate or fabricate missing frames.
    import struct
    row=WIDTH*4
    if (len(source)!=16+row*HEIGHT
            or struct.unpack_from("<III",source)!=(WIDTH,HEIGHT,1)):
        return None
    return rgba_png(source[16:])


def rgba_png(rgba):
    import struct
    import zlib
    row=WIDTH*4
    if len(rgba)!=row*HEIGHT:
        return None
    def chunk(kind,data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data))
    ihdr=struct.pack(">IIBBBBB",WIDTH,HEIGHT,8,6,0,0,0)
    scan=b"".join(b"\0"+rgba[i:i+row] for i in range(0,len(rgba),row))
    return (b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",ihdr)
            +chunk(b"IDAT",zlib.compress(scan,1))+chunk(b"IEND",b""))


def throw_stream(count,delay):
    # AVD only. Stream from a fixed shell program, not a device-side
    # recording/file. One PID read guards both sides of adjacent frames.
    # Bracket the raw payload itself with device uptime (not the host's
    # PNG/file/transport completion time). Input is injected separately.
    if count not in (4,5):
        raise ValueError("invalid shutter count")
    time.sleep(delay)
    script=(
        'stamp() { read -r t rest </proc/uptime || exit 31; printf "T %s\\n" "$t"; }; '
        'guard() { p=$(pidof '+PKG+':sand) || exit 32; printf "P %s\\n" "$p"; }; '
        'guard; for i in '+' '.join(str(i) for i in range(count))+
        '; do stamp; screencap || exit 33; stamp; guard; done')
    return adb("exec-out","sh","-c",script,timeout=15)


def stream_frames(source,pid,count,lane):
    if not re.fullmatch(rb"[0-9]+",pid):
        return []
    reader=BytesIO(source)
    def guard():
        return reader.readline(48)==b"P "+pid+b"\n"
    def stamp():
        marker=re.fullmatch(rb"T ([0-9]+\.[0-9]+)\n",reader.readline(48))
        return float(marker[1]) if marker else -1
    previous=0
    frames=[]
    if not guard():
        return []
    for index in range(count):
        start=stamp()
        rgba=reader.read(16+WIDTH*HEIGHT*4)
        end=stamp()
        if start<previous or end<start or not guard():
            return []
        frame=lossless_png(rgba)
        if not frame:
            return []
        frames.append((start,end,lane,index,frame))
        previous=end
    return [] if reader.read(1) else frames


def movie(pid,clip,album=False):
    # Private disposable emulator only. screenrecord captures the visible
    # display without audio. Independent review source for fast parabolic
    # throws that may be missed between two discrete ADB screenshots.
    if (not SAFE or SERIAL!="emulator-5554" or not re.fullmatch(rb"[0-9]+",pid)
            or not re.fullmatch(r"/data/local/tmp/throw-[a-f0-9]{24}\.mp4",clip)):
        return
    try:
        if adb("shell","pidof",PKG+":sand").strip()!=pid:
            return
        adb("shell","screenrecord","--bit-rate","6000000","--time-limit","12" if album else ("10" if os.environ.get("SAND_THEME_PROBE")=="1" else "5"),clip,timeout=19)
        if adb("shell","pidof",PKG+":sand").strip()!=pid:
            return
        blob=adb("exec-out","cat",clip,timeout=12)
        if len(blob)<12_000_000 and blob[4:8]==b"ftyp":
            (OUT/("album.mp4" if album else "throw.mp4")).write_bytes(blob)
    except subprocess.TimeoutExpired:
        pass
    finally:
        try:
            adb("shell","rm","-f",clip,timeout=5)
        except subprocess.TimeoutExpired:
            pass


def burst(pid,target,finish=False,windows=None):
    # Two short, staggered lanes on the same foreground AVD. Neither
    # waits for the host to compress a frame or query dumpsys before
    # requesting the next. Exactly one tap, no retries on parse failure.
    from concurrent.futures import ThreadPoolExecutor
    count=4 if finish else 5
    start=time.monotonic()
    try:
        with ThreadPoolExecutor(max_workers=3) as pool:
            if SAFE and OBSERVE==1350:
                pool.submit(movie,pid,"/data/local/tmp/throw-"+os.urandom(12).hex()+".mp4")
                time.sleep(1.15)
            # Let screenrecord observe the first arc without competing with
            # two immediate full-screen readbacks on the AVD compositor.
            # The board was already captured. Still collect every original
            # ADB motion sample, with both lanes and the same PID checks.
            delays=((2.5,2.9) if os.environ.get("SAND_THEME_PROBE")=="1" else (1.4,1.75)) if SAFE and OBSERVE==1350 else (0,.22)
            lanes=[pool.submit(throw_stream,count,d) for d in delays]
            tap(target)
            payloads=[job.result() for job in lanes]
    except subprocess.TimeoutExpired:
        return []
    stop=time.monotonic()
    if adb("shell","pidof",PKG+":sand").strip()!=pid:
        return []
    frames=[]
    for lane,source in enumerate(payloads):
        shots=stream_frames(source,pid,count,lane)
        if not shots:
            stage("burst-stream-unconfirmed")
            return []
        frames.extend(shots)
    frames.sort(key=lambda frame: (frame[0]+frame[1],*frame[:4]))
    origin=min(f[0] for f in frames)
    pictures=[]
    with (OUT/"burst.txt").open("a") as log:
        log.write("streams=2 wall=%.3fs order=estimated-midpoint device-relative\n"%(stop-start))
        for j,(a,b,lane,index,image) in enumerate(frames):
            tag="bucket-%d"%j
            duplicate=next((name for name,other in pictures if image==other),None)
            log.write("%s %.3f..%.3fs lane=%d seq=%d %s\n"%
                      (tag,a-origin,b-origin,lane,index,"repeat="+duplicate if duplicate else "rgba"))
            if duplicate:
                continue
            (OUT/(tag+".png")).write_bytes(image)
            (OUT/("pid-"+tag+".txt")).write_bytes(pid)
            if windows is not None:
                windows.append((a,b))
            pictures.append((tag,image))
    return pictures


def focus_snapshot(tag, anr=False):
    # Fresh, disposable AVD only. Do not include input events, keys or raw
    # dumps in the evidence. Limit it to window names and our app's ANR reason.
    if not SAFE:
        return
    lines = []
    query = [("window","windows"), ("input",)]
    if anr:
        query.append(("activity","lastanr"))
    for part in query:
        try:
            data = adb("shell", "dumpsys", *part, timeout=4).decode("utf-8","replace")
        except subprocess.TimeoutExpired:
            continue
        if part[0]=="activity" and PKG not in data[:1500]:
            continue
        focus = False
        for line in data.splitlines():
            row=line.strip()
            if part[0]=="window":
                if row.startswith(("mCurrentFocus=", "mFocusedApp=", "mTopFocusedDisplayId=")):
                    lines.append(row[:300])
            elif part[0]=="input":
                if row.startswith(("FocusedApplications:", "FocusedWindows:")):
                    focus=True
                    lines.append(row[:60])
                elif focus and row.startswith("displayId="):
                    lines.append(row[:260])
                else:
                    focus=False
            elif row.startswith(("Reason:", "Reason=", "ANR in ", "Subject:")):
                lines.append(row[:480])
    (OUT / ("focus-"+tag+".txt")).write_text("\n".join(lines)+"\n")


def ui(tag):
    global COUNT
    COUNT += 1
    try:
        # exec-out need not have a controlling tty. A per-request filename
        # prevents failed dumps from accidentally reusing stale screen bounds.
        path = "/data/local/tmp/zhichi-%s-%s.xml" % (os.getpid(), COUNT)
        adb("shell", "uiautomator", "dump", path, timeout=10)
        raw = adb("exec-out", "cat", path, timeout=4)
        # The non-touchable Unity Activity can mean that Android has no
        # active accessibility root. Query all visible windows in that case.
        during_game = tag.startswith(("at-","confirm-","final","level-","bucket-","restored","menu","exit"))
        # A transparent, key-only top window sometimes has a valid but empty
        # accessibility tree. Always inspect the visible lower activity too.
        if (during_game and b"android:id/aerr_" not in raw
                and not any(t.encode() in raw for t in ("福利兑换","兼容模式","退出游戏","退出"))):
            path = path+".all.xml"
            adb("shell", "uiautomator", "dump", "--windows", path, timeout=10)
            all_windows = adb("exec-out", "cat", path, timeout=4)
            if b"<displays" in all_windows and b"</displays>" in all_windows:
                raw = b"<hierarchy>"+all_windows[all_windows.index(b"<displays"):all_windows.rindex(b"</displays>")+11]+b"</hierarchy>"
        end = raw.rfind(b"</hierarchy>")
        if end < 0:
            return []
        raw = raw[raw.index(b"<hierarchy"):end+12]
        root = ET.fromstring(raw)
    except (ValueError, ET.ParseError, subprocess.TimeoutExpired):
        return []
    (OUT / ("%02d-%s.xml" % (COUNT, tag))).write_bytes(raw)
    if (root.find(".//node[@package='android'][@resource-id='android:id/aerr_wait']") is not None
            and root.find(".//node[@package='android'][@resource-id='android:id/aerr_close']") is not None):
        stage("system-anr")
        screenshot("anr")
        focus_snapshot("anr", True)
        collect_report()
        raise RuntimeError("ANR on test device")
    # Android's first fullscreen hint overlays the app on a fresh image.
    # Acknowledge only this exact system tutorial, never permission dialogs.
    if tag == "catalog" and root.find(".//node[@package='android'][@text='Viewing full screen']") is not None:
        hint = root.find(".//node[@package='android'][@text='Got it'][@resource-id='android:id/ok'][@enabled='true']")
        if hint is not None:
            xy = list(map(int, re.findall(r"\d+", hint.get("bounds", ""))))
            if len(xy) == 4 and 0 < xy[0] < xy[2] <= WIDTH and 0 < xy[1] < xy[3] <= HEIGHT:
                stage("fullscreen-tutorial")
                tap(((xy[0]+xy[2])//2, (xy[1]+xy[3])//2))
                return []
    nodes = []
    for n in root.iter("node"):
        if n.get("package") != PKG:
            continue
        xy = list(map(int, re.findall(r"-?\d+", n.get("bounds", ""))))
        if len(xy) != 4:
            continue
        x, y, w, h = xy
        if x >= w or y >= h or x < 0 or y < 0 or w > WIDTH or h > HEIGHT:
            continue
        for field in ("text", "content-desc"):
            s = n.get(field, "").strip()
            if s:
                nodes.append((s, n.get("enabled") == "true", (x+w)//2, (y+h)//2))
    return nodes


def find(nodes, label):
    for text, enabled, x, y in nodes:
        if enabled and text == label:
            return x, y
    for text, enabled, x, y in nodes:
        if enabled and label in text and label == "沙画消消消" and "收藏" not in text and "画面" not in text:
            return x, y
    return None


def tap(point):
    if not point:
        raise RuntimeError()
    adb("shell", "input", "tap", *point)


def scroll():
    adb("shell", "input", "swipe", WIDTH//2, int(HEIGHT*.73), WIDTH//2, int(HEIGHT*.24), 435)
    time.sleep(.65)


def detail():
    # A fresh image may show the launcher, tutorial and an empty WebView
    # before the first library frame. This runs BEFORE the game is tapped.
    for _ in range(22):
        nodes = ui("catalog")
        if find(nodes, "单人游玩") and any("沙画消消消" in n[0] for n in nodes):
            return nodes
        game = find(nodes, "沙画消消消")
        if find(nodes,"我的足迹"):
            tap(find(nodes,"大厅"))
            time.sleep(.9)
        elif game and game[1]<HEIGHT*.89:
            tap(game)
            time.sleep(1.1)
        elif find(nodes,"全部") or find(nodes,"大厅") or find(nodes,"游戏"):
            scroll()
        else:
            time.sleep(.45)
    raise RuntimeError()


def timeline(logs):
    # Allowlisted process-relative milestones only. No log messages,
    # timestamps, system locale, driver strings, UID, thread ID or paths.
    markers=(
        ("Using Collector","runtime"),
        ("Initialized Berberis","arm-translation"),
        ("JNI_OnLoad","jni"),
        ("Opening libGLESv2","gles-open"),
        ("MemoryManager:","unity-heap"),
        ("Built from","unity-build"),
        ("Product Name:","unity-product"),
        ("no ES 3.2 support","es32-unavailable"),
        ("GL_EXT_debug_marker","gl-extensions"),
        ("Locale ","managed-locale"),
        ("UniversalRenderPipelineAsset:CreatePipeline","urp-pipeline"),
        ("RenderPipelineManager:DoRenderLoop_Internal","urp-loop"),
        ("ANR in ","anr"),
        ("FATAL EXCEPTION","java-fatal"),
        ("Fatal signal ","native-fatal"))
    anchor=None
    channels={}
    rows=[]
    for line in logs.decode("utf-8","replace").splitlines():
        m=re.match(r"^\d+-\d+ (\d+):(\d+):(\d+)\.(\d+) +\d+ +(\d+) [A-Z] \S+ *: (.*)",line)
        if not m:
            continue
        h,minute,second,ms=map(int,m.groups()[:4])
        t=3600000*h+60000*minute+1000*second+ms
        if anchor is None:
            anchor=t
        elapsed=t-anchor
        if elapsed< -43200000:
            elapsed+=86400000
        message=m[6]
        label=next((value for text,value in markers if text in message),None)
        stats=re.match(r"app_time_stats: avg=(\d+\.?\d*)ms min=(\d+\.?\d*)ms max=(\d+\.?\d*)ms count=(\d+)",message)
        if stats:
            channel=channels.setdefault(m[5],len(channels)+1)
            label="egl-%d avg=%s min=%s max=%s count=%s"%((channel,)+stats.groups())
        if label:
            rows.append("%+dms %s"%(elapsed,label))
    return "\n".join(rows)+"\n" if rows else ""


def engine(tag):
    pid = adb("shell", "pidof", PKG+":sand").strip()
    running = bool(re.fullmatch(rb"[0-9]+", pid))
    activity = adb("shell", "dumpsys", "activity", "activities")
    focused = any(PKG.encode() in line and (b"MainActivity" in line or b"SandActivity" in line)
                  for line in activity.splitlines() if b"ResumedActivity" in line)
    stage(tag+("-engine" if running else "-no-engine")+("-foreground" if focused else ""))
    if running:
        (OUT / ("pid-"+tag+".txt")).write_bytes(pid)
        # Scope the trace to the disposable game's own process.
        logs = adb("logcat", "-d", "--pid="+pid.decode("ascii"), "-t", "350")
        if logs:
            (OUT / "sand-log.txt").write_bytes(logs[-200000:])
            summary=timeline(logs)
            if summary:
                (OUT/("timing-"+tag+".txt")).write_text(summary)
    return running and focused


def collect_report():
    # A crash before the first PID sample should still leave a UID-filtered
    # engine trace. Never collect from unrelated apps or a shared/system UID.
    profile = adb("shell", "pm", "list", "packages", "-U", PKG).splitlines()
    for line in profile:
        uid = re.fullmatch(rb"package:" + re.escape(PKG.encode()) + rb" uid:(1[0-9]{4})", line.strip())
        if uid:
            trace = adb("logcat", "-d", "--uid="+uid[1].decode(), "-t", "1200",
                        "Unity:V", "AndroidRuntime:E", "libc:E", "linker:E", "*:S")
            if trace:
                (OUT / "engine-errors.txt").write_bytes(trace[-200000:])

def wait_button(tag, name):
    for _ in range(4):
        point = find(ui(tag), name)
        if point:
            return point
        time.sleep(.4)
    return None


def leave(pid, host):
    # Exit through the actual game menu only. Confirm the same app process
    # and a responsive library, and require the old :sand process to retire.
    stage("exit-to-lobby")
    focus_snapshot("exit")
    if not host or adb("shell","pidof",PKG).strip()!=host:
        stage("main-process-lost")
        return False
    if pid and not owner("before-back",pid):
        return False
    adb("shell","input","keyevent","BACK")
    time.sleep(.8)
    if pid and (OUT/"visual-home.png").exists():
        if not leave_by_picture(pid):
            stage("exit-dialog-unconfirmed")
            return False
    else:
        quit_button=wait_button("menu","退出")
        if not quit_button:
            return False
        tap(quit_button)
        time.sleep(.65)
        confirm=wait_button("exit","退出游戏")
        if not confirm:
            return False
        tap(confirm)
        time.sleep(1.3)
    nodes=ui("lobby")
    screenshot("lobby")
    ok=(adb("shell","pidof",PKG).strip()==host
        and not adb("shell","pidof",PKG+":sand").strip()
        and resumed()==MAIN
        and (find(nodes,"单人游玩") or find(nodes,"大厅") or find(nodes,"全部")))
    stage("lobby-confirmed" if ok else "lobby-unconfirmed")
    return bool(ok)


def diagnostic():
    stage("open-local-diagnostics")
    nodes = detail()
    for _ in range(3):
        diag = find(nodes, "沙画启动诊断")
        if diag:
            tap(diag)
            time.sleep(1.3)
            screenshot("diagnosis")
            rows=ui("diagnosis")
            # Read the app's local summary only. Do not press Send,
            # clipboard or the alternate one-shot rendering option.
            text=" ".join(row[0] for row in rows)
            code=re.search(r"最近启动阶段或故障码\s+(S\d{1,2})\b",text)
            state=re.search(r"本机明细\s+(W\d{1,7})\s+(R[0-6])\s+(T\d{1,2})\b",text)
            if code:stage("local-launch-"+code[1])
            if state:stage("local-render-"+"-".join(state.groups()))
            adb("shell", "input", "keyevent", "BACK")
            time.sleep(.8)
            return
        scroll()
        nodes = ui("find-report")


def launcher():
    # Use the same base intent on cold launch and return. A component-only
    # start followed by a launcher intent can layer a second MainActivity
    # over the original task when its top Activity is the Unity window.
    if not SAFE:
        raise RuntimeError()
    adb("shell","am","start","-W","-a","android.intent.action.MAIN","-c",
        "android.intent.category.LAUNCHER","-f","0x10200000","-n",MAIN,timeout=25)


def task_history(tag):
    if not SAFE:
        return
    rows = adb("shell","dumpsys","activity","activities").decode("utf-8","replace")
    # Record only our two Activity identities and their task membership.
    items = [line.strip()[:200] for line in rows.splitlines()
             if ("Hist #" in line or "ResumedActivity" in line)
             and PKG+"/cn.twoplay.arcade." in line and
             ("SandActivity " in line or "MainActivity " in line)]
    (OUT/("task-"+tag+".txt")).write_text("\n".join(items)+"\n")


def resumed():
    data=adb("shell","dumpsys","activity","activities").decode("utf-8","replace")
    top=[l for l in data.splitlines() if "topResumedActivity=" in l]
    for line in top:
        hit=re.search(r" u[0-9]+ ([^ ]+/[^ ]+) t[0-9]+",line)
        if hit:
            return hit[1]
    return None


def owner(tag, pid):
    if not SAFE or not pid or adb("shell","pidof",PKG+":sand").strip()!=pid:
        stage(tag+"-pid-unconfirmed")
        return False
    focus_snapshot(tag)
    focus = (OUT/("focus-"+tag+".txt")).read_text()
    apps,_,windows=focus.partition("FocusedWindows:")
    if (SAND not in apps.partition("FocusedApplications:")[2] or SAND not in windows
            or resumed()!=SAND or adb("shell","pidof",PKG+":sand").strip()!=pid):
        stage(tag+"-window-unconfirmed")
        return False
    (OUT/("pid-"+tag+".txt")).write_bytes(pid)
    return True


def snap(tag,pid,delay=0):
    time.sleep(delay)
    if not owner(tag,pid):
        # No new capture, poll or activity dump before the normal first
        # sample. Keep the lost-focus frame while its fault toast is live.
        # This frame must never count as an accepted game view.
        if SAFE and re.fullmatch(r"entry-[1-4]-\d+",tag) and resumed()==MAIN:
            screenshot(tag+"-unowned")
        return None
    raw=screenshot(tag)
    if adb("shell","pidof",PKG+":sand").strip()!=pid:
        stage(tag+"-pid-changed")
        return None
    return raw


def home_and_back(pid):
    task_history("game")
    adb("shell","input","keyevent","HOME")
    time.sleep(5)
    task_history("background")
    other=resumed()
    background=bool(other and not other.startswith(PKG+"/")
                    and adb("shell","pidof",PKG+":sand").strip()==pid)
    stage("home-background" if background else "home-background-unconfirmed")
    launcher()
    time.sleep(1)
    task_history("return")
    def task(tag):
        row=(OUT/("task-"+tag+".txt")).read_text()
        m=re.search(r"topResumedActivity=ActivityRecord\{(\w+) u0 "+re.escape(SAND)+r" t(\d+)",row)
        return m.groups() if m else None
    return background and task("game") and task("game")==task("return")


def lobby_tile_error(raw):
    # Android WebView can repeat a tile under the carousel on return from
    # WebGL. Detect both observed tile strides using lossless RGB. Ignore
    # flat backgrounds, shadows and identical solid fills in controls.
    screen = pixels(raw)
    if not screen:
        return "winter-return-unreadable"
    rgb = screen.rgb
    for stride in (254, 286):
        streak = 0
        for y in range(HEIGHT * 3 // 5):
            colors = set()
            for x in range(WIDTH - stride):
                color = rgb(x, y)
                if max(color) > 96 and color == rgb(x + stride, y):
                    colors.add(bytes(color))
            streak = streak + 1 if len(colors) >= 16 else 0
            if streak >= 2:
                return "winter-repeated-horizontal-tile"
        streak = 0
        for y in range(min(HEIGHT - stride, HEIGHT * 3 // 5)):
            colors = set()
            for x in range(WIDTH):
                color = rgb(x, y)
                if max(color) > 96 and color == rgb(x, y + stride):
                    colors.add(bytes(color))
            streak = streak + 1 if len(colors) >= 16 else 0
            if streak >= 2:
                return "winter-repeated-tile-" + str(stride)
    return None


def holiday_check():
    # Disposable API 35 emulator only. No camera grants, photos or live rooms.
    def target(label, timeout=48):
        end=time.monotonic()+timeout
        while time.monotonic()<end:
            nodes=ui('catalog')
            # A WebView subdocument can have the same title as its
            # switcher. Only the button has a short, exact label.
            for text, active, x,y in nodes:
                if active and label==text:return x,y
            for text, active, x,y in nodes:
                if active and label in text and ' · 星愿圣诞' not in text:
                    return x,y
            time.sleep(.6)
        raise RuntimeError('holiday control unavailable')
    stage('winter-home')
    # CI.186 and later use the new year page. Keep pre-archive tags testable.
    deadline=time.monotonic()+48
    entry=None
    while time.monotonic()<deadline and not entry:
        nodes=ui('catalog')
        for label in ('打开星愿新年','打开星愿圣诞'):
            if any(active and label in text for text,active,*_ in nodes):
                entry=label
                break
        if not entry:
            time.sleep(.6)
    if not entry:
        raise RuntimeError('festival entry unavailable')
    tap(target(entry))
    modern=entry=='打开星愿新年'
    if modern:
        for i,title in enumerate(('雪桥烟火','月照梅庭','江上初阳'),1):
            tap(target(title))
            time.sleep(1)
            tap((WIDTH//2,HEIGHT//3))
            time.sleep(.45)
            screenshot('newyear-scene-'+str(i))
            tap(target('拆开新年笺'))
            close=target('收起新年笺')
            screenshot('newyear-letter-'+str(i))
            tap(close)
            target('拆开新年笺')
            stage('newyear-scene-'+str(i))
        tap(target('时光漫步'))
        tap(target('26年圣诞节'))
    target('装点照片')
    time.sleep(4)
    screenshot('winter-snow')
    stage('winter-tree')
    # The first delivery floats over the tree centre. Exercise its actual
    # buttons, then use the explicit bloom control to enter the galaxy.
    if modern:
        tap(target('拆开圣诞来信'))
        tap(target('收纳到树上'))
        target('重读树上的圣诞信')
    tap(target('轻触绽放'))
    target('上滑穿越星系',65)
    time.sleep(9)
    screenshot('winter-galaxy')
    for i, (old,new) in enumerate([('暖金雪夜','极光冰湖'),('极光冰湖','月下花火')]):
        tap(target(old))
        time.sleep(1.5)
        screenshot('winter-menu-'+str(i+1))
        tap(target(new))
        time.sleep(5)
        target(new)
        screenshot('winter-scene-'+str(i+2))
        stage('winter-scene-'+str(i+2))
    if modern:
        tap(target('返回星愿新年'))
        target('拆开新年笺')
        stage('newyear-return')
        adb('shell','input','keyevent','KEYCODE_BACK')
    else:
        tap(target('返回智齿'))
    time.sleep(1.4)
    target(entry)
    if any(text=='返回智齿' for text, *_ in ui('catalog')):raise RuntimeError('still in scene')
    issue = lobby_tile_error(screenshot('winter-return'))
    if issue:
        stage(issue)
        return False
    stage('winter-roundtrip-ok')
    return True


def probe():
    global SAFE, WIDTH, HEIGHT
    if not re.fullmatch("emulator-[0-9]+", SERIAL):
        raise RuntimeError()
    if adb("shell", "getprop", "ro.kernel.qemu").strip() != b"1" and adb("shell", "getprop", "ro.boot.qemu").strip() != b"1":
        raise RuntimeError()
    SAFE = True
    size = re.findall(rb"(\d+)x(\d+)", adb("shell", "wm", "size"))
    WIDTH, HEIGHT = map(int, size[-1])
    stage("probe-observation-budget-%d"%OBSERVE)
    stage("launch")
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    launcher()
    time.sleep(3)
    screenshot("initial")
    if os.getenv("HOLIDAY_PROBE")=="1":
        return holiday_check()
    if os.getenv("SAND_FULLSCREEN")=="1":
        signal.alarm(OBSERVE+(205 if CARDS else 0))
        if os.getenv("SAND_PANELS_ONLY")=="exit":return exit_story_test()
        if os.getenv("SAND_PANELS_ONLY")=="extra":return disposable_menu_test()
        if os.getenv("SAND_PANELS_ONLY")=="1":
            pid,raw=full_enter(1)
            passed=full_panels(pid)
            if owner("close-menu",pid) and full_home(snap("after-panels",pid,2)):
                # Check the actual back path and exit sheet even if visual
                # evidence requires a second review.
                (OUT/"visual-home.png").write_bytes(raw)
                host=adb("shell","pidof",PKG).strip()
                if not leave(pid,host):
                    stage("panel-exit-unconfirmed")
                    return False
                return passed
            return False
        return full_round()
    return repeat()


def ready(nodes):
    return (not find(nodes,"经典 100") and find(nodes,"福利兑换")
            and not any("正在准备沙画" in p[0] or "兼容模式" in p[0] for p in nodes))


class Trial:
    def __init__(self,index):
        self.index=index
        self.pid=None
        self.controls=False
        self.entered=False
        self.movement=False
        self.airborne=False
        self.victory=False
        self.restored=False
        self.four=False
        self.exit=False
        self.saved=False
        self.wallet=None
        self.settled_wallet=None
        self.progress=-1

    def played(self):
        return (self.entered and self.movement and self.airborne and self.exit and
                (self.restored if self.index<3 else self.four))


def persisted(trials):
    # The complete first level and two new native processes are mandatory.
    # Separate stage and wallet so a correct level with lost coins is clear.
    if len(trials)!=5:
        return False,False
    run,*fresh=trials[2:]
    pids={row.pid for row in trials[2:]}
    if (not run.entered or not run.movement or not run.four or not run.exit
            or run.progress<90 or not run.victory or len(pids)!=3
            or not all(pid and re.fullmatch(rb"[0-9]+",pid) for pid in pids)
            or any(not row.entered or not row.saved or not row.exit for row in fresh)):
        return False,False
    if (balance(run.wallet)!=520 or any(balance(row.wallet)!=545 for row in fresh)
            or (match_ink(fresh[0].wallet,fresh[1].wallet) or 0)<.96
            or (run.settled_wallet and
                (match_ink(run.settled_wallet,fresh[0].wallet) or 0)<.96)):
        return True,False
    return True,True


def repeat():
    global OUT
    base=OUT
    trials=[]
    host=adb("shell","pidof",PKG).strip()
    if not re.fullmatch(rb"[0-9]+",host):
        return False
    for i in range(1,6):
        # Reopen checks never substitute for any failed gameplay attempt.
        if i==4 and not trials[-1].four:
            break
        if i==5:
            # Collect both launches even on a balance mismatch. A failure
            # on the first one cannot be replaced by the second launch.
            if (OBSERVE==545 or time.monotonic()-START>OBSERVE-80
                    or not trials[2].victory):
                break
        label="trial-%d"%i if i<4 else ("save-reopen" if i==4 else "wallet-reopen")
        OUT=base/label
        OUT.mkdir(mode=0o700)
        stage("attempt-%d"%i if i<4 else label)
        trial=Trial(i)
        trials.append(trial)
        enter(trial)
        if not trial.entered or (i<4 and not trial.movement):
            collect_report()
        if trial.entered and not trial.controls:
            stage("manual-review-required")
        trial.exit=leave(trial.pid,host)
        if not trial.exit:
            stage("exit-unconfirmed")
            pid=adb("shell","pidof",PKG+":sand").strip()
            if re.fullmatch(rb"[0-9]+",pid):
                stage("engine-after-exit")
                (OUT/"after-exit.txt").write_bytes(adb("shell","ps","-T","-p",pid.decode(),
                    "-o","PID,TID,STAT,WCHAN,NAME")[:8000])
            break
        if not trial.entered and not (OUT/"visual-home.png").exists():
            diagnostic()
        if i<5:
            time.sleep(1.2)
    OUT=base
    required=trials[:3]
    stage("native-home-observed-%d"%sum(t.entered for t in required))
    stage("mid-flight-sampled-%d"%sum(t.airborne for t in required))
    stage("native-movement-observed-%d"%sum(t.movement for t in required))
    stage("native-resume-observed-%d"%sum(t.restored for t in required))
    stage("native-exits-observed-%d"%sum(t.entered and t.exit for t in required))
    saved,wallet=persisted(trials)
    stage("save-reopened-stage-two" if saved else "win-and-save-unconfirmed")
    stage("changed-balance-retained" if wallet else "changed-balance-unconfirmed")
    if wallet:
        stage("coins-520-plus-25-retained-545-twice")
    full=(len(required)==3 and all(t.played() for t in required) and saved and wallet)
    if full:
        stage("visual-sequence-complete")
    else:
        stage("visual-sequence-incomplete")
    confirmed=sum(t.played() and t.controls for t in required)
    stage("native-attempts-confirmed-%d"%confirmed)
    accepted=full and all(t.controls for t in trials)
    stage("automation-verified" if accepted else "automation-unconfirmed")
    return accepted


def pixels(raw):
    return decode(raw, WIDTH, HEIGHT)


@lru_cache(maxsize=2)
def decode(raw, width, height):
    # Android screencap on these disposable AVDs emits non-interlaced,
    # unpaletted 8-bit PNG. Inspect RGB only, with identical sampling on
    # the hosted runner and during review. No external image tools needed.
    if (not raw or raw[:8]!=b"\x89PNG\r\n\x1a\n" or raw[12:16]!=b"IHDR"
            or raw[24:29] not in (b"\x08\x06\0\0\0",b"\x08\x02\0\0\0")
            or (int.from_bytes(raw[16:20],"big"),int.from_bytes(raw[20:24],"big"))!=(WIDTH,HEIGHT)
            or not (100<=WIDTH<=1100 and 200<=HEIGHT<=2500)):
        return None
    step = 4 if raw[25]==6 else 3
    size = WIDTH*step
    # Decode once per PNG across the independent controls, board and score
    # checks. Use the same pixels with or without the optional PNG decoder.
    try:
        from PIL import Image
    except ImportError:
        rows = decode_rows(raw, size, step)
    else:
        with Image.open(BytesIO(raw), formats=["PNG"]) as im:
            if im.size!=(WIDTH, HEIGHT) or im.mode!=("RGBA" if step==4 else "RGB"):
                return None
            image = im.tobytes()
        rows = [image[y:y+size] for y in range(0, len(image), size)]
    if not rows:
        return None
    return sample(rows, step)


def decode_rows(raw, size, step):
    import zlib
    offset, compressed = 8, bytearray()
    while offset+12 <= len(raw):
        n = int.from_bytes(raw[offset:offset+4],"big")
        if offset+n+12>len(raw):
            return None
        if raw[offset+4:offset+8]==b"IDAT":
            compressed.extend(raw[offset+8:offset+8+n])
        offset+=n+12
    try:
        expected = (size+1)*HEIGHT
        d = zlib.decompressobj()
        buf = d.decompress(compressed, expected+1)
        if len(buf)!=expected or not d.eof:
            return None
    except zlib.error:
        return None
    rows=[]
    prev=bytearray(size)
    for y in range(HEIGHT):
        pos = y*(size+1)
        mode = buf[pos]
        if mode > 4:
            return None
        row = bytearray(buf[pos+1:pos+size+1])
        if mode:
            for i in range(size):
                left = row[i-step] if i>=step else 0
                above = prev[i]
                if mode==4:
                    corner = prev[i-step] if i>=step else 0
                    p=left+above-corner
                    a,b,c=abs(p-left),abs(p-above),abs(p-corner)
                    value=left if a<=b and a<=c else above if b<=c else corner
                else:
                    value=left if mode==1 else above if mode==2 else (left+above)//2
                row[i]=(row[i]+value)&255
        rows.append(row)
        prev=row
    return rows


def sample(rows, step, first=0, last=200):
    data = bytearray()
    xs = [range(x*WIDTH//100,(x+1)*WIDTH//100) for x in range(100)]
    for y in range(first,last):
        ys = rows[y*HEIGHT//200:(y+1)*HEIGHT//200]
        for cols in xs:
            r=g=b=0
            for scan in ys:
                for col in cols:
                    i=col*step
                    r+=scan[i]
                    g+=scan[i+1]
                    b+=scan[i+2]
            n=len(cols)*len(ys)
            data.extend((r//n,g//n,b//n))
    def count(x1,y1,x2,y2,match):
        if y1<first or y2>last:
            raise ValueError("sample outside measured region")
        return sum(match(*data[i:i+3]) for y in range(y1-first,y2-first) for x in range(x1,x2)
                   for i in [(y*100+x)*3])
    count.rgb = lambda x,y: rows[y][x*step:x*step+3]
    return count


def green_start(raw):
    # Match the centered green button, white glyphs, sea and sand together.
    c = pixels(raw)
    green = lambda r,g,b: g>150 and g-r>50 and g-b>85
    if (c and c(10,65,90,120,lambda r,g,b:r>212 and g>128 and b<154)>1400
            and c(2,142,98,171,lambda r,g,b:r<95 and g>135 and b>135)>420):
        rows = [y for y in range(135,175) if c(21,y,79,y+1,green)>24]
        if len(rows)>=8 and rows[-1]-rows[0]<23:
            y = (rows[0]+rows[-1])//2
            if c(25,y-4,75,y+5,lambda r,g,b:min(r,g,b)>130)>27:
                return WIDTH//2, HEIGHT*y//200
    return None


def banana_bucket(raw):
    # A fresh profile only. Require the banana artwork, its dark blue belt
    # and the orange second bucket paired with yellow. Never guess on popups.
    c = pixels(raw)
    orange = lambda r,g,b: r>205 and 70<g<165 and b<85
    yellow = lambda r,g,b: r>210 and g>170 and b<100
    # On the native first-run lesson the banana is much smaller and
    # a pointing hand covers the lavender bucket. Confirm the lesson tag,
    # artwork, belt and three buckets before tapping that exact bucket.
    if (c and c(25,73,75,110,lambda r,g,b:b>195 and b-r>14 and b-g>14)>110
            and c(24,75,78,107,orange)>19 and c(21,75,75,107,yellow)>15
            and c(8,165,29,187,lambda r,g,b:b>175 and r<55 and g<120)>25
            and c(15,132,26,138,lambda r,g,b:b>170 and b>r+15 and b>g+15)>12
            and c(55,132,65,138,yellow)>19
            and c(71,132,81,138,lambda r,g,b:45<r<136 and g<73 and b<67)>25
            and c(18,110,82,126,lambda r,g,b:45<r<145 and 55<g<160 and b>g+18 and b>r+28)>300):
        return WIDTH*22//100, HEIGHT*68//100
    if not c or not (c(10,20,90,94,lambda r,g,b:b>195 and b-r>14 and b-g>14)>1100
                      and c(24,34,78,94,orange)>210 and c(21,34,75,91,yellow)>110):
        return None
    belt = [y for y in range(86,127)
            if c(14,y,86,y+1,lambda r,g,b:45<r<145 and 55<g<160 and b>g+18 and b>r+28)>42]
    if len(belt)<4 or belt[-1]-belt[0]>15:
        return None
    for y in range(belt[-1]+7, belt[-1]+28):
        if c(31,y-3,42,y+4,orange)>35 and c(54,y-3,66,y+4,yellow)>30:
            return WIDTH*37//100,HEIGHT*y//200
    return None


def native_header(raw):
    return panel_header(pixels(raw))


def panel_header(c):
    if not c or (WIDTH,HEIGHT) not in ((540,1200),(380,844)):
        return False
    bright = lambda r,g,b:min(r,g,b)>130
    dark = lambda r,g,b:max(r,g,b)<100
    # All active labels have bright white ink. A disabled label can pass
    # a brightness check after averaging, but has no near-white pixels.
    top, bottom = (164,196) if WIDTH==540 else (152,174)
    for left in (29,52):
        n=sum(min(c.rgb(x,y))>204 for x in range(WIDTH*left//100,WIDTH*(left+18)//100)
              for y in range(top,bottom))
        if n<WIDTH//3:
            return False
    return any(c(25,y-1,73,y+5,dark)>210 and c(26,y,48,y+4,bright)>=10 and
               c(51,y,72,y+4,bright)>=10 for y in range(22,42))


def point(x,y):
    # Coordinates relative to the Unity surface, *not* Android screen
    # percentages. The two designated virtual panel sizes have different
    # toolbar and status insets. Unknown sizes must not receive taps.
    if (WIDTH,HEIGHT)==(540,1200):
        return x,y
    if (WIDTH,HEIGHT)==(380,844):
        return 15+round((x-6)*350/528),188+round((y-214)*624/940)
    raise ValueError("unrecognised virtual panel")


def home_level(raw):
    if not native_header(raw) or not green_start(raw):
        return None
    # Inspect only the white stage number on the gold pail. The single
    # upright stem of 1 and upper-right/lower-left diagonal of 2 must be
    # distinguishable, or the save can only be assessed by a reviewer.
    rgb=pixels(raw).rgb
    dots=[(x,y) for y in range(632,705) for x in range(245,302)
          if min(rgb(*point(x,y)))>210]
    if len(dots)<260:
        return None
    left,top=map(min,zip(*dots))
    right,bottom=map(max,zip(*dots))
    if not 19<=right-left<=47 or not 36<=bottom-top<=54:
        return None
    dotset=set(dots)
    def ink(x,y):
        x=left+(right-left)*x//100
        y=top+(bottom-top)*y//100
        return sum((i,j) in dotset for i in range(x-2,x+3) for j in range(y-2,y+3))>13
    if not (ink(50,94) and ink(50,10)):
        return None
    if ink(55,45) and ink(55,65) and not ink(88,32) and not ink(17,70):
        return 1
    if ink(82,30) and ink(80,43) and ink(45,79) and not ink(50,33) and not ink(88,71):
        return 2
    return None


def wallet_mark(raw):
    # Read the native coin badge only, never the compatibility wallet.
    # The initial figure repeated on a new process cannot prove a save.
    if not home_level(raw):
        return None
    rgb=pixels(raw).rgb
    # Check the old badge and a small neighbourhood of the new one
    # (gear at left, +94 of 750 design units). Move all three features
    # together. Never accept merely the correct number on some other UI.
    width=528 if WIDTH==540 else 350
    shift=round(width*94/750)
    for dx in (0,shift,shift-2,shift+2,shift-4,shift+4):
        mark=badge_ink(rgb,dx)
        if balance(mark) is not None:
            return mark
    return None


def badge_ink(rgb,dx):
    # Shift in physical pixels *after* mapping reference coordinates. The
    # compact panel repeats columns, so changing the input to point() would
    # change the digit strokes and invalidate the strict per-digit matcher.
    def badge(x,y):
        px,py=point(x,y)
        return rgb(px+dx,py)
    def cream(x,y):
        r,g,b=badge(x,y)
        return r>236 and g>229 and b>203 and r-b<38
    lines=[y for y in range(220,522) if cream(267,y) and cream(341,y)]
    if not lines or not 30<=max(lines)-min(lines)<=48 or len(lines)<29:
        return None
    mid=(max(lines)+min(lines))//2
    coin=sum(r>215 and g>109 and b<90 for y in range(mid-13,mid+14,2)
             for x in range(230,255,2) for r,g,b in [badge(x,y)])
    if coin<95:
        return None
    dots=[(x,y) for y in range(mid-13,mid+14) for x in range(270,340)
          for r,g,b in [badge(x,y)] if r<133 and b-r>45 and b-g>19 and b>100]
    if len(dots)<70:
        return None
    left,top=map(min,zip(*dots))
    right,bottom=map(max,zip(*dots))
    if not (20<=right-left<=63 and 9<=bottom-top<=21):
        return None
    return frozenset((x-left,y-top) for x,y in dots)


def match_ink(a,b):
    # Allow one reference pixel of raster-phase shift between HUD layouts.
    if not a or not b:
        return None
    def overlap(dx,dy):
        shifted={(x+dx,y+dy) for x,y in b}
        return len(a & shifted)/len(a | shifted)
    return max(overlap(dx,dy) for dx in (-1,0,1) for dy in (-1,0,1))


# Small, closed-set OCR for these two fresh Android 15 emulators only.
# Each hex integer is one row of the HUD's blue digit strokes, LSB at
# the left. Keep the two rasterisations separate. Unknown numbers, any
# other screen size or missing strokes must go to manual review.
DIGITS={
    (540,1200):{
        520:("3c03e0fe 7e07f0fe c70e1006 c30c0003 1c30c0003 1830c0003 1830e007f "
             "1830600e2 1830300c0 1830381c0 c301c1c0 c300e0c0 c60070e1 7e1ff87f 381ff83c"),
        545:("fe0700fe fe0700fe 6078006 306c003 306c003 3066003 7f06607f "
             "e20630e2 c00618c0 1c01ff9c0 1c01ff9c0 c00600c0 e10600e1 7f06007f 3c06003c"),
        "+25":("1f00000 1ff803fc0000 1ff807fe0000 1ff80f9e00e0 380f0400e0 "
               "380e0000e0 380e0000e0 7fc0f0000e0 ffc0f001fff 1ff807801fff "
               "1e0007801fff 3c0003c000e0 3c0001e000e0 3c0001f000e0 3e0400f800e0 "
               "1f1c007c00e0 1ffe1ffe0000 ffc1ffe0000 3f01ffe0000")},
    (380,844):{
        520:("7001c000 7001c000 ee0e30ff 820c0003 820c0003 820c0003 3820c00ff "
             "3820c00ff 3820200c0 3820381c0 3820381c0 8201c0c0 8e0070c3 8e0070c3 7c1ff03f"),
        545:("fe0f80ff 20d8003 20d8003 20c4003 7e0c40ff 7e0c40ff 800c30c0 "
             "801ff9c0 801ff9c0 800c00c0 e00c00c3 e00c00c3 7e0c003f"),
        "+25":("ff803fc0000 ff807fe0000 ff807fe0000 38070000e0 38070000e0 "
               "38070000e0 3fe070000e0 ffe07800fff ffe07800fff 1e00038000e0 "
               "1e0000e000e0 1e0000e000e0 1e00007000e0 e06007c00e0 e06007c00e0 "
               "ffe1ffe0000 1f81ffe0000 1f81ffe0000")}}


# The left-hand gear puts the same live counter on a different
# sub-pixel phase on the 350px game surface. Preserve the individual
# stroke checks instead of reducing the confidence threshold.
LEFT_GEAR={
    520:("1001c000 1001c000 ee0e30ff 820c0003 820c0003 820c0003 820e003f 820e003f "
         "820200c0 820180c0 820180c0 8201c0c0 820070e0 820070e0 7c0ff03f"),
    545:("fe0f80ff 20d8003 20d8003 20e4003 7e0e303f 7e0e303f 800e30c0 801ff8c0 "
         "801ff8c0 800e00c0 e00e00e0 e00e00e0 7e0e003f")}


def digits_match(dots,value):
    if match_strokes(dots,value,DIGITS.get((WIDTH,HEIGHT),{}).get(value)):
        return True
    return (WIDTH,HEIGHT)==(380,844) and match_strokes(dots,value,LEFT_GEAR.get(value))


def match_strokes(dots,value,template):
    if not dots or not template:
        return False
    wanted={(x,y) for y,line in enumerate(template.split())
            for x in range(48) if int(line,16)&(1<<x)}
    # Score individual digits too. A missing stroke on one digit should
    # not be masked by an otherwise correct match on the other two.
    edges=(0,15,31,48) if value=="+25" else (0,10,23,48)
    for left,right in zip(edges,edges[1:]):
        observed={p for p in dots if left<=p[0]<right}
        ref={p for p in wanted if left<=p[0]<right}
        if len(ref & observed)<.96*len(ref | observed):
            return False
    return len(wanted & dots)>=.96*len(wanted | dots)


def balance(mark):
    return next((n for n in (520,545) if digits_match(mark,n)),None)


def stable_wallet(before,after):
    a,b=wallet_mark(before),wallet_mark(after)
    if (match_ink(a,b) or 0)>=.96 and balance(a)==balance(b):
        return b
    return None


def victory_panel(raw):
    # Several independent parts of the first-level result screen must
    # coexist with the base reward. A multiplier, a full bar or the next
    # button alone is insufficient. Never press an ad/reward button.
    if not native_header(raw):
        return False
    rgb=pixels(raw).rgb
    blue=lambda r,g,b:r<133 and b-r>45 and b-g>19 and b>100
    def ratio(x1,y1,x2,y2,match):
        xs,ys=range(x1,x2,2),range(y1,y2,2)
        return sum(match(*rgb(*point(x,y))) for x in xs for y in ys)/(len(xs)*len(ys))
    if (ratio(170,366,350,417,blue)<.15
            or ratio(270,786,310,824,lambda r,g,b:r>214 and 90<g<225 and b<74)<.44
            or ratio(220,530,350,683,lambda r,g,b:r>210 and 80<=g<190 and b<80)<.25
            or ratio(290,943,467,991,lambda r,g,b:g>184 and g-r>65 and g-b>118)<.80):
        return False
    dots={(x,y) for x in range(332,384) for y in range(796,821)
          if blue(*rgb(*point(x,y)))}
    if not dots:
        return False
    left,top=map(min,zip(*dots))
    return digits_match({(x-left,y-top) for x,y in dots},"+25")


def progress_width(rgb,hud):
    # Estimate the horizontal blue fill only to choose the sampling cadence.
    # Never infer a win from a full bar or a guessed percentage.
    result=[]
    for y in range(hud+37,hud+41):
        line=[tuple(rgb(*point(x,y))) for x in range(118,382)]
        active=[i for i,(r,g,b) in enumerate(line) if r<115 and b-r>126 and b>214 and b-g>39]
        blank=sum(r>238 and g>235 and b>217 for r,g,b in line)
        if len(active)+blank<251 or active and (min(active)>5 or max(active)-len(active)>7):
            continue
        result.append(len(active))
    return round(100*max(result)/264) if result else None


def lesson(raw):
    return panel_lesson(pixels(raw))


def panel_lesson(c):
    # All motion checks use the same native HUD, banana and blue belt.
    # Track the actual lavender pail (not a moving belt arrow), occupancy
    # digit, score ink and exposed grey cells in the painting independently.
    if not panel_header(c):
        return None
    rgb=c.rgb
    def area(x1,y1,x2,y2,match):
        return sum(match(*rgb(*point(x,y))) for x in range(x1,x2,2)
                   for y in range(y1,y2,2))
    blue=lambda r,g,b: r<115 and 60<g<153 and b>100 and b-r>65 and b>g+30
    if getattr(c, 'movie', False):
        # 4:2:0 averages blue edges with the surrounding white badge.
        # Match dark luma on the very same coloured strokes, preserving
        # all positional and opposing-stroke checks. PNG is unchanged.
        blue=lambda r,g,b: r+2*g+b < 696 and b-r>8 and b>g
    sand=lambda r,g,b: 74<=r<=95 and abs(g-r)<4 and abs(b-r)<4
    lavender=lambda r,g,b: 143<r<205 and abs(r-g)<19 and b>184 and b-r>31
    orange=lambda r,g,b: r>170 and 56<g<155 and b<66 and r-g>81
    yellow=lambda r,g,b: r>168 and g>129 and b<91 and g-b>105
    brown=lambda r,g,b: 40<r<126 and g<74 and b<64 and r-g>17
    deck=lambda r,g,b: 50<r<133 and 62<g<145 and b>g+20 and b>r+32
    # The fixed double-inset build lifts the HUD and doubles the art.
    # Search the score pill for the gold star, ignoring the banana below.
    # The 76–82 layouts remain useful for regression replay.
    star=[y for y in range(220,457)
          if min(rgb(*point(381,y)))>216 and min(rgb(*point(466,y)))>216
          and sum(yellow(*rgb(*point(x,y))) for x in range(348,372))>5]
    if len(star)<6 or max(star)-min(star)>26:
        return None
    hud=(min(star)+max(star))//2
    if (area(77,678,453,719,deck)<1900 or area(197,hud-11,261,hud+12,blue)<16
            or area(348,hud-12,372,hud+12,yellow)<15):
        return None
    # A 0 has two side strokes. A 1 has a single centre stroke. Do not
    # use the immutable "/4" suffix as evidence that a bucket landed.
    badge=lambda a,b:sum(blue(*rgb(*point(x,y))) for y in range(745,751)
                          for x in range(a,b))
    one=badge(65,68)>8 and badge(62,65)<6 and badge(69,71)<5
    zero=badge(62,65)>7 and badge(69,71)>5 and badge(65,68)<5
    score=[x for x in range(378,480)
           if any(blue(*rgb(*point(x,y))) for y in range(hud-10,hud+10))]
    shelf=tuple(area(x-32,786,x+32,839,f)
                for x,f in [(117,lavender),(218,orange),(320,yellow),(422,brown)])
    xcols=[x for x in range(69,466,2)
           if sum(lavender(*rgb(*point(x,y))) for y in range(664,703,2))>6]
    body=(min(xcols)+max(xcols))//2 if len(xcols)>8 else None
    # The first empty triangles appear at the *upper corners*, far
    # outside the old board ROI once Unity uses the corrected safe area.
    holes=(area(116,332,424,462,sand) if hud<315 else area(178,476,361,546,sand))
    found=(air_label(rgb) if one and not zero and body is None and shelf[0]<15
           and min(shelf[1:])>70 and holes<4 else None)
    return dict(shelf=shelf, zero=zero, one=one, body=body, airborne=found,
                score=(max(score)-min(score)+1 if score else 0),
                hud=hud, progress=progress_width(rgb,hud), holes=holes,
                art=area(218,550,322,647,orange)>155 and area(218,550,320,647,yellow)>70,
                lift=area(75,725,457,779,lavender))


def first_pail(raw):
    hit=banana_bucket(raw)
    m=lesson(raw) if hit else None
    if (m and m["art"] and m["zero"] and not m["one"] and m["body"] is None
            and 5<=m["score"]<=15 and m["holes"]<4 and min(m["shelf"])>70):
        return point(117,814)
    return None


def on_belt(m):
    return (m and m["one"] and not m["zero"] and m["shelf"][0]<15
            and min(m["shelf"][1:])>70 and m["art"])


def absorbed(m):
    # Require score growth AND actual holes in the corresponding sand.
    # Combo numbers are rendered in colour and do not match these holes.
    return bool(on_belt(m) and m["score"]>=20 and m["holes"]>=6)


# White "4600" above the belt. One bit per ink pixel, as with the coin
# numerals. Compact has three known subpixel rasterisations. Do not accept
# just the outline or two trailing zeroes in a different quantity.
CAPACITY={
    540:("3001800c0000 fc07e07f01e0 1fe07f07f81f0 1cf0e782381f0 1c70e3801c1f8 "
         "3871c3801c1f8 3871c383fc1dc 3871c387fc1ce 3871c3873c1ce 3871c38e1c7ff "
         "3870e38e1c7ff 1c70e38e1c3c0 1ee0f707381c0 fe07f07f81c0 7c03e03f01c0",),
    380:("3c01f01f01f0 3c01f01f01f0 ff03f83f81f0 e38e3800e1f8 e38e3800e1f8 "
         "1c38e0800e1ce 1c38e0e3fe1ce 1c38e0e3fe1ce 1c38e0e38e1c7 1c38e0e38e3ff "
         "1c38e0e38e3ff e38e3838e1c0 ff03f83f81c0 ff03f83f81c0 3c01f01f01c0",
         "1001c01c0000 1001c01c0000 fe07f87f81f0 ee0e3803e1f8 ee0e3803e1f8 "
         "3838e3800e1f8 3838e381fe1ce 3838e381fe1ce 3838e387fe1c7 3838e3860e3ff "
         "3838e3860e3ff 3820e3860e3ff fe07f87381c0 fe07f87381c0 7c07e01f81c0",
         "7c01e01f81e0 fe07f87fc1f8 fe07f87fc1f8 e38e3801c1f8 838e1c01c1dc "
         "838e1c01c1dc 1838e1c7fc1c7 1838e1c71c1c7 1838e1c71c1c7 e38e1c71c7ff "
         "e3873871c1c0 e3873871c1c0 fe07f87f81c0 7c01e00e00c0 7c01e00e00c0")}


def capacity(dots):
    for mask in CAPACITY.get(WIDTH,()):
        ink={(x,y) for y,line in enumerate(mask.split()) for x in range(50)
             if int(line,16)&(1<<x)}
        if (match_ink(ink,dots) or 0)<.87:
            continue
        def digit(x):
            ref={p for p in ink if x<=p[0]<x+13}
            read={p for p in dots if x<=p[0]<x+13}
            return (match_ink(ref,read) or 0)>=.82
        if all(digit(x) for x in (0,13,26,39)):
            return True
    return False


def air_label(rgb):
    # A landed bucket also has a 4600 label, but centred at y~705.
    # Restrict the search to the visible arc above the conveyor and
    # locate outlined white ink, not the pale banana frame or glove.
    def white(x,y):
        c=rgb(*point(x,y))
        return min(c)>185 and max(c)-min(c)<31
    def dark(x,y):
        return max(rgb(*point(x,y)))<78
    rim=((2,0),(-2,0),(0,2),(0,-2),(3,0),(-3,0),(0,3),(0,-3))
    dots={(x,y) for x in range(98,236) for y in range(613,695)
          if white(x,y) and any(dark(x+i,y+j) for i,j in rim)}
    if len(dots)<225:
        return None
    l,t=map(min,zip(*dots))
    r,b=map(max,zip(*dots))
    cx,cy=(l+r)//2,(t+b)//2
    if not (47<=r-l<=51 and 12<=b-t<=16 and 626<=cy<=686):
        return None
    if sum(dark(x,y) for x in range(l-2,r+3) for y in range(t-2,b+3))<154:
        return None
    ink={(x-l,y-t) for x in range(l,r+1) for y in range(t,b+1) if white(x,y)}
    if not capacity(ink):
        return None
    # Require the much larger, lavender 3D pail directly above that
    # numeral. Check both its base and rim, plus the hollow's shadow
    # between the two lit areas. A flat lavender board cannot qualify.
    def at(dx,dy):
        return rgb(*point(cx+dx,cy+dy))
    def lavender(x,y):
        r,g,b=at(x,y)
        return 129<=r<=199 and -3<=r-g<=24 and b>159 and 24<=b-r<=57
    for xs,ys in ((range(-25,26),range(-53,-28)),(range(-18,19),range(-26,-12))):
        if sum(lavender(x,y) for x in xs for y in ys)<.89*len(xs)*len(ys):
            return None
    def light(lo,hi):
        return sum(at(x,y)[0] for x in range(lo,hi) for y in range(-50,-31))/((hi-lo)*19)
    shade=light(13,21)
    if light(-10,-1)-shade<20 or light(25,29)-shade<13:
        return None
    return cx,cy,4600


def trajectory(samples,windows=None):
    # Three distinct, ordered observations in a single source. Never
    # infer an unobserved throw from score, the occupancy change, the
    # glove, elapsed time or a 4600 already rolling along the belt.
    before=None
    for i,m in enumerate(samples):
        if not m:
            continue
        if (m["zero"] and not m["one"] and m["body"] is None and m["art"]
                and min(m["shelf"])>70 and 5<=m["score"]<=15 and m["holes"]<4):
            if before is None:
                before=i
        if before is None:
            continue
        if on_belt(m) and m["body"] is not None:
            return None
        mark=m.get("airborne")
        if (mark and on_belt(m) and m["body"] is None and mark[2]==4600 and
                5<=m["score"]<=15 and m["holes"]<4 and m["progress"]==0):
            if windows and windows[before] and windows[i] and windows[before][1]>windows[i][0]:
                return None
            for j in range(i+1,len(samples)):
                if windows and windows[i] and windows[j] and windows[i][1]>windows[j][0]:
                    continue
                n=samples[j]
                if n and n["zero"]:
                    return None
                if on_belt(n) and n["body"] is not None:
                    return (before,i,j) if n["body"]>mark[0]+7 else None
    return None


def flight(samples):
    return trajectory(samples) is not None


def log_throw(source,tags,readings,path):
    with (OUT/"flight.txt").open("a") as log:
        for step,index in zip(("shelf","air","belt"),path):
            log.write("%s %s %s %s\n"%(source,step,tags[index],readings[index]))


def decode_throw(executable,clip):
    import tempfile
    # Only the original frames of the short, silent screenrecord clip.
    # PAM carries the actual raster dimensions, so do not infer the panel
    # from total bytes. No rescaling, interpolation or invented timebase.
    header=("P7\nWIDTH %d\nHEIGHT %d\nDEPTH 4\nMAXVAL 255\n"
            "TUPLTYPE RGB_ALPHA\nENDHDR\n"%(WIDTH,HEIGHT)).encode()
    n=WIDTH*HEIGHT*4
    stride=n+len(header)
    with tempfile.TemporaryFile(dir=OUT) as frames:
        cmd=[executable,"-nostdin","-hide_banner","-loglevel","error","-xerror",
             "-threads","1","-protocol_whitelist","file,pipe","-f","mov","-i",str(clip),
             "-map","0:v:0","-an","-sn","-dn","-vsync","0","-threads","1",
             "-c:v","pam","-pix_fmt","rgba","-frames:v","60","-f","image2pipe","pipe:1"]
        status=subprocess.run(cmd,stdin=subprocess.DEVNULL,stdout=frames,
                              stderr=subprocess.DEVNULL,timeout=12,check=False)
        count,extra=divmod(frames.tell(),stride)
        if status.returncode or extra or not 3<=count<=60:
            stage("throw-movie-invalid")
            return False
        frames.seek(0)
        samples=[]
        for index in range(count):
            if frames.read(len(header))!=header:
                stage("throw-movie-panel-mismatch")
                return False
            raw=frames.read(n)
            if len(raw)!=n:
                return False
            row=WIDTH*4
            # Only the header needs the averaged grid. Body, label and
            # HUD still use the unmodified, full-resolution RGB values.
            c=sample([raw[i:i+row] for i in range(0,n,row)],4,21,46)
            c.movie=True
            samples.append(panel_lesson(c))
        path=trajectory(samples)
        stage("throw-movie-frames-%d"%count)
        if not path:
            stage("throw-movie-flight-unconfirmed")
            return False
        tags=["throw-frame-%03d"%(i+1) for i in range(count)]
        for i in path:
            frames.seek(i*stride+len(header))
            png=rgba_png(frames.read(n))
            if not png:
                return False
            (OUT/(tags[i]+".png")).write_bytes(png)
        log_throw("movie",tags,samples,path)
        stage("throw-movie-air-frame-%d"%(path[1]+1))
        return True


def movie_flight(pid):
    import shutil
    clip=OUT/"throw.mp4"
    if not (SAFE and OBSERVE==1350 and SERIAL=="emulator-5554"
            and re.fullmatch(rb"[0-9]+",pid) and clip.is_file()):
        return False
    try:
        if (not 0<clip.stat().st_size<12_000_000 or any(
                (OUT/("pid-"+tag+".txt")).read_bytes().strip()!=pid
                for tag in ("throw","landed"))):
            stage("throw-movie-provenance-unconfirmed")
            return False
        ffmpeg=shutil.which("ffmpeg")
        if not ffmpeg:
            stage("throw-movie-ffmpeg-unavailable")
            return False
        return decode_throw(ffmpeg,clip)
    except (OSError,subprocess.TimeoutExpired):
        stage("throw-movie-unreadable")
        return False


def motion(samples):
    aboard=[m["body"] for m in samples if on_belt(m) and m["body"] is not None]
    return dict(pickup=bool(aboard), travel=len(aboard)>=2 and max(aboard)-min(aboard)>=25,
                absorption=any(absorbed(m) for m in samples))


def purple(raw):
    c = pixels(raw)
    if not c:
        return None
    rows = [y for y in range(94,157)
            if c(9,y,91,y+1,lambda r,g,b:b>191 and 85<r<175 and b>g+90)>64]
    if not rows or not 6 <= len(rows) <= 15 or rows[-1]-rows[0] > 14:
        return None
    return (rows[0]+rows[-1])//2


def activity_key(focus):
    # Use the exact SandActivity instance and task, not just a package
    # substring or the topmost process in an unrelated task.
    apps=focus.partition("FocusedApplications:")[2].partition("FocusedWindows:")[0]
    m=re.search(r"displayId=0, name='ActivityRecord\{(\w+) u0 "+re.escape(SAND)+r" t(\d+)\}'",apps)
    return m.groups() if m else None


def menu_identity(before,now):
    key=activity_key(before)
    if not key or key!=activity_key(now) or "mTopFocusedDisplayId=0" not in now:
        return None
    keyboard=now.partition("FocusedWindows:")[2].strip()
    if keyboard=="<none>":
        return "released"
    if re.fullmatch(r"displayId=0, name='\w+ "+re.escape(SAND)+"'",keyboard):
        return "owned"
    return None


def menu_snapshot(tag,pid):
    # A pause deliberately removes keyboard focus from the non-touchable
    # Unity window (backTarget(false)). The lower WebView still receives
    # touches. This exception applies only to the two exit dialogs. Keep
    # the full keyboard-focus requirement for every action inside Unity.
    if (not SAFE or not pid or tag not in ("pause-menu","pause-menu-retry","confirm-exit")
            or adb("shell","pidof",PKG+":sand").strip()!=pid):
        return None
    focus_snapshot(tag)
    before=(OUT/"focus-before-back.txt").read_text()
    now=(OUT/("focus-"+tag+".txt")).read_text()
    keyboard=menu_identity(before,now)
    if not keyboard or resumed()!=SAND:
        stage(tag+"-owner-unconfirmed")
        return None
    raw=screenshot(tag)
    if not raw or adb("shell","pidof",PKG+":sand").strip()!=pid or resumed()!=SAND:
        stage(tag+"-transition-unconfirmed")
        return None
    (OUT/("pid-"+tag+".txt")).write_bytes(pid)
    stage(tag+"-keyboard-"+keyboard)
    return raw


def sand_menu_target(raw,confirmation):
    # Do not send Back or tap a guessed coordinate if the host has not
    # rendered the new sheet. Require its gold title, two blue edges, paired
    # action row, and the labelled green button at the bottom.
    c=pixels(raw)
    if not c:return
    green=lambda r,g,b:g>178 and g-r>59 and g-b>120
    gold=lambda r,g,b:r>218 and 102<g<229 and b<78
    blue=lambda r,g,b:b>170 and b-r>90 and b-g>30
    white=lambda r,g,b:min(r,g,b)>223
    def row(y,a,b,test):
        return sum(test(*c.rgb(x,y)) for x in range(WIDTH*a//100,WIDTH*b//100,2))
    lines=[y for y in range(HEIGHT//2,HEIGHT*3//4)
           if row(y,58,79,green)>WIDTH*.055]
    bands=[(a,b) for a,b in _lesson_runs(lines) if b-a>HEIGHT*.012]
    if not bands:return
    top=bands[0][0]
    bottom=bands[-1][1]
    if not HEIGHT*.03<bottom-top<HEIGHT*.106:return
    cy=(top+bottom)//2
    if not HEIGHT*.52<cy<HEIGHT*.741:return
    edge=sum(row(y,2,16,blue)>1 and row(y,84,98,blue)>1 for y in range(HEIGHT//4,cy,3))
    if edge<HEIGHT*.025:return
    if sum(row(y,37,63,gold)>WIDTH*.051 for y in range(HEIGHT//5,HEIGHT//2,3))<4:return
    def labelled(y,a,b,test):
        if y<15 or y>=HEIGHT-15:return False
        return (sum(row(j,a,b,test) for j in range(y-10,y+11))>WIDTH*.58 and
                sum(row(j,a,b,white) for j in range(y-8,y+9))>WIDTH*.075)
    if confirmation:
        if (labelled(cy,23,44,gold) and labelled(cy,56,77,green)
                and row(cy,42,58,green)<WIDTH*.04):
            return WIDTH*33//100,cy
        return
    if not labelled(cy,35,65,green):return
    orange=[y for y in range(HEIGHT//3,top)
            if row(y,56,77,gold)>WIDTH*.055 and row(y,23,44,gold)>WIDTH*.055]
    if not orange:return
    # Take the last paired row immediately before the full-width footer.
    # Group through the short breaks caused by text and button icons.
    y=orange[-1]
    lo=y
    for v in reversed(orange[:-1]):
        if lo-v>HEIGHT*.017 or y-v>HEIGHT*.076:break
        lo=v
    y=(lo+y)//2
    if (HEIGHT*.047<cy-y<HEIGHT*.122 and labelled(y,23,44,gold)
        and labelled(y,56,77,gold) and row(y,46,54,gold)<WIDTH*.027):
        return WIDTH*67//100,y


def menu_target(raw,confirmation):
    if os.getenv('SAND_MENU_ART')=='1':return sand_menu_target(raw,confirmation)
    y=purple(raw)
    if not y:
        return None
    c=pixels(raw)
    def ink(left,mid,right):
        return sum(min(c.rgb(x,j))>208 for x in range(WIDTH*left//100,WIDTH*right//100)
                   for j in range(HEIGHT*(mid-3)//200,HEIGHT*(mid+3)//200))
    if ink(40,y,60)<WIDTH//5:
        return None
    if os.getenv('SAND_FULLSCREEN')=='1':
        # Exit uses two buttons per row and the compact sand shortcuts.
        # Locate it from the highlighted footer, label and size of the sheet.
        if confirmation:
            if (not 101<=y<=119 or ink(12,y-(31 if WIDTH/HEIGHT>.55 else 25),55)<WIDTH//9 or
                ink(38,y+(16 if WIDTH/HEIGHT>.55 else 14),62)<WIDTH//8):
                return None
            return WIDTH//2,HEIGHT*y//200
        gap=15 if WIDTH/HEIGHT<.55 else 17
        if (not 125<=y<=148 or ink(57,y-gap,85)<WIDTH//8 or
            ink(16,y-gap,43)<WIDTH//8 or ink(16,y-2*gap,85)<WIDTH//4):
            return None
        return WIDTH*70//100,HEIGHT*(y-gap)//200
    if confirmation:
        if not 107<=y<=124 or ink(9,y-28,36)<WIDTH//4 or ink(40,y+14,60)<WIDTH//6:
            return None
        return WIDTH//2,HEIGHT*y//200
    if (not 127<=y<=143 or ink(68,y-14,88)<WIDTH//6
            or c(30,y-35,70,y-24,lambda r,g,b:g-r>20 and b-r>24 and 50<b<98)<145):
        return None
    return WIDTH*78//100,HEIGHT*(y-14)//200


def leave_by_picture(pid):
    for tag in ("pause-menu","pause-menu-retry","pause-menu-retry"):
        target=menu_target(menu_snapshot(tag,pid),False)
        if target:
            break
        time.sleep(1.5)
    else:
        return False
    stage("pause-menu-exit")
    tap(target)
    time.sleep(1.4)
    target=menu_target(menu_snapshot("confirm-exit",pid),True)
    if not target:
        return False
    stage("confirm-exit")
    tap(target)
    time.sleep(1.8)
    return True


def metrics(tag,raw):
    m=lesson(raw)
    if m:
        with (OUT/"lesson.txt").open("a") as stream:
            stream.write(tag+" "+str(m)+"\n")
    return m


def next_pail(m,index):
    if not m or not 1<=index<=3:
        return None
    # Only tap the next visible starter pail on the original shelf. Never
    # infer a target from elapsed time or touch modal buttons/ads.
    if max(m["shelf"][:index])>=25 or min(m["shelf"][index:])<=75:
        return None
    return point((117,218,320,422)[index],814)


def transition(trial):
    # Unity overlays are not accessible as Android buttons. Preserve the
    # full animation and report possible controls for manual identification;
    # never infer "continue" from a colour, buy a reward or touch an ad.
    stage("settlement-for-review")
    wins=set()
    prev=None
    for i,delay in enumerate((.4,1,2,3,4)):
        tag="settlement-%d"%i
        raw=snap(tag,trial.pid,delay)
        if not raw:
            return
        if not trial.victory and victory_panel(raw):
            # Require distinct renders, not the same frozen screenshot.
            wins.add(raw)
            stage("base-reward-plus-25-read-%d"%len(wins))
            if len(wins)>=2:
                trial.victory=True
                wins.clear()
                stage("banana-victory-panel-confirmed")
        if home_level(raw)==2:
            if prev:
                trial.settled_wallet=stable_wallet(prev,raw)
                stage("stage-two-home-before-exit")
                return
            prev=raw
        else:
            prev=None
        m=metrics(tag,raw)
        if m and m["progress"] is not None and m["progress"]<10:
            stage("subsequent-board-for-review")
    # Positive accessibility labels, when present, are logged individually.
    # A missing tree remains unknown and must never authorize a coordinate.
    nodes=ui("level-settlement")
    for label,event in (("下一关","next-level"),("返回主页","back-home"),
                        ("回到主页","back-home"),("领取","claim")):
        if find(nodes,label):
            stage("settlement-control-"+event)


def watch_level(trial):
    # Spend a longer CI observation allocation exclusively on a level that
    # has already passed the *same* startup, interaction and sand checks.
    # Sample sparsely while Unity is running to reduce software GPU stalls.
    if OBSERVE>545 and SAFE and trial.entered and trial.movement and trial.four:
        signal.alarm(max(1,int(START+OBSERVE-time.monotonic())))
        stage("level-observation-extended")
    deadline=START+OBSERVE-(135 if OBSERVE>545 else 100)
    gaps=steady=index=0
    pid=trial.pid
    while time.monotonic()<deadline:
        delay=4
        if OBSERVE>545:
            delay=14 if trial.progress<82 else 5
            if trial.progress>=95 and steady<6:
                delay=1.2
        if gaps:
            delay=.65
        if time.monotonic()+delay>=deadline:
            break
        tag="progress-%03d"%index
        index+=1
        raw=snap(tag,pid,delay)
        if not raw:
            return
        m=metrics(tag,raw)
        pct=m["progress"] if m else None
        if pct is not None and not (trial.progress>=90 and pct<10):
            gaps=0
            steady=steady+1 if pct<=trial.progress else 0
            if trial.progress//10 < pct//10:
                stage("progress-bar-estimate-%d"%pct)
            trial.progress=max(trial.progress,pct)
        else:
            gaps+=1
            if gaps>=2 and trial.progress>=90:
                transition(trial)
                break
            if gaps>=4:
                stage("board-lost-for-review")
                break
    stage("peak-progress-bar-estimate-%d"%trial.progress)
    # Reopen even when the observation limit was reached. The check will
    # record an unchanged first level without classifying it as a win.
    stage("awaiting-save-reopen")


def finish_lesson(trial,last):
    pid=trial.pid
    for i,name in enumerate(("orange","yellow","brown"),1):
        # The immediately preceding burst has a verified foreground owner
        # and the first pail cannot change the other three shelf positions.
        target=next_pail(last,i) if i==1 and absorbed(last) else None
        if not target:
            for j in range(3):
                tag=name+"-before-%d"%j
                frame=snap(tag,pid,.8)
                if not frame:
                    return
                target=next_pail(metrics(tag,frame),i)
                if target:
                    break
        if not target or not owner(name+"-tap",pid):
            stage(name+"-target-unconfirmed")
            return
        stage(name+"-tap")
        tap(target)
    for j in range(3):
        tag="fourth-after-%d"%j
        m=metrics(tag,snap(tag,pid,1.4))
        if m and max(m["shelf"])<25:
            stage("four-shelf-departures-observed")
            trial.four=True
            break
    if not trial.four:
        stage("fourth-pickup-unconfirmed")
        return
    watch_level(trial)


def restore_check(pid):
    if not home_and_back(pid):
        screenshot("return-unconfirmed")
        return False
    readings=[]
    for i,delay in enumerate((4,1.2,1.5,.25,.61,.35,.94)):
        tag="visual-return" if not i else "return-%d"%i
        raw=snap(tag,pid,delay)
        if not raw:
            screenshot("return-unconfirmed")
            return False
        m=metrics(tag,raw)
        if not absorbed(m):
            return False
        readings.append(m)
        # A frozen screenshot with the right task, controls and score is
        # insufficient. Require renewed motion on the restored board.
        if all(motion(readings).values()):
            return True
    return False


TAB_X=(110,270,430)


def selected_tab(raw):
    # Inside the native surface only. Require the whole three-button strip,
    # not an isolated gold rectangle elsewhere in the scene.
    if not raw or not native_header(raw):
        return None
    rgb=pixels(raw).rgb
    current=[]
    for i,cx in enumerate(TAB_X):
        blue=gold=0
        # Test the two gutters, outside the large original icons.
        # Their red/gold edges are not the selection highlight.
        for y in range(1054,1127,2):
            for dx in range(57,65,2):
                for x in (cx-dx,cx+dx):
                    r,g,b=rgb(*point(x,y))
                    blue+=b>145 and b-r>60 and b-g>10
                    gold+=r>213 and g>126 and b<112
        if gold>206 and gold>blue*2:
            current.append(i)
        elif not (blue>206 and blue>gold*2):
            return None
    return current[0] if len(current)==1 else None


def visit_tabs(pid,home,wallet):
    # One visit per tab on the first fresh profile only. Re-sample a
    # transition if necessary, never re-tap or touch a shop item.
    if selected_tab(home)!=1:
        stage("nav-strip-unconfirmed")
        return None
    for index,name in ((0,"collection"),(2,"shop"),(1,"home")):
        tag="nav-"+name
        if not owner(tag+"-before",pid):
            return None
        tap(point(TAB_X[index],1090))
        for attempt in range(3):
            raw=snap(tag+("-retry%d"%attempt if attempt else ""),pid,2.15)
            if not raw:
                return None
            if selected_tab(raw)!=index:
                continue
            if index==1:
                if home_level(raw)!=1 or not green_start(raw):
                    continue
                current=wallet_mark(raw)
                if balance(current)!=520 or (match_ink(current,wallet) or 0)<.96:
                    continue
            elif green_start(raw):
                continue
            if index==2:
                raw=snap("nav-shop-loaded",pid,6)
                if not raw or selected_tab(raw)!=2:
                    stage("shop-transition-unconfirmed")
                    return None
            if index==0:
                # Keep the first frame as well. A short-lived placeholder
                # must not be mistaken for the final virtualised grid.
                for seconds,pause in ((6,3),(12,5)):
                    raw=snap(tag+"-after-%d"%seconds,pid,pause)
                    if not raw or selected_tab(raw)!=0:
                        stage("collection-transition-unconfirmed")
                        return None
            stage(tag+"-observed")
            break
        else:
            stage(tag+"-unconfirmed")
            return None
    return raw


def saved_album(raw,pid):
    # Compare the 0/2500 grid to a fresh process after a verified victory.
    # Stay inside the collection. No blind swipes, item clicks or purchases.
    if selected_tab(raw)!=1 or not owner("album-before",pid):
        return
    tap(point(TAB_X[0],1090))
    for delay,name in ((2,"first"),(8,"loaded")):
        frame=snap("saved-album-"+name,pid,delay)
        if selected_tab(frame)!=0:
            stage("saved-album-unconfirmed")
            return
    # A green frame and a wide ivory panel distinguish the chapter list
    # from the virtualised unit grid. Only open the first unlocked chapter.
    rgb=pixels(frame).rgb
    ivory=sum(1 for y in range(410,520,4) for x in range(245,475,4)
              for r,g,b in [rgb(*point(x,y))] if r>230 and g>210 and b>165)
    if ivory>450 and owner("saved-album-chapter",pid):
        tap(point(450,474))
        detail=snap("saved-album-detail",pid,3)
        if selected_tab(detail)!=0 or not owner("saved-album-detail",pid):
            return
        tap(point(50,344))
        frame=snap("saved-album-back",pid,2.2)
        if selected_tab(frame)!=0:
            return
    if not owner("saved-album-scroll",pid):
        return
    adb("shell","input","swipe",*point(270,906),*point(270,545),525)
    frame=snap("saved-album-scroll",pid,2.2)
    stage("saved-album-sampled" if selected_tab(frame)==0 else "album-scroll-unconfirmed")


def check_settings(raw,pid):
    # The final, fresh process only. Never press on the level or spend
    # currency. Require the blue and white top-left gear in the verified
    # new layout. The usual Android back/exit flow follows this snapshot.
    if not native_header(raw) or not green_start(raw):
        return
    rgb=pixels(raw).rgb
    blue=white=0
    for y in range(240,282):
        for x in range(31,70):
            r,g,b=rgb(*point(x,y))
            blue+=b>180 and r<94 and b-g>40
            white+=min(r,g,b)>210
    if blue<270 or white<270 or not owner("settings-before",pid):
        stage("settings-gear-unconfirmed")
        return
    tap(point(50,261))
    popup=snap("nav-settings",pid,1.7)
    stage("settings-dialog-captured" if popup and not green_start(popup)
          else "settings-dialog-unconfirmed")
    # The new in-game modal owns Back before the lobby menu does.
    # Close the actual modal, then confirm the home screen before leave().
    if popup and not green_start(popup) and owner("settings-before-close",pid):
        adb("shell","input","keyevent","BACK")
        home=snap("nav-settings-back",pid,2.5)
        stage("settings-closed" if home and green_start(home) and selected_tab(home)==1
              else "settings-close-unconfirmed")



def visual_trial(trial,raw,pid,accessible=False):
    # The transparent activity can hide the WebView's accessibility tree.
    # Visual milestones have their own evidence, but can never stand in
    # for an accessibility pass. Always use the same foreground process.
    if not pid or not native_header(raw) or not green_start(raw):
        return None
    check=snap("visual-home",pid,1.3)
    button=green_start(check)
    if not button or not native_header(check):
        return None
    trial.pid=pid
    trial.controls=accessible
    trial.entered=True
    stage("native-home-observed")
    trial.wallet=stable_wallet(raw,check)
    if not trial.wallet:
        extra=snap("balance-check",pid,1.2)
        if not extra or home_level(check)!=home_level(extra):
            stage("home-balance-unconfirmed")
            return False
        trial.wallet=stable_wallet(check,extra)
    stage("stable-balance-figures" if trial.wallet else "balance-figures-unconfirmed")
    amount=balance(trial.wallet)
    stage("native-balance-%d"%amount if amount else "native-balance-unreadable")
    if trial.index>=4:
        # 1 -> 2, with repeated reads, is required. This is independent
        # of any fluctuations in the score/particles or transient overlays.
        trial.saved=home_level(raw)==home_level(check)==2
        stage("stage-two-observed" if trial.saved else "saved-level-unconfirmed")
        if trial.index==4 and trial.saved and amount==545 and OBSERVE==1350:
            saved_album(check,pid)
        if trial.index==5 and trial.saved and amount==545:
            check_settings(check,pid)
        return trial.saved
    if home_level(check)!=1 or home_level(raw)!=1:
        stage("fresh-stage-unconfirmed")
        return False
    if trial.index==1:
        if amount==520 and time.monotonic()-START<130:
            returned=visit_tabs(pid,check,trial.wallet)
            # Never reuse a pre-navigation button or an obsolete PID.
            button=green_start(returned) if returned else None
            if not button or not owner("nav-return",pid):
                stage("nav-return-unconfirmed")
                return False
        else:
            stage("nav-skipped-wallet-or-budget")
    tap(button)
    stage("green-start-tap")
    for n in range(1,5):
        board=snap("board-%d"%n,pid,3)
        if not board:
            return False
        target=first_pail(board)
        if target:
            board_tag="board-%d"%n
            before=metrics(board_tag,board)
            break
    else:
        stage("banana-tutorial-unconfirmed")
        return False
    if accessible:
        board=evidence("level-controls",pid)
        trial.controls=bool(board)
        if board is False:
            return False
        if not board:
            board=snap("level-visual",pid)
        target=first_pail(board)
        # The animated tutor glove can cover the pail between the
        # preflight and accessibility snapshots. No tap has happened yet.
        # Re-observe the same process and apply the identical predicates.
        for n in range(3):
            if target:
                break
            tag="shelf-check-%d"%n
            board=snap(tag,pid,.36)
            if not board:
                return False
            target=first_pail(board)
            if target:
                board_tag=tag
                before=metrics(tag,board)
    if not target or not owner("throw",pid):
        return False
    # Capture the burst BEFORE doing any PNG analysis. This is particularly
    # important on ARM translation where decoding can outlast a whole throw.
    stage("banana-bucket-tap")
    windows=[None]  # The board was observed strictly before the tap.
    pictures=burst(pid,target,trial.index==3,windows)
    if not pictures:
        stage("burst-pid-or-image-unconfirmed")
        return False
    if not owner("landed",pid):
        return False
    tags=[board_tag]+[tag for tag,image in pictures]
    samples=[metrics(tag,image) for tag,image in pictures]
    pictures.clear()
    for i in range(2):
        if all(motion(samples).values()):
            break
        tag="late-%d"%i
        samples.append(metrics(tag,snap(tag,pid,1.5)))
        tags.append(tag)
        windows.append(None)  # Sequential, after both streams finished.
    # Ordering by midpoint is only for review. When exposures overlap,
    # require a later non-overlapping landing, or use the independent clip.
    readings=[before]+samples
    path=trajectory(readings,windows)
    if path:
        log_throw("adb",tags,readings,path)
        stage("throw-adb-air-"+tags[path[1]])
        trial.airborne=True
    marks=motion(samples)
    for key,ok in marks.items():
        stage(key+("-observed" if ok else "-unconfirmed"))
    trial.movement=all(marks.values())
    if not trial.movement:
        stage("mid-flight-candidate-for-review" if trial.airborne else "mid-flight-not-sampled")
        return False
    if trial.index in (1,2):
        trial.restored=bool(restore_check(pid))
        stage("restored-and-moving" if trial.restored else "restore-unconfirmed")
    else:
        finish_lesson(trial,samples[-1])
    if trial.controls:
        trial.controls=bool(evidence("restored" if trial.index<3 else "final",pid))
    # No ffmpeg work during launch, controls, HOME or the live level.
    # The movie may prove the throw only. It cannot replace ADB input,
    # travel, absorption, resume, victory, exit or persistence checks.
    from_movie=movie_flight(pid)
    trial.airborne=trial.airborne or from_movie
    stage("mid-flight-candidate-for-review" if trial.airborne else "mid-flight-not-sampled")
    return True


def evidence(tag, expected):
    for attempt in range(2):
        key = tag if not attempt else tag+"-retry"
        raw = screenshot(key)
        nodes = ui(key)
        if any("兼容模式" in p[0] and "进入兼容模式" != p[0] for p in nodes):
            stage("compatibility-failure")
            return False
        if nodes and not ready(nodes):
            return None
        if raw and ready(nodes) and engine(key):
            if (OUT / ("pid-"+key+".txt")).read_bytes() == expected:
                return raw
            return False
        time.sleep(.4)
    return None


def enter(trial):
    nodes=detail()
    stage("sand-detail")
    screenshot("detail")
    tap(find(nodes,"单人游玩"))
    start=time.monotonic()
    # Keep all original deadlines. No screenshots, taps or accessibility
    # queries inside Unity's 16 second foreground budget.
    pid=None
    for n in (3,10,19,26,33,42):
        time.sleep(max(0,start+n-time.monotonic()))
        tag="at-%02ds"%n
        running=engine(tag)
        if running:
            sample=(OUT/("pid-"+tag+".txt")).read_bytes()
            if pid and sample!=pid:
                stage("engine-replaced")
                return
            pid=sample
        if n<19:
            continue
        focus_snapshot(tag)
        raw=evidence(tag,pid)
        if raw is False:
            return
        if not running:
            if n>=26:
                break
            continue
        accessible=False
        if raw:
            stage("native-controls-observed")
            time.sleep(2)
            raw=evidence("confirm-%d"%n,pid)
            if raw is False:
                return
            accessible=bool(raw)
        if not raw:
            raw=snap("preview-%d"%n,pid)
        if raw and visual_trial(trial,raw,pid,accessible) is not None:
            return
    stage("native-start-unconfirmed")



def full_home(raw):
    c=pixels(raw)
    if not c:
        return False
    sky=lambda r,g,b:b>124 and g>105 and b>r+40
    sand=lambda r,g,b:r>196 and g>105 and b<182
    lime=lambda r,g,b:g>154 and g>r+43 and g>b+68
    return (_Lesson(*_lesson_pixels(raw)).start() and c(28,114,72,168,lime)>95 and c(0,18,100,51,sand)>480 and c(0,20,100,150,sand)>2100
            and c(0,179,100,200,sky)>390 and c(0,0,100,14,lambda r,g,b:max(r,g,b)>108)>290)


def failed_launch(n,last_pid):
    """Read-only, post-failure evidence. Never replay a failed attempt."""
    if not SAFE or not re.fullmatch("emulator-[0-9]+",SERIAL):
        return
    tag="entry-failed-%d"%n
    raw=screenshot(tag)
    stage(tag)
    task_history(tag)
    # Restrict diagnostics to this trial and this process. Filter in
    # memory, retaining only the enumerated startup/exit milestones.
    if re.fullmatch(rb"[0-9]+",last_pid):
        pid=last_pid.decode("ascii")
        logs=adb("logcat","-d","--pid="+pid,"-t","1200",timeout=5)
        summary=timeline(logs)
        if summary:(OUT/("timing-"+tag+".txt")).write_text(summary)
        data=adb("shell","dumpsys","activity","exit-info",PKG,timeout=5).decode("utf-8","replace")
        for row in re.split(r"ApplicationExitInfo\s*#\d+\s*:",data)[1:]:
            if (not re.search(r"\bpid="+pid+r"\b",row)
                    or not re.search(r"\bprocess="+re.escape(PKG+":sand")+r"(?:\s|$)",row)):
                continue
            reason=re.search(r"\breason=(\d{1,3})\b",row)
            status=re.search(r"\bstatus=(-?\d{1,5})\b",row)
            if reason and status:stage("sand-exit-reason-"+reason[1]+"-status-"+status[1])
            break
    # Never navigate away from an active or unconfirmed native game.
    # A matching WebView, menu, beach, pail, green button and sea are
    # required before opening the existing local-only diagnostic sheet.
    host=adb("shell","pidof",PKG).strip()
    if (not re.fullmatch(rb"[0-9]+",host) or adb("shell","pidof",PKG+":sand").strip()
            or resumed()!=MAIN or not raw or full_home(raw)):
        return
    view=_lesson_pixels(raw)
    c=pixels(raw)
    if (not view or not c or not _Lesson(*view).start()
            or c(39,42,65,62,lambda r,g,b:b>114 and b-r>=32)<45
            or c(28,125,72,158,lambda r,g,b:g>153 and g-r>52 and g-b>99)<200
            or c(10,166,93,177,lambda r,g,b:b>170 and b-r>110)<240):
        return
    nodes=ui("fallback-check")
    if (not find(nodes,"菜单") or not find(nodes,"沙画消消消") or
            any("正在准备沙画" in t or "正在载入进度" in t for t,*_ in nodes)
            or resumed()!=MAIN or adb("shell","pidof",PKG+":sand").strip()):
        return
    stage("web-home-without-unity")
    if leave(None,host):
        diagnostic()


def full_enter(n):
    nodes=detail()
    stage("full-detail-%d"%n)
    screenshot("detail-%d"%n)
    tap(find(nodes,"单人游玩"))
    start=time.monotonic()
    last_pid=b""
    for sec in (20,27,35,45,55):
        time.sleep(max(0,start+sec-time.monotonic()))
        pid=adb("shell","pidof",PKG+":sand").strip()
        if not re.fullmatch(rb"[0-9]+",pid):
            break
        if last_pid and pid!=last_pid:
            stage("entry-unexpected-process-replacement")
            break
        last_pid=pid
        raw=snap("entry-%d-%d"%(n,sec),pid)
        if full_home(raw):
            stage("full-native-home-%d"%n)
            return pid,raw
    try:
        failed_launch(n,last_pid)
    except (RuntimeError,ValueError,OSError,subprocess.TimeoutExpired):
        stage("launch-diagnostic-incomplete")
    raise RuntimeError()


def full_panels(pid):
    W,H=WIDTH,HEIGHT
    k=min(W/750,H/1334)
    def press(tag,x,y,delay=3):
        if not owner("before-"+tag,pid):
            raise RuntimeError()
        tap((round(x),round(y)))
        raw=snap(tag,pid,delay)
        if not raw:
            raise RuntimeError()
        stage("panel-"+tag)
        return raw
    def tab(name,x):
        return press(name,W*x,H-82*k)
    checked=True
    home=snap("home",pid,3)
    def edge(raw):
        c=pixels(raw)
        return c and all(c(x,0,x+1,200,lambda r,g,b:max(r,g,b)>42)>185 for x in (1,98))
    def detail_grid(raw):
        c=pixels(raw)
        if not c:return False
        # The original 3-column blue flat grid should first appear only
        # after choosing a chapter. Chapters use multicoloured thumbnails.
        return c(15,55,85,141,lambda r,g,b:b>195 and b-r>150)>3100
    if not edge(home):
        stage("home-gutters")
        checked=False
    for i in range(3):
        rank=press("rank-%d"%i,W/2-290*k,H/2+267*k,4)
        if full_home(rank) or pixels(rank)(25,57,75,144,lambda r,g,b:r>245 and g>230 and b>192)<3200:
            stage("rank-unconfirmed")
            checked=False
            break
        if i==1:
            adb("shell","input","keyevent","BACK")
            raw=snap("rank-back",pid,4)
        else:
            raw=press("rank-x-%d"%i,W/2+271*k,H/2-463*k)
        if not full_home(raw):
            stage("rank-close-unconfirmed")
            return False
    gear=press("settings",W/2-313*k,65*k,4)
    if full_home(gear):
        stage("gear-unconfirmed")
        checked=False
    else:
        if CARDS:
            # Verify the real switch twice, restoring the initial state.
            x,y=W/2+184*k,H/2-271*k
            off=press("vibrate-off",x,y)
            restored=press("vibrate-restored",x,y)
            def amber(frame):
                m=_Lesson(*_lesson_pixels(frame))
                return m.area(round(y),97,-32,163,32,lambda r,g,b:r>219 and g>125 and b<91)
            if not amber(gear)>185 or not amber(restored)>185 or amber(off)>amber(gear)*.65:
                stage("vibrate-unconfirmed")
                checked=False
        raw=press("settings-close",W/2+263*k,H/2-(472 if CARDS else 436)*k)
        if not full_home(raw):
            stage("settings-close-unconfirmed")
            return False
    if CARDS:
        daily=press("daily",W/2+290*k,H/2+104*k,4)
        # Hit the right rim of the cross, outside Unity's former 62-unit box.
        if full_home(daily) or not full_home(press("daily-close",W/2+(307 if SIGN_EDGES else 271)*k,H/2-463*k)):
            stage("daily-unconfirmed")
            return False
    for source in ("home","shop"):
        if source=="shop":
            shop=tab("shop",.845)
            if not edge(shop) or full_home(shop):
                stage("shop-unconfirmed")
                checked=False
        if not owner("before-album",pid):
            return False
        tap((W//6,round(H-82*k)))
        frames=[screenshot(source+"-transition-%d"%n) for n in range(14)]
        raw=snap(source+"-album",pid,3)
        if not raw or not edge(raw):
            stage("album-bounds-unconfirmed")
            checked=False
        if any(not f or detail_grid(f) for f in frames+[raw]):
            stage(source+"-grid-before-selection")
            checked=False
        if source=="home":
            chapter=press("chapter",W/2,345*k,3)
            if not detail_grid(chapter):
                stage("chapter-unconfirmed")
                checked=False
            returned=tab("album-return",.155)
            if detail_grid(returned):
                stage("album-return-unconfirmed")
                checked=False
        if not full_home(tab("return-"+source,.5)):
            stage("home-return-unconfirmed")
            return False
    stage("panel-roundtrip")
    return checked





"""Isolated fullscreen Unity lesson check. No launch, exit, wallet or game APIs.

The caller has already checked the hosted AVD, the fresh level-1 home
and the native game PID. Every tap below needs foreground ownership and
a new matching frame. Test the two win routes only after two matching frames.
"""
import json
import struct
import time
import zlib
from pathlib import Path


def _lesson_pixels(raw):
    if (not raw or raw[:8]!=b"\x89PNG\r\n\x1a\n" or raw[12:16]!=b'IHDR' or
            raw[24:29] not in (b'\x08\x06\0\0\0', b'\x08\x02\0\0\0')):
        return
    w,h=struct.unpack_from('>II',raw,16)
    if (w,h) not in ((540,1200),(530,750)):
        return
    try:
        from PIL import Image
    except ImportError:
        # Unpaletted, non-interlaced Android PNG only. Bound the output.
        n=4 if raw[25]==6 else 3
        stride=n*w
        pos,compressed=8,bytearray()
        while pos+12<=len(raw):
            length=int.from_bytes(raw[pos:pos+4],'big')
            if pos+length+12>len(raw):
                return
            if raw[pos+4:pos+8]==b'IDAT':
                compressed.extend(raw[pos+8:pos+8+length])
            pos+=length+12
        d=zlib.decompressobj()
        buf=d.decompress(compressed,h*(stride+1)+1)
        if not d.eof or len(buf)!=h*(stride+1):
            return
        rows=[]
        prev=bytes(stride)
        for y in range(h):
            p=y*(stride+1)
            kind=buf[p]
            if kind>4:
                return
            row=bytearray(buf[p+1:p+1+stride])
            if kind:
                for i in range(stride):
                    left=row[i-n] if i>=n else 0
                    above=prev[i]
                    if kind==4:
                        corner=prev[i-n] if i>=n else 0
                        pred=left+above-corner
                        a,b,c=abs(pred-left),abs(pred-above),abs(pred-corner)
                        add=left if a<=b and a<=c else above if b<=c else corner
                    else:
                        add=left if kind==1 else above if kind==2 else (left+above)//2
                    row[i]=(row[i]+add)&255
            rows.append(row)
            prev=row
        return w,h,lambda x,y:rows[y][x*n:x*n+3]
    else:
        from io import BytesIO
        with Image.open(BytesIO(raw),formats=['PNG']) as im:
            pixels=im.convert('RGB').load()
        return w,h,lambda x,y:pixels[x,y]


def _lesson_runs(rows):
    result=[]
    for v in rows:
        if result and v==result[-1][1]+1:
            result[-1][1]=v
        else:
            result.append([v,v])
    return result


class _Lesson:
    # Coordinates for art measurements use the known 528px-wide Unity
    # raster as a ruler. The tall and tablet layouts need independent
    # anchors for HUD, belt and shelf. Do not stretch Y or assume a header.
    def __init__(self,w,h,rgb):
        self.w,self.h,self.rgb=w,h,rgb
        self.k=min(w/750,h/1334)
        self.scale=self.k*750/528
        self.cx=w/2
        self.cy=h/2

    def p(self,x,y,base=None):
        return (round(self.cx+x*self.scale),round((self.cy if base is None else base)+y*self.scale))

    def px(self,x,y,base=None):
        a,b=self.p(x,y,base)
        return self.rgb(a,b) if 0<=a<self.w and 0<=b<self.h else (0,0,0)

    def area(self,base,x,y,right,bottom,color,step=2):
        return sum(color(*self.px(i,j,base)) for i in range(x,right,step)
                   for j in range(y,bottom,step))

    def home_level(self):
        # Only read the white number on the current gold bucket. The
        # animated bucket itself bobs vertically and rotates slightly.
        if not self.start():
            return
        dots={(x,y) for x in range(-31,32) for y in range(-55,22)
              if min(self.px(x,y))>210}
        # The glossy eyes can contribute white flecks under the digit.
        # Ignore only small isolated reflections. Never merge rows separated
        # by a gap, or accept a second digit of comparable height.
        runs=_lesson_runs(sorted({y for x,y in dots}))
        bodies=[(a,b) for a,b in runs if b-a>=36]
        if len(bodies)!=1:
            return
        y0,y1=bodies[0]
        body={(x,y) for x,y in dots if y0<=y<=y1}
        if len(body)<260 or len(dots)-len(body)>24:
            return
        dots=body
        l,t=map(min,zip(*dots))
        r,b=map(max,zip(*dots))
        if not 19<=r-l<=47 or not 36<=b-t<=54:
            return
        def ink(u,v):
            x,y=l+round((r-l)*u),t+round((b-t)*v)
            return sum((i,j) in dots for i in range(x-2,x+3)
                       for j in range(y-2,y+3))>=14
        if not ink(.50,.94) or not ink(.50,.1):
            return
        if ink(.55,.45) and ink(.55,.65) and not ink(.88,.32) and not ink(.17,.70):
            return 1
        if ink(.82,.30) and ink(.80,.43) and ink(.45,.79) and not ink(.50,.33) and not ink(.88,.71):
            return 2

    @staticmethod
    def _digit(ink):
        # For both the original three digits and new four digits, match
        # their individual strokes. Any unrecognised label needs review.
        l,t=map(min,zip(*ink))
        r,b=map(max,zip(*ink))
        if not (8<=r-l<=15 and 13<=b-t<=21):
            return
        def row(frac):
            y=round(t+(b-t)*frac)
            return [(x-l)/(r-l) for x in range(l,r+1) if (x,y) in ink]
        def blocked(point):
            return len(row(point))>=.58*(r-l)
        def left(point):
            xs=row(point)
            return xs and max(xs)<.55
        def right(point):
            xs=row(point)
            return xs and min(xs)>.49
        def split(point):
            xs=row(point)
            return xs and min(xs)<.27 and max(xs)>.72 and not any(.42<x<.58 for x in xs)
        if split(.3) and split(.50) and split(.69) and blocked(.08) and blocked(.92):
            return '0'
        if (blocked(.06) and left(.29) and blocked(.45)
                and right(.67) and blocked(.91)):
            return '5'
        xs=row(.72)
        if (blocked(.09) and right(.30) and right(.41)
                and xs and min(xs)<.41 and max(xs)<.8 and blocked(.94)):
            return '2'
        if (any(blocked(n/100) for n in range(60,79,3))
                and len(row(.05))<=.65*(r-l) and right(.90)
                and any(split(n/100) for n in range(35,60,4))):
            return '4'

    def wallet(self):
        if self.home_level() not in (1,2):
            return
        cream=lambda r,g,b:r>233 and g>223 and b>194 and r-b<53
        gold=lambda r,g,b:r>232 and 117<g<242 and b<91
        # A four-digit total can touch x=30 and x=90. Anchor the cream
        # pill outside both text bounds, independently of its contents.
        ys=[y for y in range(18,94) if cream(*self.px(26,y,0))
            and cream(*self.px(99,y,0)) and gold(*self.px(-10,y,0))]
        if not ys or not (21<=max(ys)-min(ys)<=39 and len(ys)>19):
            return
        mid=(max(ys)+min(ys))//2
        if self.area(0,-15,mid-13,15,mid+13,gold)<115:
            return
        brown=lambda r,g,b:r-g>=61 and 140<r<245 and 45<g<139 and b<88
        dots={(x,y) for x in range(23,102) for y in range(mid-13,mid+14)
              if brown(*self.px(x,y,0))}
        glyphs=_lesson_runs(sorted(set(x for x,y in dots)))
        if len(glyphs) not in (3,4):
            return
        # Centres are ~16 units apart. Never accept a clipped 5200 as 520.
        def read(i,l,r):
            centre=62+16*(i-(len(glyphs)-1)/2)
            if abs((l+r)/2-centre)>3 or not 8<=r-l<=15:
                return '?'
            ink={(x,y) for x,y in dots if l<=x<=r}
            t=min(y for x,y in ink)
            b=max(y for x,y in ink)
            if not (13<=b-t<=21 and abs((b+t)/2-mid)<=5):
                return '?'
            known=self._digit(ink)
            if known:
                return known
            def row(f):
                y=round(t+(b-t)*f)
                return [(x-l)/(r-l) for x in range(l,r+1) if (x,y) in ink]
            # On a 530x750 surface the round bottom of a 0 can fall
            # one pixel above the usual sample. Check both cap bands.
            def split(xs):
                return xs and min(xs)<.27 and max(xs)>.72 and not any(.42<x<.58 for x in xs)
            caps=all(max(len(row(f)) for f in band)>=.58*(r-l)
                     for band in ((.06,.11,.16),(.84,.89,.94)))
            if caps and all(split(row(f)) for f in (.28,.4,.5,.6,.72)):
                return '0'
            # 3 has two right-hand curves and a short middle stroke.
            # A 2 descends left, a 5 has an upper-left stem.
            # On the tablet the middle stroke can be six physical pixels
            # wide. Require a connected centre in the band and the two
            # distinct right-side stems instead of one exact endpoint.
            def middle(xs):
                return (xs and .10<=min(xs)<.48 and max(xs)>=.57
                        and len(xs)>=.35*(r-l)
                        and all(v-u<.21 for u,v in zip(xs,xs[1:])))
            if (caps and all(min(row(f),default=0)>.49 for f in (.29,.70))
                    and any(middle(row(f)) for f in (.44,.48,.52,.56))):
                return '3'
            return '?'
        digits=''.join(read(i,l,r) for i,(l,r) in enumerate(glyphs))
        if digits in ('520','545','5200','5300'):
            return int(digits)

    def start(self):
        x,y=round(self.cx),round(self.cy+273*self.k)
        # Guard against a stale home, popup or late handoff. The caller
        # independently verifies wallet, level and activity before entry.
        if (self.area(None,-125,-120,125,122,lambda r,g,b:r>215 and g>120 and b<155)>3600
                and self.area(None,-92,-53,92,95,lambda r,g,b:r>140 and 45<g<155 and b<45)>350
                and self.area(y,-87,-26,87,26,lambda r,g,b:g>150 and g-r>50 and g-b>85)>575
                and self.area(y,-84,-22,84,22,lambda r,g,b:min(r,g,b)>195)>22):
            return x,y

    @staticmethod
    def blue(r,g,b):
        return r<133 and b-r>45 and b-g>19 and b>100

    def read(self):
        deck=lambda r,g,b:50<r<133 and 62<g<145 and b>g+20 and b>r+32
        yellow=lambda r,g,b:r>168 and g>129 and b<91 and g-b>105
        orange=lambda r,g,b:r>170 and 56<g<155 and b<66 and r-g>81
        brown=lambda r,g,b:40<r<126 and g<74 and b<64 and r-g>17
        lavender=lambda r,g,b:143<r<205 and abs(r-g)<19 and b>184 and b-r>31
        sand=lambda r,g,b:74<=r<=95 and abs(g-r)<4 and abs(b-r)<4
        # The segmented blue deck runs across most of the centre, even
        # with one pail on it. Once two or more are on board the fixed
        # anchor from the verified starting frame is retained by the caller.
        if not hasattr(self,'belt'):
            bands=_lesson_runs(y for y in range(round(self.h*.31),round(self.h*.72))
                if sum(deck(*self.px(x,0,y)) for x in range(-170,171,6))>=38)
            bands=[(a,b) for a,b in bands if 30<=(b-a+1)/self.scale<=75]
            if len(bands)!=1:
                return
            self.belt=sum(bands[0])/2
        belt=self.belt
        if self.area(belt,-187,-20,187,20,deck)<910:
            return
        data=self._board_header()
        if not data:
            return
        hud,unit,score,combo,progress=data
        # A gold star, separate level label, banana colours and shelf
        # must all be present. The tutorial glove may cover part of a pail.
        if not hasattr(self,'shelf'):
            depths=[y for y in range(65,174)
                    if sum(brown(*self.px(x,y,belt)) for x in range(123,181,3))>=12
                    and sum(yellow(*self.px(x,y,belt)) for x in range(21,79,3))>=12]
            if not depths or max(depths)-min(depths)<28:
                return
            self.shelf=belt+(min(depths)+max(depths))*.5*self.scale
        shelf=[self.area(self.shelf,x-32,-27,x+32,26,color)
               for x,color in zip((-153,-52,50,152),(lavender,orange,yellow,brown))]
        xs=[x for x in range(-201,196,2)
            if sum(lavender(*self.px(x,y,belt)) for y in range(-35,4,2))>6]
        body=(min(xs)+max(xs))//2 if len(xs)>8 else None
        # Observe the digit before /4 independently. A 0 has two outer
        # strokes and a 1 has one central stroke on the same rows.
        badge=self._badge()
        art=self.area(belt,-52,-149,52,-52,orange)>155 and self.area(belt,-52,-149,52,-52,yellow)>70
        # Count exposed cells only *inside* the 530-unit painting. Start
        # at the top-left, where the first empty pixels actually appear.
        # Exclude the header shadows, star, changing score and combo glyphs.
        holes=sum(sand(*self.rgb(round(self.cx+x*unit-.5),round(hud+y*unit-.5)))
                  for x in range(-260,261,3) for y in range(6,211,3)
                  if y>=90 or abs(x)>=168)
        return dict(belt=round(belt),hud=round(hud),shelfY=round(self.shelf),
                    shelf=shelf,body=body,occupancy=badge,art=art,star=True,
                    score=score,combo=combo,holes=holes,progress=progress)

    def _board_header(self):
        # The live board shrinks on the compact device, independently of
        # the bottom controls. Follow SandBoard.draw()'s exact coordinate
        # space, then require pixel evidence for all four replacement parts.
        bottom=self.cy-32*self.k
        size=max(.35*556*self.k,min(556*self.k,bottom-213*self.k))
        unit=size/556
        top=bottom-size+13*unit
        def px(x,y):
            return self.rgb(round(self.cx+x*unit-.5),round(top+y*unit-.5))
        def hits(l,t,r,b,check):
            return sum(check(*px(x,y)) for x in range(l,r,2) for y in range(t,b,2))
        # Original xin101 four-point star with gold enamel and brown trim.
        yellow=lambda r,g,b:r>220 and g>163 and b<102 and g-b>110
        edge=lambda r,g,b:136<r<234 and 49<g<143 and b<69 and r-g>60
        white=lambda r,g,b:min(r,g,b)>208
        dark=lambda r,g,b:max(r,g,b)<122
        if (hits(-127,-18,-78,29,yellow)<94 or hits(-130,-23,-74,34,edge)<21
                or hits(-44,-84,44,-62,dark)<34
                or hits(-67,-84,67,-62,white)<350):
            return
        progress=self._progress(top,unit)
        if progress is None:
            return
        # The white score is centred at x=18 inside a smoky black pill.
        # Measure glyph width, not an inferred score from time or progress.
        # Convert to the old 9-10 units/digit ruler for track()'s thresholds.
        dots={(x,y) for x in range(-72,112) for y in range(-15,23)
              if white(*px(x,y))}
        if not dots:
            return
        l,t=map(min,zip(*dots))
        r,b=map(max,zip(*dots))
        if not (19<=b-t<=38 and 15<=r-l<=181 and abs((l+r)*.5-18)<11):
            return
        score=round((r-l+1)*.40)
        if score<=15:
            # A hollow zero, not an arbitrary one-digit artefact.
            def stroke(u,v):
                x,y=round(l+(r-l)*u),round(t+(b-t)*v)
                return any((i,j) in dots for i in range(x-2,x+3) for j in range(y-2,y+3))
            # Subpixel antialiasing can shift one edge by a pixel. Require
            # a genuine inner gap on the middle scanlines, flanked by ink.
            gap=0
            for y in range(round(t+(b-t)*.36),round(t+(b-t)*.64)+1):
                row=sorted(x for x,j in dots if j==y)
                if any(a<=l+.58*(r-l) and c>=l+.42*(r-l) and c-a>=4
                       for a,c in zip(row,row[1:])):
                    gap+=1
            if (not all(stroke(u,v) for u,v in ((.58,.08),(.42,.92),(.17,.52),(.81,.48)))
                    or gap<4):
                return
        # Count all three components of the combo sprite below the score:
        # the yellow 连击 legend, its dark red edge and white-rimmed digits.
        # The legend may be absent on the untouched board or between hits.
        red=lambda r,g,b:r>55 and r<133 and g<52 and b<45 and r-g>41
        orange=lambda r,g,b:r>218 and 70<g<201 and b<72 and r-g>35
        combo=(hits(-148,42,19,79,yellow)>35 and hits(-148,42,19,79,red)>29
               and hits(-61,34,155,80,orange)>20 and hits(-61,34,155,80,white)>16)
        return top,unit,score,combo,progress

    def _wood_badge(self):
        # Detect the stock sp_2 brown inset first. Read physical glyphs
        # inside it. Only recognise a hollow 0 or the central stem of 1,
        # both followed by a bright slash and 4; never infer from score.
        wood=lambda r,g,b:116<r<208 and 46<g<128 and 24<b<110 and r-g>49 and r-b>74
        # Above the gate, centred on (-333,-129) in 750-unit space.
        # Verify both brown shoulders independently, then read the digits.
        if self.area(self.cy,-257,-104,-211,-78,wood,1)<420:
            return
        l,t=self.p(-256,-103)
        r,b=self.p(-212,-79)
        dots={(x,y) for x in range(l,r) for y in range(t,b)
              if min(self.rgb(x,y))>193}
        if not dots:return
        left,top=map(min,zip(*dots))
        right,bottom=map(max,zip(*dots))
        dx,dy=right-left,bottom-top
        if not (27*self.scale<=dx<=43*self.scale and 12*self.scale<=dy<=23*self.scale):
            return
        if abs((left+right)*.5-self.cx+333*self.k)>3*self.scale:return
        def columns(frac):
            y=round(top+dy*frac)
            return sorted(x for x,j in dots if j==y)
        mid=columns(.5)
        if not any(.36<=(x-left)/dx<=.60 for x in mid):return
        if not any(.71<=(x-left)/dx<=1 for x in mid):return
        first=[_lesson_runs(x for x in columns(f) if x<=left+.316*dx)
               for f in (.37,.43,.50,.56,.62)]
        if sum(len(a)==2 and a[1][0]-a[0][1]>=2 for a in first)>=3:return 0
        # 2/4 has a diagonal. A one must have the same stroke in all
        # middle rows and no other disconnected stroke to its left.
        if (all(len(a)==1 for a in first)
             and any(all((x,y) in dots for y in range(round(top+.31*dy),round(top+.76*dy)+1))
                     for x in range(round(left+.07*dx),round(left+.23*dx)+1))):
            return 1

    def _badge(self):
        if WOOD_BADGE:return self._wood_badge()
        # Read /4 as a positioning reference. A shifted zero must never
        # be accepted as a landed bucket. A two has a diagonal, not the
        # same continuous vertical stroke as the one.
        blue=lambda r,g,b:r<115 and 60<g<153 and b>100 and b-r>65 and b>g+30
        ink={(x,y) for y in range(29,75) for x in range(-226,-160)
             if blue(*self.px(x,y,self.belt))}
        if not ink:
            return
        left,top=map(min,zip(*ink))
        right,bottom=map(max,zip(*ink))
        cx=right-23
        cy=(top+bottom)//2
        if not (33<cy<67 and -195<=right<=-168 and 10<=bottom-top<=24
                and 23<=right-left<=31):
            return
        def columns(lo,hi):
            return {x-cx for x,y in ink if lo<=x-cx<=hi and abs(y-cy)<=2}
        if len(columns(7,12))<1 or len(columns(14,23))<4:
            return
        xs=_lesson_runs(sorted(columns(-6,5)))
        if len(xs)==2 and xs[0][0]<=-2 and xs[1][1]>=2 and xs[1][0]-xs[0][1]>=3:
            return 0
        if (len(xs)==1 and 1<=xs[0][1]-xs[0][0]<=3 and -2<=xs[0][0]<=1
                and any(all((x,y) in ink for y in range(cy-2,cy+4))
                        for x in range(cx-1,cx+3))):
            return 1

    def _progress(self,top,unit):
        # Median over distinct scanlines. The gold mask must extend from
        # the leading edge and all remaining pixels must be the blue track.
        xs=range(round(self.cx-160.5*unit),round(self.cx+160.5*unit))
        fill=[]
        for y in range(round(top-49*unit),round(top-37*unit)):
            row=[self.rgb(x,y) for x in xs]
            gold=[i for i,(r,g,b) in enumerate(row)
                  if r>211 and 132<g<235 and b<56 and r-g>24]
            blue=sum(85<r<147 and 140<g<201 and 167<b<232
                     and b-r>63 and b-g>15 for r,g,b in row)
            if len(gold)+blue<len(xs)*.95:
                continue
            if gold and (min(gold)>5 or max(gold)-len(gold)>6):
                continue
            fill.append(max(gold)+1 if gold else 0)
        return round(100*sorted(fill)[len(fill)//2]/len(xs)) if len(fill)>=3 else None

    def _win_card(self):
        # Requiring all these independent regions rejects the stock Unity
        # card, the previous ad/wheel layout AND a pending thumbnail.
        def count(l,t,r,b,match):
            return self.area(None,l,t,r,b,match)
        gold=lambda r,g,b:r>210 and 85<g<236 and b<85
        title=lambda r,g,b:r>228 and g>164 and 45<b<182 and g-b>46
        lime=lambda r,g,b:g>172 and g-r>55 and g-b>85
        lilac=lambda r,g,b:r>178 and b>222 and b-r>22 and abs(r-g)<16
        orange=lambda r,g,b:r>220 and 90<g<155 and b<70
        yellow=lambda r,g,b:r>219 and g>183 and b<111 and g-b>112
        if (not FIXED_COINS
            or count(-114,-366,114,-311,gold)<704       # gold plaque
            or count(-210,-335,-171,-290,self.blue)<71 # blue home
            or count(-130,-275,130,-208,title)<1024    # settlement_gxtg
            or count(-106,-161,-20,-69,lilac)<1320
            or count(-102,-161,104,48,orange)<1270     # completed banana
            or count(-102,-161,104,48,yellow)<630
            or count(-31,149,30,199,gold)<241          # pile
            or count(-93,258,93,308,lime)<946          # centred next
            or count(-191,258,-114,308,self.blue)>50): # no old ad
            return False
        # Read the blue "+100" itself. Work on physical pixels so that
        # thin gaps survive on the compact 530x750 emulator too.
        l,t=self.p(34,151)
        r,b=self.p(151,196)
        dots={(x,y) for x in range(l,r) for y in range(t,b)
              if self.blue(*self.rgb(x,y))}
        runs=_lesson_runs(sorted({x for x,y in dots}))
        if len(runs)!=4:return False
        for (l,r),value in zip(runs,"+100"):
            ys=[y for x,y in dots if l<=x<=r]
            top,bot=min(ys),max(ys)
            height=(bot-top+1)/self.k
            width=(r-l+1)/self.k
            if not (15<height<40 and 6<width<34):return False
            def row(f):
                y=round(top+(bot-top)*f)
                return [(x-l)/(r-l) for x in range(l,r+1) if (x,y) in dots]
            def broad(f):
                return len(row(f))>=.57*(r-l+1)
            if value=='+':
                if not broad(.5) or broad(.1) or broad(.9):return False
            if value=='1':
                # The straight stem is decisive even if the text rasterizer
                # has slightly widened the serif on the compact screen.
                if width>25 or height<25 or not row(.9):return False
                if not any(all((x,y) in dots for y in range(top+4,bot-2))
                           for x in range(l,r+1)):return False
            if value=='0':
                if (width<15 or height<25 or not any(broad(f) for f in (.09,.14,.18))
                        or not any(broad(f) for f in (.82,.86,.91))):return False
                gap=0
                for f in (.33,.4,.45,.5,.55,.6,.67):
                    xs=row(f)
                    if xs and min(xs)<.27 and max(xs)>.73 and not any(.45<u<.55 for u in xs):
                        gap+=1
                if gap<4:return False
        return True

    def merge_guide(self):
        # The first entry of level 2 shows Unity's merge lesson, hiding
        # the smile. Only allow a single tap on its labelled OK button.
        blue=lambda r,g,b:r<74 and 55<g<150 and b>133 and b-r>86 and b-g>35
        green=lambda r,g,b:90<r<165 and g>183 and b<110 and g-r>63
        white=lambda r,g,b:min(r,g,b)>235
        cream=lambda r,g,b:r>239 and g>233 and 200<b<241
        return (self.w==540 and self.h==1200
                and self.area(None,-63,-298,63,-265,blue)>97
                and self.area(None,-124,-197,-60,-143,blue)>392
                and self.area(None,62,-197,123,-143,blue)>392
                and self.area(None,-173,5,173,78,cream)>2850
                and self.area(None,-160,132,160,226,green)>5300
                and self.area(None,-48,157,48,200,white)>131)

    def smile_board(self):
        # Level 2 is the yellow smile on a blue field. Its black eyes and
        # border distinguish the real game from the blue launch transition.
        header=self._board_header()
        if not header or header[-1]!=0:return False
        top,unit=header[:2]
        def count(l,t,r,b,match):
            return sum(match(*self.rgb(round(self.cx+x*unit-.5),round(top+y*unit-.5)))
                for x in range(l,r,4) for y in range(t,b,4))
        blue=lambda r,g,b:b>145 and b-r>96 and b-g>42
        yellow=lambda r,g,b:r>179 and g>139 and b<132 and g-b>54
        dark=lambda r,g,b:max(r,g,b)<110 and max(r,g,b)-min(r,g,b)<29
        return (count(-241,36,-150,171,blue)>240
            and count(152,37,244,173,blue)>240
            and count(-150,104,150,391,yellow)>1300
            and count(-185,120,185,469,dark)>403)

    def victory(self):
        if WIN_CARD:return self._win_card()
        # Independent evidence: completed art card, blue title, gold pile,
        # green continue button and the blue reward glyphs, all centred.
        if (self.area(None,-100,-318,80,-267,self.blue)<333
                or self.area(None,0,102,40,140,lambda r,g,b:r>214 and 90<g<225 and b<74)<167
                or self.area(None,-50,-154,80,-1,lambda r,g,b:r>210 and 80<=g<190 and b<80)<1250
                or self.area(None,20,259,197,307,lambda r,g,b:g>184 and g-r>65 and g-b>118)<1708):
            return False
        if FIXED_COINS:
            # Gold pile to the left; avoid both coin glints and isolated confetti.
            ink={(x,y) for x in range(46,135) for y in range(109,141)
                 if self.blue(*self.px(x,y))}
            glyphs=_lesson_runs(sorted({x for x,y in ink}))
            glyphs=[(l,r) for l,r in glyphs if r-l>=3]
            if len(glyphs)!=4 or not 76<sum(glyphs[0]+glyphs[-1])/4<103:
                return False
            for (l,r),digit in zip(glyphs,"+100"):
                ys=[y for x,y in ink if l<=x<=r]
                t,b=min(ys),max(ys)
                if not (8<=b-t<=24 and 3<=r-l<=18):return False
                def row(frac):
                    y=round(t+(b-t)*frac)
                    return [(x-l)/(r-l) for x in range(l,r+1) if (x,y) in ink]
                if digit=='+':
                    if len(row(.5))<.62*(r-l) or len(row(.11))>.64*(r-l):return False
                if digit=='1':
                    if r-l>12 or len(row(.55))>8 or not row(.87):return False
                if digit=='0':
                    if r-l<9 or min(len(row(.09)),len(row(.91)))<.49*(r-l):return False
                    gap=0
                    for f in (.35,.4,.45,.5,.55,.6,.65):
                        xs=row(f)
                        if xs and min(xs)<.27 and max(xs)>.73 and not any(.43<u<.57 for u in xs):
                            gap+=1
                    if gap<4:return False
            return True
        ink={(x,y) for x in range(61,116) for y in range(110,140)
             if self.blue(*self.px(x,y))}
        runs=_lesson_runs(sorted(set(x for x,y in ink)))
        if len(runs)!=3:
            return False
        for (lo,hi),glyph in zip(runs,('+','2','5')):
            ys=[y for x,y in ink if lo<=x<=hi]
            top,bot=min(ys),max(ys)
            if not (8<=hi-lo<=16 and 8<=bot-top<=22):
                return False
            def mark(u,v):
                a=round(lo+(hi-lo)*u)
                b=round(top+(bot-top)*v)
                return any((x,y) in ink for x in range(a-1,a+2) for y in range(b-1,b+2))
            if glyph=='+':
                if not all(mark(*p) for p in ((.5,.08),(.5,.9),(.08,.5),(.9,.5))):
                    return False
                if any(mark(*p) for p in ((.0,.0),(1.,1.))):
                    return False
            else:
                if not all(mark(*p) for p in ((.5,.06),(.5,.9),(.9,.3 if glyph=='2' else .7))):
                    return False
                for y,high in ((.29,glyph=='2'),(.70,glyph=='5')):
                    row=round(top+(bot-top)*y)
                    cols=[(x-lo)/(hi-lo) for x in range(lo,hi+1) if (x,row) in ink]
                    if not cols or (sum(cols)/len(cols)>.50)!=high:
                        return False
        return True


def play_level1(raw,pid,*,snap,tap,stage,owner,out,finish=True,timeout=950,
                burst=None,restore=None):
    """Check a single run. A failed check never triggers an automatic retap.

    Pass the probe's existing callbacks, including an optional PID-fenced
    capture burst. If supplied, restore(pid) must perform the real Android
    HOME/return and confirm that the original process still owns the window.
    """
    out=Path(out)
    state=dict(started=False,pickup=False,travel=False,absorption=False,combo=False,motion=False,
               restored=None,four=False,progress=0,victory=False,passed=False)
    started=time.monotonic()
    deadline=started+timeout
    def stop(reason):
        state['status']=reason
        stage('level1-'+reason)
        with (out/'level1.jsonl').open('a') as stream:
            print(json.dumps(dict(state,elapsed=round(time.monotonic()-started,2))),file=stream)
        return state

    if not pid or not raw or timeout<=0:
        return stop('missing-entry')
    home=_lesson_pixels(raw)
    if not home:
        return stop('unexpected-panel')
    w,h,_=home
    target=_Lesson(*home).start()
    if not target or not owner('level1-start',pid):
        return stop('start-unconfirmed')
    anchors={}
    def inspect(tag,frame):
        if not frame:
            raise RuntimeError('no-frame')
        raster=_lesson_pixels(frame)
        if not raster or raster[:2]!=(w,h):
            raise RuntimeError('unexpected-panel')
        view=_Lesson(*raster)
        for name,value in anchors.items():
            setattr(view,name,value)
        m=view.read()
        victory=False if m else view.victory()
        if m and not anchors and m['art'] and m['occupancy']==0 and min(m['shelf'])>70:
            anchors.update(belt=view.belt,shelf=view.shelf)
        with (out/'level1-frames.jsonl').open('a') as log:
            print(json.dumps(dict(tag=tag,elapsed=round(time.monotonic()-started,2),
                                  reading=m,victory=victory)),file=log)
        return m,victory
    def capture(tag,wait):
        if time.monotonic()+wait>=deadline:
            raise RuntimeError('deadline')
        frame=snap(tag,pid,wait)
        return (*inspect(tag,frame),frame)
    def hit(index,m):
        # The four starters are fixed until the first lesson ends. Only the
        # observed leftmost remaining pail can be selected. Never press where
        # a previous bucket used to be, a tooltip or a reward might be.
        if (not m or not m['art'] or min(m['shelf'][index:])<=75
                or any(v>=25 for v in m['shelf'][:index])):
            return
        pos=(-153,-52,50,152)[index]
        return round(w/2+pos*min(w/750,h/1334)*750/528),m['shelfY']
    def track(samples):
        placed=[m for m in samples if m and m['occupancy']==1 and m['shelf'][0]<15
                and min(m['shelf'][1:])>70 and m['art']]
        bodies=[m['body'] for m in placed if m['body'] is not None]
        return dict(pickup=bool(bodies),travel=len(bodies)>=2 and max(bodies)-min(bodies)>=25,
                    combo=any(m['combo'] and m['score']>=20 for m in placed),
                    absorption=any(m['score']>=20 and m['holes']>=6 for m in placed))
    def movement(tag,frames):
        for n in range(12):
            flags=track(frames)
            if all(flags.values()):
                break
            sample,_,_=capture(tag+'-%02d'%n,.33 if n<5 else 1.2)
            frames.append(sample)
        return track(frames)

    try:
        tap(target)
        stage('green-start-tap')
        for i,delay in enumerate((3,3,3,3,2,2,2,2),1):
            before,_,_=capture('level1-board-%d'%i,delay)
            target=hit(0,before)
            if (target and before['occupancy']==0 and before['body'] is None
                    and 5<=before['score']<=15 and before['holes']<4
                    and before['progress']==0):
                break
        else:
            return stop('banana-tutorial-unconfirmed')
        state['started']=True
        if CARDS and out.name=='trial-1':
            # The level uses its own pause layout. Return to the same board.
            k=min(w/750,h/1334)
            if not owner("pause-gear",pid):return stop("pause-owner")
            tap((round(w/2-304*k),round(53*k)))
            paused=snap("board-settings",pid,4)
            if not paused or _Lesson(*_lesson_pixels(paused)).area(h//2,33,138,173,200,
                    lambda r,g,b:g>125 and g-r>34 and g-b>49)<175:
                return stop("board-settings-unconfirmed")
            tap((round(w/2+143*k),round(h/2+(198 if SIGN_EDGES else 238)*k)))
            m,_,_=capture("continue-board",4)
            target=hit(0,m)
            if not target:return stop("resume-unconfirmed")
        if not owner('throw',pid):
            return stop('lost-before-throw')
        stage('banana-bucket-tap')
        frames=[]
        if burst:
            images=burst(pid,target,finish,[None])
            if not images or not owner('landed',pid):
                return stop('burst-unconfirmed')
            frames.extend(inspect(tag,image)[0] for tag,image in images)
        else:
            tap(target)
        state.update(movement('level1-bucket',frames))
        state['motion']=all(state[k] for k in ('travel','pickup','absorption','combo'))
        for k in ('pickup','travel','absorption','combo'):
            stage(k+('-observed' if state[k] else '-unconfirmed'))
        if not state['motion']:
            return stop('motion-unconfirmed')
        # Mid-air proof is separate from motion. Preserve captured evidence
        # for analysis; do not infer flight from the shelf or the moving belt.
        if restore:
            state['restored']=False
            if not restore(pid):
                return stop('restore-window-unconfirmed')
            restored,_,_=capture('level1-resumed',3.5)
            if not restored or not all(movement('level1-restored',[restored]).values()):
                return stop('restored-motion-unconfirmed')
            stage('restored-and-moving')
            state['restored']=True
        if not finish:
            state['passed']=True
            return stop('motion-observed')
        for i,color in enumerate(('orange','yellow','brown'),1):
            for j in range(6):
                m,_,_=capture('level1-%s-before-%d'%(color,j),.65)
                target=hit(i,m)
                if target:
                    break
            if not target or not owner(color+'-tap',pid):
                return stop(color+'-target-unconfirmed')
            stage(color+'-tap')
            tap(target)
        for i in range(5):
            m,_,_=capture('level1-fourth-%d'%i,1.2)
            if m and max(m['shelf'])<25 and m['holes']>=6:
                state['four']=True
                stage('four-shelf-departures-observed')
                break
        if not state['four']:
            return stop('fourth-unconfirmed')
        gaps=0
        won=None
        for i in range(200):
            delay=(1.1 if gaps else 14 if state['progress']<82 else
                   5 if state['progress']<95 else 2.5)
            m,victory,frame=capture('level1-progress-%03d'%i,delay)
            if m and m['progress'] is not None:
                pct=m['progress']
                if pct//10>state['progress']//10:
                    stage('progress-bar-estimate-%d'%pct)
                state['progress']=max(state['progress'],pct)
                gaps=0
            else:
                gaps+=1
                if victory and state['progress']>=90:
                    if won is not None and frame!=won:
                        state['victory']=True
                        stage('banana-victory-panel-confirmed')
                        if WIN_CARD:
                            # One native touch per AVD. The independent cold
                            # launch below rechecks 5300 / level 2 for both.
                            go_on=(w,h)==(540,1200)
                            route='next' if go_on else 'win-home'
                            if not owner('before-'+route,pid):return stop(route+'-owner')
                            k=min(w/750,h/1334)
                            x,y=(0,405) if go_on else (-268,-442)
                            tap((round(w/2+x*k),round(h/2+y*k)))
                            lesson_seen=False
                            for j in range(12):
                                if time.monotonic()+3>=deadline:return stop(route+'-deadline')
                                follow=snap('after-'+route+'-'+str(j),pid,3)
                                if not follow:return stop(route+'-frame')
                                after=_Lesson(*_lesson_pixels(follow))
                                if go_on and not lesson_seen and after.merge_guide():
                                    if not owner('merge-tutorial',pid):return stop('tutorial-owner')
                                    stage('level-2-merge-guide-confirm')
                                    lesson_seen=True
                                    tap(after.p(0,182))
                                    continue
                                if go_on and after.smile_board():
                                    stage('next-level-smile-confirmed')
                                    break
                                if (not go_on and full_home(follow)
                                        and after.home_level()==2 and after.wallet()==AFTER_WIN):
                                    stage('win-home-level-2-wallet-%d'%AFTER_WIN)
                                    break
                            else:return stop(route+'-unconfirmed')
                        state['passed']=True
                        return stop('victory-plus-%d'%PRIZE)
                    # A verified first reward sample ends the missing-frame streak.
                    if won is None: gaps=0
                    won=frame
                    stage('base-reward-plus-%d-read'%PRIZE)
                if gaps>=7:
                    return stop('settlement-unconfirmed')
        return stop('victory-unconfirmed')
    except (RuntimeError,ValueError,OSError,zlib.error) as exc:
        return stop(str(exc) if str(exc) in {'deadline','no-frame','unexpected-panel'} else 'capture-error')


def disposable_menu_test():
    """Additional offline-only, disposable profile checks. Never touch the row
    with the account/data controls, user storage or a real payment surface."""
    if not SAFE or (WIDTH,HEIGHT) not in ((530,750),(540,1200)):return False
    w,h=WIDTH,HEIGHT
    k=min(w/750,h/1334)
    host=adb("shell","pidof",PKG).strip()
    def green(r,g,b):return g>174 and r+29<g and b+55<g
    def tile(raw,x,y,predicate,r=17):
        if not raw:return 0
        c=pixels(raw)
        return c(max(0,int((x-r*k)*100/w)),max(0,int((y-r*k)*200/h)),min(100,int((x+r*k)*100/w)+1),min(200,int((y+r*k)*200/h)+1),predicate)
    def check(pass_,name):
        stage(name+("-ok" if pass_ else "-unconfirmed"))
        if not pass_:raise RuntimeError()
    for n in (1,2):
        pid,raw=full_enter(n)
        prefix="extras-%d-"%n
        def press(tag,x,y,wait=3):
            if not owner(prefix+tag+'-before',pid):raise RuntimeError()
            tap((round(x),round(y)))
            return snap(prefix+tag,pid,wait)
        if n==1:
            for i in range(5):
                if _Lesson(*_lesson_pixels(raw)).wallet()==OPENING:break
                raw=snap("idle-"+str(i),pid,.77)
            check(_Lesson(*_lesson_pixels(raw)).wallet()==OPENING,"new-wallet")
            # First click after a cold launch. Capture the entire transition,
            # including between the separate high-resolution PNG samples.
            from concurrent.futures import ThreadPoolExecutor
            check(owner("album-cold",pid),"cold-entry")
            with ThreadPoolExecutor(max_workers=1) as pool:
                record=pool.submit(movie,pid,"/data/local/tmp/throw-"+os.urandom(12).hex()+".mp4",True)
                time.sleep(1.45)
                tap((w//6,round(h-82*k)))
                record.result()
            check((OUT/"album.mp4").is_file(),"transition-recorded")
            settled=snap("cold-chapters",pid,1)
            check(settled and not full_home(settled) and
                  pixels(settled)(16,40,85,150,lambda r,g,b:r>180 and g<170 and b<132)>75,"chapter-thumbnails")
            def grid(frame):
                return frame and pixels(frame)(15,55,85,141,lambda r,g,b:b>195 and b-r>150)>3100
            for attempt in (1,2):
                chapter=press("first-chapter-%d"%attempt,w/2,345*k)
                check(grid(chapter),"first-chapter-%d"%attempt)
                returned=press("index-%d"%attempt,w/6,h-82*k)
                check(returned and not grid(returned) and not full_home(returned),"index-%d"%attempt)
            check(full_home(press("home",w/2,h-82*k,5)),"close-album")
        def gear():
            g=press("settings",w/2-313*k,65*k)
            check(g and pixels(g)(30,65,70,119,lambda r,g,b:min(r,g,b)>213)>(1250 if w==530 else 1340),"settings")
            return g
        on=gear()
        x=w/2+187*k
        y=h/2-82*k
        check((tile(on,x,y,green,28)>8)==(n==1),"vibration-initial")
        changed=press("toggle-vibration",x,y)
        check(changed and (tile(changed,x,y,green,28)>8)==(n==2),"vibration-change")
        home=press("return-beach",w/2,h/2+260*k)
        check(full_home(home),"original-beach-button")
        if n==1:
            store=press("shop",w*.84,h-80*k,5)
            check(store and not full_home(store) and tile(store,w/2-239*k,523*k,green,67)>46,"daily-coin-control")
            # A daily draw can put a 950-coin bundle in the first slot.
            # Choose an affordable item by its observed icon, not a fixed
            # slot: lime scoop (160/400) or cyan shuffle (200/500).
            candidates=[]
            for row in (0,1):
                for column in (-1,0,1):
                    x=w/2+column*239*k
                    y=(370+350*row)*k
                    price=(523+350*row)*k
                    cyan=lambda r,g,b:g>164 and b>169 and r<98 and abs(b-g)<50
                    lime=lambda r,g,b:g>154 and r<174 and b<76 and g>r+34
                    score=tile(store,x-29*k,y-13*k,cyan,41)+tile(store,x-29*k,y-13*k,lime,41)
                    if score>22 and tile(store,x,price,green,67)>46:
                        candidates.append((score,column,row,x,price))
            check(candidates,"affordable-item")
            _,col,row,x,price=max(candidates)
            stage("slot-"+str(1+col+3*row))
            paid=press("spend",x,price,5)
            def reward(r,g,b):return r>241 and g>225 and b>181
            check(paid and pixels(paid)(15,14,85,166,reward)>5800,"daily-reward")
            store=press("continue",w/2,h/2+465*k,4)
            check(store and tile(store,w/2,h-82*k,lambda r,g,b:b-r>80,108)>64,"store-restored")
            home=press("wallet",w/2,h-82*k,5)
            check(full_home(home),"home-after-offer")
            check(_Lesson(*_lesson_pixels(home)).wallet()!=OPENING,"wallet-changed")
            raw=home
        (OUT/"visual-home.png").write_bytes(raw)
        if not leave(pid,host):return False
        stage(prefix+"exit")
        time.sleep(2)
    return True



def card_round(pid,initial):
    # Only in the disposable emulator, after the lesson and persistence
    # checks. No room, login, network offer or user profile is involved.
    w,h=WIDTH,HEIGHT
    k=min(w/750,h/1334)
    def press(tag,x,y,wait=3):
        if not owner("card-"+tag,pid):raise RuntimeError()
        tap((round(x),round(y)))
        return snap("card-"+tag,pid,wait)
    def green(r,g,b):return g>174 and r+29<g and b+55<g
    def tile(raw,x,y,predicate,r=17):
        if not raw:return 0
        c=pixels(raw)
        return c(max(0,int((x-r*k)*100/w)),max(0,int((y-r*k)*200/h)),min(100,int((x+r*k)*100/w)+1),min(200,int((y+r*k)*200/h)+1),predicate)
    def check(pass_,name):
        stage(name+("-ok" if pass_ else "-unconfirmed"))
        if not pass_:raise RuntimeError()
    before=snap("before-shop",pid,2)
    def balance_text(frame):
        view=_Lesson(*_lesson_pixels(frame))
        return {(x,y) for y in range(18,94) for x in range(23,102)
                if (lambda r,g,b:r-g>=61 and 140<r<245 and 45<g<139 and b<88)(*view.px(x,y,0))}
    store=press("shop",w*.84,h-80*k,5)
    check(store and not full_home(store) and tile(store,w/2-239*k,523*k,green,67)>46,"daily-coin-control")
    # A daily draw can put a 950-coin bundle in the first slot.
    # Choose an affordable item by its observed icon, not a fixed
    # slot: lime scoop (160/400) or cyan shuffle (200/500).
    candidates=[]
    for row in (0,1):
        for column in (-1,0,1):
            x=w/2+column*239*k
            y=(370+350*row)*k
            price=(523+350*row)*k
            cyan=lambda r,g,b:g>164 and b>169 and r<98 and abs(b-g)<50
            lime=lambda r,g,b:g>154 and r<174 and b<76 and g>r+34
            score=tile(store,x-29*k,y-13*k,cyan,41)+tile(store,x-29*k,y-13*k,lime,41)
            # Heart or magnet can occupy *all* six cells. Their red
            # icons are also affordable on the new 5,200-coin ledger.
            if FIXED_COINS:
                red=lambda r,g,b:r>182 and r-g>102 and b<162
                score+=tile(store,x,y+24*k,red,68)
            if score>22 and tile(store,x,price,green,67)>46:
                candidates.append((score,column,row,x,price))
    check(candidates,"affordable-item")
    _,col,row,x,price=max(candidates)
    stage("slot-"+str(1+col+3*row))
    paid=press("spend",x,price,5)
    # Check both gold ends of the ribbon, white title and green
    # continue control separately. Text occupies most of the middle.
    gold=lambda r,g,b:r>225 and g>129 and b<104
    check(paid and min(tile(paid,w/2+d*k,h/2-420*k,gold,52) for d in (-226,226))>96
          and tile(paid,w/2,h/2-420*k,lambda r,g,b:min(r,g,b)>213,106)>19
          and tile(paid,w/2,h/2+468*k,green,94)>92,"daily-reward")
    store=press("continue",w/2,h/2+465*k,4)
    check(store and tile(store,w/2,h-82*k,lambda r,g,b:b-r>80,108)>64,"store-restored")
    home=press("wallet",w/2,h-82*k,5)
    check(full_home(home),"home-after-offer")
    old,new=balance_text(before),balance_text(home)
    check(len(old)>180 and len(new)>110 and len(old^new)>75 and
          _Lesson(*_lesson_pixels(home)).wallet()!=initial,"wallet-changed")

    daily=press("daily",w/2+290*k,h/2+104*k,4)
    check(daily and not full_home(daily) and tile(daily,w/2,h/2+350*k,green,90)>60,"sign-can-claim")
    # The lower edge of the visible action lies beyond the stock hit region.
    claimed=press("claimed",w/2,h/2+(408 if SIGN_EDGES else 350)*k,5)
    def claimed_state(frame):
        slate=lambda r,g,b:8<b-g<28 and 14<g-r<40 and 115<g<222
        return (frame and not full_home(frame)
                and tile(frame,w/2,h/2+350*k,green,90)<60
                and tile(frame,w/2,h/2+350*k,slate,104)>55)
    check(claimed_state(claimed),"sign-claimed")
    check(full_home(press("close",w/2+271*k,h/2-463*k,4)),"sign-close")
    again=press("again",w/2+290*k,h/2+104*k,4)
    check(claimed_state(again),"sign-reopen")
    check(full_home(press("finish",w/2+271*k,h/2-463*k,4)),"sign-home")
    return True


def full_round():
    global OUT
    base=OUT
    host=adb("shell","pidof",PKG).strip()
    if not re.fullmatch(rb"[0-9]+",host):
        return False
    exits=games=0
    panels=saved=won=False
    for n in (1,2,3,4):
        OUT=base/("trial-%d"%n if n<4 else "save-reopen")
        OUT.mkdir(mode=0o700)
        stage("native-run-%d"%n)
        pid,raw=full_enter(n)
        (OUT/"visual-home.png").write_bytes(raw)
        entry=_Lesson(*_lesson_pixels(raw))
        level,balance=entry.home_level(),entry.wallet()
        # The number on the animated pail can rotate past the stroke
        # detector during a bounce. Observe again without any input.
        for i in range(4):
            if level is not None and balance is not None:break
            another=snap("idle-"+str(i),pid,.77)
            if not another or not full_home(another):break
            entry=_Lesson(*_lesson_pixels(another))
            level,balance=entry.home_level(),entry.wallet()
        stage("home-level-%s-wallet-%s"%(level,balance))
        if n==1:
            panels=full_panels(pid)
            stage("menus-confirmed" if panels else "menus-unconfirmed")
        elif n==4:
            second=snap('wallet-confirm',pid,2)
            if second and full_home(second):
                confirm=_Lesson(*_lesson_pixels(second))
                saved=(level==2==confirm.home_level() and balance==AFTER_WIN==confirm.wallet())
                stage("wallet-%d-level-2"%AFTER_WIN if saved else "verify-save-manually")
        if n<4 and level==1 and balance==OPENING:
            raw=snap("game-home",pid,1)
            if full_home(raw):
                finish=n==3 and OBSERVE==1350
                test=play_level1(raw,pid,snap=snap,tap=tap,stage=stage,owner=owner,out=OUT,
                    finish=finish,timeout=max(1,OBSERVE+(90 if CARDS else 0)-(time.monotonic()-START)-85) if finish else 145,
                    burst=burst,restore=home_and_back)
                if test['motion'] and test['restored']:
                    games+=1
                if finish:
                    won=test['victory'] and test['passed']
        if not leave(pid,host):
            stage("exit-unconfirmed")
            break
        exits+=1
        # Exercise the other exit path on the compact player before a win
        # advances its profile. Never alter storage, reset or skip a trial.
        if (n==2 and WIDTH==530 and OBSERVE==1350 and CARDS and
                os.getenv("SAND_MENU_ART")=="1"):
            OUT=base/"defeat"
            OUT.mkdir(mode=0o700)
            time.sleep(1)
            if not exit_story_test():return False
            OUT=base
            stage("continue-retry-return-passed")
        if n==3 and not won:
            break
        time.sleep(1)
    OUT=base
    stage("movement-and-restore-%d-exits-%d"%(games,exits))
    ok=panels and games==3 and (exits==3 if OBSERVE==545 else exits==4 and saved and won)
    if ok and CARDS:
        OUT=base/"cards"
        OUT.mkdir(mode=0o700)
        pid,raw=full_enter(5)
        (OUT/"visual-home.png").write_bytes(raw)
        ok=card_round(pid,AFTER_WIN if saved else OPENING) and leave(pid,host)
        OUT=base
        stage("card-round-passed" if ok else "card-round-failed")
    stage("full-round-passed" if ok else "full-round-incomplete")
    return ok


def exit_story_test():
    """Exercise a *fresh* emulator's level-one pause and loss routes.

    Uses real Android input and the original Unity game. No account controls,
    no direct callback invocation, no storage tweaks or reward purchases.
    Each decision has a PNG; do not infer a pass from process liveness.
    """
    if not SAFE or (WIDTH,HEIGHT) not in ((530,750),(540,1200)):
        return False
    w,h=WIDTH,HEIGHT
    k=min(w/750,h/1334)
    cx,cy=w/2,h/2
    host=adb('shell','pidof',PKG).strip()
    if not re.fullmatch(rb'[0-9]+',host):return False
    pid,home=full_enter(1)
    def check(ok,key):
        stage('exit-'+key+('-ok' if ok else '-unconfirmed'))
        if not ok:raise RuntimeError()
    def press(key,point):
        if not point or not owner('exit-'+key+'-before',pid):raise RuntimeError()
        x,y=map(round,point)
        if not (0<x<w and 0<y<h):raise RuntimeError()
        stage('exit-tap-%s-%d-%d'%(key,x,y))
        tap((x,y))
    def see(key,delay):
        raw=snap('exit-'+key,pid,delay)
        image=_lesson_pixels(raw)
        if not image:raise RuntimeError()
        return raw,_Lesson(*image)
    def settings_anchor(m):
        # Gear centre lies 304 design units left of the portrait centre.
        # The same blue circular artwork appears on both aspect ratios.
        best=None
        for y in range(28,100,5):
            score=0
            for i in range(-30,31,4):
                for j in range(-30,31,4):
                    x0,y0=round(cx+(-304+i)*k),round((y+j)*k)
                    if y0<0:continue
                    r,g,b=m.rgb(x0,y0)
                    score+=int((b>212 and b-g>93 and b-r>146) or min(r,g,b)>224)
            if best is None or score>best[0]:best=(score,(cx-304*k,y*k))
        return best[1] if best and best[0]>118 else None
    def region(m,x,y,w,h,ok):
        hits=0
        for i in range(-w//2,w//2,4):
            for j in range(-h//2,h//2,4):
                if ok(*m.rgb(round(cx+(x+i)*k),round(cy+(y+j)*k))):
                    hits+=1
        return hits
    def banana(m):
        # Independent of the reskinned HUD. Dismiss neither the tutorial
        # nor the glove. Look for the banana on its lilac grid, and shelf.
        purple=lambda r,g,b:r>132 and b-r>28 and b>180 and abs(r-g)<19
        orange=lambda r,g,b:r>195 and 57<g<160 and b<78 and r-g>67
        brown=lambda r,g,b:38<r<129 and g<75 and b<65 and r-g>16
        yellow=lambda r,g,b:r>220 and g>155 and g-b>99 and b<120
        return (region(m,-127,-260,155,225,purple)>400
          and region(m,47,-238,305,358,orange)>310
          and region(m,3,-276,255,340,yellow)>145
          and region(m,203,211,104,164,brown)>112)
    def board(key):
        for i,d in enumerate((4,3,3,3,3,3,3)):
            raw,m=see(key+'-board-'+str(i),d)
            if not banana(m):continue
            pos=settings_anchor(m)
            if pos:
                stage('exit-'+key+'-banana-ready')
                return pos
        check(False,key+'-banana')
    def match(m,kind):
        # These are real BeachPopupSkin button centres, verified in both
        # screen sizes. The guide bucket is orange, so do not infer the
        # presence of a pair of side-by-side actions from colour alone.
        lime=lambda r,g,b:g>130 and g-r>26 and g-b>49
        amber=lambda r,g,b:r>182 and 54<g<226 and b<95 and r-g>12
        blue=lambda r,g,b:b-r>50 and b>155 and g>89 and b-g>12
        violet=lambda r,g,b:b>192 and b-r>26 and r-g>34
        pale=lambda r,g,b:r>151 and g>199 and b>216 and b-r>25
        if kind=='settings':
            if CARDS:
                return region(m,143,238,217,91,lime)>205 and region(m,0,-481,290,83,amber)>150
            return (region(m,115,216,235,70,lime)>192
                    and region(m,0,-321,310,90,blue)>72)
        if kind=='warning':
            return (region(m,121,199,232,72,lime)>190
                    and region(m,0,-325,285,80,amber)>140)
        return (region(m,109,290,154,74,lime)>166
                and region(m,0,-102,191,220,amber)>280
                and region(m,0,-437,452,127,violet)>280
                and (region(m,92,406,180,58,amber)>82 or region(m,92,406,180,58,pale)>82))
    def whole_badge(m):
        # During a delayed opening, a dim left edge must never border a
        # rectangular slice of the bright stock slot label. A fully opened
        # sheet has a blue rail in this position and passes separately.
        hits=0
        for y in range(-146,-110,3):
            r,g,b=m.rgb(round(cx-369*k),round(cy+y*k))
            right=m.rgb(round(cx-354*k),round(cy+y*k))
            if max(r,g,b)<132 and max(r,g,b)-min(r,g,b)<38 and min(right)>205:
                hits+=1
        return hits<8
    def pop(key,kind):
        if kind=='settings':
            early,opening=see(key+'-opening',.35)
            check(whole_badge(opening),key+'-whole-badge')
        for i,d in enumerate((4,3,4,4)):
            raw,m=see(key+('' if i==0 else '-settled-'+str(i)),d)
            if kind=='settings' and not whole_badge(m):check(False,key+'-whole-badge')
            if match(m,kind) and not banana(m) and not full_home(raw):
                check(True,key+'-modal')
                return
        check(False,key+'-modal')
    def point(x,y):
        return (cx+x*k,cy+y*k)
    for j in range(5):
        m=_Lesson(*_lesson_pixels(home))
        if m.home_level()==1 and m.wallet()==OPENING:break
        home,m=see('idle-'+str(j),.8)
    check(m.home_level()==1 and m.wallet()==OPENING,'fresh-level')
    press('play',m.start())
    gear=board('start')
    for key in ('keep','retry','home'):
        press(key+'-settings',gear)
        pop(key+'-settings','settings')
        press(key+'-give-up',point(-148,216))
        pop(key+'-warning','warning')
        if key=='keep':
            press('continue',point(121,199))
            gear=board('resumed')
            continue
        press(key+'-confirm',point(-150,199))
        pop(key+'-over','over')
        if key=='retry':
            press('restart',point(0,290))
            gear=board('restarted')
        else:
            press('back-home',point(0,406))
            for j in range(7):
                final,m=see('home-return-'+str(j),3)
                if full_home(final) and m.home_level()==1 and m.wallet()==OPENING:break
            check(full_home(final) and m.home_level()==1 and m.wallet()==OPENING,'home-level-1-wallet-%d'%OPENING)
            (OUT/'visual-home.png').write_bytes(final)
    check(leave(pid,host),'lobby')
    stage('exit-story-passed')
    return True

if __name__ == "__main__":
    try:
        # Leave time to seal evidence before the workflow's outer timeout.
        def expired(*_):
            stage("probe-budget-exhausted")
            raise SystemExit(1)
        signal.signal(signal.SIGALRM, expired)
        signal.alarm(545)
        good = probe()
    except Exception as exc:
        import traceback
        (OUT / "probe-line.txt").write_text(str([f.lineno for f in traceback.extract_tb(exc.__traceback__)]))
        stage("probe-interrupted")
        good = False
    if not good and SAFE:
        try:
            screenshot("last")
            ui("last")
        except Exception:
            pass
    sys.exit(0 if good else 1)
