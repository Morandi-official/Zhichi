"""Offline root provisioning only. Issue two persistent, unrelated bookcase codes.
Keep the complete card private. Only the bound user may view their own code.
"""
import hashlib, hmac, json, os, re, secrets, sys, time
from pathlib import Path
sys.path.insert(0,'/opt/zhichi-vault')
import zhichi_store as vault

folder = Path('/etc/zhichi-reader')
public = folder/'access.json'
pending = folder/'card.pending'
name = vault.CARD
def check(ok):
    if not ok:
        raise ValueError('private enrollment guard')

def read_card(remote):
    # Also work during a pre-migration restore. Never silently choose between
    # two different cards and never print or pass either code to a subprocess.
    listing = remote.entries()
    copies = []
    if vault.CODES[1:] in listing:
        check(listing[vault.CODES[1:]]['is_dir'] is True)
        target = remote.view(vault.CODES)
        if name in target.list():
            copies.append(target.read_object(name, 2000))
    if name in listing:
        copies.append(remote.read_object(name, 2000))
    check(copies and all(hmac.compare_digest(value, copies[0]) for value in copies))
    return copies[0]

def main():
    os.umask(0o077)
    check(os.getuid()==0 and folder.stat().st_mode & 0o077==0 and not folder.is_symlink())
    master = bytes.fromhex(json.loads(Path('/etc/duo-arcade/day-cloud.json').read_bytes())['key'])
    check(len(master)==32)
    conf = json.loads(Path('/etc/duo-arcade/cloud-backup.json').read_text())
    check(conf['base'].startswith('/quark2/'))
    drive = vault.Store(conf)
    cards = drive.ensure(vault.CODES)
    if name not in drive.list() and name not in cards.list():
        check(not public.exists())
        if not pending.exists():
            alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
            def new():
                return '-'.join(''.join(secrets.choice(alphabet) for _ in range(4)) for j in range(4))
            with pending.open('xb') as f:
                f.write(('智齿阅读 · 私人书架\n\n读者一  '+new()+'\n读者二  '+new()+
                    '\n\n两人请各用一行，同一人换设备也用原来那一行。\n此码可以直接登录，请勿公开分享。只用于网页版，不是智齿换机码。\n').encode('utf-8-sig'))
                f.flush()
                os.fsync(f.fileno())
        try:
            cards.api('fs/put',pending.read_bytes(),name)
        except Exception:
            pass
    for delay in (0,2,5,8):
        time.sleep(delay)
        try:
            raw = read_card(drive)
            break
        except Exception:
            continue
    else:
        raise ValueError('drive readback failed')
    if pending.exists():
        check(hmac.compare_digest(pending.read_bytes(), raw))
    keys=re.findall(r'^读者[一二]  ([A-Z2-9]{4}(?:-[A-Z2-9]{4}){3})$',raw.decode('utf-8-sig'),re.M)
    check(len(keys)==2 and keys[0]!=keys[1])
    auth=dict(users=[hashlib.sha256(x.replace('-','').encode()).hexdigest() for x in keys],
              links=hmac.digest(master,b'zhichi-browser-link-v1','sha256').hex())
    if public.exists():
        check(auth==json.loads(public.read_bytes()))
    else:
        with public.open('xb') as f:
            f.write(json.dumps(auth).encode())
            f.flush()
            os.fsync(f.fileno())
    if pending.exists():
        pending.unlink()
    print('pair enrollment verified, no codes printed')
if __name__=='__main__':
    try:
        main()
    except Exception as e:
        sys.exit('Reader enrollment failed: '+type(e).__name__)
