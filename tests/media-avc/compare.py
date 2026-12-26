"""Summarize one browser measurement by transport phase, without logging payloads."""
from pathlib import Path
from statistics import median
import argparse
import json
import math
import sys

sys.path.insert(0,str(Path(__file__).resolve().parent))
from metrics import distribution


def phases(d):
    media=d['screen']
    host,guest=media['host'],media['guest']
    obs=d['stages']['bt'][1]
    start=obs['origin']+obs['start']
    end=obs['origin']+obs['end']
    traffic={0:d['settings']['mbps']}
    traffic.update({int(k):v for k,v in d['settings']['shift'].items()})
    tx={r['seq']:r for r in host['tx']}
    keys=sorted(traffic)
    for i,t in enumerate(keys):
        lo=start+1000*t
        hi=start+1000*keys[i+1] if i+1<len(keys) else end
        if hi<=lo:
            continue
        def window(rows):
            return [r for r in rows if lo<=r['at']<hi]
        produced=window(host['tx'])
        drawn=window(guest['draw'])
        seen=window(guest['read'])
        reports=window(host['reports'])
        span=(hi-lo)/1000
        times=[lo]+[r['at'] for r in seen]+[hi]
        delays=[r['at']-tx[r['seq']]['at'] for r in seen]
        acks=[r['at']-tx[r['seq']]['at'] for r in reports]
        yield {'start': t,'end':round((hi-start)/1000,2),'mbps':traffic[t],
               'txKbps':round(sum(r['size'] for r in produced)*8/(hi-lo)),
               'sourceFps':round(len(produced)/span,2),'drawFps':round(len(drawn)/span,2),
               'visibleFps':round(len(seen)/span,2),
               'screenMs':distribution(delays) if delays else None,
               'ackMs':distribution(acks) if acks else None,
               'maxGap':round(max(b-a for a,b in zip(times,times[1:])),1),
               'over200':sum(1 for d in delays if d>200)}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('reports',type=Path,nargs='+')
    args=p.parse_args()
    for f in args.reports:
        report=json.loads(f.read_text())
        rows=list(phases(report))
        print(f.name)
        for row in rows:
            print(json.dumps(row))
