"""Scoped OpenList access via loopback only. No proxy, redirects or administrator credentials."""
from copy import copy
import hashlib
import http.client
import json
import re
import time
from urllib.parse import quote, urlencode

MiB = 1 << 20
ACCOUNTS = '/账户与游戏存档'
READING = '/阅读存档'
CODES = '/私人阅读码'
PACKAGES = '/安装包'
CARD = '智齿阅读-私人阅读码.txt'
FOLDERS = (ACCOUNTS, READING, CODES, PACKAGES)
READER = re.compile(r'reader-v1-([0-9]{16})-([a-f0-9]{64})\.bin')
STATE = re.compile(r'state-([0-9]{16})-([0-9a-f]{64})\.zip')
PART = re.compile(r'apk-[0-9a-f]{64}-[0-9]{4}\.bin')
CHECK = re.compile(r'check-[0-9a-f]{32}\.bin')


def need(ok, why='invalid operation'):
    if not ok:
        raise ValueError(why)


def digest(b):
    return hashlib.sha256(b).hexdigest()


def name_ok(name):
    return STATE.fullmatch(name) or PART.fullmatch(name) or CHECK.fullmatch(name)


def request(method, path, headers, body, cap):
    con = http.client.HTTPConnection('127.0.0.1', 5244, timeout=100)
    try:
        con.request(method, path, body=body, headers=headers)
        r = con.getresponse()
        need(r.status == 200, 'loopback status')
        need(r.length is None or 0 <= r.length <= cap, 'response limit')
        data = r.read(cap+1)
        need(0 < len(data) <= cap, 'response length')
        return data
    finally:
        con.close()


class Store:
    def __init__(self, cfg, release=False):
        self.folder = PACKAGES if release else ""
        self.cfg = cfg
        self.base = cfg['base']
        need(re.fullmatch(r'/[a-zA-Z0-9_-]+/[^/\x00-\x1f]+', self.base)
             and '..' not in self.base and re.fullmatch('vault_[a-f0-9]{18}',cfg['username'])
             and len(cfg['password']) >= 40)
        self.token = None
        self.login()

    def view(self, folder):
        # API paths are relative to the vault account's fixed private root.
        # Never concatenate a path supplied by the phone or a remote listing.
        need(not self.folder and folder in FOLDERS, 'unexpected folder')
        target = copy(self)
        target.folder = folder
        return target

    def ensure(self, folder):
        target = self.view(folder)
        label = folder[1:]
        rows = self.entries()
        if label not in rows:
            try:
                self.api('fs/mkdir', {'path': folder})
            except Exception:
                pass  # A timed-out request may already have created it.
            for delay in (0, 1, 3):
                if delay:
                    time.sleep(delay)
                rows = self.entries()
                if label in rows:
                    break
        need(label in rows and rows[label]['is_dir'] is True, 'folder missing or not a directory')
        return target

    def login(self):
        self.token = None
        pwd = digest((self.cfg['password']+'-https://github.com/alist-org/alist').encode())
        self.token = self.api('auth/login/hash', {'username':self.cfg['username'],'password':pwd})['token']
        me = self.api('me')
        need(me['role']==0 and me['permission']==136 and not me['disabled']
             and me['username']==self.cfg['username'] and me['base_path']==self.base,
             'scoped account required')

    def api(self, op, data=None, upload=None):
        head = {'Content-Type':'application/json'}
        if self.token:
            head['Authorization'] = self.token
        verb = 'GET' if data is None else 'POST'
        if upload:
            verb = 'PUT'
            head.update({'Content-Type':'application/octet-stream',
                         'File-Path':quote(self.folder+'/'+upload, safe=''), 'Overwrite':'false','As-Task':'false'})
            raw = data
        else:
            raw = json.dumps(data).encode() if data is not None else None
        obj = json.loads(request(verb, '/api/'+op, head, raw, 2*MiB))
        need(obj['code']==200, 'OpenList '+op+' status')
        return obj.get('data')

    def list(self):
        return set(self.entries())

    def entries(self):
        names = {}
        for page in range(1,101):
            obj = self.api('fs/list', {'path':self.folder+'/', 'page':page,'per_page':100,'refresh':page==1})
            need(obj['write'] and isinstance(obj['total'],int), 'read-only folder')
            rows = obj.get('content') or []
            for item in rows:
                need(item['name'] not in names, 'duplicate listing')
                names[item['name']] = item
            if len(names)==obj['total']:
                return names
            need(rows and len(names)<obj['total'],'partial listing')
        raise ValueError('folder limit')

    def get(self, name):
        need(name_ok(name))
        return self.read_object(name, 44*MiB)

    def read_object(self, name, cap):
        need(name_ok(name) or READER.fullmatch(name) or name == CARD)
        need(0 < cap <= 44*MiB, 'invalid object limit')
        info = self.api('fs/get', {'path':self.folder+'/'+name})
        need(info['name']==name and not info['is_dir'] and info['sign'] and
             0 < info['size'] <= cap, 'invalid object')
        url = '/p'+quote(self.base+self.folder+'/'+name)+'?'+urlencode({'force':'1','d':'1','sign':info['sign']})
        data = request('GET',url,{'Accept-Encoding':'identity'},None,info['size'])
        need(len(data)==info['size'],'partial download')
        return data

    def put(self, name, data):
        need(name_ok(name) and 0 < len(data) <= 44*MiB)
        try:
            self.api('fs/put',data,name)
        except Exception:
            pass  # A timeout can happen after upload. Never blindly retry the write.
        for delay in (0,1,3):
            if delay:
                time.sleep(delay)
            try:
                result=self.get(name)
            except Exception:
                continue
            need(result==data,'readback mismatch')
            return
        raise ValueError('unverified upload')

    def retire(self, name):
        need((self.folder == ACCOUNTS and STATE.fullmatch(name)) or
             (self.folder in (ACCOUNTS, READING, '') and CHECK.fullmatch(name)))
        self.api('fs/remove', {'dir': self.folder or '/', 'names': [name]})
