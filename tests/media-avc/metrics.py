"""Align pre-compression frame marks and visible presentation samples."""
from collections import Counter
import math
import statistics


def distribution(samples):
    x=sorted(samples)
    assert x and all(math.isfinite(t) and t>=0 for t in x), 'invalid or empty timing distribution'
    return [round(statistics.median(x),1),round(x[math.ceil(.95*len(x))-1],1),round(max(x),1)]


def analyze(feed, display, me, width, height):
    tx = {r['seq']:r for r in feed['tx']}
    assert len(tx)==len(feed['tx'])>30, 'missing or repeated sequence numbers'
    assert len(set(r['epoch'] for r in tx.values()))==1,'unexpected AVC restart'
    assert all(5+31<=r['size']<=270*1024+31 for r in tx.values())
    begin, end = me['origin']+me['start'], me['origin']+me['end']
    seconds=(end-begin)/1000
    entries=display['read']
    assert len(entries)>=20,'no guest canvas presentation'
    assert all(b['seq'] > a['seq'] for a,b in zip(entries,entries[1:])), 'repeated or reordered display sequence'
    assert all(tx[r['seq']]['index']==r['index'] for r in entries), 'optical marker mismatch'
    assert display['bad'] <= .005*display['scans'],'unreadable optical markers'
    seen=[r for r in entries if begin<=r['at']<=end]
    drawn=[r for r in display['draw'] if begin<=r['at']<=end]
    output=[r for r in tx.values() if begin<=r['at']<=end]
    receipts=[r for r in feed['reports'] if begin<=r['at']<=end]
    assert len(seen)>20 and len(receipts)>1,'too few guest frames or playout receipts'
    times=[begin]+[r['at'] for r in seen]+[end]
    return {
        'width':width,'height':height,
        'sourceFps':round(len(output)/seconds,2),'canvasDrawFps':round(len(drawn)/seconds,2),
        'visibleFps':round(len(seen)/seconds,2),
        'visibleGap':distribution([b-a for a,b in zip(times,times[1:])]),
        'sourceToRead':distribution([r['at']-tx[r['seq']]['at'] for r in seen]),
        'socketToRead':distribution([r['at']-tx[r['seq']]['send'] for r in seen]),
        'rasterProbeCost':distribution([r['readMs'] for r in seen]),
        'captureToAck':distribution([r['at']-tx[r['seq']]['at'] for r in receipts]),
        'opticallyConfirmed':len(seen),'badLabels':display['bad'],
        'requestedHz':dict(Counter(r['rate'] for r in output)),
        'cuts':dict(Counter(r['cut'] for r in output)),
        'keyRequests':sum(begin<=t<=end for t in feed['requests']),
        'kbps':round(sum(r['size'] for r in output)*8/(end-begin),1)
    }
