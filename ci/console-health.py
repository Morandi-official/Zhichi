"""Check the public console from a clean runner. No user or admin credentials."""
import hashlib
import http.client
import ipaddress
import json
import os
import ssl

host = str(ipaddress.IPv4Address(os.environ['DUO_IP']))
if not ipaddress.ip_address(host).is_global:
    raise SystemExit('Use the public IPv4 address from the client.')
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
ctx.minimum_version = ssl.TLSVersion.TLSv1_2
ctx.load_verify_locations(os.environ['APP_CERT'])
expected = '9a6ca59288a39dcf65382792c69df4b997f26339e397a3834cbebfec362ecd3d'
with open(os.environ['APP_CERT'], 'rb') as f:
    if hashlib.sha256(f.read()).hexdigest() != expected:
        raise SystemExit('Unexpected CA')

def check(subpath, status, method='GET', cross_site=False):
    client = http.client.HTTPSConnection(host, timeout=9, context=ctx)
    try:
        origin = 'https://example.invalid' if cross_site else 'https://' + host
        client.request(method, '/admin/' + subpath,
                       body=b'{}' if method == 'POST' else None,
                       headers={'Origin':origin,'X-Zhichi-Admin':'1','Content-Type':'application/json'})
        reply = client.getresponse()
        if (reply.status != status or reply.getheader('Cache-Control') != 'no-store' or
            reply.getheader('X-Frame-Options') != 'DENY' or
            "frame-ancestors 'none'" not in reply.getheader('Content-Security-Policy','')):
            raise SystemExit('Unexpected response for console route')
        content = reply.read(262145)
        if status == 200 and not 512 < len(content) < 262145:
            raise SystemExit('Unexpected asset size')
        if status != 200 and json.loads(content).get('ok') is not False:
            raise SystemExit('Missing denial')
        return content
    finally:
        client.close()

page=check('',200).decode('utf8')
for name in ('console.css','console.js'):
    if '/admin/'+name not in page:
        raise SystemExit('Missing asset')
    check(name,200)
for op in ('status','download','report','logout','issue','closeRoom'):
    check('api/'+op,401,'POST')
check('file/invalid',401)
check('api/login',403,'POST',True)
print('PASS public admin TLS, assets, six locked routes, signed download gate and cross-origin defense')
