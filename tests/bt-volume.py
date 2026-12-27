"""Exercise the release BT volume control code on a JVM with two simulated devices.

Run python3 -B tests/bt-volume.py and check the pinned media ABI separately
using tests/bt-player-abi.py. No network, devices or account needed.
"""
from pathlib import Path
import runpy
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "android/src/cn/twoplay/arcade"
STUBS = runpy.run_path(str(ROOT / "tests/bt-cache.py"))["STUBS"]
STUBS.update({
    "android.view.KeyEvent": """
        public class KeyEvent {
            public static final int KEYCODE_VOLUME_UP=24, KEYCODE_VOLUME_DOWN=25,
                KEYCODE_VOLUME_MUTE=164, ACTION_DOWN=0, ACTION_UP=1;
            private int code, action, repeat;
            public KeyEvent(int c, int a, int r){code=c;action=a;repeat=r;}
            public int getKeyCode(){return code;}
            public int getAction(){return action;}
            public int getRepeatCount(){return repeat;}
        }""",
    "android.view.MotionEvent": """
        public class MotionEvent {
            public static final int ACTION_UP=1, ACTION_DOWN=0, ACTION_MOVE=2, ACTION_CANCEL=3;
            private int action, y;
            public MotionEvent(int a, int height){action=a;y=height;}
            public int getActionMasked(){return action;}
            public int getPointerCount(){return 1;}
            public float getY(){return y;}
        }""",
    "android.view.Window": """
        public class Window {
            public interface Callback {
                boolean dispatchKeyEvent(KeyEvent key);
                boolean dispatchTouchEvent(MotionEvent touch);
                int untouched(int a);
            }
            Callback listener;
            public void setCallback(Callback cb){listener=cb;}
            public Callback getCallback(){return listener;}
            public Window getDecorView(){return this;}
            public int getHeight(){return 1000;}
        }""",
    "android.app.Activity": """
        import android.view.*;
        public class Activity extends android.content.Context implements Window.Callback {
            final Window window=new Window();
            public Activity(){window.setCallback(this);}
            public final android.media.AudioManager audio=new android.media.AudioManager();
            public <T>T getSystemService(Class<T> type){return type.cast(audio);}
            public boolean focused=true;
            public boolean hasWindowFocus(){return focused;}
            public boolean isFinishing(){return false;}
            public boolean isDestroyed(){return false;}
            public void runOnUiThread(Runnable task){task.run();}
            public Window getWindow(){return window;}
            public int keys, touches, systemWrites;
            public boolean dispatchKeyEvent(KeyEvent event){keys++;return true;}
            public boolean dispatchTouchEvent(MotionEvent event){touches++;return true;}
            public int untouched(int a){return a;}
            public boolean swipe=true;
        }""",
    "android.os.SystemClock": """
        public class SystemClock {
            public static long now;
            public static long elapsedRealtime(){return now;}
        }""",
    "android.media.AudioManager": """
        public class AudioManager {
            public static final int STREAM_MUSIC=3, ADJUST_RAISE=1, FLAG_SHOW_UI=1;
            public boolean fixed,limited,blocked;
            public int level=7,steps,reads;
            public boolean isVolumeFixed(){if(blocked)throw new SecurityException();return fixed;}
            public int getStreamMaxVolume(int stream){assert stream==3;return 15;}
            public int getStreamVolume(int stream){assert stream==3;reads++;return level;}
            public void adjustStreamVolume(int stream,int direction,int flags){
                assert stream==3 && direction==1 && flags==1;
                assert !fixed && !blocked;
                steps++;
                if(!limited) level=Math.min(level+1,15);
            }
        }""",
    "android.media.audiofx.LoudnessEnhancer": """
        public class LoudnessEnhancer {
            public static int attached,gain,attempts;public static boolean unavailable;
            public LoudnessEnhancer(int id){assert id>0;attempts++; if(id==13)throw new UnsupportedOperationException();attached=id;}
            public void setTargetGain(int g){gain=g;}
            public int setEnabled(boolean enabled){assert enabled;return 0;}
            public boolean getEnabled(){return !unavailable;}
            public void release(){attached=0;gain=0;}
        }""",
    "a.G0": """public class G0 {public Object e=0,f=0;}""",
    "a.gl": """
        public class gl {
            public a.G0 M=new a.G0();public float p0=1;
            public int changes;
            public void h0(float value){
                assert Thread.currentThread()==a.BF.ui;
                p0=value;
                changes++;
            }
        }""",
})

for screen, player, manager, gesture, action in [
    ("NativePlayerActivity", "k", "S1", "V1", 2),
    ("LivePlayerActivity", "l", "z", "A", 1),
]:
    STUBS["com.chinasoul.bt." + screen] = f"""
        import android.view.MotionEvent;
        public class {screen} extends android.app.Activity {{
            public a.gl {player};
            public Object {manager}=new Object();
            public int {gesture};
            @Override public boolean dispatchTouchEvent(MotionEvent event){{
                if(event.getActionMasked()==MotionEvent.ACTION_MOVE){{
                    {gesture}=swipe?{action}:3;
                    if(swipe && {manager}!=null)systemWrites++;
                }}
                if(event.getActionMasked()==MotionEvent.ACTION_CANCEL && {manager}!=null)systemWrites++;
                return super.dispatchTouchEvent(event);
            }}
        }}"""

# Isolate input methods verbatim so they can run against minimal view fixtures.
main = (APP / "MainActivity.java").read_text()
session = (APP / "BtSession.java").read_text()
assert 'case "volume"' not in session and 'case "mediaLevel"' not in session
assert 'if(mediaKey(event))return true;' in main
assert 'cinema.setMediaLevel(percent);' in main
assert 'private int mediaLevel = 100;' in session
assert 'volatile String levels=' in session
assert 'String btAudioLevels(){return owner==game?cinema.audioLevels():"";}' in main
STUBS["cn.twoplay.arcade.MainActivity"] = """
    import android.view.KeyEvent;
    public class MainActivity {
        boolean inCall, mediaReady, visible=true;
        final BtSession cinema=new BtSession(this);
        boolean visibleApp(Sink target){return visible;}
        Sink game = new Sink();
        static class Sink {
            java.util.List<Integer> steps=new java.util.ArrayList<>();
            void evaluateJavascript(String s, Object callback) {
                assert s.contains("window.duoMediaKey(");
                steps.add(Integer.valueOf(s.substring(s.lastIndexOf("(")+1,s.lastIndexOf(")"))));
            }
        }
    """ + main[main.index("    boolean separateAudio()"):main.index("    @Override public boolean dispatchKeyEvent")] + "}"
STUBS["cn.twoplay.arcade.BtSession"] = """
    import android.view.*;
    import android.app.Activity;
    import android.os.SystemClock;
    import android.media.AudioManager;
    import java.lang.reflect.*;
    public class BtSession {
        private static final String BT="com.chinasoul.bt.";
        static final class Timer {
            Runnable pending;
            void removeCallbacks(Runnable task){if(pending==task)pending=null;}
            void postDelayed(Runnable task, int ms){assert pending==null;pending=task;}
        }
        final Timer handler=new Timer();
        final MainActivity home;
        BtSession(MainActivity owner){home=owner;}
        final BtPlayer.Volume volume=new BtPlayer.Volume();
        Activity front;
        boolean inPlayer=true;
        boolean xt,covered,privateVisit;
        static class XtPlayer { static class Volume {
            boolean apply(Activity a,int percent){return true;}
            int audioSession(){return 0;}
            void restore(Activity a){throw new AssertionError();}
        }}
        int mediaLevel=100;
        boolean visible(){return front!=null&&front.hasWindowFocus();}
        boolean active(){return true;}
        """ + session[session.index("    private VolumeWindow keys;"):session.index("    private WebView web;")] + """
        static Runnable intercept(MainActivity home, Activity screen) {
            return VolumeWindow.install(home,screen)::close;
        }
    """ + session[session.index("    private static final class VolumeWindow"):session.index("    // Only the call tile")] + "}"

CHECK = """
package cn.twoplay.arcade;
import android.app.Activity;
import android.view.*;
import com.chinasoul.bt.*;
import java.util.Arrays;
import android.media.audiofx.LoudnessEnhancer;
public class VolumeCheck {
    static void range(){
        BtPlayer.Volume mix=new BtPlayer.Volume();
        NativePlayerActivity vod=new NativePlayerActivity();
        vod.k=new a.gl();
        float last=-1;
        for(int i=0;i<=100;i++){
            double x=i*.01;
            double expected=i<50?4*x*x*(1-x):x;
            assert mix.apply(vod,i);
            assert vod.k.p0>last && Math.abs(vod.k.p0-expected)<.0000001;
            assert mix.apply(vod,i) && vod.k.changes==i+1; // No cumulative attenuation.
            assert PlaybackLevel.receiver(expected,.85)==expected;
            last=vod.k.p0;
        }
        assert last==1f && PlaybackLevel.gain(0)==0 && PlaybackLevel.gain(1)<.001;
        assert PlaybackLevel.gain(25)==.1875f && PlaybackLevel.gain(50)==.5f;
        for(double invalid:new double[]{Double.NaN,Double.POSITIVE_INFINITY,-1,1.01})
            assert PlaybackLevel.receiver(invalid,0)==0;
        mix.restore(vod);
        assert vod.k.p0==1f;
    }
    static void hardware(){
        MainActivity owner=new MainActivity();
        BtSession session=owner.cinema;
        NativePlayerActivity vod=new NativePlayerActivity();
        vod.k=new a.gl();session.front=vod;
        owner.inCall=true;owner.mediaReady=true;
        session.setMediaLevel(95);
        session.updateAudioMode();
        Window.Callback proxy=vod.getWindow().getCallback();
        assert proxy!=vod && session.audioLevels().equals("95,47,-1");
        assert vod.audio.reads==1 && vod.audio.steps==0;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        assert owner.game.steps.equals(Arrays.asList(5));
        session.setMediaLevel(100);
        // A held + crossing the app ceiling cannot change the system mixer.
        for(int i=1;i<=8;i++)proxy.dispatchKeyEvent(new KeyEvent(24,0,i));
        proxy.dispatchKeyEvent(new KeyEvent(24,1,0));
        assert vod.audio.steps==0 && session.audioLevels().equals("100,47,-1");
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        proxy.dispatchKeyEvent(new KeyEvent(24,0,1));
        proxy.dispatchKeyEvent(new KeyEvent(24,1,0));
        assert vod.audio.steps==1 && vod.audio.level==8;
        assert owner.game.steps.equals(Arrays.asList(5));
        session.setMediaLevel(100);
        assert session.audioLevels().equals("100,53,-1");
        proxy.dispatchTouchEvent(new MotionEvent(0,700));
        proxy.dispatchTouchEvent(new MotionEvent(2,100));
        proxy.dispatchTouchEvent(new MotionEvent(1,100));
        assert vod.systemWrites==0 && vod.audio.steps==1;
        proxy.dispatchKeyEvent(new KeyEvent(25,0,0));
        proxy.dispatchKeyEvent(new KeyEvent(164,0,0));
        assert owner.game.steps.equals(Arrays.asList(5,20,-5,0));
        session.covered=true;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        session.covered=false;vod.focused=false;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        vod.focused=true;vod.audio.fixed=true;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        vod.audio.fixed=false;vod.audio.blocked=true;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        assert vod.audio.steps==1;
        vod.audio.blocked=false;vod.audio.limited=true;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        assert vod.audio.steps==2 && vod.audio.level==8;
        session.privateVisit=true;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        session.setMediaLevel(100);
        assert session.audioLevels().isEmpty();
        assert vod.audio.steps==2;
        session.privateVisit=false;session.xt=true;
        session.setMediaLevel(100);
        assert session.audioLevels().isEmpty(); // No XT measurements published.
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        proxy.dispatchKeyEvent(new KeyEvent(24,0,1));
        proxy.dispatchKeyEvent(new KeyEvent(24,1,0));
        assert vod.audio.steps==3 && vod.audio.level==8; // Safety limit applies to XT too.
        session.xt=false;session.inPlayer=false;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        assert vod.audio.steps==3;
        session.inPlayer=true;session.setMediaLevel(60);
        assert session.audioLevels().equals("60,53,0");
        owner.inCall=false;session.updateAudioMode();
        assert session.audioLevels().isEmpty() && vod.audio.steps==3;
    }
    static void retry(){
        long[] now={0};
        BtLoudness b=new BtLoudness(Runnable::run,()->now[0]);
        LoudnessEnhancer.attempts=0;LoudnessEnhancer.unavailable=true;
        b.set(43,100);
        assert b.status()==2 && LoudnessEnhancer.attached==0;
        for(int i=0;i<500;i++){now[0]=i;b.set(43,100);}
        assert LoudnessEnhancer.attempts==1;
        LoudnessEnhancer.unavailable=false;
        now[0]=500;b.set(43,100);
        assert b.status()==1 && LoudnessEnhancer.attempts==2 && LoudnessEnhancer.gain==600;
        b.set(13,100);
        assert b.status()==2;
        for(int i=0;i<100;i++){now[0]+=5000;b.set(13,100);}
        assert LoudnessEnhancer.attempts==6 && b.status()==2;
        b.set(81,90);assert b.status()==1 && LoudnessEnhancer.gain==300;
        b.clear();assert b.status()==0 && LoudnessEnhancer.attached==0;
        java.util.List<Runnable> delayed=new java.util.ArrayList<>();
        BtLoudness queued=new BtLoudness(delayed::add,()->now[0]);
        queued.set(45,100);queued.set(47,99);queued.clear();
        delayed.forEach(Runnable::run);
        assert queued.status()==0 && LoudnessEnhancer.attached==0 && LoudnessEnhancer.attempts==7;
    }
    static void inputs(Activity screen) throws Exception {
        MainActivity owner=new MainActivity();
        assert !owner.mediaKey(new KeyEvent(24,0,0));
        owner.inCall=true;
        assert !owner.mediaKey(new KeyEvent(24,0,0));
        owner.mediaReady=true;
        Runnable detach=BtSession.intercept(owner,screen);
        Window.Callback proxy=screen.getWindow().getCallback();
        assert proxy!=screen && proxy.untouched(28)==28;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        proxy.dispatchKeyEvent(new KeyEvent(24,1,0));
        proxy.dispatchKeyEvent(new KeyEvent(25,0,1));
        proxy.dispatchKeyEvent(new KeyEvent(164,0,0));
        proxy.dispatchKeyEvent(new KeyEvent(164,0,1));
        proxy.dispatchKeyEvent(new KeyEvent(164,1,0));
        assert screen.keys==0 && owner.game.steps.equals(Arrays.asList(5,-5,0));
        proxy.dispatchKeyEvent(new KeyEvent(23,0,0));
        assert screen.keys==1;
        if(BtPlayer.player(screen)){
            String mixer=screen instanceof NativePlayerActivity?"S1":"z";
            Object original=screen.getClass().getField(mixer).get(screen);
            proxy.dispatchTouchEvent(new MotionEvent(0,500));
            proxy.dispatchTouchEvent(new MotionEvent(2,400));
            proxy.dispatchTouchEvent(new MotionEvent(2,0));
            proxy.dispatchTouchEvent(new MotionEvent(3,0));
            assert screen.systemWrites==0 && screen.touches==4;
            assert original==screen.getClass().getField(mixer).get(screen);
            assert owner.game.steps.equals(Arrays.asList(5,-5,0,10,10));
            screen.swipe=false;
            proxy.dispatchTouchEvent(new MotionEvent(0,500));
            proxy.dispatchTouchEvent(new MotionEvent(2,800));
            proxy.dispatchTouchEvent(new MotionEvent(1,800));
            assert screen.touches==7 && owner.game.steps.size()==5;
        }
        owner.visible=false;
        proxy.dispatchKeyEvent(new KeyEvent(24,0,0));
        assert screen.keys==2;
        detach.run();
        assert screen.getWindow().getCallback()==screen;
        screen.getWindow().getCallback().dispatchKeyEvent(new KeyEvent(24,0,0));
        assert screen.keys==3;
    }

    public static void main(String[] args) throws Exception {
        a.BF.ui=Thread.currentThread();
        NativePlayerActivity first=new NativePlayerActivity(), other=new NativePlayerActivity();
        LivePlayerActivity live=new LivePlayerActivity();
        BtPlayer.Volume local=new BtPlayer.Volume(), remote=new BtPlayer.Volume();
        assert !local.apply(first,60);
        first.k=new a.gl();other.k=new a.gl();live.l=new a.gl();
        assert local.apply(first,35) && remote.apply(other,82);
        assert first.k.p0==PlaybackLevel.gain(35) && other.k.p0==.82f;
        assert local.apply(first,35) && first.k.changes==1;
        assert local.apply(first,0) && first.k.p0==0;
        assert local.apply(first,63) && first.k.p0==.63f;
        assert !local.apply(first,-1) && !local.apply(first,101);
        first.k=new a.gl();
        first.k.p0=0; // Tunnel decoder is temporarily muted by BT itself.
        assert !local.apply(first,63) && first.k.p0==0;
        first.k.p0=1;
        assert local.apply(first,63) && first.k.p0==.63f;
        assert local.apply(live,47) && live.l.p0==PlaybackLevel.gain(47);
        assert first.k.p0==.63f && other.k.p0==.82f;
        local.restore(first);assert first.k.p0==1f && live.l.p0==PlaybackLevel.gain(47) && other.k.p0==.82f;
        local.restore(live);assert live.l.p0==1f;
        first.k.p0=.82f;local.restore(first);assert first.k.p0==.82f;
        assert local.apply(first,0);local.restore(first);assert first.k.p0==.82f;
        assert local.apply(first,20);first.k.p0=0f;local.restore(first);assert first.k.p0==0f;
        first.k.p0=1f;assert local.apply(first,10);first.k.p0=.5f;local.restore(first);assert first.k.p0==.5f;
        // The last call was muted. Opening BT without a call must not touch
        // the player, intercept its controls or schedule a mixer callback.
        BtLoudness boost=new BtLoudness(Runnable::run);
        assert local.apply(first,100) && local.audioSession()==0;
        first.k.M.e=51;
        assert local.apply(first,100) && local.audioSession()==0;
        first.k.M.f=51;
        assert local.apply(first,100) && local.audioSession()==51;
        boost.set(local.audioSession(),100);
        assert android.media.audiofx.LoudnessEnhancer.attached==51 && android.media.audiofx.LoudnessEnhancer.gain==600;
        boost.set(71,90);
        assert android.media.audiofx.LoudnessEnhancer.attached==71 && android.media.audiofx.LoudnessEnhancer.gain==300;
        boost.set(71,80);
        assert android.media.audiofx.LoudnessEnhancer.attached==0;
        boost.set(13,100);boost.set(0,100);
        assert android.media.audiofx.LoudnessEnhancer.attached==0;
        boost.set(51,100);boost.clear();
        assert android.media.audiofx.LoudnessEnhancer.attached==0;
        range();retry();hardware();
        BtSession s=new MainActivity().cinema;
        NativePlayerActivity vod=new NativePlayerActivity();vod.k=new a.gl();
        s.front=vod;s.home.mediaReady=true;s.setMediaLevel(0);s.updateAudioMode();
        assert vod.k.changes==0 && s.handler.pending==null && vod.getWindow().getCallback()==vod;
        s.home.inCall=true;s.updateAudioMode();
        assert vod.k.p0==0 && s.handler.pending!=null && vod.getWindow().getCallback()!=vod;
        s.setMediaLevel(21);assert vod.k.p0==PlaybackLevel.gain(21);
        Runnable stale=s.handler.pending;
        s.home.inCall=false;s.updateAudioMode();stale.run();
        assert vod.k.p0==1 && s.handler.pending==null && vod.getWindow().getCallback()==vod;
        s.setMediaLevel(7);assert vod.k.p0==1;
        s.home.inCall=true;s.updateAudioMode();
        assert vod.k.p0==PlaybackLevel.gain(7);
        s.front=null;s.home.inCall=false;s.updateAudioMode();
        s.front=vod;s.updateAudioMode();
        assert vod.k.p0==1 && s.handler.pending==null;
        inputs(first);inputs(live);inputs(new Activity());
        System.out.println("BT local VOD/live volume, two devices, hardware fallback, safe limits, gain retries, mute, replacement, swipes and teardown passed.");
    }
}
"""


def run():
    lab = ROOT / "lab"
    lab.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=lab) as tmp:
        work = Path(tmp)
        for name, text in STUBS.items():
            package, simple = name.rsplit(".", 1)
            (work / f"{simple}.java").write_text(f"package {package};\n{text}")
        (work / "VolumeCheck.java").write_text(CHECK)
        subprocess.run(["java", "-jar", ROOT / "tools/ecj.jar", "-17", "-proc:none", "-encoding",
                        "UTF-8", "-d", work, APP / "PlaybackLevel.java", APP / "BtPlayer.java", APP / "BtLoudness.java", *work.glob("*.java")],
                       check=True, timeout=30)
        subprocess.run(["java", "-ea", "-cp", work, "cn.twoplay.arcade.VolumeCheck"],
                       check=True, timeout=20)


if __name__ == "__main__":
    run()
