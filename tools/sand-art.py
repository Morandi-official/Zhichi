"""Extract only selected visuals and audio from the supplied Sand APK.

Usage: python3 -I tools/sand-art.py SOURCE_APK GAME_DIR [--lib DEPS]
Requires ffmpeg with libvorbis for the two background tracks.
Install UnityPy==1.25.4 or point --lib / DUO_UNITY_LIB at its pip target.
"""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import wave
from zipfile import ZipFile

SOURCE_SHA256 = 'ae00e72067ce217ff0cedf0ed40a3d9d25f7126415dab8f304892eb3e0cae3c0'
BUNDLE = 'assets/aa/Android/sandartgameassets_assets_all_aa04ff1d136bee62529895e27cf35ca7.bundle'
# Some textures (e.g., bg2 and suo) have multiple objects with a common
# label. Keep only the background, button or bucket graphic of the right size.
IMAGES = {
    ('sp_2', 156, 80): 'capacity',
    ('shandian', 134, 138): 'shandian', ('wenhao', 136, 150): 'wenhao',
    ('suo', 77, 96): 'suo', ('bingkuai', 138, 151): 'bingkuai',
    ('xiangzi', 96, 105): 'xiangzi', ('lianjieqi', 180, 91): 'lianjieqi',
    ('jia', 494, 196): 'jia', ('ann2', 246, 84): 'ann2',
    ('jbi', 108, 112): 'coin', ('yaoshi', 152, 221): 'key',
    # Home, chapter collection, daily shop and pause sheet.
    ('74987268-55f6-4506-8305-cb935153c950', 750, 1680): 'bghome',
    ('tiao', 50, 492): 'path', ('tzi', 120, 156): 'pail', ('tonzi', 223, 391): 'pailHero',
    ('shezhi1', 80, 80): 'gear', ('tili', 107, 99): 'health', ('wxtl', 107, 99): 'infinite',
    ('lians', 124, 142): 'tabBook', ('zhuye', 140, 138): 'tabHome',
    ('qieye', 752, 198): 'tabBar', ('qieye2', 250, 210): 'tabActive',
    ('lv', 284, 160): 'green', ('huan2', 284, 160): 'orange',
    ('yyue', 140, 142): 'musicOn', ('yyue_2', 140, 142): 'musicOff',
    ('yxiao', 140, 142): 'sfxOn', ('yxiao_2', 140, 142): 'sfxOff',
    ('zdon', 140, 142): 'vibrateOn', ('zdon_2', 140, 142): 'vibrateOff',
    ('pxie', 150, 453): 'crab', ('3', 54, 46): 'friends', ('dyyl', 132, 150): 'gift',
    ('shouz', 264, 122): 'help', ('remove', 250, 250): 'remove', ('magnet', 250, 250): 'magnet',
    ('refresh', 250, 250): 'refresh', ('shop_yisj', 204, 156): 'sold',
}
# Unity materials 1.mtl ... 10.mtl reference these conveyor texture atlases.
# Keep their UV layout intact. The renderer samples each scene's own trim.
BELTS = (
    'b0270ebe-e3d9-47e7-9209-6b1668564230',
    '99fe0883-4d88-446b-ac40-7bfba812d8ee',
    '61c691f2-b028-4b2d-a233-f8104b32b040',
    'ced3826d-4d34-4a17-a95a-353deacc06c1',
    'c2b15a2e-7ec1-4c93-a75a-e26ca3816d17',
    'b8522085-60cf-4416-8715-afd278b22bca',
    '31ad2f7e-90f2-424e-aeaa-75d667f4d6b7',
    '1de86573-9520-472d-af74-a6841e1b8ed1',
    'e3c9f2b3-5291-4576-8c57-13249c4b1d4a',
    '963a1f40-2173-44ab-b77e-42123e7019f0',
)
for theme, atlas in enumerate(BELTS, 1):
    IMAGES[atlas, 512, 512] = f'belt{theme}'
    for prefix, w, h in [('bg', 750, 1680), ('ding', 718, 368), ('ct', 120, 120),
                         ('sx', 120, 120), ('zt', 120, 120)]:
        name = f'{prefix}{theme}'
        IMAGES[name, w, h] = name
MUSIC = {'bgm1', 'bgm2'}
SOUNDS = {'click_tongzi', 'unlock', 'ice_cube', 'win', 'lose', 'xisha', 'wancheng', 'hc'}


def read_assets(apk, library):
    if library:
        sys.path.insert(0, str(Path(library).resolve(strict=True)))
    import UnityPy
    with apk.open('rb') as source:
        if hashlib.file_digest(source, 'sha256').hexdigest() != SOURCE_SHA256:
            raise ValueError('Supply the unmodified Sand 1.0.2 APK.')
        source.seek(0)
        with ZipFile(source) as archive:
            return UnityPy.load(archive.read(BUNDLE))


# Pixel positions of the original Spine setup poses. Each layer gives atlas
# x/y, unpacked width/height, packing rotation, and destination x/y.
POSES = {
    'pailHero': ((181, 219), [
        (2, 2, 181, 219, True, 0, 0),
        (151, 341, 48, 59, True, 37, 138), (90, 341, 48, 59, True, 94, 139),
        (46, 366, 42, 23, False, 42, 128), (2, 367, 42, 22, False, 95, 129),
    ]),
    'crab': ((295, 202), [
        (2, 180, 271, 102, True, 13, 95),
        (106, 245, 33, 21, False, 61, 102), (106, 201, 35, 19, False, 63, 119),
        (106, 297, 30, 28, False, 76, 130), (106, 222, 33, 21, False, 201, 102),
        (106, 180, 35, 19, False, 197, 119), (106, 268, 29, 27, False, 190, 130),
        (2, 65, 126, 113, False, 84, 42),
        (106, 401, 35, 50, False, 149, 88), (130, 105, 16, 19, False, 155, 104),
        (106, 401, 35, 50, False, 107, 88), (130, 105, 16, 19, False, 113, 104),
        (130, 153, 25, 18, True, 154, 80), (130, 126, 25, 18, True, 114, 80),
        (106, 364, 35, 42, True, 71, 63), (2, 2, 61, 65, True, 44, 1),
        (106, 327, 35, 42, True, 185, 63), (69, 2, 61, 65, True, 186, 1),
    ]),
}


def beach_actors(textures, skeletons):
    """Store unrotated sprite regions and only the pose channels used at home."""
    from PIL import Image
    sheet = Image.new("RGBA", (512, 512))
    x = y = height = 0
    actors = {}
    for stem, source in (("pailHero", "tonzi"), ("crab", "pxie")):
        skeleton = skeletons[source]
        bones = skeleton['bones']
        skin = skeleton['skins'][0]['attachments']
        slots = [s for s in skeleton['slots'] if 'attachment' in s]
        pieces = list(POSES[stem][1])
        if stem == 'pailHero':
            # The still image used by the loading fallback omits the shadow.
            pieces.insert(0, (2, 185, 213, 154, False, 0, 0))
        names = [b['name'] for b in bones]
        regions = []
        for slot, (u, v, w, h, rotated, _, _) in zip(slots, pieces, strict=True):
            spec = skin[slot['name']][slot['attachment']]
            if abs(spec['width'] - w) > 24 or abs(spec['height'] - h) > 10:
                raise ValueError("Unexpected home sprite region")
            if x + w + 2 > sheet.width:
                x, y, height = 0, y + height + 2, 0
            if y + h > sheet.height:
                raise ValueError("Home sprite sheet overflow")
            tile = textures[stem]
            if rotated:
                tile = tile.crop((u, v, u+h, v+w)).transpose(Image.Transpose.ROTATE_270)
            else:
                tile = tile.crop((u, v, u+w, v+h))
            sheet.paste(tile, (x, y))
            regions.append(dict(bone=names.index(slot['bone']), x=spec.get('x', 0),
                                y=spec.get('y', 0), angle=spec.get('rotation', 0),
                                region=[x, y, w, h]))
            x += w + 2
            height = max(height, h)
        actors[stem] = dict(
            bones=[dict(parent=names.index(b['parent']) if 'parent' in b else -1,
                        x=b.get('x', 0), y=b.get('y', 0), angle=b.get('rotation', 0)) for b in bones],
            regions=regions,
            clips={k: [v['bones'].get(n) for n in names] for k, v in skeleton['animations'].items()})
    buf = io.BytesIO()
    sheet.crop((0, 0, sheet.width, y + height)).save(buf, format='PNG', compress_level=9)
    return {'beachRig.png': buf.getvalue(),
            'beachRig.json': json.dumps(actors, separators=(',', ':')).encode()}


def pose(atlas, size, layers):
    from PIL import Image
    result = Image.new('RGBA', size)
    for x, y, w, h, rotated, left, top in layers:
        if rotated:
            layer = atlas.crop((x, y, x+h, y+w)).transpose(Image.Transpose.ROTATE_270)
        else:
            layer = atlas.crop((x, y, x+w, y+h))
        result.alpha_composite(layer, (left, top))
    return result


def encode_music(wav):
    # Preserve the APK's 22.05 kHz stereo source and avoid keeping raw PCM
    # in the installed game. Use a stable stream serial for identical builds.
    return subprocess.run([
        'ffmpeg', '-hide_banner', '-v', 'error', '-i', 'pipe:0', '-map_metadata', '-1',
        '-c:a', 'libvorbis', '-q:a', '4', '-fflags', '+bitexact', '-f', 'ogg', 'pipe:1',
    ], input=wav, stdout=subprocess.PIPE, check=True).stdout


# The APK has a list of 2,500 works but no per-chapter banners. Use the
# bundled art for five local covers, without revealing locked puzzles.
COVER_SOURCES = {
    ('beig', 524, 424): 'rays',
    ('x', 38, 38): 'star',
    ('caidai', 597, 897): 'confetti',
    ('ren', 682, 210): 'mascot',
}
COVERS = [
    ('bg8', 0, 1110, [('crab', 133, 109, 185), ('mascot', 15, 72, 155)]),
    ('bg3', 48, 610, [('mascot', 129, 55, 165), ('ding3', -4, 171, 167), ('star', 75, 93, 38)]),
    ('bghome', 0, 628, [('star', 224, 11, 24), ('star', 276, 55, 17), ('star', 154, 66, 18),
                        ('rays', 33, 89, 262), ('mascot', 18, 64, 136), ('ding1', 145, 164, 183)]),
    ('bg6', 0, 560, [('confetti', 0, -70, 320), ('mascot', 22, 55, 176), ('gift', 167, 80, 126)]),
    ('bg10', 142, 704, [('ding10', -6, 173, 168), ('mascot', 137, 69, 159), ('star', 98, 79, 46)]),
]


def covers(images):
    from PIL import Image
    # Remove the speech balloon beside the cheering mascot.
    mascot = images['mascot'].crop((0, 0, 180, 205))
    mascot.paste((0, 0, 0, 0), (170, 112, 180, 205))
    hand = images['mascot'].crop((0, 62, 40, 108)).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    images['mascot'] = Image.new('RGBA', (210, 205))
    images['mascot'].alpha_composite(mascot)
    images['mascot'].alpha_composite(hand, (170, 62))
    for n, (background, top, bottom, layers) in enumerate(COVERS, 1):
        base = images[background]
        scene = base.crop((0, top, base.width, bottom)).resize((320, 240), Image.Resampling.LANCZOS)
        if background == 'bghome':
            # Dusk tint behind the bundled light burst.
            scene = Image.blend(scene, Image.new('RGBA', scene.size, '#081a63'), 0.62)
        for name, x, y, w in layers:
            tile = images[name]
            h = round(tile.height * w / tile.width)
            scene.alpha_composite(tile.resize((w, h), Image.Resampling.LANCZOS), (x, y))
        buf = io.BytesIO()
        scene.convert('RGB').save(buf, format='PNG', compress_level=9)
        yield f'chapter{n}.png', buf.getvalue()


def collect(assets):
    files = {}
    seen = set()
    art = {}
    textures, skeletons = {}, {}
    cover_names = {bg for bg, _, _, _ in COVERS}
    cover_names.update(source for *_, layers in COVERS for source, *_ in layers)
    for obj in assets.objects:
        kind = obj.type.name
        if kind == 'TextAsset':
            item = obj.read()
            if item.m_Name in ('tonzi', 'pxie'):
                skeletons[item.m_Name] = json.loads(item.m_Script)
            continue
        if kind == 'Texture2D':
            item = obj.read()
            key = item.m_Name, item.m_Width, item.m_Height
            if key in COVER_SOURCES:
                art[COVER_SOURCES[key]] = item.image.convert('RGBA')
                continue
            stem = IMAGES.get(key)
            if not stem:
                continue
            # The framework includes a second copy of the same orange button.
            if stem == 'orange' and obj.path_id != -2596981176703742259:
                continue
            image = item.image
            if stem in POSES:
                textures[stem] = image
                image = pose(image, *POSES[stem])
            elif stem == 'help':
                image = image.crop((0, 0, 146, 122))
            if stem in cover_names:
                art[stem] = image.convert('RGBA')
            buf = io.BytesIO()
            if stem.startswith('bg'):
                image.convert('RGB').save(buf, format='JPEG', quality=91, optimize=True)
                name = stem + '.jpg'
            else:
                image.save(buf, format='PNG', compress_level=9)
                name = stem + '.png'
            data = buf.getvalue()
        elif kind == 'AudioClip':
            item = obj.read()
            if item.m_Name in MUSIC:
                stem = item.m_Name
                files[stem + '.ogg'] = encode_music(item.samples[stem + '.wav'])
                seen.add(stem)
                continue
            if item.m_Name not in SOUNDS:
                continue
            stem = item.m_Name
            name = stem + '.wav'
            data = item.samples[name]
            with wave.open(io.BytesIO(data), 'rb') as wav:
                if (wav.getcomptype() != 'NONE' or wav.getsampwidth() != 2
                        or not 0 < wav.getnframes() <= wav.getframerate() * 6):
                    raise ValueError('Unexpected effect format: ' + name)
        else:
            continue
        if stem in seen:
            raise ValueError('Conflicting game assets: ' + stem)
        seen.add(stem)
        files[name] = data
    missing = ((set(IMAGES.values()) | SOUNDS | MUSIC) - seen) | (cover_names - art.keys())
    if missing:
        raise ValueError('Missing game assets: ' + ', '.join(sorted(missing)))
    files.update(covers(art))
    files.update(beach_actors(textures, skeletons))
    return files


def extract(apk, output, library):
    files = collect(read_assets(apk, library))
    for target in (output / 'art', output / 'sound'):
        if target.is_symlink():
            raise ValueError('Unsafe output path')
        target.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as temp:
        for name, data in files.items():
            (Path(temp) / name).write_bytes(data)
        for path in Path(temp).iterdir():
            target = output / ('sound' if path.suffix == '.ogg' else 'art')
            path.replace(target / path.name)
    size = sum(map(len, files.values()))
    print(f'Sand art: {len(IMAGES) + len(COVERS) + 1} images, home rig, {len(SOUNDS)} effects, '
          f'{len(MUSIC)} tracks ({size:,} bytes)')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--lib', default=os.environ.get('DUO_UNITY_LIB'))
    args = parser.parse_args()
    extract(args.apk, args.output, args.lib)
