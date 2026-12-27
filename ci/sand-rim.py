"""Check the first Unity board in the fullscreen probe's PNGs (Pillow only).

python3 -IB ci/sand-rim.py BUILD [--baseline BUILD_117]

A BUILD has normal/evidence and compact/evidence. A single evidence directory
also works. The optional baseline is measured, never used as a passing example.
"""
import argparse
from pathlib import Path
from statistics import median

from PIL import Image


def frame(path, expected=None):
    with Image.open(path, formats=["PNG"]) as im:
        if not (320 <= min(im.size) <= max(im.size) <= 4096):
            raise ValueError(f"unexpected resolution {im.size} in {path}")
        if expected and im.size != expected:
            raise ValueError(f"{path} is {im.size}, expected {expected}")
        return im.convert("RGB")


def fraction(values):
    values = list(values)
    return sum(values) / len(values) if values else 0


def cream(r, g, b):
    # Include the di1 bevel but not its shadow, banana, lavender sand,
    # sand-coloured beach, the belt's yellow piping or the bronze gates.
    return r > 220 and g >= 207 and b > 153 and r-b < 90 and b <= g+5


def thickness(line):
    # Allow one subpixel of antialiasing at the inner edge. Do not count
    # a bright pixel across a gap, e.g. a bright part of the beach.
    start = 0 if line[0] else 1
    return next((i-start for i in range(start, len(line)) if not line[i]), len(line)-start)


class Board:
    def __init__(self, size):
        w, h = size
        self.size = size
        self.cx, self.cy = w/2, h/2
        # The tray and the 530-unit painting have DIFFERENT scales on tablets.
        self.k = k = min(w/750, h/1334)
        self.u = u = max(.35*k, min(k, (h/2 - 245*k)/556))
        self.floor = h/2 - 32*k - 13*u  # first row below the live sand
        self.left, self.right = round(w/2-265*u), round(w/2+265*u)-1

    def tray(self, x1, y1, x2, y2):
        for y in range(round(self.cy+y1*self.k), round(self.cy+y2*self.k)):
            for x in range(round(self.cx+x1*self.k), round(self.cx+x2*self.k)):
                yield x, y

    def rim(self, im):
        p = im.load()
        u, base = self.u, round(self.floor)
        span = range(round(24*u))
        # Look at every scan line, including the former Android cut at
        # cy-96*k. Check both sides separately so a short gap cannot be
        # averaged away by a long intact rail on the opposite side.
        sides = []
        for edge, step in ((self.left-1, -1), (self.right+1, 1)):
            rows = {y: thickness([cream(*p[edge+step*i, y]) for i in span])
                    for y in range(round(self.floor-380*u), round(self.floor-18*u))}
            lower = [n for y, n in rows.items() if y >= self.floor-43*u]
            sides.append((min(rows.values()), median(lower), min(rows, key=rows.get)))
        bottom = {x: thickness([cream(*p[x, base+i]) for i in span])
                  for x in range(round(self.cx-245*u), round(self.cx+245*u))}
        # The rounded corners are thinner than the rails. Follow the
        # diagonal connecting each vertical edge to the horizontal edge.
        joins = []
        for x, step in ((self.left, -1), (self.right, 1)):
            joins.append(fraction(any(cream(*p[x+step*(i+d), base+i-d])
                                      for i in range(round(8*u)))
                                  for d in range(-round(11*u), round(11*u)+1)))
        # The target rim extends to +/-281u; the bottom should be at least
        # 15u. Allow half a raster pixel for rounding at either edge.
        passed = (all(n >= 13*u-.5 and low >= 15*u-.5 for n, low, _ in sides)
                  and min(bottom.values()) >= 15*u-.5 and min(joins) >= .95)
        note = " ".join(f"{name}={low:g}px(min {n} at y={y})"
                        for name, (n, low, y) in zip(("L", "R"), sides))
        note += f" bottom={min(bottom.values())}px at y={base} corners={min(joins):.0%}"
        return passed, note

    def badges(self, im):
        # At the first interactive frame the old Unity white labels must
        # already be gone. Test both panels, outside the new level plate.
        ratios=[]
        for start,end in ((-151,36),(66,282)):
            ratios.append(fraction(r>240 and g>235 and b>=210
                for x in range(round(self.cx+start*self.k),round(self.cx+end*self.k),2)
                for y in range(round(15*self.k),round(51*self.k),2)
                for r,g,b in (im.getpixel((x,y)),)))
        return min(ratios)<.6, "stock labels=" + "/".join(f"{v:.1%}" for v in ratios)

    def conveyor(self, im):
        p = im.load()
        def gold(r, g, b):
            return r > 185 and 106 < g < 196 and b < 103 and r-b > 106
        def belt(r, g, b):
            return 50 < r < 136 and 56 < g < 148 and b > g+18 and b > r+27
        parts = {"gate-L": (-370, -67, -298, 40, gold), "gate-R": (298, -67, 370, 40, gold),
                 "lip": (-264, -24, 264, -18, gold), "deck": (-264, -15, 264, 51, belt)}
        scores = {name: fraction(test(*p[pt]) for pt in self.tray(*box))
                  for name, (*box, test) in parts.items()}
        return min(scores.values()) >= .985, " ".join(f"{k}={v:.1%}" for k, v in scores.items())

    def restored(self, before, after):
        # The gates and belt animate. Compare only the static rim itself.
        a, b = before.load(), after.load()
        width = round(15*self.u)
        def unchanged(x, y):
            return max(abs(i-j) for i, j in zip(a[x, y], b[x, y])) <= 6
        scores = [fraction(unchanged(x, y) for x in range(start, start+width)
                           for y in range(round(self.floor-380*self.u), round(self.floor)))
                  for start in (self.left-width, self.right+1)]
        scores.append(fraction(unchanged(x, y) for x in range(self.left, self.right+1)
                               for y in range(round(self.floor), round(self.floor)+width)))
        return min(scores) >= .995, "unchanged L/R/base=" + "/".join(f"{s:.1%}" for s in scores)

    def paused(self, live, settings):
        a, b = live.load(), settings.load()
        # The opaque settings card obscures the lower rails and bottom.
        # Check the visible head and gates under the dimmer, not pixels on
        # the card masquerading as a cream frame. Also require its green CTA.
        def dimmed(pt):
            r, g, blue = a[pt]
            target = (.455*r+8, .350*g+47, .307*blue+61)
            return max(abs(x-y) for x, y in zip(target, b[pt])) <= 10
        def fur(r, g, blue):
            return r > 225 and g < 233 and 35 < blue < 170 and r-g > 7
        def green(r, g, blue):
            return g > 145 and g-r > 31 and g-blue > 61
        top = self.floor-530*self.u
        fur_match = fraction(dimmed((x, y))
                             for y in range(max(0, round(top-210*self.u)),
                                            round(min(top-95*self.u, self.cy-535*self.k-2)), 2)
                             for x in range(self.left, self.right, 2) if fur(*a[x, y]))
        gates = min(fraction(dimmed(pt) for pt in self.tray(x1, -73, x2, 21))
                    for x1, x2 in ((-370, -342), (342, 370)))
        cta = fraction(green(*b[pt]) for pt in self.tray(36, 171, 250, 225))
        return (fur_match >= .82 and gates >= .88 and cta > .2,
                f"visible head={fur_match:.1%} gates={gates:.1%} continue={cta:.1%} bottom=occluded")

    def moving_rim(self, files):
        # Locate the first pail from its body on the blue belt. At every
        # in-frame position the lavender lip and body must stay unbroken
        # across the board's bottom edge. A single horizontal stripe fails.
        def lavender(r, g, b):
            return 135 <= r <= 219 and abs(g-r) < 24 and b > 172 and 23 <= b-r <= 64
        samples = []
        k = self.k
        for path in files:
            im = frame(path, self.size)
            p = im.load()
            cols = [x for x in range(round(self.cx-275*k), round(self.cx+275*k))
                    if lavender(*p[x, round(self.cy+2*k)])]
            if not 58*k <= len(cols) <= 86*k:
                continue  # in flight or half hidden behind one of the gates
            # A detached spray of matching grains can be far from the
            # bucket. Keep the same color, row and coverage checks.
            x = median(cols)
            if abs(x-self.cx) > 224*k:
                continue
            # A falling pail can already cross the centre scan line even
            # though its lip is still below the picture. Its base extends
            # far below the seated silhouette (bottom at cy + 29*k). Detect
            # that pose independently of every rim pixel. Only landed pails
            # contribute to the travel test. A stripe across any one of
            # them must still fail, regardless of all the other frames.
            low_band = (lavender(*p[i, j])
                        for i in range(round(x-16*k), round(x+16*k))
                        for j in range(round(self.cy+39*k), round(self.cy+47*k)))
            if fraction(low_band) >= .80:
                continue
            rows = [(fraction(lavender(*p[i, y]) for i in range(round(x-20*k), round(x+20*k))), y)
                    for y in range(round(self.cy-46*k), round(self.cy+7*k))]
            samples.append((*min(rows), path.name, x))
        if not samples:
            return False, "no landed lavender pail in bucket-*.png"
        low, y, name, _ = min(samples)
        centers = [s[3] for s in samples]
        distance = max(centers)-min(centers)
        return (low >= .8 and distance >= 25*k,
                f"frames={len(samples)} travel={distance:g}px worst row={low:.1%} in {name} y={y}")


def assess(path, baseline=None):
    trial = path/"trial-1"
    after = frame(trial/"continue-board.png")
    board = Board(after.size)
    print(path, after.size)
    if baseline:
        reference = baseline/"trial-1"
        ref = frame(reference/"continue-board.png", after.size)
        paused = frame(reference/"board-settings.png", after.size)
        print(" OLD  continue", board.rim(ref)[1])
        print(" OLD  settings", board.paused(ref, paused)[1])
    passed = True
    for n in range(1, 4):
        folder = path/f"trial-{n}"
        files = sorted(folder.glob("level1-board-*.png"), key=lambda p: int(p.stem.rsplit("-", 1)[1]))
        if not files:
            raise ValueError(f"No playable board under {folder}")
        live = frame(files[-1], after.size)
        for ok, note in (board.rim(live), board.badges(live)):
            print(" PASS" if ok else " FAIL", folder.name, files[-1].name, note)
            passed &= ok
        if n == 1:
            before = live
    # Settings and Continue are exercised before the first throw.
    settings = frame(trial/"board-settings.png", after.size)
    for label, (ok, note) in (
        ("before-belt", board.conveyor(before)),
        ("settings", board.paused(before, settings)), ("continue", board.rim(after)),
        ("restored", board.restored(before, after)),
        ("after-belt", board.conveyor(after)), ("bucket", board.moving_rim(sorted(trial.glob("bucket-*.png")))),
    ):
        print(" PASS" if ok else " FAIL", label, note)
        passed &= ok
    return passed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("build", type=Path)
    parser.add_argument("--baseline", type=Path)
    args = parser.parse_args()
    layouts = [Path("normal/evidence"), Path("compact/evidence")]
    if (args.build/"trial-1").is_dir():
        layouts = [Path(".")]
    results = []
    for layout in layouts:
        try:
            results.append(assess(args.build/layout, args.baseline/layout if args.baseline else None))
        except (ValueError, OSError) as error:
            print(" FAIL", layout, error)
            results.append(False)
    return 0 if all(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
