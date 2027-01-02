"""Two private bookshelves. Only the server may convert a source result to a link."""
import base64, collections, hashlib, hmac, json, os, re, secrets, tempfile, threading, time
from pathlib import Path
from copy import deepcopy
import cross
import unicodedata
from search_pool import SearchPool, MAX_SEARCH, MAX_BATCH
from cross import LABELS, catalogue
import engine as rules

MAX = 6 * 1024 * 1024
LIFE = 90 * 24 * 3600
COOKIE = '__Secure-zhichi-books'
def pack(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()

def atomic(path, data):
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix='.pending-')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
        handle = os.open(path.parent, os.O_DIRECTORY)
        try:
            os.fsync(handle)
        finally:
            os.close(handle)
    finally:
        Path(tmp).unlink(missing_ok=True)

class Error(Exception):
    def __init__(self, status, message, **fields):
        self.status = status
        self.payload = dict(error=message, **fields)
        super().__init__(message)

def require(ok, status=400, reason='请检查输入内容'):
    if not ok:
        raise Error(status, reason)

def b64(data):
    return base64.urlsafe_b64encode(data).decode().rstrip('=')

def mac(secret, data):
    return hmac.digest(secret, data, 'sha256')

class Throttle:
    def __init__(self):
        self.lock = threading.Lock()
        self.bucket = collections.OrderedDict()
    def allow(self, key, burst, per_minute):
        with self.lock:
            now = time.monotonic()
            qty, start = self.bucket.pop(key, (burst, now))
            qty = min(burst, qty + (now-start)*per_minute/60)
            self.bucket[key] = (max(0, qty-1) if qty >= 1 else qty, now)
            if len(self.bucket) > 2048:
                self.bucket.popitem(last=False)
        require(qty >= 1, 429, '操作过快，请稍后再试')

class PublicCache:
    """Coalesce duplicate requests for public sources. No disk, no account data."""
    def __init__(self):
        self.lock = threading.Lock()
        self.values = collections.OrderedDict()
        self.inflight = {}
        self.used = 0
        self.work = threading.BoundedSemaphore(5)
        self.searches = threading.BoundedSemaphore(MAX_SEARCH)
    def get(self, key, load):
        with self.lock:
            val = self.values.get(key)
            if val and val[0] > time.monotonic():
                self.values.move_to_end(key)
                return val[1]
            event = self.inflight.get(key)
            if not event:
                mine = self.inflight[key] = threading.Event()
        if event:
            event.wait(10 if key[0]=='search' else 24)
            with self.lock:
                val = self.values.get(key)
                if val and val[0] > time.monotonic():
                    return val[1]
            raise Error(503, '书源暂未响应，请重新尝试')
        try:
            search = key[0] == 'search'
            # Search fan-out must not occupy the slots for reading and TOCs.
            gate = self.searches if search else self.work
            require(gate.acquire(timeout=2 if search else 3),
                    429 if search else 503, '书源繁忙，请稍后重试')
            try:
                data = load()
            finally:
                gate.release()
            size = len(pack(data))
            require(size < 6*1024*1024, 413, '目录或章节过大')
            with self.lock:
                prev = self.values.pop(key, None)
                if prev:
                    self.used -= prev[2]
                self.values[key] = (time.monotonic()+(180 if search else 480), data, size)
                self.used += size
                while self.used > 10*1024*1024 or len(self.values)>160:
                    self.used -= self.values.popitem(last=False)[1][2]
            return data
        finally:
            with self.lock:
                self.inflight.pop(key)
                mine.set()

class Library:
    def __init__(self, root, config, engine):
        self.root = Path(root)
        self.engine = engine
        self.key = bytes.fromhex(config['links'])
        self.codes = [bytes.fromhex(x) for x in config['users']]
        if len(self.key)!=32 or len(set(self.codes))!=2 or len(self.codes)!=2 or any(len(c)!=32 for c in self.codes):
            raise ValueError('reader credentials')
        self.sources = engine.sources()
        self.ids = set(r['id'] for r in self.sources)
        if self.ids != {rules.preset_id(i) for i in range(1, len(self.sources)+1)} or len(self.ids)<73:
            raise ValueError('unexpected source bundle')
        self.rates = Throttle()
        self.cache = PublicCache()
        self.search_pool = SearchPool()
        self.stream_slots = threading.BoundedSemaphore(4)
        self.sessions = self.root/'sessions.json'
        self.lock = threading.RLock()
        self.tokens = json.loads(self.sessions.read_bytes()) if self.sessions.exists() else {}
        for uid in (1, 2):
            self.load(uid)

    def open_session(self, code, ip, native=False):
        self.rates.allow(('code',ip), 12, 4)
        self.rates.allow(('code','*'), 80, 30)
        require(isinstance(code,str) and len(code)<80)
        code = re.sub(r'[\s-]', '', code).upper()
        digest = hashlib.sha256(code.encode()).digest()
        account = None
        for i, saved in enumerate(self.codes):
            if hmac.compare_digest(digest, saved):
                account = i+1
        require(account, 401, '阅读码不正确，请核对后重试')
        raw = secrets.token_urlsafe(32)
        sid = hashlib.sha256(raw.encode()).hexdigest()
        with self.lock:
            now = int(time.time())
            tokens = {k:v for k,v in self.tokens.items() if v[1] > now}
            prior = sorted((v[1],k) for k,v in tokens.items() if v[0]==account and (len(v)>3 and v[3])==native)
            for _,key in prior[:-9]:
                tokens.pop(key)
            tokens[sid] = [account,now+LIFE,self.codes[account-1].hex(),native]
            atomic(self.sessions, pack(tokens))
            self.tokens = tokens
        return account, raw

    def auth(self, cookie, close=False, native=False):
        sid = hashlib.sha256(cookie.encode()).hexdigest()
        with self.lock:
            v = self.tokens.get(sid)
            if v and bool(len(v)>3 and v[3])!=native:
                v=None
            if close:
                if v:
                    tokens = self.tokens.copy()
                    del tokens[sid]
                    atomic(self.sessions, pack(tokens))
                    self.tokens = tokens
                return
        require(v and v[1]>time.time() and v[2]==self.codes[v[0]-1].hex(),401,'请使用专属阅读码登录')
        return v[0]

    def stamp(self, uid, source, purpose, url, custom=None):
        if source not in self.ids:
            require(custom and source in custom,403)
            purpose += ":"+custom[source]["digest"]
        raw = url.encode()
        tag = mac(self.key, f'{uid}:{source}:{purpose}:'.encode()+raw)
        token = b64(raw)+'.'+b64(tag)
        require(len(token)<=4096, 422, '书源返回的链接过长')
        return token

    def unpack(self, uid, source, purpose, token, custom=None):
        require(isinstance(token,str) and len(token)<=4096 and re.fullmatch(r'[\w-]+\.[\w-]{43}', token, re.ASCII))
        try:
            url = base64.urlsafe_b64decode(token.split('.')[0]+'===').decode()
        except (UnicodeError, ValueError):
            raise Error(400, '链接无效') from None
        require(hmac.compare_digest(self.stamp(uid,source,purpose,url,custom), token),403,'请从自己的书架重新打开')
        return url

    def validate(self, uid, state, custom=None):
        require(isinstance(state,dict) and set(state)=={'shelf','settings'})
        items = state['shelf']
        require(isinstance(items,list) and len(items)<=1500 and isinstance(state['settings'],dict))
        hidden=state['settings'].get('hiddenSources',[])
        require(isinstance(hidden,list) and len(hidden)<=2000 and all(type(i) is int for i in hidden))
        seen = set()
        for book in items:
            require(isinstance(book,dict) and isinstance(book.get('id'),str) and 0<len(book['id'])<=128)
            require(book['id'] not in seen and isinstance(book.get('name'),str) and book['name'].strip())
            require(book['id'] not in ('__proto__','constructor','prototype'))
            seen.add(book['id'])
            sid=book.get('source')
            require(type(sid) is int and (sid in self.ids or (custom and sid in custom)))
            self.unpack(uid,sid,'book',book.get('url'),custom)
            require(isinstance(book.get('bookmarks',[]),list))
            for m in book.get('bookmarks',[]):
                require(isinstance(m,dict) and type(m.get('chapter')) is int)
                require(all(type(m.get(k,0)) is int for k in ('position','updated')))
                require(all(type(m.get(k,'')) is str for k in ('note','excerpt','title')))

    def load(self, uid):
        file = self.root/(str(uid)+'.json')
        try:
            data = json.loads(file.read_bytes())
        except FileNotFoundError:
            return dict(revision=0,state=dict(shelf=[],settings={}))
        require(type(data.get('revision')) is int and data['revision']>0, 503, '书架数据待恢复')
        cross.migrate_flags(data)
        self.validate(uid,data['state'],catalogue(data))
        return data

    def commit(self,uid,slot):
        self.validate(uid,slot['state'],catalogue(slot))
        slot.update(revision=slot['revision']+1,updated=int(time.time()))
        require(len(pack(slot['state']))<=2*1024*1024,413,'书架数据太大，请减少书签或藏书数量')
        obj=pack(slot)
        require(len(obj)<=MAX,413,'同步内容过大，原数据已保留')
        atomic(self.root/(str(uid)+'.json'),obj)

    def present(self,uid,data):
        return dict(user=LABELS[uid-1], sources=cross.summary(self.sources,catalogue(data)),
                    nativeSkipped=data.get('nativeSkipped',0),revision=data['revision'],state=data['state'])

    def session(self, uid):
        return self.present(uid,self.load(uid))

    def save(self, uid, body):
        self.rates.allow(('save',uid),80,100)
        new = body.get('state')
        with self.lock:
            cur = self.load(uid)
            self.validate(uid,new,catalogue(cur))
            version = body.get('revision')
            require(type(version) is int)
            if cur['state']==new:
                return dict(revision=cur['revision'])
            if version!=cur['revision']:
                raise Error(409,'另一台设备已更新书架',**self.present(uid,cur))
            require(not cur['state']['shelf'] or new['shelf'] or body.get('confirmEmpty') is True,409,
                    '请先同步书架再删除最后一本书')
            cur['state']=new
            self.commit(uid,cur)
            return dict(revision=cur['revision'])

    def add_rules(self,uid,body):
        self.rates.allow(('import',uid),10,10)
        new=body.get('rules')
        require(type(new) is list and 0<len(new)<=100,400,'一次可导入 1 至 100 条书源')
        with self.lock:
            data=self.load(uid)
            custom=catalogue(data)
            added,skipped=cross.append_sources(data,custom,new)
            if added:
                self.commit(uid,data)
            return dict(sources=cross.summary(self.sources,custom),added=added,skipped=skipped,
                        revision=data['revision'])

    def mobile(self,uid,body):
        self.rates.allow(('native',uid),40,50)
        version=body.get('revision')
        require(type(version) is int)
        with self.lock:
            data=self.load(uid)
            if body.get('probe') is True:
                return dict(unchanged=data['revision']==version)
            state=body.get('state')
            require(type(state) is dict and type(state.get('books')) is list and
                    type(state.get('sources',[])) is list)
            require(len(state['books'])<=1500 and len(state.get('sources',[]))<=1500,413,'同步条目过多')
            updated=deepcopy(data)
            result=cross.native_merge(self,uid,updated,catalogue(updated),state,version)
            require(len(pack(result))<8*1024*1024-256,413,'同步内容太大')
            if updated!=data:
                self.commit(uid,updated)
            return dict(revision=updated['revision'],**result)

    @staticmethod
    def keyword(key):
        require(isinstance(key,str))
        arg = ' '.join(key.split())
        require(0<len(arg)<=80 and not re.search(r'[\x00-\x1f\x7f]',arg))
        return arg

    def search_batch(self, uid, body, disconnected):
        ids = body.get('sources')
        require('source' not in body and type(ids) is list and 1 <= len(ids) <= MAX_BATCH)
        require(all(type(i) is int and i>0 for i in ids) and len(set(ids))==len(ids))
        term = self.keyword(body.get('key'))
        # Parse the reader's custom catalogue only once. A new request for an
        # older page may include a removed ID, which must fail in isolation.
        personal = catalogue(self.load(uid)) if not self.ids.issuperset(ids) else {}
        def lookup(sid):
            try:
                return dict(source=sid, **self.request(uid,'search',
                            dict(source=sid,key=term), imported=personal))
            except Error as exc:
                return dict(source=sid,status=exc.status,error=exc.payload['error'])
            except Exception:
                return dict(source=sid,status=503,error='该书源暂时不可用')
        return self.search_pool.stream(ids, lookup, disconnected)

    def request(self, uid, op, body, *, imported=None):
        if op=='session':
            return self.session(uid)
        if op=='save':
            return self.save(uid,body)
        if op=='import':
            return self.add_rules(uid,body)
        require(op in ('search','toc','chapter'),404)
        if op!='search':
            self.rates.allow((op,uid),42,60)
        source = body.get('source')
        require(type(source) is int and source>0)
        custom = {}
        if source not in self.ids:
            custom = imported if imported is not None else catalogue(self.load(uid))
        require(source in self.ids or source in custom)
        if op=='search':
            require(source not in cross.RETIRED,410,'该书源已从默认搜索移除，原书架仍可使用')
            # One search now automatically visits every enabled provider.
            # Allow four complete preset sweeps and one full personal set,
            # while retaining independent per-site and per-user limits.
            self.rates.allow(('site',uid,source),12,20)
            personal = source in custom
            quota = cross.MAX_CUSTOM if personal else 4*len(self.ids-cross.RETIRED)
            self.rates.allow((op,uid,personal),quota,quota)
            arg = self.keyword(body.get('key'))
        else:
            arg = self.unpack(uid, source, 'book' if op=='toc' else 'chapter',body.get('url'),custom)
        options={}
        cache_id=(op,source,arg)
        if source in custom:
            spec=custom[source]
            require(spec['web'],422,spec['reason'])
            options=dict(custom=spec['rule'])
            cache_id+=(uid,spec['digest'])
        try:
            raw = self.cache.get(cache_id,lambda:getattr(self.engine,op)(source,arg,**options))
        except self.engine.SourceError as exc:
            raise Error(502,str(exc)) from None
        def record(row, kind):
            value = dict(name=row['name'][:260],url=self.stamp(uid,source,kind,row['url'],custom))
            if kind=='book':
                value['author']=(row.get('author') or '')[:160]
            return value
        if op=='search':
            # Keep exact titles even when a source puts them after its first
            # 25 suggestions. Never change the shared cache in place.
            def title(value):
                text = unicodedata.normalize('NFKC', value).casefold()
                return ''.join(text.split()).strip('《》〈〉')
            key = title(arg)
            ranked = sorted(raw, key=lambda row: title(row['name']) != key)
            return dict(results=[record(row,'book') for row in ranked[:25]])
        if op=='toc':
            return dict(chapters=[record(row,'chapter') for row in raw])
        return dict(text=raw)
