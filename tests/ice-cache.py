"""Verify the unchanged SWF animation timelines and execute the actual cache guards.

Run with python3 tests/ice-cache.py [path/to/坏蛋冰淇淋_44369.swf].
"""
from pathlib import Path
import hashlib
import sys
import zlib

sys.dont_write_bytecode = True
root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'tools/zh/ice'))
import build

if not __debug__:
    raise SystemExit("Run without -O")
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / '坏蛋冰淇淋_44369.swf'
raw = source.read_bytes()
assert hashlib.sha256(raw).hexdigest() == build.SOURCE_SHA256


def extract(swf):
    b = zlib.decompress(swf[8:])
    assert len(b) + 8 == int.from_bytes(swf[4:8], 'little')
    start = (5 + (b[0] >> 3) * 4 + 7) // 8 + 4
    parts = list(build.tags(b, start))
    abc, = (d for k, d in parts if k == 82)
    assets = {build.u16(d): d for k, d in parts if k in (2, 22, 32, 39, 83)}
    return b[:start], abc, assets


def refuse(fn, data):
    try:
        fn(data)
    except ValueError:
        return
    raise AssertionError("Expected a version mismatch")


def placement(d, scale):
    """Read this build's axis-aligned PlaceObject2 transform, in twips."""
    assert d[0] & 6 == 6 and not d[0] & 0xf8
    bits = ''.join(format(v, '08b') for v in d[5:])

    def take(n, signed=False):
        nonlocal bits
        value = int(bits[:n] or '0', 2)
        bits = bits[n:]
        return value - (1 << n) if signed and n and value >= 1 << (n-1) else value

    if take(1):
        n = take(5)
        assert take(n, True) == take(n, True) == scale * 65536
    else:
        assert scale == 1
    assert not take(1)  # no rotation or skew
    n = take(5)
    return take(n, True), take(n, True)


head, abc, assets = extract(raw)
assert build.u16(head, len(head)-4) == 30 * 256
new_head, new_abc, new_assets = extract(build.build(raw))
assert new_head == head
header = bytes.fromhex('bb0d0d030a0b')
patched = build.patch_fruit_cache(abc)
pos = abc.index(header) + len(header)
old_size, a = build.read(abc, pos)
new_size, b = build.read(patched, pos)
code = patched[b:b+new_size]
original = abc[a:a+old_size]
assert abc[:pos] == patched[:pos]
assert abc[a+old_size:] == patched[b+new_size:]
assert code[:9] == original[:9] and code.endswith(original[9:])
assert new_abc.count(header + build.vu(len(code)) + code) == 1
assert b'\x24\x0c\x24\x14' in code  # cache translation (+12,+20)
assert b'\x24\xf4\xa0' in code and b'\x24\xec\xa0' in code
refuse(build.patch_fruit_cache, patched)
refuse(build.patch_fruit_cache, abc[:a+11] + bytes([abc[a+11] ^ 1]) + abc[a+12:])
refuse(build.build, raw[:-1] + bytes([raw[-1] ^ 1]))


# Actual multiname IDs and their normal, animated sprite assets.
classes = {733: 1010, 763: 1060, 781: 1085, 796: 1035, 784: 803}
for symbol in classes.values():
    outer = list(build.tags(assets[symbol], 4))
    assert assets[symbol] == new_assets[symbol]
    first = next(d for k, d in outer if k == 43)
    assert first == b'Normal\0'
    placed = next(d for k, d in outer if k == 26)
    outer_x, outer_y = placement(placed, 2)
    child = build.u16(placed, 3)
    movie = assets[child]
    assert movie == new_assets[child] and build.u16(movie, 2) == 16
    frames = []
    for k, d in build.tags(movie, 4):
        assert k in (0, 1, 26, 45)
        if k == 26:
            assert build.u16(d, 1) == 1
            picture = build.u16(d, 3)
            assert assets[picture] == new_assets[picture]
            if d[0] & 4:
                dx, dy = placement(d, 1)
            x0, x1, y0, y1 = build.rect(assets[picture], 2)
            # Each complete pose and its transform must fit the cache tile.
            assert -12*20 <= outer_x + 2*(x0+dx) <= outer_x + 2*(x1+dx) <= 52*20
            assert -20*20 <= outer_y + 2*(y0+dy) <= outer_y + 2*(y1+dy) <= 44*20
        if k == 1:
            frames.append(picture)
    assert len(set(frames)) == 4 and len(frames) == 16
    assert frames == [f for f in frames[::4] for _ in range(4)]


def cache_key(cls, frame, label='Normal', count=1, child=True, alpha=1):
    """Interpret the decision prefix up to its first dictionary access."""
    pc, stack, local = 9, [], {0: cls}
    original_path = len(code) - len(original) + 9
    while pc < original_path:
        op = code[pc]
        pc += 1
        if op in (0xd0, 0xd1, 0xd2):
            stack.append(local[op - 0xd0])
        elif op in (0xd5, 0xd6):
            local[op - 0xd4] = stack.pop()
        elif op in (0xb2, 0x24, 0x60, 0x2c, 0x46, 0x66):
            n, pc = build.read(code, pc)
            if op == 0xb2:
                stack.append(stack.pop() == n)
            elif op == 0x24:
                stack.append(n)
            elif op == 0x60:
                if n == 398:
                    assert not stack
                    return local[1]
                stack.append({155: label, 508: count, 626: alpha}[n])
            elif op == 0x2c:
                assert n == 942
                stack.append('Normal')
            elif op == 0x46:
                assert count == 1 and n == 465 and code[pc] == 1
                assert stack.pop() == 0 and stack.pop() == cls
                pc += 1
                stack.append(5 if child else None)
            else:
                assert n == 13 and stack.pop() == 5
                stack.append(frame)
        elif op in (0xc5, 0xc6, 0xa6):
            y, x = stack.pop(), stack.pop()
            stack.append({0xc5: x+y, 0xc6: x-y, 0xa6: x >> y}[op])
        elif op in (0x10, 0x12, 0x14, 0x15, 0x17):
            delta = int.from_bytes(code[pc:pc+3], 'little', signed=True)
            pc += 3
            if op == 0x10:
                jump = True
            elif op == 0x12:
                jump = not stack.pop()
            else:
                y, x = stack.pop(), stack.pop()
                jump = x != y if op == 0x14 else x < y if op == 0x15 else x > y
            if jump:
                pc += delta
        else:
            raise AssertionError((op, pc))
    assert pc == original_path and not stack
    return None


all_keys = set()
for cls in classes:
    keys = [cache_key(cls, n) for n in range(1, 17)]
    assert len(set(keys)) == 4
    assert keys == [key for key in keys[::4] for _ in range(4)]
    assert all_keys.isdisjoint(keys)
    all_keys.update(keys)
    for label in ('Shadow', 'Collect', 'Appear', None):
        assert cache_key(cls, 1, label=label) is None
    for count in (0, 2):
        assert cache_key(cls, 1, count=count) is None
    for number in (0, 17, 100):
        assert cache_key(cls, number) is None
    assert cache_key(cls, 1, alpha=.5) is None
    assert cache_key(cls, 1, child=False) is None
assert len(all_keys) == 20 and cache_key(0, 1) is None
print("Verified 80 unchanged frame selections, 20 distinct poses and all fallback guards.")
