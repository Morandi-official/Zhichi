"""No network, credentials, Android SDK or local data needed."""
from pathlib import Path
import json
from zipfile import ZipFile
import sys
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

sys.path.insert(0,str(Path(__file__).resolve().parent))
import ship


class PipelineTests(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.rec = dict(sha='4'*40,main='f'*40,request_id='b'*32,run=12,code=137,probe='holiday')
        actor = dict(login=ship.OWNER,id=204281968)
        self.runinfo = dict(id=12,repository=dict(id=1505056345,full_name=ship.REPO),
                            head_sha='f'*40,head_branch='main',path=ship.WF,
                            event='workflow_dispatch',display_title='sand-'+'b'*32,
                            run_attempt=1,actor=actor,triggering_actor=actor,run_number=91,
                            status='completed',conclusion='success')
        self.jobs = [dict(name=x,conclusion='success') for x in (
            'compile','sign','probe (normal)','probe (compact)')]

    def test_old_sheet_only_at_reviewed_intermediate_commit(self):
        older='83ec2265c780b6fdd338e91182452a25660b9e8e'
        retired='52530418d09962ad502a7171f70488baaea0df4e'
        path='web/portraits/friends.webp'
        current=ship.verify.TREE_PINS[path]
        tip='2'*40
        def build(intermediate=older, historical=retired, final=current, oldpath=path, sha=tip):
            def git(src,op,*args):
                if op=='remote':return ship.BASE_URL
                if op=='rev-parse':return sha
                if op=='rev-list' and '--merges' not in args:return sha+'\n'+intermediate
                if op=='diff':
                    old=args[-1]==intermediate
                    return ':100644 100644 '+('0'*40)+' '+(historical if old else final)+' M\t'+(oldpath if old else path)
                return ''
            with patch.object(ship,'git',side_effect=git):
                return ship.preflight(self.root)
        self.assertEqual(build(),tip)
        later='414284bc6b867a10f4e0e8d260cb2a173b96fd3a'
        second='7d4c5366f2400c6cc63d504bc9f98a2317e12a02'
        self.assertEqual(build(intermediate=later, historical=second),tip)
        for bad in [dict(final=second),dict(intermediate=later),dict(historical=second),
                    dict(sha=later,intermediate=later,historical=second),dict(final=retired),dict(sha=older),dict(oldpath='web/other.webp'),
                    dict(intermediate='9'*40),dict(historical='1'*40)]:
            with self.subTest(bad=bad),self.assertRaises(SystemExit):
                build(**bad)

    def test_run_binding(self):
        ship.validate_run(self.runinfo,self.rec)
        for key,other in [('event','pull_request'),('head_branch','other'),('head_sha','1'*40),
                          ('id',13),('run_attempt',2),('display_title','other'),('triggering_actor',dict(id=0))]:
            with self.subTest(key=key), self.assertRaises(SystemExit):
                ship.validate_run({**self.runinfo,key:other},self.rec)

    def test_only_one_exact_commit_gets_a_stable_version(self):
        pub = ship.publish
        a, b = self.rec['sha'], '5'*40
        with patch.object(pub, 'APPROVED_SOURCE', 'UNAPPROVED'):
            self.assertFalse(pub.approved('UNAPPROVED'))
            self.assertEqual(pub.version_name('1.9.0',137,a), '1.9.0-ci.137')
        with patch.object(pub, 'APPROVED_SOURCE', a):
            self.assertEqual(pub.version_name('1.9.0',137,a), '1.9.0')
            for other in (b, a[:10], '', None, 'refs/heads/main'):
                self.assertEqual(pub.version_name('1.9.0',137,other), '1.9.0-ci.137')
            self.assertEqual(pub.version_name('1.8.4',137,b), '1.8.4-ci.137')
            for base,code in [('1.8.4',137),('1.9.0-ci.137',137),('1.9.0',46),('1.9.0',10000)]:
                with self.assertRaises(SystemExit):
                    pub.version_name(base,code,a)

    def test_signing_gate_and_local_package_label(self):
        self.rec["probe"] = "sand"
        pub = ship.publish
        code, commit = self.rec['code'], self.rec['sha']
        name = f'Zhichi-sand-{code}-{commit[:10]}.apk'
        apk, archive = self.root/name, self.root/'fixture.zip'
        with ZipFile(apk, 'w') as z:
            z.writestr('assets/app.js', b'duo-profile appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged1')
        digest = ship.sha(apk)
        meta = dict(sha=commit, request_id=self.rec['request_id'], version_code=code, apk=name,
                    certificate_sha256=pub.SIGNER, apk_sha256=digest)
        with ZipFile(archive,'w') as z:
            z.writestr(name+'.p7m',b'dummy')
            z.writestr('build.json',json.dumps(meta))
            z.writestr('SHA256SUMS',digest+'  '+name)
        cert = '\n'.join(['Number of signers: 1','Signer #1 certificate SHA-256 digest: '+pub.SIGNER] +
            [f'Verified using {s} scheme (APK Signature Scheme {s}): true' for s in ('v2','v3')])
        def badge(version):
            return (f"package: name='{pub.PACKAGE}' versionCode='{code}' versionName='{version}'\n"
                    "launchable-activity: name='cn.twoplay.arcade.MainActivity'")
        with patch.object(pub.subprocess,'run'), patch.object(pub.subprocess,'check_output') as aapt, \
             patch.object(ship,'execute',return_value=cert.encode()) as tool:
            for pin,version,label in [(commit,'1.9.0','1.9.0-137'), ('5'*40,'1.9.0-ci.137','Test-1.9.0-ci.137')]:
                with patch.object(pub,'APPROVED_SOURCE',pin), patch.dict(pub.os.environ,{'SOURCE_SHA':commit}):
                    for bad in ['1.9.0-ci.138','1.9.0-ci.137' if pin==commit else '1.9.0']:
                        aapt.return_value=badge(bad)
                        with self.assertRaises(SystemExit):
                            pub.inspect(apk,self.root,code)
                    aapt.return_value=badge(version)
                    self.assertEqual(pub.inspect(apk,self.root,code),version)
                    self.assertEqual(ship.package(self.rec,archive,self.root,self.root),
                                     (apk,f'ZhiChi-{label}-{digest[:8]}.apk'))
                    tool.return_value=cert.replace(pub.SIGNER,'0'*64).encode()
                    with self.assertRaises(SystemExit):
                        ship.package(self.rec,archive,self.root,self.root)
                    tool.return_value=cert.encode()

    @patch.object(ship,'api')
    def test_one_skipped_device_blocks_delivery(self,api):
        self.jobs[-1]['conclusion']='skipped'
        api.side_effect=[self.runinfo,dict(jobs=self.jobs)]
        with self.assertRaises(SystemExit):
            ship.wait_for_actions(self.rec)
        self.assertEqual(api.call_count,2)

    def test_cached_artifact_integrity(self):
        p = self.root/'result.zip'
        p.write_bytes(b'good')
        item = dict(name='signed-apk',id=27,size_in_bytes=4,digest='sha256:'+ship.sha(p),
                    workflow_run=dict(id=12),expired=False)
        with patch.object(ship,'execute') as cmd:
            self.assertEqual(ship.fetch(self.rec,[item],'signed',self.root),p)
            p.write_bytes(b'bad!')
            with self.assertRaises(SystemExit):
                ship.fetch(self.rec,[item],'signed',self.root)
            with self.assertRaises(SystemExit):
                ship.fetch(self.rec,[item,item],'signed',self.root)
            cmd.assert_not_called()

    @patch.object(ship,'execute')
    @patch.object(ship,'api')
    def test_draft_is_encrypted_and_never_published(self,api,cmd):
        archive=self.root/'result.zip'
        archive.write_bytes(b'mock')
        checksum=ship.sha(archive)
        record=dict(id=33,tag_name='sealed-ci-137-44444444',draft=True,prerelease=True,
                    author=dict(id=204281968),name='Encrypted device build 137',
                    body='Private archive. SHA-256 '+checksum,assets=[])
        final={**record,'assets':[dict(name='result.zip',digest='sha256:'+checksum)]}
        api.side_effect=[[],record,final,[final],final]
        ship.draft(archive,self.rec)
        ship.draft(archive,self.rec)
        self.assertEqual(cmd.call_count,1)
        self.assertIn(archive,cmd.call_args.args)
        self.assertIn('draft=true',api.call_args_list[1].args)
        self.assertEqual(cmd.call_args.args[:3],('gh','release','upload'))

    @patch.object(ship,'execute')
    @patch.object(ship,'api')
    def test_public_release_never_overwritten(self,api,cmd):
        arc=self.root/'result.zip'
        arc.write_bytes(b'abc')
        api.return_value=[dict(tag_name='sealed-ci-137-44444444',draft=False)]
        with self.assertRaises(SystemExit):
            ship.draft(arc,self.rec)
        cmd.assert_not_called()

    @patch.object(ship,'git')
    def test_concurrent_branch_change(self,git):
        git.side_effect=[ship.BASE_URL+'.git','moved']
        with self.assertRaises(SystemExit):
            ship.cleanup_branch({**self.rec,'source':str(self.root)})
        self.assertEqual(git.call_count,2)

    @patch.object(ship,'start')
    @patch.object(ship,'locate')
    def test_resume_does_not_dispatch(self,locate,start):
        ship.write(self.root,self.rec)
        ship.pipeline(SimpleNamespace(source=None,start_only=True),self.root)
        start.assert_not_called()
        locate.assert_called_once_with(self.root,self.rec)


if __name__=='__main__':
    unittest.main()
