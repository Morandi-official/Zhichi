"""Offline tests for the signed-apk retention policy."""
from pathlib import Path
from runpy import run_path
import unittest

prune = run_path(str(Path(__file__).with_name('prune.py')))['prune']
REPO = 'Morandi-official/Zhichi'


def run(i):
    return dict(id=i, workflow_id=8, run_number=i, path='.github/workflows/android.yml',
                head_branch='main', head_sha=f'{i:040x}', event='workflow_dispatch',
                status='completed', conclusion='success', actor={'id': 7}, triggering_actor={'id': 7},
                repository={'id': 2}, head_repository={'id': 2})


def artifact(i):
    return dict(id=i+100, name='signed-apk', expired=False, workflow_run={
        'id': i, 'repository_id': 2, 'head_repository_id': 2, 'head_branch': 'main',
        'head_sha': f'{i:040x}'})


class Retention(unittest.TestCase):
    def setUp(self):
        self.repo = dict(id=2, private=False, full_name=REPO, default_branch='main',
                         owner={'login': 'Morandi-official', 'id': 7})
        self.current = dict(run(5), status='in_progress', conclusion=None)
        self.runs = [run(i) for i in (6, 2, 1, 3, 4)]
        self.arts = [artifact(i) for i in (2, 4, 3, 6, 1, 5)]
        self.deleted = []

    def api(self, path, method='GET'):
        if method == 'DELETE':
            self.deleted.append(path)
        elif path == '':
            return self.repo
        elif path == '/actions/runs/5':
            return self.current
        elif path.startswith('/actions/workflows/8/runs?'):
            return {'workflow_runs': self.runs}
        elif path.startswith('/actions/artifacts?name=signed-apk'):
            return {'artifacts': self.arts}
        else:
            self.fail(path)

    def test_keep_current_newer_and_two_previous(self):
        prune(self.api, REPO, 5)
        self.assertEqual(self.deleted, ['/actions/artifacts/102', '/actions/artifacts/101'])

    def test_other_repository_rejected_before_any_request(self):
        for repo in ('Someone/Zhichi', 'Morandi-official/Zhichi-fork', 'Morandi-official/Zhichi/..'):
            with self.assertRaises(ValueError):
                prune(self.fail, repo, 5)

    def test_reject_private_or_untrusted_current(self):
        for target, key, value in [(self.repo, 'private', True),
                                   (self.current, 'actor', {'id': 9}),
                                   (self.current, 'event', 'pull_request')]:
            original = target[key]
            target[key] = value
            with self.assertRaises(ValueError):
                prune(self.api, REPO, 5)
            target[key] = original
        self.assertEqual(self.deleted, [])

    def test_wrong_runs_or_artifacts_never_deleted(self):
        for changes in [dict(workflow_id=6), dict(path='other'), dict(head_branch='other'),
                        dict(event='push'), dict(triggering_actor={'id': 6}),
                        dict(head_repository={'id': 8}), dict(conclusion='failed')]:
            self.runs = [run(3), run(4), dict(run(1), **changes)]
            prune(self.api, REPO, 5)
        self.runs = [run(3), run(4), run(1)]
        for changes in [dict(name='input'), dict(expired=True), dict(workflow_run=None),
                        dict(workflow_run=dict(artifact(1)['workflow_run'], head_sha='wrong'))]:
            self.arts = [artifact(3), artifact(4), artifact(5), dict(artifact(1), **changes)]
            prune(self.api, REPO, 5)
        self.assertEqual(self.deleted, [])

    def test_no_current_or_duplicate_upload(self):
        self.arts.pop()
        prune(self.api, REPO, 5)
        self.arts.extend([artifact(5), artifact(5)])
        prune(self.api, REPO, 5)
        self.assertEqual(self.deleted, [])

    def test_bounded(self):
        self.runs = [run(i) for i in range(1, 20) if i != 5]
        self.arts = [artifact(i) for i in range(1, 20)]
        self.current['run_number'] = 20
        prune(self.api, REPO, 5)
        self.assertEqual(len(self.deleted), 8)


if __name__ == '__main__':
    unittest.main()
