"""JVM fixture for the first-window observer, without an Android or Unity runtime."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

def check(root):
    def source(name, body):
        pkg, cls = name.rsplit('.', 1)
        path = root / (name.replace('.', '/') + '.java')
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('package ' + pkg + ';\n' + body)
    source('android.os.Build', 'public class Build {public static class VERSION {public static int SDK_INT=35;}}')
    source('android.os.Looper', 'public class Looper {public static Looper getMainLooper(){return new Looper();}}')
    source('android.os.Handler', '''
public class Handler {
    public static final java.util.List<Runnable> pending=new java.util.ArrayList<>();
    public Handler(Looper ignored){}
    public boolean post(Runnable r){pending.add(r);return true;}
    public void removeCallbacks(Runnable r){pending.removeIf(job->job==r);}
    public static void drain(){while(!pending.isEmpty())pending.remove(0).run();}
}
''')
    source('android.view.View', '''
public class View {
    public interface OnLayoutChangeListener {
        void onLayoutChange(View v,int l,int t,int r,int b,int ol,int ot,int or,int ob);
    }
    public OnLayoutChangeListener listener;
    public View parent;
    public int width,height;
    public boolean attached,focus=true,touch=true,enabled=true;
    public float alpha=1;
    public boolean isAttachedToWindow(){return attached;}
    public boolean isLaidOut(){return width>0&&height>0;}
    public int getWidth(){return width;}
    public int getHeight(){return height;}
    public View getParent(){return parent;}
    public void setAlpha(float a){alpha=a;}
    public void setFocusableInTouchMode(boolean b){touch=b;}
    public void setFocusable(boolean b){focus=b;}
    public void setEnabled(boolean b){enabled=b;}
    public void addOnLayoutChangeListener(OnLayoutChangeListener l){assert listener==null;listener=l;}
    public void removeOnLayoutChangeListener(OnLayoutChangeListener l){assert listener==l;listener=null;}
    public void layout(int w,int h){
        attached=true;width=w;height=h;
        if(listener!=null)listener.onLayoutChange(this,0,0,w,h,0,0,0,0);
    }
}
''')
    source('android.view.ViewGroup', '''
public class ViewGroup extends View {
    public java.util.List<View> children=new java.util.ArrayList<>();
    public void add(View v){children.add(v);v.parent=this;}
    public int getChildCount(){return children.size();}
    public View getChildAt(int i){return children.get(i);}
}
''')
    source('android.view.SurfaceHolder', '''
public class SurfaceHolder {
    public interface Callback {
        void surfaceCreated(SurfaceHolder h);
        void surfaceChanged(SurfaceHolder h,int format,int w,int y);
        void surfaceDestroyed(SurfaceHolder h);
    }
    public Callback cb;
    public boolean valid;
    public SurfaceHolder getSurface(){return this;}
    public boolean isValid(){return valid;}
    public void addCallback(Callback c){assert cb==null;cb=c;}
    public void removeCallback(Callback c){assert cb==c;cb=null;}
    public void changed(){valid=true;cb.surfaceChanged(this,1,720,1520);}
}
''')
    source('android.view.SurfaceView', '''
public class SurfaceView extends View {
    public boolean above;
    public final SurfaceHolder holder=new SurfaceHolder();
    public SurfaceHolder getHolder(){return holder;}
    public void setZOrderOnTop(boolean on){assert !attached;above=on;}
}
''')
    pkg = 'cn.twoplay.arcade.'
    source(pkg+'LocalPlayer', 'final class LocalPlayer extends android.view.ViewGroup {}')
    source(pkg+'SandActivity', '''
final class SandActivity {
    boolean fail,finishing,destroyed;
    int mounts;
    boolean isFinishing(){return finishing;}
    boolean isDestroyed(){return destroyed;}
    void mount(LocalPlayer p,int width,int height){
        assert width==720&&height==1520;
        if(fail)throw new IllegalStateException();
        p.parent=new android.view.ViewGroup();
        mounts++;
    }
}
''')
    source(pkg+'FirstCheck', '''
import android.os.Handler;
import android.os.Build;
import android.view.*;
public final class FirstCheck {
    final SandActivity window=new SandActivity();
    final LocalPlayer player=new LocalPlayer();
    final ViewGroup wrapper=new ViewGroup();
    final SurfaceView view=new SurfaceView();
    final SurfaceHolder holder=view.getHolder();
    int calls;
    FirstCheck(){player.add(new View());player.add(wrapper);wrapper.add(view);}
    SandFirstWindow mount(){
        return SandFirstWindow.tryMount(window,player,720,1520,()->calls++);
    }
    void close(SandFirstWindow first){
        first.close();first.close();
        assert holder.cb==null&&view.listener==null&&player.listener==null;
        assert Handler.pending.isEmpty();
    }
    void start(){
        SandFirstWindow first=mount();
        assert first!=null&&window.mounts==1&&mount()==null;
        assert view.above&&view.alpha>0&&view.alpha<0.004f;
        assert !view.focus&&!view.touch&&!view.enabled;
        holder.valid=true;
        holder.cb.surfaceCreated(holder);
        holder.cb.surfaceChanged(holder,1,1,1);
        Handler.drain();assert calls==0;
        holder.changed();Handler.drain();assert calls==0;
        view.layout(720,1520);Handler.drain();assert calls==0;
        player.layout(720,1520);
        holder.changed();
        assert calls==0&&Handler.pending.size()==1;
        Handler.drain();assert calls==1&&first.isReady();
        holder.changed();view.layout(740,1600);Handler.drain();assert calls==1;
        holder.cb.surfaceDestroyed(holder);
        assert !first.isReady();
        holder.changed();assert !first.isReady();
        Handler.drain();assert calls==2&&first.isReady();
        close(first);assert view.parent==wrapper&&holder.valid;
    }
    void cancel(int mode){
        SandFirstWindow first=mount();
        player.layout(720,1520);view.layout(720,1520);
        holder.valid=false;holder.cb.surfaceChanged(holder,1,720,1520);
        Handler.drain();assert calls==0;
        holder.changed();
        SurfaceHolder.Callback stale=holder.cb;
        if(mode==0)close(first);
        if(mode==1)holder.cb.surfaceDestroyed(holder);
        if(mode==2)holder.valid=false;
        if(mode==3)view.attached=false;
        if(mode==4)window.finishing=true;
        if(mode==5)window.destroyed=true;
        if(mode==6)wrapper.children.clear();
        Handler.drain();assert calls==0;
        if(mode==1||mode==2){holder.changed();Handler.drain();assert calls==1;}
        close(first);
        stale.surfaceChanged(holder,1,720,1520);
        assert Handler.pending.isEmpty();
    }
    public static void main(String[] args){
        FirstCheck old=new FirstCheck();
        Build.VERSION.SDK_INT=33;assert old.mount()==null&&old.view.alpha==1;
        Build.VERSION.SDK_INT=34;
        old.wrapper.children.clear();assert old.mount()==null&&old.window.mounts==0;
        new FirstCheck().start();
        Build.VERSION.SDK_INT=35;
        for(int i=0;i<7;i++)new FirstCheck().cancel(i);
        FirstCheck bad=new FirstCheck();bad.window.fail=true;
        try{bad.mount();throw new AssertionError();}catch(IllegalStateException ok){}
        assert bad.holder.cb==null&&bad.player.listener==null&&bad.view.listener==null;
        System.out.println("First-window API gate, holder/layout order, cancellation, remount and ownership passed");
    }
}
''')
    classes = root / 'classes'
    run(['java','-Xmx192m','-Djava.io.tmpdir='+str(root),'-jar','tools/ecj.jar','-source','8','-target','8',
         '-warn:none','-proc:none','-d',classes,*root.rglob('*.java'),
         'tools/native-sand/optional/SandFirstWindow.java'],check=True)
    run(['java','-ea','-cp',classes,pkg+'FirstCheck'],check=True)

Path('lab').mkdir(exist_ok=True)
with TemporaryDirectory(dir='lab') as temp:
    check(Path(temp))
