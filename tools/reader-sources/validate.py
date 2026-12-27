from build_sources import *
import subprocess
rx=set()
for sub in (('core',) if '--core' in sys.argv else ('core','bundle')):
 path=ROOT/sub
 cfg=json.loads(gzip.decompress((path/'bookSources.json.gz').read_bytes()))
 origins=json.loads((path/'index.json').read_text())
 stats=json.loads((path/'stats.json').read_text())
 assert stats['count']==len(cfg)==len(origins['origins'])==len(set(domain(host(r['bookSourceUrl'])) for r in cfg))==len(set(r['bookSourceName'] for r in cfg))
 assert 0<sum(r['enabled'] for r in cfg)<=12
 xpth=set()
 for i,r in enumerate(cfg):
  assert r['enabledCookieJar']==False and r['enabledExplore']==False
  assert r['customOrder']==i
  h=host(r['bookSourceUrl'])
  assert h==origins['origins'][i][0]
  assert safeurl(r['bookSourceUrl']) and r['bookSourceType']==0
  assert request(r['searchUrl'],r['bookSourceUrl'])==r['searchUrl']
  assert not HAZARD.search(dump({k:v for k,v in r.items() if k != 'enabledCookieJar'}))
  assert not SCRIPT.search(dump(r))
  for sec in REQUIRED:
   assert set(REQUIRED[sec])<=set(r[sec])<=set(REQUIRED[sec]+OPTIONAL[sec])
   for k,v in r[sec].items():
    assert rule(v,h,k)==v,(h,sec,k,v)
    assert not re.search(r'\{\{|\}\}',v)
    if '##' in v:rx.add(v.split('##')[1])
    if re.search(r'(?i)(^[-+]?/|@xpath:)',v):xpth.add(h)
 print(sub,len(cfg),'unique domains',len(xpth),'XPath sites')
 result=subprocess.run(['java','RegexCheck.java'],input='\n'.join(sorted(rx))+'\n',text=True,capture_output=True,check=True)
 assert not result.stdout, result.stdout[:500]
 print('Regex checked',len(rx))
