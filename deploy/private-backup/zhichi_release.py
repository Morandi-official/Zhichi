"""Immutable release objects, indexed by the existing admin release manifest."""
import hashlib
import json
import os
import re
import secrets
import stat
from contextlib import contextmanager
from pathlib import Path

# Never change the partition of a published SHA.
CHUNK = 8 * 1024 * 1024
_DIR = os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW
_READ = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
_NAME = re.compile(r'ZhiChi-(?:Test-[0-9.]+-ci\.|1\.9\.0-)[0-9]+-[0-9a-f]{8}\.apk')


def _check(condition):
    if not condition:
        raise ValueError("release verification failed")


def _stamp(info):
    _check(stat.S_ISREG(info.st_mode))
    return info.st_dev, info.st_ino, info.st_ctime_ns, info.st_mtime_ns, info.st_size


def _unique(pairs):
    result = dict(pairs)
    _check(len(result) == len(pairs))
    return result


@contextmanager
def _release(root):
    root = Path(root)
    _check(root.resolve(strict=True) == root)
    base = os.open(root, _DIR)
    try:
        directory = os.open('admin-release', _DIR, dir_fd=base)
    finally:
        os.close(base)
    try:
        with os.fdopen(os.open('current.json', _READ, dir_fd=directory), 'rb') as manifest:
            info = os.fstat(manifest.fileno())
            _stamp(info)
            _check(0 < info.st_size <= 1024)
            raw = manifest.read(1025)
            _check(len(raw) == info.st_size)
        meta = json.loads(raw.decode('utf-8'), object_pairs_hook=_unique)
        _check(type(meta) is dict)
        sha, size, name = meta.get('sha256'), meta.get('size'), meta.get('name')
        _check(type(sha) is str and re.fullmatch('[0-9a-f]{64}', sha))
        _check(type(size) is int and 1 <= size <= CHUNK * 10000)
        _check(type(name) is str and _NAME.fullmatch(name) and name.endswith('-' + sha[:8] + '.apk'))
        _check(type(meta.get('at')) is int and abs(meta['at']) < (1 << 53))

        def unchanged():
            _check(os.path.samestat(os.fstat(directory), (root / 'admin-release').lstat()))
            _check(_stamp(os.stat('current.json', dir_fd=directory, follow_symlinks=False)) == _stamp(info))

        unchanged()
        yield directory, sha, size, unchanged
    finally:
        os.close(directory)


def _parts(sha, size):
    for i, start in enumerate(range(0, size, CHUNK)):
        yield 'apk-{}-{:04d}.bin'.format(sha, i), min(CHUNK, size - start)


def _read(fetch, name, length):
    raw = fetch(name)
    _check(type(raw) is bytes and len(raw) == length)
    return raw


def mirror(root: Path, store):
    """Verify local release before uploading. Never replace a corrupt existing block."""
    with _release(root) as (directory, sha, size, unchanged):
        path = sha + '.apk'
        with os.fdopen(os.open(path, _READ, dir_fd=directory), 'rb') as src:
            before = _stamp(os.fstat(src.fileno()))
            _check(before[-1] == size)

            def guard():
                unchanged()
                _check(before == _stamp(os.stat(path, dir_fd=directory, follow_symlinks=False)))

            guard()
            digest = hashlib.sha256()
            for _, length in _parts(sha, size):
                digest.update(src.read(length))
            _check(digest.hexdigest() == sha)
            guard()
            src.seek(0)
            known = set(store.list())
            reused = sent = 0
            digest = hashlib.sha256()
            for name, length in _parts(sha, size):
                guard()
                raw = src.read(length)
                _check(len(raw) == length)
                guard()
                digest.update(raw)
                if name in known:
                    _check(_read(store.get, name, length) == raw)
                    reused += 1
                else:
                    store.put(name, raw)  # Store verifies a read-back before returning.
                    sent += 1
                del raw
            guard()
            _check(digest.hexdigest() == sha)
    print('apk mirror verified, uploaded blocks', sent, 'existing blocks', reused, flush=True)
    return sent + reused


def _replay(sha, size, unchanged, fetch, output=None):
    digest = hashlib.sha256()
    count = 0
    for name, length in _parts(sha, size):
        unchanged()
        raw = _read(fetch, name, length)
        digest.update(raw)
        if output is not None:
            _check(output.write(raw) == length)
        del raw
        count += 1
    _check(digest.hexdigest() == sha)
    unchanged()
    return count


def verify(root: Path, store):
    """Check all objects against the manifest, without using the local APK."""
    with _release(root) as (_, sha, size, unchanged):
        count = _replay(sha, size, unchanged, store.get)
    print('apk verified blocks', count, flush=True)
    return count


def restore(dest: Path, fetch):
    """Restore to a fresh installation only. Never replace an existing file or symlink."""
    with _release(dest) as (directory, sha, size, unchanged):
        path = sha + '.apk'
        try:
            os.stat(path, dir_fd=directory, follow_symlinks=False)
        except FileNotFoundError:
            pass
        else:
            raise FileExistsError('release destination exists')
        name = '.restore-' + secrets.token_hex(16)
        fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=directory)
        try:
            with os.fdopen(fd, 'wb') as out:
                count = _replay(sha, size, unchanged, fetch, out)
                out.flush()
                os.fsync(out.fileno())
                final = _stamp(os.fstat(out.fileno()))
                _check(final[-1] == size)
            unchanged()
            _check(final == _stamp(os.stat(name, dir_fd=directory, follow_symlinks=False)))
            os.link(name, path, src_dir_fd=directory, dst_dir_fd=directory, follow_symlinks=False)
        finally:
            os.unlink(name, dir_fd=directory)
            os.fsync(directory)
    print('apk restored and verified blocks', count, flush=True)
    return count
