"""One-time, on-host binding. Operator must independently confirm the seed order.
Reads no live profile fields and never prints codes or identifiers.
"""
import hashlib, hmac, json, os, re, resource, sqlite3, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import enroll

def need(ok):
    if not ok:
        raise RuntimeError('check enrollment and account order')

def bind(order):
    need(os.geteuid()==0 and order in ('12','21'))
    resource.setrlimit(resource.RLIMIT_CORE, (0,0))
    os.umask(0o077)
    state=Path('/var/lib/duo-arcade')
    seed=json.loads((state/'members-seed.json').read_bytes())
    need(len(seed)==2)
    owners=[seed[int(n)-1]['owner'] for n in order]
    need(len(set(owners))==2 and all(re.fullmatch('[0-9a-f]{64}',s) for s in owners))
    db=sqlite3.connect('file:'+str(state/'members.sqlite')+'?mode=ro',uri=True)
    try:
        need(set(owners)=={r[0] for r in db.execute('SELECT owner FROM accounts')})
    finally:
        db.close()
    base=Path('/etc/duo-arcade')
    users=json.loads(enroll.public.read_bytes())['users']
    cfg=json.loads((base/'cloud-backup.json').read_bytes())
    need(cfg['base']=='/quark2/智齿数据备份')
    raw=enroll.read_card(enroll.vault.Store(cfg))
    codes=re.findall(r'^读者([一二])  ([A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){3})\r?$',
                     raw.decode('utf-8-sig'),re.M)
    need([k for k,_ in codes]==['一','二'] and len(users)==2 and users[0]!=users[1])
    rows=[]
    for (_,code),user,owner in zip(codes,users,owners):
        need(hmac.compare_digest(hashlib.sha256(code.replace('-','').encode()).hexdigest(),user))
        rows.append(dict(owner=owner,code=code))
    folder=base/'reading'
    folder.mkdir(mode=0o700,exist_ok=True)
    need(not folder.is_symlink() and folder.stat().st_uid==0 and folder.stat().st_mode&0o077==0)
    file=folder/'reader-codes.json'
    if not file.exists():
        with tempfile.NamedTemporaryFile(dir=folder,mode='w') as tmp:
            json.dump(rows,tmp)
            tmp.flush()
            os.fsync(tmp.fileno())
            os.link(tmp.name,file)
    need(not file.is_symlink() and file.stat().st_uid==0 and file.stat().st_mode&0o077==0)
    need(json.loads(file.read_bytes())==rows)
    print('verified two immutable owners and both existing reader slots')

if __name__=='__main__':
    try:
        need(len(sys.argv)==2)
        bind(sys.argv[1])
    except Exception:
        raise SystemExit('reader provisioning stopped. Review accounts, permissions and card integrity.')
