"""Offline recovery drill. No server connection and no credentials besides the restored day.key."""
import gzip
import io
import os
import re
import resource
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MiB = 1 << 20
JOURNAL = re.compile(r'journal-[0-9]{16}-[0-9a-f]{16}\.bin')


def need(ok):
    if not ok:
        raise ValueError('incomplete or invalid DAY TO DAY backup')


def read(path, cap):
    need(not path.is_symlink() and path.is_file() and 0 < path.stat().st_size <= cap)
    with path.open('rb') as src:
        raw = src.read(cap+1)
    need(0 < len(raw) <= cap)
    return raw


def decode(key, rel, raw):
    need(raw[:4] == b'ZCD1' and len(raw)>32)
    return AESGCM(key).decrypt(raw[4:16], raw[32:]+raw[16:32], ('zhichi-days/1/'+rel).encode())


def export(source, restored):
    """Use only the newest generation. Never silently fall back or overwrite previous extracts."""
    key = read(restored/'day.key',32)
    need(len(key)==32)
    journals = sorted(p.name for p in source.iterdir() if JOURNAL.fullmatch(p.name))
    need(journals and not (source/'media').is_symlink())
    name = journals[-1]
    raw = decode(key, name, read(source/name,24*MiB+32))
    target = restored/'daily-export'
    need(not os.path.lexists(target))
    with tempfile.TemporaryDirectory(dir=restored) as tmp:
        sub = Path(tmp)/'day'
        sub.mkdir(mode=0o700)
        (sub/'media').mkdir(mode=0o700)
        db = sub/'journal.sqlite'
        with gzip.GzipFile(fileobj=io.BytesIO(raw),mode='rb') as z:
            data=z.read(40*MiB+1)
        need(len(data)<=40*MiB and data.startswith(b'SQLite format 3\0'))
        db.write_bytes(data)
        with closing(sqlite3.connect(db.as_uri()+'?mode=ro&immutable=1',uri=True)) as c:
            c.executescript('PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY;')
            need(c.execute('PRAGMA quick_check').fetchall()==[('ok',)] and not
                 c.execute('PRAGMA foreign_key_check').fetchall())
            summary = {name:c.execute('select count(*) from '+name).fetchone()[0]
                       for name in ['links','days','moment_posts','moment_comments','moment_media','voucher_awards']}
            summary['exported']=0
            for uid,n in c.execute('select id,size from moment_media where ready=1'):
                need(re.fullmatch('[0-9a-f]{32}',uid) and 0<n<=2*MiB)
                rel='media/'+uid+'.bin'
                obj=decode(key,rel,read(source/rel,n+32))
                need(len(obj)==n)
                with (sub/'media'/uid).open('xb') as f:
                    f.write(obj)
                summary['exported']+=1
        need(not os.path.lexists(target))
        sub.rename(target)
    return summary


if __name__=='__main__':
    try:
        os.umask(0o077)
        resource.setrlimit(resource.RLIMIT_CORE,(0,0))
        need(len(sys.argv)==3)
        print('offline DAY TO DAY verified',export(*[Path(p).resolve(strict=True) for p in sys.argv[1:]]))
    except Exception:
        sys.exit('Restore stopped. Check the original directory, file names, recovery material and output location.')
