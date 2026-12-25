"""Run the actual tab release against a deterministic Android dispatch queue."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

shell = Path(__file__).resolve().parent.parent / 'android/src/cn/twoplay/arcade'
s = (shell/'SandHost.java').read_text()
release = s[s.index('    private AlbumRelease releasing;'):s.index('    private void sync()')]
test = """
import java.util.*;
class Check{
    static final class Build {static final class VERSION {static int SDK_INT=35;}}
    static final class MotionEvent{
        static final int ACTION_CANCEL=3;
        boolean recycled;
        int action=1;
        static MotionEvent obtain(MotionEvent original){
            if(original.recycled)throw new AssertionError();
            return new MotionEvent();
        }
        void setAction(int k){action=k;}
        void recycle(){assert !recycled;recycled=true;}
    }
    static final class SandMenu{
        Runnable commit,timeout;
        boolean active=true;
        ArrayList<Runnable> frames=new ArrayList<>();
        int starts;
        void albumReleased(){starts++;}
        boolean enteringAlbum(){return active;}
        boolean isHardwareAccelerated(){return true;}
        SandMenu getViewTreeObserver(){return this;}
        boolean isAlive(){return true;}
        void registerFrameCommitCallback(Runnable next){commit=next;}
        void postOnAnimation(Runnable next){frames.add(next);}
        void postDelayed(Runnable next,long d){timeout=next;}
        void removeCallbacks(Runnable next){if(timeout==next)timeout=null;}
        void invalidate(){}
    }
    static final class Engine {
        int taps,cancels;
        Engine view(){return this;}
        void dispatchTouchEvent(MotionEvent ev){
            assert !ev.recycled;
            if(ev.action==1)taps++;
            else if(ev.action==3)cancels++;
            else throw new AssertionError();
        }
    }
    SandMenu panel=new SandMenu();
    boolean resumed=true,blocked=false;
    Engine engine=new Engine();
""" + release + """
    AlbumRelease begin(){
        MotionEvent e=new MotionEvent();
        AlbumRelease r=new AlbumRelease(e);r.schedule();e.recycle();
        assert !r.event.recycled;
        return r;
    }
    void exercise(){
        AlbumRelease r=begin();
        assert engine.taps==0;
        Runnable old=panel.timeout;
        panel.commit.run();old.run();
        assert engine.taps==1&&panel.starts==1&&releasing==null&&r.event.recycled;
        begin();panel.timeout.run();panel.commit.run();
        assert engine.taps==2;
        begin();blocked=true;panel.commit.run();blocked=false;
        assert engine.cancels==1;
        begin();panel.active=false;panel.commit.run();panel.active=true;
        assert engine.cancels==2&&panel.starts==2;
        r=begin();r.finish(true);begin();r.run();
        assert engine.taps==2&&engine.cancels==3;
        panel.commit.run();assert engine.taps==3;
        r=begin();SandMenu original=panel;panel=new SandMenu();
        original.commit.run();assert r.event.recycled&&engine.taps==3;
        Build.VERSION.SDK_INT=26;
        begin();panel.frames.get(0).run();assert engine.taps==3;
        panel.frames.get(1).run();assert engine.taps==4;
    }
    public static void main(String[] args){
        new Check().exercise();
        System.out.println("Unity tab release: commit ordering, duplicates, blocked, cancellation, replacement and API 26 passed");
    }
}
"""
with TemporaryDirectory() as d:
    (Path(d)/'Check.java').write_text(test)
    run(['java','-Xmx128m','-jar',Path(__file__).resolve().parents[1]/'tools/ecj.jar','-source','8','-target','8','-proc:none','-d',d,'Check.java'],check=True,cwd=d)
    run(['java','-ea','-cp',d,'Check'],check=True)
