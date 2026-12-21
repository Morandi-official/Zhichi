#!/usr/bin/env python3
"""Localize the supplied Papa Louie 2 SWF. Run with INPUT.swf OUTPUT.swf.

Requires Pillow, fonttools and Noto Sans CJK Bold (or PAPA_FONT). Retain
the original display list, event listeners, keycaps, level and save data.
The script never executes the input movie or retrieves remote resources.
"""
from pathlib import Path
from struct import pack, unpack_from
import argparse
import hashlib
import os
import re
import sys
import zlib

from fontTools.ttLib import TTFont
from fontTools.pens.cu2quPen import Cu2QuPen

BASE = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(BASE/'ice'), str(BASE/'blade')]
from build import ui, u16, vu, tags, tag, rect, parse_abc, bitpack, signed, place, bitmap, shape
from font import Glyph
from labels import STATIC, DYNAMIC, FIELDS, INTRO

SOURCE = '8b3ac80fe6dbbaaccb0cfa649453a883f771ca5366680a029d8e551da1aa8490'


def outlines(chars):
    face = TTFont(os.environ.get('PAPA_FONT','/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'),fontNumber=2)
    cmap, drawings = face.getBestCmap(), face.getGlyphSet()
    scale = 20480 / face['head'].unitsPerEm
    result = {}
    for c in sorted(chars):
        glyph = drawings[cmap[ord(c)]]
        pen = Glyph(scale)
        glyph.draw(Cu2QuPen(pen,max_err=1.5))
        result[c] = (pen.shape(), round(glyph.width*scale), pen.bounds())
    face.close()
    return result


def skiprect(d,i):
    return i+(5+4*(d[i]>>3)+7)//8


def extend(d, shapes, chars):
    # Append glyphs without renumbering any original Latin character or
    # kerning pair. Switch to wide offsets when the new outlines need them.
    p = 5+d[4]
    count = u16(d,p)
    p += 2
    assert not d[2]&8 and d[2]&4
    old = unpack_from('<%dH'%(count+1), d, p)
    names = p+old[-1]
    chars0 = list(d[names:names+2*count].decode('utf-16le'))
    add = sorted(chars-set(chars0))
    glyphs = chars0+add
    start = 4*(len(glyphs)+1)
    offsets = [start+i-old[0] for i in old]
    for c in add:
        offsets.append(offsets[-1]+len(shapes[c][0]))
    result = (d[:2]+bytes([d[2]|8])+d[3:p-2]+ui(len(glyphs))
              +pack('<%dI'%len(offsets),*offsets)+d[p+old[0]:names]
              +b''.join(shapes[c][0] for c in add)+''.join(glyphs).encode('utf-16le'))
    if d[2]&128:
        end = names+count*4+6
        q = end
        for _ in range(count):
            q = skiprect(d,q)
        result += (d[names+count*2:end]+b''.join(ui(shapes[c][1]) for c in add)
                   +d[end:q]+b''.join(shapes[c][2] for c in add)+d[q:])
    return result, {ch:i for i,ch in enumerate(glyphs)}, len(add)


def layout(d):
    # Read the original line heights, baseline and colour. Matrix translation
    # is already included in DefineText's bounds, which we retain unchanged.
    p = skiprect(d,2)
    bits = ''.join(f'{v:08b}' for v in d[p:p+48])
    i = 0
    for _ in range(2):
        i += 1
        if bits[i-1]=='1': i+=5+2*int(bits[i:i+5],2)
    i = p+(i+5+2*int(bits[i:i+5],2)+7)//8
    gb,ab = d[i:i+2]
    i+=2
    colour = b'\0\0\0'
    size = y = 0
    rows = {}
    while d[i]:
        f = d[i]
        i+=1
        if f&8: i+=2
        if f&4: colour=d[i:i+3];i+=3
        if f&1: i+=2
        if f&2: y=unpack_from('<h',d,i)[0];i+=2
        if f&8: size=u16(d,i);i+=2
        n=d[i]
        i+=1+(n*(gb+ab)+7)//8
        rows.setdefault(y,(size,colour))
    return rows


def label(d,text,indices,shapes):
    x0,x1,y0,y1=rect(d,2)
    lines=text.split('|')
    rows=layout(d)
    sz,colour=next(iter(rows.values()))
    step=(y1-y0)/len(lines)
    # Key diagrams are independent children of the Help timeline.
    # Their adjacent phrases occupy fixed spans of the same text box.
    result=d[:skiprect(d,2)]+b'\x02\x00\x10\x10'
    for n,line in enumerate(lines):
        for part in line.split('~'):
            a,b=0,1
            if part.startswith('['):
                span,part=part[1:].split(']',1)
                a,b=map(float,span.split(','))
            w=(x1-x0)*(b-a)
            origin=x0+(x1-x0)*a
            measure=[shapes[c][1]/20480 for c in part]
            size=min(sz,round(step*.96),round(w/sum(measure)))
            widths=[round(width*size) for width in measure]
            x=round(origin+(w-sum(widths))/2)
            y=round(y0+(n+.5)*step+size*.38)
            result += b'\x8f'+ui(18)+colour+pack('<hhHB',x,y,size,len(part))
            result += b''.join(pack('>HH',indices[c],adv) for c,adv in zip(part,widths))
    return result+b'\0'


def intro_text():
    # The title image, sponsors, store logos, click targets and original
    # source image are retained. Only add type to the two label regions.
    from PIL import Image, ImageDraw, ImageFont
    layer=Image.new('RGBA',(700,416))
    draw=ImageDraw.Draw(layer)
    face=os.environ.get('PAPA_FONT','/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc')
    draw.rounded_rectangle((244,249,462,286),radius=5,fill='#f8e9d9')
    for y,phrase in [(256,'热带风情的冰爽甜品'),(274,'适用于平板电脑')]:
        draw.text((352,y),phrase,font=ImageFont.truetype(face,14,index=2),anchor='mm',fill='#882599')
    draw.rectangle((82,299,162,313),fill='#4b006e')
    draw.text((123,305),'更多信息',font=ImageFont.truetype(face,12,index=2),anchor='mm',fill='white')
    return bitmap(12100,layer)+shape(12101,12100,layer)


def continue_text(active=False):
    from PIL import Image, ImageDraw, ImageFont
    layer=Image.new('RGBA',(80,17))
    draw=ImageDraw.Draw(layer)
    face=ImageFont.truetype(os.environ.get('PAPA_FONT','/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'),14,index=2)
    if active:
        layer=Image.new('RGBA',(99,19),'#9df32d')
        draw=ImageDraw.Draw(layer)
        draw.text((50,9),'继续',font=face,anchor='mm',fill='#064000')
        return bitmap(12103,layer)+shape(12104,12103,layer,160,100)
    draw.text((40,8),'继续',font=face,anchor='mm',fill='#303030')
    return bitmap(12102,layer)+shape(50,12102,layer,300,-40)


def bitmap_caption(d,sid):
    # Mark the rectangular part of each image which contains the text.
    # A vertical slice of its own empty margin supplies the same gradient.
    from PIL import Image, ImageDraw, ImageFont
    w,h=u16(d,3),u16(d,5)
    alpha=sid not in (3406,3424,3551)
    original=bytearray(zlib.decompress(d[7:]))
    if not alpha:
        original[::4]=bytes([255])*(w*h)
    im=Image.frombytes('RGBA',(w,h),bytes(original),'raw','ARGB')
    def write(x,y,x1,y1,copyx,phrase,size,color):
        if copyx is not None:
            strip=im.crop((copyx,y,copyx+1,y1))
            im.paste(strip.resize((x1-x,y1-y)),(x,y))
        face=ImageFont.truetype(os.environ.get('PAPA_FONT','/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'),size,index=2)
        draw=ImageDraw.Draw(im)
        a,b,c,e=draw.textbbox((0,0),phrase,font=face)
        px,py=(x+x1-a-c)//2,(y+y1-b-e)//2
        draw.text((px,py),phrase,font=face,fill=color)
    if sid==3406:
        write(62,60,131,84,136,'关卡',18,'white')
        write(187,73,254,84,255,'最高分',10,'#fff6bc')
        write(384,288,415,301,382,'技能',10,'#0088ca')
        write(470,288,515,301,468,'武器',10,'#0088ca')
    elif sid==3551:
        write(14,60,81,84,90,'关卡',18,'white')
        write(14,293,79,304,84,'最高分',10,'#fff6bc')
        write(156,288,187,301,223,'技能',10,'#0088ca')
        write(243,288,288,301,223,'武器',10,'#0088ca')
        write(414,288,464,301,412,'初登场',10,'#0088ca')
    elif sid==3424:
        write(15,60,139,89,148,'怪物图鉴',19,'white')
    elif sid in (4866,4868):
        write(9,7,47,20,8,'菜单',12,'#161616')
    elif sid==4907:
        write(10,4,47,17,49,'需要',10,'#dedede')
    elif sid==3101:
        write(49,2,279,21,44,'挑战完成！',16,'white')
    elif sid==2357:
        write(5,3,74,16,4,'查看详情',11,'white')
    elif sid==3574:
        write(4,2,68,16,3,'还差',11,'#109ee7')
    else:
        style={3413:'A',3415:'B',3417:'C',3566:'A',3570:'B',3577:'C'}[sid]
        write(6,3,79,16,5,'造型  '+style,12,'white')
    raw=im.tobytes()
    encoded=bytearray(len(raw))
    for i in range(4):
        encoded[i::4]=raw[(i-1)%4::4]
    if not alpha:
        encoded[::4]=bytes(w*h)
    return d[:7]+zlib.compress(encoded)


def slot_button(d,sid):
    # These four captions were baked into raster assets. Keep the original
    # hit regions and alpha edges; set fresh type on the empty button face.
    from PIL import Image, ImageDraw, ImageFont
    w,h=u16(d,3),u16(d,5)
    assert d[2]==5 and (w,h) in ((164,43),(110,11))
    original=zlib.decompress(d[7:])
    bitmap=Image.frombytes('RGBA',(w,h),original,'raw','ARGB')
    if w==164:
        caption='新游戏' if sid<1143 else '选择'
        strip=bitmap.crop((14,10,15,33))
        bitmap.paste(strip.resize((134,23)),(15,10))
        color='white'
        size=18
    else:
        caption='备份进度' if sid<1154 else '载入备份'
        bitmap=Image.new('RGBA',(w,h))
        color='#222ddd' if sid in (1149,1154) else '#da5700'
        size=10
    face=ImageFont.truetype(os.environ.get('PAPA_FONT','/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'),size,index=2)
    draw=ImageDraw.Draw(bitmap)
    bbox=draw.textbbox((0,0),caption,font=face)
    x,y=(w-bbox[0]-bbox[2])//2,(h-bbox[1]-bbox[3])//2
    if w==164:
        draw.text((x,y+1),caption,font=face,fill='#367310')
    draw.text((x,y),caption,font=face,fill=color)
    raw=(bitmap.convert('RGBa') if w==110 else bitmap).tobytes()
    encoded=bytearray(len(raw))
    for i in range(4):
        encoded[i::4]=raw[(i-1)%4::4]
    return d[:7]+zlib.compress(encoded)


def comic(d,column,idx,shapes):
    # Captions live in the original panel timeline, on the black strip
    # above each illustration. They follow seeking, pauses and frame skips.
    definitions=bytearray()
    movie=bytearray(d[:4])
    frame=0
    for k,v in tags(d,4):
        if k==1:
            caption=INTRO[frame][column]
            cid=12000+frame*3+column
            size=min(340,4100//len(caption))
            x=(4400-len(caption)*size)//2
            text=ui(cid)+bitpack(signed(0,4400,-1160,-660))+bytes([2,0,16,16,143])
            text+=ui(18)+bytes.fromhex('fff1c6')+pack('<hhHB',x,-790,size,len(caption))
            text+=b''.join(pack('>HH',idx[c],size) for c in caption)+bytes(1)
            definitions+=tag(11,text)
            if frame:movie+=tag(28,ui(2))
            movie+=place(cid,2)
            frame+=1
        movie+=tag(k,v)
    assert frame==len(INTRO)
    return definitions,bytes(movie)


def build(data):
    if hashlib.sha256(data).hexdigest()!=SOURCE:
        raise ValueError('Expected the supplied papa_louie_2.swf')
    raw=zlib.decompress(data[8:])
    header=raw[:skiprect(raw,0)+4]
    dynamic=set(''.join(DYNAMIC.values())+''.join(new for _,new in FIELDS.values()))
    dynamic={c for c in dynamic if ord(c)>=0x3000}
    chars=dynamic|set(''.join(re.sub(r'\[[^]]+\]|[|~]','',s) for s in STATIC.values()))
    chars.update(c for page in INTRO for caption in page for c in caption)
    shapes=outlines(chars)
    extra={}
    edited=set()
    out=bytearray(header)
    for k,d in tags(raw,len(header)):
        sid=u16(d)
        if k==75 and sid in (18,100,107,329,774,788,791,1951):
            d,idx,extra[sid]=extend(d,shapes,chars if sid==18 else dynamic)
            if sid==18:indices=idx
        elif k==73 and sid in extra:
            d+=(b'\x02'+bytes(9))*extra[sid]
        elif k==11 and sid in STATIC:
            d=label(d,STATIC[sid],indices,shapes)
            edited.add(sid)
        elif (k==20 and sid in (3406,3424,3551)) or (k==36 and sid in
                (4866,4868,4907,3101,2357,3574,3413,3415,3417,3566,3570,3577)):
            d=bitmap_caption(d,sid)
        elif k==36 and sid in (1138,1140,1143,1145,1149,1151,1154,1156):
            d=slot_button(d,sid)
        elif k==39 and sid==46:
            out+=intro_text()
            d=d[:4]+b''.join(tag(key,val)+(place(12101,3) if key==26 and val[0]&2 and u16(val,3)==29 else b'') for key,val in tags(d,4))
        elif k==39 and sid==55:
            out+=continue_text(True)
            d=d[:4]+b''.join((place(12104,2) if key==1 else b'')+tag(key,val) for key,val in tags(d,4))
        elif k==2 and sid==50:
            out+=continue_text()
            continue
        elif k==39 and sid in (1916,1933,1950):
            definitions,d=comic(d,(sid-1916)//17,indices,shapes)
            out+=definitions
        elif k==37 and sid in FIELDS:
            old,new=FIELDS[sid]
            assert old.encode() in d,sid
            d=d.replace(old.encode(),new.encode())
        elif k==82 and len(d)>100000:
            st,_,p,end=parse_abc(d)
            assert len(st)==9478
            # Only selected display strings change. No method bytecode,
            # field indexes, branch offsets, frame labels or names are rebuilt.
            for i,word in DYNAMIC.items():st[i]=word
            encoded=[s.encode() for s in st[1:]]
            d=d[:p]+b''.join(vu(len(s))+s for s in encoded)+d[end:]
        out+=tag(k,d)
    assert edited==set(STATIC)
    print('Papa Louie 2 Chinese:',len(edited),'labels,',len(DYNAMIC),'phrases,',len(FIELDS),'fields')
    return data[:4]+pack('<I',8+len(out))+zlib.compress(out,6)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    args.output.write_bytes(build(args.input.read_bytes()))
