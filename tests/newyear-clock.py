"""Check exact event boundaries in an isolated app origin, optionally from a built APK."""
import datetime as dt
import mimetypes,os,sys,zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]/'web/christmas'
root='https://appassets.androidplatform.net/assets/christmas/'
epoch=int(dt.datetime(2026,12,31,16,tzinfo=dt.timezone.utc).timestamp()*1000)
apk=zipfile.ZipFile(sys.argv[1]) if len(sys.argv)>1 else None
def respond(route):
 path=route.request.url[len(root):]
 if not route.request.url.startswith(root) or Path(path).name!=path or not (base/path).is_file():return route.abort()
 return route.fulfill(body=apk.read("assets/christmas/"+path) if apk else (base/path).read_bytes(),content_type=mimetypes.guess_type(path)[0])
with sync_playwright() as a:
 b=a.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
 p=b.new_page(viewport={'width':393,'height':852},has_touch=True)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('**/*',respond)
 p.set_default_timeout(4800)
 def go(t=-15000):
  p.goto(root+'index.html')
  p.evaluate('(t)=>{window.epoch='+str(epoch)+';window.t=t;starScene.setClock(()=>epoch+window.t)}',t)
 def seek(t,change=False):
  p.evaluate('([t,change])=>{window.t=t;if(change)starScene.setClock(()=>epoch+window.t);return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))}',[t,change])
 def exists():
  return p.locator('#ny-midnight').count()>0
 go();p.locator('#ny-open').tap();seek(-10001,True);assert not exists()
 for n in range(10,0,-1):
  seek(-n*1000)
  assert p.inner_text('#chime-number')==str(n)
  seek(-(n-1)*1000-1)
  assert p.inner_text('#chime-number')==str(n)
 seek(0)
 assert p.locator('.chime-wish').is_visible()
 assert p.inner_text('.chime-wish p')=='岁岁有今朝，年年有小驰。'
 p.touchscreen.tap(155,320)
 assert not p.locator('.chime-tap').is_visible()
 seek(2320)
 p.set_viewport_size({'width':852,'height':393});seek(3130)
 seek(6490)
 seek(7999);assert not p.locator('.chime-tap').is_visible()
 seek(8000);assert p.locator('.chime-tap').is_visible()
 p.touchscreen.tap(120,220)
 p.wait_for_timeout(830)
 assert not exists() and p.locator('#ny-note').is_visible()
 p.locator('#ny-note-close').tap()
 p.locator('#ny-history').tap()
 p.locator('#ny-xmas').tap()
 p.locator('#album').wait_for()
 p.locator('#leave').tap()
 p.locator('#ny-open').wait_for()
 assert not exists()
 print('PASS 10→1 boundaries, midnight, no early tap, rotation, fade to letter, Christmas and return')
 p.set_viewport_size({'width':1060,'height':750})
 go(-8500);p.evaluate("starScene.role('guest')");seek(-3600);assert p.inner_text('#chime-number')=='4'
 seek(7250)
 seek(8900);assert p.locator('.chime-tap').is_visible()
 p.touchscreen.tap(150,200);p.wait_for_timeout(840);assert not exists()
 print('PASS guest can dismiss after fireworks')
 go(8700);seek(12500);assert not exists()
 go(365*86400000-9000);seek(365*86400000-7000);assert not exists()
 go(3450);seek(3460);assert p.locator('.chime-wish').is_visible()
 assert p.evaluate('starScene.dismissLayer()')
 p.wait_for_timeout(800);assert not exists()
 print('PASS late entry seeks, back, no late start, no future replay')
 p.emulate_media(reduced_motion="reduce")
 go(-17000);p.locator('[data-ny="2"]').tap();p.wait_for_timeout(300)
 seek(-4100,True);assert p.inner_text('#chime-number')=='5'
 seek(20);seek(9000);p.touchscreen.tap(400,410);p.wait_for_timeout(80)
 assert not exists() and p.locator('#ny-open').is_visible()
 print('PASS reduced motion, late corrections and idle')
 # Administrative schedules are relay epochs, independent of the client timezone.
 go(123456789)
 def issue(letter,delay=0):
  p.evaluate('([letter,delay])=>starScene.setChime(letter?{id:letter.repeat(32),target:epoch+delay}:null)',[letter,delay])
 base_time=200000000
 issue('a',base_time);seek(base_time-9999,True)
 assert p.inner_text('#chime-number')=='10'
 issue('b',base_time+30000);assert not exists()
 seek(base_time+23001,True);assert p.inner_text('#chime-number')=='7'
 issue(None);seek(base_time+30000,True);assert not exists()
 issue('c',base_time+35000);seek(base_time+31000);assert p.inner_text('#chime-number')=='4'
 issue('c',base_time+35000);seek(base_time+35000);assert p.locator('.chime-wish').is_visible()
 seek(base_time+43000);p.touchscreen.tap(400,410);p.wait_for_timeout(100)
 issue('c',base_time+35000);seek(base_time+35001,True);assert not exists()
 issue('d',base_time+40000);seek(base_time+35900);assert p.inner_text('#chime-number')=='5'
 issue(None);assert not exists()
 p.locator('#ny-history').tap();p.locator('#ny-xmas').tap();p.locator('#album').wait_for()
 issue('e',base_time+44000);seek(base_time+36000,True);assert not exists()
 p.locator('#leave').tap();seek(base_time+40000,True);assert p.inner_text('#chime-number')=='4'
 issue(None);assert not exists()
 print('PASS reschedule, cancel, replay suppression, repeated events and archive isolation')
 assert not errors,errors
 b.close()
