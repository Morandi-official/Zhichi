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
    driver.set_window_size(1100, 720)
    wait = WebDriverWait(driver, 12)
    def click(selector):
        wait.until(expect.element_to_be_clickable((By.CSS_SELECTOR,selector))).click()

    def expanded():
        return driver.execute_script('return !!(document.fullscreenElement||document.webkitFullscreenElement)')

    driver.get(url)
    click('.fullscreen-toggle')
    wait.until(lambda _: expanded(), 'shelf did not enter native fullscreen')
    click('.book')
    wait.until(expect.visibility_of_element_located((By.CSS_SELECTOR,'.paragraph-text')))
    assert expanded()
    print('PASS native fullscreen on shelf and route to chapter',flush=True)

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
    wait.until(lambda _: not expanded(), 'failed to exit fullscreen')
    time.sleep(.5)
    toolbar()
    click('.fullscreen-toggle')
    wait.until(lambda _: expanded(), 'chapter did not enter native fullscreen')
    print('PASS native fullscreen exit and reentry in reader',flush=True)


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
                opts.add_argument('--disable-background-networking')
                driver = webdriver.Edge(options=opts)
            with driver:
                test(driver,'http://127.0.0.1:%d/read/'%http.server_port)
        finally:
            http.shutdown()
