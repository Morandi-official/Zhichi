"""Private build input for the supplied Unity Sand 1.0.2 game.

Copy the engine runtime and local Addressables byte-for-byte. No SDKs, APK
manifest, classes, or provider configuration are copied here. Assets alone do
not supply a logged-in session or replace the game's login/compliance APIs.
The host must support extracted native libraries (android:extractNativeLibs).
"""
import hashlib
import json
from contextlib import contextmanager
from pathlib import Path
from shutil import copyfileobj
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

SOURCE_SHA256 = 'ae00e72067ce217ff0cedf0ed40a3d9d25f7126415dab8f304892eb3e0cae3c0'
LIBS = frozenset('lib/arm64-v8a/lib' + name + '.so'
                 for name in ('main', 'unity', 'il2cpp', '_burst_generated'))
DATA = frozenset('assets/bin/Data/' + name for name in (
    'Managed/Metadata/global-metadata.dat',
    'Managed/Resources/Newtonsoft.Json.dll-resources.dat',
    'Managed/Resources/System.Data.dll-resources.dat',
    'Managed/Resources/System.Drawing.dll-resources.dat',
    'Managed/Resources/mscorlib.dll-resources.dat',
    'RuntimeInitializeOnLoads.json', 'ScriptingAssemblies.json', 'boot.config',
    'data.unity3d', 'unity default resources', 'unity_app_guid',
))
ADDRESS = frozenset(('assets/aa/settings.json', 'assets/aa/catalog.json',
                     'assets/aa/AddressablesLink/link.xml'))
RUNTIME_PATH = '{UnityEngine.AddressableAssets.Addressables.RuntimePath}/'


def require(condition, reason):
    if not condition:
        raise ValueError('Unity Sand: ' + reason)


def inventory(z):
    paths = z.namelist()
    require(len(paths) == len(set(paths)), 'ambiguous ZIP paths')
    return set(paths)


def bundles(z):
    settings = json.loads(z.read('assets/aa/settings.json'))
    require(settings['m_buildTarget'] == 'Android' and
            [loc['m_InternalId'] for loc in settings['m_CatalogLocations']] ==
            [RUNTIME_PATH + 'catalog.json'], 'unexpected Addressables catalog')
    catalog = json.loads(z.read('assets/aa/catalog.json'))
    refs = [ref for ref in catalog['m_InternalIds'] if ref.endswith('.bundle')]
    require(len(refs) == len(set(refs)) == 7 and all(
        ref.startswith(RUNTIME_PATH + 'Android/') and
        '/' not in ref[len(RUNTIME_PATH + 'Android/'):] and '\\' not in ref
        for ref in refs), 'unexpected Addressable bundle path')
    return {'assets/aa/' + ref[len(RUNTIME_PATH):] for ref in refs}


@contextmanager
def original(source):
    with Path(source).open('rb') as f:
        require(hashlib.file_digest(f, 'sha256').hexdigest() == SOURCE_SHA256,
                'provide the original 1.0.2 APK')
        f.seek(0)
        with ZipFile(f) as src:
            paths = inventory(src)
            assets = DATA | ADDRESS | bundles(src)
            require({n for n in paths if n.startswith(('assets/aa/', 'assets/bin/'))} == assets,
                    'unexpected Unity data layout')
            require(LIBS <= paths, 'incomplete ARM64 runtime')
            for name in LIBS:
                with src.open(name) as lib:
                    header = lib.read(20)
                require(header[:6] == b'\x7fELF\x02\x01' and header[16:20] == b'\x03\x00\xb7\x00',
                        'not an ARM64 shared library: ' + name)
            yield src, assets | LIBS


def isolated(src, wanted, present):
    # Deliberately prevent mixing the original app's other native SDKs into
    # the isolated player. System ABI support comes from Android.
    unselected = {p for p in src.namelist()
                  if p.startswith(('lib/', 'assets/')) and p not in wanted}
    require(not unselected.intersection(present), 'unexpected bundled third-party SDK')
    extra = {p for p in present if p.startswith(('assets/bin/', 'assets/aa/'))} - wanted
    require(not extra, 'foreign Unity data in output')


def storage(entry):
    # Android can load the 10 MB IL2CPP metadata directly from an aligned
    # asset instead of inflating it into private memory at each cold start.
    if entry.filename in ('assets/bin/Data/Managed/Metadata/global-metadata.dat',
                          'assets/bin/Data/unity default resources'):
        return ZIP_STORED
    return entry.compress_type


def add(source: Path, out: ZipFile, edits=None):
    """Call with the writable, unsigned container, before zipalign and signing."""
    with original(source) as (src, wanted):
        edits = edits or {}
        require(set(edits) <= wanted - LIBS, 'edits must be local game data')
        present = inventory(out)
        require(not wanted.intersection(present), 'Unity resource collision')
        isolated(src, wanted, present)
        for name in sorted(wanted):
            old = src.getinfo(name)
            require(old.compress_type in (ZIP_STORED, ZIP_DEFLATED), 'unsupported compression')
            # Keep uncompressed asset bundles seekable. Match the source
            # compression on libraries, which Android extracts on install.
            info = ZipInfo(name, date_time=old.date_time)
            info.compress_type = storage(old)
            info.external_attr = 0o100644 << 16
            if name in edits:
                out.writestr(info, edits[name])
                continue
            with src.open(old) as reader, out.open(info, 'w') as writer:
                copyfileobj(reader, writer, length=1024 * 1024)
            new = out.getinfo(name)
            require((new.file_size, new.CRC) == (old.file_size, old.CRC), 'copy failed: ' + name)
        require(wanted <= inventory(out), 'incomplete Unity payload')


def verify(source: Path, apk: Path, edits=None):
    """Check even a signed and aligned APK by comparing its decoded payload."""
    with original(source) as (src, wanted), ZipFile(apk) as out:
        present = inventory(out)
        require(wanted <= present, 'missing Unity data in final APK')
        isolated(src, wanted, present)
        require(ADDRESS | DATA | bundles(out) | LIBS == wanted, 'catalog mismatch')
        for name in sorted(wanted):
            if edits and name in edits:
                require(out.read(name) == edits[name], 'unexpected local game data')
                continue
            a, b = src.getinfo(name), out.getinfo(name)
            require((a.file_size, storage(a)) == (b.file_size, b.compress_type),
                    'size or compression changed: ' + name)
            with src.open(a) as before, out.open(b) as after:
                require(hashlib.file_digest(before, 'sha256').digest() ==
                        hashlib.file_digest(after, 'sha256').digest(),
                        'payload changed: ' + name)
    print('Unity Sand: four unchanged ARM64 libraries and 21 game files checked, local changes:', len(edits or {}))
