"""Localize the supplied 2Play SWF in place in its display list.

python3 tools/zh/box/build.py source.swf result.swf [NotoSansCJK-Bold.ttc]
Requires fontTools. Uses the same OFL typeface and glyph writer as blade/font.py.
"""
import hashlib
import re
import struct
import sys
import zlib
from pathlib import Path
from struct import pack
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'blade'))
from motion import actions
from font import Glyph, TTFont, Cu2QuPen, Bits

SHA='34ff145d96891ddea20278700c8b1fb6fd6273ca0e71b73d8bdf0df183fdbece'
FONT=64902
STATIC={
28:'已暂停',29:'连杀升级表',30:'退出？',31:'退出？',201:'游戏预告',206:'单人生存',209:'双人合作',212:'双人对决',215:'玩法说明',251:'系列作品',259:'返回主菜单',
268:'按键设置',270:'游戏选项',277:'玩家一',299:'玩家二',280:'射击／使用',281:'下一武器',282:'上一武器',283:'向上移动',284:'向下移动',285:'向左移动',286:'向右移动',
300:'选择要更改的按键',301:'使用左侧摇杆移动，右侧按钮射击、切换武器。点暂停可查看升级表。',
304:'关闭',306:'重置',309:'按下新键',310:'按下新键',312:'无效按键',318:'关闭',320:'物体碰撞',321:'开启',325:'控制僵尸、路障和油桶的碰撞。关闭后不计最高分。',
326:'恶魔',327:'关闭后不再生成恶魔，成绩不计入最高分。',328:'友军伤害',329:'关闭后队友仍会受到油桶爆炸伤害，成绩不计入最高分。',
330:'游戏速度',331:'慢速',333:'正常',335:'快速',337:'慢速为半速，正常为原速，快速为两倍速。',338:'对决目标',339:'5 分',341:'10 分',343:'20 分',346:'50 分',
345:'双人对决中，先达到目标击杀数的玩家获胜。',348:'入门',350:'进阶',352:'专家',354:'噩梦',356:'难度',357:'提高难度会增强敌人，并相应调整武器升级进度。',
360:'正在载入战场',364:'重新选关',366:'重试',368:'查看排行',374:'提交成绩',380:'重试',383:'取消',385:'提交失败，请稍后再试',388:'正在提交成绩…',394:'停止',397:'完成',399:'游戏版本无效',403:'查看排行',406:'成绩提交成功',
417:'原站专属关卡',421:'方阵',425:'查看排行',429:'按钮阵',433:'迷宫',437:'角斗场',441:'长廊',445:'夹缝',449:'石柱林',453:'城堡',458:'大方阵',462:'长方阵',466:'碎片地带',470:'林间空地',474:'夹缝二',478:'巨型广场',482:'一线天',486:'四座城堡',490:'长廊群',494:'大决战',
497:'点击地图开始',502:'连续击杀僵尸，解锁十种武器和多项强化！',503:'目标：消灭僵尸',526:'开局可使用全套武器，拾取补给箱补充弹药。',527:'目标：击败对手',534:'再来一局'}
WEAPONS={'Pistol':'手枪','UZI':'微冲','Shotgun':'霰弹','Barrel':'油桶','Grenade':'手雷','Fake Wall':'路障','Claymore':'地雷','Rocket':'火箭','Charge Pack':'炸药','Railgun':'磁轨'}
BOOST={'Fast Fire':'快射','Rapid Fire':'速射','Double Damage':'伤害x2','Double Ammo':'弹药x2','Long Shot':'增距','Wide Shot':'散射','Wider Shot':'广角','Big Bang':'增爆','Bigger Bang':'强爆','Cluster Explode':'集束','Quad Ammo':'弹药x4','Infinate Range':'无限距','Quad Damage':'伤害x4'}
DYNAMIC={
 775:{'ARROW UP':'向上','ARROW DOWN':'向下','ARROW LEFT':'向左','ARROW RIGHT':'向右'},
 825:{' is out of ammo!':'弹药耗尽'},826:{'Pistol':'手枪'},830:{'Shotgun':'霰弹'},831:{'Rocket Launcher':'火箭筒','Rockets':'火箭'},
 832:{'Grenades':'手雷'},833:{'Claymore':'地雷','Mines':'雷'},834:{'Railgun':'磁轨'},835:{'The Devastator':'毁灭者'},836:{'Smart Bomb':'智能弹'},
 837:{'Charge Packs':'炸药包','Charges':'炸药'},838:{'Fake Walls':'路障','Walls':'墙'},839:{'Barrels':'油桶'},
 842:{' selected!':'已装备','Life up!':'回血','Picked up ':'拾取'},
 848:{'PLAYER ':'玩家',' WINS':'胜'},853:{'Player 1':'玩家1','Player 2':'玩家2'},854:{},870:{}
}
for k in (848,870):
    DYNAMIC[k].update({'DRAINED OF BLOOD':'生命耗尽','BLED TO DEATH':'失血过多','LOSER!':'落败','GAME OVER!':'已阵亡','YOUR HEAD WAS RIPPED OFF!':'惨遭袭击','WIMPISH!':'惜败','DEATH!':'阵亡','YOU WERE EATEN!':'被僵尸吞没'})

def u16(b,i=0):
    return struct.unpack_from('<H',b,i)[0]

def rect(b):
    return (4*(b[0]>>3)+12)//8

def bbox(b):
    n=b[0]>>3
    s=''.join(f'{x:08b}' for x in b[:rect(b)])
    return [int(s[i:i+n],2)-int(s[i])*(1<<n) for i in range(5,5+4*n,n)]

def tag(t,b):
    return pack('<HI',t*64+63,len(b))+b

def replace_exact(data, old, new, count=1):
    if data.count(old)!=count:
        raise ValueError('Unexpected Boxhead display data')
    return data.replace(old,new)

def report_controls(rows):
    """Let the input bridge follow the game's own saved bindings on map load.

    CInput uses register parameters, so shorten only the unused parameter
    names to make room for a trace. Preserve the original bodies, action
    offsets, key lookup and saved game data. No calls on the per-frame path.
    """
    for i, (k, typ, payload) in enumerate(rows):
        if typ != 59 or k != 775:
            continue
        prev, kind, data = rows[i-1]
        if kind != 253 or len(data) != 5022:
            raise ValueError('Unexpected 2Play CInput')
        # RegisterKey: trace(tKeyID + "P" + tKeycode). "P" is constant 36.
        data = replace_exact(data,
            bytes.fromhex('8e 1a 00 00 02 00 04 29 00 03')+b'tKeyID\0\x02tKeycode\0\x35\0',
            bytes.fromhex('8e 0e 00 00 02 00 04 29 00 03')+b'i\0\x02c\0\x41\0'+
            bytes.fromhex('96 06 00 04 03 08 24 04 02 21 21 26'))
        # AddAdditionKeyCode only runs for the single-player Space alias.
        data = replace_exact(data,
            bytes.fromhex('8e 1a 00 00 02 00 03 2a 00 01')+b'tKey\0\x02tKeycode_1\0\x0a\0',
            bytes.fromhex('8e 0e 00 00 02 00 03 2a 00 01')+b'k\0\x02c\0\x16\0'+
            bytes.fromhex('96 08 00 00')+b'box:1p\0\x26')
        if len(data) != 5022:
            raise ValueError('CInput action offsets changed')
        rows[i-1] = (prev, kind, data)
        return
    raise ValueError('Missing 2Play CInput')

def brighten_shots(rows):
    """Edit the existing Draw calls and cached muzzle artwork only.

    This particular SWF stores the AVM1 bodies in tag 253 immediately
    before the corresponding DoInitAction. Never relocate their jumps.
    """
    def number(v):
        # ActionPush double: high and low 32-bit words, each little endian.
        d=pack('<d',v)
        return b'\x06'+d[4:]+d[:4]

    def rgb(v):
        return b'\x07'+pack('<I',v)

    # Each projection uses an inner sprite containing one PlaceObject2.
    # Enlarge this layer, not the outer direction/angle transform. The
    # original renderer still caches all eight directions on load.
    projections={675:674,677:676,679:674,680:676,682:674,683:676,685:674,686:676}
    scale=Bits()
    scale.write(1,1)
    scale.write(18,5)
    for _ in range(2):
        scale.write(round(1.10*65536),18)
    scale.write(0,6)  # no skew or translation
    changed=set()
    for i,(k,t,b) in enumerate(rows):
        if t==253 and i+1<len(rows) and rows[i+1][:2] in ((812,59),(823,59)):
            shot=rows[i+1][0]
            n=len(b)
            if shot==812:
                # CThing_Shot_Bullet: visual alpha, colour and stroke width.
                # Its two screen positions remain the actual shot endpoints.
                alpha=bytes.fromhex('96 09 00 04 01 08 18 07')
                b=replace_exact(b,alpha+pack('<I',75),alpha+pack('<I',90))
                push=bytes.fromhex('96 16 00')
                b=replace_exact(b,push+rgb(0xcccccc)+number(.5),
                                  push+rgb(0xf67416)+number(1.50))
            else:
                # CThing_Shot_Railgun: use the same five-byte ActionPush
                # slot for a fractional width. Keep the original violet hue.
                push=bytes.fromhex('0c 96 12 00')
                b=replace_exact(b,number(.75)+push+rgb(0x9966ff)+pack('<BI',7,2),
                                  number(.86)+push+rgb(0xbb94ff)+pack('<Bf',1,2.35))
            if len(b)!=n:
                raise ValueError('AVM1 shot length changed')
            changed.add(shot)
        elif t==2 and k in (674,676):
            # Shared front and top muzzle fills. Keep all outline records.
            b=replace_exact(b,b'\x01\x00\xff\xff\x00',b'\x01\x00\xff\xff\x68')
            changed.add(k)
        elif t==39 and k in projections:
            placement=pack('<BHH',6,1,projections[k])
            b=replace_exact(b,tag(26,placement+b'\x00'),tag(26,placement+scale.build()))
            changed.add(k)
        elif t==39 and k==681:
            # Railgun.MuzzleFlash overrides both fills via CXFORMWITHALPHA.
            # Adjust just its additive red/green terms, preserving alpha.
            b=replace_exact(b,bytes.fromhex('e8000000040099198ff000'),
                              bytes.fromhex('e80000000400bb250ff000'),2)
            changed.add(k)
        else:
            continue
        rows[i]=(k,t,b)
    if changed!={812,823,674,676,681,*projections}:
        raise ValueError('Missing Boxhead shot or muzzle layer')

def edit_pool(k,b):
    """Keep every AS2 action size and branch destination exactly as authored."""
    pairs=DYNAMIC[k]
    if k==854:
        for a,w in WEAPONS.items():
            for label,effect in BOOST.items():
                old=a+'+: '+label
                if b'\0'+old.encode()+b'\0' in b:
                    pairs[old]=w+'+'+effect
            unlock={'Fake Wall':'Fake walls','Charge Pack':'Chargepack'}.get(a,a)
            for old in re.findall(rb'New Weapon: '+unlock.encode()+rb' \(Key \d\)',b):
                pairs[old.decode()]='解锁 '+w
        assert len(pairs)==58,len(pairs)
    for old,new in pairs.items():
        key=b'\0'+old.encode()+b'\0'
        if key not in b:continue
        raw=new.encode()
        n=len(old)-len(raw)
        assert n>=0,(old,new,n)
        b=b.replace(key,b'\0'+raw+b' '*n+b'\0')
    return b

def make_font(path):
    chars=set(''.join(STATIC.values())+''.join(v for row in DYNAMIC.values() for v in row.values()))
    chars.update(chr(i) for i in range(32,127))
    chars=sorted(chars)
    font=TTFont(path,fontNumber=2)
    glyphs,cmap=font.getGlyphSet(),font.getBestCmap()
    offsets=[4*(len(chars)+1)]
    shapes,adv,bounds=[],[],[]
    scale=20480/font['head'].unitsPerEm
    for c in chars:
        glyph=glyphs[cmap[ord(c)]]
        pen=Glyph(scale)
        glyph.draw(Cu2QuPen(pen,max_err=1.5))
        shapes.append(pen.shape())
        offsets.append(offsets[-1]+len(shapes[-1]))
        adv.append(round(glyph.width*scale))
        bounds.append(pen.bounds())
    name=b'Duo Survival SC\x00'
    data=(pack('<HBBB',FONT,0x8c,4,len(name))+name+pack('<H',len(chars))+
          pack('<%dI'%len(offsets),*offsets)+b''.join(shapes)+''.join(chars).encode('utf-16-le')+
          pack('<hhh',17800,2680,0)+pack('<%dh'%len(adv),*adv)+b''.join(bounds)+b'\0\0')
    return tag(75,data),{c:(i,a) for i,(c,a) in enumerate(zip(chars,adv))}

def label(k,b,font):
    # Keep each symbol's registration point, clickable bounds and timeline.
    x0,x1,y0,y1=bbox(b[2:])
    string=STATIC[k]
    if k in (360,385,399,417):
        y1=y0+min(y1-y0,380)
    sz=min((y1-y0)*.94,(x1-x0)*.965/sum(font[c][1]/20480 for c in string))
    if k in (206,209,212,215):
        sz=172
    sz=round(sz)
    left=k in {277,280,281,282,283,284,285,286,299,301,320,325,326,327,328,329,330,337,338,345,356,357}
    entries=Bits()
    width=0
    for c in string:
        idx,advance=font[c]
        dx=round(sz*advance/20480)
        entries.write(idx,10)
        entries.write(dx,14)
        width+=dx
    x=x0 if left else round((x0+x1-width)/2)
    y=round((y0+y1)/2+sz*.376)
    color=0x1a1d23
    if k in (28,29): color=0xffffff
    if k in (30,31,312,502,503,526,527):color=0xcf281d
    if k in (206,209,212,215):color=0x282323
    if k in (30,31):color=0xffe8ab
    if k==309:color=0x138340
    if k in (268,270,304,306,318,321,331,333,335,339,341,343,346,348,350,352,354):color=0xffffff
    return (b[:2+rect(b[2:])]+b'\0\x0a\x0e\x8f'+pack('<H',FONT)+color.to_bytes(3,'big')+b'\xff'+
            pack('<hhHB',x,y,sz,len(string))+entries.build()+b'\0')

def build(source,dest,path='/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'):
    raw=Path(source).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=SHA:
        raise ValueError('Expected original boxhead_2play.swf')
    data=zlib.decompress(raw[8:])
    i=rect(data)+4
    out=[data[:i]]
    rows=[]
    while i<len(data):
        h=u16(data,i)
        p=i+2
        t=h>>6
        n=h&63
        if n==63:
            n=struct.unpack_from('<I',data,p)[0]
            p+=4
        b=data[p:p+n]
        k=u16(b) if len(b)>=2 else 0
        if t==59 and k in DYNAMIC:
            b=edit_pool(k,b)
            assert len(b)==n
        rows.append((k,t,b))
        i=p+n
    # The classes are fully initialized at the final Stop. Keep all the
    # existing AVM1 offsets intact by emitting a separate action block.
    stops=[i for i,(_,t,b) in enumerate(rows) if t==12 and b==b'\x07\0']
    if len(stops)!=1:
        raise ValueError('Missing 2Play final Stop')
    rows.insert(stops[0]+1,(0,12,actions()))
    brighten_shots(rows)
    report_controls(rows)
    font,cmap=make_font(path)
    found=set()
    for k,t,b in rows:
        if t==37 and k==3:
            out.append(font)
        if t in (11,33) and k in STATIC:
            t=33
            b=label(k,b,cmap)
            found.add(k)
        elif t==37 and k in (24,35,42,58,373,536):
            j=4+rect(b[2:])
            assert b[j-2]&1
            b=b[:j]+pack('<H',FONT)+b[j+2:]
            b=b.replace(b'<ENTER NAME>', '输入名字'.encode())
        out.append(tag(t,b))
    if found!=set(STATIC):
        raise ValueError(set(STATIC)-found)
    body=b''.join(out)
    Path(dest).write_bytes(raw[:4]+pack('<I',len(body)+8)+zlib.compress(body,9))
    print('Localized',len(found),'static labels,',len(DYNAMIC[854]),'upgrades and battle messages')

if __name__=='__main__':
    build(*sys.argv[1:])
