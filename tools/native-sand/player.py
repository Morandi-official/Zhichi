"""Extract the supplied Unity 2022.3.62f3c1 Android player and FMOD only.

Run with python3 -I tools/native-sand/player.py SOURCE.apk OUTPUT JAR.
JAR is the jadx 1.5.7 all-in-one archive with Google's smali tools.
Use stubs.jar on ECJ/D8's classpath only. Include player.dex once at runtime.
No original app, launcher, account, analytics, ad or cloud classes are used.
"""
import argparse
import hashlib
import re
import struct
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

SOURCE = 'ae00e72067ce217ff0cedf0ed40a3d9d25f7126415dab8f304892eb3e0cae3c0'
ROOT = Path(__file__).resolve().parents[2]
NS = 'com/unity3d/player/'
RESOURCE_PACKAGE = 'cn.twoplay.arcade'
# A literal allowlist for this single player version. R (the original app
# resource index) is deliberately absent. Unity uses getIdentifier by name.
ENGINE = set("""
AudioVolumeHandler Camera2Wrapper GoogleARCoreApi HFPStatus HFPStatus$1
IAssetPackManagerDownloadStatusCallback IAssetPackManagerMobileDataConfirmationCallback
IAssetPackManagerStatusQueryCallback IPermissionRequestCallbacks IUnityPlayerLifecycleEvents
MultiWindowSupport NativeLoader NetworkConnectivity NetworkConnectivityNougat
OrientationLockListener PermissionFragment PlatformSupport PlayAssetDeliveryUnityWrapper
R0-IA ReflectionHelper SoftInputProvider U0-IA UnityCoreAssetPacksStatusCallbacks
UnityPermissions UnityPermissions$ModalWaitForPermissionResponse UnityPlayer
UnityPlayer$SynchronizationTimeout V0-IA
""".split())
ENGINE.update(x + suffix for x in 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
              for suffix in ('', '0') if x + suffix != 'R')
ENGINE.update(x + '1' for x in 'abcdefghi')
ENGINE.update('a/' + x for x in 'abcdef')
ALLOW = {NS + name for name in ENGINE} | {'org/fmod/FMODAudioDevice', 'org/fmod/a'}
# libunity.so loads the Unity PlayAssetDelivery wrapper via JNI, including on
# this APK which does not ship Google Play Core. The original wrapper checks
# for it via ClassLoader before any use. No Play services are added here.
OPTIONAL = {'com/google/android/gms/tasks/' + name for name in
            'OnCompleteListener OnSuccessListener RuntimeExecutionException Task'.split()}
OPTIONAL.update('com/google/android/play/core/assetpacks/AssetPack' + name for name in
                'Location Exception Manager ManagerFactory State StateUpdateListener States'.split())


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def dex_types(data):
    """Return the type descriptors and definition set, including inner classes."""
    check(data.startswith(b'dex\n'), 'not a DEX file')
    def number(off):
        return struct.unpack_from('<I', data, off)[0]
    names = []
    for i in range(number(64)):
        index = number(number(68) + 4*i)
        pos = number(number(60) + 4*index)
        while data[pos] & 128:
            pos += 1
        s = data[pos+1:data.index(b'\0', pos+1)].decode('utf-8')
        names.append(s)
    defined = {names[number(number(100) + 32*i)][1:-1] for i in range(number(96))}
    check(len(defined) == number(96), 'duplicate class')
    refs = {s.lstrip('[')[1:-1] for s in names if s.lstrip('[').startswith('L')}
    return refs, defined


def verify(data):
    refs, defined = dex_types(data)
    check(defined == ALLOW, 'wrong set of Unity or FMOD definitions')
    check(RESOURCE_PACKAGE.encode() + b'\0' in data, 'Unity resource package missing')
    external = {s for s in refs - defined if not s.startswith(
        ('android/', 'java/', 'javax/', 'dalvik/', 'org/json/', 'org/xml/', 'org/apache/'))}
    check(external == OPTIONAL, 'unexpected dependencies: ' + str(external ^ OPTIONAL))
    for banned in (b'AdsMgr', b'ADConfig', b'CloudSaveBridge', b'GiftUtils',
                   b'IApplication', b'MainActivity', b'UnityPlayerActivity', b'com/taptap/'):
        check(banned not in data, 'unexpected app dependency ' + repr(banned))


def bind_surface_resources(smali):
    """Only retarget Resources.getIdentifier, never Android app identity.

    AAPT2 --rename-manifest-package changes the installation ID but leaves
    resources.arsc in the original namespace. The supplied player resolves
    both the surface ID and its content description by name. Passing the
    install ID to getIdentifier yields 0 and getString(0) fails in <init>.
    """
    for cls, entries in {
            'UnityPlayer': [('p1', 'p1', 'game_view_content_description')],
            'i0': [('p1', 'v1', 'unitySurfaceView'), ('p0', 'p0', 'game_view_content_description')],
    }.items():
        file = smali / NS / (cls + '.smali')
        source = file.read_text()
        for receiver, dest, name in entries:
            lookup = ('invoke-virtual {' + receiver + '}, Landroid/content/Context;'
                      '->getPackageName()Ljava/lang/String;\n\n    move-result-object ' + dest)
            label = '\n\n    const-string v2, "' + name + '"'
            check(source.count(lookup + label) == 1, 'unexpected resource lookup ' + cls + '.' + name)
            source = source.replace(lookup + label, 'const-string ' + dest + ', "' + RESOURCE_PACKAGE + '"' + label)
        file.write_text(source)


def verify_surface_resources(resources):
    """Check the final, combined resources.arsc, after BT + XT packaging."""
    typ, pos, end, count = struct.unpack_from('<HHII', resources)
    check(typ == 2 and pos >= 12 and end == len(resources) and count == 1,
          'unexpected Android resource table')
    while pos < end:
        kind, header, size = struct.unpack_from('<HHI', resources, pos)
        check(8 <= header <= size <= end - pos, 'invalid resource block')
        if kind == 0x200:  # ResTable_package
            check(header >= 268, 'missing resource namespace')
            name = resources[pos+12:pos+268].decode('utf-16le').rstrip('\0')
            check(name == RESOURCE_PACKAGE, 'surface resources are in a different package')
            for key in (b'unitySurfaceView', b'game_view_content_description'):
                check(key + b'\0' in resources[pos+header:pos+size], 'missing surface resource ' + key.decode())
            return
        pos += size
    raise ValueError('missing Android package')


def compile_api(tmp, smali, ecj, platform):
    # Classpath-only declarations. Check each descriptor against the actual
    # player, rather than supplying placeholder runtime implementations.
    signatures = [
        'UnityPlayer(android.content.Context c)',
        'UnityPlayer(android.content.Context c, IUnityPlayerLifecycleEvents events)',
        'void onUnityPlayerQuitted()', 'void onUnityPlayerUnloaded()',
        'protected void kill()', 'protected boolean isUaaLUseCase()',
        'protected int getUaaLLaunchProcessType()',
        'void newIntent(android.content.Intent intent)',
        'void configurationChanged(android.content.res.Configuration config)',
        'void windowFocusChanged(boolean focused)', 'android.view.View getView()',
        'boolean injectEvent(android.view.InputEvent event)',
        'boolean onKeyDown(int code, android.view.KeyEvent e)',
        'boolean onKeyUp(int code, android.view.KeyEvent e)',
        'boolean onTouchEvent(android.view.MotionEvent e)',
        'boolean onGenericMotionEvent(android.view.MotionEvent e)',
        'boolean displayChanged(int index, android.view.Surface surface)',
        'void setMainSurfaceViewAspectRatio(float aspect)',
        'static void UnitySendMessage(java.lang.String obj, java.lang.String method, java.lang.String msg)'
    ] + ['void ' + name + '()' for name in
         'onStart onResume onPause onStop resume pause unload lowMemory destroy quit'.split()]

    def descriptor(t):
        if t == 'IUnityPlayerLifecycleEvents':
            return 'L' + NS + t + ';'
        return {'void': 'V', 'boolean': 'Z', 'int': 'I', 'float': 'F'}.get(
            t, 'L' + t.replace('.', '/') + ';')

    code = (smali / NS / 'UnityPlayer.smali').read_text()
    check('.super Landroid/widget/FrameLayout;' in code, 'UnityPlayer must be a FrameLayout')
    methods = set(re.findall(r'^\.method (.+)$', code, re.M))
    api = ['package com.unity3d.player;',
           'public class UnityPlayer extends android.widget.FrameLayout implements IUnityPlayerLifecycleEvents {']
    for field, typ in [('currentActivity', 'android.app.Activity'), ('currentContext', 'android.content.Context')]:
        check('.field public static ' + field + ':' + descriptor(typ) in code, field)
        api.append('public static ' + typ + ' ' + field + ';')
    for signature in signatures:
        prefix, args = signature[:-1].split('(')
        parts = prefix.split()
        ctor = parts[-1] == 'UnityPlayer'
        access = 'protected' if parts[0] == 'protected' else 'public'
        flags = access + (' static' if 'static' in parts else '')
        name = 'constructor <init>' if ctor else parts[-1]
        params = ''.join(descriptor(arg.split()[0]) for arg in args.split(', ') if arg)
        ret = 'V' if ctor else descriptor(parts[-2])
        expected = flags + ' ' + name + '(' + params + ')' + ret
        check(expected in methods, 'player ABI mismatch ' + expected)
        api.append(('' if access == 'protected' else 'public ') + signature + ' {'
                   + ('super(c); ' if ctor else '') + 'throw new AssertionError();}')
    check('queueGLThreadEvent(Ljava/lang/Runnable;)V' in methods, 'engine queue missing')
    api.append('void queueGLThreadEvent(java.lang.Runnable action){throw new AssertionError();}')
    api.append('}')
    interface = (smali / NS / 'IUnityPlayerLifecycleEvents.smali').read_text()
    for method in ('onUnityPlayerQuitted', 'onUnityPlayerUnloaded'):
        check('.method public abstract ' + method + '()V' in interface, method)
    events = tmp / 'IUnityPlayerLifecycleEvents.java'
    events.write_text('package com.unity3d.player; public interface IUnityPlayerLifecycleEvents {'
                      'void onUnityPlayerQuitted(); void onUnityPlayerUnloaded();}')
    player = tmp / 'UnityPlayer.java'
    player.write_text('\n'.join(api))
    out = tmp / 'classes'
    subprocess.run(['java', '-Xmx256m', '-Djava.io.tmpdir=' + str(tmp), '-jar', ecj,
                    '-source', '8', '-target', '8', '-bootclasspath', platform,
                    '-proc:none', '-encoding', 'UTF-8', '-g:none', '-d', out,
                    events, player], check=True)
    with ZipFile(tmp / 'stubs.jar', 'w') as jar:
        for name in ('UnityPlayer', 'IUnityPlayerLifecycleEvents'):
            entry = NS + name + '.class'
            jar.writestr(entry, (out / entry).read_bytes())


def build(source, output, jar, ecj, platform):
    check(not output.is_symlink(), 'unsafe player output path')
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as directory:
        tmp = Path(directory)
        with source.open('rb') as file:
            check(hashlib.file_digest(file, 'sha256').hexdigest() == SOURCE,
                  'expected the supplied 1.0.2 APK')
            file.seek(0)
            with ZipFile(file) as z:
                raw = z.read('classes3.dex')
        check(ALLOW <= dex_types(raw)[1], 'incomplete input player')
        (tmp / 'source.dex').write_bytes(raw)
        def run(tool, *args):
            subprocess.run(['java', '-Xmx384m', '-Djava.io.tmpdir=' + str(tmp), '-cp', jar,
                            'com.android.tools.smali.' + tool + '.Main', *args], check=True)
        smali = tmp / 'engine'
        classes = ','.join('L' + s + ';' for s in sorted(ALLOW))
        run('baksmali', 'd', '-j', '2', '--classes', classes, '-o', smali, tmp / 'source.dex')
        check(len(list(smali.rglob('*.smali'))) == len(ALLOW), 'unexpected smali count')
        bind_surface_resources(smali)
        compile_api(tmp, smali, ecj, platform)
        result = tmp / 'player.dex'
        run('smali', 'a', '-j', '2', '-o', result, smali)
        verify(result.read_bytes())
        for name in ('player.dex', 'stubs.jar'):
            (tmp / name).replace(output / name)
        print('Unity 2022.3.62f3c1: verified', len(ALLOW), 'player and FMOD classes, checked compile API')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('jar', type=Path)
    parser.add_argument('--ecj', type=Path, default=ROOT / 'tools/ecj.jar')
    parser.add_argument('--platform', type=Path, default=ROOT / 'tools/sdk/android-35/android.jar')
    build(**vars(parser.parse_args()))
