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
