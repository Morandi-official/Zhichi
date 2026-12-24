"""Verify the final Android manifest and typed Activity path through initJni.
Requires Android build-tools (aapt2). No Android runtime is exercised here.
"""
import re
import sys
from struct import unpack_from
from subprocess import check_output
from zipfile import ZipFile

if not __debug__:
    raise SystemExit("Assertions required. Remove -O.")

class Dex:
    """Inspect the host and player constructor arguments in the two DEXes."""
    def __init__(self, path, player=False):
        with ZipFile(path) as z:
            self.b = z.read('classes6.dex' if player else 'classes.dex')
        prefix = 'Lcom/unity3d/player/' if player else 'Lcn/twoplay/arcade/'
        assert self.b.startswith(b'dex\n')
        self.strings = []
        for off in self.table(56,4):
            _, start = self.leb(self.i(off))
            self.strings.append(self.b[start:self.b.index(0,start)].decode('utf8','replace'))
        self.types = [self.strings[self.i(o)] for o in self.table(64,4)]
        proto = []
        for off in self.table(72,12):
            params = self.i(off+8)
            args = [self.types[self.h(params+4+2*i)] for i in range(self.i(params))] if params else []
            proto.append('('+''.join(args)+')'+self.types[self.i(off+4)])
        self.methods = [(self.types[self.h(o)],self.strings[self.i(o+4)],proto[self.h(o+2)]) for o in self.table(88,8)]
        self.parent = {}
        self.code = {}
        for off in self.table(96,32):
            name=self.types[self.i(off)]
            if not name.startswith(prefix): continue
            self.parent[name] = self.types[self.i(off+8)]
            pos=self.i(off+24)
            if not pos: continue
            counts=[]
            for n in range(4):
                count,pos=self.leb(pos)
                counts.append(count)
            for n in range(2*(counts[0]+counts[1])):
                _,pos=self.leb(pos)
            for count in counts[2:]:
                mid=0
                for _ in range(count):
                    diff,pos=self.leb(pos)
                    flags,pos=self.leb(pos)
                    entry,pos=self.leb(pos)
                    mid+=diff
                    if entry: self.code[self.methods[mid]] = entry

    def table(self,hdr,stride):
        off=self.i(hdr+4)
        return range(off,off+stride*self.i(hdr),stride)

    def i(self,at): return unpack_from('<I',self.b,at)[0]
    def h(self,at): return unpack_from('<H',self.b,at)[0]

    def leb(self,at):
        v=0
        for n in range(5):
            b=self.b[at+n]
            v|=(b&127)<<(7*n)
            if b<128: return v,at+n+1
        raise ValueError('invalid DEX leb128')

    def invokes(self,who,method):
        entry,=[v for (c,m,d),v in self.code.items() if c==who and m==method]
        start=entry+16
        end=start+2*self.i(entry+12)
        calls=[]
        # Match invoke-{direct,static,virtual} and range forms with valid
        # method ID, then verify specific targets and order, not all opcodes.
        for pos in range(start,end-4,2):
            if self.b[pos] not in (0x6e,0x70,0x71,0x74,0x76,0x77):continue
            idx=self.h(pos+2)
            if idx<len(self.methods):calls.append(self.methods[idx])
        return calls

    def constructor_arg(self, cls, dest, guard=None):
        for (c,m,signature),entry in self.code.items():
            if c!=cls or m!='<init>' or signature.count(';')!=2:continue
            this=self.h(entry)-self.h(entry+2)
            expected=this+1
            start=entry+16
            end=start+2*self.i(entry+12)
            if guard:
                # The typed parameter must be fed to the guarding method.
                assert self.h(start)==0x1071 and self.h(start+4)==expected
                assert self.methods[self.h(start+2)]==guard
                assert self.b[start+6]==0x0c # move-result-object
                expected=self.b[start+7]
            for pos in range(start,end-4,2):
                invoke=self.h(pos)
                if invoke not in (0x2070,0x3070):continue
                if self.h(pos+2)>=len(self.methods):continue
                if self.methods[self.h(pos+2)]!=dest:continue
                regs=self.h(pos+4)
                assert (regs&15, (regs>>4)&15) == (this,expected)
                return
        raise AssertionError('missing direct invocation: '+dest[1])

    def inspect(self, player):

        base='Lcn/twoplay/arcade/'
        activity=base+'SandActivity;'
        local=base+'LocalPlayer;'
        service=base+'SandPlayerService;'
        unity='Lcom/unity3d/player/UnityPlayer;'
        assert self.parent[local]==unity
        make=self.invokes(local,'<init>')
        p=next(i for i,c in enumerate(make) if c[0:2]==(unity,'<init>') and c[2].startswith('(Landroid/content/Context;'))
        player.constructor_arg(unity,(unity,'initJni','(Landroid/content/Context;)V'))

        assert activity in self.parent, 'Missing real Activity in Unity process'
        self.constructor_arg(local,make[p],(local,'requireActivity','('+activity+')Landroid/app/Activity;'))
        assert self.parent[activity]=='Landroid/app/Activity;'
        # Verify the packaged host rather than relying on a source-only test.
        mount=self.invokes(activity,'mount')
        assert ('Landroid/widget/FrameLayout$LayoutParams;','<init>','(II)V') in mount, 'wrong initial parent layout type'
        assert ('Landroid/view/ViewGroup$LayoutParams;','<init>','(II)V') not in mount, 'unsafe generic replacement on retry'
        methods=[m for _,m,_ in mount]
        assert 'getLayoutParams' in methods and 'setLayoutParams' in methods, 'missing parent params on remount'
        assert methods.index('getLayoutParams')<methods.index('setLayoutParams')
        first=base+'SandFirstWindow;'
        assert first in self.parent, 'Unity window bootstrap missing from host DEX'
        assert (activity,'bootFocus','(Z)V') in self.invokes(service,'attach')
        assert (activity,'bootFocus','(Z)V') in self.invokes(service,'closeFirst')
        assert (service,'bootFocusChanged','('+activity+'Z)V') in self.invokes(activity,'onWindowFocusChanged')
        assert any(m=='bootBack' for _,m,_ in self.invokes(activity,'onBackPressed'))
        assert any(c[:2]==(first,'tryMount') for c in self.invokes(service,'attach'))
        assert (activity,'mount','('+local+'II)V') in self.invokes(service,'showExternal')
        observe=[m for _,m,_ in self.invokes(service,'observeFirstRender')]
        assert 'duoRenderCount' in observe and 'showExternal' in observe
        assert any(m=='observeFirstRender' for _,m,_ in self.invokes(service,'play'))
        callbacks=player.invokes('Lcom/unity3d/player/T0;','handleMessage')
        assert callbacks.count((unity,'duoWaiting','(I)V'))==3
        calls=player.invokes(unity,'-$$Nest$mnativeRender')
        assert calls.count((unity,'nativeRender','()Z'))==1
        for name,ret in [('duoRenderState','I'),('duoMainThread','Ljava/lang/Thread;')]:
            assert (unity,name,'()'+ret) in player.code
        assert (local,'requireActivity','('+activity+')Landroid/app/Activity;') in make[:p]
        assert any(c[1]=='getPackageCodePath' for c in self.invokes(local,'requireActivity'))
        assert (local,'<init>','('+activity+service+')V') in self.invokes(service,'initialize')
        assert any(c[1]=='claim' and c[0]==service for c in self.invokes(activity,'onCreate'))

def manifest(apk):
    doc=check_output(['aapt2','dump','xmltree','--file','AndroidManifest.xml',apk],text=True)
    table=check_output(['aapt2','dump','resources',apk],text=True)
    assert 'Package name=cn.twoplay.arcade.unity ' in table and 'id/unitySurfaceView' in table
    entries=re.split(r'(?m)^\s*E: (?:activity|service) \(',doc)
    for cls in ('SandActivity','SandPlayerService'):
        entry,=[e for e in entries if '"cn.twoplay.arcade.'+cls+'"' in e]
        assert re.search(r'android:exported\([^)]*\)=false',entry)
        assert re.search(r'android:process\([^)]*\)=":sand"',entry)
        if cls=='SandActivity':
            assert 'android:screenOrientation' not in entry
            assert 'unityplayer.UnityActivity' in entry
            assert 'android:theme' in entry and 'E: intent-filter' not in entry

if __name__=='__main__':
    apk,=sys.argv[1:]
    Dex(apk).inspect(Dex(apk,True))
    manifest(apk)
    print("Private :sand Activity, native receiver and Android manifest OK")
