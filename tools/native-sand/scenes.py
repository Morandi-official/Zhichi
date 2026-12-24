"""Build a dedicated local play scene from the supplied Unity 1.0.2 assets.

Requires UnityPy 1.25.4. The original Main behaviour is a scene component,
not a complete standalone scene. Keep its camera host, UI and audio graph.
This packs serialized game objects only. It neither reimplements platform
services nor modifies IL2CPP code, receipts, accounts or saved data.
"""
from copy import copy
from hashlib import sha256
import struct

SOURCE = '351fc1b7b47a2752913102ac2a8790dcc1aeea2c59d1c5802d20d32bfc42a3df'
# Preserve local IDs of UIMgr's SandUIRoot (24), UILoading (38) and camera
# (25), including the real animated beach loading view and its status text.
HOST = {1, 2, 3, 6, 7, 10, 11, 20, 21, 23, 24, 25, 26, 27, 28, 29,
        37, 38, 41, 51, 55, 57, 58, 59, 60, 61, 62, 64}
HOST.update({5, 8, 12, 14, 15, 16, 17, 18, 19, 31, 32, 34, 35, 36,
             40, 42, 43, 44, 45, 46, 47, 49, 50, 52, 53, 54, 66, 67, 69, 70})
PLAY = {2: 71, 5: 72, 14: 73, 4: 74, 7: 75, 11: 76}
SCRIPTS = {51: 'EventSystem', 55: 'StandaloneInputModule', 57: 'GraphicRaycaster',
           52: 'TextMeshProUGUI', 53: 'TextMeshProUGUI', 54: 'TextMeshProUGUI',
           58: 'CanvasScaler', 59: 'Load', 60: 'UIMgr', 61: 'AudioMgr',
           66: 'BeachLoadingView', 67: 'BeachLoadingShadowGraphic', 69: 'RawImage', 70: 'Image',
           62: 'AdHandler', 64: 'UniversalAdditionalCameraData', 73: 'Main'}


def require(ok, reason):
    if not ok:
        raise ValueError('Sand scene: ' + reason)


def bundle(blob):
    import UnityPy
    env = UnityPy.load(blob)
    root, = env.files.values()
    require(root.version_engine == '2022.3.62f3c1', 'unexpected Unity version')
    return root


def play_settings(obj):
    # UnityPy's BuildSettings type tree differs on this engine build. Only
    # accept the exact source record before touching the scene name or APIs.
    settings = obj.get_raw_data()
    require(obj.type.name == 'BuildSettings' and len(settings) == 224 and
            sha256(settings).hexdigest() == 'fba76069bc156e8c734a3c96400daac54125423103d1fa6f3f4e1c0dcb63d0ea',
            'unexpected BuildSettings record')
    def field(label):
        path = b'Assets/Scenes/' + label + b'.unity'
        return struct.pack('<I', len(path)) + path
    prefix = struct.pack('<I', 2) + field(b'Load') + field(b'Main')
    require(settings.startswith(prefix), 'unexpected scene index')
    # GraphicsDeviceType: prefer OpenGLES3 on the external Android Surface,
    # keeping Vulkan available. Do not change the API count or shader data.
    vulkan, gles3 = 21, 11
    require(struct.unpack_from('<III', settings, -12) == (2, vulkan, gles3),
            'unexpected Android graphics API list')
    play = struct.pack('<I', 2) + field(b'Play') + field(b'Main')
    require(len(play) == len(prefix), 'scene index size changed')
    return play + settings[len(prefix):-8] + struct.pack('<II', gles3, vulkan)


def pointers(value):
    if isinstance(value, dict):
        if 'm_FileID' in value and 'm_PathID' in value:
            yield value
        else:
            for child in value.values():
                yield from pointers(child)
    elif isinstance(value, list):
        for child in value:
            yield from pointers(child)


def local_bootstrap(key, raw):
    # Both scripts have stripped type trees in the supplied 1.0.2 build.
    # Check the complete component header and serialized pointer list.
    owner, script, refs = {
        59: (7, 1867, [21, 20, 38, 25, 68, 14]),
        66: (16, 1410, [69, 49, 46, 44, 68, 14, 54]),
    }[key]
    def encoded(enabled, pointers):
        return (struct.pack('<iqIIqI', 0, owner, enabled, 1, script, 0)
                + b''.join(struct.pack('<iq', 0, p) for p in pointers))
    require(raw == encoded(1, refs), 'unexpected loading view bindings')
    # In Unity an active GameObject receives Awake before any Start, including
    # for disabled behaviours. Load.Awake creates the local managers that
    # PortUIFlow needs. Only Main should start the local game. No login button
    # or cloud manager is present. BeachLoadingView tolerates an absent button.
    return encoded(int(key != 59), [0 if p == 68 else p for p in refs])


def compact(scene):
    # Removed objects leave behind serialized types and script bindings.
    # Rebuild both indices together, keeping the player's sorted script
    # order without changing any object ID, script reference or payload.
    types = sorted({obj.type_id for obj in scene.objects.values()})
    scene.types = [scene.types[i] for i in types]
    for obj in scene.objects.values():
        obj.type_id = types.index(obj.type_id)
        require(scene.types[obj.type_id] is obj.serialized_type, 'type remapping failed')
    scripts = sorted({t.script_type_index for t in scene.types if t.script_type_index >= 0},
                     key=lambda i: (scene.script_types[i].local_serialized_file_index,
                                    scene.script_types[i].local_identifier_in_file))
    scene.script_types = [scene.script_types[i] for i in scripts]
    for t in scene.types:
        if t.script_type_index >= 0:
            t.script_type_index = scripts.index(t.script_type_index)


def make_scene(scene, main):
    require(scene.externals == main.externals, 'source scenes use different shared assets')
    scene.objects = {k: obj for k, obj in scene.objects.items() if k in HOST}
    for key in (59, 66):
        obj = scene.objects[key]
        obj.set_raw_data(local_bootstrap(key, obj.get_raw_data()))
    for key in (21, 38, 44):
        obj = scene.objects[key]
        data = obj.read_typetree()
        data['m_Children'] = [v for v in data['m_Children'] if v['m_PathID'] in HOST]
        obj.save_typetree(data)

    # Import both active roots (Main and its directional light). Append types
    # rather than renumbering any script pointers in retained components.
    for old_id, new_id in PLAY.items():
        origin = main.objects[old_id]
        obj = copy(origin)
        obj.path_id = new_id
        obj.assets_file = scene
        if obj.class_id in (1, 4):
            obj.type_id = next(i for i, t in enumerate(scene.types) if t.class_id == obj.class_id)
        else:
            added = copy(origin.serialized_type)
            if added.script_type_index >= 0:
                binding = main.script_types[added.script_type_index]
                added.script_type_index = len(scene.script_types)
                scene.script_types.append(copy(binding))
            obj.type_id = len(scene.types)
            scene.types.append(added)
        obj.serialized_type = scene.types[obj.type_id]
        if old_id == 14:
            # Main has a stripped type tree. Retain the complete serialized
            # payload and only rebase the standard GameObject pointer.
            raw = origin.get_raw_data()
            require(raw[:12] == struct.pack('<iq', 0, 2), 'unexpected Main owner')
            obj.set_raw_data(struct.pack('<iq', 0, PLAY[2]) + raw[12:])
        else:
            data = origin.read_typetree()
            for p in pointers(data):
                if p['m_FileID'] == 0 and p['m_PathID']:
                    p['m_PathID'] = PLAY[p['m_PathID']]
            obj.save_typetree(data)
        scene.objects[new_id] = obj
    compact(scene)


def shared_for_play(shared):
    # The first scene has a preload list separate from the actual components.
    # Populate the unused first-scene script slot with Main without moving
    # any other asset's serialized data or streamed offset.
    from UnityPy.streams import EndianBinaryReader
    preload = shared.objects[1]
    require(preload.type.name == 'PreloadData', 'missing preload table')
    tree = preload.read_typetree()
    slots = [ref for ref in tree['m_Assets'] if ref['m_FileID'] == 1]
    names = [ref['m_PathID'] for ref in slots]
    require(names.count(590) == names.count(1867) == 1 and 1193 not in names,
            'unexpected preload scripts')
    names[names.index(590)] = 1193  # unused CloudSaveManager slot
    for ref, script in zip(slots, sorted(names)):
        ref['m_PathID'] = script
    preload.save_typetree(tree)
    require(len(preload.data) == preload.byte_size, 'preload table size changed')
    data = bytearray(shared.reader.bytes)
    start = preload.byte_start
    data[start:start + preload.byte_size] = preload.data
    reader = EndianBinaryReader(bytes(data))
    reader.flags = shared.flags
    return reader


def upload_settings(obj):
    # The local board streams its interface, models and font atlas together
    # on first entry. Keep the visual presets intact. A larger shared ring
    # avoids reallocating it for individual assets; a modest longer upload
    # slice is useful when the loading surface is rendering infrequently.
    require(obj.type.name == 'QualitySettings', 'unexpected quality record')
    data = obj.read_typetree()
    presets = data['m_QualitySettings']
    require(len(presets) == 3, 'unexpected quality presets')
    for profile in presets:
        require(profile['asyncUploadTimeSlice'] == 2 and profile['asyncUploadBufferSize'] == 16,
                'unexpected upload settings')
        profile['asyncUploadTimeSlice'] = 6
        profile['asyncUploadBufferSize'] = 32
    target = copy(obj)
    target.save_typetree(data)
    raw, updated = obj.get_raw_data(), target.data
    # Precisely six low bytes may change. Reject type-tree drift.
    require(len(raw) == len(updated) and
            [(a, b) for a, b in zip(raw, updated) if a != b] == [(2, 6), (16, 32)] * 3,
            'unrelated quality data changed')
    return updated


def build(blob: bytes) -> bytes:
    require(sha256(blob).hexdigest() == SOURCE, 'supply the original data.unity3d')
    root = bundle(blob)
    files = root.files
    settings = files['globalgamemanagers'].objects[11]
    settings.set_raw_data(play_settings(settings))
    quality = files['globalgamemanagers'].objects[12]
    quality.set_raw_data(upload_settings(quality))
    make_scene(files['level0'], files['level1'])
    files['sharedassets0.assets'] = shared_for_play(files['sharedassets0.assets'])
    # Match Main's ambient probe and baked skybox. Cubemap metadata in each
    # scene differs only in the local .resS filename, which stays unchanged.
    files['level0'].objects[27].set_raw_data(files['level1'].objects[10].get_raw_data())
    files['level0.resS'] = files['level1.resS']
    # Do not reserialize any textures, original second scene or resource
    # tables. This preserves streamed offsets and the scene indices.
    for key, obj in list(files.items()):
        if key not in ('globalgamemanagers', 'level0') and hasattr(obj, 'objects'):
            obj.reader.flags = obj.flags
            files[key] = obj.reader
    return root.save(packer='original')


def verify(original: bytes, result: bytes):
    require(sha256(original).hexdigest() == SOURCE, 'unknown source')
    a, b = bundle(original).files, bundle(result).files
    require(list(a) == list(b), 'bundle members changed')
    for key, before in a.items():
        after = b[key]
        require(before.flags == after.flags, 'file flags changed')
        if key == 'sharedassets0.assets':
            require(shared_for_play(before).bytes == after.reader.bytes, 'preload mismatch')
            continue
        if key == 'level0.resS':
            require(after.bytes == a['level1.resS'].bytes, 'lighting data changed')
            continue
        if key in ('level0', 'globalgamemanagers'):
            continue
        require(getattr(before, 'reader', before).bytes == getattr(after, 'reader', after).bytes,
                'unrelated file changed: ' + key)
    for i, obj in a['globalgamemanagers'].objects.items():
        raw = obj.get_raw_data()
        if i == 11:
            raw = play_settings(obj)
        elif i == 12:
            raw = upload_settings(obj)
        require(b['globalgamemanagers'].objects[i].get_raw_data() == raw, 'settings changed')
    first = b['level0']
    require(first.externals == a['level0'].externals, 'shared references changed')
    require(set(first.objects) == HOST | set(PLAY.values()), 'unexpected gameplay graph')
    require(first.objects[27].get_raw_data() == a['level1'].objects[10].get_raw_data(),
            'ambient probe mismatch')
    require(first.objects[1].read_typetree()['m_StreamData'] ==
            {'path': 'level0.resS', 'offset': 0, 'size': len(b['level0.resS'].bytes)},
            'cubemap stream mismatch')
    preload = b['sharedassets0.assets'].objects[1].read_typetree()['m_Assets']
    require({obj.type_id for obj in first.objects.values()} == set(range(len(first.types))),
            'unused or invalid serialized type')
    scripts = [(s.local_serialized_file_index, s.local_identifier_in_file) for s in first.script_types]
    require(scripts == sorted(set(scripts)), 'duplicate or unsorted script binding')
    require({t.script_type_index for t in first.types if t.script_type_index >= 0}
            == set(range(len(scripts))), 'unused or invalid script index')
    require(set(scripts) <= {(p['m_FileID'], p['m_PathID']) for p in preload},
            'script binding missing from preload table')
    for i, obj in first.objects.items():
        if i in HOST - {21, 27, 38, 44, 59, 66}:
            require(obj.get_raw_data() == a['level0'].objects[i].get_raw_data(), 'host changed')
        if obj.type.name == 'MonoBehaviour':
            mono = obj.read(check_read=False)
            require(mono.m_Enabled == int(i != 59) and mono.m_Script.read().m_ClassName == SCRIPTS[i],
                    'wrong script binding: ' + str(i))
            if i in (59, 66):
                raw = obj.get_raw_data()
                require(raw == local_bootstrap(i, a['level0'].objects[i].get_raw_data()),
                        'unexpected bootstrap configuration')
                require(all(f == 0 and (not p or p in first.objects)
                            for f, p in struct.iter_unpack('<iq', raw[32:])),
                        'dangling loading view reference')
            require({'m_FileID': 1, 'm_PathID': mono.m_Script.path_id} in preload,
                    'unlisted script in scene')
            require(obj.serialized_type.script_type_index >= 0, 'behaviour has no script index')
            link = first.script_types[obj.serialized_type.script_type_index]
            require((link.local_serialized_file_index, link.local_identifier_in_file) ==
                    (mono.m_Script.file_id, mono.m_Script.path_id), 'script index mismatch')
            require(mono.m_GameObject.path_id in first.objects, 'missing behaviour owner')
        else:
            for ptr in pointers(obj.read_typetree()):
                if ptr['m_FileID'] == 0 and ptr['m_PathID']:
                    require(ptr['m_PathID'] in first.objects, 'dangling scene pointer')
        if obj.type.name == 'GameObject':
            for comp in obj.read().m_Component:
                owner = first.objects[comp.component.path_id].read(check_read=False).m_GameObject
                require(owner.path_id == i, 'component owner mismatch')
    require(first.objects[73].get_raw_data()[12:] == a['level1'].objects[14].get_raw_data()[12:],
            'Main configuration changed')
    print('Unity Sand: local Main scene, host UI/audio references and original second scene verified.')
