"""One synthetic, isolated AVD. No credentials accepted on the command line."""
import contextlib
import io
import os
from pathlib import Path
import re
import runpy
import time
from xml.etree import ElementTree as ET


def _reader():
    here = Path(__file__).resolve().parent
    return runpy.run_path(str(next(p / 'reader-check.py' for p in (here, here / 'ci')
                                    if (p / 'reader-check.py').is_file())))


def _require(condition):
    if not condition:
        raise RuntimeError('check failed')


class Transfer:
    def __init__(self, api):
        self.api = api
        self.sh = api['sh']
        self.app = api['APP']
        self.pid = ''
        self.stage = 'guard'

    def step(self, name):
        self.stage = name
        print('CHECK transfer', name, flush=True)

    def launch(self):
        self.api['isolated']()
        self.sh('input', 'keyevent', 'KEYCODE_WAKEUP')
        self.sh('wm', 'dismiss-keyguard')
        self.sh('am', 'start', '-W', '-a', 'android.intent.action.MAIN',
                '-c', 'android.intent.category.LAUNCHER', '-f', '0x10200000',
                '-n', self.api['MAIN'])
        self.pid = self.sh('pidof', self.app)
        _require(re.fullmatch(r'[0-9]+', self.pid))

    def alive(self):
        _require(self.pid == self.sh('pidof', self.app, soft=True))

    def snapshot(self):
        # Retain the EditText marker even when WebView exposes no placeholder.
        if not self.api['foreground']():
            return []
        path = '/data/local/tmp/qa-transfer-' + str(time.monotonic_ns()) + '.xml'
        try:
            self.sh('uiautomator', 'dump', path, soft=True)
            raw = self.api['adb']('exec-out', 'cat', path, soft=True)
        finally:
            self.sh('rm', '-f', path, soft=True)
        try:
            tree = ET.fromstring(raw)
        except (ET.ParseError, ValueError):
            return []
        rows = []
        for node in tree.iter('node'):
            if node.get('enabled') != 'true':
                continue
            bounds = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
            if not bounds:
                continue
            x, y, u, v = map(int, bounds.groups())
            if not (0 <= x < u <= 540 and 0 <= y < v <= 1200):
                continue
            point = ((x+u)//2, (y+v)//2)
            if node.get('package') == 'android' and node.get('resource-id') == 'android:id/ok':
                if node.get('text') == 'Got it' and tree.find(
                        ".//node[@package='android'][@text='Viewing full screen']") is not None:
                    self.sh('input', 'tap', *map(str, point))
                    return []
            if node.get('package') != self.app:
                continue
            if node.get('class') == 'android.widget.EditText':
                rows.append(('#edit', *point))
            for key in ('text', 'content-desc'):
                value = node.get(key, '').strip()
                if value:
                    rows.append((value, *point))
        return rows

    def wait(self, condition, limit=40):
        end = time.monotonic() + limit
        while time.monotonic() < end:
            self.alive()
            rows = self.snapshot()
            if rows and condition(rows, self.api['compact'](rows)):
                self.alive()
                return rows
            time.sleep(.45)
        raise RuntimeError('ui timeout')

    def submit(self, rows, value, replace=False):
        locate = self.api['locate']
        label = next(k for k in ('#edit', '换机码', '12 位换机码') if locate(rows, k))
        self.api['tap'](rows, label)
        self.alive()
        _require(self.api['foreground']())
        if replace:
            self.sh('input', 'keyevent', 'KEYCODE_MOVE_END', *(['KEYCODE_DEL'] * 12))
        self.sh('input', 'text', value)
        time.sleep(.5)
        # Dismiss only a visible IME. Never send BACK to the activity itself.
        ime = self.sh('dumpsys', 'input_method')
        if re.search(r'\bmInputShown=true\b', ime):
            self.sh('input', 'keyevent', 'KEYCODE_BACK')
            time.sleep(.55)
        rows = self.wait(lambda r, s: value.upper() in s.upper() and locate(r, '确认绑定'), 18)
        self.api['tap'](rows, '确认绑定')

    def verify_identity(self, cold=False):
        locate = self.api['locate']
        self.step('cold-hall' if cold else 'automatic-hall')
        def hall(rows, text):
            _require('继续进入' not in text)
            return (all(locate(rows, k, True) for k in self.api['LABELS']) and
                    locate(rows, '建房') and locate(rows, '加入房间') and
                    '使用换机码' not in text and '正在进入智齿组合' not in text)
        rows = self.wait(hall)
        self.api['tap'](rows, '我的', True)
        self.step('cold-identity' if cold else 'bound-identity')
        rows = self.wait(lambda r, s: '我的足迹' in s and '松果红茶' in s and locate(r, '大厅', True))
        self.api['tap'](rows, '大厅', True)
        self.wait(hall)
        self.api['isolated']()

    def run(self, value):
        self.api['guard']()
        _require(re.fullmatch('[a-zA-Z0-9]{12}', value))
        self.step('fresh-install')
        self.launch()
        rows = self.wait(lambda r, s: '请输入原账号的换机码' in s and '确认绑定' in s)
        self.step('wrong-submit')
        wrong = value[:-1] + ('B' if value[-1].upper() == 'A' else 'A')
        self.submit(rows, wrong)
        self.step('wrong-retained')
        rows = self.wait(lambda r, s: '未能绑定' in s and '确认绑定' in s)
        _require(wrong.upper() in self.api['compact'](rows).upper())
        print('PASS transfer wrong grant rejected and retained', flush=True)
        self.step('correct-submit')
        self.submit(rows, value, replace=True)
        self.verify_identity()
        print('PASS transfer automatic entry and expected identity without restart', flush=True)
        self.step('explicit-restart')
        before = self.pid
        self.sh('am', 'force-stop', self.app)
        _require(not self.sh('pidof', self.app, soft=True))
        self.launch()
        _require(self.pid != before)
        self.verify_identity(cold=True)
        print('PASS transfer same identity after explicit cold restart', flush=True)


def main(api=None):
    driver = None
    try:
        if api is None:
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                api = _reader()
        driver = Transfer(api)
        driver.run(os.environ['QA_GRANT'])
    except (Exception, SystemExit):
        # Never show exception strings, shell arguments or captured app content.
        raise SystemExit('FAIL transfer ' + (driver.stage if driver else 'reader')) from None


if __name__ == '__main__':
    main()
