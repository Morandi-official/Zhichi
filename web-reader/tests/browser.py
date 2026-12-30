"""Local HTTPS integration test. No external test data, users or servers."""
import hashlib
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import engine, reader, serve

URL = 'https://127.0.0.1:18443'
PORT = 19318


class Fiction:
    SourceError = engine.SourceError
    sources = staticmethod(engine.sources)

    @staticmethod
    def search(source, key):
        return [dict(name=key, author='合成作者', url=f'https://fiction.invalid/{source}/book')]

    @staticmethod
    def toc(source, url):
        return [dict(name=f'第{i}章 山居', url=f'{url}/{i}') for i in range(1, 181)]

    @staticmethod
    def chapter(source, url):
        return '山间有一座小小的书房，窗外有风吹过。\n' * 90


def browser(browser_type):
    if browser_type.name == 'chromium':
        return browser_type.launch(executable_path=shutil.which('chromium'),
                                   args=['--disable-background-networking'])
    # The Linux WPE launcher resets LD_LIBRARY_PATH. Retain libraries from
    # a user-supplied sysroot without modifying the downloaded WebKit files.
    w = Path(browser_type.executable_path).parent / 'minibrowser-wpe'
    if (w / 'bin/MiniBrowser').exists() and os.getenv('LD_LIBRARY_PATH'):
        env = dict(os.environ, WEBKIT_EXEC_PATH=str(w / 'bin'),
                   WEBKIT_INJECTED_BUNDLE_PATH=str(w / 'lib'),
                   WEBKIT_INSPECTOR_RESOURCES_PATH=str(w / 'share'),
                   LD_LIBRARY_PATH=f"{w}/lib:{w}/sys/lib:" + os.environ['LD_LIBRARY_PATH'])
        return browser_type.launch(executable_path=w / 'bin/MiniBrowser', env=env)
    return browser_type.launch()


def test(bt, uid, code, lib):
    b = browser(bt)
    try:
        print('Testing', bt.name, b.version, flush=True)
        ctx = b.new_context(viewport={'width': 390, 'height': 844},
                            is_mobile=True, has_touch=True, ignore_https_errors=True)
        page = ctx.new_page()
        page.set_default_timeout(9000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('response', lambda r: print('Unexpected HTTP', r.status, r.url)
                if r.status >= 400 and not (r.status == 401 and r.url.endswith('/session')) else None)
        page.goto(URL + '/read/')
        page.locator('#pass').fill(('读者一  ' if uid==1 else '') + code[:8].lower() + '-' + code[8:])
        page.locator('#enter').click()
        page.locator('.chip').click()
        expect(page.locator('#sheet .row')).to_have_count(74)
        page.locator('#sheet .row').nth(1).click()
        page.get_by_placeholder('搜索书名').fill('山间书房')
        page.locator('.go').click()
        page.locator('#results .row').first.click()
        page.get_by_text('开始阅读').click()
        expect(page.locator('#prose p')).to_have_count(90)
        page.locator('.bottom [aria-label=下一章]').click()
        expect(page.locator('.chapter h1')).to_have_text('第2章 山居')
        page.evaluate('scrollTo(0,1800)')
        page.wait_for_timeout(360)
        page.locator('#bookmark').click()
        page.get_by_text('目录', exact=True).click()
        page.get_by_text('书签', exact=True).click()
        expect(page.locator('#sheet .scroll')).to_contain_text('第2章 山居')
        page.locator('#sheet button[aria-label=关闭]').click()
        page.get_by_text('设置', exact=True).click()
        page.get_by_label('夜间').click()
        page.get_by_label('增大字号').click()
        page.locator('#sheet button[aria-label=关闭]').click()
        for _ in range(50):
            state = lib.session(uid)['state']
            if state['settings'].get('size') == 21 and state['shelf'][0]['bookmarks']:
                break
            page.wait_for_timeout(100)
        saved = state['shelf'][0]
        assert state['settings']['theme'] == 'ink' and state['settings']['size'] == 21
        assert saved['source'] == 56 and saved['chapter'] == 1 and saved['progress'] > .01
        assert len(saved['bookmarks']) == 1
        page.reload()
        page.locator('.hero').click()
        expect(page.locator('.chapter h1')).to_have_text('第2章 山居')
        expect(page.locator('html')).to_have_attribute('data-theme', 'ink')
        page.wait_for_function('scrollY > 0')
        page.set_viewport_size({'width': 844, 'height': 390})
        page.wait_for_timeout(400)
        ratio = page.evaluate('scrollY/(document.documentElement.scrollHeight-innerHeight)')
        assert abs(ratio - saved['progress']) < .03, (ratio, saved['progress'])
        page.locator('button[aria-label=返回]').click()
        page.locator('button[aria-label=我的书房]').click()
        page.get_by_text('退出登录').click()
        expect(page.locator('#gate')).to_be_visible()
        page.reload()
        expect(page.locator('#enter')).to_be_enabled()
        expect(page.locator('#gate')).to_be_visible()
        assert lib.session(uid)['state']['shelf'][0]['bookmarks'] == saved['bookmarks']
        assert not errors, errors
        print('PASS', bt.name, 'login/source/search/toc/chapter/mark/save/reload/rotate/logout', flush=True)
    finally:
        b.close()


def main():
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        keys = [secrets.token_hex(8).upper() for _ in range(2)]
        config = dict(users=[hashlib.sha256(k.encode()).hexdigest() for k in keys],
                      links=secrets.token_hex(32))
        lib = reader.Library(root, config, Fiction())
        subprocess.run(['openssl', 'req', '-newkey', 'rsa:2048', '-x509', '-nodes',
                        '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1',
                        '-keyout', str(root / 'web.key'), '-out', str(root / 'web.pem')],
                       check=True, stderr=subprocess.DEVNULL)
        env = dict(PATH=os.environ['PATH'], CREDENTIALS_DIRECTORY=directory, READER_ORIGIN=URL,
                   READER_PORT=str(PORT), GATEWAY_BIND='127.0.0.1')
        server = serve.Service(PORT, URL, lib)
        th = threading.Thread(target=server.serve_forever, daemon=True)
        th.start()
        try:
            with subprocess.Popen(['node', 'gateway.mjs'], cwd=ROOT, env=env) as gateway:
                try:
                    for _ in range(80):
                        assert gateway.poll() is None, 'gateway stopped'
                        try:
                            with socket.create_connection(('127.0.0.1', 18443), timeout=.3):
                                break
                        except OSError:
                            time.sleep(.1)
                    else:
                        raise RuntimeError('gateway did not start')
                    with sync_playwright() as p:
                        test(p.webkit, 1, keys[0], lib)
                        test(p.chromium, 2, keys[1], lib)
                finally:
                    gateway.terminate()
        finally:
            server.shutdown()
            server.server_close()
            th.join()


if __name__ == '__main__':
    main()
