"""Private, versioned Web-reader snapshots. Run this outside the Web process."""
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import quote, urlencode
import fcntl
import hashlib
import json
import os
import pwd
import re
import secrets
import stat
import subprocess
import sys
import time

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF


ROOT = Path('/var/lib/zhichi-reader')
CONFIG = Path('/etc/duo-arcade')
VAULT = Path('/opt/zhichi-vault')
USER = 'zhichi-reader'
NAMES = ('1.json', '2.json')
LIMIT = 6 * 1024 * 1024
CAP = 2 * LIMIT + 512
MAGIC = b'zhichi/reader-backup/v1:'
PATTERN = re.compile(r'reader-v1-([0-9]{16})-([a-f0-9]{64})\.bin')
NOW = lambda: time.time_ns() // 1_000_000


class Invalid(ValueError):
    pass


def require(ok, reason):
    if not ok:
        raise Invalid(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True,
                      separators=(',', ':'), allow_nan=False).encode('utf-8')


def unique(items):
    obj = dict(items)
    require(len(items) == len(obj), 'duplicate JSON key')
    return obj


def validate(data):
    require(isinstance(data, dict) and 0 < len(data) <= 2, 'empty or invalid record')
    for name, item in data.items():
        require(name in NAMES and isinstance(item, dict)
                and {'state','revision','updated'} <= item.keys()
                and item.keys() <= {'state','revision','updated','rules','notes','nativeSkipped'}, 'unknown record format')
        for field in ('revision', 'updated'):
            require(type(item[field]) is int and 0 < item[field] < 2**63, 'invalid metadata')
        imports=item.get('rules',[])
        require(type(imports) is list and len(imports)<=500 and
                all(type(x) is dict and type(x.get('rule')) is dict and
                    type(x['rule'].get('bookSourceUrl')) is str and x['rule']['bookSourceUrl'].startswith('https://')
                    for x in imports),'invalid sources')
        require(type(item.get('notes',{})) is dict and type(item.get('nativeSkipped',0)) is int,'invalid bridge')
        state = item['state']
        require(isinstance(state, dict) and set(state) == {'shelf', 'settings'}
                and isinstance(state['settings'], dict) and isinstance(state['shelf'], list),
                'invalid shelf')
        seen = set()
        for book in state['shelf']:
            require(isinstance(book, dict)
                    and isinstance(book.get('id'), str) and 0 < len(book['id']) <= 128
                    and book['id'] not in seen and isinstance(book.get('name'), str)
                    and book['name'].strip() and type(book.get('source')) is int
                    and (1 <= book['source'] <= 73+len(imports)
                         or 1001 <= book['source'] <= 1013) and isinstance(book.get('url'), str)
                    and re.fullmatch('[a-zA-Z0-9._~-]{1,4096}', book['url']), 'invalid book')
            seen.add(book['id'])
        require(0 < len(encode(item)) <= LIMIT, 'shelf too large')
    return data


def read_file(path, maximum, owner):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as src:
        st = os.fstat(fd)
        require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and st.st_uid == owner
                and not st.st_mode & 0o077 and 0 < st.st_size <= maximum, 'unsafe file')
        data = src.read(maximum + 1)
        before = (st.st_size, st.st_mtime_ns, st.st_ctime_ns)
        st = os.fstat(fd)
        require(len(data) == st.st_size and before == (st.st_size, st.st_mtime_ns, st.st_ctime_ns),
                'file changed during snapshot')
        return data


def check_dir(path, owner):
    st = path.lstat()
    require(path.resolve(strict=True) == path and stat.S_ISDIR(st.st_mode)
            and st.st_uid == owner and not st.st_mode & 0o077, 'unsafe directory')


def read_slots(root, uid):
    check_dir(root, uid)
    data = {}
    for name in NAMES:
        try:
            raw = read_file(root/name, LIMIT, uid)
        except FileNotFoundError:
            continue
        data[name] = json.loads(raw.decode('utf-8'), object_pairs_hook=unique)
    return validate(data) if data else {}


def cipher(master):
    require(len(master) == 32, 'bad key')
    return AESGCM(HKDF(algorithm=hashes.SHA256(), length=32,
                      salt=None, info=MAGIC).derive(master))


def seal(data, key, stamp):
    body = encode(validate(data))
    nonce = os.urandom(12)
    aad = MAGIC + b'%016d' % stamp
    raw = nonce + key.encrypt(nonce, body, aad)
    return f'reader-v1-{stamp:016d}-{digest(raw)}.bin', raw


def unseal(name, raw, key):
    m = PATTERN.fullmatch(name)
    require(m and 28 < len(raw) <= CAP and digest(raw) == m[2], 'bad object checksum')
    body = key.decrypt(raw[:12], raw[12:], MAGIC + m[1].encode('ascii'))
    return validate(json.loads(body.decode('utf-8'), object_pairs_hook=unique))


class Cloud:
    """Use the already-scoped private-backup account, never the admin password."""
    def __init__(self, store, cfg):
        require(cfg['base'].startswith('/quark2/'), 'wrong drive')
        self.remote = store.Store(cfg).view(store.READING)
        self.request = store.request

    def list(self):
        return sorted((x for x in self.remote.list() if PATTERN.fullmatch(x)), reverse=True)

    def get(self, name):
        require(PATTERN.fullmatch(name), 'invalid path')
        info = self.remote.api('fs/get', {'path': self.remote.folder + '/' + name})
        require(info['name'] == name and not info['is_dir'] and info['sign']
                and 28 < info['size'] <= CAP, 'invalid remote object')
        path = '/p' + quote(self.remote.base + self.remote.folder + '/' + name) + '?' + urlencode(
            {'d': '1', 'force': '1', 'sign': info['sign']})
        blob = self.request('GET', path, {'Accept-Encoding': 'identity'}, None, info['size'])
        require(len(blob) == info['size'], 'incomplete read')
        return blob

    def put(self, name, data):
        require(PATTERN.fullmatch(name) and 28 < len(data) <= CAP, 'invalid upload')
        try:
            self.remote.api('fs/put', data, name)
        except Exception:
            # OpenList can finish a PUT after a timeout. Never blindly overwrite.
            pass
        for delay in (0, 1, 3):
            if delay:
                time.sleep(delay)
            try:
                result = self.get(name)
            except Exception:
                continue
            require(result == data, 'upload mismatch')
            return
        raise Invalid('cannot confirm upload')

    def retire(self, name):
        require(PATTERN.fullmatch(name), 'bad removal')
        self.remote.api('fs/remove', {'dir': self.remote.folder, 'names': [name]})


def retained(names):
    dates = {}
    newest = sorted((n for n in names if PATTERN.fullmatch(n)), reverse=True)
    for n in newest:
        day = (int(PATTERN.fullmatch(n)[1]) + 8 * 3600000) // 86400000
        if day not in dates and len(dates) >= 30:
            break
        dates[day] = n
    return set(newest[:12]) | set(dates.values())


def read_receipt(path):
    if path is None:
        return {}
    try:
        return json.loads(read_file(path, 4096, os.getuid()))
    except FileNotFoundError:
        return {}


def record(path, name, checksum, now):
    if path is not None:
        tmp = path.with_suffix('.tmp')
        tmp.write_bytes(encode({'file': name, 'sha256': checksum, 'time': now}))
        os.replace(tmp, path)


def verify_previous(previous, local):
    for slot, old in previous.items():
        if slot in local:
            require(local[slot]['revision'] > old['revision'] or local[slot] == old,
                    'revision rollback or conflict')


def sync(local, connect, key, receipt=None):
    """Synchronize only files published via atomic rename. Keep missing owners."""
    if not local:
        return 'empty local state, no upload'
    check = digest(encode(validate(local)))
    cached = read_receipt(receipt)
    now = NOW()
    if cached.get('sha256') == check and 0 <= now - cached['time'] < 6 * 3600 * 1000:
        return 'unchanged'
    remote = connect()
    names = remote.list()
    if cached:
        require(names and names[0] >= cached['file'], 'missing latest backup')
    if names:
        old = names[0]
        stamp = int(PATTERN.fullmatch(old)[1])
        require(stamp <= now + 60000, 'clock moved backwards')
        previous = unseal(old, remote.get(old), key)
        verify_previous(previous, local)
        now = max(now, stamp + 1)
        merged = {**previous, **local}
        if merged == previous:
            record(receipt, old, check, now)
            return 'latest confirmed'
    else:
        merged = local
    name, raw = seal(merged, key, now)
    remote.put(name, raw)
    current = remote.list()
    require(current and current[0] == name and set(names) <= set(current), 'inconsistent listing')
    require(unseal(name, remote.get(name), key) == merged, 'verification failed')
    record(receipt, name, check, now)
    keep = retained(current)
    for expired in [n for n in names if n not in keep][:4]:
        remote.retire(expired)
    return 'encrypted upload and restore verified'


def restore(data, root, uid, gid):
    """Only create missing slots. Never replace an existing file, even on races."""
    validate(data)
    check_dir(root, uid)
    added = 0
    with contextmanager_dir(root) as directory:
        for target, slot in data.items():
            tmp = '.restore-' + secrets.token_hex(16)
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
                         0o600, dir_fd=directory)
            try:
                with os.fdopen(fd, 'wb') as f:
                    f.write(encode(slot))
                    f.flush()
                    os.fchown(f.fileno(), uid, gid)
                    os.fsync(f.fileno())
                try:
                    os.link(tmp, target, src_dir_fd=directory, dst_dir_fd=directory,
                            follow_symlinks=False)
                except FileExistsError:
                    continue
                added += 1
            finally:
                os.unlink(tmp, dir_fd=directory)
                os.fsync(directory)
    return added


@contextmanager
def contextmanager_dir(root):
    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        yield fd
    finally:
        os.close(fd)


def config(name):
    return json.loads(read_file(CONFIG/name, 4096, 0))


def load_key():
    cfg = config('day-cloud.json')
    require(cfg['base'].startswith('/quark2/'), 'wrong day drive')
    return cipher(bytes.fromhex(cfg['key']))


def connect():
    sys.path.insert(0, str(VAULT))
    import zhichi_store
    return Cloud(zhichi_store, config('cloud-backup.json'))


def run(action):
    require(os.geteuid() == 0 and action in ('sync', 'restore', 'audit', 'check'), 'bad command')
    owner = pwd.getpwnam(USER)
    key = load_key()
    if action == 'sync':
        slots = read_slots(ROOT, owner.pw_uid)
        cache = None
        if os.environ.get('RUNTIME_DIRECTORY') == '/run/zhichi-reader-backup':
            check_dir(Path('/run/zhichi-reader-backup'), 0)
            cache = Path('/run/zhichi-reader-backup/upload.json')
        return sync(slots, connect, key, cache)
    cloud = connect()
    if action == 'check':
        # A short-lived synthetic canary outside all real backup namespaces.
        name, raw = seal({'1.json': {'state': {'shelf': [], 'settings': {}},
                                     'revision': 1, 'updated': 1}}, key, NOW())
        canary = 'check-' + secrets.token_hex(16) + '.bin'
        cloud.remote.put(canary, raw)
        try:
            require(unseal(name, cloud.remote.get(canary), key)['1.json']['revision'] == 1,
                    'canary failed')
        finally:
            cloud.remote.retire(canary)
        require(canary not in cloud.remote.list(), 'canary cleanup pending')
        return 'scoped encrypted drive readback and cleanup verified'
    names = cloud.list()
    if not names:
        require(action == 'audit' and not read_slots(ROOT, owner.pw_uid), 'no backup')
        return 'no state yet'
    latest = unseal(names[0], cloud.get(names[0]), key)
    if action == 'restore':
        status = subprocess.check_output(
            ['/usr/bin/systemctl', 'show', USER + '.service', '-p', 'ActiveState', '--value'],
            text=True).strip()
        require(status in ('failed', 'inactive'), 'stop reader first')
        added = restore(latest, ROOT, owner.pw_uid, owner.pw_gid)
        return f'created {added} missing slots, no replacements'
    require(latest == read_slots(ROOT, owner.pw_uid), 'drive and local state differ')
    return 'all stored slots verified'


def main(args):
    os.umask(0o077)
    if len(args) == 4 and args[0] == 'offline':
        archive, master = map(Path, args[1:3])
        dest = Path(args[3]).absolute()
        require(archive.stat().st_size <= CAP and master.stat().st_size == 32, 'bad input')
        slots = unseal(archive.name, archive.read_bytes(), cipher(master.read_bytes()))
        dest.mkdir(mode=0o700, exist_ok=False)
        restore(slots, dest, os.getuid(), os.getgid())
        print('offline restoration verified')
    elif len(args) == 1:
        with Path(__file__).open('rb') as me:
            fcntl.flock(me, fcntl.LOCK_EX | fcntl.LOCK_NB)
            print(run(args[0]))
    else:
        raise Invalid('usage: sync | audit | check | restore | offline ARCHIVE DAY_KEY NEW_DIRECTORY')


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except Exception as exc:
        # Never log credentials, decrypted data, response bodies, URLs or paths.
        print('reader backup stopped:', str(exc) if isinstance(exc, Invalid)
              else type(exc).__name__, file=sys.stderr)
        sys.exit(1)
