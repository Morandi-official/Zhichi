"""Emit one Ruffle trace per human statue transition in the offline movie.

Run after blademobile and bladehit:
    python3 -B tools/zh/blademobile/statues/build.py reach.swf statue.swf

The string is "unstatuefyness <seat> <state>". Seat is keyboard 1 or 2,
even if the players joined in reverse order. State 1 means gold, 2 stone,
0 released, dead or leaving the level. The HUD may ignore all other traces.
"""
import argparse
from hashlib import sha256
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from bladeui.avm import ABC, num
from blademobile.build import scripts

# Method ID, stack/local/scope header, code length and digest, excluding
# any translated labels and all other methods. None has exception handlers.
METHODS = {
    'gold': ('3a 05 08 04 05', 0x33a, 'c51050d8e2f88f2b622279c5d5b9adf1fe0cd8788403fa6a364422864416bb68'),
    'stone': ('3b 05 06 04 05', 0x1c1, '886bfe5ed8d45f5b6dca7c433e922dadb00e043a50253c37757910f39eb1dced'),
    'stop': ('4f 05 03 04 05', 0x74, 'e10e39ce9c004e78f02be7183dfc1ee25d80ee8d6157b15d7c27aa10c866efb2'),
    'free': ('9e 15 04 03 0a 0b', 0x7a, '743ba7ccffa2e6761c2a5fe72f6c66eafbc449f551b3faff02584aab599c1be6'),
    'update': ('9f 15 06 07 0a 0b', 0xc34, '23bc1542d7c214f84fbe870fe860567afc34056d9b1375c519a1c8e165b644b2'),
}
NAMES = {17:'theGame', 62:'trace', 79:'alive', 107:'FightingGameMain',
         121:'p1Character', 110:'p2Character', 873:'p1ControlType',
         810:'p2ControlType', 1198:'statuefied'}
MARKER = 4639
STATUE = bytes.fromhex('d0 66 9b 0d')  # this.ourStatue
SPRITE = bytes.fromhex('2c d9 22 66 c5 01')  # ["statue"]
WAGGLE = bytes.fromhex('2c e2 24 66 c5 01')  # ["waggle"]
HIDE = bytes.fromhex('27 61 fd 23')  # .visible = false
DEATH_TRACE = bytes.fromhex('5d 3e 2c 80 16 4f 3e 01')  # trace("dead 272")


def branch(op, delta):
    return bytes([op]) + delta.to_bytes(3, 'little', signed=True)


def event(method):
    # CharacterFinal uses this.theGame, FightingGameMain uses this.
    character_method = method in ('free', 'update')
    game = bytes.fromhex('d0 66 11') if character_method else b'\xd0'
    who = b'\xd0' if character_method else b'\xd1'
    state = {'gold':1, 'stone':2}.get(method, 0)
    result = bytearray()
    for character, control in [(121, 873), (110, 810)]:
        player = game + b'\x66' + num(character)
        # findpropstrict trace; pushstring; getlex FightingGameMain;
        # getproperty pNControlType; pushbyte state; callpropvoid trace,3.
        # Peak stack is four, within each original method's declared limit.
        code = (b'\x5d\x3e\x2c' + num(MARKER) + b'\x60\x6b\x66' +
                num(control) + bytes([0x24, state, 0x4f, 62, 3]))
        if method == 'stop':
            # On quit or stage completion clear only a still-trapped player.
            # A solo game has no p2Character.
            for test in (player+b'\x66\x4f', player+b'\x66\xae\x09', player):
                code = test + branch(0x12, len(code)) + code
        else:
            # Never signal when an enemy turns into a statue.
            code = player + who + branch(0x1a, len(code)) + code  # ifstrictne
        result.extend(code)
    return bytes(result)


def patch(data, method):
    prefix, size, digest = METHODS[method]
    header = bytes.fromhex(prefix)
    needle = header + num(size)
    if data.count(needle) != 1:
        raise ValueError('Unknown or already patched method: ' + method)
    pos = data.index(needle)
    start = pos + len(needle)
    end = start + size
    body = data[start:end]
    if sha256(body).hexdigest() != digest or data[end-1:end+2] != b'\x47\0\0':
        raise ValueError('Unexpected method code or handlers: ' + method)
    if method == 'update':
        # This block runs once when statue health crosses zero. The original
        # art can already have removed the child clip at this point. Guard
        # each lookup so hiding the wiggle prompt cannot abort the death.
        # Rejoin the pre-existing branch target at 0xb7. Ruffle requires
        # a valid label or an already reachable instruction for back edges.
        at, resume = 0x9b, 0xb7
        if body[at:resume] != STATUE + SPRITE + WAGGLE + HIDE + DEATH_TRACE:
            raise ValueError('Expected the original statue death prompt')
        hide = HIDE + branch(0x10, 1) + b'\x29'  # skip pop on success
        for lookup in (WAGGLE, SPRITE, STATUE):
            hide = lookup + b'\x2a' + branch(0x12, len(hide)-1) + hide
        jump = branch(0x10, size-at-4).ljust(resume-at, b'\x02')
        body = body[:at]+jump+body[resume:]+event(method)+hide+DEATH_TRACE
        body += branch(0x10, resume-len(body)-4)
    else:
        # Extend the existing returnvoid. All jumps to it remain valid.
        body = body[:-1] + event(method) + b'\x47'
    return data[:pos]+header+num(len(body))+body+data[end:]


def build(movie):
    blocks = list(scripts(movie))
    if len(blocks) != 2 or not blocks[1][1].startswith(b'\x01\0\0\0BladeChi'):
        raise ValueError('Expected the localized offline SWF')
    offset, block = blocks[0]
    if not block.startswith(b'\x01\0\0\0\0') or movie[offset-6:offset-4] != b'\xbf\x14':
        raise ValueError('Expected an extended-length DoABC tag')
    data = block[5:]
    abc = ABC(data)
    if abc.words[MARKER] != 'unstatuefyness' or any(abc.names[i] != n for i,n in NAMES.items()):
        raise ValueError('Unexpected ABC names')
    for method in METHODS:
        data = patch(data, method)
    ABC(data)  # Check every method boundary in the resulting movie.
    block2 = block[:5]+data
    size = len(movie)+len(block2)-len(block)
    return (movie[:4]+size.to_bytes(4,'little')+movie[8:offset-4]+
            len(block2).to_bytes(4,'little')+block2+movie[offset+len(block):])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    args.output.write_bytes(build(args.source.read_bytes()))
    print('Blade: enabled seat-specific gold and stone transition traces.')
