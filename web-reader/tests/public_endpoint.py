"""Read-only deployment test. No credentials or custom CA trust."""
from pathlib import Path
import http.client
import ipaddress
import json
import re
import ssl
import time

conf = Path(__file__).resolve().parents[2] / 'server/main.mjs'
ip = re.search(r"adminOrigin:release\?'https://([0-9.]+)'", conf.read_text()).group(1)
assert ipaddress.IPv4Address(ip).is_global
ctx = ssl.create_default_context()
ctx.minimum_version = ssl.TLSVersion.TLSv1_2
c = http.client.HTTPSConnection(ip, 8443, timeout=18, context=ctx)
c.connect()
cert = c.sock.getpeercert()
left = ssl.cert_time_to_seconds(cert['notAfter']) - time.time()
assert left > 3600, 'certificate expires very soon'
assert ('IP Address', ip) in cert['subjectAltName']
print('TLS verified, remaining hours', int(left/3600))
def check(path, code, present=b''):
    c.request('GET', path)
    response = c.getresponse()
    data = response.read(1024*1024)
    print(path, response.status, len(data))
    assert response.status == code and present in data
    if code == 401:
        assert 'no-store' in response.getheader('Cache-Control','')
    return data
html = check('/read/', 200, b'id="app"').decode()
assert '<title>阅读</title>' in html and 'apple-mobile-web-app-capable' in html
assert 'viewport-fit=cover' in html
assets = set(re.findall(r'\./(assets/[a-zA-Z0-9_.-]+\.(?:js|css))"', html))
assert any(a.endswith('.js') for a in assets) and any(a.endswith('.css') for a in assets)
scripts = []
for asset in sorted(assets):
    content = check('/read/'+asset, 200)
    assert len(content)>20
    if asset.endswith('.js'):
        scripts.append(content)
assert any(b'requestFullscreen' in script and b'webkitRequestFullscreen' in script for script in scripts)
check('/read/favicon.ico', 200)
check('/read/icon-180.png', 200, b'PNG')
manifest = json.loads(check('/read/manifest.webmanifest', 200))
assert manifest['display']=='standalone'
assert b'__READER_REVISION__' not in check('/read/sw.js',200)
check('/read/api/session', 401)
c.close()
