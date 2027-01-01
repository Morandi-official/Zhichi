"""Optional recent web fiction checks. No cookies, chapter dumps, or reader data.
Run from web-reader: python3 -B -m engine.tests.live 1 7 44 50
For a public source import roundtrip use --as-import with supported HTTPS rules.
Cloud with mandatory upstream HTTP proxy: add --cloud (requires httpx only in this test).
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import re
import time
from unittest.mock import patch
import engine
from engine import transport

SAMPLES = {2:'深海余烬',7:'深海余烬',17:'深海余烬',34:'深海余烬',39:'十日終焉',51:'深海余烬'}


def cloud(url, body, deadline):
    import httpx
    headers={'Accept':'text/html'}
    if body:
        headers['Content-Type']='application/x-www-form-urlencoded'
    with httpx.stream('POST' if body is not None else 'GET',url,headers=headers,
                      content=body,follow_redirects=False,timeout=transport.remaining(deadline)) as r:
        response=bytearray()
        if r.status_code==200:
            for fragment in r.iter_bytes():
                response.extend(fragment)
                if len(response)>transport.MAX_PAGE:
                    raise ValueError('page-limit')
        return r.status_code,{'Content-Type':r.headers.get('content-type','text/html'),
                             'Location':r.headers.get('location','')},bytes(response)


def check(i,as_import=False):
    query=SAMPLES.get(i,'十日终焉')
    phase='search'
    try:
        sid=i
        kw={}
        if as_import:
            phase='import'
            item=engine.import_rule(engine._RULES[i])
            assert item==engine.import_rule(item['rule']) and item['web']
            sid=engine.LEGACY_COUNT+1  # each probe owns an independent custom source
            kw['custom']=item['rule']
            phase='search'
        rows=engine.search(sid,query,timeout=15,**kw)
        selected=next((r for r in rows if r['name']==query),next((r for r in rows if query in r['name']),None))
        if not selected:
            print(i,'no matching title',len(rows),flush=True)
            return False
        phase='toc'
        book_url=engine.validate_link(sid,selected['url'],**kw) if as_import else selected['url']
        items=engine.toc(sid,book_url,timeout=36,**kw)
        if len(items)<3:
            raise ValueError('too few chapters')
        phase='read'
        texts=[]
        for n in (0,len(items)*2//3,len(items)-1):
            item=items[n]
            if re.search(r'付费|订阅|收费|锁定|VIP章节',item['name'],re.I):
                raise ValueError('locked chapter')
            texts.append(engine.chapter(sid,item['url'],timeout=35,**kw))
        assert all(len(t)>=150 and '�' not in t for t in texts) and len(set(texts))==3
        print(i,'PASS',len(rows),len(items),list(map(len,texts)),flush=True)
        return True
    except Exception as err:
        print(i,phase,getattr(err,'code',type(err).__name__),flush=True)
        return False


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--as-import',action='store_true')
    args.add_argument('--cloud',action='store_true')
    args.add_argument('ids',type=int,nargs='+')
    opts=args.parse_args()
    transport_mode=cloud if opts.cloud else transport._request
    with patch.object(transport,'_request',transport_mode),ThreadPoolExecutor(4)as executor:
        ok=list(executor.map(lambda i: check(i,opts.as_import),opts.ids))
    print('Passed',sum(ok),'of',len(ok),'using',transport_mode.__name__)
    raise SystemExit(0 if all(ok) else 1)
