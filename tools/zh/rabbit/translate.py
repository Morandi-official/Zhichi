"""Localize the supplied Rabbit Crossing SWF for private offline playback.

Run with Python 3, fontTools and the Noto CJK fonts (Debian fonts-noto-cjk).
Only vector lettering and scene notifications are generated. No original
artwork, audio, executable, player or font file is checked in.
"""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from struct import pack, unpack_from
import zlib

from fontTools.pens.basePen import BasePen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.ttLib import TTFont


ORIGINAL = 'b888758d0828528051425d6eda6eb7e8c74f86475bd7fdced31add8c28f745a6'
FONT_DIR = Path('/usr/share/fonts/opentype/noto')
SCENES = {16:'menu', 23:'ins', 29:'start', 30:'end'}
# Original symbol IDs, local centers and type sizes, all in stage pixels.
# The animated text, glows, shadows and button states stay in their parent
# clips. Counters (score, eggs and bonus points) retain the original fonts.
LABELS = {
    10: ('正在加载，请稍候', 100.55, 8.45, 15),
    46: ('生命 +1', 72, 11.55, 17),
    49: ('三倍得分', 72, 15.55, 17),
    187: ('开始游戏', 63.15, 9.0, 17),
    206: ('立即开玩', 63.15, 9.0, 17),
    216: ('滑动画面或下方滑条，移动木板', 32.2, 7, 16),
    219: ('按住「定板」，固定第二根木板', 32.2, 6, 16),
    221: ('定板时间', 39.5, 8, 15),
    222: ('生命', 7, 8, 15),
    223: ('奖励彩蛋', 33, 8, 15),
    274: ('再玩一次', 63.15, 9.0, 17),
    277: ('收集彩蛋', 64.85, 8, 15),
    278: ('最终得分', 63.15, 8, 15),
}
# Each Scriptina heading is composed of separate Latin letters, some shared
# with other headings. Replace the lettering as a group, within its clip.
HEADINGS = {183:(174,'兔子过河',55), 205:(197,'玩法说明',49), 273:(268,'游戏结束',46)}
LETTERS = set(range(174,183)) | set(range(197,205)) | set(range(268,273))


def u16(b, i=0):
    return unpack_from('<H',b,i)[0]


def records(data):
    pos, frame = 0, 1
    while pos < len(data):
        start = pos
        kind, size = divmod(u16(data,pos),64)
        pos += 2
        if size == 63:
            size = unpack_from('<I',data,pos)[0]
            pos += 4
        end = pos + size
        if end > len(data):
            raise ValueError('Truncated Flash record')
        yield frame, kind, data[pos:end], data[start:end]
        pos = end
        frame += kind == 1


def tag(kind, data):
    return pack('<HI',kind*64+63,len(data))+data


def trace(frame):
    # AVM1 Push(string), Trace. Net stack effect zero. Append immediately
    # before ActionEnd so original branch targets and action lengths survive.
    value = f'\0rabbit:{frame}\0'.encode('ascii')
    return b'\x96'+pack('<H',len(value))+value+b'\x26'


def signed_width(*values):
    return max((v if v >= 0 else ~v).bit_length() for v in values)+1


class Bits:
    def __init__(self):
        self.data = []

    def put(self, value, width):
        if not -(1<<(width-1)) <= value < 1<<width:
            raise ValueError('Shape value out of range')
        self.data.append(format(value & ((1<<width)-1),f'0{width}b'))

    def finish(self):
        bits = ''.join(self.data)
        bits += '0' * (-len(bits)%8)
        return int(bits,2).to_bytes(len(bits)//8,'big')


class Outlines(BasePen):
    """Write SWF quadratic edges directly, without bitmap scaling or runtime fonts."""
    def __init__(self):
        super().__init__(None)
        self.edges = Bits()
        self.points = []

    def point(self, xy):
        p = tuple(round(v*20) for v in xy)
        self.points.append(p)
        return p

    def _moveTo(self, xy):
        self.pos = self.first = self.point(xy)
        n = signed_width(*self.pos)
        self.edges.put(3,6)  # Move + FillStyle0
        self.edges.put(n,5)
        for v in self.pos:
            self.edges.put(v,n)
        self.edges.put(1,1)

    def segment(self, end, control=None):
        x,y = self.pos
        if control is None:
            if self.pos == end:
                return
            delta = (end[0]-x,end[1]-y)
        else:
            u,v = control
            delta = (u-x,v-y,end[0]-u,end[1]-v)
        n = max(2,signed_width(*delta))
        self.edges.put(3 if control is None else 2,2)
        self.edges.put(n-2,4)
        if control is None:
            self.edges.put(1,1)
        for v in delta:
            self.edges.put(v,n)
        self.pos = end

    def _lineTo(self, xy):
        self.segment(self.point(xy))

    def _qCurveToOne(self, a, b):
        self.segment(self.point(b),self.point(a))

    def _closePath(self):
        self.segment(self.first)

    def shape(self, symbol, color):
        x,y = zip(*self.points)
        bounds = (min(x),max(x),min(y),max(y))
        width = signed_width(*bounds)
        rectangle = Bits()
        rectangle.put(width,5)
        for v in bounds:
            rectangle.put(v,width)
        self.edges.put(0,6)
        styles = b'\x01\x00'+bytes.fromhex(color)+b'\xff\x00\x10'
        return tag(32,pack('<H',symbol)+rectangle.finish()+styles+self.edges.finish())


def lettering(font, symbol, label, cx, cy, size, title=False):
    from fontTools.pens.transformPen import TransformPen
    pen = Outlines()
    cmap, glyphs = font.getBestCmap(), font.getGlyphSet()
    scale = size/font['head'].unitsPerEm
    run = [glyphs[cmap[ord(ch)]] for ch in label]
    spacing = size*(.105 if title else .045)
    width = sum(g.width*scale for g in run)+(len(run)-1)*spacing
    x = cx-width/2
    for g in run:
        # The source heading has a gentle rightward slant. Preserve that
        # rhythm, but keep smaller menu and instruction lettering upright.
        italic = .115 if title else 0
        transform = (scale,0,italic*scale,-scale,x-italic*.38*size,cy+.38*size)
        g.draw(TransformPen(Cu2QuPen(pen,max_err=.075),transform))
        x += g.width*scale+spacing
    if title:
        # Paired tapered curls echo the original scroll ornaments.
        for sign in (-1,1):
            def p(a,b):
                return cx+sign*(width/2+10+a),cy+sign*b
            pen.moveTo(p(0,0))
            pen.qCurveTo(p(4,-7),p(13,-3))
            pen.qCurveTo(p(33,6),p(34,-6))
            pen.qCurveTo(p(34,-13),p(29,-11))
            pen.qCurveTo(p(27,-10),p(30,-9))
            pen.qCurveTo(p(28,-6),p(26,-9))
            pen.qCurveTo(p(25,-13),p(30,-13))
            pen.qCurveTo(p(36,-13),p(35,-5))
            pen.qCurveTo(p(33,8),p(15,0))
            pen.qCurveTo(p(6,-4),p(0,0))
            pen.closePath()
    color = 'd95303' if symbol in (46,49) else 'b77737' if title else '9e5c24'
    return pen.shape(symbol,color)


def title_sprite(payload, letter):
    # Retain the stream header and ShowFrame, replace all letter placements.
    out = bytearray(payload[:4])
    placed = False
    for _,kind,part,raw in records(payload[4:]):
        if kind == 26:
            if part[0] != 6 or u16(part,3) not in LETTERS:
                raise ValueError('Unexpected animated title')
            if not placed:
                out.extend(tag(26,pack('<BHHB',6,1,letter,0)))
                placed = True
        else:
            out.extend(raw)
    return tag(39,bytes(out))


def translate(source, fonts=FONT_DIR):
    if sha256(source).hexdigest() != ORIGINAL:
        raise ValueError('Expected the supplied RabbitCrossing_7968/game.swf')
    body = zlib.decompress(source[8:])
    header = (4*(body[0]>>3)+12)//8+4
    out = bytearray(body[:header])
    heads = {number:(label,size) for number,label,size in HEADINGS.values()}
    translated, cues = set(), set()
    with TTFont(fonts/'NotoSerifCJK-Regular.ttc',fontNumber=2) as serif, \
            TTFont(fonts/'NotoSerifCJK-Bold.ttc',fontNumber=2) as bold:
        for frame,kind,data,raw in records(body[header:]):
            if kind == 11:
                number = u16(data)
                translated.add(number)
                if number in heads:
                    word,size = heads[number]
                    raw = lettering(serif,number,word,0,0,size,title=True)
                elif number in LETTERS:
                    continue
                else:
                    raw = lettering(bold,number,*LABELS[number])
            elif kind == 74 and u16(data) in LETTERS | LABELS.keys():
                # CSM hinting only applies to the previous DefineText records.
                continue
            elif kind == 39 and u16(data) in HEADINGS:
                raw = title_sprite(data,HEADINGS[u16(data)][0])
            elif kind == 12 and frame in SCENES:
                if frame in cues or not data.endswith(b'\0'):
                    raise ValueError('Unexpected scene action')
                cues.add(frame)
                raw = tag(12,data[:-1]+trace(frame)+b'\0')
            out.extend(raw)
    if translated != LETTERS | LABELS.keys() or cues != SCENES.keys():
        raise ValueError('Unexpected scene or text inventory')
    return source[:4]+pack('<I',len(out)+8)+zlib.compress(out,9)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--fonts',type=Path,default=FONT_DIR)
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        parser.error('The output must be separate from the input')
    result = translate(args.source.read_bytes(),args.fonts)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_bytes(result)
    print('Rabbit Crossing: 35 text symbols localized, 4 scene notifications, original 25 fps.')
