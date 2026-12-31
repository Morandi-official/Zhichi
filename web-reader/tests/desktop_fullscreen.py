"""Smoke-test the real desktop drivers on disposable runners. No user session."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import platform
import threading
import time
from selenium import webdriver
from selenium.webdriver.common.actions.action_builder import ActionBuilder
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as expect
from selenium.webdriver.support.ui import WebDriverWait

ROOT = Path(__file__).resolve().parents[2] / 'legado-web/dist'
BOOK = dict(id='fixture', name='样本', author='样本作者', source=1, url='local-book',
            chapter=0, position=0, title='第一章', total=1, updated=1, bookmarks=[])
STATE = dict(user='offline', revision=1, state=dict(settings={'source':1}, shelf=[BOOK]),
             sources=[dict(id=1, name='本机', host='example.org')])
CHAPTERS = [{'name':'第一章','url':'local-chapter'}]
TEXT = '\n'.join('第%d段，书架和正文之间可以直接切换全屏。'%i for i in range(1, 100))


class TestServer(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def data(self, value):
        body = json.dumps(value).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/read/api/session':
            return self.data(STATE)
        if not self.path.startswith('/read/'):
            return self.send_error(404)
        self.path = self.path[5:]
        return super().do_GET()

    def do_POST(self):
        self.rfile.read(min(int(self.headers.get('Content-Length','0')), 20000))
        data={'/read/api/toc':dict(chapters=CHAPTERS), '/read/api/chapter':dict(text=TEXT),
              '/read/api/save':STATE}
        if self.path not in data:
            return self.send_error(404)
        self.data(data[self.path])


def test(driver, url):
    print(driver.capabilities['browserName'], driver.capabilities['browserVersion'], flush=True)
    # Some Windows runners stall on the first setWindowRect before even
    # navigating. Set Edge's initial viewport on its command line instead.
    if platform.system() == 'Darwin':
        driver.set_window_size(1100, 720)
    wait = WebDriverWait(driver, 12)
    def click(selector):
        wait.until(expect.element_to_be_clickable((By.CSS_SELECTOR,selector))).click()

    def expanded():
        return driver.execute_script('return !!(document.fullscreenElement||document.webkitFullscreenElement)')

    driver.get(url)
    wait.until(expect.element_to_be_clickable((By.CSS_SELECTOR,'.fullscreen-toggle')))
    driver.execute_script('''
        window.probe = [document.fullscreenEnabled, document.webkitFullscreenEnabled,
                       document.visibilityState, document.hasFocus(), innerWidth, innerHeight]
        for (const key of ['click','fullscreenerror','fullscreenchange','webkitfullscreenchange']) {
            document.addEventListener(key, e => {
               probe.push([key, e.isTrusted, navigator.userActivation?.isActive,
                !!(document.fullscreenElement || document.webkitFullscreenElement), innerWidth, innerHeight])
            }, true)
        }
    ''')
    click('.fullscreen-toggle')
    time.sleep(2)
    print('Browser fullscreen events',driver.execute_script('return probe'),flush=True)
    if not expanded():
        print('Immersive selected',driver.execute_script('return document.querySelector(".fullscreen-toggle").getAttribute("aria-pressed")'), flush=True)
        # Isolate a browser or driver rejection from the production handler.
        if platform.system() != 'Darwin':
            raise AssertionError('Edge did not enter native fullscreen')
        success=None
        for method,target in [('webkitRequestFullscreen','html'), ('requestFullscreen','html'),('requestFullscreen','body'),('requestFullscreen','#app')]:
            driver.get(url+'?try='+method+target.replace('#',''))
            wait.until(expect.element_to_be_clickable((By.CSS_SELECTOR,'.fullscreen-toggle')))
            available=driver.execute_script('''
                const [method,target] = arguments
                const element = document.querySelector(target)
                if (!element[method]) return false
                window.events=[]
                for (const key of ['fullscreenchange','webkitfullscreenchange','fullscreenerror','webkitfullscreenerror']) {
                    document.addEventListener(key, e=>events.push([key, !!(document.fullscreenElement||document.webkitFullscreenElement)]))
                }
                const control=document.createElement('button')
                control.id='fixture'
                control.style='position:fixed;left:10px;top:5px;z-index:50000'
                control.innerText='Test'
                document.body.append(control)
                control.onclick=async()=>{
                    try {
                        const result=element[method]()
                        events.push([method,target,typeof result])
                        await result
                        events.push(['complete',navigator.userActivation?.isActive])
                    } catch(e) { events.push([method,e.name,e.message,navigator.userActivation?.isActive]) }
                }
                return true
            ''',method,target)
            if available:
                time.sleep(.9)
                click('#fixture')
                time.sleep(1.6)
                print('Direct browser API',method,target,expanded(),driver.execute_script('return events'),flush=True)
                if expanded():
                    success=method
                    break
        if success:
            raise AssertionError('Use working native method '+success)
        # Without system fullscreen, the app must still let the user read,
        # navigate and exit the focused layout in the automated window.
        driver.get(url+'?fallback=1')
        click('.fullscreen-toggle')
        wait.until(lambda _: driver.find_element(By.CSS_SELECTOR,'.fullscreen-toggle').get_attribute('aria-pressed')=='true')
    native=expanded()
    def is_full():
        return expanded() if native else driver.find_element(By.CSS_SELECTOR,'.fullscreen-toggle').get_attribute('aria-pressed')=='true'
    label='native' if native else 'immersive fallback'
    click('.book')
    wait.until(expect.visibility_of_element_located((By.CSS_SELECTOR,'.paragraph-text')))
    assert is_full()
    print('PASS',label,'fullscreen on shelf and route to chapter',flush=True)

    def toolbar():
        if not any(b.is_displayed() for b in driver.find_elements(By.CSS_SELECTOR,'.fullscreen-toggle')):
            actions = ActionBuilder(driver)
            x, y = driver.execute_script("return [Math.floor(innerWidth/2), Math.floor(innerHeight/2)]")
            actions.pointer_action.move_to_location(x, y)
            actions.pointer_action.click()
            actions.perform()
        wait.until(expect.visibility_of_element_located((By.CSS_SELECTOR,'.fullscreen-toggle')))
        time.sleep(.35)

    toolbar()
    click('.fullscreen-toggle')
    wait.until(lambda _: not is_full(), 'failed to exit fullscreen')
    time.sleep(.5)
    toolbar()
    click('.fullscreen-toggle')
    wait.until(lambda _: is_full(), 'chapter did not enter native fullscreen')
    print('PASS',label,'fullscreen exit and reentry in reader',flush=True)


if __name__ == '__main__':
    assert (ROOT/'index.html').is_file()
    with ThreadingHTTPServer(('127.0.0.1',0), partial(TestServer,directory=str(ROOT))) as http:
        threading.Thread(target=http.serve_forever,daemon=True).start()
        try:
            if platform.system() == 'Darwin':
                driver = webdriver.Safari()
            else:
                opts = webdriver.EdgeOptions()
                opts.add_argument('--headless=new')
                opts.add_argument('--window-size=1100,720')
                opts.add_argument('--disable-background-networking')
                driver = webdriver.Edge(options=opts)
            with driver:
                test(driver,'http://127.0.0.1:%d/read/'%http.server_port)
        finally:
            http.shutdown()
