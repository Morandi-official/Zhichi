"""Private APK delivery. Call only after the controller verifies the signer.

The controller owns its private work directory. The server already has the
OpenList relay and the base APK. A GitHub draft holds only an encrypted delta.
No private keys, signed download links or service credentials go into state.
"""
import base64
from bisect import bisect_right
import fcntl
import hashlib
import json
import mmap
import os
from pathlib import Path
import re
import secrets
import struct
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from zipfile import ZipFile

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

REPO = "Morandi-official/Zhichi"
DRAFT = "Temporary encrypted device transfer"
REGION = "cn-shanghai"
BASE_HASH = "39231b4384ef72251e3f19c3a35c1df16b4b69def018849cd149810fb3fd87b6"
BASE_NAME = "ZhiChi-Test-1.8.4-ci.98-39231b43.apk"
NAME = r"ZhiChi-(?:Test-[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}-ci\.|1\.9\.0-)[0-9]{2,4}-[a-f0-9]{8}\.apk"
PAIR = struct.Struct(">II")
CHUNK = 98000


class DeliveryError(RuntimeError):
    """Only static, non-sensitive messages are exposed to the controller."""


def check(ok, message):
    if not ok:
        raise DeliveryError(message)


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def offset(stream, entry):
    stream.seek(entry.header_offset)
    header = stream.read(30)
    check(header[:4] == b"PK\x03\x04", "Bad APK entry")
    return entry.header_offset + 30 + sum(struct.unpack_from("<HH", header, 26))


def delta(apk, basis, digest):
    # Re-anchor at each ZIP member, even across large artwork insertions.
    # Store unchanged blocks as (offset, length) with 0 reserved for literals.
    block = 8192
    out = bytearray()
    with (basis.open("rb") as src, apk.open("rb") as inp,
          ZipFile(basis) as old, ZipFile(apk) as new,
          mmap.mmap(src.fileno(), 0, access=mmap.ACCESS_READ) as base):
        anchors, shifts = [0], [0]
        for info in sorted(new.infolist(), key=lambda x: x.header_offset):
            if info.compress_size < 4096:
                continue
            start = offset(inp, info)
            prior = old.NameToInfo.get(info.filename)
            anchors.append(start)
            shifts.append(None if prior is None else offset(src, prior) - start)
        inp.seek(0)
        pos = shift = index = 0
        while raw := inp.read(block):
            i = bisect_right(anchors, pos) - 1
            if i != index:
                index, shift = i, shifts[i]
            at = shift + pos if shift is not None else 0
            if at > 0 and base[at:at+len(raw)] != raw:
                at = base.find(raw, max(1, at-block*96), at+block*98)
                if at > 0:
                    shift = at - pos
            out.extend(PAIR.pack(max(0, at), len(raw)))
            if at <= 0:
                out.extend(raw)
            pos += len(raw)

        # Reconstruct and check before any bytes are sent.
        h = hashlib.sha256()
        cursor = 0
        while cursor < len(out):
            at, count = PAIR.unpack_from(out, cursor)
            cursor += PAIR.size
            h.update(base[at:at+count] if at else out[cursor:cursor+count])
            if not at:
                cursor += count
        check(cursor == len(out) and h.hexdigest() == digest, "Bad APK delta")
    return bytes(out)


def gh(*args):
    env = {k: os.environ[k] for k in ("HOME", "PATH", "LANG", "SSL_CERT_FILE",
           "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy") if k in os.environ}
    env.update(GH_TOKEN=os.environ["ZHICHI_BUILD_TOKEN"], GH_PROMPT_DISABLED="1", GH_HOST="github.com")
    try:
        return subprocess.check_output(["gh", *args], env=env, stderr=subprocess.DEVNULL, timeout=240)
    except (OSError, subprocess.SubprocessError):
        raise DeliveryError("GitHub operation failed") from None


def api(path, *args):
    return json.loads(gh("api", f"repos/{REPO}/{path}", *args) or b"null")


class NoFollow(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def address(asset):
    # Send only an expiring URL for ciphertext, never a bearer token.
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}/releases/assets/{asset}",
        headers={"Accept": "application/octet-stream",
                 "Authorization": "Bearer " + os.environ["ZHICHI_BUILD_TOKEN"]})
    url = None
    try:
        with urllib.request.build_opener(NoFollow).open(req, timeout=30):
            pass
    except urllib.error.HTTPError as error:
        if error.code == 302:
            url = error.headers["location"]
    check(url and url.startswith("https://release-assets.githubusercontent.com/") and len(url) < 2350,
          "Temporary URL unavailable")
    return url


def decode(text):
    compact = "".join(text.split())
    if len(compact) >= 4 and len(compact) % 4 == 0:
        try:
            decoded = base64.b64decode(compact, validate=True).decode()
            if all(ord(x) >= 32 or x in "\r\n\t" for x in decoded):
                return decoded.strip()
        except ValueError:
            pass
    return text.strip()


def send(label, script, timeout=100):
    from alibabacloud_swas_open20200601 import models
    from alibabacloud_swas_open20200601.client import Client
    from alibabacloud_tea_openapi.utils_models import Config
    from darabonba.runtime import RuntimeOptions

    target = os.environ["ZHICHI_INSTANCE_ID"]
    check(re.fullmatch("[0-9a-f]{32}", target), "Bad server ID")
    script = "#!/bin/bash\nset -euo pipefail\numask 077\nunset PYTHONOPTIMIZE\n" + script
    check(len(script.encode()) < 4050, "Transfer command too long")
    client = Client(Config(access_key_id=os.environ["ALIYUN_SWAS_ACCESS_KEY_ID"].strip(),
        access_key_secret=os.environ["ALIYUN_SWAS_ACCESS_KEY_SECRET"].strip(),
        region_id=REGION, endpoint="swas.cn-shanghai.aliyuncs.com",
        protocol="HTTPS", disable_sdk_user_agent_insights=True))
    runtime = RuntimeOptions(ca=os.getenv("REQUESTS_CA_BUNDLE") or os.getenv("SSL_CERT_FILE"),
        autoretry=False, max_attempts=1, connect_timeout=12000, read_timeout=30000)
    req = models.RunCommandRequest(region_id=REGION, instance_id=target, type="RunShellScript",
        name="Zhichi-" + label, working_dir="/tmp", working_user="root", timeout=timeout,
        enable_parameter=False, command_content=script)
    invocation = client.run_command_with_options(req, runtime).body.invoke_id
    check(invocation, "Missing server receipt")
    query = models.DescribeInvocationResultRequest(region_id=REGION, instance_id=target, invoke_id=invocation)
    until = time.monotonic() + timeout + 70
    failures = 0
    while time.monotonic() < until:
        time.sleep(2)
        try:
            result = client.describe_invocation_result_with_options(query, runtime).body.invocation_result
        except Exception:
            failures += 1
            if failures > 3:
                raise
            time.sleep(2**failures)
            continue
        if not result or result.invocation_status in ("Pending", "Running", "Stopping"):
            continue
        check(result.instance_id == target and result.invoke_id == invocation, "Server receipt mismatch")
        check(result.invocation_status == "Success" and result.exit_code == 0, "Server failed " + label)
        return decode(result.output or "")
    raise DeliveryError("Server operation timed out")


def retry(operation, expected, failure):
    # Only reads, scoped cleanup and idempotent chunk fetches may repeat.
    for delay in [0, 3, 8]:
        time.sleep(delay)
        try:
            result = operation()
            if result in expected:
                return result
        except Exception:
            continue
    raise DeliveryError(failure)


ROOT = """cd /opt/openlist-relay
python3 -I - <<'FIND_PATH'
import sys,hashlib,os,shutil
sys.path.insert(0,'.')
import relay
from pathlib import Path
s=relay.load(Path('relay.json'))
c=next(x for x in s['stores'] if x['id']=='local')
base=relay.where_openlist(5244)[0]
assert c['path'].startswith('/本机中转-') and Path(c['root']).name=='relay-objects-'+c['tag']
folder=base/Path(c['root']).name
assert folder.is_dir() and not folder.is_symlink()
folder=folder/'游戏安装包'
assert folder.is_dir() and not folder.is_symlink()
"""


def prefix(stage, filename, source, prior):
    return ROOT + f"""src=folder/'{source}'
dst=folder/'{filename}'
assert src.is_file() and not src.is_symlink() and not dst.is_symlink()
assert not dst.exists()
assert folder.stat().st_dev==Path('/opt/duo-arcade').stat().st_dev and shutil.disk_usage(folder).free>1200000000
with src.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()=='{prior}'
stage=Path('{stage}')
"""


def receive(stage, url, length, first, last):
    return f"""cd {stage}
python3 -I - <<'FETCH'
import urllib.request as u,concurrent.futures as cf,time
from pathlib import Path
url={url!r}
size={length}
def part(i):
 a=i*{CHUNK};b=min(a+{CHUNK},size)-1
 p=Path('block-%04d'%i)
 if p.is_file() and p.stat().st_size==b-a+1:return 1
 for attempt in range(5):
  try:
   with u.urlopen(u.Request(url,headers=dict(Range='bytes=%d-%d'%(a,b))),timeout=12) as r:
    assert r.status==206
    out=r.read(b-a+2)
    assert len(out)==b-a+1
    with p.open('xb') as f:f.write(out)
    return 1
  except Exception:time.sleep(1)
 return 0
with cf.ThreadPoolExecutor(max_workers=11) as pool:
 print(sum(pool.map(part,range({first},{last}))))
FETCH"""


def reconstruct(prefix, digest, size, cipher, n):
    return prefix+f"""from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import io,struct
assert stage.is_dir() and not stage.is_symlink() and stage.stat().st_uid==0
blob=b''.join((stage/('block-%04d'%i)).read_bytes() for i in range({n}))
assert hashlib.sha256(blob).hexdigest()=='{cipher}'
key=serialization.load_pem_private_key((stage/'unlock.pem').read_bytes(),None)
s=key.decrypt(blob[:384],padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None))
d=io.BytesIO(AESGCM(s).decrypt(blob[384:396],blob[396:],b'{digest}'))
a=stage/'final.apk'
with src.open('rb') as old,a.open('xb') as f:
 while h:=d.read(8):
  at,n=struct.unpack('>II',h)
  assert n and f.tell()+n<={size}
  if at:old.seek(at)
  inp=old if at else d
  while n:
   b=inp.read(min(n,1048576));assert b
   f.write(b);n-=len(b)
 assert f.tell()=={size}
 os.fchmod(f.fileno(),0o600);os.fchown(f.fileno(),folder.stat().st_uid,folder.stat().st_gid)
 f.flush();os.fsync(f.fileno())
with a.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()=='{digest}'
os.link(a,dst)
print('Verified',dst.name)
FIND_PATH"""


def removal(temp):
    return f"""python3 -I - <<'CLEAN'
from pathlib import Path
import re
p=Path('{temp}')
assert not p.is_symlink()
if p.exists():
 assert p.is_dir() and p.stat().st_uid==0 and p.stat().st_mode&511==448
 files=list(p.iterdir())
 assert all(f.is_file() and not f.is_symlink() and (f.name in ('final.apk','unlock.pem') or re.fullmatch('block-[0-9]{{4}}',f.name)) for f in files)
 for f in files:f.unlink()
 p.rmdir()
print('stage-gone')
CLEAN"""


def verify(filename, size, digest):
    cmd = ROOT + f"""import http.client
from urllib.parse import quote,urlencode
ol,_=relay.scoped(c)
entry=next(v for v in ol.listing('/') if v['name']=='游戏安装包')
assert entry['is_dir'] and relay.expiry(c,entry)==None
file=next(v for v in ol.listing('/游戏安装包') if v['name']=='{filename}')
assert file['size']=={size} and not file['is_dir']
uri='/p'+quote(c['path']+'/游戏安装包/'+file['name'],safe='/')+'?'+urlencode({{'force':'1','d':'1','sign':file['sign']}})
conn=http.client.HTTPConnection('127.0.0.1',5244,timeout=65)
conn.request('GET',uri,headers={{'Authorization':ol.token}})
r=conn.getresponse()
assert r.status==200 and int(r.getheader('Content-Length','{size}'))=={size}
sha=hashlib.sha256()
while q:=r.read(1048576):sha.update(q)
assert sha.hexdigest()=='{digest}'
conn.close()
print('download-verified')
FIND_PATH"""
    retry(lambda: send("package-verify", cmd, 125), {"download-verified"},
          "OpenList download verification pending. Resume with the same work directory.")


def exists(filename, size, digest):
    cmd = ROOT + f"""dst=folder/'{filename}'
assert not dst.is_symlink()
if not dst.exists():
 print('absent')
else:
 assert dst.is_file() and dst.stat().st_size=={size}
 with dst.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()=='{digest}'
 print('present')
FIND_PATH"""
    return retry(lambda: send("test-presence", cmd), {"present", "absent"},
                 "Check server access and existing APK before retrying") == "present"


def save(path, record):
    with tempfile.NamedTemporaryFile(dir=path.parent, mode="w", delete=False) as f:
        json.dump(record, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)


def draft_ok(draft, state):
    assets = draft["assets"]
    check(draft["draft"] and draft["prerelease"] and draft["name"] == DRAFT and
          draft["tag_name"] == state["tag"] and draft["author"]["login"] == REPO.split("/")[0] and
          state.get("id", draft["id"]) == draft["id"] and len(assets) <= 1 and
          all(a["name"] == "delta.gcm" and a["digest"] == "sha256:" + state["cipher"]
              for a in assets), "Unexpected transfer draft. Cleanup stopped.")


def cleanup(path, digest, server):
    check(not path.is_symlink(), "Unsafe journal path")
    if not path.exists():
        return
    state = json.loads(path.read_bytes())
    check(state["sha"] == digest and state["server"] == server and
          re.fullmatch("/opt/duo-arcade/tmp-media-[a-f0-9]{14}", state["stage"]) and
          re.fullmatch("private-transfer-[a-f0-9]{12}", state["tag"]), "Unexpected journal")
    pending = []
    if state.get("host"):
        try:
            retry(lambda: send("clean-test-stage", removal(state["stage"])), {"stage-gone"},
                  "Unable to clean remote staging")
            state["host"] = False
            save(path, state)
        except Exception:
            pending.append("remote staging")
    if state.get("cipher"):
        try:
            # Resolve even if the create request timed out before its response.
            drafts = [d for d in api("releases?per_page=100") if d["tag_name"] == state["tag"]]
            check(len(drafts) <= 1, "Ambiguous transfer draft")
            if drafts:
                draft_ok(drafts[0], state)
                api("releases/" + str(drafts[0]["id"]), "-X", "DELETE")
            state.pop("cipher")
            save(path, state)
        except Exception:
            pending.append("encrypted draft")
    check(not pending, "Resume cleanup with the same directory: " + ", ".join(pending))
    path.unlink()


def seal(plaintext, public_pem, digest):
    key = serialization.load_pem_public_key(public_pem.encode())
    check(key.key_size == 3072, "Unexpected transfer key")
    secret, nonce = secrets.token_bytes(32), secrets.token_bytes(12)
    wrapped = key.encrypt(secret, padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),
                                              algorithm=hashes.SHA256(), label=None))
    return wrapped + nonce + AESGCM(secret).encrypt(nonce, plaintext, digest.encode())


def upload(blob, state, journal):
    state["cipher"] = sha(blob)
    save(journal, state)
    tag = state["tag"]
    draft = api("releases", "-X", "POST", "-f", "tag_name=" + tag,
                "-F", "draft=true", "-F", "prerelease=true", "-f", "name=" + DRAFT)
    draft_ok(draft, state)
    state["id"] = draft["id"]
    save(journal, state)
    gh("release", "upload", tag, str(blob), "--repo", REPO)
    draft = api("releases/" + str(state["id"]))
    draft_ok(draft, state)
    check(len(draft["assets"]) == 1, "Missing encrypted delta")
    return draft["assets"][0]["id"]


def transfer(data, source, prior, filename, size, digest, server, journal):
    stage = "/opt/duo-arcade/tmp-media-" + secrets.token_hex(7)
    state = dict(stage=stage, server=server, sha=digest, host=True,
                 tag="private-transfer-" + secrets.token_hex(6))
    save(journal, state)
    start = prefix(stage, filename, source, prior)
    try:
        public = send("verify-test-stage", start + f"""stage.mkdir(mode=0o700)
FIND_PATH
cd {stage}
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out unlock.pem 2>/dev/null
openssl pkey -in unlock.pem -pubout
""")
        with tempfile.TemporaryDirectory(dir=journal.parent) as tmp:
            blob = Path(tmp) / "delta.gcm"
            blob.write_bytes(seal(data, public, digest))
            length = blob.stat().st_size
            asset = upload(blob, state, journal)
        count = (length + CHUNK - 1) // CHUNK
        print("Encrypted delivery", length, "bytes", flush=True)
        for first in range(0, count, 64):
            end = min(first + 64, count)
            def batch():
                cmd = receive(stage, address(asset), length, first, end)
                return send("receive-test-delta", cmd, 285)
            retry(batch, {str(end-first)}, "Delta transfer incomplete")
        # Never replay the placement command. os.link fails on collision.
        status = send("place-test-build", reconstruct(start, digest, size, state["cipher"], count), 110)
        check(status == "Verified " + filename, "Remote placement unconfirmed")
    finally:
        cleanup(journal, digest, server)


def deliver(apk: Path, basis: Path, work: Path, filename: str):
    """Validate and deliver to the owner's existing OpenList 游戏安装包 folder.

    Retry with identical arguments. A previously placed APK is only re-verified.
    The caller checks APK metadata, certificate and build attestation first.
    """
    try:
        check(all(os.getenv(k, "").strip() for k in ("ALIYUN_SWAS_ACCESS_KEY_ID",
              "ALIYUN_SWAS_ACCESS_KEY_SECRET", "ZHICHI_BUILD_TOKEN", "ZHICHI_INSTANCE_ID")),
              "Missing private delivery bindings")
        check(os.getenv("DEBUG", "").lower() != "sdk", "Disable SDK debug logging")
        check(re.fullmatch(NAME, filename, re.ASCII), "Bad APK filename")
        check(apk.is_file() and not apk.is_symlink(), "Missing APK")
        digest, size = sha(apk), apk.stat().st_size
        check(filename.endswith("-" + digest[:8] + ".apk") and 0 < size < 536870912,
              "APK identity mismatch")
        server = hashlib.sha256(os.environ["ZHICHI_INSTANCE_ID"].encode()).hexdigest()
        work.mkdir(parents=True, mode=0o700, exist_ok=True)
        check(not work.is_symlink() and work.stat().st_uid == os.getuid() and
              not work.stat().st_mode & 0o077, "Use a private delivery directory")
        journal = work / "transfer.json"
        # Serialize competing invocations without exposing a lock file.
        fd = os.open(work, os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            cleanup(journal, digest, server)
            if not exists(filename, size, digest):
                check(basis.is_file() and not basis.is_symlink(), "Missing APK basis")
                prior = sha(basis)
                source = BASE_NAME if prior == BASE_HASH else basis.name
                check(re.fullmatch(NAME, source, re.ASCII) and
                      source.endswith("-" + prior[:8] + ".apk") and source != filename,
                      "Use ci.98 or a previously verified APK with its exact OpenList name")
                data = delta(apk, basis, digest)
                transfer(data, source, prior, filename, size, digest, server, journal)
            verify(filename, size, digest)
            print("OpenList download verified", filename, size, digest, flush=True)
        finally:
            os.close(fd)
    except DeliveryError:
        raise
    except Exception as err:
        raise DeliveryError("Delivery interrupted (" + type(err).__name__ +
                            "). Resume with the same directory.") from None
