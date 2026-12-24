"""Build the offline edition's Unity coin shop from the supplied 1.0.2 APK.

Only two TextAssets in the sand art bundle change. No SDK or ad callbacks are
simulated. Recompute the Addressables CRC and content version for the new
bundle, leaving its internal path and all other resource locations intact.
"""
import argparse
import base64
import gc
import hashlib
import json
from pathlib import Path
import struct
import sys
from zipfile import ZipFile
import zlib

BUNDLE = 'assets/aa/Android/sandartgameassets_assets_all_aa04ff1d136bee62529895e27cf35ca7.bundle'
CATALOG = 'assets/aa/catalog.json'
ORIGINAL = 'f5bbe79625f773a350640c8301195703d876ac20233013404e6c0de3551a59df'
ORIGINAL_CATALOG = '73e220e582f4193832f65184b9b1b3b1fa8e3328a3d6e915cc31a6f37bfd7497'
CONSTANTS = 'constantSHCfg'
SHOP = 'shopSHCfg'
# (item id, count) => coins. Unlimited energy is counted in seconds.
PRICES = {(4001, 1): 160, (4002, 1): 200, (4003, 1): 380,
          (4001, 3): 400, (4002, 3): 500, (4003, 3): 950,
          (2001, 5): 240, (3001, 600): 160, (3001, 1200): 280, (3001, 1800): 400}


def check(condition, message):
    if not condition:
        raise ValueError('Local Unity shop: ' + message)


def tables(source):
    constants = json.loads(source[CONSTANTS])
    shop = json.loads(source[SHOP])
    # Let the player choose when to start even on a new save. Do not
    # charge energy or advance the level when opening the local game.
    check(constants['6']['value'] == ['3'], 'unexpected home threshold')
    constants['6']['value'] = ['0']
    for index, price in enumerate([80, 100, 190, 190], 20):
        item = constants[str(index)]
        check(item['id'] == index and item['value'] == ['0', str(price)], 'unexpected option')
        item['value'] = ['1', str(2*price)]
    check(set(shop) == {str(i) for i in range(1, 21)}, 'unexpected offer set')
    for key, row in shop.items():
        check(row['id'] == int(key) and row['costType'] == (1 if int(key) <= 10 else 2),
              'unexpected cost type')
        if key == '8':
            check((row['item'], row['count']) == (5001, 800), 'unexpected coin offer')
            # Replace the coin video reward with one shuffle. Keep this slot's
            # identity and grade so that existing selection rules still apply.
            for k in ('item', 'count', 'name', 'des'):
                row[k] = shop['6'][k]
        row['costType'] = 2
        row['costSum'] = PRICES[(row['item'], row['count'])]
    return {CONSTANTS: constants, SHOP: shop}


def text_assets(env):
    targets = {}
    for obj in env.objects:
        if obj.type.name != 'TextAsset':
            continue
        name = obj.peek_name()
        if name in (SHOP, CONSTANTS):
            check(name not in targets, 'duplicate text assets')
            targets[name] = obj
    check(set(targets) == {SHOP, CONSTANTS}, 'missing price tables')
    return targets


# CRC32 of this exact edition's decompressed game data after applying
# the two documented coin tables. Re-evaluate when intentionally changing
# the edition, never from an unverified catalog received at runtime.
OFFLINE_CRC = 380013275


def inspect(env):
    # Addressables CRC covers the complete uncompressed bundle payload in order.
    crc = 0
    for file in env.file.files.values():
        data = file.reader.bytes if hasattr(file, 'reader') else file.bytes
        crc = zlib.crc32(data, crc)
    return crc


def edits(env):
    targets = text_assets(env)
    original = {k: obj.read().m_Script for k, obj in targets.items()}
    expected = tables(original)
    changes = []
    first = next(iter(env.file.files.values()))
    for key, obj in targets.items():
        check(obj.assets_file is first, 'unexpected file order')
        asset = obj.read()
        value = json.dumps(expected[key], ensure_ascii=False, separators=(',', ':'))
        padding = len(original[key].encode()) - len(value.encode())
        check(padding >= 0, 'text no longer fits in its existing record')
        asset.m_Script = value + ' ' * padding
        asset.save()
        check(obj.data and len(obj.data) == obj.byte_size, 'unexpected serialized size')
        changes.append((obj.byte_start, obj.get_raw_data(), obj.data))
    return changes, expected


def repack(data, changes):
    # Preserve every other UnityFS block as-is, including all texture and
    # audio streams. This avoids re-encoding 210 MB during each package build.
    from UnityPy.helpers.CompressionHelper import compress_lz4, decompress_lz4
    total, packed, full, flags = struct.unpack_from('>QIII', data, 32)
    check(data.startswith(b'UnityFS\0') and total == len(data) and flags == 0x243, 'unsupported UnityFS header')
    index = bytearray(decompress_lz4(data[64:64+packed], full))
    check(index[:16] == bytes(16), 'unsupported block table')
    count = struct.unpack_from('>I', index, 16)[0]
    cursor, logical, changed = (64 + packed + 15) & ~15, 0, 0
    chunks = []
    for n in range(count):
        pos = 20 + 10*n
        size, length, kind = struct.unpack_from('>IIH', index, pos)
        chunk = data[cursor:cursor+length]
        for offset, before, after in changes:
            if not logical <= offset < logical + size:
                continue
            start = offset - logical
            check(start + len(before) <= size and kind == 3, 'unexpected text block')
            block = bytearray(decompress_lz4(chunk, size))
            check(block[start:start+len(before)] == before, 'incorrect source record')
            block[start:start+len(before)] = after
            chunk = compress_lz4(block)
            struct.pack_into('>I', index, pos + 4, len(chunk))
            changed += 1
        chunks.append(chunk)
        cursor += length
        logical += size
    check(cursor == len(data) and changed == 2, 'incomplete bundle edit')
    info = compress_lz4(index)
    output = bytearray(data[:64]) + info
    output.extend(bytes(-len(output) % 16))
    output.extend(b''.join(chunks))
    struct.pack_into('>QI', output, 32, len(output), len(info))
    return bytes(output)


def descriptor(raw, offset):
    # Addressables JSON objects carry two short type strings, followed by
    # their UTF-16LE byte length. Offsets in m_EntryDataString are absolute.
    check(raw[offset] == 7, 'expected JSON object')
    pos = offset + 1
    for _ in range(2):
        pos += 1 + raw[pos]
    size = struct.unpack_from('<I', raw, pos)[0]
    end = pos + 4 + size
    return pos, end, json.loads(raw[pos+4:end].decode('utf-16-le'))


def locations(catalog):
    extras = base64.b64decode(catalog['m_ExtraDataString'], validate=True)
    entries = bytearray(base64.b64decode(catalog['m_EntryDataString'], validate=True))
    count = struct.unpack_from('<I', entries)[0]
    check(len(entries) == 4 + count * 28, 'invalid location table')
    slots = {}
    for i in range(count):
        pos = 4 + i * 28
        idx, _, _, _, offset, _, _ = struct.unpack_from('<7i', entries, pos)
        if offset < 0:
            continue
        name = catalog['m_InternalIds'][idx].rsplit('/', 1)[-1]
        check(name not in slots, 'duplicate bundle location')
        slots[name] = (pos + 16, offset, *descriptor(extras, offset))
    check(len(slots) == 7, 'unexpected bundle count')
    return extras, entries, slots


def update_catalog(raw, old_data, old_crc, data, crc):
    catalog = json.loads(raw)
    extras, entries, slots = locations(catalog)
    name = BUNDLE.rsplit('/', 1)[-1]
    _, offset, pos, end, old = slots[name]
    check(old['m_Crc'] == old_crc and old['m_BundleSize'] == len(old_data)
          and old['m_Hash'] in name, 'wrong source catalog')
    # The single 220 MB game bundle is immutable inside the signed APK.
    # Local LZ4 bundles support seeking directly to the requested blocks.
    # A non-zero LoadFromFile CRC would decode *all* textures, even those
    # only used in later chapters, ahead of the home screen. Verify the
    # full decompressed content at pack time and again in sand-package.
    # Preserve the Addressables hash, Android signature and zip checks.
    local = '{UnityEngine.AddressableAssets.Addressables.RuntimePath}/Android/' + name
    check(catalog['m_InternalIds'].count(local) == 1 and
          old['m_UseUWRForLocalBundles'] is False, 'expected a local embedded bundle')
    check(crc == OFFLINE_CRC, 'unexpected offline bundle content')
    new = dict(old, m_Crc=0, m_BundleSize=len(data), m_Hash=hashlib.sha256(data).hexdigest()[:32])
    payload = json.dumps(new, separators=(',', ':')).encode('utf-16-le')
    rewritten = extras[:pos] + struct.pack('<I', len(payload)) + payload + extras[end:]
    delta = len(rewritten) - len(extras)
    for field, start, _, _, _ in slots.values():
        if start > offset:
            struct.pack_into('<i', entries, field, start + delta)
    for key, value in (('m_EntryDataString', entries), ('m_ExtraDataString', rewritten)):
        catalog[key] = base64.b64encode(value).decode('ascii')
    output = json.dumps(catalog, ensure_ascii=False, separators=(',', ':')).encode()
    _, _, after = locations(json.loads(output))
    check({k: v[-1] for k, v in after.items()} ==
          {k: new if k == name else v[-1] for k, v in slots.items()}, 'catalog roundtrip failed')
    return output


def build(bundle: bytes, catalog: bytes, library: Path | None = None):
    check(hashlib.sha256(bundle).hexdigest() == ORIGINAL, 'unexpected source bundle')
    check(hashlib.sha256(catalog).hexdigest() == ORIGINAL_CATALOG, 'unexpected source catalog')
    if library:
        sys.path.insert(0, str(Path(library).resolve(strict=True)))
    import UnityPy
    env = UnityPy.load(bundle)
    original_crc = inspect(env)
    changes, expected = edits(env)
    output = repack(bundle, changes)
    del env
    gc.collect()
    check_env = UnityPy.load(output)
    actual = {name: json.loads(obj.read().m_Script) for name, obj in text_assets(check_env).items()}
    check(actual == expected, 'price table roundtrip failed')
    crc = inspect(check_env)
    result = update_catalog(catalog, bundle, original_crc, output, crc)
    del check_env
    gc.collect()
    return output, result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--lib', type=Path)
    args = parser.parse_args()
    with ZipFile(args.source) as source:
        game, catalog = build(source.read(BUNDLE), source.read(CATALOG), args.lib)
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / Path(BUNDLE).name).write_bytes(game)
    (args.output / 'catalog.json').write_bytes(catalog)
    print('Verified original 20 store slots, local coin purchases and all 7 Addressables descriptors.')
