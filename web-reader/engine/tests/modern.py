"""Audits of recent web fiction: no saved chapters or login sessions."""
import re,sys, time
from concurrent.futures import ThreadPoolExecutor
import engine
TITLES=('十日终焉','深海余烬','宿命之环','道诡异仙','夜无疆')
def sample(i):
    phase='search'
    key='none'
    try:
        titles=TITLES[:3] if i not in (12,39) else ('十日終焉','深海餘燼','宿命之環')
        for key in titles:
            rows=engine.search(i,key,timeout=10)
            name=next((b for b in rows if re.sub(r'\s','',b['name'])==key),None)
            if name:break
            time.sleep(.6)
        if not name:
            print(i,'unmatched',flush=True);return
        phase='toc'
        entries=engine.toc(i,name['url'],timeout=24)
        if len(entries)<3:
            print(i,key,'short',len(entries),flush=True);return
        idx=[0,len(entries)*2//3,len(entries)-1]
        phase='chapter'
        sizes=[]
        checks=set()
        for n in idx:
            item=entries[n]
            if re.search(r'付费|订阅|收费|锁定|VIP章节',item['name'],re.I):sizes.append('locked');continue
            try:
                t=engine.chapter(i,item['url'],timeout=20)
                sizes.append(len(t))
                checks.add(hash(t))
            except engine.SourceError as e:sizes.append(e.code)
            time.sleep(.45)
        passed=all(type(k) is int and k>=150 for k in sizes) and len(checks)==3
        # An accessible last listing does not by itself prove a complete work.
        print(i,key,'readable' if passed else 'partial',len(entries),*sizes,
              re.sub(r'\s+','',entries[-1]['name'])[:28],flush=True)
    except Exception as e:
        print(i,key,phase,getattr(e,'code',type(e).__name__),flush=True)
if __name__=='__main__':
    with ThreadPoolExecutor(3) as p:list(p.map(sample,map(int,sys.argv[1:])))
