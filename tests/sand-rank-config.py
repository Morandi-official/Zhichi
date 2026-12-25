"""Run with DUO_SAND_APK set to the private 1.0.2 package."""
import os
from pathlib import Path
import struct
import sys
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools/native-sand'))
import rank_config

if not __debug__:
    raise SystemExit('Enable assertions')

with ZipFile(os.environ['DUO_SAND_APK']) as game:
    source = game.read(rank_config.DATA)
result = rank_config.build(source)
rank_config.verify(source, result)
table, size, pool, length = struct.unpack_from('<4I', source, 8)
assert len(source) == len(result)
assert source[:table] == result[:table] and source[table+size:] == result[table+size:]
entries = list(struct.iter_unpack('<II', source[table:table+size]))
after = list(struct.iter_unpack('<II', result[table:table+size]))
changed = [i for i, entry in enumerate(entries) if entry != after[i]]
assert changed == [12278]
old, offset = entries[changed[0]]
assert old == 18 and offset+old <= length and after[changed[0]] == (0, offset)
assert source[pool:pool+length] == result[pool:pool+length]
for check, args in ((rank_config.build, (result,)),
                    (rank_config.build, (source[:-1],)),
                    (rank_config.verify, (source, source)),
                    (rank_config.verify, (source, result[:-1]))):
    try:
        check(*args)
    except ValueError:
        continue
    raise AssertionError('unrecognized data accepted')
print('Sand rank: one empty leaderboard literal, all other records preserved, invalid inputs rejected')
