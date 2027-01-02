"""Build-time adapter for a local BT 0.9.45 APK and the arcade shell.

No decompiled sources are inputs. The TV dex and XML resources retain their
original bytes and IDs. aapt2 relocates all of our own IDs BEFORE Java and
DEX compilation. Join the two Android resources tables afterwards so both
components use one ordinary 0x7f package, including on API 26.
"""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import re
import json
import os
from struct import pack, unpack_from, pack_into
from subprocess import check_output
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED

HASH = '6c72fdf9dd758924e94891d245d9d3c600ae33dc02f5132194a3ee71da1322a4'
NS = 'http://schemas.android.com/apk/res/android'
PKG = 'cn.twoplay.arcade'
APPLICATION_ID = PKG + ('.unity' if os.environ.get('DUO_SAND_NATIVE') == '1' else '.watch')
TV = 'com.chinasoul.bt'
# TV resource type IDs. The number of occupied slots is read from its
# type specs (which also include slots removed by the original shrinker).
TYPES = dict(color=5, drawable=7, id=9, integer=10, layout=11, mipmap=12, raw=14, string=15, style=16, xml=18)
ACTIVITIES = ('NativeMain', 'VideoDetail', 'PgcDetail', 'NativePlayer', 'LivePlayer',
              'UpSpace', 'DynamicDetail', 'CastRemote', 'MessageCenter')


def check(ok, msg='Unexpected resource table layout'):
    if not ok:
        raise ValueError(msg)


def u32(buf, at):
    return unpack_from('<I', buf, at)[0]


def chunk(header, data):
    h = bytearray(header)
    pack_into('<I', h, 4, len(header) + len(data))
    return bytes(h) + data


def children(table):
    off = unpack_from('<H', table, 2)[0]
    while off < len(table):
        tag, header, size = unpack_from('<HHI', table, off)
        check(8 <= header <= size <= len(table) - off)
        yield tag, table[off:off+size]
        off += size


class Table:
    def __init__(self, data):
        check(unpack_from('<HHII', data) == (2, 12, len(data), 1))
        self.header = data[:12]
        (t, self.strings), (p, pkg) = children(data)
        check((t, p, u32(pkg, 8), u32(pkg, 268), u32(pkg, 284)) == (1, 512, 127, 288, 0))
        self.package = pkg[:288]
        (t, self.types), (k, self.keys), *sections = children(pkg)
        check(t == k == 1 and u32(pkg, 276) == 288 + len(self.types))
        self.specs = {}
        self.configs = defaultdict(dict)
        for tag, entry in sections:
            kind = entry[8]
            if tag == 0x202:
                check(len(entry) == 16 + 4 * u32(entry, 12))
                self.specs[kind] = entry
            else:
                # Dense 32-bit offset arrays. Do not silently treat newer
                # compact or sparse encodings as regular entries.
                check(tag == 0x201 and entry[9] == 0 and u32(entry, 20) == 64)
                check(84 + 4 * u32(entry, 12) == u32(entry, 16))
                config = entry[20:84]
                check(config not in self.configs[kind])
                self.configs[kind][config] = entry


def join_pool(old, new):
    for pool in (old, new):
        check(unpack_from('<H', pool, 2)[0] == 28)
        check(u32(pool, 12) == u32(pool, 24) == 0)
        check(u32(pool, 16) == 256 and u32(pool, 20) == 28 + u32(pool, 8)*4)
    x, y = u32(old, 20), u32(new, 20)
    head = bytearray(old[:28])
    pack_into('<I', head, 8, u32(old, 8) + u32(new, 8))
    pack_into('<I', head, 20, x+y-28)
    offsets = b''.join(pack('<I', u32(new, i) + len(old)-x) for i in range(28, y, 4))
    return chunk(head, old[28:x] + offsets + old[x:] + new[y:])


def config_bytes(old, new, n, total, keys, strings):
    # All old entries have IDs [0,n), new entries IDs [n,total).
    head = bytearray((old or new)[:84])
    pack_into('<II', head, 12, total, 84 + 4*total)
    offsets = bytearray(b'\xff' * (4*total))
    data = b''
    if old:
        check(u32(old, 12) == n)
        start = u32(old, 16)
        offsets[:4*n] = old[84:start]
        data = old[start:]
    if new:
        check(u32(new, 12) == total and new[84:84+4*n] == b'\xff' * (4*n))
        add = bytearray(new[u32(new, 16):])
        moved = set()
        for i in range(n, total):
            pos = u32(new, 84+4*i)
            if pos == 0xffffffff:
                continue
            pack_into('<I', offsets, 4*i, len(data)+pos)
            if pos in moved:
                continue
            moved.add(pos)
            size, flags, name = unpack_from('<HHI', add, pos)
            check(not (flags & 8) and size in (8, 16))
            pack_into('<I', add, pos+4, name+keys)
            # Rebase pool references only, never resource IDs.
            count = u32(add, pos+12) if flags & 1 else 1
            for j in range(count):
                at = pos + size + (4 + j*12 if flags & 1 else 0)
                check(unpack_from('<H', add, at)[0] == 8)
                if add[at+3] == 3:
                    pack_into('<I', add, at+4, u32(add, at+4)+strings)
        data += add
    return chunk(head, bytes(offsets) + data)


def combine(old, new):
    check(set(new.specs) == set(TYPES.values()) <= set(old.specs))
    blocks = []
    for typ, spec in old.specs.items():
        conf = old.configs[typ]
        if typ not in new.specs:
            blocks.extend([spec, *conf.values()])
            continue
        shell = new.specs[typ]
        n, total = u32(spec, 12), u32(shell, 12)
        check(total > n)
        merged = dict.fromkeys([*conf, *new.configs[typ]])
        head = bytearray(spec[:16])
        pack_into('<HI', head, 10, len(merged), total)
        blocks.append(chunk(head, spec[16:] + shell[16+4*n:]))
        for key in merged:
            blocks.append(config_bytes(conf.get(key), new.configs[typ].get(key),
                                       n, total, u32(old.keys, 8), u32(old.strings, 8)))
    vals = join_pool(old.strings, new.strings)
    # The two launchers have identically named keys. Rename only the
    # shell's private key, keeping the same UTF-8 length and generated ID.
    check(new.keys.count(b'ic_launcher') == 1)
    names = join_pool(old.keys, new.keys.replace(b'ic_launcher', b'duo_desktop'))
    package = bytearray(old.package)
    package[12:268] = new.package[12:268]
    return chunk(old.header, vals + chunk(package, old.types + names + b''.join(blocks)))


# The signed arm64 comic release runs in its own process and resource space.
# Keep dex, native libraries, manifests and art out of the shared class graph.
READER_HASH = '2e20ddb6f384967dc84a7da3c9e43bb9afc35b972207d550c9afd0d065afe119'
READER_ENTRY = 'reader/legado.apk'
FACTORY = PKG+'.ReaderFactory'


CAR_DIGEST='c8c533e19f4e3f0481bb19feaf1ce71f2f86a08ce715a49213955d3d9f394121'


def append_car(source, out):
    # Input is an independently signed package pinned to the original vendor.
    check(source.stat().st_size == 74347825 and sha256(source.read_bytes()).hexdigest()==CAR_DIGEST,
          'Incorrect car module')
    out.write(source,'music/car62.apk',compress_type=ZIP_STORED)
    out.writestr("music/values.arsc", reader_numeric_table(source), compress_type=ZIP_DEFLATED, compresslevel=6)
    with ZipFile(source) as player:
        libs=[n for n in player.namelist() if re.fullmatch(r'lib/arm64-v8a/lib[A-Za-z0-9_.+-]+[.]so',n)]
        check(len(libs)==len(set(libs))==107, 'Unexpected car library layout')
        for name in libs:
            if Path(name).name.startswith(('libpatcher.', 'libkoom-', 'libxcrash', 'libkwai-', 'libxhook_lib.')):
                continue
            payload=player.read(name)
            check(name not in out.NameToInfo and payload[:6]==bytes.fromhex('7f454c460201') and
                  int.from_bytes(payload[18:20],'little')==183, 'Conflict or non-ARM64 library')
            out.writestr(name,payload,compress_type=ZIP_DEFLATED,compresslevel=6)


def add_music(app):
    xml='''<application xmlns:android="http://schemas.android.com/apk/res/android">
        <meta-data android:name="com.netease.cloudmusic.iotsdk.version" android:value="0.4.5.20251120122607" />
        <service android:name="com.netease.cloudmusic.service.AutomotiveService" android:process="cn.twoplay.arcade.unity.music" android:exported="false" android:foregroundServiceType="mediaPlayback"/>
        <provider android:name="cn.twoplay.arcade.CarModule$Bootstrap"
            android:process="cn.twoplay.arcade.unity.music" android:exported="false" android:initOrder="2000"
            android:authorities="cn.twoplay.arcade.unity.music.bootstrap"/>
        <provider android:name="com.tencent.mmkv.MMKVContentProvider" android:process="cn.twoplay.arcade.unity.music"
            android:exported="false" android:authorities="cn.twoplay.arcade.unity.MMKVContentProvider"/>
        <provider android:name="org.xjy.android.treasure.provider.TreasureProvider"
            android:process="cn.twoplay.arcade.unity.music" android:exported="false"
            android:authorities="cn.twoplay.arcade.unity.treasurepreferences"/>
        <provider android:name="com.netease.cloudmusic.iot.common.CarCommonProvider"
            android:process="cn.twoplay.arcade.unity.music" android:exported="false"
            android:authorities="cn.twoplay.arcade.unity.iot.default"/>
        <service android:name="com.netease.cloudmusic.service.PlayService"
            android:exported="false" android:process="cn.twoplay.arcade.unity.music" android:foregroundServiceType="mediaPlayback"/>
        <activity android:name="com.netease.cloudmusic.iot.app.LoadingActivity"
            android:process="cn.twoplay.arcade.unity.music" android:exported="false"/>
        <activity android:name="com.netease.cloudmusic.iot.app.LoadingAudioActivity"
            android:process="cn.twoplay.arcade.unity.music" android:exported="false"/>
        <activity android:name="com.netease.cloudmusic.home.MainActivity"
            android:process="cn.twoplay.arcade.unity.music" android:exported="false"/>
        <activity android:name="com.netease.cloudmusic.activity.CloudMusicRNActivity"
            android:process="cn.twoplay.arcade.unity.music" android:exported="false"
            android:launchMode="singleTask"
            android:configChanges="locale|uiMode|fontScale"
            android:windowSoftInputMode="stateHidden|adjustResize" />
    </application>'''
    for node in ET.fromstring(xml):
        if node.tag!='meta-data':
            check(node.get('{'+NS+'}exported')=='false' and
                  node.get('{'+NS+'}process')==APPLICATION_ID+'.music','Unsafe player entry')
        if node.tag=='activity':
            # Every step, including cold start and consent, follows the same
            # rotation policy. Keep the vendor's RN instance alive: its own
            # configuration handler passes the new dimensions to JS.
            node.set('{'+NS+'}screenOrientation','fullUser')
            changes='{'+NS+'}configChanges'
            resizing='keyboard|keyboardHidden|navigation|orientation|screenLayout|screenSize|smallestScreenSize'
            node.set(changes,'|'.join(filter(None,(node.get(changes),resizing))))
        app.append(node)


def add_reader_components(manifest, app):
    """Internal-only routes for the audited 3.26.34 build. Never import its
    exported readers, replacement launcher, analytics or shared storage roots."""
    a = '{'+NS+'}'
    app.set(a+'appComponentFactory', FACTORY)
    # AndroidX uses a package-private signature permission for dynamically
    # registered non-exported receivers on platforms before Android 13.
    private = APPLICATION_ID+'.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
    manifest.insert(1, ET.Element('permission', {a+'name':private, a+'protectionLevel':'signature'}))
    for name in (private, 'android.permission.USE_BIOMETRIC',
                 'android.permission.ACCESS_WIFI_STATE', 'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
                 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK'):
        manifest.insert(2, ET.Element('uses-permission', {a+'name':name}))

    def component(kind, name, **options):
        attrs = dict(name=name, process=':reader', exported='false', **options)
        return ET.SubElement(app, kind, {a+key:value for key,value in attrs.items()})

    def activity(name, changes='', **options):
        # Use a framework theme during launch. ReaderFactory applies the real
        # activity style after mounting that process's resources.
        if changes:
            options['configChanges'] = changes
        return component('activity', 'io.legado.app.'+name, theme='@android:style/Theme.Material.Light.NoActionBar', **options)

    locale = 'locale|screenLayout|uiMode|layoutDirection'
    rotate = locale+'|orientation|screenSize'
    resize = rotate+'|smallestScreenSize'
    # Upstream MainIntent.createHomeIntent asks PackageManager for the app's
    # front door, including after first setup. Android checks MAIN/INFO first.
    # Only callers within this UID may enter this private reader route. Keep
    # MAIN/LAUNCHER on the hall alone. Never forward arbitrary external extras.
    shelf = activity('ui.main.MainActivity', resize, alwaysRetainTaskState='true',
             windowSoftInputMode='adjustResize', supportsPictureInPicture='true')
    internal = ET.SubElement(shelf, 'intent-filter')
    ET.SubElement(internal, 'action', {a+'name':'android.intent.action.MAIN'})
    ET.SubElement(internal, 'category', {a+'name':'android.intent.category.INFO'})
    activity('ui.welcome.WelcomeActivity', locale, windowSoftInputMode='stateHidden|adjustPan')
    activity('lib.permission.PermissionActivity')
    activity('ui.qrcode.QrCodeActivity', locale, launchMode='singleTask')
    activity('ui.about.CrashReportActivity', locale, launchMode='singleTask', excludeFromRecents='true')
    activity('ui.dict.DictActivity', rotate)
    activity('ui.file.FileManageActivity', rotate)
    activity('receiver.SharedReceiverActivity')
    for name in ('OnLineImport', 'VerificationCode', 'OpenUrlConfirm'):
        activity('ui.association.'+name+'Activity', resize+'|keyboardHidden')
    activity('ui.association.FileAssociationActivity', locale, launchMode='singleTop')

    for mode, services in (
        ('dataSync', ('CacheBook','BookSourceCheck','ExportBook','Download')),
        ('mediaPlayback', ('TTSReadAloud','HttpReadAloud','AudioPlay','VideoPlay')),
    ):
        for name in services:
            component('service', 'io.legado.app.service.'+name+'Service', foregroundServiceType=mode)
    component('receiver', 'io.legado.app.receiver.MediaButtonReceiver')
    component('service', 'androidx.room.MultiInstanceInvalidationService')
    locale_service = component('service', 'androidx.appcompat.app.AppLocalesMetadataHolderService', enabled='false')
    ET.SubElement(locale_service, 'meta-data', {a+'name':'autoStoreLocales', a+'value':'true'})
    camera = component('service', 'androidx.camera.core.impl.MetadataHolderService', enabled='false')
    ET.SubElement(camera, 'meta-data', {
        a+'name':'androidx.camera.core.impl.MetadataHolderService.DEFAULT_CONFIG_PROVIDER',
        a+'value':'androidx.camera.camera2.Camera2Config$DefaultProvider'})

    # Do not register a second androidx.startup.InitializationProvider under
    # the same class name. Initialization belongs to the reader process.
    component('provider', FACTORY+'$Bootstrap', authorities=APPLICATION_ID+'.reader.boot', initOrder='2000')
    files = component('provider', 'androidx.core.content.FileProvider',
                      authorities=APPLICATION_ID+'.fileProvider', grantUriPermissions='true')
    ET.SubElement(files, 'meta-data', {a+'name':'android.support.FILE_PROVIDER_PATHS',
                                      a+'resource':'@xml/reader_file_paths'})


SEEDS_ENTRY = 'reader/sources.json'


def reviewed_supplement(listing):
    """Keep additional MD3 rules separate from the old shelf's pinned URL index."""
    batch = listing['supplement']
    material = json.dumps(batch, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
    check(batch and sha256(material).hexdigest() == listing['supplementSha256'],
          'Supplement changed, repeat search, TOC and chapter checks')
    hosts = {
        'www.diancang.xyz', 'www.51shucheng.net', 'www.classicalchineseliterature.org',
        'www.mingzhuxiaoshuo.com', 'www.txtduo.com', 'www.xiaoshuotxt.com',
        'standardebooks.org', 'etc.usf.edu', 'www.owleyes.org',
        'www.aishuw.com', 'www.biquge7.xyz', 'm.biquge.one', 'www.biquge555.net',
        'm.ttshuba.cc', 'www.gushiji.cc', 'www.poemhunter.com',
        'm.jjwxc.net', 'book.qq.com', 'm.zhulang.com',
        'wap.faloo.com', 'www.hongxiu.com', 'www.readnovel.com',
        'www.xs8.cn', 'www.xxsy.net', 'wenxue.iqiyi.com',
        'so.ihuaben.com', 'www.douhuawenxue.com', 'www.kanshuw.com',
        'www.yunshuzhai.com', 'www.quanwenyuedu.io', 'www.shijiemingzhu.com',
        'www.dushu.com', 'americanliterature.com', 'www.classicbookshelf.com',
        'www.deqitxt.com', 'www.douyinxs.com', 'www.conglianhao.com',
        'www.ttkan.cc', 'www.haogushi8.cc', 'www.huilingtian.com',
        'www.qbxs.net', 'www.999shuba.com', 'm.jcxs.cc',
        'wap.sou78.com', 'www.biquluo.la', 'wap.k798.org',
        'm.lianzaisu.com',
    }
    fields = {'bookSourceName', 'bookSourceUrl', 'bookSourceType', 'enabledCookieJar',
              'enabledExplore', 'searchUrl', 'ruleSearch', 'ruleBookInfo', 'ruleToc', 'ruleContent'}
    # Do not inherit optional executable rules or request metadata from a source list.
    selectors = {
        'ruleSearch': ({'bookList', 'name', 'bookUrl'}, {'author'}),
        'ruleBookInfo': ({'name'}, {'author', 'tocUrl'}),
        'ruleToc': ({'chapterList', 'chapterName', 'chapterUrl'}, {'nextTocUrl'}),
        'ruleContent': ({'content'}, {'nextContentUrl'}),
    }
    for entry in batch:
        row = entry['source']
        url = row['bookSourceUrl']
        check(set(row) == fields and row['bookSourceType'] == 0 and
              row['enabledCookieJar'] is False and row['enabledExplore'] is False,
              'Only plain-text reading sources are supported')
        check(url.startswith('https://') and url[8:] in hosts and row['searchUrl'].startswith(url+'/'),
              'Unreviewed supplemental endpoint')
        for group, (required, optional) in selectors.items():
            block = row[group]
            check(isinstance(block, dict) and required <= set(block) <= required | optional
                  and all(isinstance(v, str) and v.strip() for v in block.values()),
                  'Invalid supplemental rule')
        _, options, raw = row['searchUrl'].partition(',{')
        check(row['searchUrl'].count('{{key}}') == 1, 'Missing search term')
        if options:
            request = json.loads('{' + raw)
            check(isinstance(request, dict) and set(request) <= {'method', 'body', 'charset'}
                  and all(isinstance(v, str) for v in request.values())
                  and request.get('charset', 'utf-8').lower() in ('gbk', 'utf-8')
                  and (request.get('method', 'GET') == 'GET' and 'body' not in request
                       or request.get('method') == 'POST' and '{{key}}' in request.get('body', '')),
                  'Unreviewed request options')
        check(not re.search(r'(?i)@js:|<js|javascript:|webview|@put:|@get:|@set:|\{\{(?!key\}\})',
                            json.dumps(row)), 'Only declarative rules are supported')
        samples = entry['samples']
        check(len({s['query'] for s in samples}) >= 2 and all(
            s['results'] > 0 and s['chapters'] >= 2 and len(s['characters']) >= 2
            and min(s['characters']) > 0 for s in samples), 'Incomplete verification evidence')
        yield row


def native_sources(catalog):
    """Compile only re-tested rules. Preserve the legacy reader's URL index for its saved books."""
    raw = (Path(__file__).resolve().parents[2]/'web/reader-verified.js').read_text('utf-8')
    check(raw.startswith('export default '), 'Unexpected verification list')
    listing = json.loads(raw[15:])
    check(sha256(catalog).hexdigest() == listing['catalogSha256'], 'Source rules changed, recheck them first')
    rules = json.loads(catalog)
    indexes = listing['passed']
    check(indexes and len(indexes)==len(set(indexes)), 'Missing or duplicate verification IDs')
    for i in indexes:
        check(type(i) is int and 1 <= i <= len(rules), 'Unknown verification ID')
    selected = [rules[i-1] for i in indexes]
    selected.extend(reviewed_supplement(listing))
    result = []
    urls = set()
    for row in selected:
        url = row['bookSourceUrl'].lower().rstrip('/')
        check(url.startswith('https://') and url not in urls, 'Invalid or duplicated native source')
        urls.add(url)
        result.append(dict(row, enabled=True, customOrder=len(result)))
    payload = json.dumps(result, ensure_ascii=False, separators=(',',':')).encode('utf-8')
    check(len(payload)<=1024*1024, 'Native source batch too large')
    return payload


def reader_numeric_table(source):
    """Prefer the original reader's dimensions and integers over host drawables.
    IDs and qualifiers come from the already pinned reader APK, which stays intact.
    """
    TYPES = {7: 'dimen', 11: 'integer'}
    API_MIN = 30
    ANY_DPI = 0xfffe
    NONE = 0xffffffff


    def check(ok, message='Unsupported reader resource table'):
        if not ok:
            raise ValueError(message)


    def word(buf, pos):
        return unpack_from('<I', buf, pos)[0]


    def children(data):
        pos = unpack_from('<H', data, 2)[0]
        while pos < len(data):
            tag, header, size = unpack_from('<HHI', data, pos)
            check(8 <= header <= size <= len(data) - pos)
            yield tag, data[pos:pos + size]
            pos += size


    def chunk(header, data):
        return header[:4] + pack('<I', len(header) + len(data)) + header[8:] + data


    def string(pool, idx):
        check(idx < word(pool, 8))
        pos = word(pool, 20) + word(pool, 28 + 4 * idx)
        if word(pool, 16) & 256:
            # Only resource type names and keys are used. They are all ASCII.
            check(pool[pos] < 128 and pool[pos] == pool[pos + 1])
            return pool[pos + 2:pos + 2 + pool[pos]].decode('ascii')
        n = unpack_from('<H', pool, pos)[0]
        check(n < 32768)
        return pool[pos + 2:pos + 2 + n * 2].decode('utf-16le')


    def key_pool(names):
        offsets = bytearray()
        values = bytearray()
        for name in names:
            encoded = name.encode('ascii')
            check(len(encoded) < 128)
            offsets.extend(pack('<I', len(values)))
            values.extend(bytes([len(encoded), len(encoded)]) + encoded + b'\0')
        values.extend(b'\0' * (-len(values) % 4))
        return chunk(pack('<HHIIIIII', 1, 28, 0, len(names), 0, 256, 28 + len(offsets), 0),
                     offsets + values)


    def extract(data):
        check(unpack_from('<HHII', data) == (2, 12, len(data), 1))
        (global_tag, _), (pkg_tag, pkg) = children(data)
        check(global_tag == 1 and pkg_tag == 0x200 and word(pkg, 8) == 0x7f)
        check(word(pkg, 268) == 288 and word(pkg, 284) == 0)
        (type_tag, types), (key_tag, keys), *sections = children(pkg)
        check(type_tag == key_tag == 1 and word(pkg, 276) == 288 + len(types))
        for kind, name in TYPES.items():
            check(string(types, kind - 1) == name)
        specs = {}
        configs = {k: {} for k in TYPES}
        names = {}
        for tag, raw in sections:
            kind = raw[8]
            if kind not in TYPES:
                continue
            count = word(raw, 12)
            if tag == 0x202:  # ResTable_typeSpec
                check(len(raw) == 16 + count * 4)
                specs[kind] = raw
                continue
            # These two pinned types have dense 32-bit offset arrays and scalar entries.
            check(tag == 0x201 and raw[9] == 0 and word(raw, 20) == 64)
            start = word(raw, 16)
            check(start == 84 + count * 4 and count == word(specs[kind], 12))
            mode = bytearray(raw[20:84])
            density, sdk = (unpack_from('<H', mode, p)[0] for p in (14, 24))
            check(density == 0, 'New reader density qualifier needs review')
            mode[14:16] = pack('<H', ANY_DPI)
            mode[24:26] = pack('<H', max(sdk, API_MIN))
            # v28 and default both become v30. Keep the best original value per ID.
            values = configs[kind].setdefault(bytes(mode), {})
            for slot in range(count):
                offset = word(raw, 84 + slot * 4)
                if offset == NONE:
                    continue
                at = start + offset
                check(raw[at:at + 4] == b'\x08\x00\x00\x00')
                value = raw[at + 8:at + 16]
                check(len(value) == 8 and value[3] in (1, 4, 5, 6, 16),
                      'Non-numeric reader resource needs review')
                name = string(keys, word(raw, at + 4))
                key_index = names.setdefault(name, len(names))
                if slot not in values or sdk > values[slot][0]:
                    values[slot] = sdk, pack('<HHI', 8, 0, key_index) + value
        check(specs.keys() == TYPES.keys())
        tables = bytearray()
        for kind, modes in configs.items():
            spec = specs[kind]
            count = word(spec, 12)
            # Maintain all existing configuration flags and add density/version.
            masks = b''.join(pack('<I', word(spec, 16 + slot * 4) | 0x500) for slot in range(count))
            tables.extend(spec[:10] + pack('<H', len(modes)) + spec[12:16] + masks)
            for mode, selected in modes.items():
                entries = bytearray()
                offsets = bytearray()
                for slot in range(count):
                    offsets.extend(pack('<I', len(entries) if slot in selected else NONE))
                    if slot in selected:
                        entries.extend(selected[slot][1])
                header = pack('<HHIBBHII', 0x201, 84, 0, kind, 0, 0, count, 84 + len(offsets))
                tables.extend(chunk(header + mode, offsets + entries))
        package = chunk(pkg[:288], types + key_pool(names) + tables)
        # No strings, drawables, layouts or code in the global value pool.
        return chunk(data[:12], key_pool([]) + package)

    with ZipFile(source) as z:
        return extract(z.read('resources.arsc'))


def append_reader(tmp, source):
    check(APPLICATION_ID == PKG+'.unity', 'Native reader requires the combined package')
    data = source.read_bytes()
    check(sha256(data).hexdigest() == READER_HASH, 'Unexpected Legado comic-arm64-v8a 3.26.34 input')
    with ZipFile(tmp/'combined.apk', 'a') as out:
        check(READER_ENTRY not in out.NameToInfo, 'Duplicate reader archive')
        check(SEEDS_ENTRY not in out.NameToInfo, 'Duplicate reader catalogue')
        seeds = native_sources(out.read('assets/reader/catalog.json'))
        out.writestr(SEEDS_ENTRY, seeds, compress_type=ZIP_DEFLATED, compresslevel=6)
        out.writestr("reader/values.arsc", reader_numeric_table(source), compress_type=ZIP_DEFLATED, compresslevel=6)
        append_car(tmp/"car62.apk",out)
        out.writestr(READER_ENTRY, data, compress_type=ZIP_DEFLATED, compresslevel=6)


def verify_reader(dest, tree):
    with ZipFile(dest) as out:
        check(sha256(out.read("reader/values.arsc")).hexdigest() == "be74aaf431f8457cbe6797c1ac6783d4448c099867b1e1ddfadcd6a0f9bd0635",
              "Unexpected numeric table for reader")
        check(out.namelist().count(SEEDS_ENTRY)==1 and
              out.read(SEEDS_ENTRY)==native_sources(out.read('assets/reader/catalog.json')),
              'Verified native catalogue missing or altered')
        check(b'Lcn/twoplay/arcade/ReaderSeeds;' in out.read('classes.dex'), 'Native seed loader missing')
        check(out.getinfo(READER_ENTRY).compress_type == ZIP_DEFLATED)
        check(sha256(out.read(READER_ENTRY)).hexdigest()==READER_HASH, 'Reader archive corrupted')
        check(not any(n.startswith('assets/') and n.lower().endswith('.apk') for n in out.namelist()),
              'No APK may be served through the WebView')
        shell = out.read('classes.dex')
        for suffix in ('','$Bootstrap'):
            check(('L'+FACTORY.replace('.','/')+suffix+';').encode() in shell,'Reader factory not compiled')
    check('android.intent.category.INFO' in tree, 'Reader internal navigation not declared')
    check("android.permission.USE_BIOMETRIC" in tree, "Reader security preferences need biometric availability checks")
    route = HG_FACTORY if hg_enabled() else FACTORY
    check('android:appComponentFactory(0x' in tree and route in tree and
          FACTORY+'$Bootstrap' in tree and 'io.legado.app.ui.main.MainActivity' in tree)
    check(APPLICATION_ID+'.reader.boot' in tree and APPLICATION_ID+'.fileProvider' in tree)
    check('io.legato.kazusa.fileProvider' not in tree and 'io.legado.app.api.ReaderProvider' not in tree)
    check(len(re.findall(r'android:process\(.*?\)=":reader"', tree))==26, 'Unexpected reader process routes')
    paths = check_output(['aapt2','dump','xmltree','--file','res/xml/reader_file_paths.xml',dest]).decode()
    check(re.findall(r'^ *E: ([^ ]+)',paths,re.M)==['paths','cache-path'] and 'path="reader-share/"' in paths,
          'Reader URI grants must be limited to its private share cache')


HG_ENTRY = 'reader/hongguo.apk'
HG_ACTIVITY = 'com.hongguotv.nativeapp.MainActivity'
HG_FACTORY = PKG+'.HgFactory'


def hg_enabled():
    return bool(os.environ.get('DUO_HG_APK'))


def add_hg(app):
    # Only the upstream Activity is reachable. No update provider, launcher,
    # local network service, receiver, or broad storage permissions.
    a = '{'+NS+'}'
    app.set(a+'appComponentFactory', HG_FACTORY)
    ET.SubElement(app, 'activity', {
        a+'name': HG_ACTIVITY, a+'label': '红果 TV', a+'exported': 'false',
        a+'theme': '@android:style/Theme.Material.NoActionBar',
        a+'enableOnBackInvokedCallback': 'false',
        a+'screenOrientation': '@integer/duo_cinema_orientation',
        a+'configChanges': 'keyboard|keyboardHidden|navigation|orientation|screenLayout|screenSize|smallestScreenSize|uiMode'
    })


def append_hg(tmp, source):
    check(hg_enabled() and APPLICATION_ID==PKG+'.unity', 'Hongguo requires the combined application')
    check(source.is_file() and 0<source.stat().st_size<=16*1024*1024, 'Invalid Hongguo module size')
    data = source.read_bytes()
    digest = sha256(data).hexdigest()
    check(digest==os.environ.get('DUO_HG_SHA256'), 'Hongguo module hash mismatch')
    from io import BytesIO
    with ZipFile(BytesIO(data)) as module:
        check('resources.arsc' in module.NameToInfo and 'AndroidManifest.xml' in module.NameToInfo)
        dex = b''.join(module.read(f) for f in module.namelist() if re.fullmatch(r'classes[0-9]*[.]dex',f))
        for item in ('L'+HG_ACTIVITY.replace('.','/')+';', 'duoPlayer', 'duoOpen', 'duoAdjust',
                     'duoId', 'duoGain', 'duoTheme', 'duoBrowse'):
            check(item.encode() in dex, 'Missing Hongguo API '+item)
    with ZipFile(tmp/'combined.apk','a') as out:
        check(HG_ENTRY not in out.NameToInfo and HG_ENTRY+'.sha256' not in out.NameToInfo)
        out.writestr(HG_ENTRY+'.sha256',digest.encode('ascii'),compress_type=ZIP_STORED)
        out.writestr(HG_ENTRY,data,compress_type=ZIP_DEFLATED,compresslevel=9)


def verify_hg(dest,tree):
    names=re.findall(r'android:name\(0x\w+\)="([^"]+)"',tree)
    check(names.count(HG_ACTIVITY)==1 and HG_FACTORY in tree, 'Missing native Hongguo route')
    with ZipFile(dest) as out:
        check(out.namelist().count(HG_ENTRY)==1 and out.namelist().count(HG_ENTRY+'.sha256')==1)
        digest = sha256(out.read(HG_ENTRY)).hexdigest()
        check(digest==os.environ.get('DUO_HG_SHA256') and digest.encode()==out.read(HG_ENTRY+'.sha256'))
        check(b'Lcn/twoplay/arcade/HgFactory;' in out.read('classes.dex'))


def prepare(tmp, old):
    ET.register_namespace('android', NS)
    tree = ET.parse('android/AndroidManifest.xml')
    manifest = tree.getroot()
    a = '{'+NS+'}'
    app = manifest.find('application')
    check(manifest.get('package') == PKG and app.get(a+'name') is None)
    # Use a separate app ID so removing the short-lived research build
    # never removes game progress from the normal distribution.
    app.set(a+'label', '智齿组合')
    app.set(a+'name', PKG+'.CinemaApplication')
    check(len(app.findall('activity')) == 1 and app.find('activity').get(a+'name') == '.MainActivity')
    check(app.get(a+'usesCleartextTraffic') == 'false')
    # Device lab branch only. No additional exported activity or permission.
    if (os.environ.get('DUO_SAND_NATIVE') == '1' and
            re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+-ci\.[0-9]+', manifest.get(a+'versionName',''))):
        ET.SubElement(manifest, 'instrumentation', {
            a+'name': PKG+'.MediaLabDriver', a+'targetPackage': APPLICATION_ID})
        ET.SubElement(app, 'activity', {
            a+'name': PKG+'.MediaLabActivity', a+'exported': 'false',
            a+'launchMode': 'singleTask', a+'excludeFromRecents': 'true',
            a+'taskAffinity': APPLICATION_ID+'.media_lab',
            a+'configChanges': 'orientation|screenSize|smallestScreenSize|screenLayout|keyboardHidden|keyboard|uiMode|density|navigation|colorMode'})
    for permission in ('ACCESS_NETWORK_STATE', 'WAKE_LOCK'):
        manifest.insert(1, ET.Element('uses-permission', {a+'name': 'android.permission.'+permission}))
    # Retain only in-app TV entry points. There are no extra launchers,
    # exported receivers, LAN services, app installer or storage permissions.
    for name in ACTIVITIES:
        theme = 'NativePlayerTheme' if name in ('NativePlayer', 'LivePlayer', 'UpSpace', 'DynamicDetail') else 'AppTheme'
        activity = ET.SubElement(app, 'activity', {
            a+'name': TV+'.'+name+'Activity', a+'exported': 'false',
            # BT's first-run Exit calls finishAffinity(). Give it a boundary
            # above the lobby, without a new task, process or Recents entry.
            a+'taskAffinity': APPLICATION_ID+'.cinema.bt',
            # BT uses Activity.onBackPressed for its TV navigation. Keep
            # predictive back enabled on our own activity only.
            a+'enableOnBackInvokedCallback': 'false',
            a+'theme': '@*'+TV+':style/'+theme, a+'screenOrientation': '@integer/duo_cinema_orientation',
            a+'configChanges': 'density|smallestScreenSize|screenSize|uiMode|screenLayout|orientation|keyboardHidden|keyboard|locale|layoutDirection|fontScale'
        })
        if name == 'NativeMain':
            activity.set(a+'launchMode', 'singleTop')
    # BT's own in-app cache, stored in the app's private movie directory.
    ET.SubElement(app, 'service', {a+'name': TV+'.OfflineDownloadService', a+'exported':'false'})
    provider = ET.SubElement(app, 'provider', {a+'name': 'androidx.startup.InitializationProvider',
        a+'authorities': APPLICATION_ID+'.androidx-startup', a+'exported': 'false'})
    ET.SubElement(provider, 'meta-data', {a+'name': 'okhttp3.internal.platform.PlatformInitializer',
        a+'value': 'androidx.startup'})
    if os.environ.get('DUO_SAND_NATIVE') == '1':
        add_reader_components(manifest, app)
        add_music(app)
        if hg_enabled(): add_hg(app)
    tree.write(tmp/'AndroidManifest.xml', encoding='utf-8', xml_declaration=True)
    with (tmp/'stable.ids').open('w') as out:
        for line in (tmp/'original.ids').read_text().splitlines():
            key, value = line.split(' = ')
            # aapt2 matches --stable-ids by the renamed resource package.
            # Keep every shell identifier beyond BT's reserved ranges.
            if os.environ.get('DUO_SAND_NATIVE') == '1':
                check(key.startswith(PKG+':'))
                key = APPLICATION_ID+key[len(PKG):]
            tid = TYPES[key.split(':')[1].split('/')[0]]
            eid = u32(old.specs[tid], 12) + (int(value, 16) & 0xffff)
            print(f'{key} = 0x7f{tid:02x}{eid:04x}', file=out)


def assemble(tmp, tv, old):
    with ZipFile(tmp/'app.apk') as shell, ZipFile(tmp/'combined.apk', 'w') as out:
        for entry in shell.infolist():
            data = shell.read(entry)
            if entry.filename == 'resources.arsc':
                data = combine(old, Table(data))
                check(entry.compress_type == ZIP_STORED)
            # LocalSite uses AssetManager streaming, not fd-based access.
            if entry.filename.startswith('assets/flash/ruffle/') and entry.filename.endswith('.wasm'):
                entry.compress_type=ZIP_DEFLATED
            out.writestr(entry, data)
        # The web build only ships a single optimized app.js. The isolated
        # device-lab WebView cannot boot the room client or open real pages.
        # Copy only these standalone, public JS sources into a directory
        # LocalSite refuses to serve. Never include them in normal builds.
        lab = ET.parse(tmp/'AndroidManifest.xml').getroot().find('instrumentation')
        if lab is not None and lab.get('{'+NS+'}name') == PKG+'.MediaLabDriver':
            web = Path(__file__).resolve().parents[2]/'web'
            for name in ('browse-video.js','games/drift/paint.js','games/drift/race.js',
                         'games/drift/sky.js','games/drift/world.js','games/drift/hud.js'):
                path = web/name
                check(path.resolve().is_relative_to(web.resolve()) and not path.is_symlink(), 'Invalid lab asset')
                text = path.read_text(encoding='utf-8')
                check(0<len(text)<128*1024 and '\0' not in text, 'Invalid lab module')
                out.writestr('assets/.lab-media/'+name,text.encode('utf-8'),compress_type=ZIP_DEFLATED,compresslevel=6)
            # Hardware-only test fixture. Expose no general module loader to
            # the WebView. Each dependency below is a reviewed local file.
            def asset(path):
                check(path.is_file() and not path.is_symlink() and
                      path.resolve().is_relative_to(web.parent.resolve()), 'Invalid fixture file')
                s = path.read_text(encoding='utf8')
                check(0 < len(s) < 192*1024 and '\0' not in s, 'Invalid fixture data')
                return s
            def fixture(name, data):
                out.writestr('assets/.lab-media/'+name, data.encode('utf8'),
                             compress_type=ZIP_DEFLATED, compresslevel=6)
            parts = ['games/air/remote','games/drift/race','games/drift/paint',
                     'games/drift/asphalt','games/drift/vista','games/drift/sky',
                     'games/drift/arches','games/drift/world','games/drift/hud','games/drift']
            code, exports = {}, {}
            def bind(m):
                ids, dep = m.groups()
                check(dep in exports and all(re.fullmatch(r'[A-Za-z_]\w*', k)
                                             for k in ids.split(',')), 'Unknown fixture import')
                exports[dep].update(ids.split(','))
                return 'const {' + ids + '} = M.' + dep + ';'
            for rel in parts:
                base = rel.split('/')[-1]
                src = re.sub(r"^import \{([^}]+)\} from '(?:\.\.?/)+(?:\w+/)?(\w+)\.js';?$",
                             bind, asset(web/(rel+'.js')), flags=re.M)
                check(not re.search('^import ', src, re.M), 'Unexpected fixture dependency')
                code[base] = re.sub('^export default ', 'return ', re.sub(r'^export (?=const |function )','',src,flags=re.M),flags=re.M)
                exports[base] = set()
            chunks = ['(function(){ "use strict"; const M={};']
            for label, src in code.items():
                ret = 'return {' + ','.join(sorted(exports[label])) + '}' if label != 'drift' else ''
                chunks.append('M.'+label+'=(()=>{\n'+src+'\n'+ret+'\n})();')
            # Run the real score sheet with fixed local test identities. No
            # player profile, cloud save, lobby, service or partner is loaded.
            platform = asset(web/'platform.js')
            views = asset(web/'views.js')
            chunks.extend(['const game=M.drift,games={drift:game};',
                           next(line[7:] for line in platform.splitlines() if line.startswith('export const esc=')),
                           platform[platform.index('const glyphs='):platform.index('export const logo=')].replace('export function icon','function icon'),
                           'const E=esc,I=icon;',
                           next(line[7:] for line in views.splitlines() if line.startswith('export const button=')),
                           views[views.index('function racingScores('):].replace('export function dialog','function dialog'),
                           asset(web.parent/'tests/K80Drive.js'), '})();'])
            fixture('drive.js','\n'.join(chunks))
            fixture('drive.css',asset(web/'style.css'))
        out.write(tmp/'dex/classes.dex', 'classes.dex')
        check(len(list((tmp/'dex').glob('*.dex'))) == 1)
        for entry in tv.infolist():
            name = entry.filename
            if name in ('classes.dex', 'classes2.dex'):
                name = 'classes2.dex' if name == 'classes.dex' else 'classes3.dex'
            elif not name.startswith(('res/', 'kotlin/', 'assets/tv_launcher', 'META-INF/androidx/annotation/')):
                continue
            check(name not in out.NameToInfo, 'Duplicate archive member ' + name)
            out.writestr(name, tv.read(entry), compress_type=entry.compress_type)


def resources(apk):
    dump = check_output(['aapt2', 'dump', 'resources', apk]).decode()
    groups = {}
    key = None
    for line in dump.splitlines():
        if line.startswith('    resource 0x'):
            key = line.split()[1]
            check(key not in groups, 'Duplicate resource ID '+key)
            groups[key] = [line]
        elif line.startswith('      ') and key:
            groups[key].append(line)
        else:
            key = None
    return groups


def verify(tmp, source, tv, additional=0):
    dest = tmp/'aligned.apk'
    names = resources(source)
    own = resources(tmp/'app.apk')
    check(names.keys().isdisjoint(own))
    content = resources(dest)
    check(len(content) == len(names)+len(own)+additional)
    for key, value in {**names, **own}.items():
        if key in own:
            value = [line.replace('mipmap/ic_launcher', 'mipmap/duo_desktop') for line in value]
        check(content.get(key) == value, 'Mismatched resource '+key)
    with ZipFile(dest) as out:
        check(len(out.namelist()) == len(set(out.namelist())))
        check(out.read('classes2.dex') == tv.read('classes.dex'))
        check(out.read('classes3.dex') == tv.read('classes2.dex'))
        check(out.read('res/raw/duo_ca.pem') == Path('android/res/raw/duo_ca.pem').read_bytes())
        check(out.getinfo('resources.arsc').compress_type == ZIP_STORED)
        for name in tv.namelist():
            if name.startswith('res/'):
                check(out.read(name) == tv.read(name))
    tree = check_output(['aapt2', 'dump', 'xmltree', '--file', 'AndroidManifest.xml', dest]).decode()
    badges = check_output(['aapt2', 'dump', 'badging', dest]).decode()
    check(f"package: name='{APPLICATION_ID}'" in badges)
    check(re.findall(r"launchable-activity: name='([^']+)'", badges) == [PKG+'.MainActivity'])
    check(len(re.findall(r'android:exported\(.*?\)=true', tree)) == 1)
    check('REQUEST_INSTALL_PACKAGES' not in badges and 'EXTERNAL_STORAGE' not in badges)
    check("minSdkVersion:'26'" in badges or "sdkVersion:'26'" in badges)
    check('智齿组合' in badges and '研究版' not in badges and 'CinemaApplication' in tree)
    check('com.chinasoul.bt.OfflineDownloadService' in tree)
    check('0x7f100001' in tree and '0x7f100022' in tree)
    if os.environ.get('DUO_SAND_NATIVE') == '1':
        verify_reader(dest, tree)
        if hg_enabled(): verify_hg(dest,tree)
    print(f'Verified {len(names)} TV and {len(own)} shell resources, two unchanged TV dex files and one launcher.')


if __name__ == '__main__':
    action, folder, src = sys.argv[1:]
    directory = Path(folder)
    source = Path(src)
    if action == 'append-hg':
        append_hg(directory,source)
        sys.exit(0)
    if action == 'append-reader':
        append_reader(directory, source)
        sys.exit(0)
    check(sha256(source.read_bytes()).hexdigest() == HASH, 'Requires the standard 0.9.45 universal.apk')
    with ZipFile(source) as tv:
        old = Table(tv.read('resources.arsc'))
        if action == 'prepare':
            prepare(directory, old)
        elif action == 'assemble':
            assemble(directory, tv, old)
        elif action == 'verify':
            verify(directory, source, tv)
        else:
            raise ValueError(action)
