"""Optional public-page checks, no cookies or retained chapter content.
Run from web-reader: python3 -B -m engine.tests.live 56 57 61 63 67 70
Cloud with mandatory upstream HTTP proxy: add --cloud (requires httpx only in this test).
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import re
import time
from unittest.mock import patch
import engine
from engine import transport

SAMPLES = {
    2:'斗破苍穹',26:'異世界',39:'三國演義',
    40: '三国演义', 41: '西游记', 42:'李白',43: '西游记', 44:'红楼梦', 45:'西游记',
    46:'Dracula', 47:'Dracula',48:'Dracula',49:'西游记',50:'红楼梦',
    51:'西游记',52:'封神演义',53:'西游记',54:'libai',55:'William Shakespeare',
    56:'换嫁春风', 57:'斗破苍穹',58:'三国之我是刘范',
    59:'三国：白粥榨菜，我竟黄袍加身了', 60:'他来了，请闭眼', 61:'许你万丈光芒好',62:'他来了，请闭眼',
    63:'他来了，请闭眼',64:'三国演义',65:'三国演义',66:'西游记',67:'西游记',68:'西游记',
    69:'西游记',70:'西游记',71:'三国演义',72:'Dracula',73:'Pride and Prejudice'}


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


def check(i):
    query=SAMPLES.get(i,'西游记')
    phase='search'
    try:
        rows=engine.search(i,query,timeout=15)
        selected=next((r for r in rows if r['name']==query),next((r for r in rows if query in r['name']),None))
        if not selected and i==54 and rows:selected=rows[0]
        if not selected:
            print(i,'no matching title',len(rows),flush=True)
            return False
        phase='toc'
        items=engine.toc(i,selected['url'],timeout=36)
        if len(items)<2:
            raise ValueError('too few chapters')
        phase='read'
        texts=[engine.chapter(i,item['url'],timeout=35)for item in items[:2]]
        assert all(len(t)>(18 if i in (16,29,42,54) else 80) and '�' not in t for t in texts) and texts[0]!=texts[1]
        if i==56:
            assert len(items)==23 and all(re.match(r'https://m.jjwxc.net/book2/8711297/\d+$',x['url'])for x in items)
        print(i,'PASS',len(rows),len(items),list(map(len,texts)),flush=True)
        return True
    except Exception as err:
        print(i,phase,getattr(err,'code',type(err).__name__),flush=True)
        return False


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--cloud',action='store_true')
    args.add_argument('ids',type=int,nargs='+')
    opts=args.parse_args()
    transport_mode=cloud if opts.cloud else transport._request
    with patch.object(transport,'_request',transport_mode),ThreadPoolExecutor(4)as executor:
        ok=list(executor.map(check,opts.ids))
    print('Passed',sum(ok),'of',len(ok),'using',transport_mode.__name__)
    raise SystemExit(0 if all(ok) else 1)
