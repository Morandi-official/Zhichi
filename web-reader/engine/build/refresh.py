"""Extract the already-reviewed catalogue unchanged from a trusted test build."""
from pathlib import Path
import argparse
from hashlib import sha256
from zipfile import ZipFile
import json

ap=argparse.ArgumentParser()
ap.add_argument('apk',type=Path)
ap.add_argument('--digest',required=True,help='Expected SHA-256 of reader/sources.json from the source audit')
options=ap.parse_args()
with ZipFile(options.apk)as z:
    name='reader/sources.json'
    if z.namelist().count(name)!=1 or z.getinfo(name).file_size>1024*1024:
        raise SystemExit('Missing or invalid native source list')
    data=z.read(name)
digest=sha256(data).hexdigest()
if digest!=options.digest:
    raise SystemExit('Source audit digest does not match')
dest=Path(__file__).resolve().parents[1]/'sources.json'
old,new=json.loads(dest.read_bytes()),json.loads(data)
if old!=new[:len(old)]:
    raise SystemExit('Previous source IDs would change. Review migrations separately.')
dest.write_bytes(data)
print('Native source count',len(new),'digest',digest)
