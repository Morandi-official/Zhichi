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
RESOURCE_PACKAGE = 'cn.twoplay.arcade.unity'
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
    return declared_methods(data, selected, native=True)


def declared_methods(data, selected, *, native, static_api=False):
    """Inspect JNI declarations, implemented static entries or public instance methods."""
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
                if native:
                    if not flags & 0x100:
                        continue
                    check(not code, 'bad JNI declaration')
                elif static_api:
                    if not code or not flags & 0x8 or flags & 0x100:
                        continue
                elif not code or not flags & 1 or flags & (0x8 | 0x100):
                    continue
                cls, proto, name = struct.unpack_from('<HHI', data, methods+8*index)
                check(names[cls] == 'L'+owner+';', 'bad method owner')
                ret, offset = struct.unpack_from('<II', data, protos+12*proto+4)
                args = struct.unpack_from('<%dH' % u32(offset), data, offset+4) if offset else ()
                start = u32(strings+4*name)
                while data[start] & 128:
                    start += 1
                method = data[start+1:data.index(b'\0', start+1)].decode('ascii')
                signature = method+'('+''.join(names[x] for x in args)+')'+names[ret]
                result.add((owner, signature, bool(flags & 8)))
    return result


# Unity resolves this runtime proxy by name on UnityMain, before resolving
# the Android file directories. It has no ordinary DEX reference from PLAYER.
BRIDGE = 'bitter/jnibridge/JNIBridge'
BRIDGE_INVOKE = 'invoke(JLjava/lang/Class;Ljava/lang/reflect/Method;[Ljava/lang/Object;)Ljava/lang/Object;'
BRIDGE_CALLS = {
    'newInterfaceProxy(J[Ljava/lang/Class;)Ljava/lang/Object;',
    'disableInterfaceProxy(Ljava/lang/Object;)V',
}


def bridge_types(defined):
    return {name for name in defined if re.fullmatch(
        r'bitter/jnibridge/(?:JNIBridge(?:\$[A-Za-z0-9_]+)*|[a-z])', name)}


def player_inputs(archive):
    inputs = {name: set(classes) for name, classes in INPUTS.items()}
    bridge = set()
    for name in archive.namelist():
        if not re.fullmatch(r'classes(?:[2-9]|[1-9][0-9]+)?\.dex', name):
            continue
        data = archive.read(name)
        if b'Lbitter/jnibridge/' not in data:
            continue
        found = bridge_types(dex_types(data)[1])
        if found:
            check(not bridge.intersection(found), 'duplicate engine proxy definition')
            bridge.update(found)
            inputs.setdefault(name, set()).update(found)
    check(BRIDGE in bridge and len(bridge) <= 8, 'missing or unexpected Unity interface proxy')
    return inputs, bridge


def check_proxy(data, defined):
    proxy = bridge_types(defined)
    check(BRIDGE in proxy and len(proxy) <= 8, 'missing Unity JNI proxy')
    methods = declared_methods(data, {BRIDGE}, native=False, static_api=True)
    for signature in BRIDGE_CALLS:
        check((BRIDGE, signature, True) in methods, 'missing static proxy entry: ' + signature)
    native = native_methods(data, proxy)
    check((BRIDGE, BRIDGE_INVOKE, True) in native, 'missing native interface invocation')
    check(native <= {(BRIDGE, BRIDGE_INVOKE, True), (BRIDGE, 'delete(J)V', True)},
          'unexpected proxy native method')
    return proxy


def verify(data):
    refs, defined = dex_types(data)
    proxy = check_proxy(data, defined)
    check(defined == ALLOW | proxy, 'unexpected engine class set')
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
    entry = NS + 'UnityPlayer'
    api = declared_methods(data, {entry}, native=False)
    for signature in ('duoQueueReady()Z', 'duoAfterDisplay(Ljava/lang/Runnable;)Z', 'duoRenderCount()I',
                      'duoRenderState()I', 'duoMainThread()Ljava/lang/Thread;', 'duoTakeTimeout()Z'):
        check((entry, signature, False) in api, 'UnityMain API missing: ' + signature)
    external = {s for s in refs - defined if not s.startswith(
        ('android/', 'java/', 'javax/', 'dalvik/', 'org/json/', 'org/xml/', 'org/apache/'))}
    check(external == OPTIONAL, 'unexpected dependencies: ' + str(external ^ OPTIONAL))
    engine = data
    for banned in (b'AdsMgr', b'ADConfig', b'CloudSaveBridge', b'GiftUtils',
                   b'IApplication', b'MainActivity', b'UnityPlayerActivity', b'com/taptap/'):
        check(banned not in engine, 'unexpected app dependency ' + repr(banned))


def bind_surface_resources(smali):
    """Only retarget Resources.getIdentifier, never Android app identity.

    The resource table must also match the installed package. Unity's
    native window listener resolves unitySurfaceView with the Activity's
    package, independently of these Java-side lookups.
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
    display = re.search(r'(?ms)^\.method private updateDisplayInternal\(ILandroid/view/Surface;\)Z\n'
                        r'.*?^\.end method$', source)
    check(display and 'new-instance v2, Lcom/unity3d/player/L0;' in display[0]
          and 'iget-object v4, v3, Lcom/unity3d/player/U0;->a:Landroid/os/Handler;' in display[0]
          and 'invoke-static {v4, v2}, Landroid/os/Message;->obtain(Landroid/os/Handler;Ljava/lang/Runnable;)' in display[0]
          and '->-$$Nest$mnativeRecreateGfxState(' in (root / 'L0.smali').read_text(),
          'display updates no longer use the UnityMain handler')
    # Observe the two actual failed semaphore waits, not elapsed wall time.
    # Both are UI-thread paths. The overwritten temporary immediately becomes
    # the original log string. Leave Unity's timeouts, logs and branches intact.
    for method, reg, literal in (
            ("pauseUnity()V", "v1", " ms) while trying to pause the Unity Engine."),
            ("updateDisplayInternal(ILandroid/view/Surface;)Z", "v0",
             " ms) while trying detaching primary window.")):
        start = source.index('.method private ' + method + '\n')
        body = source[start:source.index('.end method', start)]
        marker = f'    const-string {reg}, "{literal}"'
        check(source.count(marker) == 1 and marker in body and
              'Semaphore;->tryAcquire(' in body.split(marker)[0], 'missing Unity shutdown wait')
        source = source.replace(marker, f'    const/4 {reg}, 0x1\n'
                                f'    iput-boolean {reg}, p0, Lcom/unity3d/player/UnityPlayer;->duoTimedOut:Z\n'
                                + marker)
    source = source.replace('.field private mQuitting:Z',
                            '.field private duoTimedOut:Z\n.field private mQuitting:Z')
    source += """
.method public duoTakeTimeout()Z
    .registers 3
    iget-boolean v0, p0, Lcom/unity3d/player/UnityPlayer;->duoTimedOut:Z
    const/4 v1, 0x0
    iput-boolean v1, p0, Lcom/unity3d/player/UnityPlayer;->duoTimedOut:Z
    return v0
.end method
"""
    # This player posts display work and nativeRender to the same UnityMain
    # Looper. An event in executeGLThreadJobs runs BEFORE that frame's render.
    # Count true native returns on the single writer only. No callbacks, extra
    # JNI transitions, or per-frame allocations. Rendering does not prove that
    # the compositor received a buffer.
    render_bridge = '-$$Nest$mnativeRender(Lcom/unity3d/player/UnityPlayer;)Z'
    original_render = """.method static bridge synthetic """ + render_bridge + """
    .registers 1

    invoke-direct {p0}, Lcom/unity3d/player/UnityPlayer;->nativeRender()Z

    move-result p0

    return p0
.end method"""
    bridge_call = 'invoke-static {p1}, Lcom/unity3d/player/UnityPlayer;->' + render_bridge
    check((root / 'T0.smali').read_text().count(bridge_call) == 1
          and source.count(original_render) == 1
          and source.count('->nativeRender()Z') == 1
          and source.count('.field private mQuitting:Z') == 1
          and 'duoRendered' not in source, 'unexpected UnityMain render bridge')
    render = """.method static bridge synthetic """ + render_bridge + """
    .registers 4

    iget v1, p0, Lcom/unity3d/player/UnityPlayer;->duoRendered:I
    if-nez v1, :enter
    const/4 v2, 0x1
    iput v2, p0, Lcom/unity3d/player/UnityPlayer;->duoState:I
    :enter
    invoke-direct {p0}, Lcom/unity3d/player/UnityPlayer;->nativeRender()Z
    move-result v0
    if-nez v1, :count
    const/4 v2, 0x2
    if-eqz v0, :result
    const/4 v2, 0x3
    :result
    iput v2, p0, Lcom/unity3d/player/UnityPlayer;->duoState:I
    :count
    if-eqz v0, :done
    const/16 v2, 0x10
    if-ge v1, v2, :done
    add-int/lit8 v1, v1, 0x1
    iput v1, p0, Lcom/unity3d/player/UnityPlayer;->duoRendered:I
    :done
    return v0
.end method"""
    source = source.replace(original_render, render).replace(
        '.field private mQuitting:Z', '.field private volatile duoState:I\n.field private volatile duoRendered:I\n.field private mQuitting:Z')
    # Keep the player's original branch conditions and return values. Only
    # the UnityMain thread writes the first-frame state. Never emit frame logs.
    callback = root / 'T0.smali'
    loop = callback.read_text()
    for state, guard, branch in (
        (4, 'U0;->b:Z', 'if-nez v1, :cond_24'),
        (5, 'U0;->c:Z', 'if-nez p1, :cond_33'),
        (6, 'UnityPlayer;->isFinishing()Z', 'if-nez p1, :cond_10a'),
    ):
        # v0 remains the render message type. Use v1 and p1, both dead on
        # the early-out edge and reloaded by the original loop tail.
        check(loop.count(branch) == (2 if state == 6 else 1) and guard in loop.split(branch)[0][-115:],
              'unexpected UnityMain early return ' + str(state))
        marker = """
    iget-object p1, p0, Lcom/unity3d/player/T0;->a:Lcom/unity3d/player/U0;
    iget-object p1, p1, Lcom/unity3d/player/U0;->i:Lcom/unity3d/player/UnityPlayer;
    const/4 v1, 0x""" + str(state) + """
    invoke-virtual {p1, v1}, Lcom/unity3d/player/UnityPlayer;->duoWaiting(I)V
"""
        if state == 6:
            loop = loop.replace(branch, 'if-eqz p1, :duo_can_render' + marker +
                                '    goto/16 :goto_10a\n    :duo_can_render', 1)
        else:
            loop = loop.replace(branch, branch + marker)
    callback.write_text(loop)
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

.method public duoAfterDisplay(Ljava/lang/Runnable;)Z
    .registers 3

    if-eqz p1, :unavailable
    iget-object v0, p0, Lcom/unity3d/player/UnityPlayer;->m_MainThread:Lcom/unity3d/player/U0;
    if-eqz v0, :unavailable
    iget-object v0, v0, Lcom/unity3d/player/U0;->a:Landroid/os/Handler;
    if-eqz v0, :unavailable
    invoke-virtual {v0, p1}, Landroid/os/Handler;->post(Ljava/lang/Runnable;)Z
    move-result v0
    return v0
    :unavailable
    const/4 v0, 0x0
    return v0
.end method

.method public duoMainThread()Ljava/lang/Thread;
    .registers 2
    iget-object v0, p0, Lcom/unity3d/player/UnityPlayer;->m_MainThread:Lcom/unity3d/player/U0;
    return-object v0
.end method

.method public duoRenderState()I
    .registers 2
    iget v0, p0, Lcom/unity3d/player/UnityPlayer;->duoState:I
    return v0
.end method

.method final duoWaiting(I)V
    .registers 4
    iget v0, p0, Lcom/unity3d/player/UnityPlayer;->duoRendered:I
    if-nez v0, :done
    iget v0, p0, Lcom/unity3d/player/UnityPlayer;->duoState:I
    if-eq v0, p1, :done
    const/4 v1, 0x2
    if-eq v0, v1, :done
    iput p1, p0, Lcom/unity3d/player/UnityPlayer;->duoState:I
    :done
    return-void
.end method

.method public duoRenderCount()I
    .registers 2

    iget v0, p0, Lcom/unity3d/player/UnityPlayer;->duoRendered:I
    return v0
.end method
"""
    source = source.replace(original[0], new_finish) + ready
    check('Landroid/app/Activity;->finish()V' not in source, 'player can finish the host')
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
        'boolean duoQueueReady()', 'boolean duoAfterDisplay(java.lang.Runnable done)',
        'int duoRenderCount()', 'int duoRenderState()', 'java.lang.Thread duoMainThread()', 'boolean duoTakeTimeout()',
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
                inputs, proxy = player_inputs(z)
                for name, selected in inputs.items():
                    raw = z.read(name)
                    check(selected <= dex_types(raw)[1], 'incomplete player input: '+name)
                    expected.update(native_methods(raw, selected))
                    (tmp / name).write_bytes(raw)
                    classes = ','.join('L' + s + ';' for s in sorted(selected))
                    run('baksmali', 'd', '-j', '2', '--classes', classes, '-o', smali, tmp / name)
        check(len(list(smali.rglob('*.smali'))) == len(ALLOW | proxy), 'unexpected smali count')
        bind_surface_resources(smali)
        bind_host_lifecycle(smali)
        compile_api(tmp, smali, ecj, platform)
        result = tmp / 'player.dex'
        run('smali', 'a', '-j', '2', '-o', result, smali)
        data = result.read_bytes()
        verify(data)
        check(native_methods(data, ALLOW | proxy) == expected, 'JNI declaration changed during assembly')
        for name in ('player.dex', 'stubs.jar'):
            (tmp / name).replace(output / name)
        print('Unity 2022.3.62f3c1: verified', len(ALLOW | proxy), 'player, FMOD, JNI proxy and pacing classes,',
              len(expected), 'JNI signatures and compile API')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('jar', type=Path)
    parser.add_argument('--ecj', type=Path, default=ROOT / 'tools/ecj.jar')
    parser.add_argument('--platform', type=Path, default=ROOT / 'tools/sdk/android-35/android.jar')
    build(**vars(parser.parse_args()))
