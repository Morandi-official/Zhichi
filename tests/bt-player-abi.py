"""Check the public player and cover image loader APIs in a BT or combined APK.

Run after sourcing tools/emu.env, passing the APK path. The script does
not execute any Android code, unpack assets or print application content.
"""
import argparse
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET


def verify(apk, dexdump):
    activities = 'com.chinasoul.bt.'
    space = activities + 'UpSpaceActivity'
    text, data = 'java.lang.String', 'org.json.JSONObject'
    fields = {
        activities + 'NativeMainActivity': {'I': 'android.view.View[]'},
        'a.Ly': {'n': 'android.os.Handler', 'M': 'int', 'B': text, 'C': text,
                 'q': 'android.widget.ImageView', 's': 'android.widget.TextView',
                 'r': 'android.widget.FrameLayout', 'L0': 'java.util.LinkedHashMap'},
        'a.P4': {'l': 'int', 'm': 'long', **dict.fromkeys('nop', 'java.lang.Object')},
        space: {'o': 'long', 'l': 'android.os.Handler', 'E': text, 'O': 'boolean', 'P': 'int',
                'j0': 'a.vZ', 'S': 'boolean', 'w': 'android.widget.ProgressBar', 'x': 'java.util.ArrayList'},
        'a.xs': {'l': 'int', 'm': 'a.SM', 'n': 'int', 'o': 'java.lang.Object',
                 'p': 'java.io.Serializable', 'q': 'java.lang.Object'},
        'a.Q4': {'l': 'int', 'm': text, 'n': 'int', 'o': 'java.lang.Object', 'p': 'java.lang.Object'},
        'a.SM': {'k': 'int'}, 'a.vZ': {'k': 'a.vZ'}, 'a.Z6': {'a': 'a.Z6'},
        'a.T10': {**dict.fromkeys('abc', text), **dict.fromkeys('fghjl', 'long'), 'i': 'int'},
        'a.R10': {'s': 'long'},
        activities + 'NativePlayerActivity': {
            'k': 'a.gl', 'I4': text, 'I0': 'java.lang.String', 'J0': 'long', 'L0': 'long',
            'M0': 'long', 'Q0': 'long', 'T0': 'java.lang.String',
            'S1': 'android.media.AudioManager', 'V1': 'int',
            'U0': 'java.lang.String', 'b1': 'boolean',
        },
        activities + 'LivePlayerActivity': {'l': 'a.gl', 'O0': 'int',
                                          'z': 'android.media.AudioManager', 'A': 'int'},
        'a.AF': {
            **dict.fromkeys(('a', 'b', 'q', 'w', 'x', 'y', 'A'), 'java.lang.String'),
            **dict.fromkeys(('c', 'd', 'o', 'p', 'u'), 'long'),
            'k': 'int', 'n': 'int', 'v': 'boolean', 'z': 'boolean',
        },
        'a.ZH': {'a': 'float'},
        'a.gl': {'w': 'a.sw', 'p0': 'float', 'M':'a.G0', 'd0': 'a.uo', 'n0': 'a.af'},
        'a.uo': {'w': 'int', 'x': 'int', 'B': 'float'},
        'a.af': {'e': 'int', 'f': 'int', 'g': 'int'},
        'a.G0': {'e':'java.lang.Object','f':'java.lang.Object'},
        'a.sw': {'a': 'java.lang.Thread', 'h': 'boolean'},
        'com.bumptech.glide.a': {'n': 'a.Sp'},
        'a.gN': {'a': 'a.Y8'},
        'a.Y8': {'l': 'java.lang.Object'},
        'a.e9': {'l': 'java.lang.Object'},
        'a.gC': {'c': 'a.EB'},
    }
    methods = {
        'a.Ly': {'T': ('void',)},
        'a.u4': {'t': ('java.util.LinkedHashMap',)},
        'a.Z6': {'r2': (data, 'long', text, 'int', text, 'int'),
                 'Y0': (data, 'long', 'long', text), 'e1': ('a.R10', 'long', text)},
        'a.BF': {
            'c': ('java.io.File', 'android.content.Context'),
            'e': ('java.util.ArrayList', 'android.content.Context', 'java.lang.String', 'long'),
        },
        activities + 'LivePlayerActivity': {'n': ('long',)},
        'a.gl': {
            'B': ('long',), 'u': ('long',), 'G': ('long',), 'J': ('int',), 'N': ('boolean',),
            'H': ('boolean',), 'I': ('a.ZH',), 'V': ('void', 'a.nI'), 'h0': ('void', 'float'),
        },
        'a.sw': {'a': ('void', 'java.lang.Object')},
        'a.nI': {
            'u': ('void', 'int'), 'q': ('void', 'int', 'boolean'),
            'I': ('void', 'boolean'), 'h': ('void', 'int', 'a.oI', 'a.oI'),
            'G': ('void', 'a.kA', 'int'), 'n': ('void', 'a.ZH'),
        },
        'a.g6': {
            'g': ('boolean',), 'j': ('void',), 'i': ('void',),
            'l': ('void', 'long', 'int'), 'q': ('void', 'float'),
        },
        'com.bumptech.glide.a': {'b': ('com.bumptech.glide.a', 'android.content.Context')},
        'a.Sp': {'b': ('a.gN',)},
        'a.gN': {'c': ('void', 'java.lang.Class', 'java.lang.Class', 'a.EB')},
        'a.e9': {'p': ('a.DB', 'java.lang.Class', 'java.lang.Class')},
        'a.EB': {'O': ('a.DB', 'a.e9')},
        'a.DB': {
            'a': ('boolean', 'java.lang.Object'),
            'b': ('a.CB', 'java.lang.Object', 'int', 'int', 'a.UF'),
        },
    }
    constructors = {'a.Yp': {'Yp': ('a.Yp', 'java.lang.String')}}

    constructors.update({
        'a.P4': {'P4': ('a.P4', 'a.Ly', 'int', 'long', text, text)},
        'a.xs': {'xs': ('a.xs', space, 'int', text, data, 'a.SM', 'int')},
        'a.Q4': {'Q4': ('a.Q4', space, 'int', text, data, 'int')},
    })
    api = subprocess.check_output([dexdump, '-l', 'xml', str(apk.resolve())])
    needed = set(fields) | set(methods) | set(constructors) | {'a.CB', 'a.UF'}
    classes = {}
    for package in ET.fromstring(api).iter('package'):
        for item in package.findall('class'):
            name = package.get('name') + '.' + item.get('name')
            if name in needed:
                if name in classes or item.get('visibility') != 'public':
                    raise ValueError(f'Duplicate or nonpublic class {name}')
                classes[name] = item
    missing = sorted(needed - set(classes))
    if missing:
        raise ValueError(f'Missing classes {missing}')
    if classes['a.gl'].get('extends') != 'a.g6':
        raise ValueError('Unexpected player hierarchy')
    listener = classes['a.nI']
    if listener.get('interface') != 'true' or any(
            m.get('return') != 'void' for m in listener.findall('method')):
        raise ValueError('Unexpected playback listener contract')

    for kind, contract in [('field', fields), ('method', methods), ('constructor', constructors)]:
        for name, required in contract.items():
            observed = set()
            for item in classes[name].findall(kind):
                is_static = kind == 'method' and name in ('a.BF', 'com.bumptech.glide.a', 'a.u4')
                is_static |= kind == 'field' and name in ('a.vZ', 'a.Z6')
                is_static |= kind == 'field' and name == 'a.Ly' and item.get('name') == 'L0'
                static = 'true' if is_static else 'false'
                if item.get('visibility') != 'public' or item.get('static') != static:
                    continue
                signature = item.get('type') if kind == 'field' else (
                    item.get('type' if kind == 'constructor' else 'return'),
                    *(p.get('type') for p in item.findall('parameter')))
                observed.add((item.get('name'), signature))
            # A dynamic proxy must handle the complete loader/factory interface.
            if name in ('a.EB', 'a.DB') and (
                    classes[name].get('interface') != 'true' or observed != set(required.items())):
                raise ValueError(f'Unexpected cover loader interface {name}')
            for key, value in required.items():
                if (key, value) not in observed:
                    raise ValueError(f'Unexpected {kind} {name}.{key}')
    print('BT player, local volume, download index, events, cover loader and author ABI verified.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', type=Path)
    parser.add_argument('--dexdump', default='dexdump')
    args = parser.parse_args()
    verify(args.apk, args.dexdump)
