"""Bounded HTTPS transport for the pinned app catalogue and validated per-user domains."""
import codecs
import http.client
import ipaddress
import json
import re
import socket
import ssl
import threading
import time
import zlib
from urllib.parse import quote, quote_plus, unquote, urljoin, urlsplit, urlunsplit

MAX_PAGE = 2_600_000
_DNS = threading.BoundedSemaphore(8)
_TLS = ssl.create_default_context()
_TLS.set_alpn_protocols(['http/1.1'])
_PRIVATE_PAGE = re.compile(
    r'(?:^|[/;?&=])(?:vip|pay|buy|order|account|user|signin|login|register|oauth|logout|'
    r'subscribe|subscription|token|keytoken|checkout|recharge|paywall|captcha|signup)'
    r'(?=[.\-_/;?&=]|$)', re.IGNORECASE)


class SourceError(Exception):
    """Stable UI-safe text, never include a URL, credentials or provider response."""
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def remaining(deadline):
    seconds = deadline - time.monotonic()
    if seconds <= 0:
        raise SourceError('timeout', '书源响应超时，请稍后重试')
    return seconds


def search_request(rule, key):
    if (not isinstance(key, str) or not key.strip() or len(key)>100 or
            re.search(r'[\x00-\x1f\x7f\ud800-\udfff]', key) or key.strip() in ('.', '..')):
        raise SourceError('bad_query', '请填写有效的书名或作者')
    key = key.strip()
    spec, sep, raw = rule['searchUrl'].partition(',{')
    opts = json.loads('{'+raw) if sep else {}
    charset = opts.get('charset','utf-8').lower()
    parts = urlsplit(spec)
    def expand(s, enc):
        return s.replace('{{page}}','1').replace('{{key}}',enc)
    try:
        path = expand(parts.path, quote(key, safe=''))
        query = expand(parts.query, quote(key, safe='', encoding=charset))
        body = None
        if opts.get('method')=='POST':
            encoded = []
            for token in opts['body'].split('&'):
                item = '='.join(quote_plus(expand(part, key),safe='*',encoding=charset)
                                for part in token.split('=',1))
                encoded.append(item)
            body = '&'.join(encoded).encode('ascii')
    except UnicodeError:
        raise SourceError('encoding', '书名中有此书源不支持的字符') from None
    return urlunsplit(parts._replace(path=path, query=query)), body, charset


def _blocked():
    raise SourceError('restricted', '此链接不属于书源的公开阅读范围')


def checked(hosts, url, base=None):
    if not isinstance(url, str) or not url or len(url)>3072 or re.search(r'[\x00-\x20\x7f\\\ud800-\udfff]',url):
        _blocked()
    if url.startswith('#'):
        _blocked()
    try:
        u = urlsplit(urljoin(base,url) if base else url)
        host = u.hostname
        if (u.scheme!='https' or host not in hosts or u.netloc.lower() not in (host,host+':443')
                or u.port not in (None,443) or u.path.startswith('//')):
            _blocked()
        # Reject encoded control characters and private/account paths on every hop.
        path = u.path
        for _ in range(2):
            path = unquote(path)
            if ('\\' in path or re.search(r'(?:^|/)\.{1,2}(?:/|$)|[\x00-\x1f\x7f]', path)
                    or _PRIVATE_PAGE.search(path)):
                _blocked()
        if _PRIVATE_PAGE.search('?'+re.sub(r'\border=[0-9]+(?:\b|$)', '', unquote(u.query))) or re.search(r'%0[ad]',u.query,re.I):
            _blocked()
        normalized = urlunsplit(('https', host,
                           quote(u.path or '/',safe="/:@!$&'()*+,;=-._~%"),
                           quote(u.query,safe="/?:@!$&'()*+,;=-._~%"),''))
        if len(normalized)>3000:
            _blocked()
        if hasattr(hosts, "validate"):
            hosts.validate(normalized)
        return normalized
    except (UnicodeError,ValueError):
        _blocked()


def _public(address):
    ip = ipaddress.ip_address(address)
    if (not ip.is_global or ip.is_multicast or ip.is_unspecified or ip.is_loopback
            or ip.is_reserved or ip.is_link_local):
        return False
    if ip.version==6:
        # Only ordinary global unicast. Reject translation / transition prefixes.
        return (ip in ipaddress.ip_network('2000::/3') and not ip.ipv4_mapped and not ip.sixtofour
                and not ip.teredo and ip not in ipaddress.ip_network('2001::/23'))
    # Old Python releases classify some limited-use IPv4 addresses as public.
    return ip not in ipaddress.ip_network('192.0.0.0/24') and ip not in ipaddress.ip_network('192.88.99.0/24')


def _resolve(host, deadline):
    if not _DNS.acquire(timeout=min(0.5,remaining(deadline))):
        raise SourceError('busy','书源正忙，请稍后再试')
    result = []
    done = threading.Event()
    def lookup():
        try:
            result.extend(socket.getaddrinfo(host,443,type=socket.SOCK_STREAM))
        except OSError:
            pass
        finally:
            _DNS.release()
            done.set()
    threading.Thread(target=lookup,daemon=True).start()
    if not done.wait(min(3,remaining(deadline))) or not result:
        raise SourceError('dns','书源域名暂时无法解析')
    for family,kind,proto,_,addr in result:
        if (family not in (socket.AF_INET,socket.AF_INET6) or addr[1]!=443 or
                not _public(addr[0]) or '%' in addr[0]):
            _blocked()
    return sorted(result,key=lambda v:v[0]!=socket.AF_INET)


def _dial(host, deadline):
    for family,kind,proto,_,addr in _resolve(host,deadline)[:4]:
        try:
            # Connect directly to this previously checked sockaddr. Do not let a
            # client library or environment proxy perform a second resolution.
            with socket.socket(family, kind, proto) as raw:
                raw.settimeout(min(2.5,remaining(deadline)))
                raw.connect(addr)
                return _TLS.wrap_socket(raw,server_hostname=host)
        except ssl.SSLCertVerificationError:
            raise SourceError('tls','无法验证书源证书') from None
        except OSError:
            continue
    raise SourceError('connect','暂时无法连接书源')


def _request(url, body, deadline):
    u = urlsplit(url)
    target = u.path + ('?'+u.query if u.query else '')
    headers = {'Connection':'close','Accept-Encoding':'gzip','Accept':'text/html,application/xhtml+xml',
               'User-Agent':'Mozilla/5.0 (compatible; ZhiChiReader/1.0)'}
    if body is not None:
        headers['Content-Type']='application/x-www-form-urlencoded'
    conn = http.client.HTTPSConnection(u.hostname,443,context=_TLS)
    try:
        with _dial(u.hostname,deadline) as stream:
            conn.sock = stream
            stream.settimeout(min(6,remaining(deadline)))
            # Ensure a trickling response cannot extend the wall-clock budget.
            def interrupt():
                try:
                    stream.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass
            timer=threading.Timer(remaining(deadline),interrupt)
            timer.daemon=True
            timer.start()
            try:
                conn.request('POST' if body is not None else 'GET', target, body, headers)
                with conn.getresponse() as response:
                    raw = response.read(MAX_PAGE+1) if response.status==200 else b''
                    remaining(deadline)
                    return response.status, response.headers, raw
            finally:
                timer.cancel()
    except (OSError, http.client.HTTPException, ValueError):
        raise SourceError('network','书源暂时没有响应') from None
    finally:
        conn.close()


def decode(raw,content_type,charset):
    if raw.startswith(codecs.BOM_UTF8):
        return raw.decode('utf-8-sig','replace')
    if raw.startswith((codecs.BOM_UTF16_BE,codecs.BOM_UTF16_LE)):
        return raw.decode('utf-16','replace')
    header=re.search(r"""charset\s*=\s*['"]?([\w-]+)""",content_type,re.I)
    meta=re.search(br"""(?:<meta[^>]*charset|<\?xml[^>]*encoding)\s*=\s*['"]?([\w-]+)""", raw[:8192],re.I)
    candidates=[header[1] if header else '',meta[1].decode('ascii','ignore') if meta else '',
                'utf-8',charset,'gb18030','big5']
    seen=set()
    for name in candidates:
        name=(name or '').lower()
        if name in ('gb2312','gbk','cp936','gb_2312','x-gbk','gb18030'):
            name='gb18030'
        if name in ('utf8','utf_8'):
            name='utf-8'
        if name not in ('utf-8','gb18030','big5','big5-hkscs') or name in seen:
            continue
        seen.add(name)
        try:
            return raw.decode(name)
        except UnicodeDecodeError:
            pass
    return min((raw.decode(n,'replace') for n in seen),key=lambda t:t.count('�'))


def fetch(hosts, url, deadline, body=None, charset='utf-8'):
    url = checked(hosts,url)
    for _ in range(4):
        remaining(deadline)
        status,headers,raw=_request(url,body,deadline)
        if status in (301,302,303,307,308):
            nxt=checked(hosts, headers.get('Location'), url)
            if status in (301,302,303):
                body=None
            elif body and urlsplit(nxt).hostname!=urlsplit(url).hostname:
                _blocked()
            url=nxt
            continue
        if status!=200:
            if status in (401,403,429):
                raise SourceError('restricted','书源限制访问，请稍后再试或切换书源')
            raise SourceError('upstream','书源暂时不可用')
        if len(raw)>MAX_PAGE:
            raise SourceError('large','书源返回的页面过大')
        kind=headers.get('Content-Type','text/html')
        if not kind.lower().startswith(('text/html','application/xhtml+xml','text/plain')):
            raise SourceError('type','书源页面格式不支持')
        encoding=headers.get('Content-Encoding','identity').strip().lower()
        if encoding in ('gzip','x-gzip'):
            # Enforce the original size ceiling during expansion. Validate the
            # checksum and reject incomplete, concatenated or trailing payloads.
            try:
                unpack=zlib.decompressobj(16+zlib.MAX_WBITS)
                raw=unpack.decompress(raw,MAX_PAGE+1)
            except zlib.error:
                raise SourceError('type','书源压缩页面损坏') from None
            if len(raw)>MAX_PAGE:
                raise SourceError('large','书源返回的页面过大')
            if not unpack.eof or unpack.unused_data or unpack.unconsumed_tail:
                raise SourceError('type','书源压缩页面不完整')
            remaining(deadline)
        elif encoding not in ('identity',''):
            raise SourceError('type','书源页面格式不支持')
        page=decode(raw,kind,charset)
        if re.search(r'(?i)<title[^>]*>[^<]*(?:验证码|人机验证|请先登录|安全验证|Just a moment|Access denied)',page):
            raise SourceError('restricted','书源要求登录或验证')
        return page,url
    raise SourceError('redirect','书源跳转次数过多')
