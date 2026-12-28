"""Archive regular state plus transactionally consistent SQLite backups.
Read the source including its live WAL. Never checkpoint production, copy SHM
files or open the live database with immutable=1 (which would skip the WAL).
"""
import os,sqlite3,sys,tarfile,tempfile
from pathlib import Path
from contextlib import closing

def snapshot(root,out):
    dbs={'members.sqlite','saves.sqlite'}
    if (root/'saves.sqlite').exists()!=(root/'saves.key').exists():
        raise ValueError('incomplete cloud save backup')
    skip={'performance','sand-failures','day'}|{db+suffix for db in dbs for suffix in ('','-wal','-shm','-journal')}
    def keep(info):
        return None if info.name.removeprefix('./') in skip else info
    with tempfile.TemporaryDirectory(dir=out.parent) as t,tarfile.open(out,'x:gz',compresslevel=1) as archive:
        for name in sorted(dbs):
            src=root/name
            if not src.exists() and name!='members.sqlite':
                continue
            if src.resolve(strict=True)!=src or not src.is_file() or src.stat().st_nlink!=1:
                raise ValueError('unsafe db')
            if any(Path(str(src)+x).is_symlink() for x in ('-wal','-shm','-journal')):
                raise ValueError('unsafe sidecar')
            tmp=Path(t)/src.name
            with closing(sqlite3.connect(src.as_uri()+'?mode=ro',uri=True,timeout=6)) as db,closing(sqlite3.connect(tmp)) as copy:
                db.execute('BEGIN')
                db.execute('SELECT count(*) FROM sqlite_schema').fetchone()
                db.backup(copy,pages=128,sleep=.04)
                db.rollback()
                copy.execute('PRAGMA journal_mode=DELETE')
                if copy.execute('PRAGMA quick_check').fetchall()!=[('ok',)]:
                    raise ValueError('invalid snapshot')
                if name=='members.sqlite' and copy.execute('SELECT count(*) FROM accounts').fetchone()!=(2,):
                    raise ValueError('unexpected member count')
            info=archive.gettarinfo(str(src),'./'+name)
            info.size=tmp.stat().st_size
            info.mode=0o600
            with tmp.open('rb') as f:
                archive.addfile(info,f)
        archive.add(str(root),arcname='.',filter=keep)
    print('sqlite-snapshot-ok')

if __name__=='__main__':
    os.umask(0o077)
    snapshot(Path(sys.argv[1]).resolve(strict=True),Path.cwd()/'state.tgz')
