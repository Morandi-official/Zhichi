"""Build an optional, self-contained Android ARM64 player with a local scene.
Use only for the private test build. No original SDK, identity or app manifest.
"""
from pathlib import Path
import sys
import xml.etree.ElementTree as XML
from zipfile import ZipFile, ZIP_DEFLATED
import os
import subprocess
sys.path.insert(0,str(Path(__file__).resolve().parent))
import content, scenes, player, rank_config

DATA='assets/bin/Data/data.unity3d'
NS='http://schemas.android.com/apk/res/android'
A='{'+NS+'}'

def metadata(path):
    XML.register_namespace('android',NS)
    tree=XML.parse(path)
    application=tree.find('application')
    application.set(A+'extractNativeLibs','true')
    XML.SubElement(application,'service',{A+'name':'cn.twoplay.arcade.SandPlayerService',
        A+'process':':sand',A+'exported':'false',A+'stopWithTask':'true'})
    host=next(x for x in application.findall('activity') if x.get(A+'name') in
              ('.MainActivity','cn.twoplay.arcade.MainActivity'))
    # Android 8 rejects a fixed orientation for translucent activities.
    # The visible app owns rotation and all user input.
    window=XML.SubElement(application,'activity',{
        A+'name':'cn.twoplay.arcade.SandActivity', A+'process':':sand',
        A+'exported':'false', A+'enableOnBackInvokedCallback':'false',
        A+'configChanges':host.get(A+'configChanges'),
        A+'theme':'@android:style/Theme.Translucent.NoTitleBar.Fullscreen'})
    for key in ('unity.splash-mode','unity.splash-enable','unity.launch-fullscreen',
                'unity.render-outside-safearea','unity.auto-report-fully-drawn','unityplayer.SkipPermissionsDialog'):
        value='0' if key=='unity.splash-mode' else 'true' if key in ('unityplayer.SkipPermissionsDialog','unity.render-outside-safearea') else 'false'
        XML.SubElement(application,'meta-data',{A+'name':key,A+'value':value})
    for key in ('unityplayer.UnityActivity','notch_support'):
        XML.SubElement(window,'meta-data',{A+'name':key,A+'value':'true'})
    tree.write(path,encoding='utf-8',xml_declaration=True)

def local_game(source):
    lib=Path(os.environ['DUO_UNITY_LIB']).resolve(strict=True)
    sys.path.insert(0,str(lib))
    import prices
    with content.original(source) as (z,_):
        rank=rank_config.build(z.read(rank_config.DATA))
        original=z.read(DATA)
        game=scenes.build(original)
        scenes.verify(original,game)
        assets,catalog=prices.build(z.read(prices.BUNDLE),z.read(prices.CATALOG),lib,source=z)
    return {DATA:game,prices.BUNDLE:assets,prices.CATALOG:catalog,rank_config.DATA:rank}

def victory_title(bundle):
    """Decode only the supplied game's win title. Keep its alpha and pixels."""
    from io import BytesIO
    import UnityPy
    for obj in UnityPy.load(bundle).objects:
        if obj.path_id != 986549925800181643 or obj.type.name != 'Texture2D':
            continue
        title=obj.read()
        if (title.m_Name,title.m_Width,title.m_Height)!=('settlement_gxtg',498,137):
            raise ValueError('Unexpected Unity victory title')
        png=BytesIO()
        title.image.save(png,format='PNG')
        return png.getvalue()
    raise ValueError('Missing Unity victory title')

def bridge(source,root):
    # Build a small ARM64 adapter. Neither an NDK sysroot nor libc is required.
    base=Path(__file__).resolve().parent
    zig=os.environ.get('DUO_ZIG','zig')
    env=dict(os.environ,ZIG_GLOBAL_CACHE_DIR=str(root/'zig-global'),ZIG_LOCAL_CACHE_DIR=str(root/'zig-cache'))
    def run(*args):
        subprocess.run([zig,*args],check=True,env=env)
    library=root/'libil2cpp.so'
    with content.original(source) as (z,_):
        library.write_bytes(z.read('lib/arm64-v8a/libil2cpp.so'))
    output=root/'libduo_sand.so'
    objs=[]
    for unit in ['edition','mixer','offer']:
        obj=root/(unit+'.o')
        run('cc','-target','aarch64-linux-android','-ffreestanding','-fno-stack-protector',
            '-fPIC','-fvisibility=hidden','-O2','-c',base/(unit+'.c'),'-o',obj)
        objs.append(obj)
    run('ld.lld','-shared','-z','max-page-size=16384','-z','now','-z','relro','-z','noexecstack',
        '-soname',output.name,'-s','--no-undefined',*objs,library,'-o',output)
    dynamic=subprocess.check_output(['readelf','-d',output],text=True)
    if dynamic.count('(NEEDED)')!=1 or '[libil2cpp.so]' not in dynamic:
        raise ValueError('Unexpected native interface dependencies')
    return output

def append(source,root):
    apk=root/'combined.apk'
    adapter=bridge(source,root)
    edits=local_game(source)
    engine=(root/'player'/'player.dex').read_bytes()
    player.verify(engine)
    with ZipFile(apk,'a') as out:
        player.verify_surface_resources(out.read('resources.arsc'))
        if 'classes6.dex' in out.namelist():
            raise ValueError('Unexpected DEX count')
        out.writestr('classes6.dex',engine,compress_type=ZIP_DEFLATED)
        for clip in sorted(Path('private/story').glob('*')):
            out.write(clip,'assets/sand_story/'+clip.name,compress_type=ZIP_DEFLATED)
        # local_game has loaded UnityPy from the pinned private SDK. The
        # original title texture is unmodified by the offline shop edits.
        import prices
        out.writestr('assets/sand_story/sand_end_won.png',victory_title(edits[prices.BUNDLE]),
                     compress_type=ZIP_DEFLATED)
        out.write(adapter,'lib/arm64-v8a/'+adapter.name,compress_type=ZIP_DEFLATED)
        content.add(source,out,edits)
    content.verify(source,apk,edits)

if __name__=='__main__':
    action,path=sys.argv[1:]
    if action=='metadata': metadata(Path(path)/'AndroidManifest.xml')
    elif action=='append': append(Path(os.environ['DUO_SAND_APK']),Path(path))
    else: raise SystemExit('unexpected step')
