"""Tests use fabricated SurfaceFlinger tables and never execute adb."""
import json
from pathlib import Path
import runpy
import shlex

api = runpy.run_path(str(Path(__file__).with_name("device-present.py")))
name = api["PACKAGE"]
layer = "SurfaceView[" + name + "/.MainActivity](BLAST)#81"
other = name + ".debug"
assert api["layers"]("\n".join([name+"-invalid\x00", other, "not."+name,
        "ActivityRecord{8 "+name+"}", layer, layer])) == [layer]
assert not api["presents"]("Permission denied\n1 3 4")
assert api["presents"]("16666666\n1 0 3\n1 64 23\n1 64 45\n1 9223372036854775807 0\n1 -1 2\n") == [64]


def table(stamps):
    return "16666666\n" + "".join("1 %d 2\n" % (v*1000000) for v in stamps)


def exercise(values):
    clock = [0]
    queue = list(values)
    sample = layer + " (app's window)"
    def wait(n):
        clock[0] += n

    def read(cmd):
        if "--list" in cmd:
            return other+"\n"+sample
        assert shlex.split(cmd)[-1] == sample
        wait(.05)
        v = queue.pop(0)
        return "" if v is None else "ZHICHI_FRAME_TABLE\n"+table(v)
    out = api["measure"](len(values)*.65-.03, read, lambda: clock[0], wait)
    assert not queue and name not in json.dumps(out)
    return out


assert exercise([[1,2], [1,2], None])["status"] == "no intervals"
out = exercise([[1,3,6],[3,6,8,18],None,[8,18,48,468],[48,468,478]])
row = out["layers"][0]
assert row["new_buffers"] == 5 and row["over_400_ms"] == 1
assert row["max_ms"] == row["p95_ms"] == 420 and row["holes"] == 0
assert row["intervals"] == 4 and out["missed_polls"] == 1
out = exercise([[100],[100,110,120],[700,710],[5,15],[15,25,35]])
row = out["layers"][0]
assert row["holes"] == 2 and row["max_ms"] == 10
assert row["intervals"] == 3 and row["observed_hz"] == 100
assert api["measure"](10, read=lambda _: "")["status"] == "layer list unavailable"
print("Layer filters, timing, stalls, ring overlap, missing polls, privacy and restart checks passed")
