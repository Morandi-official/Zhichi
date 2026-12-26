"""Read private JSONL locally. Example: python3 -I tools/paired-summary.py --build 129 <dir>/*.jsonl
No network, no raw logs or identifiers in the output. Never count missing metrics as zero.
"""
import argparse
import json
import math
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from statistics import median

CODEC = {1:'H.264',2:'VP8',3:'JPEG',4:'VP9',5:'AV1',6:'HEVC'}
HW = {1:'仅请求硬件',2:'有硬件证据',3:'有软件证据'}
SIDES = {'host':'房主','guest':'客机'}
BT = {1:'BT 浏览 JPEG',2:'BT 浏览 AVC',3:'BT 播放器'}
SOURCE = {1:'在线',2:'缓存',3:'直播'}
ROUTE = {1:'WebRTC',2:'WebSocket'}
ICE = {1:'非中继',2:'TURN'}

def valid(v):
    return type(v) in (int, float) and math.isfinite(v) and v>=0

def samples(rows, field):
    return [r[field] for r in rows if valid(r.get(field))]

def table(rows, code, mapping):
    counts=Counter(mapping.get(r.get(code),'未知') for r in rows)
    return '、'.join(f'{k} {n}' for k,n in counts.most_common())

def report(lines, build):
    groups=defaultdict(list)
    sessions=set()
    total=0
    invalid=0
    for line in lines:
        try:
            item=json.loads(line)
            if item.get('build')!=build:
                continue
            total+=1
            act=item['activity']
            if item['call'] is not True or act not in ('bt','blade'):
                continue
            side=SIDES[item['side']]
            row=item['metrics']
            if not (valid(row.get('span')) and 500<=row['span']<=15000 and all(valid(v) for v in row.values())):
                raise ValueError()
            stamp=datetime.fromtimestamp(item['at'],timezone.utc).date()
            mode=BT.get(row.get('bMode'),'BT 未区分') if act=='bt' else '双刃战士'
            if act=='bt' and row.get('bMode')==3:
                mode+=' · '+SOURCE.get(row.get('bSource'),'来源未知')
            route=ROUTE.get(row.get('cPath'),'通话路径未报')
            if row.get('cPath')==1:
                route+=' '+ICE.get(row.get('cIce'),'路径未知')
            sessions.add(item['pair'])
            groups[stamp,mode,side,route].append(row)
        except (ValueError,KeyError,TypeError,AttributeError,OverflowError,OSError):
            invalid+=1
    output=[f'ci.{build} 共 {total} 条，两人通话同时使用 BT 或双刃战士 {sum(map(len,groups.values()))} 条，涉及 {len(sessions)} 个匿名配对。无效行 {invalid} 条。']
    if not groups:
        return output+['没有匹配样本。帧率、画质、时延和硬件调用均无法判定。']
    output+=['按 UTC 日期、场景、角色和通话路径分组。FPS 为各窗口中位数及低 10% 分位，延迟为窗口中位数及高 95% 分位。','带 P95 后缀的是每窗口内部 P95，下列出中位数及最差值，不能推算全程逐帧 P95。每项 n 为可用窗口数。']
    for key,rows in sorted(groups.items()):
        output.append('\n'+' · '.join(map(str,key))+f' · {len(rows)} 窗口')
        for prefix,name in [('cCam','摄像头设置'),('cTx','通话编码'),('cRx','通话解码'),('b','BT'),('g','游戏')]:
            wh=Counter((r[prefix+'W'],r[prefix+'H']) for r in rows if prefix+'W' in r and prefix+'H' in r)
            if not wh and not any(prefix+'Hw' in r or prefix+'Codec' in r for r in rows):
                continue
            label='、'.join(f'{w}×{h} {n}' for (w,h),n in wh.most_common(3))
            output.append(f'{name} 常见分辨率及窗口数 {label or "未知"}')
            if prefix!='cCam':
                output.append('  '+table(rows,prefix+'Codec',CODEC)+' ｜ '+table(rows,prefix+'Hw',HW))
        for col in ('cCap60 cWantFps cCamFps cTxFps cRxFps cViewFps bSrcFps bFps bMotionFps gTxFps gRxFps gDrawFps '
                    'cTxKbps cRxKbps bKbps gKbps cTxMs cRxMs cRtt rtt cJitter cJbuf cGlass cGlass95 cViewP95 '
                    'bAck bAckP95 bBridge bDraw bDrift bDriftP95 gEncodeMs gDecodeMs gGapMs gAckMs gInputMs gInputP95').split():
            vs=sorted(samples(rows,col))
            if not vs:
                continue
            tail=vs[-1] if col.endswith(('P95','Glass95')) else vs[math.ceil(len(vs)*(.1 if col.endswith('Fps') else .95))-1]
            output.append(f'  {col}  {median(vs):.1f} / {tail:.1f}  n={len(vs)}')
        for col in 'gInputN bSkipN bDropN bRunMs bBufferMs bStall pressure cHot cLoad'.split():
            vs=samples(rows,col)
            if vs:
                output.append(f'  {col} 合计 {sum(vs):g}  n={len(vs)}')
    return output

def stream(files):
    for f in files:
        with f.open(encoding='utf8',errors='replace') as src:
            yield from src

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--build',type=int,required=True)
    cli.add_argument('files',type=Path,nargs='+')
    args=cli.parse_args()
    print(*report(stream(args.files),args.build),sep='\n')
