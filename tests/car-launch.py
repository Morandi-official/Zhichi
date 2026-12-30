"""Replay the actual player and reader launch gates and verify extraction with a synthetic APK."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
from hashlib import sha256
from zipfile import ZipFile
import os

base = Path('android/src/cn/twoplay/arcade')
activity = (base / 'MainActivity.java').read_text()
session = (base / 'CarSession.java').read_text()
module = (base / 'CarModule.java').read_text()


def take(src, begin, end):
    pos = src.index(begin)
    return src[pos:src.index(end, pos)]


java = """
import java.io.*;
import java.security.MessageDigest;
import java.util.zip.*;
class MotionEvent {
    static final int ACTION_DOWN=0,ACTION_UP=1,ACTION_MOVE=2,ACTION_CANCEL=3;
    static final int FLAG_WINDOW_IS_OBSCURED=1,FLAG_WINDOW_IS_PARTIALLY_OBSCURED=2;
    int action,flags,pointers=1;
    long start=5;
    int getFlags(){return flags;}
    int getActionMasked(){return action;}
    int getPointerCount(){return pointers;}
    long getDownTime(){return start;}
}
class Base {boolean dispatchTouchEvent(MotionEvent e){return true;}}
class MainActivity extends Base {
    static class Build {static class VERSION {static int SDK_INT=35;}}
    static class SystemClock {static long time=5000;static long uptimeMillis(){return time;}}
    static class DayVoice {static int TOUCH=1;}
    static class DayGesture {boolean touch(MotionEvent e,int action,boolean valid){return valid;}}
    DayGesture dayGesture=new DayGesture();
    boolean mediaHost(){return true;}
    @interface JavascriptInterface {}
    Object stage=new Object(), storageOwner;
    MainActivity calls=this, photos=this, cinema=this, sand=this, dayMedia=this, readerVoice=this,
            music=this,profile=this,owner=this,game=this,musicPage=this;
    boolean foreground=true,focused=true,authorized=true,busy,playingFast,other;
    long dayTouch=-5000;
    int launches;
    Runnable ui;
    Object getParent(){return stage;}
    boolean trusted(MainActivity a){return a==this;}
    boolean hasWindowFocus(){return focused;}
    boolean active(){return busy;}
    boolean dispatch(MotionEvent e){return false;}
    boolean memberAllows(String t){return authorized && "local".equals(t);}
    void storageInteraction(){storageOwner=this;}
    void cancelHold(){} void press(int i){} void releasePress(int i){}
    void interaction(boolean tap){other=tap;} void interaction(){} void entryTap(boolean tap){other|=tap;}
    boolean switching(){return false;} boolean prompting(){return false;}
    void stop(){} void close(){} void runOnUiThread(Runnable r){ui=r;}
    boolean launch(java.util.function.Consumer<String> listener){launches++;return true;}
    void musicEvent(String result){}

    MainActivity readerCall=this,rtcRoom=this;
    boolean inCall,hasCamera;
    int panels;
    static class CarStage {
        interface Output {
            void panel(android.view.Surface s,int w,int h);
            void picture(String sid,byte[] data);
            boolean measuring();
            void timing(android.view.Surface s,int fps,int p95,int max);
        }
    }
    void attach(Intent target,CarStage.Output output){assert inCall && target!=null;output.panel(null,0,0);}
    boolean musicVideo(){return inCall;}
    boolean musicMeasuring(){return false;}
    void musicSample(android.view.Surface s,int fps,int p95,int max){}
    void musicSurface(android.view.Surface s,int w,int h){panels++;}
    void video(boolean on){hasCamera=on;}
    static class android {
        static class view {static class Surface {}}
        static class content {
            static class ActivityNotFoundException extends RuntimeException {private static final long serialVersionUID=1L;}
        }
        static class widget { static class Toast {
            static final int LENGTH_LONG=1;
            static Toast makeText(Object unused,String s,int x){return new Toast();}
            void show(){}
        }}
    }
    static class Intent {
        Intent setClassName(String p,String c){
            assert "ours".equals(p) && "io.legado.app.ui.main.MainActivity".equals(c);
            return this;
        }
    }
    static class JSONObject {JSONObject(String s){}static String quote(String s){return s;}}
    MainActivity readerFiles=this,readerFetch=this;
    int readerLaunches,picks;
    boolean allows(String t){return authorized && "local".equals(t);}
    void pick(){picks++;} void request(JSONObject o){} void cancel(){} void speak(String s){}
    void startActivity(Intent it){readerLaunches++;}

    static class ComponentInfo {
        boolean enabled=true,exported;
        String packageName="ours",processName="ours.music";
    }
    static class ComponentName {ComponentName(String p,String n){}}
    static class PackageManager {
        static class NameNotFoundException extends Exception {private static final long serialVersionUID=1L;}
        int checks;
        ComponentInfo entry=new ComponentInfo();
        ComponentInfo getActivityInfo(ComponentName c,int f) throws NameNotFoundException {checks++;return entry;}
    }
    MainActivity host=this;
    final String pkg="ours",MAIN="loader",RN="home";
    String getPackageName(){return pkg;}
    PackageManager pm=new PackageManager();
    PackageManager getPackageManager(){return pm;}
""" + take(activity,'private volatile long musicTouch=', 'private boolean musicAway;') \
    + take(activity, 'private void musicInteraction(', '// Only the local WebView') \
    + take(activity, 'private boolean musicLaunchGesture(', '@JavascriptInterface public String musicSession') \
    + take(activity, '@JavascriptInterface public String musicMini(', '@JavascriptInterface public boolean readerAction(') \
    + take(activity, '@JavascriptInterface public boolean readerAction(', '@JavascriptInterface public String dayAction') \
    + take(session, 'private volatile boolean privatePlayer;', 'private MediaBrowser') \
    + take(session, 'private boolean own(', 'private boolean allowed(') + """
    MotionEvent event=new MotionEvent();
    void send(int a,int f){event.action=a;event.flags=f;SystemClock.time+=8;dispatchTouchEvent(event);}
    void tap(int down,int move,int up){send(0,down);send(2,move);send(1,up);}
    boolean open(){return musicAction("local","open","");}
    boolean read(){return readerAction("local","native","");}
    int localControls,rejections;
    boolean visible(){return false;}
    void miniClose(){}
    String miniStatus(){return "ok";}
    boolean miniControl(String op,String track,int pos,Runnable rejected){localControls++;return true;}
    void evaluateJavascript(String script,Object cb){
        assert script.contains("duoMusicMiniRejected")&&script.contains("track:4,op:");rejections++;
    }
    String local(){return musicMini("local","pause","4",0);}
    void checkMini(){
        assert "ok".equals(musicMini("local","status","",0));
        assert !"true".equals(local());
        for(int d=0;d<4;d++)for(int m=0;m<4;m++)for(int u=0;u<4;u++){
            tap(d,m,u);
            boolean clear=((d|m|u)&MotionEvent.FLAG_WINDOW_IS_OBSCURED)==0;
            assert "true".equals(local())==clear;
            if(clear){
                int before=localControls;
                ui.run();
                assert localControls==before+1 && !"true".equals(local());
            }
        }
        assert localControls==8;
        tap(0,0,0);
        assert !"true".equals(musicMini("remote","pause","4",0));
        assert !"true".equals(musicMini("local","play","",0));
        assert !"true".equals(musicMini("local","load","4",0));
        assert !"true".equals(musicMini("local","seek","4",-1));
        assert !"true".equals(musicMini("local","next","4",42000));
        assert "true".equals(musicMini("local","seek","4",42000));
        focused=false;ui.run();ui.run();focused=true;assert rejections==1;
        tap(0,0,0);assert "true".equals(local());authorized=false;ui.run();authorized=true;
        tap(0,0,0);assert "true".equals(local());SystemClock.time+=2201;ui.run();ui.run();assert rejections==2;
        tap(0,0,0);assert "true".equals(local());foreground=false;ui.run();
        assert localControls==8 && "null".equals(musicMini("local","status","",0));
        System.out.println("PASS local playback tap / overlay, stale, background and cross-role rejection");
    }
    void checkReader(){
        assert !read();
        for(int d=0;d<4;d++)for(int m=0;m<4;m++)for(int u=0;u<4;u++){
            tap(d,m,u);
            // A floating window is fine unless it covers the actual point
            // at any time during the gesture.
            boolean clear=((d|m|u)&MotionEvent.FLAG_WINDOW_IS_OBSCURED)==0;
            assert read()==clear;
            if(clear) {
                int before=readerLaunches;
                ui.run();
                assert readerLaunches==before+1 && !read() && !open();
            }
        }
        assert readerLaunches==8;
        // An unrelated overlay may not grant media import or audio controls.
        tap(2,2,2);
        assert !readerAction("local","pick","") && !readerAction("local","speak","text");
        assert !musicGesture() && !other && storageOwner==null;
        assert !readerAction("remote","native","") && !readerAction("local","native","url");
        assert read();ui.run();assert readerLaunches==9 && !read() && !open();
        tap(0,0,0);assert readerAction("local","pick","");ui.run();assert picks==1;
        send(0,2);send(3,0);send(1,0);assert !read();
        send(0,2);event.pointers=2;send(2,0);event.pointers=1;send(1,2);assert !read();
        send(0,2);event.start++;send(1,2);assert !read();
        tap(2,2,2);SystemClock.time+=2201;assert !read();
        busy=true;tap(2,2,2);busy=false;assert !read();
        tap(2,2,2);assert read();authorized=false;ui.run();assert !read();authorized=true;
        tap(2,2,2);assert read();focused=false;ui.run();focused=true;
        tap(2,2,2);assert read();send(0,1);ui.run();
        tap(0,0,0);assert read();foreground=false;ui.run();foreground=true;
        tap(0,0,0);assert read();musicPage=null;ui.run();assert !read();musicPage=game;
        assert readerLaunches==9;
        Build.VERSION.SDK_INT=29;tap(0,0,0);assert !read();
        Build.VERSION.SDK_INT=30;tap(0,0,0);assert read();ui.run();assert readerLaunches==10;
        Build.VERSION.SDK_INT=35;
        assert panels==0 && !hasCamera;
        inCall=true;tap(2,2,2);assert read();ui.run();
        assert readerLaunches==11 && panels==1 && hasCamera;
        tap(1,1,1);assert !read() && !open() && panels==1;
        System.out.println("PASS reader 64 overlays, original activity, cancellation, strict import, API gate and single use");
    }
    void check(){
        pm.entry.exported=true;assert !available();
        pm.entry.exported=false;pm.entry.processName="other";assert !available();
        pm.entry.processName="ours.music";pm.checks=0;
        assert available()&&available()&&pm.checks==2;
        assert !open();
        for(int d=0;d<4;d++)for(int m=0;m<4;m++)for(int u=0;u<4;u++){
            int flags=d|m|u;
            tap(d,m,u);
            assert musicGesture()==(flags==0);
            assert open()==((flags&1)==0);
            if(u==2)assert !other && storageOwner==null;
            if(d==2 && u==2)assert dayTouch<0;
            if((flags&1)==0){int before=launches;ui.run();assert launches==before+1&&!open()&&!read();}
        }
        assert launches==8 && pm.checks==2;
        send(0,2);send(3,0);send(1,0);assert !open();
        send(0,2);event.pointers=2;send(2,0);event.pointers=1;send(1,2);assert !open();
        send(0,2);event.start++;send(1,2);assert !open();
        tap(2,2,2);SystemClock.time+=2201;assert !open();
        busy=true;tap(2,2,2);busy=false;assert !open();
        tap(2,2,2);assert !musicAction("remote","open","")&&!musicAction("local","open","url");
        assert open();authorized=false;ui.run();assert launches==8&&!open();authorized=true;
        tap(2,2,2);assert open();focused=false;ui.run();assert launches==8;focused=true;
        tap(2,2,2);assert open();send(0,1);ui.run();assert launches==8;
        tap(0,0,0);assert open();foreground=false;ui.run();assert launches==8;
        System.out.println("PASS 64 overlay combinations, strict sharing, focus, ownership, cancellation and cached manifest checks");
    }

    static class ApplicationInfo { String dataDir=".",sourceDir="bundle.zip"; }
    static final String SHA="DIGEST";
    static final long SIZE=BYTES;
""" + take(module, 'private static boolean sealed(', 'static boolean running()') + """
    public static void main(String[] args) throws Exception {
        new MainActivity().check();
        new MainActivity().checkReader();
        new MainActivity().checkMini();
        ApplicationInfo info=new ApplicationInfo();
        for(String type:new String[]{"short", "long", "wrong"}){
            info.sourceDir=type+".zip";
            try{loadModule(info);throw new AssertionError(type);}catch(IOException expected){}
            assert new File("code_cache/car-player").list().length==0;
        }
        info.sourceDir="bundle.zip";
        File first=loadModule(info);
        assert valid(first);
        info.sourceDir="missing.zip";
        assert first.equals(loadModule(info));
        assert first.setWritable(true) && !valid(first);
        try(RandomAccessFile f=new RandomAccessFile(first,"rw")){f.write(42);}
        assert first.setReadOnly() && !valid(first);
        info.sourceDir="bundle.zip";
        assert valid(loadModule(info));
        System.out.println("PASS sealed extraction, warm reuse, size/digest rejection and corrupt cache replacement");
    }
}
"""
payload = bytes(range(256)) * 530
java = java.replace('DIGEST', sha256(payload).hexdigest()).replace('BYTES', str(len(payload)))
ecj = Path(os.environ.get('ECJ_JAR', 'tools/ecj.jar')).resolve()
with TemporaryDirectory() as temp:
    code = Path(temp) / 'MainActivity.java'
    code.write_text(java)
    for name, data in [('bundle', payload), ('short', payload[:-1]), ('long', payload+b'.'), ('wrong', payload[::-1])]:
        with ZipFile(Path(temp) / (name+'.zip'), 'w') as apk:
            apk.writestr('music/car62.apk', data)
    run(['java', '-Xmx150m', '-jar', ecj, '-source', '8', '-target', '8', '-proc:none', '-d', temp, code], cwd=temp, check=True)
    run(['java', '-ea', '-cp', temp, 'MainActivity'], cwd=temp, check=True)
