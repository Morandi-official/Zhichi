"""Run the actual tab release against a deterministic Android dispatch queue."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

shell = Path(__file__).resolve().parent.parent / 'android/src/cn/twoplay/arcade'
s = (shell/'SandHost.java').read_text()
release = s[s.index('    private AlbumRelease releasing;'):s.index('    private void sync()')]
ticket_gate = s[s.index('    private int passTotal;'):s.index('    private long pressAt;')]
# Run the real pre-wallet dispatch, including the Sand token and grant path.
wallet_gate = s[s.index('    void wallet(String id,'):s.index('        Consumer<int[]> reply=data->')]+"    }"
test = """
import java.util.*;
import java.util.function.Consumer;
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
    static final class SandPassport{static final int MAX_GRANTS=10000;}
    static final class SandMenu{
        boolean enabled,frozen;
        void display(boolean running,boolean casting,boolean paused){enabled=running;frozen=paused;}
        Runnable commit,timeout;
        boolean active=true;
        ArrayList<Runnable> frames=new ArrayList<>();
        int starts;
        void albumReleased(){starts++;}
        boolean album;
        int shown,spent,failures;
        boolean inAlbum(){return album;}
        void passes(int total,int used){shown=Math.max(0,total-used);}
        void passResult(boolean ok){if(ok)spent++;else failures++;}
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
    static class Engine {
        int taps,cancels;
        Engine view(){return this;}
        void dispatchTouchEvent(MotionEvent ev){
            assert !ev.recycled;
            if(ev.action==1)taps++;
            else if(ev.action==3)cancels++;
            else throw new AssertionError();
        }
    }
    static class SandProcess extends Engine{
        int reads,writes,last;
        Consumer<int[]> answer;
        void voucher(int level,int completed,int serial,Consumer<int[]> callback){
            if(level==0){assert completed==0&&serial==0;reads++;}
            else{assert level>completed+1&&serial>=1&&serial<=10000;last=serial;writes++;}
            answer=callback;
        }
    }
    boolean owns(String id){return "mounted".equals(id);}
    boolean live(){return foreground;}
    boolean rendered=true,foreground=true,laidOut=true,held=false,sharing=false;
    SandMenu panel=new SandMenu();
    boolean resumed=true,blocked=false;
    Engine engine=new Engine();
""" + release + ticket_gate + wallet_gate + """
    void grant(int n){wallet("mounted",0,"passes",n,0,0,0);}
    void grant(){grant(2);}
    void exerciseBatch(int original,int used,int total){
        SandProcess process=new SandProcess();
        engine=process;panel.album=true;
        grant(original);assert process.reads==1;
        process.answer.accept(new int[]{used});assert panel.shown==Math.max(0,original-used);
        grant(total);grant(total);grant(original);grant(10001);
        assert panel.shown==total-used&&passTotal==total&&process.reads==1;
        for(int i=used;i<total;i++){
            int prior=process.writes;
            passRequest(i+2,i,i);passRequest(i+2,i,i+2);
            assert process.writes==prior; // stale serial and skipped serial
            passRequest(i+2,i,i+1);
            assert process.writes==prior+1&&process.last==i+1;
            grant(total);process.answer.accept(new int[]{i+1});
            grant(total);grant(original);
            assert panel.shown==total-i-1&&passUsed==i+1;
        }
        int prior=process.writes;
        passRequest(9,5,total+1);assert process.writes==prior&&panel.shown==0;
    }
    void exerciseLostReceipt(){
        SandProcess process=new SandProcess();engine=process;panel.album=true;
        grant(2);grant(7);process.answer.accept(new int[]{1});
        assert panel.shown==6;passRequest(9,5,2);process.answer.accept(null);
        assert passUsed<0;panel.timeout.run();process.answer.accept(new int[]{2});
        assert panel.shown==5;passRequest(9,5,2);
        assert process.writes==1;passRequest(12,8,3);
        grant(12);process.answer.accept(new int[]{3});assert panel.shown==9;
    }
    void exercisePasses(){
        displayPanel();assert panel.enabled&&!panel.frozen;
        held=true;displayPanel();assert !panel.enabled&&panel.frozen;
        blocked=true;displayPanel();assert !panel.enabled&&!panel.frozen;
        blocked=false;foreground=false;displayPanel();assert !panel.enabled&&!panel.frozen;
        foreground=true;held=false;displayPanel();assert panel.enabled&&!panel.frozen;
        SandProcess process=new SandProcess();
        engine=process;
        checkPasses();assert process.reads==0;
        wallet("stale",0,"passes",2,0,0,0);
        grant(10001);grant(0);grant(-1);
        wallet("mounted",1,"passes",2,0,0,0);
        wallet("mounted",0,"passes",2,1,0,0);
        foreground=false;grant();assert passTotal==0;
        foreground=true;grant();assert passTotal==2&&process.reads==0;
        panel.album=true;blocked=true;checkPasses();
        assert process.reads==0;
        blocked=false;checkPasses();grant();assert process.reads==1;
        process.answer.accept(null);
        assert panel.shown==0&&process.reads==1;
        panel.timeout.run();assert process.reads==2;
        process.answer.accept(new int[]{1});assert panel.shown==1;
        grant();assert process.reads==2&&panel.shown==1;
        passRequest(9,5,1);assert process.writes==0&&panel.failures==1;
        passRequest(9,5,2);assert process.writes==1&&panel.spent==0;
        grant();assert process.reads==2&&process.writes==1;
        process.answer.accept(new int[]{2});assert panel.spent==1&&panel.shown==0;
        grant();passRequest(9,5,2);
        assert process.writes==1&&panel.spent==1&&process.reads==2;
        passUsed=-1;checkPasses();assert process.reads==3;
        panel=new SandMenu();process.answer.accept(new int[]{0});assert panel.shown==0;
    }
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
        new Check().exercisePasses();
        new Check().exerciseBatch(5,0,5);
        new Check().exerciseBatch(2,0,7);
        new Check().exerciseBatch(2,1,7);
        new Check().exerciseBatch(2,2,7);
        new Check().exerciseBatch(2,4,7); // old grant arrived before a restored higher receipt
        new Check().exerciseBatch(10000,9999,10000);
        new Check().exerciseLostReceipt();
        System.out.println("Unity tab release: ticket/receipt gating, commit ordering, duplicates, blocked, cancellation, replacement and API 26 passed");
    }
}
"""
with TemporaryDirectory() as d:
    (Path(d)/'Check.java').write_text(test)
    run(['java','-Xmx128m','-jar',Path(__file__).resolve().parents[1]/'tools/ecj.jar','-source','8','-target','8','-proc:none','-d',d,'Check.java'],check=True,cwd=d)
    run(['java','-ea','-cp',d,'Check'],check=True)
