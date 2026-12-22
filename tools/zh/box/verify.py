"""Check the shooting patch against the original SWF or the previous translation.

    python3 tools/zh/box/verify.py boxhead_2play.swf box.swf

Compare complete AVM1 payloads, including the bytes around every drawing
constant. Compare all other tags except the existing Chinese text and font.
"""
import hashlib
import struct
import sys
import zlib
from pathlib import Path

sys.dont_write_bytecode = True
from motion import actions
from build import SHA, STATIC, DYNAMIC, FONT, edit_pool, rect, u16

PREVIOUS = '0035f965ec7a3518a763b4f91d05d36a0bbe49b010f5018e89d2d3d03e9bd2be'


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def read_movie(raw):
    check(raw[:3] == b'CWS', 'Expected a compressed SWF')
    data = zlib.decompress(raw[8:])
    check(struct.unpack_from('<I', raw, 4)[0] == len(data)+8, 'Invalid SWF length')
    pos = rect(data)+4
    header = raw[:4] + data[:pos]
    rows = []
    while pos < len(data):
        typ, size = divmod(u16(data, pos), 64)
        pos += 2
        if size == 63:
            size = struct.unpack_from('<I', data, pos)[0]
            pos += 4
        blob = data[pos:pos+size]
        check(len(blob) == size, 'Incomplete tag')
        rows.append((typ, blob))
        pos += size
    return header, rows


def double(data):
    return struct.unpack('<d', data[4:] + data[:4])[0]


def verify(source, output):
    raw = Path(source).read_bytes()
    sha = hashlib.sha256(raw).hexdigest()
    check(sha in (SHA, PREVIOUS), 'Expected the original 2Play SWF or its unmodified first translation')
    original = sha == SHA
    header, old = read_movie(raw)
    after, new = read_movie(Path(output).read_bytes())
    check(header == after, 'Frame rate, frame count, dimensions or SWF version changed')
    if original:
        new = [(t, b) for t, b in new if not (t == 75 and u16(b) == FONT)]
    stop=old.index((12,b'\x07\0'))
    check(new.pop(stop+1)==(12,actions()), 'Unexpected extra display pass')
    check(len(new) == len(old), 'Tag count changed')
    edits = set()
    for i, ((t, a), (typ, b)) in enumerate(zip(old, new)):
        if (t, a) == (typ, b):
            continue
        k = u16(a) if len(a) >= 2 else None
        if original and t in (11, 33) and k in STATIC and typ == 33 and u16(b) == k:
            continue
        check(t == typ, f'Tag {i} changed type')
        if original and t == 37 and k in (24, 35, 42, 58, 373, 536) and u16(b) == k:
            continue
        if original and t == 59 and k in DYNAMIC:
            check(b == edit_pool(k, a), f'Unexpected script change in localized class {k}')
            continue
        if t == 253:
            # Compare all bytes outside the original AVM1 literal slots.
            check(old[i+1][0] == 59, 'Unexpected action payload')
            k = u16(old[i+1][1])
            if k == 775:
                check(len(b)==len(a)==5022, 'CInput offsets')
                check(b[2029:2058] == bytes.fromhex('8e 0e 00 00 02 00 04 29 00 03 69 00 02 63 00 41 00 96 06 00 04 03 08 24 04 02 21 21 26'), 'RegisterKey notification')
                check(b[2119:2148] == bytes.fromhex('8e 0e 00 00 02 00 03 2a 00 01 6b 00 02 63 00 16 00 96 08 00 00 62 6f 78 3a 31 70 00 26'), 'Single player notification')
                b=b[:2029]+a[2029:2058]+b[2058:2119]+a[2119:2148]+b[2148:]
            elif k == 812:
                check(b[978] == 90 and b[2178:2182] == bytes.fromhex('1674f600') and
                      double(b[2183:2191]) == 1.5, 'Bullet stroke')
                b = b[:978]+a[978:979]+b[979:2178]+a[2178:2182]+b[2182:2183]+a[2183:2191]+b[2191:]
            elif k == 823:
                check(double(b[1681:1689]) == .86 and b[1694:1698] == bytes.fromhex('ff94bb00')
                      and b[1698:1703] == struct.pack('<Bf', 1, 2.35), 'Rail stroke')
                b = b[:1681]+a[1681:1689]+b[1689:1694]+a[1694:1703]+b[1703:]
            check(a == b, f'Non-visual AVM1 bytes changed in class {k}')
        elif t == 2 and k in (674, 676):
            j = 12 if k == 674 else 13
            check(b == a[:j]+b'\x68'+a[j+1:], 'Muzzle outline changed')
        elif t == 39 and k == 681:
            check(b == a[:35]+b'\xbb\x25\x0f'+a[38:83]+b'\xbb\x25\x0f'+a[86:], 'Rail muzzle tint')
        elif t == 39 and k in (675, 677, 679, 680, 682, 683, 685, 686):
            # 1.10 x 1.10, zero rotation and zero translation. No extra frames.
            check(b == a[:12]+b'\x0b'+a[13:21]+bytes.fromhex('c9199a466680')+a[22:], 'Muzzle transform')
        else:
            raise ValueError(f'Unexpected edit in tag {i}, type {t}, ID {k}')
        edits.add(k)
    check(edits == {775,812,823,674,675,676,677,679,680,681,682,683,685,686}, 'Missing visual edits')
    print('Verified both input notifications, 2 shot styles and 4 muzzle effects. Verified empty-frame display hook. Original physics clock, shot endpoints and gameplay scripts unchanged.')


if __name__ == '__main__':
    verify(*sys.argv[1:])
