"""Keep this build and the two newest prior successful encrypted Android artifacts.

Run only after the upload, from a trusted checkout in a separate actions:write
job. Four reads and at most eight deletions per invocation. Artifact expiry
handles anything outside the most recent page.
"""
import json
import os
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def prune(api, repo, run_id):
    if repo != 'Morandi-official/Zhichi' or run_id < 1:
        raise ValueError('Unexpected job identity')
    meta = api('')
    if (meta['private'] is not False or meta['full_name'] != repo or
            meta['owner']['login'] != 'Morandi-official' or meta['default_branch'] != 'main'):
        raise ValueError('Expected the public Zhichi repository')
    rid, uid = meta['id'], meta['owner']['id']
    current = api(f'/actions/runs/{run_id}')
    workflow = int(current['workflow_id'])

    def trusted(run):
        return (run.get('workflow_id') == workflow and
                run.get('path') == '.github/workflows/android.yml' and
                run.get('event') == 'workflow_dispatch' and run.get('head_branch') == 'main' and
                all((run.get(k) or {}).get('id') == rid for k in ('repository', 'head_repository')) and
                all((run.get(k) or {}).get('id') == uid for k in ('actor', 'triggering_actor')))

    if current['id'] != run_id or not trusted(current):
        raise ValueError('Untrusted run')
    history = api(f'/actions/workflows/{workflow}/runs?branch=main&event=workflow_dispatch'
                  '&status=success&per_page=100')['workflow_runs']
    runs = {r['id']: r for r in history if trusted(r) and r.get('status') == 'completed'
            and r.get('conclusion') == 'success' and r['run_number'] < current['run_number']}
    runs[run_id] = current
    artifacts = api('/actions/artifacts?name=signed-apk&per_page=100')['artifacts']
    matches = {}
    for art in artifacts:
        ref = art.get('workflow_run') or {}
        run = runs.get(ref.get('id'))
        if (run and art.get('name') == 'signed-apk' and art.get('expired') is False
                and ref.get('repository_id') == ref.get('head_repository_id') == rid
                and ref.get('head_branch') == 'main' and ref.get('head_sha') == run['head_sha']):
            matches.setdefault(run['id'], []).append(int(art['id']))
    if len(matches.pop(run_id, [])) != 1:
        print('No unique current upload, skipping cleanup')
        return
    ordered = sorted(matches, key=lambda i: runs[i]['run_number'], reverse=True)
    victims = [matches[i][0] for i in ordered[2:] if len(matches[i]) == 1]
    for artifact_id in victims[-8:]:
        api(f'/actions/artifacts/{artifact_id}', 'DELETE')
    print('Old signed Android artifacts removed', min(len(victims), 8))


if __name__ == '__main__':
    repository = os.environ['GITHUB_REPOSITORY']
    client = build_opener(NoRedirect())

    def request(path, method='GET'):
        url = 'https://api.github.com/repos/' + repository + path
        req = Request(url, method=method, headers={
            'Authorization': 'Bearer ' + os.environ['GITHUB_TOKEN'],
            'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'})
        with client.open(req, timeout=15) as response:
            if method == 'GET':
                return json.load(response)
            if response.status != 204:
                raise ValueError('Unexpected deletion status')

    prune(request, repository, int(os.environ['GITHUB_RUN_ID']))
