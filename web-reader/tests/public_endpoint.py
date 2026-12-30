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
    data = response.read(256*1024)
    print(path, response.status, len(data))
    assert response.status == code and present in data
    if code == 401:
        assert 'no-store' in response.getheader('Cache-Control','')
    return data
check('/read/', 200, '智齿阅读'.encode())
check('/read/reader.js', 200, b'function home(')
check('/read/reader.css', 200, b'#gate')
check('/read/icon-180.png', 200, b'PNG')
manifest = json.loads(check('/read/manifest.webmanifest', 200))
assert manifest['display']=='standalone'
assert b'__READER_REVISION__' not in check('/read/sw.js',200)
check('/read/api/session', 401)
c.close()
