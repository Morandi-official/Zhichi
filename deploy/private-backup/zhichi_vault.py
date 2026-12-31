"""Private OpenList snapshots. No new password. The ZIP is as sensitive as the live state."""
import io
import json
import os
import re
import resource
import sqlite3
import stat
import subprocess
import sys
import tempfile
import time
import traceback
import zipfile
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import zhichi_release
import zhichi_state as state
from zhichi_store import ACCOUNTS, Store, STATE, MiB, digest, need

ROOT = Path('/var/lib/private/duo-arcade')
DAY = Path('/etc/duo-arcade/day-cloud.json')
CLOUD = Path('/etc/duo-arcade/cloud-backup.json')
DAYKEY = 'restore/day.key'
JSON = 'restore/manifest.json'
REGULAR = ('members.key','saves.key',DAYKEY)
NOW = lambda: time.time_ns()//1_000_000


def config(path):
    st=path.lstat()
    need(path.resolve(strict=True)==path and stat.S_ISREG(st.st_mode) and st.st_nlink==1
         and st.st_uid==0 and st.st_mode&0o077==0 and 0<st.st_size<4096, 'unsafe config')
    return json.loads(path.read_bytes())


def pack(files, daykey):
    need(len(daykey)==32)
    payload={**files, DAYKEY:daykey}
    doc={'format':1,'sha256':{k:digest(v) for k,v in payload.items()}}
    payload[JSON]=json.dumps(doc,sort_keys=True,separators=(',',':')).encode()
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as z:
        for name in sorted(payload):
            item=zipfile.ZipInfo(name)
            item.compress_type=zipfile.ZIP_DEFLATED
            item.external_attr=0o100600<<16
            z.writestr(item,payload[name],compresslevel=3)
    need(buf.tell()<=44*MiB)
    return buf.getvalue()


def unpack(name, raw, tmp):
    match=STATE.fullmatch(name)
    need(match and len(raw)<=44*MiB and digest(raw)==match[2], 'ZIP checksum')
    with zipfile.ZipFile(io.BytesIO(raw),'r') as z:
        entries=z.infolist()
        need(len(entries)<5000 and len(set(z.namelist()))==len(entries)
             and sum(i.file_size for i in entries)<=42*MiB)
        for i in entries:
            need(i.filename==i.orig_filename and i.compress_type==zipfile.ZIP_DEFLATED and
                 not i.is_dir() and stat.S_ISREG(i.external_attr>>16))
            if i.filename not in (DAYKEY,JSON):
                need(i.file_size<=state._limit(i.filename))
        data={i.filename:z.read(i) for i in entries}
    doc=json.loads(data.pop(JSON))
    need(doc=={'format':1,'sha256':{k:digest(v) for k,v in data.items()}},'entry checksum')
    key=data.pop(DAYKEY)
    need(len(key)==32)
    stats=state.validate(data,tmp)
    return data,key,stats


def revisions(files, tmp):
    with tempfile.TemporaryDirectory(dir=tmp) as scratch:
        def rows(db,sql):
            file=Path(scratch)/db
            file.write_bytes(files[db])
            with closing(sqlite3.connect(file.as_uri()+'?mode=ro&immutable=1',uri=True)) as c:
                c.execute('pragma trusted_schema=off')
                return c.execute(sql).fetchall()
        people=rows('members.sqlite','SELECT id,owner,device IS NOT NULL FROM accounts')
        saves=rows('saves.sqlite','SELECT user,max(rev) FROM versions GROUP BY user')
        return {(a,b):c for a,b,c in people},dict(saves)


def protects(previous, files, key, tmp):
    old,oldkey,_=previous
    need(oldkey==key and all(old[k]==files[k] for k in REGULAR[:2]),'recovery material changed')
    for k,v in old.items():
        if k.startswith('sand-used/'):
            need(files.get(k)==v,'missing receipt')
        elif re.fullmatch('[a-f0-9]{64}\\.json',k):
            need(k in files,'lost slot')
    people,saves=revisions(old,tmp)
    current,new=revisions(files,tmp)
    need(people.keys()==current.keys() and all(current[k]>=v for k,v in people.items()),'member regression')
    need(all(new.get(k,-1)>=v for k,v in saves.items()),'save regression')


def retained(names):
    # Newest twelve + first observed generation for each of thirty most recent
    # represented dates. No time-based expiry during a long idle period.
    names=sorted((n for n in names if STATE.fullmatch(n)),reverse=True)
    keep=set(names[:12])
    dates={}
    for n in names:
        day=(int(STATE.fullmatch(n)[1])+8*3600000)//86400000
        if day not in dates and len(dates)==30:
            break
        dates[day]=n
    return keep | set(dates.values())


def write_cache(dest,obj):
    temp=dest.with_suffix('.pending')
    temp.write_text(json.dumps(obj))
    os.replace(temp,dest)


def cached(path):
    try:
        return json.loads(path.read_bytes())
    except FileNotFoundError:
        return {}


def generations(store):
    return sorted((n for n in store.list() if STATE.fullmatch(n)),reverse=True)


def backup(root, tmp, key, connect, cache, force=False):
    files=state.export(root,tmp)
    raw=pack(files,key)
    sha=digest(raw)
    now=NOW()
    receipt=cached(cache)
    if not force and receipt.get('hash')==sha and 0<=now-receipt.get('time',0)<6*3600000:
        print('state unchanged')
        return
    store=connect()
    ids=generations(store)
    if ids:
        latest=ids[0]
        need(int(STATE.fullmatch(latest)[1])<=now+60000,'clock regression')
        old=store.get(latest)
        prior=unpack(latest,old,tmp)
        protects(prior,files,key,tmp)
        del prior
        if old==raw:
            write_cache(cache,dict(hash=sha,time=now))
            print('matching remote generation verified')
            return
        del old
        now=max(now,int(STATE.fullmatch(latest)[1])+1)
    else:
        need(not receipt,'remote generations missing')
    name='state-%016d-%s.zip'%(now,sha)
    store.put(name,raw)
    listed=generations(store)
    need(listed and listed[0]==name and set(ids)<=set(listed), 'refresh failed')
    # Validation uses the independently downloaded bytes, not the source files.
    back=store.get(name)
    result,restored,summary=unpack(name,back,tmp)
    need(restored==key and result==files and back==raw,'verification mismatch')
    write_cache(cache,dict(hash=sha,time=now))
    print('verified state',summary,flush=True)
    # Ignore foreign objects. Never delete the latest good generation.
    keep=retained(listed)
    for obsolete in [v for v in ids if v not in keep][:4]:
        store.retire(obsolete)


def materialize(target, name, raw, tmp):
    # Only write into a new private directory. Never extract a ZipInfo path.
    files,key,stats=unpack(name,raw,tmp)
    target.mkdir(mode=0o700,exist_ok=False)
    need(target.resolve()==target)
    root=target/'state'
    for folder in (root,root/'sand-used',root/'admin-release'):
        folder.mkdir(mode=0o700)
    for path,data in files.items():
        with (root/path).open('xb') as f:
            f.write(data)
    with (target/'day.key').open('xb') as f:
        f.write(key)
    need(state.export(root,tmp)==files and (target/'day.key').read_bytes()==key,'restore mismatch')
    return stats


def apk(root,connect,cache):
    doc=json.loads((root/'admin-release/current.json').read_bytes())
    now=NOW()
    saved=cached(cache)
    if saved.get('sha')==doc['sha256'] and 0<=now-saved.get('time',0)<86400000:
        return
    store=connect()
    names=store.list()
    if saved.get('sha')!=doc['sha256'] or not all(k in names for k,_ in zhichi_release._parts(doc['sha256'],doc['size'])):
        zhichi_release.mirror(root,store)
    need(json.loads((root/'admin-release/current.json').read_bytes())==doc)
    write_cache(cache,{'sha':doc['sha256'],'time':now})


def server(action):
    need(os.geteuid()==0 and action in ('sync','verify','apk','check-apk','force'))
    runtime=Path(os.environ['RUNTIME_DIRECTORY'])
    state._directory(runtime)
    need(subprocess.check_output(['stat','-f','-c','%T',str(runtime)]).strip()==b'tmpfs')
    cfg=config(CLOUD)
    if action=='apk':
        return apk(ROOT,lambda: Store(cfg,True),runtime/'release.ok')
    if action=='check-apk':
        return zhichi_release.verify(ROOT,Store(cfg,True))
    key=bytes.fromhex(config(DAY)['key'])
    with tempfile.TemporaryDirectory(dir=runtime) as temp:
        tmp=Path(temp)
        if action=='verify':
            peer=Store(cfg).view(ACCOUNTS)
            name=generations(peer)[0]
            stats=materialize(tmp/'restored',name,peer.get(name),tmp)
            need((tmp/'restored/day.key').read_bytes()==key)
            print('remote restoration verified',stats)
            return
        backup(ROOT,tmp,key,lambda:Store(cfg).view(ACCOUNTS),runtime/'verified.json',action=='force')


def main():
    os.umask(0o077)
    resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    if len(sys.argv) in (4,5) and sys.argv[1]=='restore':
        src=Path(sys.argv[2]).resolve(strict=True)
        dest=Path(sys.argv[3]).absolute()
        need(STATE.fullmatch(src.name) and src.is_file() and src.stat().st_size<=44*MiB)
        with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
            stats=materialize(dest,src.name,src.read_bytes(),Path(tmp))
        print('restored snapshot',stats)
        if len(sys.argv)==5:
            release=Path(sys.argv[4]).resolve(strict=True)
            zhichi_release.restore(dest/'state',lambda n:(release/n).read_bytes())
    else:
        need(len(sys.argv)==2)
        server(sys.argv[1])


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        # Never send bodies, identity, tokens, object paths or upload URLs to journald.
        print('vault failed',type(exc).__name__,[f.lineno for f in traceback.extract_tb(exc.__traceback__)])
        sys.exit(1)
