"""Compare every dimen/integer and qualifier against the pinned source table."""
from pathlib import Path
import sys
from struct import unpack_from
from zipfile import ZipFile

from hashlib import sha256
from io import BytesIO
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools/xt'))
from package import bt, entries, u32

if len(sys.argv)!=2 or not __debug__:
    raise SystemExit("usage: python3 tests/reader-values.py path-to-signed.apk")
with ZipFile(sys.argv[1]) as outer:
    host = bt.Table(outer.read("resources.arsc"))
    source = outer.read("reader/legado.apk")
    assert sha256(source).hexdigest() == bt.READER_HASH
    result = outer.read("reader/values.arsc")
    assert result == bt.reader_numeric_table(BytesIO(source))
with ZipFile(BytesIO(source)) as inner:
    original = inner.read("resources.arsc")
original, output = bt.Table(original), bt.Table(result)
assert original.types == output.types
assert output.specs.keys() == {7,11}
assert len(entries(output.strings)) == 0
values = {}
for table in [original,output]:
    names = entries(table.keys)
    for kind in [7,11]:
        mapped = {}
        for mode, config in table.configs[kind].items():
            density, level = [unpack_from('<H',mode,p)[0] for p in (14,24)]
            if table is output:
                assert density == 0xfffe and level >= 30
            for slot in range(u32(config,12)):
                pointer = u32(config,84+4*slot)
                if pointer == 0xffffffff:continue
                off = u32(config,16)+pointer
                val = config[off+8:off+16]
                assert len(val)==8 and val[3] in (1,4,5,6,16)
                name = names[u32(config,off+4)]
                assert name and ' ' not in name
                key = (slot,mode[:14],mode[16:24],mode[26:])
                mapped.setdefault(key,{})[level] = (name,val)
        values[table,kind] = mapped
for kind in [7,11]:
    a=values[original,kind]
    b=values[output,kind]
    assert a.keys()==b.keys()
    for key in a:
        for sdk in range(30,39):
            def value(choices):
                valid = [v for v in choices if v<=sdk]
                return choices[max(valid)] if valid else None
            assert value(a[key]) == value(b[key])
    for mode in host.configs[kind]:
        assert mode[4:14]+mode[16:24]+mode[26:] == bytes(56)
        assert unpack_from('<H',mode,24)[0] <= 24
    print('PASS type',kind,'numeric ids',len(set(k[0] for k in a)),'config variants',len(a),'API 30..38')
checks={0x7f070134:0x601,0x7f07013a:0x101,0x7f0b0019:500,0x7f0b001c:250,0x7f0b001f:400}
for rid,expected in checks.items():
    kind=(rid>>16)&255
    name,val=values[output,kind][(rid&65535,b'\x40'+bytes(13),bytes(8),bytes(38))][30]
    assert u32(val,4)==expected
    print('PASS',hex(rid),name,u32(val,4),'type',val[3])
