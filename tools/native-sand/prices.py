"""Build the offline Unity coin shop and restore the 1.0.2 home artwork.

Update two coin tables, the initial presentation of collection and shop cards,
and the two visual anchors for resting keys and locks on the waiting rows.
No SDK or ad callbacks are simulated. Recompute the Addressables CRC and
content version for the new bundle. Point the runtime beach background at
the existing mainView texture; no images are resampled or copied.
"""
import argparse
import base64
import gc
import hashlib
import json
from pathlib import Path
import struct
import sys
from zipfile import ZIP_STORED, ZipFile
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
    # Both the ordinary and hard-level entry of the native payout table.
    # Let Unity credit the wallet once. No top-up from the Activity or JS.
    check(constants['9']['value'] == ['25', '50'], 'unexpected level rewards')
    constants['9']['value'] = ['100', '100']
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


# CRC32 of this exact edition's decompressed game data after applying the
# coin tables, card defaults and the two entity transforms. Re-evaluate when changing
# the edition, never from an unverified catalog received at runtime.
OFFLINE_CRC = 1980144211

# mainView, shopSHCfg and levelSHCfg depend on all three bundles. Unity
# would otherwise expand another 71,508,988 bytes to verify the two local
# dependencies at first load. Pin their exact original bytes and CRCs.
BOOT_DEPS = {
    'fonts_assets_all_9d4067a43694e105a24f07c99089cf8c.bundle': (
        11233349, 707585214, 'fe297d2f0afebf65482446b174df160354e0bc99417473c75d3ef67a035eb33e'),
    'sandartlevelcontent_assets_all_886cac5f85ecdcfa292d0f219bf9668e.bundle': (
        4011937, 3368398254, '6e4f23599cbf1cde63c056e558fc75f0ea9a6a9eb760c5d78df5c5ded0de8f75'),
}


def inspect(env):
    # Addressables CRC covers the complete uncompressed bundle payload in order.
    crc = 0
    for file in env.file.files.values():
        data = file.reader.bytes if hasattr(file, 'reader') else file.bytes
        crc = zlib.crc32(data, crc)
    return crc


def card_defaults(first):
    # Addressables instantiates cards one by one. Until PortCollectGrid
    # disables SandArtLayout, use its 229×302 cards and 237×312 stride.
    # Only these PathIDs in the pinned bundle belong to the collection.
    grid = first.objects[228084040932556626]
    layout = grid.read_typetree()
    check(layout['m_GameObject']['m_PathID'] == -6175763658230567550 and
          layout['layoutType'] == 3 and layout['cellSize'] == {'x': 40, 'y': 40} and
          (layout['spacingX'], layout['spacingY'], layout['paddingLeft'], layout['paddingTop'])
          == (8, 10, 25, 5), 'unexpected collection layout')
    layout['cellSize'] = {'x': 229., 'y': 302.}
    grid.save_typetree(layout)
    yield grid

    # The first real bind and every pool reuse set both visibility flags
    # and label strings. Keep the actual TMP nodes and components enabled.
    for path_id, name, show in ((3172786648569281398, 'unlock', False),
                               (5732754547995261696, 'lock', True)):
        obj = first.objects[path_id]
        node = obj.read_typetree()
        check(node['m_Name'] == name and node['m_IsActive'] != show, 'unexpected card visibility')
        node['m_IsActive'] = show
        obj.save_typetree(node)
        yield obj
    # BindShopItem also assigns all three strings when the offer is ready.
    # Preserve each record's exact byte count and its active TMP component.
    for path_id, sample, initial in (
        (8695657967268967111, '我是文案', ''),
        (3878492707414788711, 'No.001', ''),
        (6338581507087776195, '我是道具', '加载中…'),
        (-3918915051239586015, '1', ''),
        (146115292247694751, '500', ''),
    ):
        obj = first.objects[path_id]
        label = obj.read_typetree()
        check(label['m_Enabled'] and label['m_text'] == sample, 'unexpected card label')
        label['m_text'] = initial or ' ' * len(sample.encode())
        obj.save_typetree(label)
        yield obj


def queue_art(first):
    # Only these two transforms in the pinned 1.0.2 prefabs. Never change
    # bucket roots, colliders, shared key models or the lock's flight target.
    # SyncKeys instantiates a key under bucketKey/keyPoint and resets the
    # instance, not this parent. Negative local Z moves its silhouette down
    # in the 58-degree camera while keeping it above the bucket in world Y.
    for ident, label, binding, path, node, digest, scale in (
        (-5487800391322940059, 'keyPoint', -4575694935515387267, 'bucketKey', 27,
         'd9c168c4d9ee92ec64f1b3449f8088d7ff2575efac2d8eeb3dcc7b306a2bdea3', 0.70),
        (-5534655687995821916, 'suo', 345426104825519101, 'bucketLock', 9,
         'c956cc2b4cf7fd14fa56f8f9655222e0d3c4ba0bb94df08222d0f227c9cf5bc8', 0.112),
    ):
        obj = first.objects[ident]
        check(obj.type.name == 'Transform' and hashlib.sha256(obj.get_raw_data()).hexdigest() == digest,
              'unexpected queue art transform')
        data = obj.read_typetree()
        owner = data['m_GameObject']['m_PathID']
        source = first.objects[binding].read_typetree()
        check(first.objects[owner].peek_name() == label and
              source['m_GameObject']['m_PathID'] == owner and
              source['sourceFile'] == 'level/entities/' + path + '.prefab' and
              source['sourceNodeId'] == node, 'unexpected queue art binding')
        if path == 'bucketKey':
            data['m_LocalPosition']['z'] = -0.62
        data['m_LocalScale'] = dict.fromkeys('xyz', scale)
        obj.save_typetree(data)
        yield obj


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
    for obj in (*card_defaults(first), *queue_art(first)):
        check(obj.data and len(obj.data) == obj.byte_size, 'presentation record size changed')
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
            check(start + len(before) <= size and kind == 3, 'unexpected serialized block')
            block = bytearray(decompress_lz4(chunk, size))
            check(block[start:start+len(before)] == before, 'incorrect source record')
            block[start:start+len(before)] = after
            chunk = compress_lz4(block)
            struct.pack_into('>I', index, pos + 4, len(chunk))
            changed += 1
        chunks.append(chunk)
        cursor += length
        logical += size
    check(cursor == len(data) and changed == len(changes) == 12, 'incomplete bundle edit')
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


def checked_dependencies(source, catalog, slots):
    import UnityPy
    check(source.mode == 'r', 'expected a read-only APK')
    updates = {}
    for name, (size, crc, digest) in BOOT_DEPS.items():
        local = '{UnityEngine.AddressableAssets.Addressables.RuntimePath}/Android/' + name
        path = 'assets/aa/Android/' + name
        check(catalog['m_InternalIds'].count(local) == 1 and name in slots
              and source.namelist().count(path) == 1, 'expected a unique embedded dependency')
        record = slots[name][-1]
        info = source.getinfo(path)
        check(record['m_UseUWRForLocalBundles'] is False and record['m_Crc'] == crc and
              record['m_Hash'] == Path(name).stem.rsplit('_', 1)[1] and
              record['m_BundleSize'] == info.file_size == size and info.compress_type == ZIP_STORED,
              'expected a seekable local dependency')
        data = source.read(info)
        check(hashlib.sha256(data).hexdigest() == digest, 'unexpected local dependency')
        check(inspect(UnityPy.load(data)) == crc, 'dependency CRC mismatch')
        updates[name] = dict(record, m_Crc=0)
    return updates


def restore_home_background(catalog, entries):
    # BeachHomeUI builds over mainView. Its RawImage expects a Texture2D,
    # not the Sprite registered under the same .jpg address. Keep the
    # original lookup key and copy the texture's own bundle dependencies.
    ids = catalog['m_InternalIds']
    types = catalog['m_resourceTypes']

    def texture(address):
        matches = []
        for index, row in enumerate(struct.iter_unpack('<7i', memoryview(entries)[4:])):
            if ids[row[0]] == address and types[row[6]]['m_ClassName'] == 'UnityEngine.Texture2D':
                matches.append((4 + 28 * index, row))
        check(len(matches) == 1, 'expected a unique home Texture2D: ' + address)
        return matches[0]

    dest, beach = texture('Assets/Addressables/BeachUI/beach-background.png')
    _, original = texture('Assets/Addressables/SandArt/Raw/prefabs/'
                          '74987268-55f6-4506-8305-cb935153c950.jpg')
    check(beach[1] == original[1] and beach[4] == original[4] == -1 and
          beach[2] != original[2] and original[2] >= 0, 'unexpected home dependency')
    # internalId, provider, dependency key, dependency hash. Extra data,
    # primary key, resource type and the key-to-location table stay intact.
    struct.pack_into('<4i', entries, dest, *original[:4])


def update_catalog(raw, old_data, old_crc, data, crc, source):
    catalog = json.loads(raw)
    extras, entries, slots = locations(catalog)
    name = BUNDLE.rsplit('/', 1)[-1]
    old = slots[name][-1]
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
    updates = checked_dependencies(source, catalog, slots)
    updates[name] = dict(old, m_Crc=0, m_BundleSize=len(data), m_Hash=hashlib.sha256(data).hexdigest()[:32])
    restore_home_background(catalog, entries)
    # Offsets refer to the type prefix, not to the payload length. Rebase
    # all seven descriptors by the cumulative change of earlier payloads.
    rewritten = bytearray()
    cursor = 0
    for key, (field, start, pos, end, _) in sorted(slots.items(), key=lambda item: item[1][1]):
        check(cursor <= start < pos < end <= len(extras), 'overlapping descriptors')
        struct.pack_into('<i', entries, field, len(rewritten) + start - cursor)
        if key in updates:
            payload = json.dumps(updates[key], separators=(',', ':')).encode('utf-16-le')
            rewritten.extend(extras[cursor:pos])
            rewritten.extend(struct.pack('<I', len(payload)) + payload)
        else:
            rewritten.extend(extras[cursor:end])
        cursor = end
    rewritten.extend(extras[cursor:])
    for key, value in (('m_EntryDataString', entries), ('m_ExtraDataString', rewritten)):
        catalog[key] = base64.b64encode(value).decode('ascii')
    output = json.dumps(catalog, ensure_ascii=False, separators=(',', ':')).encode()
    _, _, after = locations(json.loads(output))
    check({k: v[-1] for k, v in after.items()} ==
          {k: updates.get(k, v[-1]) for k, v in slots.items()}, 'catalog roundtrip failed')
    return output


def build(bundle: bytes, catalog: bytes, library: Path | None = None, *, source: ZipFile):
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
    del check_env
    gc.collect()
    result = update_catalog(catalog, bundle, original_crc, output, crc, source)
    return output, result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--lib', type=Path)
    args = parser.parse_args()
    with ZipFile(args.source) as source:
        game, catalog = build(source.read(BUNDLE), source.read(CATALOG), args.lib, source=source)
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / Path(BUNDLE).name).write_bytes(game)
    (args.output / 'catalog.json').write_bytes(catalog)
    print('Verified original 20 store slots, local coin purchases and all 7 Addressables descriptors.')
