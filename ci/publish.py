"""Verify the signed APK and seal it for the one client. No signing credentials here."""
import hashlib,json,os,re,subprocess,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from verify import validate,check
SIGNER='75b2690694cebc674c7cbc0e91b6f383db32b98d8d1836b0a95c6a4772954483'
PACKAGE='cn.twoplay.arcade.unity'
# Pin a single reviewed client commit, never a branch, version string or input flag.
# The sentinel (or a missing SOURCE_SHA) can only produce test packages.
APPROVED_SOURCE='e08158839adc59fa04f09539215628ee11b4ac58'
STABLE_VERSION='1.9.0'

def approved(sha):
    return bool(sha==APPROVED_SOURCE and re.fullmatch('[0-9a-f]{40}',sha) and sha!='0'*40)

def version_name(base,code,sha):
    check(re.fullmatch(r'[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}',base) and 47<=code<=9999)
    if approved(sha):
        check(base==STABLE_VERSION)
        return STABLE_VERSION
    return f'{base}-ci.{code}'

def inspect(apk,sdk,code,source_sha=None):
    check(47<=code<=9999 and apk.is_file() and not apk.is_symlink())
    subprocess.run([sdk/'zipalign','-c','-P','16','4',apk],check=True)
    badge=subprocess.check_output([sdk/'aapt2','dump','badging',apk],text=True)
    check(badge.startswith(f"package: name='{PACKAGE}' versionCode='{code}' "))
    if source_sha is None:
        source_sha=os.environ.get('SOURCE_SHA','')
    version=re.match(r"^package: .*?versionName='(([0-9]+\.[0-9]+\.[0-9]+)(?:-ci\.[0-9]+)?)'",badge)
    check(version and version[1]==version_name(version[2],code,source_sha))
    check("launchable-activity: name='cn.twoplay.arcade.MainActivity'" in badge)
    print('Package, launcher, version and alignment OK',code)
    return version[1]

def verify_certificate(raw):
    # SDK 37 uses a scheme-qualified signer label; SDK 35 uses a signer number.
    digests=re.findall(r'^(?:Signer #1|V3\.0 Signer:) certificate SHA-256 digest: ([a-f0-9]{64})$',raw,re.M)
    if (digests!=[SIGNER] or re.findall(r'^Number of signers: (\d+)$',raw,re.M)!=['1']
            or raw.count(' certificate SHA-256 digest: ')!=1):
        raise SystemExit('Unexpected signing certificate or signer count')
    for scheme in ('v2','v3'):
        if f'Verified using {scheme} scheme (APK Signature Scheme {scheme}): true' not in raw.splitlines():
            raise SystemExit('Missing signature scheme '+scheme)

def deliver(apk,sdk,code,out):
    inspect(apk,sdk,code)
    raw=subprocess.check_output([sdk/'apksigner','verify','--verbose','--print-certs',apk],text=True)
    verify_certificate(raw)
    req=os.environ['REQUEST_ID']
    sha=os.environ['SOURCE_SHA']
    check(re.fullmatch('[0-9a-f]{40}',sha))
    recipient=validate(os.environ['RECIPIENT'],req)
    name=f'Zhichi-sand-{code}-{sha[:10]}.apk'
    out.mkdir(mode=0o700)
    with apk.open('rb') as f:
        checksum=hashlib.file_digest(f,'sha256').hexdigest()
    subprocess.run(['openssl','cms','-encrypt','-binary','-outform','DER','-aes-256-cbc',
                    '-in',apk,'-out',out/(name+'.p7m'),'-recip','/dev/stdin'],input=recipient.encode(),check=True)
    data=dict(apk=name,apk_sha256=checksum,certificate_sha256=SIGNER,version_code=code,
              sha=sha,request_id=req)
    (out/'build.json').write_text(json.dumps(data,sort_keys=True)+'\n')
    (out/'SHA256SUMS').write_text(f'{checksum}  {name}\n')
    print('Update signature verified. Encrypted artifact prepared.',name)

if __name__=='__main__':
    op,path,sdk,version,*dest=sys.argv[1:]
    if op=='check':inspect(Path(path),Path(sdk),int(version))
    elif op=='seal':deliver(Path(path),Path(sdk),int(version),Path(dest[0]))
    else:raise SystemExit('Unexpected operation')
