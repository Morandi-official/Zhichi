"""Pinned MD3 search, book catalogue and chapter extraction.

The HTTP tier must sign and bind returned links to their source ID and purpose.
User rules are untrusted and revalidated on every lookup. Include the user
and the rule digest in cache keys and URL signatures for imported sources.
"""
from collections import deque
from hashlib import sha256
import html as entities
import json
from pathlib import Path
import re
import time
from urllib.parse import urlsplit

from .custom import import_rule, public_link, ScopedHosts
from .parser import evaluate
from .transport import SourceError, checked, fetch, remaining, search_request

__all__ = ['sources','search','toc','chapter','SourceError','import_rule','validate_link']
DIGEST = 'e932fcba5e61e80d80e9237f89a4c0a2aeaf1897116d8c2e487b3ba08431912d'


def _load():
    data = Path(__file__).with_name('sources.json').read_bytes()
    if sha256(data).hexdigest() != DIGEST:
        raise RuntimeError('Reader catalogue does not match the signed Android release')
    return json.loads(data)


# 1..73 and 74..573 are part of existing signed links and can never
# be reassigned. Only Android's on-disk ordinal is contiguous.
LEGACY_COUNT = 73
EXTRA_FIRST = 1001
def preset_id(ordinal):
    return ordinal if ordinal <= LEGACY_COUNT else EXTRA_FIRST + ordinal - LEGACY_COUNT - 1

_RULES = {preset_id(i): row for i, row in enumerate(_load(), 1)}
# No wildcard subdomains. These sites use one host for search and another for books.
_PEERS = {2:{'www.sudugu520.com'},5:{'www.kanxiaoshuo.org'},
          22:{'wap.x36sfw.com'},28:{'z.jiugangbi.com'},36:{'www.cuoceng.org'},65:{'www.ihuaben.com'}}


def sources():
    return [dict(id=i,name=r['bookSourceName'],host=urlsplit(r['bookSourceUrl']).hostname)
            for i,r in _RULES.items()]


def _rule(sid,custom=None):
    if custom is not None:
        if type(sid)!=int or not LEGACY_COUNT < sid <= 573:
            raise SourceError('bad_source','请选择一个可用书源')
        item=import_rule(custom)
        if not item['web']:
            raise SourceError('unsupported',item['reason'])
        return item['rule'],ScopedHosts([item['host']])
    if type(sid)!=int or sid not in _RULES:
        raise SourceError('bad_source','请选择一个可用书源')
    rule = _RULES[sid]
    return rule, {urlsplit(rule['bookSourceUrl']).hostname}.union(_PEERS.get(sid,()))


def validate_link(sid,url,custom=None):
    """Check a book URL imported from a native shelf. No network or DNS lookup."""
    _,hosts=_rule(sid,custom)
    return public_link(hosts,url)


def _link(hosts, base, ref):
    try:
        return checked(hosts, entities.unescape(ref).strip(), base)
    except SourceError:
        return None


def _plain(value):
    text=entities.unescape(value or '')
    text=re.sub(r'<[^<>]{1,1000}>',' ',text)
    text=re.sub(r'[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]',' ',text)
    return ' '.join(text.split())[:180]


def _rows(hosts,base,items,seen,books=False):
    for row in items:
        name = _plain(row.get('name'))
        if not name:
            continue
        if books and row.get('current'):
            if re.search('搜索|关键词|输入书名|页面错误|暂无结果|查无此书|404 Not Found',name,re.I):
                continue
            target = base
        else:
            target = _link(hosts,base,row.get('url',''))
        if not target or target in seen:
            continue
        if not books and re.search(r'^(?:章节目录|上一页|下一页|返回目录|展开全部|VIP|收费章节|锁定章节)$', name,re.I):
            continue
        seen.add(target)
        result = dict(name=name,url=target)
        if books:
            result['author'] = _plain(row.get('author'))
        yield result


def search(source_id, key, *, timeout=8, custom=None):
    deadline = time.monotonic()+min(20,timeout)
    rule,hosts = _rule(source_id,custom)
    url,body,charset = search_request(rule,key)
    markup,base = fetch(hosts,url,deadline,body,charset)
    result = evaluate(rule,markup,'search',deadline)
    return list(_rows(hosts,base,result['rows'],set(),True))[:80]


def toc(source_id, url, *, timeout=22, custom=None):
    deadline = time.monotonic()+min(40,timeout)
    rule, hosts = _rule(source_id,custom)
    page,base = fetch(hosts,checked(hosts,url),deadline)
    if rule['ruleBookInfo'].get('tocUrl') not in (None,'','@self'):
        link = evaluate(rule,page,'toc_url',deadline)
        if link:
            next_url = checked(hosts,entities.unescape(link).strip(),base)
            if next_url!=base:
                page,base = fetch(hosts,next_url,deadline)
    seen,pages,queue,items=set(),set(),deque(),[]
    while True:
        pages.add(base)
        result=evaluate(rule,page,'toc',deadline)
        before=len(items)
        items.extend(_rows(hosts,base,result['rows'],seen))
        if len(items)>=10000 or len(pages)>=(6 if custom is not None else 18) or before==len(items):
            break
        for ref in result['next']:
            target = _link(hosts,base,ref)
            if target and target not in pages and target not in queue:
                queue.append(target)
        if not queue or remaining(deadline)<1:
            break
        target=queue.popleft()
        try:
            page,base=fetch(hosts,target,deadline)
        except SourceError:
            if not items:
                raise
            break
        if base in pages:
            break
    return items[:10000]


def _continuation(first, url):
    # Some "next page" labels actually point to a different chapter.
    a,b=urlsplit(first),urlsplit(url)
    if a.hostname!=b.hostname:
        return False
    if a.path==b.path:
        return a.query!=b.query and bool(re.search(r'(?:^|&)(?:page|p|pg|pageid)=\d+(?:&|$)',b.query,re.I))
    prefix=a.path.rsplit('.',1)[0]
    suffix=b.path.rsplit('.',1)[0]
    return bool(re.fullmatch(re.escape(prefix.rstrip('/'))+r'[_/-](?:p(?:age)?)?\d{1,3}/?',suffix))


def chapter(source_id, url, *, timeout=18, custom=None):
    deadline = time.monotonic()+min(40,timeout)
    rule,hosts = _rule(source_id,custom)
    target = checked(hosts,url)
    pages,parts=set(),[]
    first=None
    while True:
        markup,base = fetch(hosts,target,deadline)
        if first is None:
            first=base
        elif base in pages or not _continuation(first,base):
            raise SourceError('incomplete','章节分页异常，请更换书源')
        pages.add(base)
        result = evaluate(rule,markup,'content',deadline)
        text = result['text'].strip()
        if (not text or re.search(r'请先登录|请登录后阅读|订阅本章|此章节已锁|购买本章|付费后阅读|网站已经不更新|请下载.{1,15}阅读app阅读最新章节|'
                                  r'章节(?:正在审核|审核中)|需要购买|验证码验证|access denied',text,re.I)):
            raise SourceError('unavailable','本章节暂时没有可读的公开正文')
        lines = [line.strip() for line in re.split(r'[\r\n]+',text) if line.strip()]
        part='\n'.join(lines)
        if part in parts or not part or sum(map(len,parts))+len(part)>350000:
            raise SourceError('incomplete','章节内容异常，请更换书源')
        parts.append(part)
        if not result['next']:
            break
        target=_link(hosts,base,result['next'][0])
        if not target or not _continuation(first,target):
            break
        if target in pages or len(pages)>=(6 if custom is not None else 16):
            raise SourceError('incomplete','章节分页异常，请更换书源')
    return '\n'.join(parts)
