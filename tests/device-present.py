"""Optional read-only Android layer timing. No capture, tracing or uploads.

Run after the relevant scene is visible. Start a fresh run for every scene.
Measures Android layer updates, not unique content, audio or touch latency.
Only reports relative times. Requires an existing ADB connection.
"""
import argparse
import json
import math
import re
import shlex
import subprocess
import time

PACKAGE = "cn.twoplay.arcade.unity"
OWN = re.compile(r"(?<![\w.])" + re.escape(PACKAGE) + r"(?![\w.])")
MS = 1_000_000
MAX_TIME = (1 << 63) - 1


def query(command):
    try:
        p = subprocess.run(["adb", "shell", command], timeout=4, stdout=subprocess.PIPE,
                           stderr=subprocess.DEVNULL, check=False)
        return p.stdout.decode("utf8", "replace").replace("\r", "") if p.returncode == 0 else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""


def layers(lines):
    result = []
    for raw in lines.splitlines():
        name = raw.strip()
        if (not OWN.search(name) or not name.isascii() or not name.isprintable()
                or len(name) > 210 or name.startswith(("-", "Input", "Bounds", "ActivityRecord"))
                or any(x in name for x in ("Snapshot", "Splash Screen", "Letterbox", "Dim Layer"))):
            continue
        if name not in result:
            result.append(name)
    # Prefer rendering surfaces and BLAST layers over animation leashes.
    result.sort(key=lambda s: ("SurfaceView" not in s, "BLAST" not in s, len(s)))
    return result[:6]


def presents(dump):
    lines = dump.splitlines()
    if not lines or not re.fullmatch(r"[0-9]{6,9}", lines[0].strip()):
        return []
    # desiredPresentTime, actualPresentTime, frameReadyTime. Zero and
    # INT64_MAX are placeholders, not delivered buffers.
    stamps = set()
    for line in lines[1:]:
        fields = line.split()
        if len(fields) == 3 and all(re.fullmatch(r"-?[0-9]{1,20}", f) for f in fields):
            actual = int(fields[1])
            if 0 < actual < MAX_TIME:
                stamps.add(actual)
    return sorted(stamps)


class Series:
    def __init__(self):
        self.mark = None
        self.previous = None
        self.last_poll = None
        self.gaps = []
        self.frames = self.breaks = self.unsupported = 0

    def observe(self, stamps, now):
        if not stamps:
            self.unsupported += 1
            return
        if self.mark is None:
            self.mark = stamps[-1]  # never include frames from before this run
            return
        if stamps[-1] < self.mark:
            self.breaks += 1
            self.mark = stamps[-1]
            self.previous = None
            return
        if stamps[-1] == self.mark:
            return
        if self.mark not in stamps:
            # The ring rolled over or the surface was recreated. Never
            # invent a frame stall at the join between disconnected runs.
            self.breaks += 1
            self.previous = None
        for stamp in stamps:
            if stamp > self.mark:
                if self.previous is not None:
                    self.gaps.append((stamp - self.previous) / MS)
                self.previous = stamp
                self.frames += 1
                self.last_poll = now
        self.mark = stamps[-1]

    def totals(self, now):
        stats = sorted(self.gaps)
        record = {"new_buffers": self.frames, "holes": self.breaks,
                  "empty_reads": self.unsupported}
        if stats:
            record.update(intervals=len(stats), observed_hz=round(len(stats)*1000/sum(stats), 1),
                          p95_ms=round(stats[math.ceil(len(stats)*.95)-1], 1),
                          max_ms=round(stats[-1], 1), over_400_ms=sum(v>400 for v in stats),
                          ms_since_last_update_poll=round((now-self.last_poll)*1000))
        return record


def measure(seconds, read=query, clock=time.monotonic, pause=time.sleep):
    names = layers(read("dumpsys SurfaceFlinger --list | grep -F " + shlex.quote(PACKAGE)))
    if not names:
        return {"status": "layer list unavailable"}
    series = [Series() for _ in names]
    # Only substitute complete shell-quoted arguments from the app's
    # filtered layer list. One ADB round trip per poll.
    marker = "ZHICHI_FRAME_TABLE"
    command = "; ".join("echo " + marker + "; dumpsys SurfaceFlinger --latency "
                        + shlex.quote(n) for n in names)
    start = clock()
    polls = misses = 0
    longest = 0
    while clock() - start < seconds:
        before = clock()
        parts = read(command).split(marker + "\n")
        after = clock()
        longest = max(longest, after-before)
        if len(parts) == len(names)+1:
            for item, data in zip(series, parts[1:]):
                item.observe(presents(data), after)
        else:
            misses += 1
        polls += 1
        pause(max(0, min(.65-(after-before), seconds-(after-start))))
    end = clock()
    tables = []
    for index, (name, item) in enumerate(zip(names, series)):
        if not item.frames:
            continue
        kind = "surface" if "SurfaceView" in name else "window"
        tables.append(dict(index=index, kind=kind, **item.totals(end)))
    return {"status": "observed" if any("intervals" in t for t in tables) else "no intervals",
            "seconds": round(end-start, 2), "polls": polls, "missed_polls": misses,
            "max_poll_ms": round(longest*1000), "layers": tables}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seconds", type=int, default=30, choices=range(5, 181), metavar="5..180")
    result = measure(parser.parse_args().seconds)
    print(json.dumps(result, ensure_ascii=True))
    raise SystemExit(0 if result["status"] == "observed" else 2)
