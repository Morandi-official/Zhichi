"""Exercise the installed package on an isolated, newly provisioned Android AVD.

Run with python3 -IB probe.py <empty-private-dir>. Pair only strict milestones
with PNGs for private inspection. Never submit diagnostics or change app storage.
"""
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
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, mode=0o700, exist_ok=True)
SERIAL = os.getenv("ANDROID_SERIAL") or "emulator-5554"
SAFE = False
COUNT = 0
START = time.monotonic()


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
                and not any(t.encode() in raw for t in ("经典 100","兼容模式","退出游戏","退出"))):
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
        if game:
            tap(game)
            time.sleep(1.1)
        elif find(nodes,"全部") or find(nodes,"大厅") or find(nodes,"游戏"):
            scroll()
        else:
            time.sleep(.45)
    raise RuntimeError()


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


def leave():
    stage("exit-to-lobby")
    focus_snapshot("exit")
    if adb("shell", "pidof", PKG).strip():
        adb("shell", "input", "keyevent", "BACK")
        time.sleep(.8)
        if (OUT/"visual-home.png").exists() and leave_by_picture():
            return
        quit_button = wait_button("menu", "退出")
        if quit_button:
            tap(quit_button)
            time.sleep(.65)
            tap(wait_button("exit", "退出游戏"))
            time.sleep(1.3)
    if not adb("shell", "pidof", PKG).strip():
        raise RuntimeError()
    if adb("shell", "pidof", PKG+":sand").strip():
        stage("engine-still-resident")


def diagnostic():
    stage("open-local-diagnostics")
    nodes = detail()
    for _ in range(3):
        diag = find(nodes, "沙画启动诊断")
        if diag:
            tap(diag)
            time.sleep(1.3)
            screenshot("diagnosis")
            ui("diagnosis")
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


def home_and_back():
    task_history("game")
    adb("shell","input","keyevent","HOME")
    time.sleep(5)
    task_history("background")
    launcher()
    time.sleep(1)
    task_history("return")


def probe():
    global SAFE, WIDTH, HEIGHT
    if not re.fullmatch("emulator-[0-9]+", SERIAL):
        raise RuntimeError()
    if adb("shell", "getprop", "ro.kernel.qemu").strip() != b"1" and adb("shell", "getprop", "ro.boot.qemu").strip() != b"1":
        raise RuntimeError()
    SAFE = True
    size = re.findall(rb"(\d+)x(\d+)", adb("shell", "wm", "size"))
    WIDTH, HEIGHT = map(int, size[-1])
    stage("launch")
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    launcher()
    time.sleep(3)
    screenshot("initial")
    return repeat()


def ready(nodes):
    return (find(nodes,"经典 100") and find(nodes,"福利兑换")
            and not any("正在准备沙画" in p[0] or "兼容模式" in p[0] for p in nodes))


def repeat():
    global OUT
    base = OUT
    passed = 0
    for index in range(1,4):
        OUT = base / ("trial-%d" % index)
        OUT.mkdir(mode=0o700)
        stage("attempt-%d" % index)
        ok = enter(index)
        if ok:
            passed += 1
        else:
            collect_report()
        leave()
        if not ok and not (OUT/"visual-home.png").exists():
            diagnostic()
        pid = adb("shell","pidof",PKG+":sand").strip()
        if re.fullmatch(rb"[0-9]+", pid):
            stage("engine-after-exit")
            (OUT / "after-exit.txt").write_bytes(adb("shell", "ps", "-T", "-p", pid.decode(),
                "-o", "PID,TID,STAT,WCHAN,NAME")[:8000])
        if index < 3:
            time.sleep(1.2)
    OUT = base
    stage("native-attempts-confirmed-%d" % passed)
    return passed == 3


def pixels(raw):
    # Android screencap on these disposable AVDs emits non-interlaced,
    # unpaletted 8-bit PNG. Inspect RGB only, with identical sampling on
    # the hosted runner and during review. No external image tools needed.
    import zlib
    if (not raw or raw[:8]!=b"\x89PNG\r\n\x1a\n" or raw[12:16]!=b"IHDR"
            or raw[24:29] not in (b"\x08\x06\0\0\0",b"\x08\x02\0\0\0")
            or (int.from_bytes(raw[16:20],"big"),int.from_bytes(raw[20:24],"big"))!=(WIDTH,HEIGHT)
            or not (100<=WIDTH<=1100 and 200<=HEIGHT<=2500)):
        return None
    step = 4 if raw[25]==6 else 3
    size = WIDTH*step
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
    data = bytearray()
    xs = [range(x*WIDTH//100,(x+1)*WIDTH//100) for x in range(100)]
    for y in range(200):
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
        return sum(match(*data[i:i+3]) for y in range(y1,y2) for x in range(x1,x2)
                   for i in [(y*100+x)*3])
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
    c = pixels(raw)
    if not c:
        return False
    bright = lambda r,g,b:min(r,g,b)>130
    dark = lambda r,g,b:max(r,g,b)<100
    # The two native tabs are white on navy after the app enables input.
    return any(c(25,y-1,73,y+5,dark)>210 and c(26,y,48,y+4,bright)>=10 and
               c(51,y,72,y+4,bright)>=10 for y in range(22,42))


def purple(raw):
    c = pixels(raw)
    if not c:
        return None
    rows = [y for y in range(94,157)
            if c(9,y,91,y+1,lambda r,g,b:b>191 and 85<r<175 and b>g+90)>64]
    if not rows or not 6 <= len(rows) <= 15 or rows[-1]-rows[0] > 14:
        return None
    return (rows[0]+rows[-1])//2


def leave_by_picture():
    for tag in ("pause-menu", "pause-menu-retry"):
        raw = screenshot(tag)
        y = purple(raw)
        if y and 127<=y<=143:
            break
        time.sleep(1.5)
    else:
        return False
    c = pixels(raw)
    if c(30,y-35,70,y-24,lambda r,g,b:g-r>20 and b-r>24 and 50<b<98)<145:
        return False
    # Only the right-hand exit control immediately above the wide resume button.
    stage("pause-menu-exit")
    tap((WIDTH*78//100,HEIGHT*(y-14)//200))
    time.sleep(1.4)
    raw = screenshot("confirm-exit")
    y = purple(raw)
    if not y or not 107<=y<=124:
        return False
    stage("confirm-exit")
    tap((WIDTH//2,HEIGHT*y//200))
    time.sleep(1.8)
    return True


def visual_trial(index, raw, pid):
    # A focused, non-touchable Unity window can expose zero underlying
    # accessibility nodes. Exercise controls only on the disposable AVD,
    # keep screenshots for manual review and NEVER count this as a verified
    # accessibility pass. Require both foreground ownership and a stable PID.
    if not pid or not native_header(raw) or not green_start(raw):
        return False
    def snap(tag, delay):
        time.sleep(delay)
        focus_snapshot(tag)
        focus = (OUT/("focus-"+tag+".txt")).read_text()
        window = focus.partition("FocusedWindows:")[2]
        if PKG+"/cn.twoplay.arcade.SandActivity" not in window or not engine(tag):
            return None
        if (OUT/("pid-"+tag+".txt")).read_bytes()!=pid:
            return None
        return screenshot(tag)
    check = snap("visual-home",1.3)
    button = green_start(check)
    if not button or not native_header(check):
        return False
    stage("native-home-for-review")
    tap(button)
    stage("green-start-tap")
    for n in range(1,5):
        board = snap("board-%d"%n,3)
        if not board:
            break
        point = banana_bucket(board)
        if point:
            stage("banana-bucket-tap")
            tap(point)
            for j,delay in enumerate((.2,.5,1.3,2)):
                time.sleep(delay)
                screenshot("bucket-%d"%j)
            break
    if index in (1,2) and not (OUT.parent/"trial-1"/"task-return.txt").exists():
        home_and_back()
        restored = snap("visual-return",4)
        if not restored:
            screenshot("return-unconfirmed")
        stage("restored-for-review" if restored else "restore-unconfirmed")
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


def play(index, raw, pid):
    if index==1:
        start = green_start(raw)
        if start:
            stage("green-start-tap")
            tap(start)
            for n in range(1,4):
                time.sleep(4)
                board = evidence("level-%d" % n, pid)
                if board is False:
                    return False
                point = banana_bucket(board)
                if point:
                    stage("banana-bucket-tap")
                    tap(point)
                    for j in range(2):
                        time.sleep(1+j)
                        if evidence("bucket-%d" % j, pid) is False:
                            return False
                    break
            else:
                stage("bucket-unconfirmed")
        else:
            stage("green-start-unconfirmed")
    if index == 2:
        home_and_back()
        time.sleep(3)
    return bool(evidence("restored" if index==2 else "final", pid))


def enter(index):
    nodes = detail()
    stage("sand-detail")
    screenshot("detail")
    tap(find(nodes, "单人游玩"))
    start = time.monotonic()
    # No screencaps, UI traversals or button presses in Unity's 16s
    # foreground budget. Reading pid/logcat doesn't request GPU work.
    pid = None
    for n in (3, 10, 19, 26, 33, 42):
        time.sleep(max(0, start+n-time.monotonic()))
        tag = "at-%02ds" % n
        running = engine(tag)
        if running:
            sample = (OUT / ("pid-"+tag+".txt")).read_bytes()
            if pid and sample != pid:
                stage("engine-replaced")
                return False
            pid = sample
        if n >= 19:
            focus_snapshot(tag)
            raw = evidence(tag, pid)
            if running and raw is None:
                preview = screenshot("preview-%d" % n)
                if preview and visual_trial(index,preview,pid):
                    stage("manual-review-required")
                    return False
            if raw is False:
                return False
            if running and raw:
                stage("native-controls-observed")
                time.sleep(2)
                confirmed = evidence("confirm-%d" % n, pid)
                if confirmed is False:
                    return False
                if confirmed:
                    return play(index, confirmed, pid)
            if not running and n>=26:
                break
    stage("native-start-unconfirmed")
    return False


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
