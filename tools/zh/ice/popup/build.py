"""Patch only Ice's two popup timeline callbacks and pause-key polling.

Use after tools/zh/ice/build.py. The original #44369 movie is also accepted
for verification. The stock movie uses Space to trigger the default button
starting at frame 17. Notify the local HUD precisely while it is available.
"""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
import sys
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from bladeui.avm import ABC, num

# Exact method headers (id, stack, locals, initial/max scope), code lengths
# and digests for the supplied Nitrome movie. No exception regions.
METHODS = {
    'keyUpdates': ('40 04 03 03 04', 78, 'b8b216fc7f3928061f10a671032c6d60f4a285408cc445a7b2b4744600245d82'),
    'frame17': ('dd 0c 04 03 0a 0b', 22, '163afd64e297ee21cffe08986dfc28e69a90cde63e5ba2a77065b7b5d9934b8a'),
    'frame18': ('de 0c 04 03 0a 0b', 10, 'e7773ab784fe128ea0c345aae3de97e1ad2841f41418190a05579b828e4ad670'),
}
NAMES = {138:'trace', 147:'Input', 277:'isKeyDown', 312:'popupType', 343:'P',
         466:'spaceEnabled', 552:'pauseKey'}
WORDS = {1348:'close', 1905:'paused', 1936:'popupType'}


def patch(abc, method):
    header, size, digest = METHODS[method]
    signature = bytes.fromhex(header) + num(size)
    if abc.count(signature) != 1:
        raise ValueError('Unexpected method header: ' + method)
    start = abc.index(signature) + len(signature)
    end = start + size
    code = abc[start:end]
    if sha256(code).hexdigest() != digest or abc[end:end+1] != b'\0':
        raise ValueError('Unexpected method body: ' + method)
    if method == 'keyUpdates':
        # The original writes pauseKey every tick but never reads it.
        # On P-up keep the original branch to pauseKey=false. On P-down,
        # skip the existing toggle if the previous frame had P down too.
        guard = bytes.fromhex('60 a8 04 12 01 00 00 47')  # if (pauseKey) return
        if code[15:19] != bytes.fromhex('12 33 00 00'):
            raise ValueError('Unexpected pause key branch')
        code = code[:16] + (51 + len(guard)).to_bytes(3,'little') + guard + code[19:]
    else:
        # trace("popupType", popupType) or trace("popupType", "close").
        # No new constant pool entries, imports or external interfaces.
        # Both callbacks are straight-line code. Peak stack 3, limit 4.
        value = bytes.fromhex('60 b8 02' if method == 'frame17' else '2c c4 0a')
        trace = bytes.fromhex('5d 8a 01 2c 90 0f') + value + bytes.fromhex('4f 8a 01 02')
        code = code[:-1] + trace + b'\x47'
    return abc[:start-len(num(size))] + num(len(code)) + code + abc[end:]


def abc_range(raw):
    pos = (5 + 4*(raw[0] >> 3) + 7)//8 + 4
    found = None
    while pos < len(raw):
        tag = int.from_bytes(raw[pos:pos+2], 'little')
        pos += 2
        length = tag & 63
        if length == 63:
            length = int.from_bytes(raw[pos:pos+4], 'little')
            pos += 4
        end = pos + length
        if end > len(raw):
            raise ValueError('Truncated SWF tag')
        if tag >> 6 == 82:
            if found or tag & 63 != 63 or raw[pos:pos+5] != b'\x01\0\0\0\0':
                raise ValueError('Expected a single original Ice DoABC tag')
            found = (pos+5, end)
        pos = end
        if tag == 0:
            break
    if not found:
        raise ValueError('Missing Ice script')
    return found


def build(movie):
    if movie[:3] != b'CWS':
        raise ValueError('Expected compressed Ice SWF')
    raw = zlib.decompress(movie[8:])
    if len(raw)+8 != int.from_bytes(movie[4:8], 'little'):
        raise ValueError('SWF size mismatch')
    start, end = abc_range(raw)
    data = raw[start:end]
    abc = ABC(data)
    if (any(abc.names[i] != name for i, name in NAMES.items())
            or any(abc.words[i] != word for i, word in WORDS.items())):
        raise ValueError('Unexpected ABC names or strings')
    for method in METHODS:
        data = patch(data, method)
    ABC(data)  # Verify all method boundaries after changing their lengths.
    # Preserve all other tag bytes, including localized text and graphics.
    fixed = raw[:start-9] + (len(data)+5).to_bytes(4,'little') + raw[start-5:start] + data + raw[end:]
    return movie[:4] + (len(fixed)+8).to_bytes(4,'little') + zlib.compress(fixed, 9)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        parser.error('Use a separate output path')
    result = build(args.source.read_bytes())
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(result)
    print('Ice: original popup state notifications and edge-triggered pause enabled.')
