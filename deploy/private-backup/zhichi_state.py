"""Snapshot and validate the private, non-journal Zhichi service state.

Call in a dedicated process. The caller supplies a resolved service root and
an exclusive private scratch directory (tmpfs in production). Live SQLite
files are never opened through SQLite. No unverified name becomes a path.
"""
import hashlib
import json
import os
import re
import sqlite3
import stat
import tempfile
from contextlib import closing
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


_M = 1048576
_LIMIT = 40 * _M
_DBS = ('members.sqlite', 'saves.sqlite')
_LIMITS = {
    'members-seed.json': 4096, 'members.key': 32, 'saves.key': 32,
    'members.sqlite': _LIMIT, 'saves.sqlite': _LIMIT,
    'station.json': 65536, 'sand-gifts.json': _M, 'admin-audit.json': 131072,
    'admin-release/current.json': 1024, 'admin-release/friends.webp': 4 * _M,
}
_REQUIRED = set(_LIMITS) - {'admin-audit.json'}
_VAULT = re.compile(r'[a-f0-9]{64}\.json')
_USED = re.compile(r'sand-used/[0-9]{4}\.json')
_HEX = re.compile('[0-9a-f]{64}')


class _Invalid(ValueError):
    pass


def _need(ok, reason='invalid state'):
    if not ok:
        raise _Invalid(reason)


def _limit(name):
    if name in _LIMITS:
        return _LIMITS[name]
    if _VAULT.fullmatch(name):
        return 384 * 1024
    if _USED.fullmatch(name):
        return 1024
    raise _Invalid('unexpected file')


def _directory(d):
    s = d.lstat()
    _need(d.resolve(strict=True) == d and stat.S_ISDIR(s.st_mode)
          and not s.st_mode & 0o077, 'unsafe directory')
    return s.st_dev, s.st_ino, s.st_uid


def _identity(s):
    _need(stat.S_ISREG(s.st_mode) and s.st_nlink == 1 and not s.st_mode & 0o077,
          'unsafe source')
    return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns, s.st_uid


def _inventory(root):
    dirs = {n: _directory(root / n) for n in ('', 'admin-release', 'sand-used')}
    names = set(_REQUIRED)
    for p in root.iterdir():
        if p.name == 'admin-audit.json' or _VAULT.fullmatch(p.name):
            names.add(p.name)
    for p in (root / 'sand-used').iterdir():
        if not re.fullmatch(r'\.tmp-[0-9a-f]{32}', p.name):
            names.add('sand-used/' + p.name)
    result = {}
    for n in names:
        size = _limit(n)
        item = _identity((root / n).lstat())
        _need(0 < item[2] <= size, 'file size')
        result[n] = item
    for n in _DBS:
        # SQLite rebuilds the SHM index on the isolated copy. Live SHM
        # changes on ordinary reads and must never be restored as data.
        for suffix in ('-shm', '-journal', '-wal'):
            f = root / (n + suffix)
            try:
                info = _identity(f.lstat())
            except FileNotFoundError:
                continue
            if suffix == '-journal':
                _need(info[2] == 0, 'active rollback')
            if suffix == '-wal':
                result[f.name] = info
    _need(sum(i[2] for n, i in result.items() if not n.endswith('-wal')) <= _LIMIT
          and sum(i[2] for i in result.values()) <= 84 * _M, 'snapshot size')
    return dirs, result


def _copy_one(src, ident, dest=None):
    fd = os.open(src, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        _need(_identity(os.fstat(fd)) == ident, 'snapshot changed')
        length = ident[2]
        if dest is None:
            data = f.read(length)
            _need(len(data) == length, 'short read')
        else:
            data = None
            with dest.open('xb') as out:
                os.fchmod(out.fileno(), 0o600)
                while length:
                    b = f.read(min(length, 256 * 1024))
                    _need(b, 'short read')
                    out.write(b)
                    length -= len(b)
        _need(not f.read(1) and _identity(os.fstat(fd)) == ident, 'snapshot changed')
        return data


def _checkpoint(path, wal_size):
    # Only the isolated copy is writable. Never use immutable=1 on live
    # input: it would silently miss the most recently committed WAL frames.
    with closing(sqlite3.connect(path, timeout=1)) as db:
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('PRAGMA temp_store=MEMORY')
        db.execute('PRAGMA cache_size=-1024')
        db.execute('PRAGMA max_page_count=10485760')
        if wal_size:
            _need(wal_size >= 32, 'incomplete WAL')
            busy, frames, done = db.execute('PRAGMA wal_checkpoint(PASSIVE)').fetchone()
            _need(not busy and frames == done and frames >= int(wal_size > 32),
                  'WAL not applied')
        _need(db.execute('PRAGMA journal_mode=DELETE').fetchone()[0] == 'delete',
              'checkpoint failed')
    _need(path.stat().st_size <= _LIMIT, 'database size')


def _load(b):
    return json.loads(b.decode('utf-8') if isinstance(b, bytes) else b)


def _hex(v, n=64):
    return isinstance(v, str) and len(v) == n and bool(re.fullmatch('[a-f0-9]+', v))


def _positive(v):
    return type(v) is int and v > 0


def _open(cipher, body, aad):
    _need(type(body) is bytes and 28 < len(body) <= 6 * _M + 28, 'invalid sealed record')
    # Node's stored order is nonce, authentication tag, ciphertext.
    return cipher.decrypt(body[:12], body[28:] + body[12:28], aad.encode('ascii'))


def _members(db, files, stats):
    seed = _load(files['members-seed.json'])
    _need(isinstance(seed, list) and len(seed) == 2, 'invalid seed')
    for row in seed:
        _need(_hex(row['owner']) and isinstance(row['name'], str) and row['name'].strip()
              and type(row['avatar']) is int and 0 <= row['avatar'] <= 19, 'invalid seed')
    allowed = {r['owner'] for r in seed}
    _need(len(allowed) == 2, 'invalid owners')
    key = AESGCM(files['members.key'])
    logins = dict(db.execute('SELECT user,credential FROM restored_logins'))
    _need(len(logins) <= 2 and all(_hex(c) and c not in allowed for c in logins.values()),
          'invalid login')
    people = set()
    for uid, owner, name, avatar, device, sealed, slots, native, recovery in db.execute(
            'SELECT id,owner,name,avatar,device,sealed,saves,native,recovery FROM accounts'):
        _need(_hex(uid, 12) and uid not in people and owner in allowed and
              isinstance(name, str) and name.strip() and 0 <= avatar <= 19, 'invalid account')
        people.add(uid)
        allowed.remove(owner)
        _need(isinstance(_load(slots), list) and all(v is None or isinstance(_load(v), dict)
              for v in (native, recovery)), 'invalid inventory')
        if device is None:
            _need(sealed is None and uid not in logins, 'invalid enrolment')
            continue
        _need(_hex(device) and db.execute('SELECT user FROM bindings WHERE device=?',
              (device,)).fetchone() == (uid,), 'binding mismatch')
        login = _open(key, sealed, uid + '/' + owner)
        _need(len(login) == 16 and hashlib.sha256(('zhichi-day-v1/' + login.hex()).encode())
              .hexdigest() == logins.get(uid, owner), 'identity mismatch')
    _need(not allowed and set(logins) <= people, 'account mismatch')
    stats['accounts'] = len(people)
    stats['bindings'] = db.execute('SELECT count(*) FROM bindings').fetchone()[0]
    stats['awards'] = db.execute('SELECT count(*) FROM awards').fetchone()[0]
    return people


def _saves(db, files, people, stats):
    key = AESGCM(files['saves.key'])
    guard = db.execute('SELECT token FROM guard WHERE id=1').fetchone()
    _need(guard and _open(key, guard[0], 'zhichi/saves/key/v1') == b'cloud-saves-v1',
          'invalid saves key')
    stats.update(versions=0, slots=0)
    latest, previous = set(), {}
    for uid, rev, at, body in db.execute(
            'SELECT user,rev,at,body FROM versions ORDER BY user DESC,rev DESC'):
        _need(uid in people and _positive(rev) and _positive(at), 'orphan save')
        if uid in previous:
            r, t = previous[uid]
            _need(r == rev + 1 and t > at, 'save sequence')
        previous[uid] = rev, at
        data = _load(_open(key, body, f'zhichi/saves/v1/{uid}/{rev}/{at}'))
        _need(isinstance(data, dict) and data and all(isinstance(v, str) and v
              for v in data.values()), 'save payload')
        if uid not in latest:
            stats['slots'] += len(data)
            latest.add(uid)
        stats['versions'] += 1
        del data, body


def _catalog(files, stats):
    rows = _load(files['sand-gifts.json'])
    _need(isinstance(rows, list) and 0 < len(rows) <= 4096, 'catalog size')
    gifts = {}
    hashes = set()
    for row in rows:
        uid, sha, amount = row['id'], row['sha256'], row['coins']
        _need(len(row) == 3 and re.fullmatch('(?:[0-9]{3}|[1-9][0-9]{3})', uid)
              and uid not in gifts and _hex(sha) and sha not in hashes and _positive(amount)
              and amount <= 2147483647, 'catalog entry')
        hashes.add(sha)
        gifts[uid] = sha, amount
    used = set()
    tokens = set()
    for i, n in enumerate(sorted(n for n in files if _USED.fullmatch(n)), 1):
        _need(n == f'sand-used/{i:04d}.json', 'receipt gap')
        row = _load(files[n])
        uid, token = row['id'], row['token']
        _need(row['v'] == 1 and uid not in used and token not in tokens and _hex(token)
              and gifts.get(uid) == (row['sha256'], row['coins']), 'receipt mismatch')
        used.add(uid)
        tokens.add(token)
    stats.update(gifts=len(gifts), used=len(used))


def _other(files, stats):
    v = 0
    for n, b in files.items():
        if _VAULT.fullmatch(n):
            r = _load(b)
            _need(r['v'] == 1 and isinstance(r['id'], str) and 'data' in r, 'legacy save')
            v += 1
    stats['vault'] = v
    station = _load(files['station.json'])
    mounts = station['mounts']
    _need(type(station['owner']) is int and len(mounts) == 3 and
          {m['id'] for m in mounts} == {'mobile', 'quark', 'local'} and
          all(_hex(m['tag'], 12) and m['folder'].startswith('/') for m in mounts), 'station')
    if 'admin-audit.json' in files:
        _need(isinstance(_load(files['admin-audit.json']), list), 'audit')
    meta = _load(files['admin-release/current.json'])
    _need(_hex(meta['sha256']) and _positive(meta['size']) and _positive(meta['at'])
          and re.fullmatch(r'ZhiChi-[a-zA-Z0-9.\-]+\.apk', meta['name'])
          and meta['name'].endswith('-' + meta['sha256'][:8] + '.apk'), 'release')
    logo = files['admin-release/friends.webp']
    _need(logo[:4] == b'RIFF' and logo[8:12] == b'WEBP', 'invalid artwork')


def _validate(files, tmp):
    _directory(tmp)
    _need(type(files) is dict and _REQUIRED <= files.keys(), 'incomplete state')
    for name, data in files.items():
        _need(type(name) is str and type(data) is bytes and 0 < len(data) <= _limit(name),
              'invalid member')
    size = sum(map(len, files.values()))
    _need(size <= _LIMIT and len(files['members.key']) == len(files['saves.key']) == 32,
          'state size')
    stats = {'files': len(files), 'bytes': size}
    _catalog(files, stats)
    _other(files, stats)
    with tempfile.TemporaryDirectory(dir=tmp) as work:
        for name in _DBS:
            b = files[name]
            _need(b[:16] == b'SQLite format 3\0' and b[18:20] == b'\1\1',
                  'non-standalone database')
            path = Path(work) / name
            with path.open('xb') as f:
                os.fchmod(f.fileno(), 0o600)
                f.write(b)
            with closing(sqlite3.connect(path.as_uri()+'?mode=ro&immutable=1', uri=True)) as db:
                db.execute('PRAGMA trusted_schema=OFF')
                db.execute('PRAGMA query_only=ON')
                db.execute('PRAGMA temp_store=MEMORY')
                db.execute('PRAGMA cache_size=-1024')
                _need(db.execute('PRAGMA quick_check').fetchone() == ('ok',) and not
                      db.execute('PRAGMA foreign_key_check').fetchone(), 'sqlite integrity')
                if name == 'members.sqlite':
                    people = _members(db, files, stats)
                else:
                    _saves(db, files, people, stats)
            path.unlink()
    return stats


def export(root: Path, tmp: Path) -> dict[str, bytes]:
    """Copy only durable app state. Fail without publishing on concurrent changes."""
    try:
        _directory(tmp)
        first, entries = _inventory(root)
        result = {}
        with tempfile.TemporaryDirectory(dir=tmp) as w:
            stage = Path(w)
            for n, info in entries.items():
                to_disk = n in _DBS or n.endswith('-wal')
                raw = _copy_one(root / n, info, stage / n if to_disk else None)
                if not to_disk:
                    result[n] = raw
            _need((first, entries) == _inventory(root), 'snapshot changed')
            for n in _DBS:
                path = stage / n
                wal = stage / (n + '-wal')
                _checkpoint(path, wal.stat().st_size if wal.exists() else 0)
                _need(sum(map(len, result.values())) + path.stat().st_size <= _LIMIT,
                      'snapshot size')
                result[n] = path.read_bytes()
                path.unlink()
        _validate(result, tmp)
        return result
    except _Invalid:
        raise
    except Exception:
        raise ValueError('state snapshot failed') from None


def validate(files: dict[str, bytes], tmp: Path) -> dict[str, int]:
    """Check an isolated decrypted export and return only aggregate counts."""
    try:
        return _validate(files, tmp)
    except _Invalid:
        raise
    except Exception:
        raise ValueError('state validation failed') from None
