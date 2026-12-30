"""A deliberately small declarative subset of MD3. No credentials or scripts.

Return a fresh projection, never a partially checked object from an upload.
We do not run a DNS lookup for an imported list. The transport pins a public
address at *every request*, including redirects, even after a rule was saved.
"""
from hashlib import sha256
from html import unescape
import json
import re
import unicodedata
from urllib.parse import unquote, urljoin, urlsplit

from .transport import SourceError, checked

_FIELDS = {
    'ruleSearch': ('bookList','name','bookUrl','author'),
    'ruleBookInfo': ('name','author','tocUrl','init'),
    'ruleToc': ('chapterList','chapterName','chapterUrl','nextTocUrl'),
    'ruleContent': ('content','nextContentUrl'),
}
_REQUIRED = {'bookList','name','bookUrl','chapterList','chapterName','chapterUrl','content'}
_LINKS = {'bookUrl','chapterUrl','tocUrl','nextTocUrl','nextContentUrl'}
_LISTS = {'bookList','chapterList','init'}
_DANGEROUS_FIELDS = re.compile(
    r'js(?:lib|code)?$|script|login|oauth|authoriz|password|token|secret|credentials?|webview|'
    r'(^|[_-])cookie|header|eventlistener|custombutton|homepagemodules|proxy|verification', re.I)
_ACTIVE = re.compile(
    r'@(?:js|put|set|get|result|encode|decode)\b|<(?:/?js\b|script\b|iframe\b)|'
    r'javascript:|data:|file:|blob:|intent:|vbscript:|webview|(?:^|[^a-z])(?:eval|function)\('
    r'|java\.|packages\.|(?:bearer|authorization|cookie)[:=]|(?:access|refresh)[_-]?token'
    r'|\\(?:u[0-9a-f]{4}|x[0-9a-f]{2})', re.I)
_DOMAIN = re.compile(r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}')
_BAD_SUFFIX = ('.local','.home','.lan','.localhost','.internal','.localdomain','.intranet',
               '.arpa','.onion','.invalid','.corp','.nip.io','.sslip.io','.localtest.me')
_ACTION = re.compile(
    r'(^|[./?&;=:_-])(?:login|signin|logout|auth|admin|captcha|private|account|payment|order|oauth|api[_-]?token|'
    r'signout|signup|registration|register|user|target|return|redir|url|subscribe|subscription|paywall|'
    r'pay|vip|recharge|buy|cart|checkout|password|secret|session|cookie|redirect|callback|'
    r'upload|delete|remove|update|submit|send|proxy|token|keytoken|access[_-]?key|signature|api[_-]?key|'
    r'auth[_-]?key|access[_-]?token|sid|phpsessid|sessionid|jsessionid|ticket|sign|sig|pwd|user[_-]?id|uid|passwd)'
    r'(?=[./?&;=:_-]|$)',re.I)
_SEARCH_PATH = re.compile(r'search|(?:^|/)(?:so|s|find|query|lookup|books?|novels?|sh|sousuo)(?:[./_-]|$)',re.I)
_KEYS = {
    'q','query','key','keyword','keywords','kw','k','name','title','bookname','author','word',
    's','wd','w','text','search','searchkey','searchword','search_key','keyboard','content',
}
_PARAMS = _KEYS | {
    'type','searchtype','search_type','field','classid','tbname','show','tempid','action','order',
    'submit','page','p','pg','pn','pageno','pageindex','size','pagesize','limit','offset',
    'mode','t','f','a','c','r','m','rd','entry','scope','from','by','sort','sorttype','channel',
}
# No :matches, ~=, user regular expressions, XPath execution, JavaScript,
# combinatorial pseudo classes, arbitrary field names, or URL replacements.
_SIMPLE = re.compile(r'[\w.#@!+ ,>:\-]+')
_ATTR = re.compile(r'''\[(?:href|class|id|title|itemprop|rel|role|name|property|type|data-[\w-]+)'''
                   r'''(?:[\^$*]?=["']?[\w.\-/:#=?]+["']?)?\]''',re.I)
_PSEUDO = re.compile(
    r':(?:(?:first|last|only)-child|(?:nth-child|nth-of-type|eq|lt|gt)\(-?\d{1,3}\)|'
    r'contains(?:Own)?\([\w\u3400-\u9fff ]{1,32}\)|(?:not|has)\([.#]?[\w-]{1,36}\))',re.I)
_LEAF = {'text','textNodes','ownText','html','title','alt','content','value','href'}


def _deny(message='书源含脚本、登录信息或受限地址，未导入'):
    raise SourceError('invalid_rule',message)


def _normalized(value):
    text=unicodedata.normalize('NFKC',value)
    for _ in range(3):
        s=unquote(unescape(text))
        if s==text:
            break
        text=s
    return text


def _safe_text(value, maximum):
    if not isinstance(value,str) or len(value)>maximum or re.search(
            r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]',value):
        _deny('书源字段无效或过长')
    simple=re.sub(r'\s+','',_normalized(value))
    if _ACTIVE.search(simple):
        _deny()
    return value.strip()


def _walk(raw):
    """Bound uploaded structure first, including discarded fields and comments."""
    budget=[256,32768]
    def visit(v,depth):
        budget[0]-=1
        if depth>5 or budget[0]<0:
            _deny('书源内容过于复杂')
        if isinstance(v,dict):
            for key,item in v.items():
                key=_safe_text(key,64)
                if _DANGEROUS_FIELDS.search(key) and item not in (None,'',False,{},[],'{}'):
                    _deny()
                visit(item,depth+1)
        elif isinstance(v,list):
            for item in v:
                visit(item,depth+1)
        elif isinstance(v,str):
            budget[1]-=len(v)
            if budget[1]<0:
                _deny('书源内容过长')
            _safe_text(v,8192)
            normalized=_normalized(v).replace('{{key}}','').replace('{{page}}','')
            if '{{' in normalized or '}}' in normalized:
                _deny()
        elif v is not None and type(v) not in (int,float,bool):
            _deny('书源字段类型无效')
    if not isinstance(raw,dict):
        _deny('请选择有效的 Legado 书源')
    visit(raw,0)


def _domain(url):
    try:
        parts=urlsplit(url)
        host=parts.hostname or ''
        if (parts.scheme!='https' or len(host)>253 or not _DOMAIN.fullmatch(host)
              or host.endswith(_BAD_SUFFIX) or host in ('nip.io','sslip.io','localtest.me')
              or host.split('.')[0] in ('localhost','metadata','local','intranet','internal')
              or parts.netloc.lower() not in (host,host+':443')):
            _deny('仅支持使用 HTTPS 的公开书源域名')
        return host
    except ValueError:
        _deny()


def _static_url(url):
    if re.search(r'[\s\x00-\x1f\x7f\\<>@{}\[\]#]',url):
        _deny()
    host=_domain(url)
    path=urlsplit(url).path
    if not re.fullmatch(r'(?:/[\w.~-]+)*/?',path,re.ASCII) or _ACTION.search(path):
        _deny()
    if urlsplit(url).query or '?' in url:
        _deny('书源标识应为不含查询参数的 HTTPS 地址')
    return checked({host},url).rstrip('/'),host


def _params(text):
    if not text:
        return
    pairs=text.split('&')
    if len(pairs)>14 or text.count('{{page}}')>1:
        _deny()
    for part in pairs:
        key,sep,value=part.partition('=')
        if not sep or key.lower() not in _PARAMS:
            _deny('搜索请求含不支持的参数')
        if value=='{{key}}' and key.lower() in _KEYS:
            continue
        if value=='{{page}}' and key.lower() in ('page','p','pg','pn','pageno','pageindex'):
            continue
        if not re.fullmatch(r'[\w.\-,]{0,32}',value) or _ACTION.search(value):
            _deny()
        if key.lower()=='action' and value not in ('search','find','query'):
            _deny()
        if key.lower() in ('size','pagesize','limit','offset') and (not value.isascii() or not value.isdigit() or int(value)>100):
            _deny('单次请求的条数过多')


def _options(raw):
    def pairs(items):
        if len(items)!=len(dict(items)):
            _deny()
        return dict(items)
    try:
        opts=json.loads(raw,object_pairs_hook=pairs)
    except (ValueError,RecursionError):
        _deny('搜索请求参数不是合法的 JSON')
    if (not isinstance(opts,dict) or set(opts)-{'charset','method','body'}
            or not all(isinstance(v,str) for v in opts.values())):
        _deny()
    method=opts.get('method','GET').upper()
    charset=opts.get('charset','utf-8').lower()
    if charset not in ('gbk','gb18030','gb2312','utf8','utf-8') or method not in ('GET','POST'):
        _deny('不支持此书源的编码或请求方式')
    out={}
    if method=='POST':
        body=opts.get('body','')
        if len(body)>512 or body.count('{{key}}')!=1:
            _deny()
        _params(body)
        out.update(method='POST',body=body)
    elif 'body' in opts:
        _deny()
    if charset not in ('utf8','utf-8'):
        out['charset']=charset
    return out


def _search(value,base,host):
    if not value:
        return '',False
    value=_safe_text(value,1600)
    split=re.split(r',\s*(?=\{(?!\{))',value,maxsplit=1)
    opts=_options(split[1]) if len(split)>1 else {}
    target=split[0].strip()
    if (not target or target.startswith('//') or re.search(r'[\s\\@#<>%]',target)
            or '..' in target or target.count('{{key}}')+opts.get('body','').count('{{key}}')!=1
            or target.count('{{page}}')>1):
        _deny('搜索地址必须使用单个 {{key}} 关键词')
    try:
        if urlsplit(target).scheme and not target.lower().startswith('https://'):
            _deny()
        url=urljoin(base+'/',target)
        if _domain(url)!=host:
            _deny('搜索地址必须与书源同域')
        parts=urlsplit(url)
    except ValueError:
        _deny()
    path=parts.path.replace('{{key}}','term').replace('{{page}}','1')
    if (not re.fullmatch(r'/[\w.~/\-]{0,260}',path,re.ASCII) or _ACTION.search(path)
            or path.startswith('//') or '//' in path):
        _deny()
    _params(parts.query)
    if not _SEARCH_PATH.search(path) and (opts.get('body') or '{{key}}' not in parts.query):
        _deny('只允许公开的书名搜索请求')
    result='https://'+host+parts.path+('?' + parts.query if parts.query else '')
    if opts:
        result+=','+json.dumps(opts,ensure_ascii=False,separators=(',',':'))
    if len(result)>1600:
        _deny('搜索请求过长')
    return result,'body' not in opts


def _active(expr,field):
    """Return true only for a narrow, non-programmable Jsoup expression."""
    branches=expr.split('||')
    if len(branches)>3 or '##' in expr or any(not x.strip() for x in branches):
        return False
    for part in branches:
        piece=part.strip()
        if field in _LISTS:
            if piece.startswith(('+','-')):
                piece=piece[1:].strip()
        else:
            prefix,_,leaf=piece.rpartition('@')
            if leaf not in (_LEAF if field not in _LINKS else {'href','value'}):
                return False
            piece=prefix
            if not piece:
                continue
        if piece.lower().startswith('@css:'):
            piece=piece[5:]
        if (not piece or len(piece)>190 or piece.count('@')>5 or piece.count('>')>5
                or piece.count(',')>2 or piece.count(' ')>12 or piece.startswith('/')):
            return False
        if piece.count('(')>2 or piece.count('[')>4:
            return False
        piece=_PSEUDO.sub('x',piece)
        piece=_ATTR.sub('x',piece)
        if (not piece or not _SIMPLE.fullmatch(piece) or re.search(r':(?!-?\d{1,3}\b)',piece)
                or any(s in piece for s in ('@@','##','//','..'))):
            return False
    return True


def import_rule(raw):
    """Sanitize and classify a single uploaded text source without network I/O."""
    _walk(raw)
    if type(raw.get('bookSourceType',0))!=int or raw.get('bookSourceType',0)!=0:
        _deny('只支持小说文字书源')
    name=_safe_text(raw.get('bookSourceName',''),90)
    if not name or re.search(r'[<>@{}\r\n]',name):
        _deny('请填写有效的书源名称')
    base,host=_static_url(_safe_text(raw.get('bookSourceUrl',''),360))
    search,get_only=_search(raw.get('searchUrl'),base,host)
    rule=dict(bookSourceName=name,bookSourceUrl=base,bookSourceType=0,
              enabledCookieJar=False,enabledExplore=False,searchUrl=search)
    web=bool(search)
    android=get_only
    for group,fields in _FIELDS.items():
        section=raw.get(group) or {}
        if not isinstance(section,dict):
            _deny('书源选择器格式不正确')
        block={}
        for field in fields:
            value=section.get(field)
            if value in ('',None):
                if group!='ruleBookInfo' and field in _REQUIRED:
                    web=False
                continue
            expr=_safe_text(value,460)
            if not expr or re.search(r'[\r\n{}]',expr) or '{{' in _normalized(expr):
                _deny()
            if re.search(r'(?i)(?:https?|wss?|ftp):|(^|[\s=])//[a-z0-9.-]+\.[a-z]{2,}/',expr):
                _deny()
            if not _active(expr,field):
                web=False
            if field in _LINKS and any(x.strip().split('@')[-1]!='href' for x in expr.split('||')):
                android=False
            if (len(expr)>220 or _ACTION.search(expr) or '@css:' in expr.lower() or '||' in expr or field=='init'
                    or '(' in expr or ')' in expr or ',' in expr):
                android=False
            block[field]=expr
        rule[group]=block
    if not any(rule[k] for k in _FIELDS):
        _deny('书源没有阅读规则')
    android=bool(web and android)
    reason='' if web else '本书源使用了暂不支持的解析方式，仅存档'
    digest=sha256(json.dumps(rule,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()).hexdigest()
    return dict(name=name,host=host,url=base,digest=digest,rule=rule,
                web=web,android=android,reason=reason)


class ScopedHosts(frozenset):
    """Apply extra restrictions to every untrusted link, even redirects."""
    @staticmethod
    def validate(url):
        normalized=_normalized(_safe_text(url,3000))
        try:
            parts=urlsplit(normalized)
        except ValueError:
            _deny('只能同步公开阅读地址')
        query=re.sub(r'\border=[0-9]+(?:\b|$)', '', parts.query)
        if ('//' in normalized.partition('://')[2] or re.search(r'[\x00-\x1f\x7f{}\\<>@#]',normalized) or _ACTION.search(parts.path)
                or _ACTION.search('?'+query)
                or re.search(r'(?i)(^|&)(?:target|url|callback|return|redir|redirect_uri)=',query)
                or '://' in normalized.partition('://')[2] or re.search(r'(?i)%[a-f0-9]{2}',normalized)):
            _deny('只能同步公开阅读地址')


def public_link(hosts,url):
    if not isinstance(url,str) or not url or len(url)>3000 or '#' in url:
        _deny('只能同步公开阅读地址')
    normalized=checked(hosts,url)
    ScopedHosts.validate(normalized)
    return normalized
