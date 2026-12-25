"""Check owner-triggered source and recipient before reading any build secrets."""
import base64, os, re, ssl, subprocess
from pathlib import Path

BASE = 'a12dae3b8e0d27c0cc6bbfce77223558563c6370'
ALLOWED = re.compile(r'(android/src/.+\.java|android/res/.+\.xml|android/AndroidManifest\.xml|tools/native-sand/.+\.(java|py|c|h)|web/.+\.(js|css|html)|tests/.+\.(java|py|mjs|js|c|json)|tools/bt-shell\.sh|tools/(bt|xt)/package\.py)')
# Reviewed tablet rotation hooks. All other TV runtime edits require a new review.
TV_PINS = {'tools/bt/CinemaApplication.java': '53fd2c5aefbbac5c875d38522515fa4b9a5703a5', 'tools/xt/XtRuntime.java': '17d77ed37266c40e165b28d3d1b6f3ce3eb42aaf'}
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
        check((ALLOWED.fullmatch(path) or TV_PINS.get(path)==result[1]) and not re.search(r'(^|/)\.|(^|/)(private|secrets|credentials|keystore)(/|\.)',path,re.I))
    git('sparse-checkout','set','--no-cone','/android/','/web/','/tools/','/tests/','/server/','/package.json')
    git('checkout','--quiet','--detach',sha)
    check(git('rev-parse','HEAD')==sha)

if __name__=='__main__':
    env=os.environ
    validate(env['RECIPIENT'],env['REQUEST_ID'])
    source(env['SOURCE_SHA'],env['SOURCE_BRANCH'],env['REQUEST_ID'])
    print('Verified source, request and one-time recipient')
