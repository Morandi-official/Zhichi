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

def board_art(bundle):
    """Use original pixels for the win card and all ten level headers."""
    from io import BytesIO
    import UnityPy
    wanted={'settlement_gxtg':(498,137),'tanc':(142,74),'piaofen':(440,100),
            'settlement_bgjl':(494,115),'tli':(194,70),'jbi-001':(192,72),
            '1':(60,66),'2':(60,68),'3128':(62,68),'txk2':(66,66),
            'jt':(44,42),'tian':(290,70),'sp_2':(156,80),'sp':(156,80),
            'b5d4c282-f80c-461c-8cf6-3a8dd05e97bd':(370,37)}
    # The shop and prefabs share two names. Bind to the prefab copies.
    prefab={'tli':226430234023126116,'jbi-001':3974538215461306766}
    for k in range(6,11):
        wanted['di'+str(k)]=(118,118)
        wanted['ding'+str(k)]=(718,368)
    artwork={}
    for obj in UnityPy.load(bundle).objects:
        if obj.type.name!='Texture2D':continue
        name=obj.peek_name()
        if name not in wanted or prefab.get(name,obj.path_id)!=obj.path_id:continue
        texture=obj.read()
        if name in artwork or (texture.m_Width,texture.m_Height)!=wanted[name]:
            raise ValueError('Unexpected Unity board art: '+name)
        png=BytesIO()
        texture.image.save(png,format='PNG')
        artwork[name]=png.getvalue()
    if wanted.keys()!=artwork.keys():raise ValueError('Missing Unity board art')
    return artwork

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
        for key,data in board_art(edits[prices.BUNDLE]).items():
            name={'settlement_gxtg':'sand_end_won',
                  'b5d4c282-f80c-461c-8cf6-3a8dd05e97bd':'sand_score'}.get(key,key)
            path='assets/sand_story/'+name+'.png'
            if path in out.NameToInfo:raise ValueError('Duplicate header: '+name)
            out.writestr(path,data,compress_type=ZIP_DEFLATED)
        out.write(adapter,'lib/arm64-v8a/'+adapter.name,compress_type=ZIP_DEFLATED)
        content.add(source,out,edits)
    content.verify(source,apk,edits)

if __name__=='__main__':
    action,path=sys.argv[1:]
    if action=='metadata': metadata(Path(path)/'AndroidManifest.xml')
    elif action=='append': append(Path(os.environ['DUO_SAND_APK']),Path(path))
    else: raise SystemExit('unexpected step')
