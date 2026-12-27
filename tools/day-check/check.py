"""Local-only regression of web assets read from a checksum-pinned APK.
Example on Linux with Chromium, ffmpeg and Python Playwright installed:
python3 -IB check.py phone tablet --suite gestures --out scratch --apk test.apk --sha256 HASH
Options: feed, stress, gestures. Touch, Android microphone and server are simulated.
Use an unprivileged account with a Chromium sandbox. Never use personal data.
"""
import zipfile,hashlib
import argparse,base64,subprocess,mimetypes,json,traceback,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlparse

root=Path(__file__).resolve().parent
target='https://appassets.androidplatform.net/ui/'
parser=argparse.ArgumentParser()
parser.add_argument('devices',nargs='*',default=['phone','tablet'])
parser.add_argument('--out',required=True)
parser.add_argument('--suite',choices=['feed','gestures','stress'],default='feed')
parser.add_argument('--apk',required=True,type=Path)
parser.add_argument('--sha256',required=True)
flags=parser.parse_args()
with flags.apk.open('rb') as f:
 digest=hashlib.file_digest(f,'sha256').hexdigest()
if digest.lower()!=flags.sha256.lower():raise SystemExit('unexpected APK checksum')
print('PASS APK sha256',digest,flush=True)
z=zipfile.ZipFile(flags.apk)

out=Path(flags.out)
out.mkdir(parents=True,exist_ok=True)
enc=lambda raw:base64.b64encode(raw).decode('ascii')
media={i:enc(z.read('assets/christmas/'+f)) for i,f in enumerate(['cover.jpg','p1.webp','p2.webp'])}
media['voice']=enc(subprocess.check_output(['ffmpeg','-loglevel','error','-f','lavfi','-i','anullsrc=r=24000:cl=mono','-t','4','-c:a','aac','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1']))
views={'phone':(390,844),'compact':(360,740),'small':(320,568),'tablet':(1024,768),'portrait':(768,1024),'land':(844,390),'wide':(1280,800)}
def run(device):
 w,h=views[device] if device in views else map(int,device.split('x'))
 errors=[]
 c=b.new_context(viewport={'width':w,'height':h},is_mobile=True,has_touch=True,locale='zh-CN',service_workers='block')
 def route(rt):
  u=rt.request.url
  if not u.startswith(target):
   errors.append('blocked external request')
   return rt.abort()
  name=urlparse(u).path[len('/ui/'):]
  if '..' in name.split('/'):return rt.abort()
  if name=='index.html':
   s=z.read('assets/index.html').decode().replace('<head>','<head><meta name="duo-profile" content="QA-only">').replace('<script src="app.js">','<script src="sim.js"></script><script src="app.js">')
   return rt.fulfill(body=s,content_type='text/html;charset=UTF-8')
  if name=='sim.js':
   stub=(root/('stress.js' if flags.suite=='stress' else 'sim.js')).read_text()
   stub +='\nwindow.Duo.landscape=()=>{};window.Duo.appOrientation=()=>{};localStorage.setItem("duo_self",JSON.stringify(self));'
   stub=stub.replace(" if(k==='pending')"," if(k==='take')return 'null';if(k==='pending')")
   stub=stub.replace("constructor(){qa.ws=this;", "constructor(url){if(!String(url).endsWith('/day'))return;qa.ws=this;")
   return rt.fulfill(body='window.testMedia='+json.dumps(media)+';\n'+stub,content_type='application/javascript;charset=UTF-8')
  try:data=z.read('assets/'+name)
  except KeyError:
   errors.append('missing '+name);return rt.abort()
  rt.fulfill(body=data,content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream')
 c.route('**/*',route)
 p=c.new_page()
 p.on('pageerror',lambda e:(print('page error',str(e)[:170],flush=True),errors.append(str(e))))
 p.set_default_timeout(45000)
 def btn(name):return p.locator('[data-day="'+name+'"]').first
 def tap(name):btn(name).tap()
 def shot(name):
  p.wait_for_timeout(300)
  p.screenshot(path=out/(device+'-'+name+'.png'),animations='disabled')
  print(device,name,flush=True)
 try:
  p.goto(target+'index.html')
  p.locator('nav [data-action=day]').tap()
  p.locator('article[data-post]').first.wait_for()
  p.wait_for_function("Array.from(document.querySelectorAll('article:first-child img')).every(x=>x.complete&&x.naturalWidth)")
  shot('feed')
  if flags.suite=='feed':
   tap('comment')
   p.locator('#mo-reply').fill('好呀，明天一起去！')
   shot('comment')
   tap('send')
   expect(p.locator('#mo-feed')).to_contain_text('好呀，明天一起去！')
   p.evaluate('document.querySelector("#mo-scroll").scrollTop=0')
   tap('compose')
   shot('editor')
   extra(p,tap,btn,shot)
  elif flags.suite=='gestures':gestures(p,tap,btn,shot)
  else:stress(p,tap,btn,shot)
  assert not errors,errors
  print('PASS',device,flush=True)
 except Exception:
  shot('failure')
  print('notes',p.evaluate('window.qa?.notes'),errors[:4])
  raise
 finally:c.close()
def extra(p,tap,btn,shot):
 hold=btn('record')
 expect(hold).to_have_text('按住说话')
 expect(btn('dictate')).to_have_count(0)
 expect(p.get_by_text('转文字')).to_have_count(0)
 cdp=p.context.new_cdp_session(p)
 def touch(typ,x=0,y=0):
  cdp.send('Input.dispatchTouchEvent',{'type':'touch'+typ,'touchPoints':[] if typ in ('Cancel','End') else [dict(x=int(x),y=int(y),id=1)]})
 def start():
  hold.evaluate("n=>n.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})")
  p.wait_for_timeout(180)
  box=hold.bounding_box()
  x,y=box['x']+box['width']/2,box['y']+box['height']/2
  touch('Start',x,y)
  expect(hold).to_have_text('松开结束',timeout=2200)
  p.wait_for_function("document.querySelector('#mo-record').textContent.includes('上滑取消')",timeout=2500)
  p.wait_for_timeout(420)
  return x,y
 def check(ops):
  state=p.evaluate("qa.native.filter(x=>x.k==='media').map(x=>x.op)")
  assert state[-len(ops):]==ops,(state,ops)
 def fast():
  p.evaluate("qa.delay=320")
  hold.tap()
  p.wait_for_timeout(400)
  check(['record','cancel'])
  expect(btn('hear')).to_have_count(0)
  p.evaluate("qa.delay=20")
 fast()
 x,y=start()
 shot('record')
 touch('Cancel')
 p.wait_for_timeout(80)
 check(['record','cancel'])
 expect(btn('hear')).to_have_count(0)
 x,y=start()
 touch('Move',x,y-85)
 p.wait_for_timeout(100)
 shot('cancel')
 cancelable=hold.evaluate('n=>n.classList.contains("cancel")')
 touch('End')
 p.wait_for_timeout(100)
 check(['record','cancel'])
 expect(btn('hear')).to_have_count(0)
 assert cancelable,'swipe replaced by scrolling or cancellation'
 x,y=start()
 touch('Move',x,y-78)
 p.wait_for_timeout(120)
 touch('Move',x,y-12)
 p.wait_for_timeout(120)
 expect(hold).to_have_text('松开结束',timeout=1200)
 touch('End')
 expect(btn('hear')).to_be_visible(timeout=2500)
 check(['record','stop'])
 assert not p.evaluate("qa.calls.includes('publish')")
 tap('dropVoice')
 expect(btn('hear')).to_have_count(0)
 expect(hold).to_be_enabled()
 p.locator('#mo-write').fill('给你听一段雪落的声音。')
 tap('photo')
 expect(p.locator('.mo-thumbs img')).to_have_count(1)
 tap('mood')
 x,y=start()
 touch('End')
 expect(btn('hear')).to_be_visible(timeout=2800)
 check(['record','stop'])
 assert not p.evaluate("qa.calls.includes('publish')")
 assert not p.evaluate("qa.native.some(x=>x.k==='voice')")
 shot('draft')
 tap('hear')
 p.wait_for_timeout(220)
 tap('hear')
 tap('close')
 tap('compose')
 expect(btn('hear')).to_be_visible()
 expect(p.locator('#mo-write')).to_have_value('给你听一段雪落的声音。')
 tap('publish')
 expect(p.locator('#mo-feed')).to_contain_text('给你听一段雪落的声音。')
 assert p.evaluate("qa.calls.filter(x=>x==='publish').length===1&&qa.posts[0].mood===0&&qa.posts[0].media.length===2&&qa.posts[0].media[1].mime==='audio/mp4'")
 shot('published')
 tap('listen')
 p.wait_for_timeout(200)
 tap('listen')
 assert not p.evaluate('qa.notes.some(x=>x.includes("播放"))'),p.evaluate('qa.notes')
 print('PASS recording, cancellation, release, draft, mixed publish and playback',flush=True)
 p.locator('article[data-post]').nth(1).locator('[data-day=zoom]').first.tap()
 p.wait_for_selector('#mo-view img')
 shot('zoom')
 tap('nextImg')
 expect(p.locator('#mo-view')).to_have_attribute('data-index','1')
 tap('prevImg')
 expect(p.locator('#mo-view')).to_have_attribute('data-index','0')
 tap('close')
 p.locator('article[data-post]').nth(5).scroll_into_view_if_needed()
 shot('long')
 p.locator('article[data-post]').nth(6).scroll_into_view_if_needed()
 shot('line')
 p.locator('article[data-post]').last.scroll_into_view_if_needed()
 shot('nine')
 p.evaluate('document.querySelector("#mo-scroll").scrollTop=0')
 tap('calendar')
 p.wait_for_selector('#day-layer button[data-dm-date]')
 shot('calendar')
 p.locator('#day-layer [data-dm-stats]').tap()
 p.wait_for_selector('#day-layer .dm-stats')
 p.locator('#day-layer [data-dm-stats]').tap()
 p.locator('#day-layer [data-dm-date][aria-current="date"]').tap()
 expect(btn('all')).to_be_visible()
 tap('all')
 expect(p.locator('article[data-post]')).to_have_count(9)
 tap('settings')
 tap('decorate')
 p.locator('[data-dm-add="0"]').tap()
 p.locator('[data-dm-add="1"]').tap()
 p.locator('[data-dm-tool=big]').tap()
 p.locator('[data-dm-tool=turn]').tap()
 p.locator('[data-dm-color="1"]').tap()
 shot('decor')
 p.locator('[data-dm-tool="save"]').tap()
 expect(p.locator('.mo-wall .dm-sticker')).to_have_count(2)
 shot('wall')
 tap('settings')
 tap('reminders')
 shot('reminders')
 tap('close')
 print('PASS multi-image, long text, calendar/stats, filter, decor, reminders',flush=True)

def gestures(p,tap,btn,shot):
 import math
 cdp=p.context.new_cdp_session(p)
 def dispatch(typ,*xy):
  pts=[dict(id=i+1,x=round(x),y=round(y),force=.65,radiusX=2,radiusY=2) for i,(x,y) in enumerate(xy)]
  cdp.send('Input.dispatchTouchEvent',{'type':'touch'+typ,'touchPoints':pts})
  p.wait_for_timeout(65)
 def center(el):
  el.scroll_into_view_if_needed()
  p.wait_for_timeout(120)
  b=el.bounding_box()
  return b['x']+b['width']/2,b['y']+b['height']/2
 def drag(el,end):
  x,y=center(el)
  dispatch('Start',(x,y))
  for t in [.25,.6,1]:
   dispatch('Move',(x+t*(end[0]-x),y+t*(end[1]-y)))
  dispatch('End')
 tools=lambda k:p.locator('#day-layer [data-dm-tool="'+k+'"]')
 items=p.locator('#day-layer button[data-dm-index]')
 def state():
  return items.evaluate_all("""items=>items.map(el=>{const val=name=>parseFloat(el.style.getPropertyValue('--dm-'+name));return {label:el.getAttribute('aria-label'), size:val('size'), angle:val('r'), x:val('x'), y:val('y')}})""")
 def check_state(info):
  st=state()
  print('CHECK',info,st,flush=True)
  return st
 def edit():
  tap('settings')
  tap('decorate')
  p.locator('#day-layer .dm-art.dm-edit').wait_for()
 def add(i):p.locator('#day-layer [data-dm-add="'+str(i)+'"]').tap()
 def layers():
  ll=p.locator('#day-layer [data-dm-layer="0"]')
  if not ll.is_visible():tools('layers').tap()
  expect(ll).to_be_visible()
 def choose(n):
  layers()
  p.locator('#day-layer [data-dm-layer="'+str(n)+'"]').tap()
 def shown():
  expect(p.locator('.mo-front .dm-sticker')).to_have_count(1)
  expect(p.locator('.mo-wall .dm-sticker')).to_have_count(2)
  assert p.locator('.mo-front .dm-sticker').first.evaluate("n=>getComputedStyle(n).pointerEvents==='none'")
 def visible_center():
  art=p.locator('#day-layer .dm-art.dm-edit')
  art.scroll_into_view_if_needed()
  box=art.bounding_box()
  return box, (box['x']+box['width']*.43, box['y']+box['height']*.42)
 edit()
 add(0)
 expect(items).to_have_count(1)
 shot('add')
 initial=check_state('added')[0]
 art,mid=visible_center()
 drag(items.first,mid)
 placed=check_state('after drag')[0]
 assert abs(placed['x']-initial['x'])>8 and abs(placed['y']-initial['y'])>8
 x,y=center(items.first)
 r=max(18,min(art['width'],art['height'])*.18)
 dispatch('Start',(x,y))
 dispatch('Move',(x+r,y+r/3))
 assert abs(state()[0]['x']-placed['x'])>3
 dispatch('Cancel')
 assert state()[0]==placed
 print('PASS cancelled drag rolls back transform',flush=True)
 # Two distinct, trusted Chromium touch pointers. Keep one finger fixed
 # while circling the other, then let both go and re-read the rendered state.
 dispatch('Start',(x,y))
 dispatch('Start',(x,y),(x+r,y))
 for angle,scale in [(10,1.1),(18,1.2),(26,1.35),(36,1.5)]:
  t=math.radians(angle)
  dispatch('Move',(x,y),(x+r*scale*math.cos(t),y+r*scale*math.sin(t)))
 dispatch('End')
 transformed=check_state('after pinch and rotate')[0]
 assert transformed['size']>=placed['size']*1.2 and abs(transformed['angle']-placed['angle'])>=20
 shot('pinch')
 print('PASS touch drag, two-finger resize and rotation',flush=True)
 handle=p.locator('#day-layer .dm-handle').first
 if handle.is_visible():
  sx,sy=center(items.first)
  x,y=center(handle)
  drag(handle,(sx+(x-sx)*.72,sy+(y-sy)*.72))
  newer=check_state('after handle')[0]
  assert abs(newer['size']-transformed['size'])>1
  print('PASS one-finger handle resize',flush=True)
 add(1)
 expect(items).to_have_count(2)
 a=state()
 assert len({v['label'] for v in a})==2
 # Overlap two stickers, select the hidden bottom layer in the layer list,
 # then drag via its outline. The visually higher sticker and order must not move.
 drag(items.nth(1),center(items.first))
 stacked=state()
 assert abs(stacked[0]['x']-stacked[1]['x'])<3 and abs(stacked[0]['y']-stacked[1]['y'])<3,stacked
 choose(0)
 box,_=visible_center()
 drag(items.first,(box['x']+.25*box['width'],box['y']+.65*box['height']))
 moved=state()
 assert moved[1]==stacked[1] and abs(stacked[0]['y']-moved[0]['y'])>10,(stacked,moved)
 print('PASS drag bottom layer beneath overlapping sticker, preserve order',flush=True)
 if not p.locator('#day-layer [data-dm-add="2"]').is_visible():tools('layers').tap()
 # Add one more to distinguish one-step moves from absolute reordering.
 add(2)
 expect(items).to_have_count(3)
 origin=state()
 layers()
 shot('layers')
 choose(0)
 if not tools('up').is_visible():layers()
 tools('up').tap()
 up=check_state('up')
 assert up==[origin[1],origin[0],origin[2]]
 tools('down').tap()
 assert state()==origin
 tools('top').tap()
 above=check_state('top')
 assert above==origin[1:]+origin[:1]
 tools('bottom').tap()
 assert state()==origin
 tools('front').tap()
 shot('front')
 saved=state()
 assert saved==above and tools('front').get_attribute('aria-pressed')=='true'
 for k in ['up','down','top','bottom']: expect(tools(k)).to_be_disabled()
 tools('save').tap()
 expect(p.locator('#day-layer')).to_be_hidden()
 shown()
 shot('saved')
 print('PASS layer selection, up/down, top/bottom, foreground',flush=True)
 # Reopen editor, then force a full document refresh and verify the same transforms.
 edit()
 assert state()==saved,(state(),saved)
 tap('close')
 p.reload()
 if getattr(flags,'apk',None):p.locator('nav [data-action=day]').tap()
 p.locator('article[data-post]').first.wait_for()
 p.wait_for_timeout(350)
 shown()
 edit()
 expect(items).to_have_count(3)
 assert state()==saved,(state(),saved)
 choose(2)
 if not tools('front').is_visible():layers()
 assert tools('front').get_attribute('aria-pressed')=='true'
 tools('front').tap()
 assert tools('front').get_attribute('aria-pressed')=='false'
 expect(tools('down')).to_be_enabled()
 if not tools('remove').is_visible():tools('layers').tap()
 tools('remove').tap()
 expect(items).to_have_count(2)
 tap('close')
 edit()
 assert state()==saved
 print('PASS reopen and reload, discard unsaved removal',flush=True)

def stress(p,tap,btn,shot):
 expect(p.locator('article[data-post]')).to_have_count(12)
 side=p.locator('#mo-side-month')
 def active():
  return p.viewport_size['width']>=950 and p.viewport_size['height']>=730 and p.viewport_size['width']>p.viewport_size['height']
 if active():
  expect(side.locator('[data-dm-nav="0"]')).to_be_visible()
  s=side.locator('[data-dm-nav="0"]').inner_text()
  side.locator('[data-dm-nav="-1"]').tap()
  expect(side.locator('[data-dm-nav="0"]')).not_to_have_text(s)
  side.locator('[data-dm-nav="0"]').tap()
  expect(side.locator('[data-dm-nav="0"]')).to_have_text(s)
  side.locator('[data-dm-stats]').tap()
  expect(side.locator('.dm-stats')).to_be_visible()
  side.locator('[data-dm-stats]').tap()
  side.locator('[data-dm-date][aria-current="date"]').tap()
  expect(btn('all')).to_be_visible()
  expect(p.locator('article[data-post]')).to_have_count(2)
  tap('all')
  expect(p.locator('article[data-post]')).to_have_count(12)
  prev=p.viewport_size
  p.set_viewport_size(dict(width=768,height=1024))
  expect(side.locator('[data-dm-date]')).to_have_count(0)
  p.set_viewport_size(prev)
  expect(side.locator('[data-dm-nav="0"]')).to_be_visible()
  shot('side')
  print('PASS wide calendar, select/filter, stats, rotation',flush=True)
 else:expect(side.locator('[data-dm-date]')).to_have_count(0)
 tap('compose')
 p.locator('#mo-write').fill('一段尚未发表的笔记')
 tap('photo')
 expect(p.locator('.mo-thumbs img')).to_have_count(1)
 p.locator('[data-day="mood"][data-i="2"]').tap()
 tap('close')
 shot('saved')
 tap('compose')
 expect(p.locator('#mo-write')).to_have_value('一段尚未发表的笔记')
 expect(p.locator('.mo-thumbs img')).to_have_count(1)
 expect(p.locator('[data-day="mood"][data-i="2"]')).to_have_attribute('aria-pressed','true')
 tap('dropPhoto')
 expect(p.locator('.mo-thumbs img')).to_have_count(0)
 tap('discard')
 tap('compose')
 expect(p.locator('#mo-write')).to_have_value('')
 expect(p.locator('[data-day="mood"][aria-pressed="true"]')).to_have_count(0)
 tap('close')
 print('PASS compose draft retained, media removed and cleared',flush=True)
 tap('comment')
 p.locator('#mo-reply').fill('评论草稿 1')
 p.locator('[data-day=comment]').nth(1).tap()
 expect(p.locator('#mo-reply')).to_have_value('')
 p.locator('#mo-reply').fill('评论草稿 2')
 p.locator('[data-day=comment]').first.tap()
 expect(p.locator('#mo-reply')).to_have_value('评论草稿 1')
 tap('send')
 expect(p.locator('#mo-feed')).to_contain_text('评论草稿 1')
 p.locator('[data-day=comment]').nth(1).tap()
 expect(p.locator('#mo-reply')).to_have_value('评论草稿 2')
 p.locator('[data-day=comment]').nth(1).tap()
 tap('comment')
 expect(p.locator('#mo-reply')).to_have_value('')
 tap('comment')
 print('PASS independent per-post reply drafts and clear on send',flush=True)
 first=p.locator('article[data-post]').first
 expect(first.locator('.mo-reply')).to_have_count(2)
 tap('thread')
 expect(first.locator('.mo-reply')).to_have_count(8)
 shot('thread')
 tap('thread')
 expect(first.locator('.mo-reply')).to_have_count(2)
 long=p.locator('article[data-post]').nth(4)
 expect(long.locator('[data-day=expand]')).to_have_attribute('aria-expanded','false')
 compact=long.locator('.mo-text').inner_text()
 tap('expand')
 expect(long.locator('[data-day=expand]')).to_have_attribute('aria-expanded','true')
 assert len(long.locator('.mo-text').inner_text())>len(compact)
 shot('expanded')
 tap('expand')
 assert long.locator('.mo-text').inner_text()==compact
 print('PASS expand and collapse both threads and long text',flush=True)
 p.evaluate('window.firstPost=document.querySelector("article[data-post]")')
 for total in (24,26):
  p.evaluate("document.querySelector('#mo-scroll').scrollTop=1e5")
  expect(p.locator('article[data-post]')).to_have_count(total,timeout=6500)
  assert p.evaluate('window.firstPost===document.querySelector("article[data-post]")')
  assert p.evaluate('new Set(Array.from(document.querySelectorAll("article[data-post]"),x=>x.dataset.post)).size')==total
 shot('last')
 expect(btn('more')).to_have_count(0)
 print('PASS infinite scroll 12 → 24 → 26 without duplicates or re-rendering original post',flush=True)

with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-gpu','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND'])
 for device in flags.devices:run(device)
 b.close()
