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
                if node.get('focused')=='true':
                    rows.append(('#focused-edit', *point))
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

    def documents(self, saving, filename='parcel.txt'):
        # Use only the two system picker packages on the clean offline emulator.
        # Never print the dump, filenames from the system or EditText values.
        _require(filename in ('parcel.txt','atlas.txt'))
        path = '/data/local/tmp/qa-picker.xml'
        menu = False
        selected = False
        for attempt in range(13):
            time.sleep(.7)
            if self.api['foreground']():
                continue
            try:
                self.sh('uiautomator', 'dump', path, soft=True)
                raw = self.api['adb']('exec-out', 'cat', path, soft=True)
            finally:
                self.sh('rm', '-f', path, soft=True)
            try:
                tree = ET.fromstring(raw)
            except (ValueError, ET.ParseError):
                continue
            controls = {}
            for node in tree.iter('node'):
                if node.get('package') not in ('com.android.documentsui','com.google.android.documentsui'):
                    continue
                if node.get('enabled') != 'true':
                    continue
                v = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds',''))
                if not v:
                    continue
                x,y,u,w = map(int,v.groups())
                if not (0 <= x < u <= 540 and 0 <= y < w <= 1200):
                    continue
                for label in ('text','content-desc'):
                    name = node.get(label,'').lower()
                    if name:
                        controls[name] = ((x+u)//2,(y+w)//2)
            target = 'save' if saving else filename
            if target in controls and (not saving or filename in controls):
                self.sh('input','tap',*map(str,controls[target]))
                return
            if menu and 'downloads' in controls and not selected:
                selected=True
                self.sh('input','tap',*map(str,controls['downloads']))
            elif not menu and attempt >= 1:
                for opt in ('show roots','show navigation drawer','open navigation drawer','show locations'):
                    if opt in controls:
                        menu=True
                        self.sh('input','tap',*map(str,controls[opt]))
                        break
        raise RuntimeError('picker timeout')

    def station(self):
        import hashlib
        self.api['isolated']()
        locate = self.api['locate']
        def click(token):
            rows = self.wait(lambda r,s: any(token in k for k,x,y in r))
            key = next(k for k,x,y in rows if token in k)
            self.api['tap'](rows,key)
        def enter(point,value):
            _require(self.api['foreground']() and re.fullmatch('[a-z0-9]+',value))
            self.sh('input','tap',*map(str, point))
            time.sleep(.75)
            self.sh('input','text',value)
            time.sleep(.6)
            if re.search(r'\bmInputShown=true\b', self.sh('dumpsys','input_method')):
                self.sh('input','keyevent','KEYCODE_BACK')
                time.sleep(.65)
        def remove():
            click('删除')
            click('确认删除')
            self.wait(lambda r,s:'还没有待取内容' in s)
        self.step('station-login')
        rows=self.wait(lambda r,s: locate(r,'我的',True))
        self.api['tap'](rows,'我的',True)
        self.api['open_profile_item']('网盘与中转')
        fields=lambda r: [(x,y) for k,x,y in r if k=='#edit']
        rows=self.wait(lambda r,s: len(fields(r))==2 and locate(r,'登录'))
        enter(fields(rows)[0],'offline')
        rows=self.wait(lambda r,s: len(fields(r))==2 and 'offline' in s)
        enter(fields(rows)[1],os.environ['QA_OPENLIST'])
        self.api['tap'](self.wait(lambda r,s: locate(r,'登录')), '登录')
        self.step('station-text')
        rows=self.wait(lambda r,s: '还没有待取内容' in s and (fields(r) or locate(r,'中转文字')))
        enter((fields(rows) or [locate(rows,'中转文字')])[0],'letters161')
        click('发送文字')
        self.step('station-preview')
        rows=self.wait(lambda r,s: any('文字·' in ''.join(k.split()) for k,x,y in r))
        self.api['tap'](rows,next(k for k,x,y in rows if '文字·' in ''.join(k.split())))
        self.wait(lambda r,s: 'letters161' in s and '删除' in s)
        self.step('station-remove-text')
        remove()
        print('PASS Android staged sign-in, text send, preview and removal',flush=True)
        self.step('station-document')
        sample=Path('parcel.txt')
        data=(b'ChromiumOpenList\n'*126000)+b'Android\n'
        sample.write_bytes(data)
        target='/sdcard/Download/parcel.txt'
        self.api['adb']('push',str(sample),target)
        self.sh('am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE','-d','file://'+target)
        time.sleep(1.5)
        click('选文件发送')
        self.documents(False)
        self.step('station-upload')
        click('parcel.txt')
        self.sh('mv',target,'/sdcard/Download/earlier.txt')
        self.step('station-save-picker')
        click('另存为')
        self.documents(True)
        self.step('station-download')
        digest=hashlib.sha256(data).hexdigest()
        for attempt in range(65):
            if self.api['foreground']() and self.sh('sha256sum',target,soft=True).startswith(digest):
                break
            time.sleep(.5)
        else:
            raise RuntimeError('missing receipt')
        self.step('station-remove-file')
        click('parcel.txt')
        remove()
        self.alive()
        self.api['isolated']()
        print('PASS actual Android documents provider, multi-chunk file, byte match, confirmed delete, same process',flush=True)

        self.drive(digest)

    def drive(self, digest):
        # All fixture names are synthetic. Match the visible control, not
        # the top-level heading, an action menu or the "more" button.
        self.api['isolated']()
        locate=self.api['locate']
        def click(label, entry=False):
            def key(rows):
                if locate(rows,label):return label
                if entry:
                    return next((k for k,_,_ in rows if k.startswith(label)
                                 and '更多操作' not in k),None)
            rows=self.wait(lambda r,s:key(r) is not None)
            self.api['tap'](rows,key(rows))
        def name(value,rename=False):
            _require(value in ('atlas.txt','archive'))
            rows=self.wait(lambda r,s:locate(r,'#focused-edit') or
                           (locate(r,'#edit') and locate(r,'保存' if rename else '创建')))
            if not locate(rows,'#focused-edit'):
                _require(sum(k=='#edit' for k,x,y in rows)==1)
                self.api['tap'](rows,'#edit')
            _require(self.api['foreground']())
            if rename:
                # The UI preselects the stem only. Replace the entire
                # synthetic name explicitly, including its .txt suffix.
                self.sh('input','keyevent','KEYCODE_MOVE_END',*(['KEYCODE_DEL']*len('parcel.txt')))
            self.sh('input','text',value)
            time.sleep(.55)
            if re.search(r'\bmInputShown=true\b',self.sh('dumpsys','input_method')):
                self.sh('input','keyevent','KEYCODE_BACK')
                time.sleep(.55)
            self.wait(lambda r,s:value in s)
            click('保存' if rename else '创建')
        self.step('drive-vault')
        click('网盘')
        click('vault',True)
        self.step('drive-preview')
        click('note.txt',True)
        click('预览')
        self.wait(lambda r,s:'aurora-pocket' in s and locate(r,'返回'))
        click('返回')
        click('关闭')
        self.step('drive-mkdir')
        click('新建文件夹')
        name('archive')
        self.wait(lambda r,s:'archive' in s and 'note.txt' in s)
        print('PASS private disk root, subfolder listing, preview and create folder',flush=True)
        self.step('drive-upload')
        # Reuse the native station receipt, previously verified byte for byte.
        click('上传')
        self.documents(False)
        self.step('drive-rename')
        click('parcel.txt',True)
        click('重命名')
        name('atlas.txt',True)
        self.wait(lambda r,s:'atlas.txt' in s and 'parcel.txt' not in s and 'note.txt' in s)
        self.step('drive-download')
        target='/sdcard/Download/atlas.txt'
        _require(not self.sh('ls',target,soft=True))
        click('atlas.txt',True)
        click('下载')
        self.documents(True,'atlas.txt')
        for _ in range(65):
            self.alive()
            if self.api['foreground']() and self.sh('sha256sum',target,soft=True).startswith(digest):
                break
            time.sleep(.5)
        else:
            raise RuntimeError('drive receipt mismatch')
        print('PASS disk upload, full rename and native DocumentsUI download with identical bytes',flush=True)
        self.step('drive-move')
        click('atlas.txt',True)
        click('移动')
        click('archive',True)
        click('移动到这里')
        self.wait(lambda r,s:'archive' in s and 'note.txt' in s and 'atlas.txt' not in s)
        click('archive',True)
        self.wait(lambda r,s:'atlas.txt' in s and 'note.txt' not in s and locate(r,'vault'))
        self.step('drive-to-station')
        click('atlas.txt',True)
        click('转到中转站')
        click('确认中转')
        click('中转站')
        click('atlas.txt',True)
        self.step('station-to-drive')
        click('存到网盘')
        # Folder picker starts in /vault/archive. Choose the parent
        # breadcrumb to avoid overwriting the still-existing original.
        click('vault')
        self.wait(lambda r,s:'archive' in s and locate(r,'保存到这里'))
        click('保存到这里')
        self.step('station-remove-copy')
        self.wait(lambda r,s:'待取内容' in s and 'atlas.txt' in s)
        click('atlas.txt',True)
        click('删除')
        click('确认删除')
        self.wait(lambda r,s:'还没有待取内容' in s)
        self.step('drive-both-copies')
        click('网盘')
        self.wait(lambda r,s:'atlas.txt' in s and locate(r,'vault'))
        click('vault')
        self.wait(lambda r,s:all(x in s for x in ('archive','note.txt','atlas.txt')))
        self.alive()
        self.api['isolated']()
        print('PASS move to subfolder, transfer and keep to parent, delete only staged copy, both disk files remain',flush=True)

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
        driver.station()
    except (Exception, SystemExit):
        # Never show exception strings, shell arguments or captured app content.
        raise SystemExit('FAIL transfer ' + (driver.stage if driver else 'reader')) from None


if __name__ == '__main__':
    main()
