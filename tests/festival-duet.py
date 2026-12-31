"""Offline, portrait and landscape browser clients using the real StarLink codec.

The simulated transport only delays/clones packets. No server credentials, call,
external assets or personal photos are needed. Run with Playwright + Chromium.
"""
import mimetypes
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

src = Path(__file__).resolve().parents[1] / 'web'
url = 'https://appassets.androidplatform.net/assets/'


def respond(route):
    if not route.request.url.startswith(url):
        return route.abort()
    name = route.request.url[len(url):]
    if name == 'host.html':
        return route.fulfill(content_type='text/html', body=(
            '<iframe id="a" width="360" height="700" src="christmas/index.html"></iframe>'
            '<iframe id="b" width="680" height="360" src="christmas/index.html"></iframe>'
        ))
    path = (src / name).resolve()
    if (path.parent != src / 'christmas' and name != 'star-link.js') or not path.is_file():
        return route.abort()
    route.fulfill(body=path.read_bytes(), content_type=mimetypes.guess_type(name)[0])


with sync_playwright() as w:
    browser = w.chromium.launch(
        executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'),
        args=['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'])
    page = browser.new_page(viewport={'width': 1100, 'height': 780}, has_touch=True)
    page.route('**/*', respond)
    page.set_default_timeout(45000)
    issues = []
    page.on('pageerror', lambda e: issues.append(e.message))
    page.goto(url + 'host.html')
    page.evaluate("""async()=>{
      const {StarLink}=await import('./star-link.js');
      window.h=a.contentWindow; window.g=b.contentWindow;
      let host,peer,closed=false;
      window.exits=0;
      const send=other=>m=>{
        const copy=structuredClone(m);
        setTimeout(()=>{if(!closed)other().receive(copy)},5);
        return true
      };
      h.starScene.bind((op,val)=>{
        if(op==='clear'||op==='share')host.publish(val);
        if(op==='change')host.changed();
        if(op==='exit')exits++
      });
      const rest=[Date.now,()=>0,console.info];
      host=new StarLink(true,h.starScene,send(()=>peer),...rest);
      peer=new StarLink(false,g.starScene,send(()=>host),...rest);
      window.stopAll=()=>{
        closed=true;host.stop();peer.stop();
        h.starScene.close();g.starScene.close()
      }
    }""")

    owner = page.frame_locator('#a')
    guest = page.frame_locator('#b')
    check = page.wait_for_function
    check('g.starScene.year() && h.starScene.year()')
    assert not page.evaluate('!!h.winterScene || !!g.winterScene')
    assert guest.locator('#ny-open').is_disabled()
    for i in [1, 2, 0]:
        owner.locator('#ny-tabs button').nth(i).click()
        check(f'g.starScene.camera()[0]==={i}')
        owner.locator('#ny-open').click()
        guest.locator('#ny-note').wait_for(state='visible')
        assert owner.locator('#ny-message').inner_text() == guest.locator('#ny-message').inner_text()
        owner.locator('#ny-note-close').click()
        guest.locator('#ny-note').wait_for(state='hidden')

    owner.locator('#ny-world').tap(position={'x': 130, 'y': 245})
    check('g.starScene.camera()[6]===1')
    assert page.evaluate('''[6,7,8,9].every(k=>h.starScene.camera()[k]===g.starScene.camera()[k])''')
    owner.locator('#ny-world').dispatch_event('wheel', {'deltaY': -340, 'clientX': 120, 'clientY': 210})
    check('g.starScene.camera()[3]>1')
    assert page.evaluate('h.starScene.dismissLayer()')
    check('g.starScene.camera()[3]===1')
    owner.locator('#ny-clean').click()
    check('g.starScene.camera()[11]===1')
    assert page.evaluate('h.starScene.dismissLayer()')
    check('g.starScene.camera()[11]===0')

    def time_walk():
        owner.locator('#ny-history').click()
        guest.locator('#ny-memory').wait_for(state='visible')
        owner.locator('#ny-xmas').click()
        check('!g.starScene.year() && !h.starScene.year()')

    time_walk()
    owner.locator('#theme').click()
    owner.locator('#themePanel button').nth(1).click()
    check('g.winterScene.camera()[0]===1')
    owner.locator('#album').click()
    owner.locator('#sample').click()
    check("g.document.querySelector('#frames').children.length>0")
    assert page.evaluate("h.starScene.dismissLayer()")
    check('g.starScene.year()')
    assert guest.locator('#frames .photo').count() == 0
    assert owner.locator('#frames .photo').count() == 5
    page.evaluate('window.frozen=h.winterScene.camera()[10]')
    owner.locator('#ny-tabs button').nth(2).click()
    check('g.starScene.camera()[0]===2')
    assert page.evaluate('frozen===h.winterScene.camera()[10]')

    time_walk()
    check("g.document.querySelector('#frames').children.length>0")
    owner.locator('#leave').press('Escape')
    check('g.starScene.year() && h.starScene.year()')
    assert page.evaluate('exits===0 && g.starScene.camera()[0]===2 && !h.starScene.dismissLayer()')
    page.evaluate('stopAll()')
    assert not issues, issues
    browser.close()
print('PASS dual scenes, cards, bursts, zoom, clean, archive, JPEG, pause, re-entry and back')
