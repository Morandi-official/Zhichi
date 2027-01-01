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
# A failed legacy rule may get a new, tested native replacement. Only
# the selected rows are installed in MD3. The original index stays pinned.
keys = {rules[i-1]['bookSourceUrl'].lower().rstrip('/') for i in verified}
for row in extra:
    key = row['bookSourceUrl'].lower().rstrip('/')
    assert key not in keys
    keys.add(key)
assert len(payload) <= 1024*1024

# Upgrades append to the shipping catalogue. The native reader tracks claimed
# URLs forever, including sources users edited, disabled or removed.
rows = json.loads(payload)
prefix = json.dumps(rows[:48], ensure_ascii=False, separators=(',', ':')).encode()
assert sha256(prefix).hexdigest() == '651be86f571a8d2407824df7b45af083d9f11c4ca5529f83296556c70990f0b2'
previous = json.dumps(rows[:55], ensure_ascii=False, separators=(',', ':')).encode()
assert sha256(previous).hexdigest() == '45272adbff2451e72592a653aa33a9687af0e38ed3198fdaa11a496f395f612e'
assert len(rows) >= 86
assert sha256(json.dumps(rows[:73], ensure_ascii=False, separators=(',', ':')).encode()).hexdigest() == '88f35215ae850c575b7c5c5d282a109f097ae7dc9efcc8f6afc7bc2ba1485380'
assert all(len(row['samples']) >= 2 and all(len(test['characters']) >= 3
           and min(test['characters']) >= 105 for test in row['samples'])
           for row in listing['supplement'][34:])
novels = {row['bookSourceUrl']: row for row in rows[55:]}
jj = novels['https://m.jjwxc.net']
assert 'gbk' in jj['searchUrl'].lower() and 'whole=1' in jj['ruleBookInfo']['tocUrl']
assert ':not([class*=lock])' in jj['ruleToc']['chapterList']
assert 'https://book.qq.com' in novels and 'https://www.xxsy.net' in novels
assert all(len(row['samples']) >= 2 for row in listing['supplement'][16:])
assert all(row['enabled'] and row['customOrder'] == i for i, row in enumerate(rows))
assert len({row['bookSourceName'] for row in rows[48:]}) == len(rows)-48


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
rejected('source', dict(ruleContent={'content': 'p@text', 'webJs': 'untrusted()'}))
rejected('source', dict(ruleSearch={'name': 'a@text', 'bookUrl': 'a@href'}))
rejected('source', dict(searchUrl=extra[0]['bookSourceUrl']+'/search?q={{key}},{"headers":{"A":"B"}}'))
rejected('source', dict(searchUrl=extra[0]['bookSourceUrl']+'/search?q=static'))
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
