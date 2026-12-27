"""Check the geometric rim detector against an intact and obstructed moving pail."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw

spec=spec_from_file_location("rim",Path(__file__).with_name("sand-rim.py"))
rim=module_from_spec(spec)
spec.loader.exec_module(rim)
with TemporaryDirectory() as temp:
    for w,h in [(540,1200),(720,1280)]:
        board=rim.Board((w,h))
        k=board.k
        def sample(name,x,top,bottom,stripe=False):
            im=Image.new('RGB',(w,h),(90,100,120))
            d=ImageDraw.Draw(im)
            d.rectangle((x-35*k,h/2+top*k,x+35*k,h/2+bottom*k),fill=(165,158,205))
            if stripe:
                y=round(h/2-40*k)
                d.line((x-30*k,y,x+30*k,y),fill=(255,242,206))
            dest=Path(temp)/name
            im.save(dest)
            return dest
        falling=sample('fall.png',w//2,-14,79)
        left=sample('left.png',w//2-30,-64,29)
        right=sample('right.png',w//2+30,-64,29)
        stripe=sample('stripe.png',w//2+15,-64,29,True)
        ok,note=board.moving_rim([falling,left,right])
        assert ok and "frames=2 " in note,note
        assert not board.moving_rim([falling])[0]
        assert not board.moving_rim([left,left])[0]
        assert not board.moving_rim([falling,left,right,stripe])[0]
print("PASS airborne separation, motion required, one-pixel occlusion detected")
