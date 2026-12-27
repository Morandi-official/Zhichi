"""Disposable offline emulator, no account, no cloud connection, no media access."""
import subprocess as sp, xml.etree.ElementTree as ET, time, re
app='cn.twoplay.arcade.unity'
def adb(*cmd):
    return sp.check_output(['adb','shell',*cmd],text=True,timeout=22)
def dump():
    for i in range(3):
        try:
            adb('rm','-f','/data/local/tmp/reader.xml')
            adb('uiautomator','dump','/data/local/tmp/reader.xml')
            root=ET.fromstring(adb('cat','/data/local/tmp/reader.xml'))
            return list(root.iter('node'))
        except (sp.CalledProcessError,sp.TimeoutExpired,ET.ParseError):
            if i==2:raise
            time.sleep(1)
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
known=set(shelf_labels+dismiss+actions+('reader','search','my','me','profile','more','settings','copy','cancel','finish','done','back','local books','select all','open failed','import failed','import completed','restart app','crash report','requires storage permission','permission denied','book details','contents','table of contents','book info','books','bookmarks','discover','subscribe','read aloud','chapters','menu','page','翻页','本地导入','system folder picker','select the folder where the books are saved','system file picker','select a folder','settings','allow','don’t allow','permission denied','reimport','skip guide','more menu','grant permission','read directly','go to settings','access denied','select folder','系统文件夹选择器','选择保存书籍的文件夹'))
def normalized(n):
    return ' '.join(label(n).casefold().split()).strip()
def has_book(n):
    return 'riverlantern' in normalized(n)
def at_shelf(nodes):
    return any(normalized(n) in shelf_labels for n in nodes) and any(has_book(n) for n in nodes)
def visible_text(nodes):
    text=' '.join((n.get('text','')+' '+n.get('content-desc','')).casefold() for n in nodes)
    return 'mintbeacon' in text or 'a little boat crossed' in text or 'we counted the stars' in text
def page(phase):
    # The fixture contains no private data. Still log known controls only.
    time.sleep(1.2)
    nodes=dump()
    system=[n for n in nodes if n.get('package','').endswith('.documentsui')]
    if system:
        print('Sample',phase,'system document picker; fixture listed',any(has_book(n) for n in system),flush=True)
        return system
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
def probe():
    raw=adb('logcat','-d','-s','DuoReaderFixture:I')
    return {k for k in ('fixture entry','fixture permission','fixture needs picker','fixture document granted',
            'fixture dispatched','fixture query','read synthetic text') if k in raw}
def exercise_book():
    # A second start of the *root* Launcher can simply focus the old task.
    # Force a new task, preserving the onboarding and shelf data.
    adb('am','force-stop',app)
    adb('am','start','-W','-n',app+'/cn.twoplay.arcade.Launcher','--ez','qa_book','true')
    actions_seen=set()
    choose_dir=False
    picker_attempted=False
    tapped_reader=False
    for i in range(23):
        nodes=page('import')
        marks=probe()
        if marks!=actions_seen:
            print('Fixture',sorted(marks),flush=True)
            actions_seen=marks
        if i>=3 and 'fixture entry' not in marks:raise AssertionError('missing scratch launcher entry')
        system=any(n.get('package','').endswith('.documentsui') for n in nodes)
        if system:
            if choose_dir:
                # The official FileAssociationActivity falls back to the source
                # document on a cancelled OpenDocumentTree. Never grant a tree.
                adb('input','keyevent','KEYCODE_BACK')
                continue
            if 'fixture needs picker' in marks and 'fixture document granted' not in marks:
                sample=next((n for n in nodes if normalized(n) in ('riverlantern.txt','riverlantern')),None)
                if sample is not None:tap(sample)
                elif not picker_attempted:
                    picker_attempted=choose(nodes,('show roots','show navigation drawer','打开导航抽屉','显示根目录'))
                else:choose(nodes,('downloads','下载'))
                continue
            raise AssertionError('unexpected system picker')
        if choose(nodes,('system folder picker','系统文件夹选择器','系统文件夹选择')):
            choose_dir=True
            continue
        if body(nodes) and 'fixture dispatched' in marks and ('read synthetic text' in marks or 'fixture document granted' in marks):
            print('PASS native TXT body visible from controlled document',flush=True)
            break
        if choose(nodes,dismiss+actions):continue
        if at_shelf(nodes):
            tap(next(n for n in nodes if has_book(n)));continue
        if nodes and 'read synthetic text' in marks and not tapped_reader and i>=6 and not choose_dir:
            tapped_reader=True
            boxes=[tuple(map(int,re.findall(r'\d+',n.get('bounds')))) for n in nodes]
            adb('input','tap',str(max(b[2] for b in boxes)//2),str(max(b[3] for b in boxes)//2))
    else:raise AssertionError('native TXT body not verified; stages='+str(sorted(probe())))
    adb('input','keyevent','KEYCODE_BACK')
    for i in range(7):
        nodes=page('return')
        if at_shelf(nodes) or not nodes:break
        if choose(nodes,('add to bookshelf','add to library','save','yes','ok','confirm','加入书架','添加到书架','保存','确定')):continue
        if i in (1,4):adb('input','keyevent','KEYCODE_BACK')
    # A book opened by a file association may return straight to the home
    # screen. Only the post-force-stop shelf proves persistent import.
    adb('am','force-stop',app)
    adb('am','start','-W','-n',app+'/cn.twoplay.arcade.Launcher')
    for i in range(12):
        nodes=page('restart')
        if at_shelf(nodes):
            print('PASS imported TXT persisted on native bookshelf after process restart',flush=True)
            return
        if choose(nodes,dismiss):continue
        if body(nodes):adb('input','keyevent','KEYCODE_BACK')
        elif i in (2,5):choose(nodes,shelf_labels)
    raise AssertionError('native shelf title missing after restart')
exercise_book()

# FileAssociationActivity sends a JSON source array to the original
# BookSourceViewModel. Its BatchImportDialog title is (selected/total).
# Preview only. Never press Save, Confirm, a source row or any checkbox.
def verify_isolated():
    assert adb('settings','get','global','airplane_mode_on').strip()=='1'
    routes='\n'.join(adb('ip',v,'route','show','table','all') for v in ('-4','-6'))
    assert not re.search(r'^default .*dev (wlan|rmnet|eth)',routes,re.M)
def preview_sources():
    verify_isolated()
    adb('am','force-stop',app)
    adb('am','start','-W','-n',app+'/cn.twoplay.arcade.Launcher','--ez','qa_rules','true')
    try:
        for i in range(16):
            time.sleep(1.6)
            nodes=[n for n in dump() if n.get('package')==app]
            labels=[n.get(k,'').strip().casefold() for n in nodes for k in ('text','content-desc') if n.get(k)]
            known={'deselect all','select all','import book sources','sources management','import failed','invalid format','crash report','restart app','cancel','setting','confirm','全不选','全选','导入书源'}
            flags=sorted(known.intersection(labels))
            matches=[m for v in labels for m in re.findall(r'(?<!\d)(\d{1,3})\s*/\s*(\d{1,3})(?!\d)',v)]
            total=next((int(t) for chosen,t in matches if t=='286' and int(chosen)<=286),0)
            markers=sum(any(x in v for v in labels) for x in ('梧桐中文','笔趣阁','速读谷','书满屋网'))
            log=adb('logcat','-d','-s','DuoReaderFixture:I')
            reads=log.count('read pinned JSON')
            print('Source preview',i,'nodes',len(nodes),'markers',markers,'count',total,
                  'controls',flags,'opens',reads,flush=True)
            assert not {'crash report','restart app','import failed','invalid format'}.intersection(flags)
            if total==286 and reads>=2 and 'fixture rules permission' in log and (
                markers or {'deselect all','select all','全不选','全选'}.intersection(flags)):
                print('PASS original MD3 import preview reports 286 rules, no selection, save or activation by test',flush=True)
                return
        raise AssertionError('Native 286-rule import preview not verified')
    finally:
        adb('am','force-stop',app)
        verify_isolated()
preview_sources()
