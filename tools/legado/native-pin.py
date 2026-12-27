"""Check the embedded car, TV and reader modules against the reviewed versions."""
import argparse, hashlib, io, json, re, struct, zipfile
from pathlib import Path

PIN="2e20ddb6f384967dc84a7da3c9e43bb9afc35b972207d550c9afd0d065afe119"
HG_PIN="c6259485c6559017c7ee1e86de2a0ba521a713384a696d5b2ff64e2c83a8762b"
ROOT=Path(__file__).resolve().parents[2]
def check(ok, text):
    if not ok:raise SystemExit(text)
def verify(apk):
    with zipfile.ZipFile(apk) as z:
        check([n for n in z.namelist() if n.endswith('.apk')]==['music/car62.apk','reader/legado.apk','reader/hongguo.apk'],'unreviewed inner APK')
        music=z.read('music/car62.apk')
        check(hashlib.sha256(music).hexdigest()=='c8c533e19f4e3f0481bb19feaf1ce71f2f86a08ce715a49213955d3d9f394121','car module hash')
        with zipfile.ZipFile(io.BytesIO(music)) as vendor:
            libs=[p for p in vendor.namelist() if p.startswith('lib/arm64-v8a/') and p.endswith('.so')]
            check(len(set(libs))==len(libs)==107,'original libraries')
            live = small = 0
            for name in libs:
                if Path(name).name.startswith(('libpatcher.', 'libkoom-', 'libxcrash', 'libkwai-', 'libxhook_lib.')):continue
                data=vendor.read(name)
                check(z.read(name)==data,'modified native library')
                check(data[:6]==b'\x7fELF\x02\x01' and struct.unpack_from('<H',data,18)[0]==183, 'expected arm64 library')
                phoff=struct.unpack_from('<Q',data,32)[0]
                stride,count=struct.unpack_from('<HH',data,54)
                headers=(phoff+i*stride for i in range(count))
                aligns=[struct.unpack_from('<Q',data,k+48)[0] for k in headers if struct.unpack_from('<I',data,k)[0]==1]
                check(bool(aligns), 'ELF load segments')
                live+=1
                small+=int(min(aligns)<16384)
            print(f'Player libraries with load alignment below 16 KB: {small}/{live}')
        check(len(z.read('music/values.arsc'))==86568, 'player dimensions')
        check(all(b'Lcn/twoplay/arcade/'+s+b';' in z.read('classes.dex') for s in (b'CarEntry',b'CarSession',b'CarHome',b'CarModule')), 'car component')
        print('PASS pinned private player and matching native libraries')
        tv=z.read('reader/hongguo.apk')
        check(hashlib.sha256(tv).hexdigest()==HG_PIN,'unreviewed Hongguo module')
        check(z.read('reader/hongguo.apk.sha256')==HG_PIN.encode(),'wrong TV asset checksum')
        with zipfile.ZipFile(io.BytesIO(tv)) as module:
            check(module.testzip() is None,'Hongguo module ZIP corrupt')
            dex=b''.join(module.read(x) for x in module.namelist() if re.fullmatch(r'classes[0-9]*[.]dex',x))
            for symbol in [b'Lcom/hongguotv/nativeapp/MainActivity;',b'duoId',b'duoTheme',b'duoPlayer',b'duoOpen',b'duoGain',b'duoAdjust',b'duoBrowse']:
                check(symbol in dex,'missing TV bridge')
        reader=z.read('reader/legado.apk')
        check(hashlib.sha256(reader).hexdigest()==PIN,'wrong payload')
        catalog=z.read('assets/reader/catalog.json')
        rows=json.loads(catalog)
        check(len(rows)==len({s['bookSourceUrl'] for s in rows})==286,'wrong catalogue')
        check(sum(bool(x.get('enabled')) for x in rows)==12,'default selection changed')
        check(all(x['bookSourceUrl'].startswith('https://') for x in rows),'unsafe URL')
        check(json.loads((ROOT/'tools/reader-sources/legado-286.json').read_bytes())==rows,'import mismatched')
        check(b'priorShelf' in z.read('assets/app.js'),'missing library entry')
        check(b'Lcn/twoplay/arcade/ReaderFactory$Bootstrap;' in z.read('classes.dex'),'factory not present')
    check(b"android.intent.category.INFO" in (ROOT/"tools/bt/package.py").read_bytes(), "missing private reader home intent")
    for f in ['tools/bt/package.py','android/src/cn/twoplay/arcade/ReaderFactory.java']:
        check(PIN in (ROOT/f).read_text(), 'build/runtime pin mismatch')
    with zipfile.ZipFile(io.BytesIO(reader)) as upstream:
        check(upstream.testzip() is None,'upstream ZIP corrupt')
        code=b''.join(upstream.read(name) for name in upstream.namelist() if re.fullmatch(r'classes\d*\.dex', name))
        for entry in ['io/legado/app/App','io/legado/app/ui/main/MainActivity','io/legado/app/ui/welcome/WelcomeActivity','sc/a','sc/b','splitties/init/AppCtxInitializer','androidx/lifecycle/ProcessLifecycleInitializer']:
            check(('L'+entry+';').encode() in code,'unverified upstream class '+entry)
        check('assets/defaultData/bookSources.json' in upstream.namelist(),'upstream default data missing')
    print('PASS pinned MD3 release, isolated payload, reader bootstrap, original shelf and source list')
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('apk',type=Path)
    verify(p.parse_args().apk)
