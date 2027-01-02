"""Loopback-only service behind the trusted HTTPS front end. No access logs."""
import select
import time
import gzip, json, mimetypes, os, sys, threading, re, hashlib
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from http.cookies import SimpleCookie, CookieError
from urllib.parse import urlsplit
from ipaddress import ip_address

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE))
from cross import LABELS
from reader import COOKIE, LIFE, MAX, Error, Library, require, pack
import engine

PUBLIC = Path(os.environ.get('READER_FRONTEND',BASE/'public'))
ASSET = re.compile(r'assets/[A-Za-z0-9_.-]+\.(?:css|js|ico|svg|jpg|jpeg|png|webp|woff2?|ttf)')
FILES = ('index.html','icon-180.png',
         'icon-192.png','icon-512.png','manifest.webmanifest','sw.js')
CSP = ("default-src 'none'; img-src 'self' data:; connect-src 'self'; script-src 'self'; "
       "style-src 'self' 'unsafe-inline'; font-src 'self' data:; manifest-src 'self'; worker-src 'self'; "
       "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")

class Handler(BaseHTTPRequestHandler):
    server_version = 'Reader'
    sys_version = ''
    def log_message(self, *args):
        pass

    def reply(self, status, body, mime='application/json; charset=utf-8', cookie=None):
        if type(body) is not bytes:
            body = pack(body)
        self.send_response(status)
        self.send_header('Content-Type',mime)
        if status==200 and self.path in self.server.compressed:
            self.send_header('Vary','Accept-Encoding')
            if 'gzip' in self.headers.get('Accept-Encoding','').split(','):
                body=self.server.compressed[self.path]
                self.send_header('Content-Encoding','gzip')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store' if mime.startswith('application/json') else 'no-cache')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',CSP)
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('Permissions-Policy','camera=(), microphone=(), geolocation=()')
        if cookie is not None:
            self.send_header('Set-Cookie', f'{COOKIE}={cookie}; Path=/read/; Secure; HttpOnly; SameSite=Strict; Max-Age={LIFE if cookie else 0}')
        if status==308:
            self.send_header('Location','/read/')
        self.end_headers()
        if self.command!='HEAD':
            self.wfile.write(body)

    def route(self):
        h = self.headers
        path = self.path
        require(len(h.get_all('Host',[]))==1 and h.get('Host')==self.server.host,403,'请从阅读入口打开')
        require(not h.get_all('Transfer-Encoding'),400)
        if self.command in ('GET','HEAD'):
            if path in ('/read','/'):
                return self.reply(308,b'')
            if path in self.server.files:
                return self.reply(200,*self.server.files[path])
            require(path=='/read/api/session' and self.command=='GET',404,'没有这个页面')
        require(re.fullmatch(r'/read/api/(session|link|unlink|sync|import|login|logout|save|search|toc|chapter)',path),404,'没有这个页面')
        require(h.get('Sec-Fetch-Site','same-origin') in ('none','same-origin'),403,'请从阅读入口打开')
        require(h.get('Origin',self.server.origin)==self.server.origin,403,'请从阅读入口打开')
        lib = self.server.lib
        op = path.rsplit('/',1)[1]
        payload = {}
        if self.command=='POST':
            require(op!='session',405)
            require(h.get('X-Reader')=='1' and h.get_content_type()=='application/json' and
                    h.get('Origin')==self.server.origin,403,'请从阅读入口打开')
            require(len(h.get_all('Content-Length',[]))==1 and h['Content-Length'].isdigit())
            length = int(h['Content-Length'])
            caps={'save':2097408,'import':1572864,'sync':8388608}
            require(0 < length <= caps.get(op,16384),413,'提交的数据过大')
            if op in ('sync','unlink'):
                token=h.get('X-Reader-Native','')
                require(re.fullmatch(r'[a-zA-Z0-9_-]{43}',token),401)
                uid=lib.auth(token,native=True)
            if op in ('save','import'):
                header=SimpleCookie()
                try:
                    header.load(h.get('Cookie',''))
                except CookieError:
                    pass
                lib.auth(header[COOKIE].value if COOKIE in header else '')
            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw.decode('utf-8'))
                pack(payload)
            except (ValueError, UnicodeError, RecursionError):
                raise Error(400,'提交的数据格式有误') from None
            require(isinstance(payload,dict))
        ip = str(ip_address(h.get('X-Reader-Addr',self.client_address[0])))
        if op=='link':
            uid,token=lib.open_session(payload.get('code'),ip,native=True)
            return self.reply(200,dict(user=LABELS[uid-1],token=token))
        if op=='unlink':
            lib.auth(token,close=True,native=True)
            return self.reply(200,{})
        if op=='sync':
            return self.reply(200,lib.mobile(uid,payload))
        if op=='login':
            uid, session = lib.open_session(payload.get('code'),ip)
            return self.reply(200,lib.session(uid),cookie=session)
        jar = SimpleCookie()
        try:
            jar.load(h.get('Cookie',''))
        except CookieError:
            pass
        token = jar[COOKIE].value if COOKIE in jar else ''
        if op=='logout':
            lib.auth(token,close=True)
            return self.reply(200,{},cookie='')
        uid = lib.auth(token)
        if op=='search' and 'sources' in payload:
            return self.search_stream(lib,uid,payload)
        return self.reply(200,lib.request(uid,op,payload))

    def search_stream(self,lib,uid,payload):
        # The gateway closes the upstream connection when a query is
        # cancelled. Stop dispatching work even while all sites are slow.
        last_write = time.monotonic()
        def disconnected():
            nonlocal last_write
            if select.select([self.connection],[],[],0)[0]:
                return True
            # WebKit can buffer the final bytes of an open response. A blank
            # line flushes the last result while we wait on a slow provider.
            if time.monotonic()-last_write >= .26:
                self.wfile.write(b' ' * 256 + b'\n')
                last_write = time.monotonic()
            return False
        require(lib.stream_slots.acquire(blocking=False),429,'正在搜书，请稍后再试')
        try:
            rows=lib.search_batch(uid,payload,disconnected)
            # The loopback service speaks HTTP/1.0. EOF terminates the body,
            # and the HTTPS gateway forwards each line as it becomes available.
            self.close_connection=True
            self.send_response(200)
            self.send_header('Content-Type','application/x-ndjson; charset=utf-8')
            self.send_header('Cache-Control','no-store, no-transform')
            self.send_header('X-Content-Type-Options','nosniff')
            self.send_header('Cross-Origin-Resource-Policy','same-origin')
            self.send_header('Content-Security-Policy',CSP)
            self.send_header('Connection','close')
            self.end_headers()
            try:
                self.wfile.write(b'\n')
                for row in rows:
                    self.wfile.write(pack(row)+b'\n')
                    last_write = time.monotonic()
            except (ConnectionError,TimeoutError):
                pass
            except Exception as exc:
                # Never send a second status line or expose partial book data.
                print('reader stream stopped:',type(exc).__name__,file=sys.stderr,flush=True)
            finally:
                rows.close()
        finally:
            lib.stream_slots.release()

    def do_GET(self):
        try:
            self.route()
        except Error as exc:
            self.reply(exc.status,exc.payload)
        except (ConnectionError,TimeoutError):
            pass
        except Exception as exc:
            print('reader request failed:',type(exc).__name__,file=sys.stderr,flush=True)
            self.reply(503,{'error':'服务暂时不可用，请稍后再试'})
    do_HEAD = do_POST = do_GET

class Service(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 32
    def __init__(self, port, origin, lib):
        self.host = urlsplit(origin).netloc
        self.origin,self.lib = origin,lib
        self.workers = threading.BoundedSemaphore(22)
        self.files = {}
        names=[name for name in (*FILES,'favicon.ico') if (PUBLIC/name).is_file()]
        names+=sorted('assets/'+f.name for f in (PUBLIC/'assets').glob('*')
                      if f.is_file() and not f.is_symlink() and ASSET.fullmatch('assets/'+f.name))
        for name in names:
            mime = {'.webmanifest':'application/manifest+json','.js':'text/javascript'}.get(
                Path(name).suffix,mimetypes.guess_type(name)[0] or 'application/octet-stream')
            if mime.startswith('text/'):
                mime += '; charset=utf-8'
            self.files['/read/'+name] = ((PUBLIC/name).read_bytes(),mime)
        self.files['/read/'] = self.files['/read/index.html']
        version = hashlib.sha256(b''.join(x[0] for x in self.files.values())).hexdigest()[:16].encode()
        if '/read/sw.js' in self.files:
            js, mime = self.files['/read/sw.js']
            self.files['/read/sw.js'] = (js.replace(b'__READER_REVISION__',version),mime)
        self.compressed={k:gzip.compress(b,compresslevel=6,mtime=0)
                         for k,(b,m) in self.files.items() if len(b)>900 and
                         (m.startswith('text/') or m.startswith('image/svg'))}
        super().__init__(('127.0.0.1',port),Handler)

    def process_request(self, sock, addr):
        sock.settimeout(12)
        if not self.workers.acquire(blocking=False):
            return self.shutdown_request(sock)
        try:
            super().process_request(sock,addr)
        except BaseException:
            self.workers.release()
            raise

    def process_request_thread(self,*args):
        try:
            super().process_request_thread(*args)
        finally:
            self.workers.release()

    def handle_error(self,*args):
        pass

if __name__=='__main__':
    os.umask(0o077)
    origin = os.environ['READER_ORIGIN']
    if not re.fullmatch(r'https://[A-Za-z0-9.-]+(:[0-9]{1,5})?',origin):
        raise SystemExit('Invalid HTTPS endpoint')
    config=json.loads((Path(os.environ['CREDENTIALS_DIRECTORY'])/'access.json').read_bytes())
    library=Library(os.environ['STATE_DIRECTORY'],config,engine)
    Service(9318,origin,library).serve_forever()
