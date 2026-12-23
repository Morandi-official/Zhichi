"""Verify the full 1.0.2 level set in a built game directory or signed APK.

Run with python3 -I tests/sand-world.py GAME_DIR_OR_APK.
No Unity runtime, APK execution, network or test account is needed.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile


def check(condition, problem):
    if not condition:
        raise ValueError('Sand world test: ' + problem)


def verify(read):
    digest = hashlib.sha256()
    masks = hashlib.sha256()
    tags = Counter()
    links = Counter()
    residuals = Counter()
    no_bucket = []
    uneven_keys = []
    columns = Counter()
    for index in range(100):
        blob = read(str(index) + '.json')
        digest.update(blob)
        levels = json.loads(blob)
        check(len(levels) == 25, f'pack {index}')
        for offset, stage in enumerate(levels):
            n = 25*index + offset + 1
            check(stage['id'] == n and stage['name'], f'order {n}')
            check(re.fullmatch('[A-R]{6400}', stage['map']), f'grid {n}')
            masks.update(stage['map'].encode('ascii'))
            check(re.fullmatch('[A-R]*', stage['extra']), f'reserve {n}')
            check(bool(stage['extra']) == (n != 1), f'reserve sentinel {n}')
            check((stage['init'], stage['max']) == ((4, 4) if n == 1 else (6, 8)), f'slots {n}')
            check(stage['bg'] == (n-1)//5 % 10 + 1, f'conveyor theme {n}')
            check(stage['scale'] == 10 and 1 <= stage['bg'] <= 10, f'parameters {n}')
            width = len(stage['rows'][0])
            columns[(width, stage['hard'])] += 1
            grains = Counter(ord(c)-65 for c in stage['map'])
            for c in stage['extra']:
                grains[ord(c)-65] += 50
            capacity = Counter()
            groups = defaultdict(list)
            for y, row in enumerate(stage['rows']):
                check(len(row) == width, f'queue width {n}')
                for x, (color, count, tag, arg) in enumerate(row):
                    check(0 <= color < 18 and 0 < count <= 460, f'bucket {n}')
                    check((tag in (3, 4)) == (1 <= arg <= 30), f'counter {n}')
                    capacity[color] += count*stage['scale']
                    tags[tag] += 1
                    groups[tag].append((x, y, color))
            for tag, group in groups.items():
                if 101 <= tag <= 106:
                    links[len(group)] += 1
                if tag in (601, 602):
                    xs, ys, colors = map(set, zip(*group))
                    check(len(group) == 4 and len(colors) == 1
                          and max(xs)-min(xs) == max(ys)-min(ys) == 1, f'2x2 bucket {n}')
            if len(groups[501]) != len(groups[1]):
                uneven_keys.append((n, len(groups[501]), len(groups[1])))
            for color in set(capacity) | set(grains):
                remainder = grains[color] - capacity[color]
                check(remainder >= 0, f'not enough pigment for bucket in {n}')
                if capacity[color] == 0:
                    no_bucket.append((n, color, remainder))
                residuals[remainder] += 1

    check(columns == {(4, 0): 1999, (5, 0): 1, (5, 1): 500}, 'columns or difficulty')
    check(tags == {0: 116976, 1: 382, 2: 8820, 3: 1069, 4: 652, 5: 107, 501: 385,
                   101: 911, 102: 405, 103: 116, 104: 34, 105: 10, 106: 4, 601: 204, 602: 20},
          'bucket categories')
    check(links == {2: 604, 3: 68, 4: 17}, 'links')
    check(uneven_keys == [(1713, 1, 0), (2017, 3, 1)], 'extra keys')
    check(no_bucket == [(196, 4, 5)], 'colour remainder with no matching bucket')
    check({k: v for k, v in residuals.items() if k > 9} == {15: 20, 105: 1}, 'large remainders')
    check(masks.hexdigest() == '570899eeb6701a5b8d4c7d118b431c5a6c2416a22755cc53d602cf9852f95d93',
          'map orientation or order changed')
    check(digest.hexdigest() == 'aee2782ffa5a9e17767665635127a80dabe83cf9536cf069e952df25b0404e5d',
          'pack data differs from the supplied release')
    print('Sand world: 100 packs, 2,500 grids, 130,095 bucket records, 689 links, 56 large buckets OK')


def main(path):
    names = {str(i) + '.json' for i in range(100)}
    if path.is_dir():
        levels = path/'levels'
        check({p.name for p in levels.glob('*.json')} == names, 'missing or unexpected pack')
        verify(lambda name: (levels/name).read_bytes())
    else:
        with ZipFile(path) as archive:
            paths = [s for s in archive.namelist()
                     if s.startswith('assets/sand/') and s.endswith('/levels/0.json')]
            check(len(paths) == 1, 'missing or ambiguous sand level path')
            base = paths[0][:-len('0.json')]
            check(sorted(s for s in archive.namelist() if s.startswith(base) and s.endswith('.json'))
                  == sorted(base+name for name in names), 'incomplete or duplicate packs')
            verify(lambda name: archive.read(base+name))
            art = 'assets/sand/art/'
            textures = [archive.read(art+f'belt{i}.png') for i in range(1,11)]
            check(len(set(textures)) == 10, 'duplicate conveyor theme')
            for data in textures:
                check(data[16:24] == bytes.fromhex('0000020000000200'), 'conveyor atlas dimensions')
            check(archive.read(art+'capacity.png')[16:24] == bytes.fromhex('0000009c00000050'),
                  'capacity badge dimensions')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', type=Path)
    main(parser.parse_args().path)
