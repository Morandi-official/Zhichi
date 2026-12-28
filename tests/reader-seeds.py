"""Build invariant for native sources. No network, device, credentials or book text."""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import runpy
import sys
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
pack = runpy.run_path(str(root / 'tools/bt/package.py'))
compile_seeds = pack['native_sources']
rules = json.loads((root / 'web/reader-catalog.js').read_text('utf-8')[15:])
listing = json.loads((root / 'web/reader-verified.js').read_text('utf-8')[15:])
verified = listing['passed']
extra = [entry['source'] for entry in listing['supplement']]
catalog = json.dumps(rules, ensure_ascii=False, separators=(',', ':')).encode()
payload = compile_seeds(catalog)
assert 0 < len(verified) <= len(rules)
assert len(set(verified)) == len(verified)
expected = [rules[num-1] for num in verified] + extra
assert json.loads(payload) == [dict(rule, enabled=True, customOrder=i) for i,rule in enumerate(expected)]
keys = {r['bookSourceUrl'].lower().rstrip('/') for r in rules}
for row in extra:
    key = row['bookSourceUrl'].lower().rstrip('/')
    assert key not in keys
    keys.add(key)
assert len(payload) <= 1024*1024


def rejected(field, change, repin=True):
    copy = deepcopy(listing)
    entries = copy['supplement']
    entries[0][field].update(change)
    if repin:
        data = json.dumps(entries, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
        copy['supplementSha256'] = sha256(data).hexdigest()
    try:
        list(pack['reviewed_supplement'](copy))
    except ValueError:
        return
    raise AssertionError('Unreviewed or unsafe source accepted')


rejected('source', dict(bookSourceName='Changed'), False)
rejected('source', dict(bookSourceUrl='https://127.0.0.1', searchUrl='https://127.0.0.1/'))
rejected('source', dict(searchUrl='https://example.org/{{key}}'))
rejected('source', dict(ruleContent={'content': '@js:untrusted'}))
rejected('source', dict(enabledCookieJar=True))
rejected('source', dict(loginUrl='https://example.org/login'))
rejected('source', dict(searchUrl=extra[0]['bookSourceUrl']+'/search?q={{untrusted()}}'))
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
print('PASS native source selection', len(verified), 'of', len(rules), '+', len(extra), '=', len(expected))
