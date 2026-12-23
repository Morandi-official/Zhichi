"""Convert a supplied 沙画消消消 1.0.2 APK into local level packs.

Usage: python3 -I tools/sand-world.py SOURCE_APK GAME_DIR [--lib DEPS]
Install UnityPy==1.25.4 or point --lib / DUO_UNITY_LIB at its pip target.
Only the level bundle is read. No application code from the APK is executed.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

SOURCE_SHA256 = 'ae00e72067ce217ff0cedf0ed40a3d9d25f7126415dab8f304892eb3e0cae3c0'
LEVELS = 2500
PACK_SIZE = 25
SIZE = 80
COLOR_COUNT = 18


def require(condition, note):
    if not condition:
        raise ValueError('Sand world: ' + note)


def read_assets(apk, library):
    # A fixed, private build input. The game only needs the level configs
    # and the grids, never the native libraries, SDKs or account database.
    with apk.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
        require(digest == SOURCE_SHA256, 'expected the supplied 1.0.2 APK')
        source.seek(0)
        with ZipFile(source) as archive:
            bundles = [s for s in archive.namelist() if re.fullmatch(
                r'assets/aa/Android/sandartlevelcontent_assets_all_[a-f0-9]{32}\.bundle', s)]
            require(len(bundles) == 1, 'level bundle missing or ambiguous')
            bundle = archive.read(bundles[0])
    if library:
        sys.path.insert(0, str(Path(library).resolve(strict=True)))
    try:
        import UnityPy
    except ModuleNotFoundError as error:
        raise SystemExit('Install UnityPy==1.25.4. For a local pip target, set DUO_UNITY_LIB.') from error
    env = UnityPy.load(bundle)
    files = {}
    for obj in env.objects:
        if obj.type.name != 'TextAsset':
            continue
        text = obj.read()
        key = text.m_Name
        if key in ('collectSHCfg', 'levelSHCfg') or key.isdecimal():
            require(key not in files, 'duplicate text asset ' + key)
            files[key] = text.m_Script
    require(len(files) == LEVELS + 2 and 'collectSHCfg' in files and 'levelSHCfg' in files,
            'incomplete level data')
    return files


def colors(seq, n):
    require(all(type(x) is int and 0 <= x < COLOR_COUNT for x in seq), f'level {n} palette index')
    return ''.join(map(chr, (65+x for x in seq)))


def decode_bucket(text, n):
    parts = list(map(int, text.split('_')))
    require(2 <= len(parts) <= 4, f'level {n} bucket fields')
    color, count, tag, arg = parts + [0] * (4-len(parts))
    require(0 <= color < COLOR_COUNT and 1 <= count <= 460, f'level {n} bucket values')
    require(tag in (0, 1, 2, 3, 4, 5, 501, 601, 602) or 101 <= tag <= 106, f'level {n} bucket type')
    require((1 <= arg <= 30) if tag in (3, 4) else arg == 0, f'level {n} bucket counter')
    return [color, count, tag, arg]


def convert(n, item, level, grid):
    require(item['id'] == n and item['level'] == level['id'] == n+100 and level['reward'] == n,
            f'level {n} cross-reference')
    require(level['next'] == (111 if n == LEVELS else n+101), f'level {n} order')
    require(isinstance(item['name'], str) and item['name'].strip(), f'level {n} title')
    require(len(grid) == SIZE and all(len(row) == SIZE for row in grid), f'level {n} grid')
    # The first row of points is the top of the picture. 0 is a real
    # pigment. Do not convert it to an empty cell.
    pixels = [x for row in grid for x in row]
    require(n != 1 or level['sz_left'] == [0], 'unexpected tutorial reserve')
    reserve = [] if n == 1 else level['sz_left']
    require(n == 1 or 0 < len(reserve) <= 680, f'level {n} reserve')
    encoded = colors(pixels, n)
    extra = colors(reserve, n)
    rows = [[decode_bucket(x, n) for x in row] for row in level['hezi']]
    require(rows and len(rows[0]) in (4, 5) and all(len(row) == len(rows[0]) for row in rows),
            f'level {n} queue')
    scale = level['corresponding']
    require(scale == 10 and level['level_prompt'] in (0, 1) and 1 <= int(level['bg']) <= 10
            and (level['init'], level['max']) == ((4, 4) if n == 1 else (6, 8)),
            f'level {n} parameters')
    grains = Counter(pixels)
    for c in reserve:
        grains[c] += 50
    groups = defaultdict(list)
    for y, row in enumerate(rows):
        for x, (c, count, tag, _) in enumerate(row):
            grains[c] -= scale * count
            if tag >= 101:
                groups[tag].append((x, y, c))
    # The displayed count is rounded per colour by the source game.
    # Preserve it, including the few larger remainders, for the runtime.
    for color, delta in grains.items():
        require(0 <= delta <= 15 or (n, color, delta) == (1348, 9, 105),
                f'level {n} colour {color} out of balance by {delta}')
    for tag, cells in groups.items():
        if 101 <= tag <= 106:
            require(2 <= len(cells) <= 4, f'level {n} link group {tag}')
        elif tag in (601, 602):
            xs, ys, cs = map(set, zip(*cells))
            require(len(cells) == 4 and len(cs) == 1 and max(xs)-min(xs) == max(ys)-min(ys) == 1,
                    f'level {n} large bucket {tag}')
    return dict(id=n, name=item['name'], map=encoded, rows=rows, extra=extra,
                init=level['init'], max=level['max'], bg=int(level['bg']),
                hard=level['level_prompt'], scale=scale)


def package(apk, output, library):
    files = read_assets(apk, library)
    items = json.loads(files.pop('collectSHCfg'))
    levels = json.loads(files.pop('levelSHCfg'))
    require(len(items) == len(levels) == LEVELS and set(files) == {v['pic'] for v in items.values()},
            'picture index is not one-to-one')
    output.mkdir(parents=True, exist_ok=True)
    target = output/'levels'
    require(not target.is_symlink(), 'unsafe output path')
    target.mkdir(exist_ok=True)
    # Validate all records before replacing any previously built packs.
    with TemporaryDirectory(dir=output) as temp:
        for index in range(LEVELS // PACK_SIZE):
            batch = []
            for n in range(index*PACK_SIZE+1, (index+1)*PACK_SIZE+1):
                item = items[str(n)]
                record = levels[str(item['level'])]
                grid = json.loads(files[item['pic']])['points']
                batch.append(convert(n, item, record, grid))
            body = json.dumps(batch, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
            (Path(temp)/f'{index}.json').write_bytes(body)
        for path in Path(temp).iterdir():
            path.replace(target/path.name)
    print(f'Sand world: {LEVELS} original grids, titles and bucket layouts, {LEVELS // PACK_SIZE} packs')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--lib', default=os.environ.get('DUO_UNITY_LIB'))
    args = parser.parse_args()
    package(args.apk, args.output, args.lib)
