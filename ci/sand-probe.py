"""Exercise the installed package on an isolated, newly provisioned Android AVD.

Run with python3 -IB probe.py <empty-private-dir>. Pair only strict milestones
with PNGs for private inspection. Never submit diagnostics or change app storage.
"""
import os
from pathlib import Path
import re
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
    else:
        stage("screenshot-unavailable")


def ui(tag):
    global COUNT
    COUNT += 1
    try:
        # exec-out need not have a controlling tty. A per-request filename
        # prevents failed dumps from accidentally reusing stale screen bounds.
        path = "/data/local/tmp/zhichi-%s-%s.xml" % (os.getpid(), COUNT)
        adb("shell", "uiautomator", "dump", path, timeout=10)
        raw = adb("exec-out", "cat", path, timeout=4)
        end = raw.find(b"</hierarchy>")
        if end < 0:
            return []
        raw = raw[raw.index(b"<hierarchy"):end+12]
        root = ET.fromstring(raw)
    except (ValueError, ET.ParseError, subprocess.TimeoutExpired):
        return []
    (OUT / ("%02d-%s.xml" % (COUNT, tag))).write_bytes(raw)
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
    if adb("shell", "pidof", PKG).strip():
        adb("shell", "input", "keyevent", "BACK")
        time.sleep(.8)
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
    adb("shell", "am", "start", "-W", "-n", MAIN, timeout=25)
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
        if not ok:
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


def enter(index):
    nodes = detail()
    stage("sand-detail")
    screenshot("detail")
    tap(find(nodes, "单人游玩"))
    start = time.monotonic()
    # No screencaps, UI traversals or button presses in Unity's 16s
    # foreground budget. Reading pid/logcat doesn't request GPU work.
    for n in (3, 10, 19, 26, 33):
        time.sleep(max(0, start+n-time.monotonic()))
        tag = "at-%02ds" % n
        running = engine(tag)
        if n >= 19:
            nodes = ui(tag)
            screenshot(tag)
            if not any("正在准备沙画" in p[0] for p in nodes) and any("已切换到兼容模式" in p[0] for p in nodes):
                stage("compatibility-failure")
                return False
            if running and ready(nodes):
                stage("native-controls-observed")
                time.sleep(2)
                screenshot("confirm")
                if engine("confirm"):
                    if index == 2:
                        adb("shell", "input", "keyevent", "HOME")
                        time.sleep(5)
                        adb("shell", "am", "start", "-W", "-a", "android.intent.action.MAIN",
                            "-c", "android.intent.category.LAUNCHER", "-f", "0x10200000",
                            "-n", MAIN, timeout=18)
                        time.sleep(3)
                        screenshot("restored")
                        return bool(engine("restored") and ready(ui("restored")))
                    return True
    stage("native-start-unconfirmed")
    return False


if __name__ == "__main__":
    try:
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
