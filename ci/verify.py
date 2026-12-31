"""Check owner-triggered source and recipient before reading any build secrets."""
import base64, os, re, ssl, subprocess
from pathlib import Path

BASE = 'a12dae3b8e0d27c0cc6bbfce77223558563c6370'
ALLOWED = re.compile(r'(android/src/.+\.java|android/res/.+\.xml|android/AndroidManifest\.xml|tools/native-sand/.+\.(java|py|c|h)|web/.+\.(js|css|html)|tests/.+\.(java|py|mjs|js|c|json)|tools/bt-shell\.sh|tools/(bt|xt)/package\.py)')
# Reviewed tablet rotation hooks. All other TV runtime edits require a new review.
TV_PINS = {'tools/bt/CinemaApplication.java': '53fd2c5aefbbac5c875d38522515fa4b9a5703a5', 'tools/xt/XtRuntime.java': '79ed28d543c148b0312825b94453c35fbd446f61'}
# Reviewed Christmas sky, landscape and cover media plus the package manifest.
TREE_PINS = {
    # Reviewed New Year scene plates. Keep all original Christmas media pinned.
    "web/christmas/dawn.webp": "3c11a983ecb072faa33590421e10981b8451ab1e",
    "web/christmas/moon.webp": "a4f44821cc0aca81171c7de5100ed0a676ff83c0",
    "web/christmas/river.webp": "ecbfc4be5739aa54c499577f6beeb4f16666bfd9",
    "web/christmas/visitors.webp": "c41436c94cad63e23e0265f767e233ec46b0668a",
    # Original portrait atlas, identical to the signed ci.175 package.
    "web/portraits/friends.webp": "cc51aa8da47fd2156e4ec6b95caa01aa12ba98d5",
    # Reviewed recovery-only staging tools. Pin each file individually.
    "tools/sand.py": "5e5e1308c0ebc5a8a69c4e29b6f50f1decbd0606",
    "tools/app-build.mjs": "759222c58206deaecb80c97e72868afd6fb35e5a",
    "tools/service.py": "df4ee0ef75b3573f387c615b29b1b37849716682",
    "web/christmas/cover.jpg": "6c623ab4795d3253667c018ee2e1683eec0e98f1",
    "web/christmas/publicationjpg0907.jpg": "54430bf3e99066407962f23da70acc09ae6011f3",
    "web/christmas/publicationjpg1031.jpg": "f46a9f418413d6034653975170a03e1049987e9f",
    "web/christmas/publicationjpg1920.jpg": "f9834b3359dc6b82d6828472fa9cf19bd2d743de",
    "web/christmas/p0.webp": "5a61074928a11c189ae9809bc56dff5b07a777e3",
    "web/christmas/p1.webp": "d135f39b0fa773c39ee365005532e72dea549827",
    "web/christmas/p2.webp": "726fa51c06e6856f6fe64fa24dd0bbf147937ca4",
    "web/christmas/w0.webp": "e380adcf114e8c1e28b529dc957585e9e77eee0c",
    "web/christmas/w1.webp": "6289a199c98942dc7842e7bc4c22d0e820c34943",
    "web/christmas/w2.webp": "27a30db9f432bfc3e663a20825ee0faf6bcc7bdb"
}
def check(condition):
    if not condition:
        raise SystemExit('Source or recipient rejected')

def validate(recipient, request_id):
    check(bool(re.fullmatch('[0-9a-f]{32}',request_id)))
    check(450 < len(recipient) < 4096)
    der=base64.b64decode(recipient,validate=True)
    def cert(*args):
        return subprocess.check_output(['openssl','x509','-inform','DER',*args],input=der)
    check(cert('-outform','DER')==der)
    check(cert('-noout','-subject','-nameopt','RFC2253').strip()==('subject=CN=sand-'+request_id).encode())
    check(b'Public-Key: (3072 bit)' in cert('-noout','-text'))
    cert('-noout','-checkend','60')
    public=cert('-pubkey','-noout')
    subprocess.run(['openssl','rsa','-pubin','-noout'],input=public,check=True)
    return ssl.DER_cert_to_PEM_cert(der)

def source(sha,branch,request_id):
    check(branch=='sand/'+request_id and bool(re.fullmatch('[0-9a-f]{40}',sha)))
    root=Path('source')
    def git(*args):
        return subprocess.check_output(['git','-C',root,*args]).decode().strip()
    root.mkdir()
    git('init','-q')
    git('remote','add','origin','https://github.com/Morandi-official/Zhichi.git')
    git('fetch','--quiet','--no-tags','--filter=blob:none','origin','refs/heads/'+branch)
    check(git('rev-parse','FETCH_HEAD')==sha)
    git('merge-base','--is-ancestor',BASE,sha)
    check(not git('rev-list','--merges',BASE+'..'+sha))
    for line in git('diff','--raw','--no-abbrev','--no-renames',BASE,sha).splitlines():
        result=re.fullmatch(r':[0-7]{6} 100(?:644|755) [0-9a-f]{40} ([0-9a-f]{40}) [AM]\t([a-zA-Z0-9_./-]+)',line)
        check(result)
        path=result[2]
        check((ALLOWED.fullmatch(path) or TV_PINS.get(path)==result[1] or TREE_PINS.get(path)==result[1]) and not re.search(r'(^|/)\.|(^|/)(private|secrets|credentials|keystore)(/|\.)',path,re.I))
    git('sparse-checkout','set','--no-cone','/android/','/web/','/tools/','/tests/','/server/','/package.json')
    git('checkout','--quiet','--detach',sha)
    check(git('rev-parse','HEAD')==sha)

if __name__=='__main__':
    env=os.environ
    validate(env['RECIPIENT'],env['REQUEST_ID'])
    source(env['SOURCE_SHA'],env['SOURCE_BRANCH'],env['REQUEST_ID'])
    print('Verified source, request and one-time recipient')
