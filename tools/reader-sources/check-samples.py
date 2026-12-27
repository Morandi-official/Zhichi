"""Check the human-readable audit from metrics, without making network requests."""
from pathlib import Path
import json,csv,urllib.parse,hashlib,collections
here=Path(__file__).resolve().parent
root=here.parents[1]
rules=json.loads((here/'legado-286.json').read_bytes())
index=json.loads((root/'web/reader-verified.js').read_text(encoding='utf-8')[15:])
assert rules==json.loads((root/'web/reader-catalog.js').read_text(encoding='utf-8')[15:])
assert hashlib.sha256(json.dumps(rules,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()==index['catalogSha256']
assert len(rules)==286
counts=collections.Counter()
passed=[]
attempts=collections.defaultdict(list)
for line in (here/'source-samples.jsonl').read_text(encoding='utf-8').splitlines():
    sample=json.loads(line)
    assert 1<=sample['id']<=len(rules) and sample['requests']>0
    assert sample['round'] not in [r['round']for r in attempts[sample['id']]]
    attempts[sample['id']].append(sample)
with (here/'source-checks.csv').open(encoding='utf-8-sig',newline='') as f:
    rows=list(csv.reader(f))[1:]
assert len(rows)==len(rules)==len(attempts)
for i,(rule,summary) in enumerate(zip(rules,rows),1):
    entries=attempts[i]
    assert entries and entries[0]['round']=='md'
    assert int(summary[0])==i and summary[2]==urllib.parse.urlsplit(rule['bookSourceUrl']).hostname
    valid=[r for r in entries if r['result']=='readable']
    assert all(r['step']=='body' and r['status']==200 and r['hits']>=1 and r['chapters']>=2
               and r['characters']>=180 for r in valid)
    assert tuple(map(int,summary[5:8]))==(len(valid),len(entries),sum(x['requests'] for x in entries))
    kept=len(valid)>=2
    assert (summary[3]=='是')==kept
    if kept: passed.append(i)
    counts[summary[4]]+=1
assert index['passed']==passed
print('PASS audited records',len(rows),'verified',len(passed),'withheld',len(rows)-len(passed))
print(counts)
