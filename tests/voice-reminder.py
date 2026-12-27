"""Offline touchscreen integration checks with a simulated Android recognition and alarm bridge.
    python3 -IB voice-reminder.py [path/to/signed.apk] [--src path/to/src]
The app (including index.html and JS) comes from actual source or the supplied package.
This does not test an OEM speech service, launcher, microphone, or alarm scheduling.
"""
import argparse, mimetypes, os, zipfile
from pathlib import Path
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('apk', nargs='?', type=Path)
parser.add_argument('--src', type=Path, default=Path(__file__).resolve().parents[2]/'sand-next'/'src')
parser.add_argument('--out', type=Path, help='optional screenshot directory')
parser.add_argument('--tablet', action='store_true')
args = parser.parse_args()
archive = zipfile.ZipFile(args.apk) if args.apk else None
if args.out:
    args.out.mkdir(exist_ok=True, parents=True)
origin = 'https://appassets.androidplatform.net/ui/'
token = '33333333-1111-4000-8444-555555555555'
errors = []

def serve(route):
    url = route.request.url
    name = unquote(urlsplit(url).path)[4:] if url.startswith(origin) else ''
    if not name or name.startswith('/') or '..' in name or route.request.method != 'GET':
        errors.append('Unexpected URL')
        return route.abort()
    try:
        data = archive.read('assets/' + name) if archive else (args.src/'web'/name).read_bytes()
    except (FileNotFoundError, KeyError):
        if archive or name.endswith(('.js','.html','.css')):
            errors.append('Missing file '+name)
        return route.fulfill(status=404)
    if name == 'index.html':
        # Same capability placement as ProfileStore.attach().
        assert b'</head>' in data
        data = data.replace(b'</head>', f'<meta name="duo-profile" content="{token}"></head>'.encode(), 1)
    mime = 'text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream'
    return route.fulfill(status=200, body=data, content_type=mime, headers={'Cache-Control':'no-store'})

stub = r"""
(()=>{
 const token='PROFILE_TOKEN';
 const key='3'.repeat(32);
 const defaults={morning:'',evening:'',lead:-1,granted:true,exact:true,pin:true};
 let settings=JSON.parse(sessionStorage.settings||'null')||defaults;
 const bridge=window.testBridge={opened:false,ops:[],voice:null,errors:[],emit(state,text='',id=this.voice?.id){
   if(!id)throw Error('No active speech input');
   window.dispatchEvent(new CustomEvent('duoDay',{detail:{type:'voice',state,text,id}}))
 }};
 function check(test){if(!test){bridge.errors.push('Invalid bridge access');throw Error('Invalid bridge access')}}
 if(!localStorage.duo_self)localStorage.duo_self=JSON.stringify({key,name:'语音测试',avatar:1});
 Object.defineProperty(navigator,'onLine',{get:()=>false});
 window.WebSocket=class {constructor(){throw Error('Simulated offline')}};
 window.DuoProfile={
   open(t){check(t===token&&!bridge.opened);bridge.opened=true;return '{}'},
   save(t){check(t===token&&bridge.opened);return true}
 };
 window.Duo={
   appOrientation(){}, landscape(){}, buzz(){}, mediaLevel(){},
   dayAction(t,op,raw){
     check(t===token&&bridge.opened);
     const data=JSON.parse(raw||'{}');
     bridge.ops.push({op,data});
     if(op==='take')return JSON.stringify('');
     if(op==='pending')return '[]';
     if(op==='settings')return JSON.stringify(settings);
     if(op==='configure'){
        settings={...settings,...data};
        sessionStorage.settings=JSON.stringify(settings);
        setTimeout(()=>window.dispatchEvent(new CustomEvent('duoDay',{detail:{type:'daySettings'}})),15);
     }
     if(op==='voice')bridge.voice=data;
     return 'true';
   }
 };
})();
""".replace('PROFILE_TOKEN',token)

def run(p):
    p.set_default_timeout(4500)
    p.on('pageerror',lambda e:errors.append(str(e)[:200]))
    p.route('**/*',serve)
    p.add_init_script(stub)
    def enter():
        p.goto(origin+'index.html',wait_until='domcontentloaded')
        p.locator('nav [data-action=day]').first.tap()
        expect(p.locator('#day')).to_be_visible()
        assert p.evaluate("testBridge.opened&&!document.querySelector('meta[name=duo-profile]')")
    def snap(name):
        p.wait_for_timeout(200)
        dim=p.evaluate("""()=>{
            let panel=document.querySelector('#day-layer .dy-panel')||document.querySelector('#day');
            return [panel.clientWidth,panel.scrollWidth]
        }""")
        assert dim[1]<=dim[0]+1, (name,'overflow',dim)
        if args.out:
            p.screenshot(path=args.out/(('tablet-' if args.tablet else 'phone-')+name+'.jpg'),quality=92,type='jpeg')
    def btn(action):
        return p.locator('[data-day="'+action+'"]:visible').first
    def voice(op):
        assert p.evaluate("testBridge.voice?.op")==op,p.evaluate("testBridge.ops.map(x=>x.op)")
    def emit(state,text='',id=None):
        p.evaluate("([state,text,id])=>testBridge.emit(state,text,id||undefined)",[state,text,id])
    def stored():
        return p.evaluate("""()=>{
         const data=JSON.parse(localStorage.getItem('duo_day_v1_'+JSON.parse(localStorage.duo_self).key)||'{}');
         return data.rows||[]
        }""")
    c=p.context.new_cdp_session(p)
    def touch(kind,pt=None):
        c.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[pt] if pt else []})
    def hold():
        b=btn('add')
        b.scroll_into_view_if_needed()
        p.wait_for_timeout(220)
        box=b.bounding_box()
        point={'x':box['x']+box['width']/2,'y':box['y']+box['height']/2}
        touch('touchStart',point)
        p.wait_for_timeout(460)
        voice('hold')
        emit('listening')
        return point
    enter()
    btn('reminders').tap()
    expect(p.locator('#day-morning')).to_have_value('')
    expect(p.locator('#day-evening')).to_have_value('')
    p.fill('#day-morning','07:15')
    p.fill('#day-evening','21:40')
    options=p.locator('#day-lead option').evaluate_all('els=>els.map(el=>el.value)')
    lead='10' if '10' in options else next(o for o in options if int(o)>0)
    p.select_option('#day-lead',lead)
    snap('reminders')
    btn('pin').tap()
    assert p.evaluate('testBridge.ops.some(o=>o.op==="pin")')
    btn('saveReminders').tap()
    values=p.evaluate('testBridge.ops.filter(o=>o.op==="configure").at(-1)?.data')
    assert values and values['morning']=='07:15' and values['evening']=='21:40' and values['lead']==int(lead),values
    assert not p.evaluate('testBridge.errors.length')
    print('Notification preferences and widget request reached the Android bridge',flush=True)
    enter()
    btn('reminders').tap()
    expect(p.locator('#day-morning')).to_have_value('07:15')
    expect(p.locator('#day-evening')).to_have_value('21:40')
    expect(p.locator('#day-lead')).to_have_value(lead)
    btn('saveReminders').tap()
    btn('compose').tap()
    p.fill('#day-item','尚未提交')
    btn('mic').tap()
    voice('start')
    emit('permission')
    p.evaluate("""window.dispatchEvent(new CustomEvent('duoDay',{detail:{type:'dayResume'}}))""")
    emit('listening')
    emit('partial','下午三点开会')
    expect(p.locator('#day-speech')).to_contain_text('三点开会')
    expect(p.locator('#day-plans .dy-plan')).to_have_count(0)
    snap('speech')
    btn('mic').tap()
    voice('stop')
    emit('result','下午三点开会，晚上七点半去看电影。')
    expect(p.locator('#day-item')).to_have_value('尚未提交')
    expect(p.locator('#day-plans .dy-plan')).to_have_count(2)
    expect(btn('line0')).to_contain_text('15:00')
    expect(btn('line1')).to_contain_text('19:30')
    assert not stored(),'Draft was committed before tapping save'
    assert not p.evaluate("""testBridge.ops.some(o=>JSON.stringify(o).includes('开会'))"""),'Draft reached native storage'
    print('Microphone input preserved pending text and split two timed tasks into an unsaved draft',flush=True)
    point=hold()
    emit('result','绝不能落入草稿')
    touch('touchMove',{'x':point['x'],'y':point['y']-86})
    expect(p.locator('#day-speech')).to_have_text('松开取消')
    touch('touchEnd')
    voice('cancel')
    expect(p.locator('#day-plans .dy-plan')).to_have_count(2)
    expect(p.locator('#day-item')).to_have_value('尚未提交')
    hold()
    touch('touchEnd')
    voice('stop')
    emit('result','早上八点一刻读书')
    expect(btn('line2')).to_contain_text('08:15')
    expect(p.locator('#day-item')).to_have_value('尚未提交')
    expect(p.locator('#day-plans .dy-plan')).to_have_count(3)
    snap('voice-plans')
    btn('add').tap()
    expect(btn('line3')).to_contain_text('尚未提交')
    btn('line0').tap()
    expect(p.locator('#day-time')).to_have_value('15:00')
    p.fill('#day-time','15:25')
    p.fill('#day-item','项目会议')
    btn('add').tap()
    btn('save').tap()
    rows=stored()
    assert len(rows)==1
    saved=rows[0][1]
    assert [(v['text'],v['time']) for v in saved['entry']['items']]==[
        ('项目会议','15:25'),('去看电影','19:30'),('读书','08:15'),('尚未提交','')]
    assert not saved['shared']
    assert p.evaluate('testBridge.ops.filter(o=>o.op==="mirror").at(-1).data.rows[0].entry.items')==saved['entry']['items']
    print('Touch hold / slide cancellation / release / manual editing / local save passed',flush=True)
    btn('compose').tap()
    btn('mic').tap()
    old=p.evaluate('testBridge.voice.id')
    btn('close').tap()
    voice('cancel')
    btn('compose').tap()
    emit('result','旧会话的内容',old)
    expect(p.locator('#day-plans .dy-plan')).to_have_count(4)
    btn('mic').tap()
    emit('error','麦克风正忙，请稍后再试')
    expect(p.locator('#toast')).to_contain_text('麦克风正忙')
    assert stored()==rows
    assert not p.evaluate('testBridge.errors.length')
    assert not errors, errors
    print('Stale callbacks, microphone errors and unsaved drafts leave stored entries intact',flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),
                              args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl'],headless=True)
    try:
        page=browser.new_page(viewport={'width':1200,'height':848} if args.tablet else {'width':390,'height':844},
                              is_mobile=True,has_touch=True,locale='zh-CN',timezone_id='Asia/Shanghai',
                              service_workers='block',reduced_motion='reduce')
        run(page)
    except Exception:
        print('Page errors:',errors)
        print('Bridge ops:',page.evaluate("window.testBridge?.ops.map(x=>x.op)"))
        print('Visible text:',page.locator('body').inner_text(timeout=2000)[-750:])
        raise
    finally:
        browser.close()
        if archive: archive.close()
