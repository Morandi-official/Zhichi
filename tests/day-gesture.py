"""Run the actual journal touch gate with synthetic Android overlay flags."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
root = Path(__file__).resolve().parents[1]
src = root / 'android/src/cn/twoplay/arcade'
host = (src / 'MainActivity.java').read_text()
media = (src / 'DayMedia.java').read_text()
assert 'dayGesture.touch(event,action,mediaHost())' in host
assert 'dayGesture.take(photo)' in host
assert 'dayGesture.clear();dayMedia.pause()' in host
assert 'dayGesture.clear();dayMedia.cancelHold()' in host
assert 'dayMediaAvailable(boolean photo){return (photo||!inCall)&&mayPickPhotos(game);}' in host
assert 'j.recorder.getActiveRecordingConfiguration()' in media
assert 'own.isClientSilenced()' in media
assert 'if(silenced(j))' in media and 'if(muted)finish(j,"error",MIC_BUSY)' in media
with TemporaryDirectory() as d:
    base = Path(d)
    files = {
        'MotionEvent.java': '''package android.view;
public class MotionEvent {
    public static final int ACTION_DOWN=0,ACTION_UP=1,ACTION_MOVE=2,ACTION_CANCEL=3,
        FLAG_WINDOW_IS_OBSCURED=1,FLAG_WINDOW_IS_PARTIALLY_OBSCURED=2;
    public int flags, count=1;
    public long time=17;
    public long getDownTime(){return time;}
    public int getFlags(){return flags;}
    public int getPointerCount(){return count;}
}''',
        'SystemClock.java': '''package android.os;
public class SystemClock {
    public static long at=12345;
    public static long uptimeMillis(){return at;}
}''',
        'Check.java': '''package cn.twoplay.arcade;
import android.os.SystemClock;
import android.view.MotionEvent;
public class Check {
    public static void main(String[] args){
        DayGesture g=new DayGesture();
        MotionEvent e=new MotionEvent();
        int valid=0;
        for(int d=0;d<4;d++)for(int m=0;m<4;m++)for(int u=0;u<4;u++){
            e.flags=d;g.touch(e,0,true);
            e.flags=m;g.touch(e,2,true);
            e.flags=u;g.touch(e,1,true);
            boolean safe=((d|m|u)&1)==0;
            assert !g.take(false);
            assert g.take(true)==safe;
            if(safe)valid++;
            assert !g.take(true);
        }
        assert valid==8;
        for(int flags=0;flags<4;flags++){
            e.flags=flags;g.touch(e,0,true);
            assert !g.take(true);
            assert g.take(false)==((flags&1)==0);
            assert !g.take(false);
            g.touch(e,1,true);
            assert !g.take(true);
        }
        e.flags=2;
        g.touch(e,0,true);g.touch(e,3,true);g.touch(e,1,true);
        assert !g.take(true);
        g.touch(e,0,true);g.touch(e,1,false);assert !g.take(true);
        g.touch(e,0,true);e.time++;g.touch(e,1,true);assert !g.take(true);
        g.touch(e,0,true);e.count=2;g.touch(e,2,true);e.count=1;
        g.touch(e,1,true);assert !g.take(true);
        g.touch(e,0,true);g.touch(e,1,true);SystemClock.at+=2001;assert !g.take(true);
        g.touch(e,0,true);g.clear();assert !g.take(false);
        g.keyDown();assert g.take(false);g.keyUp();assert !g.take(true);
        g.keyDown();g.keyUp();assert g.take(true);
        System.out.println("PASS 64 overlay combinations, mic hold, focus, stale, repeated, keyboard and multiple fingers");
    }
}'''
    }
    for path,text in files.items(): (base/path).write_text(text)
    run(['java','-Xmx160m','-jar',str(root/'tools/ecj.jar'),'-17','-proc:none','-d',d,
         str(src/'DayGesture.java'),*[str(base/f) for f in files]],check=True)
    run(['java','-ea','-cp',d,'cn.twoplay.arcade.Check'],check=True)

# Compile the real silencing policy separately. A phone call can be present
# without stealing capture. Only this recording's system flag is evidence.
with TemporaryDirectory() as d:
    base = Path(d)
    start = media.index("    private static boolean silenced(Job j)")
    body = media[start:media.index("    private static final String MIC_BUSY",start)]
    (base/'AudioRecordingConfiguration.java').write_text("""
package android.media;
public class AudioRecordingConfiguration {
    public boolean silent;
    public boolean isClientSilenced(){return silent;}
}""")
    (base/'MicCheck.java').write_text("""
import android.media.AudioRecordingConfiguration;
class MicCheck {
    static class Build {static class VERSION {static int SDK_INT=35;}}
    static class Job {Mic recorder;}
    static class Mic {
        AudioRecordingConfiguration own;
        boolean missing;
        AudioRecordingConfiguration getActiveRecordingConfiguration(){
            if(missing)throw new IllegalStateException();
            return own;
        }
    }
""" + body + """
    public static void main(String[] args){
        Job j=new Job();
        assert !silenced(j);
        j.recorder=new Mic();
        assert !silenced(j);
        j.recorder.own=new AudioRecordingConfiguration();
        assert !silenced(j);
        j.recorder.own.silent=true;
        assert silenced(j);
        Build.VERSION.SDK_INT=28;
        assert !silenced(j);
        Build.VERSION.SDK_INT=35;
        j.recorder.missing=true;
        assert !silenced(j);
        System.out.println("PASS per-recorder silencing, active, absent, unsupported and released");
    }
}
""")
    run(['java','-Xmx160m','-jar',str(root/'tools/ecj.jar'),'-17','-proc:none','-d',d,
         str(base/'AudioRecordingConfiguration.java'),str(base/'MicCheck.java')],check=True)
    run(['java','-ea','-cp',d,'MicCheck'],check=True)
