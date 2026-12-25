"""Offline, version-pinned XT integration for the private BT build.

Only the upstream APK and the Smali tools bundled with jadx are inputs.
No decompiled source tree, accounts, or downloadable code are used.
"""
from collections import Counter
from hashlib import sha256
import importlib.util
from pathlib import Path
import re
from struct import unpack_from, pack_into, pack
import subprocess
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED

spec = importlib.util.spec_from_file_location('bt', Path(__file__).resolve().parents[1]/'bt/package.py')
bt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bt)
check, u32, chunk = bt.check, bt.u32, bt.chunk
XT = 'com.chinasoul.xt.'
SCREENS = {'NativeMain': 0, 'WebViewLogin': 0, 'AuthorProfile': 0, 'NoteDetail': 1,
           'HongguoDetail': 1, 'HongguoPlayer': 1}
THEMES = {XT + k + 'Activity': 0x7f0f0000 + v for k, v in SCREENS.items()}
APK = '964fb57ec15c24ef4e84cb5f44334a8b569a38ef439a034c99761e1dd2416da1'
JADX = '31d8d8add65e5c7fcc130c9acc006a45466a1345155d722fb6577e0975136ecf'
RUNTIME = 'Lcn/twoplay/arcade/XtRuntime'
# Relocate the whole TV library graph. The Chromium boundary interfaces
# communicate with Android's WebView by their binary names and do not
# collide with BT. Keep the original okhttp resource package as well.
LIBRARIES = ('a/', 'androidx/', 'android/support/', 'com/bumptech/', 'j$/')
TYPES = {**{i:i for i in range(3,14)}, 14:15, 15:16, 17:18}
ASSETS = {'assets/xhs_emoji.json', 'assets/hg_emoji.json', 'assets/hg_emoji.png',
          'okhttp3/internal/publicsuffix/publicsuffixes.gz'}


def prepare(tmp, base):
    bt.prepare(tmp,base)
    path = tmp/'AndroidManifest.xml'
    tree = ET.parse(path)
    app = tree.getroot().find('application')
    a = '{'+bt.NS+'}'
    main = next(t for t in app.findall('activity') if t.get(a+'name')==bt.TV+'.NativeMainActivity')
    for name in THEMES:
        attrs = dict(main.attrib)
        attrs.pop(a+'taskAffinity', None)  # Exit isolation belongs to BT alone.
        attrs[a+'name'] = name
        if name != XT+'NativeMainActivity':
            attrs.pop(a+'launchMode')
        # Use this theme as a placeholder. Fill the final XT IDs after
        # aapt2 determines the sizes of all preceding type tables.
        ET.SubElement(app, 'activity', attrs)
    tree.write(path, encoding='utf-8', xml_declaration=True)


def u16(data, off):
    return unpack_from('<H', data, off)[0]


def entries(pool):
    n = u32(pool, 8)
    utf8 = bool(u32(pool, 16) & 256)
    check(not u32(pool, 12) and u32(pool, 20)==28+4*n)
    result = []
    for off in range(28,28+4*n,4):
        p = u32(pool,20) + u32(pool,off)
        if utf8:
            p += 2 if pool[p]&128 else 1
            length = pool[p]
            p += 1
            if length & 128:
                length = (length & 127)*256 + pool[p]
                p += 1
            result.append(pool[p:p+length].decode('utf8'))
        else:
            length = u16(pool,p)
            check(length<32768)
            result.append(pool[p+2:p+2+length*2].decode('utf-16le'))
    return result


def utf8_pool(pool, transform):
    check(u32(pool,16)==256)
    def encode(n):
        check(n<32768)
        return pack('>H', n|32768) if n>127 else bytes([n])
    data, offsets = bytearray(), bytearray()
    for item in entries(pool):
        value = transform(item)
        raw = value.encode('utf8')
        offsets += pack('<I',len(data))
        data += encode(len(value.encode('utf-16le'))//2) + encode(len(raw)) + raw + b'\0'
    data += bytes((-len(data))%4)
    return chunk(pool[:28],offsets+data)


class Resources:
    def __init__(self, base, xt):
        self.base, self.xt = base, xt
        self.ids = {}
        base_types, types = entries(base.types), entries(xt.types)
        check(set(TYPES)==set(xt.specs))
        for src, dst in TYPES.items():
            check(base_types[dst-1]==types[src-1])
            offset = u32(base.specs[dst],12)
            for k in range(u32(xt.specs[src],12)):
                self.ids[0x7f000000+(src<<16)+k] = 0x7f000000+(dst<<16)+offset+k

    def ref(self, data, off):
        rid = u32(data,off)
        if rid >> 24 == 127:
            pack_into('<I',data,off,self.ids[rid])

    def value(self, data, off):
        check(u16(data,off)==8)
        if data[off+3] in (1,2):
            self.ref(data,off+4)

    def shift(self, raw, typ, n, total):
        # Shift both the entry number and every nested reference in a
        # resource bag, including style parents and styleable names.
        head = bytearray(raw[:84])
        head[8] = typ
        pack_into('<II',head,12,total,84+total*4)
        body = bytearray(raw[u32(raw,16):])
        seen = set()
        for off in range(84,u32(raw,16),4):
            pos = u32(raw,off)
            if pos==0xffffffff or pos in seen:
                continue
            seen.add(pos)
            size, flags = unpack_from('<HH',body,pos)
            check(size in (8,16) and not flags&8)
            if flags&1:
                self.ref(body,pos+8)
                for index in range(u32(body,pos+12)):
                    at = pos+size+12*index
                    self.ref(body,at)
                    self.value(body,at+4)
            else:
                self.value(body,pos+size)
        return chunk(head,b'\xff'*(4*n)+raw[84:u32(raw,16)]+body)

    def combine(self):
        base, xt = self.base, self.xt
        origin = {v:k for k,v in TYPES.items()}
        blocks = []
        for typ, spec in base.specs.items():
            configs = base.configs[typ]
            if typ not in origin:
                blocks.extend([spec,*configs.values()])
                continue
            src = origin[typ]
            extra = xt.specs[src]
            n = u32(spec,12)
            total = n + u32(extra,12)
            incoming = xt.configs[src]
            keys = dict.fromkeys([*configs,*incoming])
            head = bytearray(spec[:16])
            pack_into('<HI',head,10,len(keys),total)
            blocks.append(chunk(head,spec[16:]+extra[16:]))
            for cfg in keys:
                moved = self.shift(incoming[cfg],typ,n,total) if cfg in incoming else None
                blocks.append(bt.config_bytes(configs.get(cfg),moved,n,total,
                                              u32(base.keys,8),u32(base.strings,8)))
        names = bt.join_pool(base.keys,utf8_pool(xt.keys,lambda k:'xt164_'+k))
        vals = bt.join_pool(base.strings,utf8_pool(xt.strings,
                            lambda v:'res/xt164/'+v[4:] if v.startswith('res/') else v))
        return chunk(base.header,vals+chunk(base.package,base.types+names+b''.join(blocks)))

    def xml(self, raw, manifest=False):
        # Parsed RES_XML chunks, not byte-level search-and-replace. Leave
        # all framework IDs, colours, literals and host attributes intact.
        result = bytearray()
        seen = set()
        for tag, original in bt.children(raw):
            data = bytearray(original)
            if tag==1:
                strings = entries(data)
                if not manifest:
                    data = utf8_pool(data,lambda v:'xt164.'+v if v.startswith('androidx.') else v)
            elif tag==0x180 and not manifest:
                for at in range(8,len(data),4):
                    self.ref(data,at)
            elif tag==0x102:
                check(u16(data,24)==u16(data,26)==20)
                attrs = range(36,36+20*u16(data,28),20)
                if manifest:
                    if strings[u32(data,20)]=='activity':
                        fields = {strings[u32(data,i+4)]:i for i in attrs}
                        name = strings[u32(data,fields['name']+16)]
                        if name in THEMES:
                            seen.add(name)
                            check(data[fields['theme']+15]==1)
                            pack_into('<I',data,fields['theme']+16,self.ids[THEMES[name]])
                else:
                    for at in attrs:
                        self.value(data,at+12)
            else:
                check(tag in (0x100,0x101,0x103,0x180))
            result += data
        if manifest:
            check(seen==set(THEMES))
        return chunk(raw[:8],result)


def class_names(data):
    # Decode the class_def -> type_id -> string_id chains to check the
    # resulting install graph. No class-name guessing from zip paths.
    check(data[:4]==b'dex\n')
    for i in range(u32(data,96)):
        typ = u32(data,u32(data,100)+32*i)
        string = u32(data,u32(data,68)+4*typ)
        off = u32(data,u32(data,60)+4*string)
        while data[off]&128:
            off += 1
        yield data[off+1:data.index(b'\0',off+1)].decode()


def relocate(name):
    return 'Lxt164/'+name[1:] if name[1:].startswith(LIBRARIES) else name


def replace_method(text, signature, body):
    pattern = r'(?ms)^\.method '+re.escape(signature)+r'\n.*?^\.end method$'
    out, n = re.subn(pattern,lambda m:'.method '+signature+'\n    .locals 1\n    '+body+'\n.end method',text)
    check(n==1,signature)
    return out


# Insert before media loader dispatch. In particular Glide's string
# loader treats a leading slash as a filesystem path, so converting only
# the late network request would miss Hongguo's //host/... covers.
MEDIA_HOOKS = {
    'La/Xd;': ('    invoke-static {p1}, Landroid/text/TextUtils;->isEmpty(Ljava/lang/CharSequence;)Z', 'p1'),
    'La/Wr;': ('.method public final p(Ljava/lang/String;)La/Qr;\n    .registers 6\n', 'p1'),
    'La/jl;': ('.method public static a(Ljava/lang/String;)La/jl;\n    .registers 12\n', 'p0'),
    'La/bf;': ('    iput-object p2, p0, La/bf;->g:Ljava/util/List;', 'p2'),
}


def media_hook(name, text):
    anchor, reg = MEDIA_HOOKS[name]
    check(text.count(anchor)==1, 'Unexpected XT input '+name)
    if name=='La/bf;':
        # Hongguo normally adds an HTTP copy of every HTTPS route. Keep
        # the original order and deduplication, never generate a downgrade.
        start = text.index('    const-string v9, "^https://"')
        stop = text.index('    new-instance v8, La/Ko;',start)
        check('->replaceFirst(' in text[start:stop] and ':' not in text[start:stop].split('\n',1)[1])
        text = text[:start]+text[stop:]
        target = 'streams(Ljava/util/List;)Ljava/util/List;'
    else:
        target = 'media(Ljava/lang/String;)Ljava/lang/String;'
    hook = ('    invoke-static {'+reg+'}, '+RUNTIME+';->'+target+'\n'
            '    move-result-object '+reg+'\n')
    return text.replace(anchor,anchor+hook if anchor.startswith('.method') else hook+anchor)


def adapt(name, text, ids, counts):
    # The TV notice uses touch to focus first, then a second tap to
    # activate. Keep keyboard focus and the original click listeners, but
    # leave touch activation to Android's normal single-tap behavior.
    if name in ('La/Nd;', 'La/ju;'):
        original='Landroid/view/View;->setFocusableInTouchMode(Z)V'
        check(text.count(original)==(1 if name=='La/Nd;' else 2))
        text=text.replace(original,'Landroid/view/View;->setFocusable(Z)V')
        counts['notice_hooks']+=1
    if name=='La/Af;':
        # Declining the notice must not close our lobby / in-progress call.
        original='Landroid/app/Activity;->finishAffinity()V'
        check(text.count(original)==1)
        text=text.replace(original,'Landroid/app/Activity;->finish()V')
        counts['notice_hooks']+=1
    if name in MEDIA_HOOKS:
        text = media_hook(name,text)
        counts['media_hooks'] += 1
    if name.startswith('Lcom/chinasoul/xt/') and name.endswith('Activity;'):
        check(name[1:-1].replace('/','.') in THEMES)
        # Screen extends Activity and provides private display metrics.
        text = text.replace('.super Landroid/app/Activity;', '.super '+RUNTIME+'$Screen;')
        text = text.replace('Landroid/app/Activity;-><init>()V',RUNTIME+'$Screen;-><init>()V')
        check(RUNTIME+'$Screen;-><init>()V' in text)
        counts['activities'] += 1
    if name=='Lcom/chinasoul/xt/XhsApp;':
        # The debug receiver accepts account changes via external intents.
        # The only registration retained is XT's private lifecycle callback.
        start = text.index('    new-instance v0, La/JA;')
        stop = text.index('    new-instance v0, La/KA;',start)
        check('SET_COOKIE' in text[start:stop] and 'SOFT_DECODE' in text[start:stop])
        text = text[:start]+text[stop:]
    if name=='La/av;':
        # No downloaded decoder plugins in the combined app. Use the
        # same MediaCodec branch as an unmodified, fresh XT install.
        text = replace_method(text,'public static g(Landroid/content/Context;)La/Yu;',
                              'sget-object v0, La/Yu;->g:La/Yu;\n    return-object v0')
        text = replace_method(text,'public final c(Landroid/content/Context;La/ad;)Ljava/lang/String;',
                              'const-string v0, "智齿组合使用系统解码器"\n    return-object v0')
    if name=='La/Dy;':
        text = replace_method(text,'public static d()La/Cy;',
                              'const/4 v0, 0x0\n    return-object v0')
    if 'Ljava/net/ServerSocket;-><init>' in text:
        text = re.sub(r'new-instance v\d+, Ljava/net/ServerSocket;', 'nop',text)
        text, n = re.subn(r'invoke-direct \{(v\d+)(?:, v\d+)?\}, Ljava/net/ServerSocket;-><init>\(I?\)V',
            lambda m:'invoke-static {}, '+RUNTIME+';->noLan()Ljava/net/ServerSocket;\n    move-result-object '+m[1],text)
        counts['disabled_listeners'] += n
    text, n = re.subn(r'invoke-virtual (\{[pv]\d+\}), Landroid/content/Context;->getCacheDir\(\)Ljava/io/File;',
        lambda m:'invoke-static '+m[1]+', '+RUNTIME+';->cache(Landroid/content/Context;)Ljava/io/File;',text)
    counts['caches'] += n
    text = text.replace('invoke-virtual {p0, p1}, Landroid/webkit/CookieManager;->removeAllCookies(Landroid/webkit/ValueCallback;)V',
        'invoke-static {p0, p1}, '+RUNTIME+';->resetLogin(Landroid/webkit/CookieManager;Landroid/webkit/ValueCallback;)V')
    # The other branch is only used below API 21. The host requires API 26.
    text = text.replace('invoke-virtual {v3}, Landroid/webkit/CookieManager;->removeAllCookie()V','nop')
    check(not any(marker in text for marker in (
        '->removeAllCookie','Ljava/net/ServerSocket;-><init>', 'Ljava/lang/System;->load(')))
    # Only rewrite actual constants, including fill-array-data. Inf, NaN,
    # hash constants and static int colours must stay untouched.
    def change_id(match):
        counts['ids'] += 1
        return match[1].replace('const/high16','const')+hex(ids[int(match[2],16)])
    text = re.sub(r'(?m)^( +(?:const(?:/high16)? [pv]\d+, )?)(0x7f0[3-9a-f][a-f0-9]{4})\b',change_id,text)
    # These prefixes are complete private libraries. Rewrite all typed
    # signatures, array types and generic signatures together.
    text = re.sub(r'L(?=(?:a|androidx|android/support|com/bumptech|j\$)/)', 'Lxt164/', text)
    text = re.sub(r'"(?=(?:androidx\.media3\.|androidx\.recyclerview\.|com\.bumptech\.glide\.GeneratedAppGlideModuleImpl))',
                  '"xt164.',text)
    return text


def dex_files(tmp, xt, jar, ids):
    counts = Counter()
    def run(tool,*args):
        subprocess.run(['java','-Xmx480m','-Djava.io.tmpdir='+str(tmp),'-cp',str(jar),
                        'com.android.tools.smali.'+tool+'.Main',*args],check=True)
    for src, dst in [('classes','classes4'),('classes2','classes5')]:
        raw = xt.read(src+'.dex')
        dex = tmp/('xt-'+src+'.dex')
        dex.write_bytes(raw)
        folder = tmp/('xt-'+src)
        run('baksmali','d','-j','3','-o',folder,dex)
        expected = set()
        for path in sorted(folder.rglob('*.smali')):
            text = path.read_text(encoding='utf8')
            name = text.splitlines()[0].split()[-1]
            # Platform stubs are redundant on API 26+ and/or already
            # covered by BT; never shadow a framework class.
            if name.startswith(('Ljava/','Landroid/media/','Landroid/system/')):
                path.unlink()
                counts['stubs'] += 1
                continue
            expected.add(relocate(name))
            path.write_text(adapt(name,text,ids,counts),encoding='utf8')
        dest = tmp/(dst+'.dex')
        run('smali','a','-j','3','-o',dest,folder)
        data = dest.read_bytes()
        check(set(class_names(data))==expected,'XT dex graph changed')
        check(len(expected)>300)
        counts['classes'] += len(expected)
        yield dst+'.dex',data
    check(counts['activities']==6 and counts['stubs']==38 and counts['classes']==2484)
    check(counts['disabled_listeners']==4 and counts['caches']==9 and counts['media_hooks']==4)
    check(counts['notice_hooks']==3)
    print('XT adaptation:',dict(counts))


def assemble(tmp, tv, base, xt, jar):
    bt.assemble(tmp,tv,base)
    src = tmp/'host.apk'
    (tmp/'combined.apk').rename(src)
    with ZipFile(src) as host, ZipFile(tmp/'combined.apk','w') as out:
        resources = Resources(bt.Table(host.read('resources.arsc')),bt.Table(xt.read('resources.arsc')))
        for info in host.infolist():
            data = host.read(info)
            if info.filename=='resources.arsc':
                data = resources.combine()
            if info.filename=='AndroidManifest.xml':
                data = resources.xml(data,manifest=True)
            out.writestr(info,data)
        for info in xt.infolist():
            name = info.filename
            if name in ASSETS:
                data = xt.read(info)
            elif name.startswith('res/'):
                data = xt.read(info)
                name = 'res/xt164/'+name[4:]
                if name.endswith('.xml'):
                    data = resources.xml(data)
            else:
                continue
            check(name not in out.NameToInfo, 'Duplicate XT asset '+name)
            out.writestr(name,data,compress_type=info.compress_type)
        for name,data in dex_files(tmp,xt,jar,resources.ids):
            out.writestr(name,data,compress_type=ZIP_DEFLATED)


def verify(tmp, tv, src, xt, xtpath):
    dest = tmp/'aligned.apk'
    upstream = bt.resources(xtpath)
    bt.verify(tmp,src,tv,len(upstream))
    names = bt.resources(dest)
    with ZipFile(tmp/'host.apk') as host, ZipFile(dest) as out:
        resources = Resources(bt.Table(host.read('resources.arsc')),bt.Table(xt.read('resources.arsc')))
        for old,values in upstream.items():
            rid = hex(resources.ids[int(old,16)])
            kind,key = values[0].split()[2].split('/')
            check(names[rid][0].split()[2]==kind+'/xt164_'+key, 'Wrong XT id '+rid)
        for entry in xt.namelist():
            if entry.startswith('res/'):
                outname = 'res/xt164/'+entry[4:]
                expected = xt.read(entry)
                if entry.endswith('.xml'):
                    expected = resources.xml(expected)
                check(out.read(outname)==expected)
        for entry in ASSETS:
            check(out.read(entry)==xt.read(entry))
        classes = set()
        for i in ('','2','3','4','5'):
            data = out.read('classes'+i+'.dex')
            present = set(class_names(data))
            check(not present.intersection(classes),'Duplicate DEX class')
            classes.update(present)
        for name in THEMES:
            check('L'+name.replace('.','/')+';' in classes)
        check({RUNTIME+';',RUNTIME+'$Screen;','Lxt164/a/KA;','Lcom/chinasoul/xt/XhsApp;'}<=classes)
    tree = subprocess.check_output(['aapt2','dump','xmltree','--file','AndroidManifest.xml',dest]).decode()
    for name,theme in THEMES.items():
        check(name in tree and hex(resources.ids[theme]) in tree)
    print('Verified 6 internal XT screens,',len(upstream),'XT resources,',len(classes),'distinct classes')


def main(action, folder, source, app, tool):
    tmp, src, xtpath, jar = map(Path,(folder,source,app,tool))
    for path,expected in [(src,bt.HASH),(xtpath,APK),(jar,JADX)]:
        check(sha256(path.read_bytes()).hexdigest()==expected,'Unexpected build input '+str(path))
    with ZipFile(src) as tv, ZipFile(xtpath) as xt:
        base = bt.Table(tv.read('resources.arsc'))
        if action=='prepare':
            prepare(tmp,base)
        elif action=='assemble':
            assemble(tmp,tv,base,xt,jar)
        elif action=='verify':
            verify(tmp,tv,src,xt,xtpath)
        else:
            raise ValueError(action)


if __name__=='__main__':
    main(*sys.argv[1:])
