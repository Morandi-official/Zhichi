"""Run the production SandFrames probe against a controllable PixelCopy driver.

Compile the Android implementation against the real API first. The small doubles
below run only on the test JVM, without loading the hardware encoder.
"""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import os

root = Path('android/src/cn/twoplay/arcade')
platform = Path('tools/sdk/android-35/android.jar')
code = {
    'android.os.Looper': '''
public class Looper {
    static final Looper main = new Looper();
    public static Looper getMainLooper(){return main;}
}
''',
    'android.os.SystemClock': '''
public class SystemClock {
    static long now=3000;
    public static long uptimeMillis(){return now;}
}
''',
    'android.os.Handler': '''
import java.util.*;
public class Handler {
    static final TreeMap<Long,List<Runnable>> queue=new TreeMap<>();
    public Handler(Looper l){}
    public boolean post(Runnable r){return postDelayed(r,0);}
    public boolean postDelayed(Runnable r,long dt){return postAtTime(r,SystemClock.now+dt);}
    public boolean postAtTime(Runnable r,long t){return queue.computeIfAbsent(t,k->new ArrayList<>()).add(r);}
    public void removeCallbacks(Runnable r){for(List<Runnable> tasks:queue.values())tasks.removeIf(t->t==r);}
    public static void tick(long dt){
        long end=SystemClock.now+dt;int left=2000;
        while(!queue.isEmpty()&&queue.firstKey()<=end){
            assert --left>0:"runaway capture loop";
            SystemClock.now=Math.max(SystemClock.now,queue.firstKey());
            List<Runnable> tasks=queue.firstEntry().getValue();
            if(tasks.isEmpty())queue.pollFirstEntry();
            else tasks.remove(0).run();
        }
        SystemClock.now=end;
    }
}
''',
    'android.os.HandlerThread': '''
public class HandlerThread {
    public static int live;
    private boolean closed;
    public HandlerThread(String name,int priority){}
    public Looper getLooper(){return new Looper();}
    public void start(){++live;}
    public boolean quitSafely(){if(!closed){--live;closed=true;}return true;}
}
''',
    'android.view.Surface': '''
public class Surface {public boolean valid=true; public boolean isValid(){return valid;}}
''',
    'android.view.SurfaceHolder': '''
public interface SurfaceHolder {
    interface Callback {
        void surfaceCreated(SurfaceHolder h);
        void surfaceChanged(SurfaceHolder h,int format,int w,int height);
        void surfaceDestroyed(SurfaceHolder h);
    }
    void addCallback(Callback cb);
    void removeCallback(Callback cb);
    Surface getSurface();
    android.graphics.Rect getSurfaceFrame();
}
''',
    'android.view.SurfaceView': '''
public class SurfaceView implements SurfaceHolder {
    public final Surface surface=new Surface();
    public boolean shown=true;
    public Callback cb;
    public boolean isShown(){return shown;}
    public SurfaceHolder getHolder(){return this;}
    public void addCallback(Callback c){cb=c;}
    public void removeCallback(Callback c){if(cb==c)cb=null;}
    public Surface getSurface(){return surface;}
    public android.graphics.Rect getSurfaceFrame(){return new android.graphics.Rect();}
}
''',
    'android.graphics.Rect': '''
public class Rect { public int width(){return 1080;} public int height(){return 1920;} }
''',
    'android.graphics.Bitmap': '''
public class Bitmap {
    public enum Config { ARGB_8888 }
    public enum CompressFormat { JPEG }
    public static int mode,compressions;
    int w,h;
    public static Bitmap createBitmap(int w,int h,Config c){
        Bitmap b=new Bitmap();b.w=w;b.h=h;return b;
    }
    public void recycle(){assert w>0;w=h=0;}
    public int getWidth(){return w;}
    public int getHeight(){return h;}
    public void getPixels(int[] a,int off,int stride,int x,int y,int w,int h){
        assert this.w==36&&this.h==48;
        int n=mode==1?120:mode==2?a.length:0;
        for(int i=0;i<n;i++)a[i]=0xff000000|(i*83949);
    }
    public boolean compress(CompressFormat f,int q,java.io.OutputStream out){
        compressions++;
        try{out.write(9);return true;}catch(Exception impossible){throw new AssertionError();}
    }
}
''',
    'android.util.Base64': '''
public class Base64 {
    public static String encodeToString(byte[] a,int offset,int length,int flags){return "jpeg";}
}
''',
    'android.view.PixelCopy': '''
import android.graphics.Bitmap;
import android.os.Handler;
public class PixelCopy {
    public static int code,delay=10,copies;
    public interface OnPixelCopyFinishedListener {void onPixelCopyFinished(int result);}
    public static void request(Surface src,Bitmap dst,OnPixelCopyFinishedListener cb,Handler h){
        ++copies;
        assert src.valid;
        int result=code;
        if(result==-1)throw new IllegalArgumentException();
        if(delay>=0)h.postDelayed(()->{
            assert dst.getWidth()>0:"bitmap recycled during PixelCopy";
            cb.onPixelCopyFinished(result);
        },delay);
    }
}
''',
    'cn.twoplay.arcade.ProbeCheck': '''
import android.view.*;
import android.graphics.Bitmap;
import android.os.HandlerThread;
import static android.os.Handler.tick;
import java.util.*;
public class ProbeCheck implements SandFrames.Listener {
    final SurfaceView view=new SurfaceView();
    final SandFrames capture=new SandFrames(view,this);
    final List<Integer> stages=new ArrayList<>();
    int ready,frames;
    public void rendered(){assert ++ready==1;}
    public void probe(int n){stages.add(n);}
    public void frame(int id,String data,int w,int h,int age){
        assert ready==1&&data.equals("jpeg")&&w<=720&&h<=960;
        ++frames;
    }
    void begin(int delay,int result){
        PixelCopy.copies=0;PixelCopy.delay=delay;PixelCopy.code=result;
        capture.configure(true,false,false);
        view.cb.surfaceCreated(view);
        tick(0);
    }
    void end(){
        capture.close();capture.close();
        tick(4000);
        assert HandlerThread.live==0&&view.cb==null;
    }
    void status(){
        view.shown=false;
        begin(10,3);assert capture.probeStage()==40;
        view.shown=true;tick(160);assert capture.probeStage()==41;
        tick(10);assert capture.probeStage()==42;
        PixelCopy.code=4;tick(220);assert capture.probeStage()==42;
        tick(10);assert capture.probeStage()==43;
        PixelCopy.code=-1;tick(220);assert capture.probeStage()==45;
        PixelCopy.code=0;tick(230);assert capture.probeStage()==38;
        Bitmap.mode=1;tick(230);assert capture.probeStage()==46&&ready==0;
        for(int i=0;i<24;i++){view.cb.surfaceChanged(view,1,1080,1920-i);tick(10);}
        assert ready==1&&Bitmap.compressions==0;
        int count=PixelCopy.copies;
        tick(2500);assert PixelCopy.copies==count&&HandlerThread.live==0;
        assert stages.equals(Arrays.asList(40,41,42,43,45,38,46)):stages;
        capture.configure(true,true,false);tick(50);assert frames==1;
        capture.configure(false,false,false);tick(1000);assert frames==1;
        end();
    }
    void late(){
        Bitmap.mode=2;
        begin(1850,0);
        PixelCopy.delay=10;PixelCopy.code=3;
        tick(1500);assert capture.probeStage()==44&&PixelCopy.copies==2;
        tick(350);assert ready==0&&capture.probeStage()==42;
        PixelCopy.code=0;tick(160);assert ready==1;
        end();
    }
    void silent(){
        begin(-1,0);tick(5000);capture.retry();tick(6000);
        assert PixelCopy.copies==2&&capture.probeStage()==44&&ready==0;
        end();
    }
    void timeout(){
        begin(10,2);tick(10);assert capture.probeStage()==44&&PixelCopy.copies==2;
        PixelCopy.code=0;tick(10);assert PixelCopy.copies==2;
        tick(230);assert ready==1;
        end();
    }
    void pause(){
        begin(120,0);
        capture.configure(false,false,false);
        tick(2000);assert ready==0&&PixelCopy.copies==1;
        capture.configure(true,false,false);tick(10);
        view.cb.surfaceDestroyed(view);tick(2000);
        assert ready==0&&capture.probeStage()==40;
        view.cb.surfaceCreated(view);tick(120);assert ready==1;
        end();
    }
    public static void main(String[] args){
        SandFrames.Cadence pace=new SandFrames.Cadence();
        assert pace.rate(1000,60)==60&&pace.rate(1000,30)==30;
        assert pace.bitrate(1000,60,true)==3200000&&pace.bitrate(1000,60,false)==3800000;
        pace.observe(1000,42,false);
        pace.observe(1050,45,false);
        assert pace.rate(1050,60)==60:"ignore short stalls";
        pace.observe(1100,48,false);
        assert pace.rate(1100,60)==30&&pace.bitrate(1100,60,true)==2100000;
        pace.observe(1200,15,true);
        assert pace.rate(1300,60)==24&&pace.bitrate(1300,60,true)==930000;
        assert pace.rate(3700,60)==30&&pace.rate(5200,60)==60;
        assert pace.rate(5200,30)==30;
        new ProbeCheck().status();
        new ProbeCheck().late();
        new ProbeCheck().silent();
        new ProbeCheck().timeout();
        new ProbeCheck().pause();
        System.out.println("SandFrames: status, resize, one retry, late / missing driver callbacks, pause, solo and sharing passed.");
    }
}
'''
}
with TemporaryDirectory() as tmp:
    target = Path(tmp)
    fixtures = []
    for name, body in code.items():
        file = target / (name.replace('.', '/') + '.java')
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text('package ' + name.rsplit('.', 1)[0] + ';\n' + body)
        fixtures.append(file)
    compiler = ['java', '-Xmx128m', '-jar', 'tools/ecj.jar', '-source', '8', '-target', '8',
                '-proc:none', '-warn:none', '-d', target, '-cp']
    run([*compiler, platform, root / 'SandFrames.java', root / 'BtEncoder.java'], check=True)
    cp = os.pathsep.join([tmp, str(platform)])
    run([*compiler, cp, *fixtures], check=True)
    run(['java', '-ea', '-cp', cp, 'cn.twoplay.arcade.ProbeCheck'], check=True)
