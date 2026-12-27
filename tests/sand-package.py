"""Check an assembled APK against the exact private input. No network or APK writes."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import sys
from zipfile import ZIP_STORED, ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools/native-sand'))
sys.path.insert(0, str(Path(os.environ['DUO_UNITY_LIB']).resolve(strict=True)))
import UnityPy
import content
import player
import prices
import scenes
import rank_config

if not __debug__:
    raise SystemExit('Enable assertions')

HOME_ART = 'Assets/Addressables/SandArt/Raw/prefabs/74987268-55f6-4506-8305-cb935153c950.jpg'


def check_renderers(original, files):
    # Decode the two APK records independently of the build-time rewriting.
    def settings(members):
        record, = (o for o in members['globalgamemanagers'].objects.values()
                   if o.type.name == 'BuildSettings')
        raw = record.get_raw_data()
        assert len(raw) == 224
        return raw

    before, after = settings(scenes.bundle(original).files), settings(files)
    assert struct.unpack_from('<III', before, 212) == (2, 21, 11)
    assert struct.unpack_from('<III', after, 212) == (2, 11, 21)
    assert before[:216].replace(b'Assets/Scenes/Load.unity', b'Assets/Scenes/Play.unity', 1) == after[:216]
    # ShaderCompilerPlatform IDs differ from GraphicsDeviceType. Both the
    # GLES3 and Vulkan variants must remain present for the startup scene.
    shaders = [obj for member in files.values() if hasattr(member, 'objects')
               for obj in member.objects.values() if obj.type.name == 'Shader']
    assert len(shaders) == 84
    assert all(obj.read_typetree()['platforms'] == [9, 18] for obj in shaders)


def check_local_catalog(source, apk, output):
    # Verify the actual APK, independently of the list used by prices.build.
    original = json.loads(source.read(prices.CATALOG))
    built = json.loads(output)
    ignore = {'m_EntryDataString', 'm_ExtraDataString'}
    assert {k:v for k,v in original.items() if k not in ignore} == {
        k:v for k,v in built.items() if k not in ignore}
    extra0, entries0, before = prices.locations(original)
    extra1, entries1, after = prices.locations(built)
    assert before.keys() == after.keys()
    deps = {'fonts_assets_all_9d4067a43694e105a24f07c99089cf8c.bundle': 707585214,
            'sandartlevelcontent_assets_all_886cac5f85ecdcfa292d0f219bf9668e.bundle': 3368398254}
    game = Path(prices.BUNDLE).name
    assert set(deps) | {game} <= before.keys()
    for key, (field, offset, pos, end, old) in before.items():
        changed_field, new_offset, new_pos, new_end, new = after[key]
        assert field == changed_field
        assert extra0[offset:pos] == extra1[new_offset:new_pos]
        entries1[field:field+4] = entries0[field:field+4]
        if key in deps:
            path = 'assets/aa/Android/' + key
            assert old['m_Crc'] == deps[key] and old['m_UseUWRForLocalBundles'] is False
            assert new == dict(old, m_Crc=0)
            assert apk.getinfo(path).compress_type == ZIP_STORED
            blob = apk.read(path)
            assert blob == source.read(path) and len(blob) == new['m_BundleSize']
            assert prices.inspect(UnityPy.load(blob)) == deps[key]
        elif key == game:
            assert new == dict(old, m_Crc=0, m_BundleSize=apk.getinfo(prices.BUNDLE).file_size,
                               m_Hash=hashlib.sha256(apk.read(prices.BUNDLE)).hexdigest()[:32])
        else:
            assert extra0[offset:end] == extra1[new_offset:new_end] and old == new
    # In this pinned 1.0.2 catalog row 7 is BeachUI's RawImage. Row 1087
    # is the original beach Texture2D and row 1088 is its sibling Sprite.
    home, raw = 4 + 7 * 28, 4 + 1087 * 28
    old_home = struct.unpack_from('<7i', entries0, home)
    art = struct.unpack_from('<7i', entries0, raw)
    assert original['m_InternalIds'][old_home[0]] == 'Assets/Addressables/BeachUI/beach-background.png'
    assert original['m_InternalIds'][art[0]] == HOME_ART
    assert original['m_resourceTypes'][art[6]]['m_ClassName'] == 'UnityEngine.Texture2D'
    assert old_home[6] == art[6] and old_home[2] != art[2]
    assert struct.unpack_from('<7i', entries1, home) == art[:4] + old_home[4:]
    entries1[home:home+16] = entries0[home:home+16]
    # Compare all 4,232 rows including every gameplay and loading address.
    assert entries1 == entries0


def check_local_start(original, bundle, catalog):
    # Main.Start awaits the configuration tables before it opens UIMgr.
    # Both a location and a matching address key must survive packaging.
    files = scenes.bundle(bundle).files
    check_renderers(original, files)
    scene = files['level0'].objects
    assert all(obj.read().m_IsActive for obj in scene.values() if obj.type.name == 'GameObject')
    # Awake initializes the local managers before Main.Start queries the
    # profile. The enabled beach loader must never point at a launcher.
    controls = {o.read().m_Name for o in scene.values() if o.type.name == 'GameObject'}
    assert {'UIRoot', 'BeachLoading', 'MintBucket', 'MascotShadow', 'Status'} <= controls
    assert not {'CloudSaveManager', 'btnload'} & controls
    assert [m.component.path_id for m in scene[7].read().m_Component] == [21,59,60,61,62]
    for key, script, enabled in [(59,'Load',0),(66,'BeachLoadingView',1),(73,'Main',1)]:
        mono = scene[key].read(check_read=False)
        assert mono.m_Script.read().m_ClassName == script and mono.m_Enabled == enabled
    for key in (59,66):
        refs = list(struct.iter_unpack('<iq', scene[key].get_raw_data()[32:]))
        assert refs[4:6] == [(0,0),(0,14)]
    manager = scene[60].get_raw_data()
    assert manager[32:68] == b''.join(struct.pack('<iq', 0, ref) for ref in (24,38,25))
    prefabs = re.findall(rb'Assets/Addressables/[^\0]+?\.prefab', manager)
    assert len(prefabs) == 21
    prefix = 'Assets/Addressables/SandArt/'
    required = {s.decode() for s in prefabs}
    required.update(prefix+'Prefabs/prefabs/views/'+view+'View.prefab' for view in ('main','collect','shop'))
    required.add(prefix+'Raw/audios/bgm2.mp3')
    for group, names in [('Raw',('constant','shop','item','guide','moregame')), ('WeChat',('level','collect'))]:
        required.update(prefix+group+'/configs/'+name+'SHCfg.json' for name in names)
    keys = base64.b64decode(catalog['m_KeyDataString'], validate=True)
    assert required <= set(catalog['m_InternalIds'])
    for address in required:
        assert address.encode() in keys, address


def check_game_contract(data, bridge):
    # This build accepts only this game's IL2CPP 31 metadata. Match actual
    # managed signatures and generated control names against the JNI adapter.
    assert struct.unpack_from('<II',data) == (0xfab11baf,31)
    def section(k):
        start, size = struct.unpack_from('<II',data,8+8*k)
        return data[start:start+size]
    names = section(2)
    def name(i):
        return names[i:names.index(0,i)].decode()
    literals = section(1)
    controls = {literals[i:i+n] for n,i in struct.iter_unpack('<II',section(0)) if n < 32}
    for key in (b'BeachStartButton', b'BeachLibraryHeader', b'PageTitle', b'startBtn',
                b'BeachHome', b'BeachStatusBar', b'BeachSettingsButton', b'StaminaPill',
                b'CoinPill', b'BeachNavigation', b'BeachRankButton', b'SocialCloseButton'):
        assert key in controls and key+b'\0' in bridge, key
    types = list(struct.iter_unpack('<16i8HII',section(19)))
    ids = {(name(t[1])+'.'+name(t[0])).lstrip('.'):t for t in types}
    methods, params = section(5), section(10)
    # Optional parameter type indices include flags. Its serialized default
    # carries the plain type (e.g. AddProps' optional Int32 count).
    defaults = {i:t for i,t,_ in struct.iter_unpack('<3i', section(6))}
    def param_type(i):
        declared = struct.unpack_from('<i',params,12*i+8)[0]
        return defaults.get(i, declared)
    def check(owner, method, result, *args, static=False):
        t = ids[owner]
        matches = []
        for index in range(t[9],t[9]+t[16]):
            m = struct.unpack_from('<9i',methods,index*36)
            if name(m[0]) != method or m[8] >> 16 != len(args):
                continue
            inputs = tuple(param_type(m[4]+i) for i in range(len(args)))
            matches.append((m[7]&23,m[2],inputs))
        assert matches == [(22 if static else 6,ids[result][2],tuple(ids[a][2] for a in args))], method
        assert method.encode()+b'\0' in bridge, method
    # These are the exact instance overloads used by home.h. In particular
    # Transform.Find and the public SetParent(transform, bool) are retained.
    tr = 'UnityEngine.Transform'
    check('UnityEngine.UI.Image','get_sprite','UnityEngine.Sprite')
    check('UnityEngine.Sprite','get_texture','UnityEngine.Texture2D')
    check('UnityEngine.Object','get_name','System.String')
    for prop in ('get_width','get_height'):
        check('UnityEngine.Texture',prop,'System.Int32')
    check('UnityEngine.UI.RawImage','get_texture','UnityEngine.Texture')
    check('UnityEngine.UI.RawImage','set_texture','System.Void','UnityEngine.Texture')
    check('SandArtMatch.Port.UI.PortSpriteBinding','Set','System.Void',tr,'System.String',static=True)
    check('SandArtMatch.Port.UI.PortGMState','GetOverride','System.String','System.String','System.String',static=True)
    check(tr,'Find',tr,'System.String')
    check(tr,'get_localPosition','UnityEngine.Vector3')
    check(tr,'set_localPosition','System.Void','UnityEngine.Vector3')
    check(tr,'set_localScale','System.Void','UnityEngine.Vector3')
    check('UnityEngine.UI.Selectable','get_targetGraphic','UnityEngine.UI.Graphic')
    check('UnityEngine.UI.Selectable','set_targetGraphic','System.Void','UnityEngine.UI.Graphic')
    check('UnityEngine.Behaviour','set_enabled','System.Void','System.Boolean')
    check('UnityEngine.Behaviour','get_enabled','System.Boolean')
    check(tr,'get_parent',tr)
    check(tr,'get_childCount','System.Int32')
    check(tr,'GetChild',tr,'System.Int32')
    check('UnityEngine.RectTransform','set_sizeDelta','System.Void','UnityEngine.Vector2')
    check('UnityEngine.RectTransform','get_rect','UnityEngine.Rect')
    check('UnityEngine.UI.Selectable','IsInteractable','System.Boolean')
    check('UnityEngine.UI.Button','get_onClick','ButtonClickedEvent')
    check('UnityEngine.Events.UnityEvent','Invoke','System.Void')
    for getter in ('get_interactable','get_blocksRaycasts'):
        check('UnityEngine.CanvasGroup',getter,'System.Boolean')
    for getter in ('get_content','get_viewport'):
        check('UnityEngine.UI.ScrollRect',getter,'UnityEngine.RectTransform')
    check('UnityEngine.UI.ScrollRect','StopMovement','System.Void')
    check('UnityEngine.UI.ScrollRect','set_verticalNormalizedPosition','System.Void','System.Single')
    check('TMPro.TMP_Text','set_color','System.Void','UnityEngine.Color')
    check('TMPro.TMP_Text','set_fontSize','System.Void','System.Single')
    check(tr,'SetParent','System.Void',tr,'System.Boolean')
    for setter in ('SetAsFirstSibling','SetAsLastSibling'):
        check(tr,setter,'System.Void')
    check('UnityEngine.GameObject','SetActive','System.Void','System.Boolean')
    check('UnityEngine.GameObject','get_activeSelf','System.Boolean')
    for getter in ('get_Gold','get_PassLevelNum'):
        check('Game.Datas.UserData',getter,'System.Int32')
    for getter in ('GetSandRecord','GetProps'):
        check('Game.Datas.UserData',getter,'System.Int32','System.String')
    check('Game.Datas.UserData','AddProps','System.Void','System.String','System.Int32')
    check('SandArtMatch.Port.UI.PortUIFlow','get_User','Game.Datas.UserData',static=True)
    check('Game.Datas.UserData','AddSandRecord','System.Void','System.String')
    check('Game.Datas.UserData','set_Gold','System.Void','System.Int32')
    check('Core.Mgr.UIMgr','GetViewById','Core.Base.BaseUI','UIID')
    check('SandArtMatch.Port.PortLoading','get_IsTransitioning','System.Boolean',static=True)
    check('SandArtMatch.Port.UI.PortUIBinding','Find','UnityEngine.Transform',
          'UnityEngine.Transform','System.String',static=True)
    check('SandArtMatch.Port.UI.PortGameUI','get_Session','Game.Port.Gameplay.SandGameSession')
    check('Game.Port.Gameplay.SandGameSession','get_Level','Game.Port.Gameplay.SandLevelConfig')
    for prop in ('get_UsedSlots','get_UnlockedSlots'):
        check('Game.Port.Gameplay.SandGameSession',prop,'System.Int32')
    check('Game.Datas.UserData','get_Sand','Game.Datas.SandUserRunData')
    check('Game.Datas.UserData','get_Gold','System.Int32')
    check('Game.Datas.UserData','get_IsUnlimitedStamina','System.Boolean')
    check('SandArtMatch.Port.UI.PortElsshUI','get_Simulation','SandArtMatch.Port.SubGame.ElsshSimulation')


def check_prefabs(env):
    # Confirm the active root that UIMgr returns actually has the controller
    # class used by the readiness probe, plus touch routing on all three UIs.
    expected = {'mainUI':'PortMainUI', 'gameUI':'PortGameUI', 'elsshGameUI':'PortElsshUI',
                'mainView':'PortHomeView','shopView':'PortHomeView','collectView':'PortHomeView'}
    for address, ptr in env.container.items():
        key = Path(address).stem
        if key not in expected or not address.endswith('.prefab'):
            continue
        obj = ptr.read()
        assert obj.m_IsActive and obj.m_Name == key
        scripts = set()
        for ref in obj.m_Component:
            behavior = ref.component.deref().read(check_read=False)
            script = getattr(behavior,'m_Script',None)
            if script and behavior.m_Enabled:
                scripts.add(script.read().m_ClassName)
        assert expected.pop(key) in scripts
        if key.endswith('UI'):
            assert {'GraphicRaycaster','CanvasScaler'} <= scripts
    assert not expected


def check_queue_art(env):
    # Walk each *instantiated prefab path* independently of the patch's IDs.
    # The separate key used during unlock must retain its authored transform.
    roots = {Path(a).stem: p.read() for a,p in env.container.items()
             if a.endswith(('/entities/bucketKey.prefab','/entities/bucketLock.prefab'))}
    def transform(path):
        parent,*parts = path.split('/')
        node = roots[parent]
        for child in parts:
            tr, = (r.component.deref().read() for r in node.m_Component
                   if r.component.deref().type.name=='Transform')
            result, = (c.deref() for c in tr.m_Children
                       if c.read().m_GameObject.read().m_Name==child)
            node = result.read().m_GameObject.read()
        return result
    def floats(v):
        return struct.pack('<3f',v.x,v.y,v.z)

    key = transform('bucketKey/keyPoint')
    lock = transform('bucketLock/model/suo')
    target = transform('bucketLock/keyPoint')
    assert floats(key.read().m_LocalPosition)==struct.pack('<3f',0,1.98,-.62)
    assert floats(key.read().m_LocalScale)==struct.pack('<3f',.7,.7,.7)
    assert floats(lock.read().m_LocalScale)==struct.pack('<3f',.112,.112,.112)
    assert floats(target.read().m_LocalPosition)==struct.pack('<3f',0,1,-.5)
    # Restore just the seven changed float32 fields in the hash input.
    # The entire decompressed stream must then match ci.126, including the
    # old shop edits, colliders, animation clips and all shared objects.
    files = list(env.file.files.values())
    assert lock.assets_file is key.assets_file is files[0]
    blocks = [(lock.byte_start+40, struct.pack('<3f',.155,.155,.155)),
              (key.byte_start+36, struct.pack('<4f',-0.,1,1,1))]
    stream = memoryview(files[0].reader.bytes)
    h = hashlib.sha256()
    pos = 0
    for start,old in sorted(blocks):
        assert pos<=start and start+len(old)<=len(stream)
        h.update(stream[pos:start])
        h.update(old)
        pos = start+len(old)
    h.update(stream[pos:])
    for member in files[1:]:
        h.update(member.reader.bytes if hasattr(member,'reader') else member.bytes)
    assert h.hexdigest()=='51a9f41702fd05e374c73c96ed3228285a82dec7eb5bf687dde9b81f860e5a79'
    print('Queue art: only seven local transform fields differ from ci.126')


def check_home_nodes(env):
    # Verify object paths in the shipped serialized scene. Checking the names
    # of the standalone sprites alone would miss a broken reference or parent.
    roots = {Path(a).stem:p.read() for a,p in env.container.items()
             if a.endswith(('/gameUI.prefab','/mainUI.prefab','/mainView.prefab','/shopView.prefab',
                            '/collectView.prefab','/collectViewItem.prefab','/shopViewItem.prefab'))}
    def components(node):
        return [r.component.deref().read(check_read=False) for r in node.m_Component]
    def follow(path):
        root,*parts = path.split('/')
        node = roots[root]
        for part in parts:
            tr, = (c for c in components(node) if hasattr(c,'m_Children'))
            node, = (obj for ref in tr.m_Children if (obj:=ref.read().m_GameObject.read()).m_Name == part)
        return node
    for path,expected in {
        'mainView/centerAlignment/startBtn/ann':'SkeletonGraphic',
        'mainView/top/settingBtn':'Button',
        'mainUI/bottom/layout/main':'Button',
        'mainUI/bottom/layout/collect':'Button',
        'mainUI/bottom/layout/shop':'Button',
        'mainUI/bottom/qieye':'SandArtImage',
        'mainUI/bottom/locator':'SandArtImage',
        'mainUI/bottom/layout/main/zhuye':'SandArtImage',
        'mainUI/bottom/layout/collect/lians':'SandArtImage',
        'mainUI/bottom/layout/shop/shandian':'SandArtImage',
        'shopView/top/kuan':'SandArtImage',
        'collectView/top/kuan':'SandArtImage',
    }.items():
        assert any(getattr(c,'m_Script',None) and c.m_Enabled and
                   c.m_Script.read().m_ClassName == expected for c in components(follow(path))),path

    def behaviour(path, name):
        script, = (c for c in components(follow(path)) if getattr(c, 'm_Script', None)
                   and c.m_Script.read().m_ClassName == name)
        assert script.m_Enabled
        return script.object_reader.read_typetree()

    # Match the prefab's IDs to the ordered theme arrays, not to file
    # naming alone. The three buttons and their child graphics are distinct.
    cfg,=json.loads(behaviour('gameUI','SandArtNodeBinding')['customComponentsJson'])
    groups={'bgSprites':['ui3d/bg','ui3d/targetController/di','ui3d/targetController/ding'],
            'uiSprites':['top/shezhi','bottom/propsRoot/remove/zt','bottom/propsRoot/refresh/sx',
                         'bottom/propsRoot/magnet/ct','bottom/dik']}
    for group, nodes in groups.items():
        assert len(cfg[group])==len(nodes)
        for entry,node in zip(cfg[group],nodes):
            path='gameUI/'+node
            assert entry['__id__'] in behaviour(path,'SandArtNodeBinding')['sourceComponentIds'],path
            image=behaviour(path,'SandArtImage')
            assert bool(image['m_RaycastTarget'])==(node=='top/shezhi'),path
            if '/propsRoot/' in node:
                owner=path.rsplit('/',1)[0]
                assert behaviour(owner,'Button')['m_Interactable']
                assert behaviour(owner,'Image')['m_RaycastTarget']
    strip,=(c for c in components(follow('gameUI/bottom/dik')) if hasattr(c,'m_Children'))
    assert (strip.m_AnchoredPosition.x,strip.m_AnchoredPosition.y)==(0,-120)
    assert (strip.m_SizeDelta.x,strip.m_SizeDelta.y)==(750,227)

    target='gameUI/ui3d/targetController'
    tr, = (c for c in components(follow(target)) if hasattr(c,'m_Children'))
    assert [r.read().m_GameObject.read().m_Name for r in tr.m_Children]==['di','bg','sandBoard','ding']
    layer=behaviour(target+'/di','SandArtImage')
    assert not layer['m_RaycastTarget'] and layer['m_Type']==1 and layer['m_FillCenter']
    rim, = (c for c in components(follow(target+'/di')) if hasattr(c,'m_Children'))
    assert (rim.m_AnchoredPosition.x,rim.m_AnchoredPosition.y)==(0,4)
    assert (rim.m_SizeDelta.x,rim.m_SizeDelta.y)==(580,600)

    # The prefab lays out the first frame before the virtual grid takes over.
    # Check the actual hierarchy independently of the build-time PathIDs.
    grid = behaviour('collectView/scrollView/view/content', 'SandArtLayout')
    rect, = (c for c in components(follow('collectViewItem')) if hasattr(c, 'm_SizeDelta'))
    width, height = grid['cellSize']['x'], grid['cellSize']['y']
    assert (width, height) == (rect.m_SizeDelta.x, rect.m_SizeDelta.y) == (229, 302)
    assert (grid['layoutType'], grid['paddingLeft'], grid['paddingTop']) == (3, 25, 5)
    assert (width + grid['spacingX'], height + grid['spacingY']) == (237, 312)
    assert follow('collectViewItem/lock').m_IsActive
    assert not follow('collectViewItem/unlock').m_IsActive
    for path in ('collectViewItem/unlock/nameLabel', 'collectViewItem/orderLabel',
                 'shopViewItem/quantityLabel', 'shopViewItem/buyBtn/layout/label'):
        assert follow(path).m_IsActive
        assert not behaviour(path, 'TextMeshProUGUI')['m_text'].strip()
    assert behaviour('shopViewItem/nameLabel', 'TextMeshProUGUI')['m_text'] == '加载中…'
    assert behaviour('shopViewItem/buyBtn', 'Button')['m_Interactable']


def check_beach_art(env):
    levels = {'Assets/Addressables/SandArt/Raw/uiSprites/game/bg%d.jpg' % i for i in range(1, 11)}
    textures = {address:ptr.read() for address, ptr in env.container.items()
                if (address == HOME_ART or address in levels) and ptr.deref().type.name == 'Texture2D'}
    assert textures.keys() == levels | {HOME_ART}
    home = textures[HOME_ART]
    assert (home.m_Width, home.m_Height, home.m_TextureFormat) == (750, 1680, 3)
    assert hashlib.sha256(home.get_image_data()).hexdigest() == (
        '08f2fd947657bc16ad904a4dd4ef2a88fff80e124c4e5a59525d9babf2db2422')


def check_rim_art(env, apk):
    from io import BytesIO
    from PIL import Image
    # Match decoded RGBA, not just filenames or PNG packaging. The lives
    # and gold bars also have separate copies under the shop prefab.
    extra=set("tanc piaofen settlement_bgjl tli jbi-001 1 2 3128 txk2 jt tian sp_2 sp sand_score".split())
    for obj in env.objects:
        if obj.type.name!='Texture2D':continue
        key=obj.peek_name()
        if key=='b5d4c282-f80c-461c-8cf6-3a8dd05e97bd':key='sand_score'
        if key not in extra:continue
        original=obj.read().image.convert('RGBA')
        with Image.open(BytesIO(apk.read('assets/sand_story/'+key+'.png'))) as actual:
            assert actual.size==original.size and actual.convert('RGBA').tobytes()==original.tobytes(),key
        extra.remove(key)
    assert not extra,extra
    files={path:ptr for path,ptr in env.container.items() if '/uiSprites/game/' in path}
    for i in range(1,11):
        name=f'bg{i}.jpg'
        texture=next(ptr for path,ptr in env.container.items()
                     if path=='Assets/Addressables/SandArt/Raw/uiSprites/game/'+name
                     and ptr.deref().type.name=='Texture2D')
        sprite=files['Assets/Addressables/SandArt/Generated/Sprites/uiSprites/game/'+name+'.asset'].read()
        source=texture.read()
        assert source.m_Name==f'bg{i}' and (source.m_Width,source.m_Height)==(750,1680),name
        assert sprite.m_RD.texture.path_id==texture.path_id,name
        rect=sprite.m_Rect
        assert (rect.x,rect.y,rect.width,rect.height)==(0,0,750,1680),name
        for key,sz in [('zt',(120,120)),('sx',(120,120)),('ct',(120,120)),('shezhi',(80,80)),('dik',(750,227))]:
            name=f'{key}{i}.png'
            texture=next(ptr for path,ptr in env.container.items()
                         if path=='Assets/Addressables/SandArt/Raw/uiSprites/game/'+name
                         and ptr.deref().type.name=='Texture2D')
            sprite=files['Assets/Addressables/SandArt/Generated/Sprites/uiSprites/game/'+name+'.asset'].read()
            image=texture.read()
            assert (image.m_Width,image.m_Height)==sz,name
            assert sprite.m_RD.texture.path_id==texture.path_id,name
        for key,sz in [('di',(118,118)),('ding',(718,368))]:
            name=f'{key}{i}.png'
            address='Assets/Addressables/SandArt/Raw/uiSprites/game/'+name
            texture=next(ptr for path,ptr in env.container.items()
                         if path==address and ptr.deref().type.name=='Texture2D')
            original=texture.read().image.convert('RGBA')
            with Image.open(BytesIO(apk.read('assets/sand_story/'+name))) as actual:
                assert actual.size==original.size==sz
                assert actual.convert('RGBA').tobytes()==original.tobytes(),name
            if key=='di':
                sprite=files['Assets/Addressables/SandArt/Generated/Sprites/uiSprites/game/'+name+'.asset'].read()
                b=sprite.m_Border
                assert (b.x,b.y,b.z,b.w)==(33,40,33,30)
    path,=(p for p in apk.namelist() if p.startswith("assets/aa/Android/sandartlevelcontent_assets_all_"))
    levels,=(json.loads(o.read().m_Script) for o in UnityPy.load(apk.read(path)).objects
             if o.type.name=='TextAsset' and o.peek_name()=='levelSHCfg')
    assert len(levels)==2500
    for i,row in enumerate(sorted(levels.values(),key=lambda v:int(v['id']))):
        assert int(row['id'])==i+101 and int(row['bg'])==int(row['ui'])==1+i//5%10
    print('Unity scene order, ten sets of frames, headers, backgrounds, tools, footers and 2500 theme assignments OK')

original = Path(os.environ['DUO_SAND_APK'])
apk = Path(sys.argv[1])
data = 'assets/bin/Data/data.unity3d'
with content.original(original) as (source,_), ZipFile(apk) as z:
    recovery = {n.removeprefix('assets/sand/') for n in z.namelist() if n.startswith('assets/sand/')}
    assert not any(n.startswith(('assets/', 'cocos-js/', 'src/')) for n in recovery)
    assert not {'classic.js', 'application.js', 'lw_version.json'} & recovery
    assert {'runtime.html', 'gallery.js', 'host.js', 'launcher.png'} <= recovery
    assert {f'levels/{i}.json' for i in range(100)} <= recovery
    for n in ('app.js', 'sand/runtime.html', 'sand/home.js', 'sand/gallery.js', 'sand/offline.js'):
        source_text = z.read('assets/' + n).decode('utf-8')
        assert not re.search(r'经典\s*100|沙桶消消乐|\b(sandClassic|showClassic|sandSwitched)\b|sand/runtime.html#unity|classic[.]js', source_text), n
    assert not z.testzip()
    engine = z.read('classes6.dex')
    player.verify(engine)
    # The actual packaged proxy must come from the pinned private Unity input.
    inputs, proxy = player.player_inputs(source)
    assert player.bridge_types(player.dex_types(engine)[1]) == proxy
    expected = set()
    for dex, classes in inputs.items():
        if classes & proxy:
            expected.update(player.native_methods(source.read(dex), classes & proxy))
    assert player.native_methods(engine, proxy) == expected
    player.verify_surface_resources(z.read('resources.arsc'))
    runtime = json.loads(z.read('assets/bin/Data/RuntimeInitializeOnLoads.json'))['root']
    assert [(r['className'], r['methodName']) for r in runtime if r['assemblyName']=='Assembly-CSharp'] == [
        ('PortPopupAds','ResetSession')]
    adapter = z.read('lib/arm64-v8a/libduo_sand.so')
    assert adapter[:6] == b'\x7fELF\x02\x01' and adapter[18:20] == b'\xb7\x00'
    for key in ('exchange','frameNumber','quality','wallet','inventory','grant','sceneStage','refreshHome','scrollAlbum','pressRank','selectLevel'):
        assert b'Java_com_unity3d_player_LocalGame_'+key.encode()+b'\0' in adapter
    edits = {k:z.read(k) for k in (data,prices.BUNDLE,prices.CATALOG,rank_config.DATA)}
    original_data = source.read(data)
    scenes.verify(original_data,edits[data])
    check_local_start(original_data,edits[data],json.loads(edits[prices.CATALOG]))
    rank_config.verify(source.read(rank_config.DATA),edits[rank_config.DATA])
    check_game_contract(edits[rank_config.DATA],adapter)
    env = UnityPy.load(edits[prices.BUNDLE])
    check_prefabs(env)
    check_queue_art(env)
    check_home_nodes(env)
    check_beach_art(env)
    check_rim_art(env,z)
    records = {k:json.loads(v.read().m_Script) for k,v in prices.text_assets(env).items()}
    settings = records[prices.CONSTANTS]
    assert settings['9']['value'] == ['100', '100']
    assert settings['6']['value'] == ['0'] and settings['8']['value'] == ['2']
    assert [settings[str(i)]['value'] for i in range(20,24)] == [
        ['1',str(p)] for p in (160,200,380,380)]
    assert [prices.PRICES[item,1] for item in (4001,4002,4003)] == [160,200,380]
    assert [prices.PRICES[item,3] for item in (4001,4002,4003)] == [400,500,950]
    assert [prices.PRICES[3001,seconds] for seconds in (600,1200,1800)] == [160,280,400]
    assert prices.PRICES[2001,5] == 240
    shop = records[prices.SHOP]
    assert len(shop)==20
    for row in shop.values():
        assert row['item']!=5001 and row['costType']==2
        assert row['costSum']==prices.PRICES[row['item'],row['count']]
    for item in (4001,4002,4003):
        assert 2*prices.PRICES[item,3]==5*prices.PRICES[item,1]
    desc = prices.locations(json.loads(edits[prices.CATALOG]))[-1][Path(prices.BUNDLE).name][-1]
    assert desc['m_Crc']==0 and not desc['m_UseUWRForLocalBundles']
    assert prices.inspect(env)==prices.OFFLINE_CRC==1980144211
    assert z.getinfo(prices.BUNDLE).compress_type==0
    del env
    check_local_catalog(source, z, edits[prices.CATALOG])
content.verify(original,apk,edits)
print('Private APK: player, coin shop, scene references, CRC and local data verified.')
