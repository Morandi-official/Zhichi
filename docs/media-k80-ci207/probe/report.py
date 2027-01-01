"""Rebuild the device handoff from local aggregate data only."""
from pathlib import Path
import json,math,statistics,collections,re
ROOT=Path(__file__).resolve().parent.parent
RUNS=ROOT/'runs'
def read(path):
    if not path.exists():return []
    return [json.loads(line) for line in path.read_text('utf-8').splitlines() if line.strip()]
def dec(n):
    if n==None:return '未测'
    if type(n)==str:return n
    return f'{n:.2f}'.rstrip('0').rstrip('.')
def med(values):
    a=[v for v in values if isinstance(v,(int,float)) and math.isfinite(v)]
    return statistics.median(a) if a else None
def first(q,kind):
    return next((r for r in q if r['event']==kind),{})
def values(q,k):return [r[k] for r in q if k in r]
def rate(row):
    return 1000*row['n']/row['ms'] if row and row.get('ms') else None
def counter(q,field):
    v=[x for x in q if field in x]
    if len(v)<2:return None
    t=v[-1]['t']-v[0]['t'];delta=v[-1][field]-v[0][field]
    if t<=0 or delta<0:return None
    return delta*1000/t
def delta(q,field):
    v=values(q,field)
    return v[-1]-v[0] if len(v)>1 and v[-1]>=v[0] else None
def quotient(q,field,denom):
    f,d=delta(q,field),delta(q,denom)
    if f==None or not d:return None
    return f/d/1000
def timeq(r):
    return {k:r.get(k+'us')/1000 for k in ['p50','p95','p99','max'] if k+'us' in r}|{t:r.get(t,0) for t in ['gt200','gt400']}
def codec_size(rows):
    return '、'.join(sorted(set(f"{r['frameWidth']}×{r['frameHeight']}" for r in rows if r.get('frameWidth') and r.get('frameHeight')))) or '未测'
def native_item(path):
    rows=read(path)
    if not rows or rows[0].get('event')!='start' or 'build' not in rows[0].get('state',{}):return
    o=rows[0];o['file']=path.stem
    o['build']=o['state']['build']
    o['test']=first(rows,'TEST')
    o['ok']=first(rows,'finished').get('ok')==True
    o['cam']=first(rows,'CAM') or first(rows,'HIGH')
    o['g']={r['stage']:r for r in rows if r['event']=='G'}
    o['l']={r['stage']:r for r in rows if r['event']=='L'}
    o['events']=[r for r in rows if r['event'] in ('HITCH','EVENT','FAIL','runnerError','timeout','observerInterrupted','frameCoverageGap')]
    o['panel']=sorted(set(r['hz'] for r in rows if r['event']=='PANEL' and 't' in r))
    o['mark']=first(rows,'MARK')
    o['begin']=first(rows,'BEGIN')
    o['end']=first(rows,'END')
    o['tests']=[r for r in rows if r['event']=='S']
    o['browse']=first(rows,'BROWSE')
    o['codecs']=sorted(set(k.get('impl','unknown') for k in rows if k['event'] in ('CODEC','BENC','BDEC','TX','RX'))-{'unknown'})
    o['sys']=[o['system']]+[r['state'] for r in rows if r['event']=='system']+[first(rows,'finished').get('system',{})]
    o['components']=sorted({name for s in o['sys'] for name in s.get('codec',[])})
    for k in ['TX','RX','SRC']:o[k]=sorted((r for r in rows if r['event']==k),key=lambda r:r['idx'])
    o['af']=first(rows,'appWindows')
    o['changes']=[r for r in rows if r['event']=='CODEC' and r['enc']]
    o['ready']=first(rows,'READY')
    o['caps']=[r for r in rows if r['event']=='LIMIT']
    o['cold']={r['stage']:r for r in rows if r['event']=='COLD'}
    o['hint']=first(rows,'SEED')
    o['budget']=[r for r in rows if r['event']=='BUDGET']
    o['pilot']=path.stem.startswith(('call-pilot','pilot-','smoke-'))
    o['sf']=[r for r in rows if r['event']=='surfaceFlinger']
    o['fps']={k:rate(v) for k,v in o['g'].items()}
    o['label']=f"{o['build']} {o['mode']} {o['size']}p{o['rate']}"
    if o['mode'] not in ('camera','high'):o['label']+=' '+('发起' if o['host'] else '应答')
    if o['profile']=='plain':o['label']+=' 原厂工厂'
    if o['stamp']:o['label']+=' 帧标'
    if o.get('light'):o['label']+=' 无系统轮询'
    elif o['mode'] not in ('camera','high'):
        if o.get('mem','original')=='original':o['label']+=' 常规内存采样'
        if o.get('mem')=='none':o['label']+=' 无内存采样'
        if o.get('noSF'):o['label']+=' 无窗口轮询'
        if o.get('noMedia'):o['label']+=' 无媒体轮询'
    if o.get('refresh'):o['label']+=f" 请求屏{o['refresh']}"
    if o.get('load'):o['label']+=f" 负载{o['load']}"
    if o.get('seed'):o['label']+=f" 初值{o['seed']}"
    if o.get('path'):o['label']+=' '+o['path']
    if not o.get('preview',1):o['label']+=' 关闭预览'
    if o['mode']=='soak':o['label']+=f" {o['seconds']}秒"
    return o
def tail_counter(o,key,after=10000):
    ss=o['tests']
    i=next((j for j,v in enumerate(ss) if v['t']>=after and key in v),None)
    if i is None or len(ss)-i<5:return
    d=ss[-1]['t']-ss[i]['t']
    if d>0:return sum(x[key] for x in ss[i+1:])*1000/d
