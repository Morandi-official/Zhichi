"""No network, credentials, Android SDK or local data needed."""
from pathlib import Path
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

    def test_run_binding(self):
        ship.validate_run(self.runinfo,self.rec)
        for key,other in [('event','pull_request'),('head_branch','other'),('head_sha','1'*40),
                          ('id',13),('run_attempt',2),('display_title','other'),('triggering_actor',dict(id=0))]:
            with self.subTest(key=key), self.assertRaises(SystemExit):
                ship.validate_run({**self.runinfo,key:other},self.rec)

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
