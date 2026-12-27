"""Build a short synthetic, marked scrolling filmstrip. No filesystem media inputs."""
import argparse
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from PIL import Image, ImageDraw, ImageFont


def frames(width, height, length):
    # Repeating rows of mock movie cards. The barcode in the upper left
    # alternates each frame even across the wraparound point.
    toprow = 48
    strip = Image.new("RGB", (width, height + 12*length), '#1c2030')
    draw = ImageDraw.Draw(strip)
    font = ImageFont.truetype('DejaVuSans.ttf', 17)
    bold = ImageFont.truetype('DejaVuSans-Bold.ttf', 26)
    for row in range(strip.height//220 + 1):
        for col in range(4):
            l, t = 20+col*(width//4), 12+row*220
            r, b = l+width//4-40, t+144
            n = 4*row+col+1
            sky = ['#ffccbb', '#967cdb', '#38afa1', '#e39655', '#4e5f8f']
            hill = ['#325396', '#ffdf8c', '#a65345', '#d9edcd', '#364986']
            draw.rounded_rectangle((l,t,r,b), radius=14, fill=sky[n%5])
            sun = l + ((n*41) % (r-l-80))+32
            draw.ellipse((sun-24,t+22,sun+24,t+70), fill='#fff9de')
            draw.polygon([(l+5,b-12),(l+70,t+30+(n%3)*15),(sun,b-40),
                          (r-60,t+54),(r-5,b-12)],fill=hill[n%5])
            draw.text((l,t+150),f'Episode {n:02d}',fill='#fff',font=bold)
            draw.text((l,t+183),f'Preview  ·  {n:02d}:{n*7%60:02d}',fill='#aab6ce',font=font)
    for i in range(length):
        top = i*12
        im = strip.crop((0,top,width,top+height))
        d = ImageDraw.Draw(im)
        d.rectangle((0,0,width,toprow-1),fill='#192031')
        d.text((290,12),'Library   /   Explore the collection',fill='#e0edff',font=font)
        mark = (i<<8) | (i^0xa7)
        for bit in range(16):
            d.rectangle((16*bit,0,16*bit+15,31),fill='#fff' if mark>>bit&1 else '#000')
        yield im.tobytes()


def encode(width,height,length):
    ffmpeg=shutil.which('ffmpeg')
    if not ffmpeg:
        raise RuntimeError('ffmpeg is required for filmstrip preparation')
    flags=['-hide_banner','-loglevel','error','-filter_threads','1','-threads','1']
    opts=['-f','rawvideo','-pixel_format','rgb24','-video_size',f'{width}x{height}',
          '-framerate','60','-i','pipe:0','-an','-pix_fmt','yuv420p','-c:v','libx264',
          '-threads','1','-tune','zerolatency','-preset','veryfast','-profile:v','baseline',
          '-b:v','2100k','-maxrate','2300k','-bufsize','500k','-x264-params',
          'aud=1:repeat-headers=1:keyint=30:min-keyint=30:scenecut=0:bframes=0',
          '-f','h264','pipe:1']
    with tempfile.TemporaryFile() as out:
        with subprocess.Popen([ffmpeg,*flags,*opts],stdin=subprocess.PIPE,stdout=out) as child:
            try:
                for frame in frames(width,height,length):
                    child.stdin.write(frame)
            finally:
                child.stdin.close()
            assert child.wait(15)==0
        out.seek(0)
        movie=out.read()
    units=[]
    for nalu in re.split(rb'\x00\x00(?:\x00)?\x01',movie):
        if not nalu:
            continue
        if nalu[0]&31==9:
            units.append([])
        units[-1].append(nalu)
    assert len(units)==length
    encoded=[]
    for i,unit in enumerate(units):
        types={n[0]&31 for n in unit}
        assert (i%30==0 and {5,7,8}<=types) or (i%30!=0 and 1 in types)
        body=b''.join(b'\x00\x00\x00\x01'+nal for nal in unit)
        assert 5<len(body)<270*1024
        encoded.append(base64.b64encode(body).decode('ascii'))
    # Check every optical marker in a separate decoder before testing.
    line=subprocess.check_output([ffmpeg,*flags,'-f','h264','-i','pipe:0','-vf','crop=256:2:0:14',
                                 '-fps_mode','passthrough','-pix_fmt','gray','-f','rawvideo','pipe:1'],input=movie)
    assert len(line)==length*512
    for i in range(length):
        bar=sum(int(line[512*i+16*b+8]>128)<<b for b in range(16))
        assert bar>>8==i and (bar&255)==(i^0xa7), (bar,i)
    print('Verified',length,'synthetic frames',width,'x',height,'at',round(len(movie)*480/length/1000),'kbps')
    return {'width':width,'height':height,'gop':30,'frames':encoded,'sha256':hashlib.sha256(movie).hexdigest()}


if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--size',default='1280x720',choices=['1280x720','1808x1280','960x540','640x360'])
    parser.add_argument('--out',required=True,type=Path)
    args=parser.parse_args()
    w,h=map(int,args.size.split('x'))
    data=encode(w,h,120)
    with args.out.open('x') as fp:
        json.dump(data,fp,separators=(',',':'))
