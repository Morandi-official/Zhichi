"""Headless, offline dashboard smoke test. Run from repository root with Python Playwright and Chromium."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import time
public=Path('server/admin/public')
def route(r):
 key=r.request.url.removeprefix('https://qa.invalid/admin/')
 if key in ('','console.css','console.js'):return r.fulfill(path=public/(key or 'index.html'))
 if key=='api/status':return r.fulfill(json={'ok':True,'now':int(time.time()*1000),'car':[dict(at=1767513600000,build=162,screen=3,cold=1,start=987,orient=1),dict(at=1767513600030,build=162,screen=3,cold=0,orient=2,active10=967,fps10=423,touch95=53,touchMax=74,samples=22,frame95=21,frameMax=32,span=15000,hz10=1200)]})
 if key=='api/logout':return r.fulfill(json={'ok':True})
 if key=='api/users':return r.fulfill(json={'ok':True,'users':[]})
 r.abort()
with sync_playwright() as ps:
 b=ps.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for w,h in [(360,800),(1440,900)]:
  p=b.new_page(viewport=dict(width=w,height=h))
  p.route('**/*',route)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.set_default_timeout(4800)
  p.goto('https://qa.invalid/admin/')
  d=p.locator('details:has(#carStats)')
  d.locator('summary').click()
  cols=p.locator('#carStats tbody tr').all()
  assert len(cols)==2,errors
  record=cols[1].locator('td').all_text_contents()
  assert '987' in cols[0].text_content() and '—' in cols[0].text_content()
  assert record[6:10]==['96.7','42.3','53','74'],record
  assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
  p.locator('#logout').click()
  p.locator('#signin').wait_for(state='visible')
  assert not errors,errors
  assert p.locator('#carStats tbody tr').count()==0,'Previous performance records remain in hidden DOM on logout'
  print('PASS dashboard',w,h,'render, numeric values, missing metrics, page width, cleared on logout')
  p.close()
 b.close()
