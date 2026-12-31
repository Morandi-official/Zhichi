"""Owner-only cloud controller. Run outside the source worktree. See SHIP.md."""
import argparse
import base64
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import publish
import verify

REPO = 'Morandi-official/Zhichi'
API = 'repos/' + REPO + '/'
OWNER = 'Morandi-official'
WF = '.github/workflows/android.yml'
BASE_URL = 'https://github.com/' + REPO
PROFILES = ('normal', 'compact')


def need(ok, error):
    if not ok:
        raise SystemExit(error)


def sha(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def execute(*cmd, timeout=120, out=subprocess.PIPE):
    env = {k: v for k, v in os.environ.items() if k in
           ('PATH','LANG','HOME','TMPDIR','JAVA_HOME','SSH_AUTH_SOCK','LD_LIBRARY_PATH','GH_CONFIG_DIR','https_proxy','http_proxy',
            'HTTPS_PROXY','HTTP_PROXY','NO_PROXY','no_proxy','SSL_CERT_FILE','GIT_SSL_CAINFO')}
    env.update(GIT_TERMINAL_PROMPT='0', GH_PROMPT_DISABLED='1', GH_HOST='github.com')
    if cmd[0] in ('git','gh'):
        token = os.getenv('ZHICHI_BUILD_TOKEN') or os.getenv('GH_TOKEN')
        if token:
            env['GH_TOKEN'] = token
    result = subprocess.run(cmd, env=env, stdin=subprocess.DEVNULL, check=True, timeout=timeout,
                            stderr=subprocess.DEVNULL, stdout=out)
    return result.stdout


def api(endpoint, *args):
    return json.loads(execute('gh','api',API + endpoint,*args) or b'null')


def write(root, record, name='request.json'):
    tmp = root / ('.' + secrets.token_hex(10))
    with tmp.open('x') as f:
        json.dump(record, f, sort_keys=True)
    tmp.replace(root / name)


def git(src, *args):
    return execute('git','-C',src,'-c','credential.helper=',
                   '-c','credential.helper=!gh auth git-credential',*args).decode().strip()


def preflight(src):
    need(not git(src, 'status', '--porcelain'), 'Commit reviewed client changes before building')
    need(git(src, 'remote','get-url','--push','origin') in (BASE_URL, BASE_URL+'.git'),
         'Unexpected source repository')
    ref = git(src, 'rev-parse','HEAD')
    git(src,'merge-base','--is-ancestor',verify.BASE,ref)
    need(not git(src,'rev-list','--merges',verify.BASE+'..'+ref),'Use the linear client branch')
    # Check every new commit, including transient files removed later, before the public push.
    known = set(git(src,'ls-remote','--heads','origin','refs/heads/zhichi-sand-*').splitlines())
    ancestors = {line.split()[0] for line in known}
    def validate_diff(a,b):
        for line in git(src,'diff','--raw','--no-abbrev','--no-renames',a,b).splitlines():
            m = re.fullmatch(r':[0-7]{6} 100(?:644|755) [0-9a-f]{40} ([0-9a-f]{40}) [AM]\t([a-zA-Z0-9_./-]+)',line)
            need(m, 'Unsupported source change')
            path = m[2]
            # Superseded sheets are valid only at their reviewed historical commits.
            retired_art = (b != ref and path == 'web/portraits/friends.webp' and (b, m[1]) in {
                ('83ec2265c780b6fdd338e91182452a25660b9e8e', '52530418d09962ad502a7171f70488baaea0df4e'),
                ('414284bc6b867a10f4e0e8d260cb2a173b96fd3a', '7d4c5366f2400c6cc63d504bc9f98a2317e12a02'),
            })
            need((verify.ALLOWED.fullmatch(path) or verify.TV_PINS.get(path)==m[1]
                  or verify.TREE_PINS.get(path)==m[1] or retired_art) and not re.search(
                      r'(^|/)\.|(^|/)(private|secrets|credentials|keystore)(/|\.)',path,re.I),
                 'Source change requires a separate review')
    validate_diff(verify.BASE,ref)
    for item in git(src,'rev-list',verify.BASE+'..'+ref).splitlines():
        if item in ancestors:
            break
        validate_diff(item+'^',item)
    return ref


def start(src, root, probe):
    need(not any(root.iterdir()), 'Use an empty private directory or resume the existing request')
    need(src!=root and not root.is_relative_to(src),'Keep credentials outside the source tree')
    ref = preflight(src)
    main = git(src,'ls-remote','origin','refs/heads/main').split()[0]
    req = secrets.token_hex(16)
    branch = 'sand/'+req
    key, pem = root/'cms.key', root/'cms.pem'
    execute('openssl','req','-x509','-newkey','rsa:3072','-nodes','-keyout',key,
            '-out',pem,'-days','2','-subj','/CN=sand-'+req)
    pub = base64.b64encode(execute('openssl','x509','-in',pem,'-outform','DER')).decode()
    verify.validate(pub,req)
    record = dict(sha=ref, main=main, request_id=req, probe=probe, source=str(src))
    write(root,record)
    git(src,'push','--no-follow-tags','--force-with-lease=refs/heads/'+branch+':',
        'origin',ref+':refs/heads/'+branch)
    # Never redispatch on a transient HTTP error. Resume locates this unique request.
    execute('gh','workflow','run','android.yml','--repo',REPO,'--ref','main',
            '-f','source_sha='+ref,'-f','source_branch='+branch,'-f','request_id='+req,
            '-f','recipient='+pub,'-F','android_probe=true',
            '-F','holiday_probe='+str(probe=='holiday').lower(),
            '-F','save_probe='+str(probe=='save').lower())
    return record


def validate_run(run, rec):
    need(run.get('id')==rec.get('run',run.get('id')) and run['repository']['id']==1505056345 and run['repository']['full_name']==REPO and
         run['head_sha']==rec['main'] and run['head_branch']=='main' and run['path']==WF and
         run['event']=='workflow_dispatch' and run['display_title']=='sand-'+rec['request_id'] and
         run['run_attempt']==1 and all(run[k]['id']==204281968 and run[k]['login']==OWNER
                                       for k in ('actor','triggering_actor')), 'Unexpected workflow run')


def locate(root,rec):
    if 'run' in rec:
        need(type(rec['run'])==int and type(rec['code'])==int and 47<=rec['code']<=9999, 'Invalid request serial')
    if 'run' not in rec:
        for _ in range(15):
            items = api('actions/workflows/android.yml/runs?event=workflow_dispatch&per_page=50')
            matches = [r for r in items['workflow_runs'] if r['display_title']=='sand-'+rec['request_id']]
            if matches:
                need(len(matches)==1,'Duplicate requests')
                run = matches[0]
                validate_run(run,rec)
                rec.update(run=run['id'],code=46+run['run_number'])
                write(root,rec)
                break
            time.sleep(4)
    need('run' in rec,'Request not found. Inspect Actions before retrying')
    label = publish.STABLE_VERSION+' build ' if publish.approved(rec['sha']) else 'ci.'
    print(label+str(rec['code']),BASE_URL+'/actions/runs/'+str(rec['run']),flush=True)


def wait_for_actions(rec):
    end = time.monotonic()+4200
    base = 'actions/runs/'+str(rec['run'])
    last, errors = None, 0
    while True:
        need(time.monotonic()<end, 'Build still pending, resume later')
        try:
            run = api(base)
        except subprocess.SubprocessError:
            errors += 1
            if errors > 4:
                raise
            time.sleep(8)
            continue
        errors = 0
        validate_run(run,rec)
        need(run['run_number']+46==rec['code'], 'Wrong version number')
        if run['status']!=last:
            last = run['status']
            print('Actions',last,run.get('conclusion') or '',flush=True)
        if last=='completed':
            break
        time.sleep(24)
    need(run['conclusion']=='success','Actions failed. No delivery')
    jobs = api(base+'/jobs?per_page=100')['jobs']
    for title in ('compile','sign','probe (normal)','probe (compact)'):
        need([j['conclusion'] for j in jobs if j['name']==title]==['success'],title+' did not pass')
    return api(base+'/artifacts?per_page=100')['artifacts']


def pickup(identifier, target, size, digest):
    import getpass
    import urllib.parse
    import urllib.request
    class Stop(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args):
            return None
    need(sys.stdin.isatty() and sys.stderr.isatty(),'Use a secure terminal for temporary links')
    print('PICKUP',identifier,target.name,flush=True)
    link = getpass.getpass('Encrypted artifact URL > ')
    u = urllib.parse.urlsplit(link)
    need(u.scheme=='https' and u.hostname and u.hostname.endswith('.oaiusercontent.com')
         and not u.username and not u.password and not u.fragment and u.port in (None,443),'Untrusted connector URL')
    with tempfile.TemporaryDirectory(dir=target.parent) as td:
        f = Path(td)/'artifact.zip'
        with urllib.request.build_opener(Stop).open(link,timeout=240) as r, f.open('xb') as out:
            need(r.status==200,'Download rejected')
            while chunk:=r.read(524288):
                need(out.tell()+len(chunk)<=size,'Oversized archive')
                out.write(chunk)
        need(f.stat().st_size==size and sha(f)==digest,'Connector archive mismatch')
        os.link(f,target)


def fetch(rec, items, part, root, connector=False):
    name = 'signed-apk' if part=='signed' else 'avd-evidence-'+part
    matches = [a for a in items if a['name']==name and not a['expired']]
    need(len(matches)==1, 'Missing '+name+' artifact')
    item = matches[0]
    size, digest, identifier = item['size_in_bytes'], item['digest'], item['id']
    need(item['workflow_run']['id']==rec['run'] and re.fullmatch('sha256:[a-f0-9]{64}',digest)
         and type(identifier)==int and 0<size<550000000, 'Invalid artifact metadata')
    target = root/('result.zip' if part=='signed' else part+'.zip')
    def matches_file(p):
        return p.is_file() and not p.is_symlink() and p.stat().st_size==size and sha(p)==digest[7:]
    if not target.exists():
        need(shutil.disk_usage(root).free>size*2+60000000,'Not enough disk space')
        if connector:
            pickup(identifier,target,size,digest[7:])
        for _ in range(0 if connector else 2):
            with tempfile.TemporaryDirectory(dir=root) as td:
                draft = Path(td)/'artifact.zip'
                try:
                    with draft.open('xb') as out:
                        execute('gh','api',API+'actions/artifacts/'+str(identifier)+'/zip',out=out,timeout=420)
                except subprocess.SubprocessError:
                    continue
                if matches_file(draft):
                    os.link(draft,target)
                    break
    need(matches_file(target),f'Import encrypted artifact {identifier} as {target.name} and resume ({digest})')
    return target


def decrypt(z, name, root, target, cap):
    need(0<z.getinfo(name).file_size<cap,'Unexpected CMS size')
    with tempfile.TemporaryDirectory(dir=root) as scratch:
        sealed = Path(scratch)/'sealed'
        with z.open(name) as src, sealed.open('xb') as out:
            shutil.copyfileobj(src,out,1024*1024)
        execute('openssl','cms','-decrypt','-binary','-inform','DER','-inkey',root/'cms.key',
                '-recip',root/'cms.pem','-in',sealed,'-out',target)


def package(rec, archive, root, sdk):
    code = rec['code']
    with ZipFile(archive) as z:
        name = f"Zhichi-sand-{code}-{rec['sha'][:10]}.apk"
        need(sorted(z.namelist())==sorted([name+'.p7m','build.json','SHA256SUMS']) and
             max(z.getinfo(x).file_size for x in ('build.json','SHA256SUMS'))<8192,
             'Unexpected build archive')
        m = json.loads(z.read('build.json'))
        checksum = m['apk_sha256']
        need(m['sha']==rec['sha'] and m['request_id']==rec['request_id'] and m['version_code']==code
             and m['certificate_sha256']==publish.SIGNER and m['apk']==name
             and re.fullmatch('[a-f0-9]{64}',checksum) and
             z.read('SHA256SUMS').decode().strip()==checksum+'  '+name, 'Invalid build record')
        apk = root/name
        if not apk.exists():
            with tempfile.TemporaryDirectory(dir=root) as scratch:
                temp = Path(scratch)/'candidate.apk'
                decrypt(z,name+'.p7m',root,temp,550000000)
                need(sha(temp)==checksum,'APK content mismatch')
                os.link(temp,apk)
    need(not apk.is_symlink() and sha(apk)==checksum, 'Unexpected signed APK')
    version = publish.inspect(apk,sdk,code,rec['sha'])
    publish.verify_certificate(execute(sdk/'apksigner','verify','--verbose','--print-certs',apk).decode())
    with ZipFile(apk) as z:
        need(len(set(z.namelist()))==len(z.namelist()) and z.testzip() is None, 'APK CRC mismatch')
        js = z.read('assets/app.js')
        need(b'duo-profile' in js and b'appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged1'
             in js,'Check user data and Blade migration before distributing')
        if rec['probe']=='holiday':
            assets = ('cover.jpg duet.js volume.js index.html main.js view.js plate.js effects.js photos.js '
                      'gpu.js scene.js sky.js flight.js publicationjpg0907.jpg publicationjpg1031.jpg '
                      'publicationjpg1920.jpg w0.webp w1.webp w2.webp p0.webp p1.webp p2.webp').split()
            new_year = 'assets/christmas/festival.js' in z.namelist()
            if new_year:
                if b'paint-hd.js' in z.read('assets/christmas/index.html'):
                    assets += 'paint-hd.js visitors.js visitors.webp'.split()
                assets += 'festival.js fireworks.js newyear.js newyear-style.js river.webp moon.webp dawn.webp post.js stationery.js sleigh.js'.split()
                need(all(x in js for x in (b'bondToggle',b'starShell',b'viewing-festival')), 'Incomplete paired festival controls')
            else:
                need(b'autoVideo' in js, 'Incomplete legacy pairing')
            need(all(z.getinfo('assets/christmas/'+a).file_size>100 for a in assets)
                 and b'christmas/index.html' in js,'Incomplete festival build')
    write(root,m,'meta.json')
    label = f'{version}-{code}' if publish.approved(rec['sha']) else 'Test-'+version
    return apk, f'ZhiChi-{label}-{checksum[:8]}.apk'


def scene_names(root):
    apks=list(root.glob('*.apk'))
    need(len(apks)==1 and not apks[0].is_symlink(),'Test the one verified package')
    with ZipFile(apks[0]) as app:
        return set(app.namelist())


def evidence(rec, archive, root, part):
    directory = root/part
    need(not directory.is_symlink(),'Unsafe report path')
    with tempfile.TemporaryDirectory(dir=root) as scratch:
        package = Path(scratch)/'archive.tar.gz'
        with ZipFile(archive) as z:
            need(z.namelist()==['avd.p7m'],'Invalid probe archive')
            decrypt(z,'avd.p7m',root,package,180000000)
        with tarfile.open(package) as t:
            members = t.getmembers()
            need(sum(m.size for m in members)<300000000 and all(
                (m.isfile() or m.isdir()) and (m.name=='evidence' or m.name.startswith('evidence/'))
                and '..' not in Path(m.name).parts for m in members), 'Invalid emulator evidence')
            t.extractall(scratch,filter='data')
        stages = (Path(scratch)/'evidence/stages.txt').read_text().splitlines()
        seen = [s.split()[-1] for s in stages if s.strip()]
        need(seen and 'launch' in seen and 'probe-interrupted' not in seen and
             'probe-budget-exhausted' not in seen,'Incomplete emulator test')
        if rec['probe']=='holiday':
            need([s for s in seen if s.startswith('winter-')]==[
                 'winter-home','winter-tree','winter-scene-2','winter-scene-3','winter-roundtrip-ok'],
                 'Incomplete Christmas test')
            if 'assets/christmas/festival.js' in scene_names(root):
                need([s for s in seen if s.startswith('newyear-')]==[
                    'newyear-scene-1','newyear-scene-2','newyear-scene-3','newyear-return'],
                    'Incomplete New Year test')
        if rec['probe']=='save':
            need('full-round-passed' in seen, 'Save test not confirmed')
        if not directory.exists():
            directory.mkdir(mode=0o700)
            (Path(scratch)/'evidence').rename(directory/'evidence')
        print(part,seen[-1],flush=True)


def draft(archive, rec):
    # Only the sealed Actions output. Never create public releases or upload raw APKs.
    tag = 'sealed-ci-'+str(rec['code'])+'-'+rec['sha'][:8]
    title = 'Encrypted device build '+str(rec['code'])
    checksum = sha(archive)
    rows = [r for r in api('releases?per_page=100') if r['tag_name']==tag]
    need(len(rows)<=1,'Ambiguous draft')
    item = rows[0] if rows else api('releases','-X','POST','-F','draft=true','-F','prerelease=true',
                                    '-f','tag_name='+tag,'-f','target_commitish='+rec['main'],
                                    '-f','name='+title,'-f','body=Private archive. SHA-256 '+checksum)
    def validate(d):
        need(d['draft'] and d['prerelease'] and d['author']['id']==204281968 and d['name']==title
             and d['tag_name']==tag and d['body']=='Private archive. SHA-256 '+checksum,'Unsafe draft')
    validate(item)
    if not item['assets']:
        execute('gh','release','upload',tag,archive,'--repo',REPO,timeout=450)
    stored = api('releases/'+str(item['id']))
    validate(stored)
    need([(a['name'],a['digest']) for a in stored['assets']]==[('result.zip','sha256:'+checksum)],
         'Draft upload mismatch')
    print('Encrypted draft verified',tag,flush=True)


def cleanup_branch(rec):
    src = Path(rec['source'])
    name = 'refs/heads/sand/'+rec['request_id']
    need(re.fullmatch('refs/heads/sand/[a-f0-9]{32}',name),'Invalid branch')
    need(git(src,'remote','get-url','--push','origin') in (BASE_URL,BASE_URL+'.git'),
         'Unexpected origin')
    current = git(src,'ls-remote','origin',name)
    if current:
        need(current==rec['sha']+'\t'+name,'Temporary branch moved; left intact')
        git(src,'push','--no-follow-tags','--force-with-lease='+name+':'+rec['sha'],'origin',':'+name)


def pipeline(args, root):
    if args.source:
        rec = start(args.source.resolve(),root,args.probe)
    else:
        rec = json.loads((root/'request.json').read_text())
    need(re.fullmatch('[a-f0-9]{32}',rec['request_id']) and re.fullmatch('[a-f0-9]{40}',rec['sha'])
         and rec['probe'] in ('sand','save','holiday'), 'Unexpected request')
    locate(root,rec)
    if args.start_only:
        return
    items = wait_for_actions(rec)
    signed = fetch(rec,items,'signed',root,args.connector)
    apk, filename = package(rec,signed,root,args.sdk.resolve())
    for part in PROFILES:
        evidence(rec,fetch(rec,items,part,root,args.connector),root,part)
    print('Verified',filename,sha(apk),flush=True)
    if args.openlist:
        import release_disk
        try:
            release_disk.deliver(apk,args.openlist.resolve(),root/'disk',filename)
        except release_disk.DeliveryError as e:
            raise SystemExit(str(e)) from None
    if args.github_draft:
        draft(signed,rec)
    cleanup_branch(rec)
    write(root,dict(code=rec['code'],source=rec['sha'],run=rec['run'],apk=filename,
                    sha256=sha(apk),size=apk.stat().st_size,probe=rec['probe'],
                    openlist=bool(args.openlist),encrypted_draft=args.github_draft),'receipt.json')
    print('Done',filename,flush=True)


def entrypoint():
    need(__debug__ and sys.version_info>=(3,12),'Use Python 3.12+ without -O')
    os.umask(0o077)
    cli = argparse.ArgumentParser(description=__doc__)
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument('--source',type=Path,help='Start with a reviewed clean client git worktree')
    mode.add_argument('--resume',action='store_true',help='Resume without rebuilding or re-signing')
    cli.add_argument('--work',type=Path,required=True,help='Private request directory outside git')
    cli.add_argument('--sdk',type=Path,help='Android build tools directory for signature verification')
    cli.add_argument('--probe',choices=('sand','save','holiday'))
    cli.add_argument('--start-only',action='store_true')
    cli.add_argument('--connector',action='store_true',help='Receive artifacts via trusted connector URLs on a hidden terminal')
    cli.add_argument('--openlist',metavar='BASE_APK',type=Path,help='Upload and verify using this private base')
    cli.add_argument('--github-draft',action='store_true',help='Keep encrypted archive in a GitHub draft')
    args = cli.parse_args()
    need(not args.resume or args.probe is None,'Probe type was fixed at dispatch')
    args.probe = args.probe or 'sand'
    if args.start_only:
        need(not (args.openlist or args.github_draft),'Start-only cannot deliver')
    else:
        need(args.sdk and all((args.sdk/f).is_file() for f in ['apksigner','zipalign','aapt2']),
             'Provide --sdk with Android build tools for verification')
    need(not args.work.is_symlink(),'Unsafe work directory')
    root = args.work.resolve()
    root.mkdir(mode=0o700,parents=True,exist_ok=True)
    check_git = subprocess.run(['git','-C',root,'rev-parse','--is-inside-work-tree'],
                               stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    need(check_git.returncode!=0 and not (root/'.git').exists(),'Keep the work folder outside git')
    need(root.stat().st_uid==os.getuid() and not root.stat().st_mode & 0o077,'Private directory required')
    fd = os.open(root,os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        pipeline(args,root)
    except Exception as e:
        tb = e.__traceback__
        while tb.tb_next:
            tb = tb.tb_next
        raise SystemExit(f'Stopped: {type(e).__name__} in {Path(tb.tb_frame.f_code.co_filename).name} line {tb.tb_lineno}. Retain the work directory for --resume.') from None
    finally:
        os.close(fd)


if __name__=='__main__':
    entrypoint()
