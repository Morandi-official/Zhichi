"""Prepare the supplied Slime Laboratory movie for isolated, offline playback."""
import argparse, re
from functools import lru_cache
from struct import pack, unpack_from
from PIL import Image, ImageFont, ImageDraw
from hashlib import sha256
from pathlib import Path
import zlib

SOURCE = "a96508cb354cc9bef2a7bd8965c7af213dfcb25a26c90206ac7ebb99fc4180c5"
# The web publisher's SDK relies on calling JavaScript in a hosting page.
# Leave the game loop, original assets, hitboxes and level data untouched.
# Each expression below has zero net stack effect. Keep bytecode offsets
# intact so the following LevelState.enterLevelState() always runs.
SDK = "60 69 46 a1 14 00 "
CALLS = (
    ("Main.init", SDK + "d0 4f bc 10 01", 1),
    ("LevelState.enterState",
     "60 d2 18 2c da 17 2c db 17 60 ad 01 66 8a 11 a0 2c dc 17 a0 4f d3 18 02 "
     + SDK + "d0 66 b6 08 61 b6 08 " + SDK + "4f c0 10 00", 1),
    ("gameplayStart", SDK + "4f be 10 00", 3),
    ("gameplayStop", SDK + "4f bf 10 00", 3),
)


# Localize the source text sprites rather than sampling moving screens at
# runtime. All sizes below are the original half-resolution artwork units.
GREEN, INK, LIT = '#76ea2f', '#2a630e', '#2fa927'
TIPS = {
    575: '左右拨动\n摇杆移动', 619: '轻点跳跃\n长按更高', 621: '按住压扁\n钻过窄缝',
    623: '到达格子旗\n即可过关', 625: '吸收黏液变大\n左下角量表\n显示体型',
    627: '体型越大，跳得越高', 629: '轻点压扁\n变回最小',
    631: '可从存档点复活', 633: '满格后助跑\n撞碎墙壁', 635: '小心别掉进酸液',
    637: '避开致命激光', 639: '在酸液淹没前\n快爬到顶部',
    641: '压扁后横移\n推动黏液', 643: '别碰尖刺',
    645: '踏上重力板\n重力就会反转', 647: '滑过旋转圆盘\n别拉得太长！',
    649: '分身同步移动\n一起到达出口',
}
BUTTONS = {
    15:'开始游戏', 17:'开始游戏', 27:'提交', 29:'提交', 32:'返回', 34:'返回',
    709:'确定', 711:'确定', 714:'取消', 716:'取消', 738:'画质', 740:'画质',
    750:'继续', 752:'继续', 758:'结束游戏', 760:'结束游戏', 766:'下一关', 768:'下一关',
    771:'提交分数', 773:'提交分数', 864:'重新挑战', 866:'重新挑战', 869:'更多游戏', 871:'更多游戏',
}
MENU = {42:'返回',44:'返回',54:'开始游戏',56:'开始游戏',59:'玩法说明',61:'玩法说明',64:'制作名单',66:'制作名单'}
HEAD = {39:'输入你的名字',116:'选择关卡',135:'玩法说明',743:'高',745:'中',747:'低'}
ART = set(TIPS)|set(BUTTONS)|set(MENU)|set(HEAD)|{22,70,136,139,707,736,756,764,777,862,875}|set(range(824,853,2))


@lru_cache(None)
def font(size):
    return ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',size,index=2)


def lettering(data):
    k,w,h=unpack_from('<HxHH',data)
    rgba=zlib.decompress(data[7:])
    img=Image.frombytes('RGBA',(w,h),rgba,'raw','ARGB').resize((w*2,h*2),Image.Resampling.NEAREST)
    g=ImageDraw.Draw(img)

    def box(x,y,r,b,color=GREEN):
        g.rectangle((x*2,y*2,r*2-1,b*2-1),fill=color)

    def text(x,y,W,H,label,size,color=INK):
        lines=label.split('\n')
        while True:
            f=font(size)
            bounds=[f.getbbox(t) for t in lines]
            step=max(b-t for l,t,r,b in bounds)+2
            if max(r-l for l,t,r,b in bounds)<=2*W and step*len(lines)-2<=2*H:break
            size-=1
        for i,(t,(l,a,r,b)) in enumerate(zip(lines,bounds)):
            g.text((round(x*2-(l+r)/2),round(y*2+step*(i-(len(lines)-1)/2)-(a+b)/2)),t,font=f,fill=color)

    if k in TIPS or k in HEAD or 824<=k<=852:
        img=Image.new('RGBA',img.size)
        g=ImageDraw.Draw(img)
        if k in TIPS:
            text(w/2,h/2,w,h,TIPS[k],19,GREEN)
        elif k in HEAD:
            text(w/2,h/2,w,h,HEAD[k],18,GREEN if k<700 else INK)
        else:
            text(w/2,h/2,w,h,f'{(k-824)//2+1:02d} / 15',13)
    elif k==70:
        img=Image.new('RGBA',img.size)
        g=ImageDraw.Draw(img)
        for title,y,size,fg,bg in [('史 莱 姆',38,63,'#78df21','#12365b'),('实 验 室',100,60,'#0960b6','#092a54')]:
            f=font(size)
            for dy,stroke,color in [(3,9,bg),(0,6,'#f8fff4'),(0,2,bg),(0,0,fg)]:
                g.text((w,y+dy),title,anchor='mm',font=f,fill=color,stroke_width=stroke,stroke_fill=color)
    elif k in MENU:
        hi=k in (44,56,61,66)
        end=90 if k in (42,44) else 70
        box(4,3,end,h-3)
        text((4+end)/2,h/2,end-5,h-4,MENU[k],24 if h>16 else 18,LIT if hi else INK)
    elif k in BUTTONS:
        bg=img.getpixel((11,9))
        end=69 if k in (750,752,766,768) else w-4
        box(4,0,end,h,bg)
        text((4+end)/2,h/2,end-5,h,BUTTONS[k],17,'#52204b' if k>=864 else '#e2ffac')
    elif k==22:
        for x,t in [(55,'返回'),(198,'提交')]:
            box(x-44,126,x+44,137,INK)
            text(x,131.5,85,11,t,17,GREEN)
    elif k==136:
        for y in (51,119):box(4,y,276,y+(24 if y==51 else 51))
        for i,line in enumerate(['左右移动','长按跳跃更高','按住压扁身体','拉得太长\n身体会爆开','吸收黏液变大\n用量表看体型','踏上格子旗\n完成关卡']):
            text(48+i%3*92,63 if i<3 else 142,86,22 if i<3 else 40,line,20)
    elif k==139:
        # Keep the source studio, date, URL and both authors' names.
        for x,y,r,b,label in [(38,70,210,86,'史莱姆实验室'),(32,88,216,102,'出品  NEUTRONIZED'),
                                (10,114,124,132,'程序与美术'),(145,114,231,129,'音乐')]:
            box(x,y,r,b)
            text((x+r)/2,(y+b)/2,r-x,b-y,label,18)
    elif k==707:
        box(7,14,153,38)
        text(80,26,142,22,'确定要退出本局吗？',21)
        for y,t in [(47,'确定'),(66,'取消')]:
            box(36,y,124,y+11,LIT)
            text(80,y+5.5,84,11,t,17,GREEN)
    elif k in (736,756,764,875):
        title={736:'设置',756:'已暂停',764:'关卡完成',875:'全部通关'}[k]
        height=30 if h>100 else 20
        box(5,4,155,height)
        text(80,(height+4)/2,145,height-4,title,26)
        box(5,h-13,155,h-3)
        text(80,h-8,146,10,'轻点「恢复」继续',16)
        if h>100:
            box(5,37,94,64)
            for i,t in enumerate(['时间奖励','完美过关','总分']):text(61,41.5+i*9,62,9,t,15)
        for y,t in {736:[(37,'画质')],756:[(37,'继续'),(53,'结束游戏')],764:[],875:[(91,'提交分数')]}[k]:
            box(36,y,124,y+11,LIT)
            text(80,y+5.5,84,11,t,17,GREEN)
    elif k==777:
        box(0,0,w,h)
        text(w/2,h/2,w,h,'离线模式',19)
    elif k==862:
        bg='#292c33'
        box(6,5,154,25,bg);text(80,15,140,18,'挑战结束',23,'#ff74bb')
        box(7,28,85,42,bg);text(54,35,58,14,'本局得分',18,'#ffc7ff')
        for i,t in enumerate(['重新挑战','提交分数','更多游戏','结束游戏']):
            y=50+19*i
            box(36,y,124,y+12,'#ff70ff');text(80,y+6,84,12,t,17,'#52204b')
        box(6,125,154,140,bg);text(80,132,140,14,'轻点重新挑战',17,'#ffc7ff')

    # Flash stores premultiplied ARGB.
    r,g,b,a=img.convert('RGBa').split()
    raw=Image.merge('RGBA',(a,r,g,b)).tobytes()
    return pack('<HBHH',k,5,w*2,h*2)+zlib.compress(raw,9)


def translate(body):
    # Raise only the lettering to the original 640x480 output resolution.
    # In DefineShape, map each new pixel to 10 twips instead of 20, preserving
    # every existing clipping path, origin, button state and touch target.
    i=((body[0]>>3)*4+12)//8+4
    out=bytearray(body[:i])
    changed=set()
    fills=set()
    while i<len(body):
        start=i
        header=unpack_from('<H',body,i)[0];i+=2
        tag,n=header>>6,header&63
        if n==63:
            n=unpack_from('<I',body,i)[0];i+=4
        data=body[i:i+n];i+=n
        if tag in (20,36) and unpack_from('<H',data)[0] in ART:
            changed.add(unpack_from('<H',data)[0])
            data=lettering(data)
            out.extend(pack('<HI',tag*64+63,len(data))+data)
        elif tag in (2,22,32,83):
            def scale(m):
                k=int.from_bytes(m[1],'little')
                if k not in ART:return m[0]
                fills.add(k)
                return m[0][:3]+bytes.fromhex('d8 a0 00 02 80 00')
            out.extend(body[start:i-n]+re.sub(rb'\x43(..)\xd9\x40\x00\x05\x00\x00',scale,data,flags=re.S))
        else:
            out.extend(body[start:i])
    if changed!=ART or fills!=ART:
        raise ValueError(f'Missing assets {ART-changed}, fill references {ART-fills}')
    return bytes(out)


def offline(raw):
    if sha256(raw).hexdigest() != SOURCE or raw[:3] != b'CWS':
        raise ValueError("Expected the supplied SlimeLaboratory_sdk.swf")
    body = zlib.decompress(raw[8:])
    for name, code, count in CALLS:
        old = bytes.fromhex(code)
        if body.count(old) != count:
            raise ValueError("Unexpected SDK calls in " + name)
        body = body.replace(old, bytes([2]) * len(old))  # AVM2 nop
    body = translate(body)
    return raw[:4] + pack('<I',len(body)+8) + zlib.compress(body, 9)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_bytes(offline(args.source.read_bytes()))
