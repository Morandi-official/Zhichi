"""Extract only selected visuals and PCM samples from the supplied Sand APK.

Usage: python3 -I tools/sand-art.py SOURCE_APK GAME_DIR [--lib DEPS]
Install UnityPy==1.25.4 or point --lib / DUO_UNITY_LIB at its pip target.
"""
import argparse
import hashlib
import io
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import wave
from zipfile import ZipFile

SOURCE_SHA256 = 'ae00e72067ce217ff0cedf0ed40a3d9d25f7126415dab8f304892eb3e0cae3c0'
BUNDLE = 'assets/aa/Android/sandartgameassets_assets_all_aa04ff1d136bee62529895e27cf35ca7.bundle'
# Some textures (e.g., bg2 and suo) have multiple objects with a common
# label. Keep only the background, button or bucket graphic of the right size.
IMAGES = {
    ('shandian', 134, 138): 'shandian', ('wenhao', 136, 150): 'wenhao',
    ('suo', 77, 96): 'suo', ('bingkuai', 138, 151): 'bingkuai',
    ('xiangzi', 96, 105): 'xiangzi', ('lianjieqi', 180, 91): 'lianjieqi',
    ('jia', 494, 196): 'jia', ('ann2', 246, 84): 'ann2',
    ('jbi', 108, 112): 'coin', ('yaoshi', 152, 221): 'key'
}
for theme in range(1, 11):
    for prefix, w, h in [('bg', 750, 1680), ('ding', 718, 368), ('ct', 120, 120),
                         ('sx', 120, 120), ('zt', 120, 120)]:
        name = f'{prefix}{theme}'
        IMAGES[name, w, h] = name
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


def collect(assets):
    files = {}
    seen = set()
    for obj in assets.objects:
        kind = obj.type.name
        if kind == 'Texture2D':
            item = obj.read()
            stem = IMAGES.get((item.m_Name, item.m_Width, item.m_Height))
            if not stem:
                continue
            image = item.image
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
    missing = (set(IMAGES.values()) | SOUNDS) - seen
    if missing:
        raise ValueError('Missing game assets: ' + ', '.join(sorted(missing)))
    return files


def extract(apk, output, library):
    files = collect(read_assets(apk, library))
    target = output / 'art'
    if target.is_symlink():
        raise ValueError('Unsafe output path')
    target.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as temp:
        for name, data in files.items():
            (Path(temp) / name).write_bytes(data)
        for path in Path(temp).iterdir():
            path.replace(target / path.name)
    size = sum(map(len, files.values()))
    print(f'Sand art: {len(IMAGES)} textures and {len(SOUNDS)} effects ({size:,} bytes)')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--lib', default=os.environ.get('DUO_UNITY_LIB'))
    args = parser.parse_args()
    extract(args.apk, args.output, args.lib)
