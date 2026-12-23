"""Check the supplied Rabbit Crossing movie and its local Chinese build.

python3 tests/rabbit-movie.py lab/rabbit175/orig.swf lab/rabbit175/zh/game.swf
The optional second argument is the movie packaged for the client.
"""
from argparse import ArgumentParser
from pathlib import Path
import re
from struct import pack, unpack_from
import sys
import zlib

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools/zh/rabbit'))
import translate as zh

if not __debug__:
    raise SystemExit('Enable assertions for movie tests')


def parse(data):
    assert data[:4] == b'CWS\x08'
    raw = zlib.decompress(data[8:])
    assert unpack_from('<I',data,4)[0] == len(raw)+8
    width = raw[0]>>3
    size = (4*width+12)//8
    bits = ''.join(f'{b:08b}' for b in raw[:size])
    assert [int(bits[i:i+width],2) for i in range(5,5+4*width,width)] == [0,14400,0,9000]
    assert unpack_from('<HH',raw,size) == (25*256,35)
    records = list(zh.records(raw[size+4:]))
    assert sum(t == 1 for _,t,_,_ in records) == 35
    assert records[-1][1:3] == (0,b'')
    return records


def button_target(payload):
    at = 3+zh.u16(payload,3)
    # Single release action. GotoLabel, Play, ActionEnd.
    assert payload[at:at+5] == b'\0\0\x08\0\x8c'
    size = zh.u16(payload,at+5)
    assert payload[at+7+size-1:] == b'\0\x06\0'
    return payload[at+7:at+7+size-1].decode('ascii')


def verify(source, translated):
    before, after = parse(source), parse(translated)
    assert sum(t == 11 for _,t,_,_ in before) == 35
    assert not any(t in (11,33) for _,t,_,_ in after)
    assert {zh.u16(d) for _,t,d,_ in after if t == 37} == {20,165,166,264,279,280}
    assert {n:d.rstrip(b'\0').decode() for n,t,d,_ in after if t == 43} == {
        10:'pro',16:'menu',23:'ins',29:'start',30:'end'}
    assert {(n,zh.u16(d)):button_target(d) for n,t,d,_ in after if t == 34} == {
        (16,189):'ins',(23,208):'start',(30,276):'start'}
    assert not re.search(rb'https?://|www\.',zlib.decompress(translated[8:]),re.I)
    assert {k for k in zh.LABELS if '定板' in zh.LABELS[k][0]} == {219,221}
    # Retain original instruction timeline, bonus animations, score fields,
    # button states, sound and physics. Only the three title clips are redrawn.
    def unchanged(rows):
        for frame,kind,data,record in rows:
            if kind in (11,74) or (kind == 32 and zh.u16(data) in zh.LETTERS | zh.LABELS.keys()):
                continue
            if kind == 39 and zh.u16(data) in zh.HEADINGS:
                continue
            if kind == 12 and frame in zh.SCENES:
                continue
            yield record
    assert list(unchanged(before)) == list(unchanged(after))
    redrawn = {k for k in zh.LABELS} | {v[0] for v in zh.HEADINGS.values()}
    shapes = {zh.u16(data):data for _,t,data,_ in after if t == 32}
    for k in redrawn:
        assert len(shapes[k]) > 180, k
    for _,kind,data,_ in after:
        if kind == 39 and zh.u16(data) in zh.HEADINGS:
            child = zh.HEADINGS[zh.u16(data)][0]
            places = [p for _,t,p,_ in zh.records(data[4:]) if t == 26]
            assert places == [pack('<BHHB',6,1,child,0)]
    actions = {n:d for n,t,d,_ in after if t == 12}
    for n,t,d,_ in before:
        if t == 12 and n in zh.SCENES:
            msg = b'\0rabbit:'+str(n).encode('ascii')+b'\0'
            cue = b'\x96'+pack('<H',len(msg))+msg+b'\x26'
            assert actions[n] == d[:-1]+cue+b'\0'
    assert all(key+b'\0' in actions[29] for key in
               (b'woodstop',b'woodfollow',b'presstime',b'onMouseDown',b'onMouseUp'))
    assert b'onMouseDown\0' in actions[30] and b'onMouseUp\0' in actions[30]


if __name__ == '__main__':
    ap = ArgumentParser(description=__doc__)
    ap.add_argument('source',type=Path)
    ap.add_argument('movie',type=Path,nargs='?')
    ap.add_argument('--fonts',type=Path,default=zh.FONT_DIR)
    args = ap.parse_args()
    original = args.source.read_bytes()
    localized = zh.translate(original,args.fonts)
    if args.movie:
        assert zlib.decompress(args.movie.read_bytes()[8:]) == zlib.decompress(localized[8:])
        localized = args.movie.read_bytes()
    verify(original,localized)
    print('Rabbit Crossing: vector localization, menu, tutorial, play, restart and score counters passed.')
