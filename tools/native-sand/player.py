"""Extract the supplied Unity 2022.3.62f3c1 Android player, FMOD and frame pacing bridge.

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
HOST_ACTIVITY = RESOURCE_PACKAGE + '.MainActivity'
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
PLAYER = {NS + name for name in ENGINE} | {'org/fmod/FMODAudioDevice', 'org/fmod/a'}
# NativeLoader.load calls libunity's JNI_OnLoad before initJni or UnityMain.
# Class lookup / RegisterNatives failure for either of these classes invokes
# JNI FatalError, even on a display where frame pacing itself is disabled.
# This release puts the callbacks and their D8 helpers in *another* DEX.
PACER_NS = 'com/google/androidgamesdk/'
PACER = {PACER_NS + name for name in (
    'ChoreographerCallback', 'SwappyDisplayManager', 'a', 'b', 'b-IA', 'c', 'd', 'd-IA')}
INPUTS = {'classes3.dex': PLAYER, 'classes2.dex': PACER}
ALLOW = PLAYER | PACER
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


def dex_names(data):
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
    return names


def dex_types(data):
    """Return the type descriptors and definition set, including inner classes."""
    names = dex_names(data)

    def number(off):
        return struct.unpack_from('<I', data, off)[0]

    defined = {names[number(number(100) + 32*i)][1:-1] for i in range(number(96))}
    check(len(defined) == number(96), 'duplicate class')
    refs = {s.lstrip('[')[1:-1] for s in names if s.lstrip('[').startswith('L')}
    return refs, defined


def native_methods(data, selected):
    """Declared native methods only. A DEX reference alone cannot satisfy JNI."""
    names = dex_names(data)
    strings, _, _, _, protos, _, _, _, methods, count, classes = struct.unpack_from('<11I', data, 60)

    def u32(offset):
        return struct.unpack_from('<I', data, offset)[0]

    def uleb():
        nonlocal pos
        value = 0
        for shift in range(0, 35, 7):
            part = data[pos]
            pos += 1
            value |= (part & 127) << shift
            if not part & 128:
                return value
        raise ValueError('invalid DEX index')

    result = set()
    for i in range(count):
        base = classes + 32*i
        owner = names[u32(base)][1:-1]
        if owner not in selected:
            continue
        pos = u32(base+24)
        if not pos:
            continue
        fields, members, direct, virtual = uleb(), uleb(), uleb(), uleb()
        for _ in range(2*(fields+members)):
            uleb()
        for group in (direct, virtual):
            index = 0
            for _ in range(group):
                index += uleb()
                flags, code = uleb(), uleb()
                if not flags & 0x100:
                    continue
                cls, proto, name = struct.unpack_from('<HHI', data, methods+8*index)
                check(names[cls] == 'L'+owner+';' and not code, 'bad JNI declaration')
                ret, offset = struct.unpack_from('<II', data, protos+12*proto+4)
                args = struct.unpack_from('<%dH' % u32(offset), data, offset+4) if offset else ()
                start = u32(strings+4*name)
                while data[start] & 128:
                    start += 1
                method = data[start+1:data.index(b'\0', start+1)].decode('ascii')
                signature = method+'('+''.join(names[x] for x in args)+')'+names[ret]
                result.add((owner, signature, bool(flags & 8)))
    return result


def verify(data):
    refs, defined = dex_types(data)
    check(defined == ALLOW, 'unexpected Unity, FMOD or frame pacing classes: '+str(defined ^ ALLOW))
    native = native_methods(data, ALLOW)
    # 49 registrations in libunity plus NativeLoader.load and unload in libmain.
    check(len(native) == 51, 'incomplete JNI registration set')
    for owner, signature, static in [
        (NS+'NativeLoader', 'load(Ljava/lang/String;)Z', True),
        (NS+'NativeLoader', 'unload()Z', True),
        (NS+'UnityPlayer', 'initJni(Landroid/content/Context;)V', False),
        (PACER_NS+'ChoreographerCallback', 'nOnChoreographer(JJ)V', False),
        (PACER_NS+'SwappyDisplayManager', 'nOnRefreshPeriodChanged(JJJJ)V', False),
        (PACER_NS+'SwappyDisplayManager', 'nSetSupportedRefreshPeriods(J[J[I)V', False),
    ]:
        check((owner, signature, static) in native, 'missing JNI startup method '+owner+'.'+signature)
    check(RESOURCE_PACKAGE.encode() + b'\0' in data, 'Unity resource package missing')
    check(b'duoQueueReady\0' in data, 'UnityMain readiness API missing')
    external = {s for s in refs - defined if not s.startswith(
        ('android/', 'java/', 'javax/', 'dalvik/', 'org/json/', 'org/xml/', 'org/apache/'))}
    check(external == OPTIONAL, 'unexpected dependencies: ' + str(external ^ OPTIONAL))
    # A ComponentName string is needed for metadata even without a Window.
    # It is not a class reference. All other app entrypoints stay forbidden.
    host = HOST_ACTIVITY.encode() + b'\0'
    check(data.count(host) == 1, 'expected the host activity metadata name')
    engine = data.replace(host, b'')
    for banned in (b'AdsMgr', b'ADConfig', b'CloudSaveBridge', b'GiftUtils',
                   b'IApplication', b'MainActivity', b'UnityPlayerActivity', b'com/taptap/'):
        check(banned not in engine, 'unexpected app dependency ' + repr(banned))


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


def bind_host_lifecycle(smali):
    """Use the engine owner's callback for render termination.

    The supplied private finish() only knows Activity.finish(). It would
    exit the whole app with an Activity and silently do nothing with a
    Service context. Stop the render loop and notify the owner in both cases.
    """
    root = smali / NS
    thread = root / 'U0.smali'
    source = thread.read_text()
    field = '.field a:Landroid/os/Handler;'
    check(source.count(field) == 1 and
          'iput-object v0, p0, Lcom/unity3d/player/U0;->a:Landroid/os/Handler;' in source,
          'unexpected UnityMain handler')
    # The UI thread observes the initialized Handler from UnityMain.
    thread.write_text(source.replace(field, '.field volatile a:Landroid/os/Handler;'))

    file = root / 'UnityPlayer.smali'
    source = file.read_text()
    finish = r'(?ms)^\.method private finish\(\)V\n.*?^\.end method$'
    original = re.findall(finish, source)
    check(len(original) == 1 and original[0].count('Landroid/app/Activity;->finish()V') == 1
          and '.field private mQuitting:Z' in source
          and '.field private m_UnityPlayerLifecycleEvents:Lcom/unity3d/player/IUnityPlayerLifecycleEvents;' in source
          and '.field m_MainThread:Lcom/unity3d/player/U0;' in source,
          'unexpected player lifecycle')
    new_finish = """.method private finish()V
    .registers 2

    iget-boolean v0, p0, Lcom/unity3d/player/UnityPlayer;->mQuitting:Z
    if-nez v0, :done
    const/4 v0, 0x1
    iput-boolean v0, p0, Lcom/unity3d/player/UnityPlayer;->mQuitting:Z
    iget-object v0, p0, Lcom/unity3d/player/UnityPlayer;->m_UnityPlayerLifecycleEvents:Lcom/unity3d/player/IUnityPlayerLifecycleEvents;
    if-eqz v0, :done
    invoke-interface {v0}, Lcom/unity3d/player/IUnityPlayerLifecycleEvents;->onUnityPlayerQuitted()V
    :done
    return-void
.end method"""
    # Thread.start() returns before the engine installs its Handler.
    # The unmodified player drops surface and lifecycle messages until then.
    ready = """
.method public duoQueueReady()Z
    .registers 3

    iget-object v0, p0, Lcom/unity3d/player/UnityPlayer;->m_MainThread:Lcom/unity3d/player/U0;
    if-eqz v0, :pending
    iget-object v1, v0, Lcom/unity3d/player/U0;->a:Landroid/os/Handler;
    if-eqz v1, :pending
    invoke-virtual {v0}, Ljava/lang/Thread;->isAlive()Z
    move-result v1
    return v1
    :pending
    const/4 v1, 0x0
    return v1
.end method
"""
    source = source.replace(original[0], new_finish) + ready
    check('Landroid/app/Activity;->finish()V' not in source, 'player can finish the host')
    file.write_text(source)


def bind_service_context(smali):
    """An external Surface has no Android Activity, splash or dialog window."""
    file = smali / NS / 'UnityPlayer.smali'
    source = file.read_text()

    def prepend(signature, original_regs, body):
        nonlocal source
        tag = '.method ' + signature + '\n    .registers ' + str(original_regs) + '\n'
        check(source.count(tag) == 1, 'unexpected method: ' + signature)
        source = source.replace(tag, '.method ' + signature + '\n' + body + '\n')

    # Keep the original code when constructed with an Activity. For a
    # Service, the application ID differs from the Java activity namespace.
    prepend('private getActivityInfo()Landroid/content/pm/ActivityInfo;', 4, """
    .registers 5
    iget-object v0, p0, Lcom/unity3d/player/UnityPlayer;->mActivity:Landroid/app/Activity;
    if-nez v0, :has_activity
    iget-object v0, p0, Lcom/unity3d/player/UnityPlayer;->mContext:Landroid/content/Context;
    invoke-virtual {v0}, Landroid/content/Context;->getPackageManager()Landroid/content/pm/PackageManager;
    move-result-object v1
    invoke-virtual {v0}, Landroid/content/Context;->getPackageName()Ljava/lang/String;
    move-result-object v0
    new-instance v2, Landroid/content/ComponentName;
    const-string v3, "%s"
    invoke-direct {v2, v0, v3}, Landroid/content/ComponentName;-><init>(Ljava/lang/String;Ljava/lang/String;)V
    const/16 v3, 0x80
    invoke-virtual {v1, v2, v3}, Landroid/content/pm/PackageManager;->getActivityInfo(Landroid/content/ComponentName;I)Landroid/content/pm/ActivityInfo;
    move-result-object v0
    return-object v0
    :has_activity""" % HOST_ACTIVITY)
    # UnityMain asks about the splash after a few frames, even though the
    # constructor only creates that View if there is a real Activity.
    for signature, registers, flag in (('private getSplashEnabled()Z', 3, '0'),
                                       ('protected skipPermissionsDialog()Z', 2, '1')):
        prepend(signature, registers, """
    .registers %d
    iget-object v0, p0, Lcom/unity3d/player/UnityPlayer;->mActivity:Landroid/app/Activity;
    if-nez v0, :has_activity
    const/4 v0, 0x%s
    return v0
    :has_activity""" % (registers, flag))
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
        'boolean duoQueueReady()',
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
    check('sendSurfaceChangedEvent()V' in methods, 'surface notification API missing')
    api.append('void sendSurfaceChangedEvent(){throw new AssertionError();}')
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
        def run(tool, *args):
            subprocess.run(['java', '-Xmx384m', '-Djava.io.tmpdir=' + str(tmp), '-cp', jar,
                            'com.android.tools.smali.' + tool + '.Main', *args], check=True)
        smali = tmp / 'engine'
        expected = set()
        with source.open('rb') as file:
            check(hashlib.file_digest(file, 'sha256').hexdigest() == SOURCE,
                  'expected the supplied 1.0.2 APK')
            file.seek(0)
            with ZipFile(file) as z:
                for name, selected in INPUTS.items():
                    raw = z.read(name)
                    check(selected <= dex_types(raw)[1], 'incomplete player input: '+name)
                    expected.update(native_methods(raw, selected))
                    (tmp / name).write_bytes(raw)
                    classes = ','.join('L' + s + ';' for s in sorted(selected))
                    run('baksmali', 'd', '-j', '2', '--classes', classes, '-o', smali, tmp / name)
        check(len(list(smali.rglob('*.smali'))) == len(ALLOW), 'unexpected smali count')
        bind_surface_resources(smali)
        bind_host_lifecycle(smali)
        bind_service_context(smali)
        compile_api(tmp, smali, ecj, platform)
        result = tmp / 'player.dex'
        run('smali', 'a', '-j', '2', '-o', result, smali)
        data = result.read_bytes()
        verify(data)
        check(native_methods(data, ALLOW) == expected, 'JNI declaration changed during assembly')
        for name in ('player.dex', 'stubs.jar'):
            (tmp / name).replace(output / name)
        print('Unity 2022.3.62f3c1: verified', len(ALLOW), 'player, FMOD and pacing classes,',
              len(expected), 'JNI signatures and compile API')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('jar', type=Path)
    parser.add_argument('--ecj', type=Path, default=ROOT / 'tools/ecj.jar')
    parser.add_argument('--platform', type=Path, default=ROOT / 'tools/sdk/android-35/android.jar')
    build(**vars(parser.parse_args()))
