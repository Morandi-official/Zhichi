"""Build invariant for native sources. No network, device, credentials or book text."""
import json
from pathlib import Path
import runpy
import sys
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
pack = runpy.run_path(str(root / 'tools/bt/package.py'))
compile_seeds = pack['native_sources']
rules = json.loads((root / 'web/reader-catalog.js').read_text('utf-8')[15:])
verified = json.loads((root / 'web/reader-verified.js').read_text('utf-8')[15:])['passed']
catalog = json.dumps(rules, ensure_ascii=False, separators=(',', ':')).encode()
payload = compile_seeds(catalog)
assert 0 < len(verified) <= len(rules)
assert len(set(verified)) == len(verified)
assert json.loads(payload) == [
    dict(rules[num-1], enabled=True, customOrder=i) for i,num in enumerate(verified)
]
try:
    compile_seeds(catalog + b' ')
except (ValueError, AssertionError, SystemExit, RuntimeError):
    pass
else:
    raise AssertionError('Must not apply old test results to a changed catalog')

if len(sys.argv) > 1:
    with ZipFile(sys.argv[1]) as apk:
        assert apk.read('assets/reader/catalog.json') == catalog
        assert apk.namelist().count(pack['SEEDS_ENTRY']) == 1
        assert apk.read(pack['SEEDS_ENTRY']) == payload
        assert b'Lcn/twoplay/arcade/ReaderSeeds;' in apk.read('classes.dex')
print('PASS native source selection', len(verified), 'of', len(rules))
