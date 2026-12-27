"""Disposable offline emulator, no account, no cloud connection, no media access."""
import subprocess as sp, xml.etree.ElementTree as ET, time, re
app='cn.twoplay.arcade.unity'
def adb(*cmd):
    return sp.check_output(['adb','shell',*cmd],text=True,timeout=22)
def dump():
    adb('uiautomator','dump','/data/local/tmp/reader.xml')
    root=ET.fromstring(adb('cat','/data/local/tmp/reader.xml'))
    return list(root.iter('node'))
def label(n):return n.get('text','') or n.get('content-desc','')
def tap(n):
    x,y,a,b=map(int,re.findall(r'\d+',n.get('bounds')))
    adb('input','tap',str((x+a)//2),str((y+b)//2))
def await_shelf():
    time.sleep(7)
    for i in range(14):
        nodes=dump()
        labels=[label(n) for n in nodes if label(n)]
        print('Reader UI',len(nodes),[x[:27] for x in labels if len(x)<42][:24],flush=True)
        if len(nodes)>5 and any(s in labels for s in ('Bookshelf','书架','My','我的','Books','Discover','发现','Library','Shelf')):
            return nodes
        for n in reversed(nodes):
            if label(n).lower() in ('agree & continue','skip','done','finish','完成','确定','continue','同意并继续','ok','deny','don’t allow',"don't allow","not now","later","got it","next",'允许稍后'):
                tap(n);break
        time.sleep(1)
    raise AssertionError('no shelf')
def inspect_tab(nodes,choices):
    for n in nodes:
        if label(n).lower() in choices:
            tap(n);time.sleep(2)
            after=dump()
            print('tab',label(n),[label(m)[:30] for m in after if 0<len(label(m))<35][:20],flush=True)
            assert len(after)>6 and any(m.get('package')==app for m in after)
            return after
    raise AssertionError('missing tab')
nodes=await_shelf()
print('PASS shelf')
nodes=inspect_tab(nodes,('my','me','profile','我的','more','settings'))
nodes=inspect_tab(nodes,('bookshelf','books','library','shelf','书架'))
adb('am','force-stop',app)
adb('am','start','-W','-n',app+'/cn.twoplay.arcade.Launcher')
await_shelf()
print('PASS reader relaunch')

# The shell opens one fixed synthetic URI through the real, non-exported
# FileAssociationActivity. No picker grants or unrelated files are touched.
shelf_labels=('bookshelf','books','library','shelf','书架')
dismiss=('skip','got it','i know','understood','not now','later','next','跳过','知道了','我知道了','下一步')
actions=('add to bookshelf','add to library','add book','import books','import','start reading','read now','read','open','save','ok','confirm','continue','yes','加入书架','添加到书架','导入书籍','导入','开始阅读','打开','阅读','确定','继续','保存')
known=set(shelf_labels+dismiss+actions+('reader','search','my','me','profile','more','settings','copy','cancel','finish','done','back','local books','select all','open failed','import failed','import completed','restart app','crash report','requires storage permission','permission denied','book details','contents','table of contents','book info','books','bookmarks','discover','subscribe','read aloud','chapters','menu','page','翻页','本地导入'))
def normalized(n):
    return ' '.join(label(n).casefold().split()).strip()
def has_book(n):
    return 'riverlantern' in normalized(n)
def at_shelf(nodes):
    return any(normalized(n) in shelf_labels for n in nodes) and any(has_book(n) for n in nodes)
def visible_text(nodes):
    text=' '.join(normalized(n) for n in nodes)
    return 'mintbeacon' in text or 'a little boat crossed' in text or 'we counted the stars' in text
def page(phase):
    # The fixture contains no private data. Still log known controls only.
    time.sleep(1.2)
    nodes=dump()
    ours=[n for n in nodes if n.get('package')==app]
    labels=[normalized(n) for n in ours]
    if any(k in labels for k in ('crash report','restart app')):raise AssertionError('reader crash UI')
    chapter=any('golden cove' in s for s in labels)
    print('Sample',phase,'nodes',len(ours),'known',sorted(known.intersection(labels))[:15],
          'title',any(has_book(n) for n in ours),'chapter',chapter,'body',visible_text(ours),flush=True)
    return ours
def choose(nodes, names):
    for name in names:
        for n in reversed(nodes):
            if normalized(n)==name and n.get('enabled')!='false':
                tap(n);return True
    return False
def body(nodes):
    return visible_text(nodes) and not any(normalized(n) in shelf_labels for n in nodes)
def fixture_read():
    return 'read synthetic text' in adb('logcat','-d','-s','DuoReaderFixture:I')
def exercise_book():
    adb('am','start','-W','-n',app+'/cn.twoplay.arcade.Launcher','--ez','qa_book','true')
    attempted=False
    for i in range(19):
        nodes=page('import')
        if body(nodes) and fixture_read():
            print('PASS private provider read and chapter body visible',flush=True)
            break
        if choose(nodes,dismiss+actions):continue
        if at_shelf(nodes):
            tap(next(n for n in nodes if has_book(n)));continue
        if nodes and fixture_read() and not attempted and i>=2:
            # One tap may reveal a custom reader's chapter overlay or guide.
            attempted=True
            boxes=[tuple(map(int,re.findall(r'\d+',n.get('bounds')))) for n in nodes]
            adb('input','tap',str(max(b[2] for b in boxes)//2),str(max(b[3] for b in boxes)//2))
    else:raise AssertionError('native TXT body not verified; provider read='+str(fixture_read()))
    adb('input','keyevent','KEYCODE_BACK')
    for i in range(12):
        nodes=page('return')
        if at_shelf(nodes):break
        if choose(nodes,('add to bookshelf','add to library','save','yes','ok','confirm','加入书架','添加到书架','保存','确定')):continue
        if i in (1,4,7):adb('input','keyevent','KEYCODE_BACK')
    else:raise AssertionError('no imported title on shelf')
    adb('am','force-stop',app)
    adb('am','start','-W','-n',app+'/cn.twoplay.arcade.Launcher')
    for i in range(11):
        nodes=page('restart')
        if at_shelf(nodes):
            print('PASS imported TXT persisted on native bookshelf after process restart',flush=True)
            return
        if choose(nodes,dismiss):continue
        if body(nodes):adb('input','keyevent','KEYCODE_BACK')
        elif i in (2,5):choose(nodes,shelf_labels)
    raise AssertionError('native shelf title missing after restart')
exercise_book()
