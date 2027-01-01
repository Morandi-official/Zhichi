"""Public network books only. The native bridge is additive, including on first use."""
import hashlib
import json
import math
import time
import engine

# Stable IDs also appear inside existing signed URLs. Never renumber or drop old
# saved links when removing a trial-only catalogue entry from discovery.
RETIRED = frozenset((4,10,11,12,13,20,22,23,24,26,31,33,35,36,37,39,40,41,42,43,45,46,47,48,49,51,54,55,56,57,58,59,60,61,62,63,64,65,66,67,69,70,71,72,73))
BASE = {r['id']: 'https://'+r['host'] for r in engine.sources()}
MAX_CUSTOM = 500
LABELS = ('读者一', '读者二')

def text(v, size=260):
    return v.strip()[:size] if type(v) is str else ''

def number(v, limit=2**31-1):
    return min(limit, max(0, v)) if type(v) is int else 0

def slug(token):
    n = 1771
    for c in token:
        n = (31*n + ord(c)) & 0xffffffff
    word = ''
    while n:
        n, d = divmod(n, 36)
        word = '0123456789abcdefghijklmnopqrstuvwxyz'[d] + word
    return word or '0'

def web_id(sid, token):
    return 'b%d-%s-%s' % (sid, slug(token), slug(token[::-1]))

def source_key(url):
    return url.rstrip('/')

def migrate_flags(slot):
    # Earlier imports saved their original toggle inside the rule. Keep a
    # single source of truth in the same field the web client already edits.
    for sid,entry in enumerate(slot.get('rules',[]),74):
        if entry.get('enabled') is False:
            settings=slot['state']['settings']
            hidden=settings.setdefault('hiddenSources',[])
            if sid not in hidden:
                hidden.append(sid)
            entry['enabled']=True

def catalogue(slot):
    return {74+i: engine.import_rule(entry['rule']) | {'enabled':entry.get('enabled',True)}
            for i,entry in enumerate(slot.get('rules',[]))}

def summary(presets, custom):
    return [x if x['id'] not in RETIRED else dict(x,retired=True,enabled=False) for x in presets]+[
        dict(id=i,custom=True, **{k:r[k] for k in ('name','host','enabled','android','web','reason')})
        for i,r in custom.items()]

def append_sources(slot, custom, rows):
    # Never replace a rule in place. Old books keep the same source and signature.
    idx = {x['url']:i for i,x in custom.items()}
    added = skipped = 0
    for row in rows:
        if type(row) is not dict:
            skipped += 1
            continue
        try:
            item = engine.import_rule(row)
            if engine.import_rule(item['rule'])['digest'] != item['digest']:
                skipped += 1
                continue
        except (engine.SourceError, ValueError, TypeError, KeyError):
            skipped += 1
            continue
        key=item['url']
        if key in idx:
            if item['digest']!=custom[idx[key]]['digest']:
                skipped += 1
            continue
        if key in BASE.values() or len(custom)>=MAX_CUSTOM:
            skipped += 1
            continue
        enabled = True
        if row.get('enabled') is False:
            hidden=slot['state']['settings'].setdefault('hiddenSources',[])
            if 74+len(custom) not in hidden:
                hidden.append(74+len(custom))
        slot.setdefault('rules', []).append(dict(rule=item['rule'],enabled=enabled))
        sid = 74 + len(custom)
        custom[sid] = dict(item,enabled=enabled)
        idx[key] = sid
        added += 1
    return added, skipped

def pos(row):
    v = dict(chapter=number(row.get('chapter')), title=text(row.get('title'),512),
             position=number(row.get('position')), updated=number(row.get('updated'),int(time.time()*1000)+300_000))
    p=row.get('progress')
    if type(p) in (int,float) and 0 <= p <= 1 and math.isfinite(p):
        v['progress']=p
    return v

def has_read(row):
    return bool(row.get('chapter') or row.get('title') or row.get('position') or row.get('progress'))

def bookmark_tag(row):
    return (row.get('chapter',0),row.get('position',-1))

def note_hash(row):
    return hashlib.sha256(json.dumps([row.get('note',''),row.get('excerpt','')],ensure_ascii=False).encode()).hexdigest()[:20]

def merge_marks(book, native, revisions, last, web_revision):
    entries = book.setdefault('bookmarks',[])
    lookup = {bookmark_tag(m):m for m in entries}
    times = {m['updated']:m for m in entries if m.get('updated')}
    for item in native:
        if type(item) is not dict:
            continue
        m = dict(pos(item),note=text(item.get('note'),8192),excerpt=text(item.get('excerpt'),4096))
        token = m['updated']
        cur = lookup.get(bookmark_tag(m))
        # Two devices can create bookmarks at the same millisecond. Never
        # replace the other passage. Reuse the remapped key on the next upload.
        if cur is None and token:
            while token in times:
                token += 1
            m['updated']=token
        if cur is None:
            cur=m
            entries.append(cur)
            lookup[bookmark_tag(cur)]=cur
            if token:
                times[token]=cur
        elif token and token==cur.get('updated') and cur['chapter']==m['chapter']:
            # A native bookmark's time is a primary key, not its edit time.
            # Distinguish a changed note from an echo of the previous export.
            previous=revisions.get(str(token))
            if (previous and previous != note_hash(m) and
                    (previous==note_hash(cur) or last==web_revision)):
                cur.update(note=m['note'],excerpt=m['excerpt'])
            elif not previous:
                for key in ('note','excerpt'):
                    if not cur.get(key) and m[key]:
                        cur[key]=m[key]
        if token:
            revisions[str(token)]=note_hash(cur)

def source_switches(slot, custom, state, origins):
    # Compare each switch with this device's last acknowledged value.
    # An untouched offline copy cannot flip a newer setting on another device.
    flags=state.get('sourceFlags')
    if not isinstance(flags,dict) or len(flags)>1500:
        return None
    prior=state.get('priorFlags')
    if not isinstance(prior,dict):
        prior={}
    safe={}
    for raw in state.get('sources',[]):
        try:
            if not isinstance(raw,dict):
                continue
            item=engine.import_rule(raw)
            if item['android'] and item['web']:
                safe[item['url']]=item['digest']
        except (engine.SourceError, ValueError, TypeError, KeyError):
            continue
    settings=slot['state']['settings']
    hidden={i for i in settings.get('hiddenSources',[]) if type(i) is int}
    initial=hidden.copy()
    personal={x['url'] for x in custom.values()}
    reply={}
    for sid,url in origins.items():
        if sid in RETIRED or type(flags.get(url)) is not bool:
            continue
        if sid in custom:
            if safe.get(url)!=custom[sid]['digest']:
                continue
        elif url in personal or url in safe:
            continue
        here,was=flags[url],prior.get(url)
        if type(was) is not bool:
            if not here:
                hidden.add(sid)
        elif here!=was:
            if here:
                hidden.discard(sid)
            else:
                hidden.add(sid)
        reply[url]=sid not in hidden
    if hidden!=initial:
        settings['hiddenSources']=sorted(hidden)
    return reply

def native_merge(lib,uid,slot,custom,state,last):
    _, errors=append_sources(slot, custom, state.get('sources',[]))
    origins=BASE | {i:r['url'] for i,r in custom.items()}
    flags=source_switches(slot,custom,state,origins)
    indices={v:k for k,v in origins.items()}
    shelf=slot['state']['shelf']
    index={(b['source'],b['url']):b for b in shelf}
    marks=slot.setdefault('notes',{})
    native_urls={}
    for b in state['books']:
        if type(b) is not dict or not text(b.get('name')):
            errors+=1
            continue
        sid=indices.get(source_key(text(b.get('origin'),360)))
        if not sid or not isinstance(b.get('bookmarks',[]),list):
            errors+=1
            continue
        try:
            url=engine.validate_link(sid,b.get('url'),custom.get(sid,{}).get('rule'))
        except (ValueError,engine.SourceError):
            errors+=1
            continue
        token=lib.stamp(uid,sid,'book',url,custom)
        pair=(sid,token)
        native_urls[pair]=b['url']
        old=index.get(pair)
        if old is None:
            old=dict(id=web_id(sid,token),name=text(b['name']),author=text(b.get('author'),160),
                     source=sid,url=token,updated=0,bookmarks=[])
            shelf.append(old)
            index[pair]=old
        mobile=pos(b)
        # A newly installed client can create a book at position zero with a
        # fresh time. Do not let this displace a real position or finished book.
        previous = number(old.get('updated'),2**53)
        incoming=mobile['chapter'] or mobile['position']
        saved=old.get('chapter') or old.get('position') or old.get('progress')
        if has_read(mobile) and (not has_read(old) or (incoming and not saved) or mobile['updated']>previous):
            if not has_read(old) or mobile['chapter'] or mobile['position'] or not (
                    old.get('chapter') or old.get('position') or old.get('progress')):
                old.pop('progress',None)
                old.update(mobile)
                old['total']=number(b.get('total')) or old.get('total',0)
        # Keep the actual old web timestamp when receiving an unread import.
        merge_marks(old,b.get('bookmarks',[]),marks,last,slot['revision'])
    response=[]
    for b in shelf:
        sid=b['source']
        if sid in custom and not custom[sid]['android'] and (sid,b['url']) not in native_urls:
            continue
        value=lib.unpack(uid,sid,'book',b['url'],custom)
        try:
            value=engine.validate_link(sid,value,custom.get(sid,{}).get('rule'))
        except (ValueError,engine.SourceError):
            continue
        item=dict(pos(b),name=text(b['name']),author=text(b.get('author'),160),
                  origin=origins[sid],url=native_urls.get((sid,b['url']),value),
                  total=number(b.get('total')),bookmarks=[])
        for m in b.get('bookmarks',[]):
            item['bookmarks'].append(dict(pos(m),note=text(m.get('note'),8192),
                                         excerpt=text(m.get('excerpt'),4096)))
        response.append(item)
    live={str(m.get('updated')) for b in shelf for m in b.get('bookmarks',[])}
    if marks:
        slot['notes']={k:v for k,v in marks.items() if k in live}
    else:
        slot.pop('notes',None)
    skipped=errors+number(state.get('skipped'))
    if skipped or 'nativeSkipped' in slot:
        slot['nativeSkipped']=skipped
    hidden=slot['state']['settings'].get('hiddenSources',[])
    return dict(user=LABELS[uid-1],books=response,skipped=skipped,
                **({'sourceFlags':flags} if flags is not None else {}),
                sources=[dict(r['rule'],enabled=i not in hidden)
                         for i,r in custom.items() if r['android']])
