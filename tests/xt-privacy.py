"""Exercise XT's actual public-view filter on the JVM, without network or accounts.

Optional argument: APK to inspect with the Android SDK's dexdump (original or combined).
"""
from pathlib import Path
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
FILTER = ROOT / 'android/src/cn/twoplay/arcade/XtPrivacy.java'

# Android's content frame holds the page as its first child. Other children
# may be notices, diagnostics, or a dialog. They must never be returned.
STUBS = {
    'android.view.View': """
public class View {
    public boolean shown=true, attached=true, layout;
    public View parent;
    public boolean isShown(){return shown && (parent==null || parent.isShown());}
    public boolean isAttachedToWindow(){return attached;}
    public int getWidth(){return 1024;}
    public int getHeight(){return 640;}
    public boolean isLayoutRequested(){return layout;}
    public View getParent(){return parent;}
}""",
    'android.view.ViewGroup': """
public class ViewGroup extends View {
    java.util.List<View> children = new java.util.ArrayList<>();
    public <T extends View> T add(T child){children.add(child);child.parent=this;return child;}
    public View getChildAt(int index){return children.get(index);}
    public int getChildCount(){return children.size();}
}""",
    'android.view.WindowManager': """
public class WindowManager {
    public static class LayoutParams {
        public int flags;
        public static final int FLAG_SECURE=8192;
    }
    public LayoutParams attrs=new LayoutParams();
    public LayoutParams getAttributes(){return attrs;}
}""",
    'android.app.Activity': """
import android.view.*;
public class Activity {
    public ViewGroup root=new ViewGroup();
    public boolean focus=true, finishing, destroyed;
    public boolean hasWindowFocus(){return focus;}
    public boolean isFinishing(){return finishing;}
    public boolean isDestroyed(){return destroyed;}
    public WindowManager window=new WindowManager();
    public WindowManager getWindow(){return window;}
}""",
    'android.widget.TextView': """
public class TextView extends android.view.View {
    public CharSequence label;
    public CharSequence getText(){return label;}
}""",
    'android.widget.EditText': 'public class EditText extends TextView {}',
    'com.chinasoul.xt.NativeMainActivity': """
import android.view.*;
public class NativeMainActivity extends android.app.Activity {
    public ViewGroup j=root.add(new ViewGroup()), i=j.add(new ViewGroup());
    public int p;
    public View[] h=new View[6];
    public void select(int index){
        p=index;
        for(int n=0;n<h.length;n++)if(h[n]!=null)h[n].shown=n==index;
    }
}""",
    'com.chinasoul.xt.NoteDetailActivity': """
public class NoteDetailActivity extends android.app.Activity {public android.view.View f;}""",
    'com.chinasoul.xt.HongguoDetailActivity': """
public class HongguoDetailActivity extends android.app.Activity {public android.view.View z=root.add(new android.view.ViewGroup());}""",
    'com.chinasoul.xt.AuthorProfileActivity': 'public class AuthorProfileActivity extends android.app.Activity {}',
    'com.chinasoul.xt.WebViewLoginActivity': 'public class WebViewLoginActivity extends android.app.Activity {}',
    'com.chinasoul.xt.HongguoPlayerActivity': 'public class HongguoPlayerActivity extends android.app.Activity {}',
}

CHECK = """
package cn.twoplay.arcade;
import android.app.Activity;
import android.view.*;
import android.widget.*;
import com.chinasoul.xt.*;
import java.util.*;
public class PrivacyCheck {
    public static class Df extends ViewGroup {}
    public static class gt extends ViewGroup {
        public boolean i;
        public View B=add(new ViewGroup()),N=add(new ViewGroup());
    }
    public static class Bg {public List<String> a=Arrays.asList("series");}
    public static class Cg extends ViewGroup {
        public int q, n=4;
        public Bg[] A={new Bg(),null,null,null};
        public List<String> B=new ArrayList<>(Arrays.asList("series"));
        public View s=add(new ViewGroup()),i=add(new ViewGroup());
    }
    public static class Y2 extends ViewGroup {public int x;}
    public static class Note extends ViewGroup {public Object c0,w1;public View R;}
    static View read(Activity a){return XtPrivacy.publicContent(a,a.root);}
    public static void main(String[] args){
        for(Activity a:new Activity[]{new HongguoPlayerActivity(),new WebViewLoginActivity()}){
            a.root.add(new View());
            assert !XtPrivacy.browser(a.getClass().getName()) && read(a)==null;
        }
        NativeMainActivity a=new NativeMainActivity();
        assert read(a)==null;
        View rail=a.j.add(new View()),banner=a.root.add(new View());
        View feed=a.h[0]=a.i.add(new Df());
        gt search=a.i.add(new gt());a.h[2]=search;
        Cg drama=a.i.add(new Cg());a.h[5]=drama;
        for(int i:new int[]{1,3,4}){
            a.h[i]=a.i.add(new ViewGroup());
            a.select(i);assert read(a)==null;
        }
        a.select(0);assert rail.isShown() && banner.isShown() && read(a)==feed;
        a.h[1].shown=true;assert read(a)==null;
        a.select(0);a.focus=false;assert read(a)==null;
        a.focus=true;a.window.attrs.flags=8192;assert read(a)==null;
        a.window.attrs.flags=0;feed.attached=false;assert read(a)==null;
        feed.attached=true;a.h[0]=new View();assert read(a)==null;
        a.h[0]=feed;a.select(2);assert read(a)==null;
        search.i=true;assert read(a)==null;
        search.B.shown=false;assert read(a)==search.N;
        a.select(5);assert read(a)==null;
        drama.s.shown=false;assert read(a)==drama;
        for(int i:new int[]{4,5,6,7,-1}){drama.q=i;assert read(a)==null;}
        drama.q=0;drama.B.set(0,"private");assert read(a)==null;
        drama.B.set(0,"series");drama.i.layout=true;assert read(a)==null;
        drama.i.layout=false;assert read(a)==drama;
        AuthorProfileActivity author=new AuthorProfileActivity();
        Y2 profile=author.root.add(new Y2());
        assert read(author)==profile;
        profile.x=1;assert read(author)==null;
        HongguoDetailActivity series=new HongguoDetailActivity();
        assert read(series)==series.z;
        series.finishing=true;assert read(series)==null;
        NoteDetailActivity post=new NoteDetailActivity();
        Note note=post.root.add(new Note());post.f=note;assert read(post)==note;
        note.c0=new Object();assert read(post)==null;
        note.c0=null;note.w1=new EditText();assert read(post)==null;
        note.w1=null;note.R=note.add(new View());assert read(post)==null;
        note.R.shown=false;assert read(post)==note;
        TextView text=new TextView();
        for(String word:new String[]{"观看至第2集 · 5分钟前","搜索历史","清空历史","手机扫码输入","加载失败（网络错误）","?xsec_token=test","xsecToken=test","WEB_SESSION=test","Authorization: test"}){
            text.label=word;assert XtPrivacy.sensitive(text);
        }
        text.label="推荐";assert !XtPrivacy.sensitive(text) && XtPrivacy.sensitive(new EditText());
        System.out.println("XT privacy: public feed, results, profile, photo, series, private transitions, login and secure window OK");
    }
}
"""


def check_abi(apk):
    dex = ET.fromstring(subprocess.check_output(['dexdump', '-l', 'xml', str(Path(apk).resolve())]))
    classes = {p.get('name')+'.'+c.get('name'): c for p in dex.iter('package')
               for c in p.findall('class') if c.get('visibility') == 'public'}
    activities = 'com.chinasoul.xt.'

    def fields(name, required):
        actual = {f.get('name'): f.get('type') for f in classes[name].findall('field')
                  if f.get('visibility') == 'public' and f.get('static') != 'true'}
        assert set(required) <= actual.keys(), (name, set(required)-actual.keys())
        return actual

    home = fields(activities+'NativeMainActivity', 'phij')
    assert home['p'] == 'int' and home['h'].endswith('.Kw[]')
    prefix = home['h'][:-4]
    assert prefix+'Df' in classes and prefix+'gt' in classes
    assert fields(prefix+'gt', 'iBN')['i'] == 'boolean'
    assert fields(prefix+'Cg', 'qnABsi')['A'] == prefix+'Bg[]'
    assert fields(prefix+'Bg', 'a')['a'] == 'java.util.List'
    assert fields(prefix+'Y2', 'x')['x'] == 'int'
    note = fields(activities+'NoteDetailActivity', 'f')['f']
    assert fields(note, ['c0', 'R', 'w1'])['w1'] == 'android.widget.EditText'
    fields(activities+'HongguoDetailActivity', 'z')
    print('XT privacy activity and public panel ABI verified.')


def main():
    if len(sys.argv)>1:
        check_abi(sys.argv[1])
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        for name, source in STUBS.items():
            package, simple = name.rsplit('.', 1)
            (work/(simple+'.java')).write_text('package '+package+';\n'+source)
        (work/'PrivacyCheck.java').write_text(CHECK)
        subprocess.run(['java', '-jar', ROOT/'tools/ecj.jar', '-17', '-encoding', 'UTF-8',
                        '-proc:none', '-d', work, FILTER, *work.glob('*.java')], check=True, timeout=30)
        subprocess.run(['java', '-ea', '-cp', work, 'cn.twoplay.arcade.PrivacyCheck'], check=True, timeout=15)


if __name__ == '__main__':
    main()
