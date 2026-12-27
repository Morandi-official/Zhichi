"""Check the real XT adapter offline. Optional APK argument checks the Media3 ABI.

Run after sourcing tools/emu.env. Nothing from an APK is executed.
"""
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'android/src/cn/twoplay/arcade'
base = runpy.run_path(str(ROOT/'tests/bt-cache.py'))['STUBS']
STUBS = {
    'org.json.JSONObject': base['org.json.JSONObject'],
    'android.content.Context': base['android.content.Context'],
    'android.content.Intent': '''
        public class Intent {
            public String component;
            public java.util.Map<String,Object> extras = new java.util.HashMap<>();
            public Intent setClassName(Context ctx,String name){component=name;return this;}
            public Intent putExtra(String key,Object value){extras.put(key,value);return this;}
            public Intent putStringArrayListExtra(String key,java.util.ArrayList<String> v){return putExtra(key,v);}
            public String getStringExtra(String key){return (String) extras.get(key);}
        }''',
    'android.app.Activity': '''
        import android.content.Intent;
        public class Activity extends android.content.Context {
            public Intent intent = new Intent();
            public Intent getIntent(){return intent;}
            public boolean finished;
            public boolean isFinishing(){return finished;}
            public boolean isDestroyed(){return false;}
            public void runOnUiThread(Runnable task){task.run();}
        }''',
    'android.view.View': '''
        public class View {
            public static final int VISIBLE=0, GONE=8;
            public View parent;
            public int visibility;
            public boolean broken;
            public View getParent(){return parent;}
            public int getVisibility(){return visibility;}
            public void setVisibility(int value){
                visibility=value;
                if (broken && value==GONE) throw new IllegalStateException();
            }
        }''',
    'android.widget.FrameLayout': 'public class FrameLayout extends android.view.View {}',
    'android.widget.LinearLayout': 'public class LinearLayout extends android.view.View {}',
    'xt164.a.qf': '''
        public class qf {
            public static Thread ui;
            public static boolean switchAccount;
            public static String scope="first";
            public static String b(){return scope;}
            public static java.util.List<ko> rows = new java.util.ArrayList<>();
            public static java.util.List<ko> d(String key){
                assert ui!=Thread.currentThread();
                if(switchAccount)scope="another";
                return rows;
            }
        }''',
    'xt164.a.ko': '''
        public class ko {
            public String a,b,r="local-source";
            public ko(String id,String handle){a=id;b=handle;}
        }''',
    'xt164.a.ub': '''
        public class ub {
            public static class Item { public String a="0"; }
            public static class Params { public float a=1; }
            public static class Info { public Params o=new Params(); }
            public static class Focus { public float e=1; }
            public static class Listeners {
                public boolean h;
                public Listener callback;
                public void a(Object value){callback=(Listener)value;}
            }
            public interface Listener {void s(int state); void o(int reason,boolean play);}
            public Listeners q=new Listeners();
            public Item item=new Item();
            public Info m0=new Info();
            public Focus F=new Focus();
            public float e0=1, rendered=1;
            public final int c0;
            public ub(){this(77);}
            public ub(int session){c0=session;}
            public boolean ad,want=true;
            public int playRequests;
            public long ms=4250;
            public int state=3;
            public long A(){return ms;}
            public long F(){return 16000;}
            public int I(){return state;}
            public boolean H(){return want;}
            public boolean h(){return state==3&&want;}
            public boolean L(){return ad;}
            public void Y(boolean play){playRequests++;want=play;}
            public void k(long time,int reason){assert reason==5;ms=time;}
            public void p(float speed){m0.o.a=speed;}
            public Item b(){return item;}
            public void V(int type,int op,Object value){assert type==1&&op==2;rendered=(float)value;}
            public void R(Listener cb){assert q.callback==cb;q.callback=null;}
        }''',
    'com.chinasoul.xt.NoteDetailActivity': '''
        public class NoteDetailActivity extends android.app.Activity {
            public static class Detail {
                public String f="abcdef1234567890abcdef12",g="private-host-handle";
                public boolean I;
                public xt164.a.ub c0,Q;
                public android.widget.FrameLayout u=new android.widget.FrameLayout(),
                        v=new android.widget.FrameLayout(),E0;
                public android.view.View d0=new android.view.View();
                public Detail(){
                    u.parent=v.parent=new android.widget.LinearLayout();
                    d0.parent=v;
                }
                public void O0(){throw new AssertionError("native toggle would change playback");}
            }
            public Detail f=new Detail();
        }''',
    'com.chinasoul.xt.HongguoPlayerActivity': '''
        public class HongguoPlayerActivity extends android.app.Activity {
            public xt164.a.ub H;
            public String m="98765432109876543210";
            public int j=1004,k;
            public Object i=java.util.List.of("12345","67890");
        }''',
}
CHECK = r"""
package cn.twoplay.arcade;
import android.app.Activity;
import android.content.Intent;
import com.chinasoul.xt.HongguoPlayerActivity;
import com.chinasoul.xt.NoteDetailActivity;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;
import xt164.a.*;

public class XtCheck {
    static Intent open(JSONObject data) throws Exception {
        ArrayBlockingQueue<Intent> q=new ArrayBlockingQueue<>(1);
        assert XtPlayer.resolve(new Activity(),data,q::add);
        Intent i=q.poll(2,TimeUnit.SECONDS);
        assert i!=null;
        return i;
    }
    static void reject(JSONObject data){
        assert !XtPlayer.resolve(new Activity(),data,i->{throw new AssertionError();});
    }
    public static void main(String[] args){
        try{check();System.exit(0);}catch(Throwable t){t.printStackTrace();System.exit(1);}
    }
    static void check() throws Exception {
        qf.ui=Thread.currentThread();
        NoteDetailActivity a=new NoteDetailActivity();
        a.f.Q=new ub();
        assert XtPlayer.activity(a)&&XtPlayer.detail(a)&&!XtPlayer.player(a);
        XtPlayer.fitGuestNote(a);
        assert a.f.E0==null && a.f.u.visibility==0; // no main player yet
        a.f.I=true;assert !XtPlayer.noteComplete(a);
        a.f.I=false;assert XtPlayer.noteComplete(a);
        assert XtPlayer.sample(a)==null;
        ub p=new ub();a.f.c0=p;
        assert XtPlayer.player(a);
        p.want=false;
        XtPlayer.fitGuestNote(a);
        assert a.f.E0==a.f.v && a.f.u.visibility==8 && a.f.v.visibility==0;
        assert !p.want && p.playRequests==0 && p.ms==4250;
        // Native back/menu restored the original split. A focus bounce
        // or player replacement must respect the guest's decision.
        a.f.E0=null;a.f.u.visibility=0;
        XtPlayer.fitGuestNote(a);
        assert a.f.E0==null && a.f.u.visibility==0;
        p.want=true;
        NoteDetailActivity nextNote=new NoteDetailActivity();
        nextNote.f.c0=p;
        nextNote.f.d0.parent=nextNote.f.u;
        XtPlayer.fitGuestNote(nextNote);
        assert nextNote.f.E0==null && nextNote.f.u.visibility==0;
        nextNote.f.d0.parent=nextNote.f.v;
        XtPlayer.fitGuestNote(nextNote);
        assert nextNote.f.E0==nextNote.f.v && nextNote.f.u.visibility==8;
        assert p.want && p.playRequests==0 && p.ms==4250;
        NoteDetailActivity broken=new NoteDetailActivity();
        broken.f.c0=p;broken.f.u.broken=true;
        XtPlayer.fitGuestNote(broken);
        assert broken.f.E0==null && broken.f.u.visibility==0 && p.playRequests==0;
        JSONObject note=XtPlayer.sample(a);
        assert note.opt("id").equals("xhs:"+a.f.f)&&note.opt("ms").equals(4250L);
        assert note.data.keySet().equals(Set.of("id","live","room","bvid","aid","cid","ep",
                "cached","ms","duration","running","play","ready","speed"));
        assert !note.data.toString().contains(a.f.g);
        note.put("xsecToken","untrusted").put("xsecSource","untrusted").put("uri","file:///local");
        Intent bare=open(note);
        assert bare.component.equals(a.getClass().getName());
        assert bare.extras.equals(Map.of("noteId",a.f.f));
        qf.rows.add(new ko("other","ignored"));qf.rows.add(new ko(a.f.f,"own"));
        assert open(note).extras.equals(Map.of("noteId",a.f.f,"xsecToken","own","xsecSource","local-source"));
        qf.switchAccount=true;
        assert open(note).extras.equals(Map.of("noteId",a.f.f));
        assert XtPlayer.adjust(a,8300,false,1.5);
        assert p.ms==8300&&!p.want&&XtPlayer.sample(a).opt("speed").equals(1.5);
        assert XtPlayer.adjust(a,-1,true,1.02)&&p.ms==8300&&p.want;
        assert XtPlayer.adjust(a,20000,true,1)&&p.ms==16000;
        assert !XtPlayer.adjust(a,-2,true,1)&&!XtPlayer.adjust(a,20,true,Double.NaN);
        p.ad=true;assert XtPlayer.sample(a)==null&&!XtPlayer.adjust(a,5,true,1);p.ad=false;
        int[] signals={0};
        Runnable detach=XtPlayer.observe(a,()->signals[0]++);
        assert XtPlayer.observing(a,detach);
        p.q.callback.s(3);p.q.callback.o(1,true);assert signals[0]==2;
        a.f.c0=new ub();assert !XtPlayer.observing(a,detach);
        p.q.callback.s(3);assert signals[0]==2;
        detach.run();detach.run();assert p.q.callback==null;
        XtPlayer.Volume mix=new XtPlayer.Volume();
        a.f.c0=p;p.F.e=.2f;
        for(int i=99;i>=0;i--){
            double x=i*.01;
            double expected=i<50?4*x*x*(1-x):x;
            assert mix.apply(a,i)&&Math.abs(p.e0-expected)<.000001;
            assert Math.abs(p.rendered-.2*expected)<.000001 && mix.audioSession()==0;
        }
        assert mix.apply(a,100)&&mix.audioSession()==0&&p.rendered==.2f;
        p.F.e=1f;
        assert mix.apply(a,99)&&mix.audioSession()==77;
        assert mix.apply(a,80)&&mix.audioSession()==0;
        for(int id:new int[]{-1,0,63}){
            a.f.c0=new ub(id);
            assert mix.apply(a,100)&&mix.audioSession()==Math.max(id,0);
        }
        a.f.c0=p;p.F.e=.2f;
        assert mix.apply(a,0)&&p.rendered==0&&mix.audioSession()==0;
        mix.restore(a);assert p.e0==1f&&p.rendered==.2f;
        assert mix.apply(a,65);p.e0=0;mix.restore(a);assert p.e0==0;
        assert !mix.apply(a,100)&&!mix.apply(a,101)&&a.f.Q.rendered==1;
        HongguoPlayerActivity show=new HongguoPlayerActivity();
        XtPlayer.fitGuestNote(show);
        assert XtPlayer.preview(show).opt("id").equals("hg:98765432109876543210:1004:12345");
        show.H=new ub();assert XtPlayer.sample(show)!=null;
        show.k=1;assert XtPlayer.sample(show)==null&&!XtPlayer.adjust(show,400,false,1);
        show.H.item.a="1";
        JSONObject next=XtPlayer.sample(show);
        assert next.opt("id").equals("hg:98765432109876543210:1004:67890");
        Intent one=open(next.put("vids","untrusted").put("series_id","bad").put("title","untrusted"));
        assert one.component.equals(show.getClass().getName());
        assert one.extras.get("vids").equals(List.of("67890"));
        assert !one.extras.containsKey("series_id")&&!one.extras.containsKey("title");
        assert one.extras.get("start_index").equals(0)&&one.extras.get("start_ms").equals(4250L);
        show.intent=one;show.m="";show.k=0;show.i=one.extras.get("vids");show.H.item.a="0";
        assert XtPlayer.sample(show).opt("id").equals(next.opt("id"));
        show.finished=true;assert XtPlayer.sample(show)==null;
        reject(note.put("live",true));reject(note.put("live",false).put("room",4));
        reject(note.put("room",0).put("ms",2.5));reject(note.put("ms",2678400001L));
        note.put("ms",0);
        for(String id:List.of("vod:av42:0:0","xhs:","xhs:"+a.f.f+"?token=bad","xhs:"+a.f.f+"\n",
                "hg:1:1234:2","hg:1:1001:bad","hg:1:1001:400/900"))reject(note.put("id",id));
        System.out.println("XT: note/video, device-local history, ads, preloaded episode, sync, events, volume and isolation OK");
    }
}
"""


def verify(apk):
    """Compare reflection targets with the original or merged public DEX API."""
    xml = subprocess.check_output(['dexdump', '-l', 'xml', str(apk.resolve())])
    classes = {p.get('name')+'.'+c.get('name'): c for p in ET.fromstring(xml).iter('package')
               for c in p.findall('class')}
    ns = 'xt164.a.' if 'xt164.a.ub' in classes else 'a.'
    act = 'com.chinasoul.xt.'
    string = 'java.lang.String'
    fields = {
        act+'NoteDetailActivity': {'f':ns+'eo'},
        act+'HongguoPlayerActivity': {'i':'java.lang.Object','j':'int','k':'int','m':string,'H':ns+'ub'},
        ns+'eo': {'f':string,'c0':ns+'ub','I':'boolean','d0':ns+'Kp',
                  'u':'android.widget.FrameLayout','v':'android.widget.FrameLayout',
                  'E0':'android.widget.FrameLayout'}, ns+'jl': {'a':string},
        ns+'ub': {'F':ns+'c2','c0':'int','e0':'float','m0':ns+'ap','q':ns+'gj'},
        ns+'ap': {'o':ns+'bp'},ns+'bp': {'a':'float'},ns+'c2': {'e':'float'},
        ns+'gj': {'h':'boolean'},ns+'ko': dict.fromkeys(('a','b','r'),string)
    }
    methods = {
        ns+'ub': {'A':('long',), 'F':('long',), 'H':('boolean',), 'I':('int',), 'L':('boolean',),
                  'V':('void','int','int','java.lang.Object'),'R':('void',ns+'ep'),'Y':('void','boolean')},
        ns+'t3': {'h':('boolean',),'k':('void','long','int'),'p':('void','float'),'b':(ns+'jl',)},
        ns+'gj': {'a':('void','java.lang.Object')},
        ns+'qf': {'b':(string,),'d':('java.util.List',string)},
        ns+'ep': {'f':('void','int',ns+'fp',ns+'fp'),'D':('void',ns+'jl','int'),'l':('void',ns+'bp'),
                  'F':('void','boolean'),'o':('void','int','boolean'),'s':('void','int')},
    }
    assert classes[ns+'ub'].get('extends')==ns+'t3'
    assert classes[ns+'ep'].get('interface')=='true'
    assert all(m.get('return')=='void' for m in classes[ns+'ep'].findall('method'))
    for kind, contract in [('field',fields),('method',methods)]:
        for name, required in contract.items():
            assert classes[name].get('visibility')=='public',name
            actual = set()
            for item in classes[name].findall(kind):
                if item.get('visibility')!='public' or (item.get('static')=='true')!=(name==ns+'qf'):
                    continue
                value = item.get('type') if kind=='field' else (
                    item.get('return'), *(p.get('type') for p in item.findall('parameter')))
                actual.add((item.get('name'), value))
            for key, expected in required.items():
                assert (key,expected) in actual,(name,key,expected)
    print('XT: note/episode activity, Media3 and local history DEX ABI verified', ns)


def main():
    if len(sys.argv)>1:
        verify(Path(sys.argv[1]))
    lab = ROOT/'lab'
    lab.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=lab) as tmp:
        work = Path(tmp)
        for symbol, body in STUBS.items():
            package, name = symbol.rsplit('.',1)
            (work/(name+'.java')).write_text(f'package {package};\n{body}')
        (work/'XtCheck.java').write_text(CHECK)
        subprocess.run(['java','-jar',ROOT/'tools/ecj.jar','-17','-proc:none','-encoding','UTF-8','-d',work,
                        APP/'PlaybackLevel.java',APP/'XtPlayer.java',*work.glob('*.java')],check=True,timeout=45)
        subprocess.run(['java','-ea','-cp',work,'cn.twoplay.arcade.XtCheck'],check=True,timeout=20)


if __name__=='__main__':
    main()
