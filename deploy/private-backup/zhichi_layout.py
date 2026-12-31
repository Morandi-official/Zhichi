"""One-way copy, verify, and separately retire verified legacy duplicates.
Never log file contents, URLs, credentials, filenames, principal IDs or API responses.
"""
from pathlib import Path
import fcntl
import hmac
import os
import re
import resource
import subprocess
import sys
import time
import traceback

sys.path.insert(0, str(Path(__file__).resolve().parent))
from zhichi_store import ACCOUNTS, READING, CODES, CARD, STATE, READER, Store, MiB, digest, need
from zhichi_vault import config, CLOUD

LAYOUT = {ACCOUNTS: STATE, READING: READER, CODES: re.compile(re.escape(CARD))}
LIMITS = {ACCOUNTS: 44*MiB, READING: 12*MiB+512, CODES: 2000}
ACCESS = Path('/etc/zhichi-reader/access.json')
BASE = '/quark2/智齿数据备份'
ACTIONS = ('inventory', 'init', 'prepare', 'refresh', 'verify', 'cleanup', 'rollback')


def listing(rows, folder):
    names = {}
    for name, entry in rows.items():
        if not LAYOUT[folder].fullmatch(name):
            continue
        need(entry['is_dir'] is False and type(entry['size']) is int and
             0 < entry['size'] <= LIMITS[folder], 'reserved name conflict')
        names[name] = entry['size']
    return names


def check_content(name, folder, data, users):
    match = LAYOUT[folder].fullmatch(name)
    need(match, 'unexpected name')
    if folder == CODES:
        # Preserve account order as well as both codes. Only compare with
        # existing reader configuration, never generate a replacement here.
        keys = re.findall(r'^读者([一二])  ([A-Z2-9]{4}(?:-[A-Z2-9]{4}){3})\r?$',
                          data.decode('utf-8-sig'), re.M)
        need([k[0] for k in keys] == ['一', '二'] and len(users) == 2 and
             users[0] != users[1] and all(
                 hmac.compare_digest(digest(key.replace('-', '').encode()), saved)
                 for (_, key), saved in zip(keys, users)), 'card mismatch')
    else:
        need(hmac.compare_digest(digest(data), match[2]), 'snapshot checksum')


def compare_or_copy(src, dst, folder, name, expected, exists, users):
    data = src.read_object(name, LIMITS[folder])
    need(len(data) == expected, 'source changed')
    check_content(name, folder, data, users)
    if not exists:
        # A second fresh listing protects against a stale first page. PUT uses
        # Overwrite:false. A lost response is resolved by reading the target.
        if name not in dst.entries():
            try:
                dst.api('fs/put', data, name)
            except Exception:
                pass
    for delay in (0, 1, 3, 6, 10, 15, 20, 30, 40):
        if delay:
            time.sleep(delay)
        try:
            if delay and not exists and name not in dst.entries():
                continue
            copied = dst.read_object(name, LIMITS[folder])
        except Exception:
            continue
        need(hmac.compare_digest(copied, data), 'conflicting destination')
        return
    raise ValueError('unconfirmed transfer')


def stopped():
    for unit in ('zhichi-backup-sync.timer', 'zhichi-reader-backup.timer',
                 'zhichi-backup@sync.service', 'zhichi-reader-backup.service'):
        result = subprocess.check_output(['/usr/bin/systemctl', 'show', unit,
                                          '-p', 'ActiveState', '--value'], text=True)
        need(result.strip() == 'inactive', 'run only with idle backup services and timers')


def retire_duplicates(root, groups, users, guard):
    guard()
    for folder, (src, dst, source, _) in groups.items():
        need(src is root, 'legacy root only')
        # The first pass already checked every destination. Re-read the two
        # objects directly before retiring one exact, digest-verified duplicate.
        for name, size in sorted(source.items()):
            compare_or_copy(src, dst, folder, name, size, True, users)
            try:
                src.api('fs/remove', {'dir': '/', 'names': [name]})
            except Exception:
                # Do not repeat a destructive request on ambiguous failure.
                need(name not in src.entries(), 'unconfirmed removal')
        need(source.keys() <= listing(dst.entries(), folder).keys(), 'lost destination')
    for delay in (0, 1, 3, 6):
        if delay:
            time.sleep(delay)
        rows = root.entries()
        if not any(listing(rows, folder) for folder in LAYOUT):
            return
    raise ValueError('legacy records still present')


def run(action, root, users, guard=stopped):
    need(action in ACTIONS and root.base == BASE and not root.folder)
    if action in ('cleanup', 'refresh', 'rollback'):
        guard()
    if action in ('init', 'prepare', 'refresh'):
        for folder in LAYOUT:
            root.ensure(folder)
        if action == 'init':
            print('category directories ready')
            return
    rows = root.entries()
    groups = {}
    for folder in LAYOUT:
        origin = listing(rows, folder)
        target = root.view(folder)
        present = folder[1:] in rows
        if present:
            need(rows[folder[1:]]['is_dir'] is True, 'folder conflict')
        else:
            need(action == 'inventory', 'missing category')
        nested = listing(target.entries(), folder) if present else {}
        print(folder, 'legacy', len(origin), 'organized', len(nested),
              'pending', len(origin.keys()-nested.keys()), 'bytes', sum(origin.values()), flush=True)
        if action == 'inventory':
            continue
        for key in origin.keys() & nested.keys():
            need(origin[key] == nested[key], 'size mismatch')
        if action == 'rollback':
            groups[folder] = target, root, nested, origin
        else:
            groups[folder] = root, target, origin, nested
    if action == 'inventory':
        return
    writes = action in ('prepare', 'refresh', 'rollback')
    for folder, (src, dst, source, dest) in groups.items():
        for name, size in sorted(source.items()):
            exists = name in dest
            need(exists or writes, 'missing copy')
            compare_or_copy(src, dst, folder, name, size, exists, users)
        final = listing(dst.entries(), folder)
        need(source.items() <= final.items() and dest.items() <= final.items(), 'missing copy')
        for extra in final.keys()-source.keys():
            check_content(extra, folder, dst.read_object(extra, LIMITS[folder]), users)
        if folder in (ACCOUNTS, CODES):
            need(final, 'recovery data missing')
        if action != 'prepare':
            need(listing(src.entries(), folder) == source, 'source changed')
        print(folder, 'verified', len(final), flush=True)
    if action == 'cleanup':
        retire_duplicates(root, groups, users, guard)
    print(action, 'complete', flush=True)


def main():
    os.umask(0o077)
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    need(os.geteuid() == 0 and len(sys.argv) == 2 and sys.argv[1] in ACTIONS)
    action = sys.argv[1]
    cfg = config(CLOUD)
    need(cfg['base'] == BASE, 'unexpected drive root')
    users = [] if action in ('init', 'inventory') else config(ACCESS)['users']
    with Path(__file__).open('rb') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(action, Store(cfg), users)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('category job failed', type(exc).__name__,
              [x.lineno for x in traceback.extract_tb(exc.__traceback__)], flush=True)
        sys.exit(1)
