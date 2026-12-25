"""Select the supplied offline game's own unavailable-leaderboard UI.

The 1.0.2 Android player contains an inlined TotalLeaderboardId even when
its external leaderboard provider isn't packaged. HasLeaderboard checks
whether that one literal is non-empty. Clear only the length of that entry.
No native code, authentication, SDK, account, score, or saved data changes.
"""
from hashlib import sha256
from struct import iter_unpack, unpack_from

DATA = 'assets/bin/Data/Managed/Metadata/global-metadata.dat'
SOURCE = 'eb978f1496f76e380a738dac3624f38fb6fec87d1a6e81892a96d8efc0ab9fe0'
OFFLINE = 'cda3ee47a9d591cd6cd844ceb54b8694f4da1d203c726214007d8df6c8385fc9'


def require(test):
    if not test:
        raise ValueError('Unity Sand: unknown or ambiguous leaderboard configuration')


def rank_literal(data):
    require(sha256(data).hexdigest() == SOURCE)
    require(unpack_from('<II', data) == (0xfab11baf, 31))

    def section(n):
        start, size = unpack_from('<II', data, 8+8*n)
        return data[start:start+size]

    names = section(2)
    def name(i):
        return names[i:names.index(0, i)]

    # Find the sole field in this game's platform config. The serialized
    # const string has a compressed signed byte-count followed by UTF-8.
    configs = [t for t in iter_unpack('<16i8HII', section(19))
               if name(t[0]) == b'SandPlatformConfig' and not name(t[1])]
    require(len(configs) == 1 and configs[0][18] == 1)
    field = configs[0][8]
    require(name(unpack_from('<i', section(11), 12*field)[0]) == b'TotalLeaderboardId')
    defaults = [p for j, _, p in iter_unpack('<iii', section(7)) if j == field]
    require(len(defaults) == 1 and defaults[0] >= 0)
    p = defaults[0]
    raw = section(8)
    require(raw[p] == 36)
    leaderboard = raw[p+1:p+19]
    pool = section(1)
    require(pool.count(leaderboard) == 1)
    entries = [i for i, (length, offset) in enumerate(iter_unpack('<II', section(0)))
               if length == 18 and pool[offset:offset+length] == leaderboard]
    require(entries == [12278])
    return unpack_from('<I', data, 8)[0] + 8*entries[0]


def verify(original, result):
    at = rank_literal(original)
    require(sha256(result).hexdigest() == OFFLINE)
    require(original[at] == 18 and result[at] == 0 and
            result[:at] == original[:at] and result[at+1:] == original[at+1:])


def build(original):
    at = rank_literal(original)
    result = original[:at] + b'\0' + original[at+1:]
    verify(original, result)
    return result
