import http.client, json, secrets, sys, threading, time, hashlib, tempfile, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import serve, reader, engine
class Stub:
    SourceError=engine.SourceError
    sources = staticmethod(engine.sources)
    def search(self,source,q):
        return [dict(name='书',author='作者',url='https://m.jjwxc.net/book2/555')]
    def toc(self,i,u):return [dict(name='章节一',url=u+'/1')]
    def chapter(self,i,u):return '合成正文'

class Case(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root=tempfile.TemporaryDirectory()
        cls.keys=[secrets.token_hex(8).upper() for _ in range(2)]
        cls.config=dict(users=[hashlib.sha256(k.encode()).hexdigest()for k in cls.keys],links=secrets.token_hex(32))
        cls.lib=reader.Library(cls.root.name,cls.config,Stub())
        # These API-only fixtures also run before the Vue bundle is built.
        cls.original=serve.PUBLIC
        serve.PUBLIC=Path(cls.root.name)
        (serve.PUBLIC/'index.html').write_bytes(b'<title>test</title>')
        try:
            cls.s=serve.Service(0,'https://localhost',cls.lib)
        finally:
            serve.PUBLIC=cls.original
        cls.th=threading.Thread(target=cls.s.serve_forever,daemon=True)
        cls.th.start()
    @classmethod
    def tearDownClass(cls):
        cls.s.shutdown()
        cls.s.server_close()
        cls.th.join()
        cls.root.cleanup()
    def api(self,path,body=None,cookie='',status=200,h=None):
        c=http.client.HTTPConnection('127.0.0.1',self.s.server_port,timeout=4)
        headers={'Host':'localhost','Cookie':cookie,'Origin':'https://localhost','X-Reader':'1','Content-Type':'application/json'}
        if h:headers.update(h)
        c.request('GET' if body is None else 'POST','/read/api/'+path,None if body is None else reader.pack(body),headers)
        r=c.getresponse()
        self.assertEqual(r.status,status,path)
        data=json.loads(r.read())
        self.assertEqual(r.getheader('Cache-Control'),'no-store')
        if path=='login' and r.status==200:
            t=r.getheader('Set-Cookie')
            self.assertTrue('HttpOnly' in t and 'Secure' in t and 'SameSite=Strict' in t)
            data['cookie']=t.split(';')[0]
        c.close()
        return data
    def test_search_budget_is_per_catalogue_and_per_reader(self):
        with tempfile.TemporaryDirectory() as directory:
            class Public(Stub):
                def search(self,source,q):
                    return []
            lib=reader.Library(directory,self.config,Public())
            active=sorted(lib.ids-reader.cross.RETIRED)
            self.assertEqual(len(active),41)
            for user in (1,2):
                for title in ('新书一','新书二','新书三','新书四'):
                    for sid in active:
                        self.assertEqual(lib.request(user,'search',dict(key=title,source=sid)),dict(results=[]))
            # An abusive loop on one site cannot consume a whole reader's budget.
            lib.rates=reader.Throttle()
            for i in range(12):
                lib.request(1,'search',dict(key=str(i),source=active[0]))
            with self.assertRaises(reader.Error) as error:
                lib.request(1,'search',dict(key='extra',source=active[0]))
            self.assertEqual(error.exception.status,429)
            lib.request(2,'search',dict(key='other',source=active[0]))
            lib.request(1,'search',dict(key='more',source=active[1]))

    def test_auth(self):
        self.api('login',dict(code='bad'),status=401)
        self.api('login',dict(code=self.keys[0]),status=403,h={'Origin':'https://unrelated.invalid'})
        self.api('login',dict(code=self.keys[0]),status=403,h={'X-Reader':'0'})
        self.api('search',dict(key='a',source=1),status=401)
        self.api('session',status=401)
        self.api('session',status=403,h={'Host':'untrusted.example'})
    def test_loop(self):
        code=self.keys[0].lower()
        u=self.api('login',dict(code=code[:4]+'-'+code[4:]))
        c=u['cookie'];self.assertEqual(len(u['sources']),len(engine.sources()))
        c2=self.api('login',dict(code=self.keys[1]))['cookie']
        self.assertNotEqual(u['user'],self.api('session',cookie=c2)['user'])
        self.api('toc',dict(source=1,url='https://bad.invalid'),c,400)
        self.api('search',dict(source=True,key='A'),c,400)
        r=self.api('search',dict(key='a',source=1),c)['results'][0]
        b=dict(source=1,url=r['url'])
        self.api('toc',b,c2,403)
        self.api('toc',dict(b,source=2),c,403)
        self.api('chapter',b,c,403)
        i=self.api('toc',b,c)['chapters'][0]
        self.assertEqual(self.api('chapter',dict(source=1,url=i['url']),c)['text'],'合成正文')
        a=dict(revision=0,state=dict(shelf=[dict(b,id='b',name='书',progress=.52)],settings={'size':22}))
        self.assertEqual(self.api('save',a,c)['revision'],1)
        self.assertEqual(self.api('save',a,c)['revision'],1)
        self.api('save',a,c2,403)
        empty=dict(revision=0,state=dict(shelf=[],settings={}))
        conflict=self.api('save',empty,c,409)
        self.assertEqual(conflict['state'],a['state'])
        self.assertEqual(self.api('session',cookie=c2)['state']['shelf'],[])
        self.api('save',dict(empty,revision=1),c,409)
        again=reader.Library(self.root.name,self.config,Stub())
        self.assertEqual(again.session(1)['state'],a['state'])
        self.assertEqual(again.auth(c.split('=')[1]),1)
        self.api('save',dict(empty,revision=1,confirmEmpty=True),c)
        self.api('logout',{},c)
        self.api('session',cookie=c,status=401)
if __name__=='__main__':unittest.main()
