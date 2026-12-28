"""Exercise production music frame accounting and per-launch cancellation on a virtual clock."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import os

base = Path('android/src/cn/twoplay/arcade')
performance = (base / 'CarPerformance.java').read_text()
session = (base / 'CarSession.java').read_text()
ecj = Path(os.environ.get('ECJ', 'tools/ecj.jar')).resolve(strict=True)
assert all(s not in performance for s in ('getX(', 'getY(', 'getRawX(', 'getRawY(', 'getText(', 'getMetadata('))
assert 'getStartUptimeMillis()' in performance
# Stub only platform services that would require an Android boot. All timing,
# frame selection, lifecycle, percentiles, callbacks and revocation are original.
source = r"""
import java.lang.reflect.*;
import java.lang.ref.WeakReference;
import java.util.*;
import java.util.function.*;
class SystemClock {
    static long now=1000;
    static long uptimeMillis(){return now;}
    static long started;
    static long getStartUptimeMillis(){return started;}
    static long nanoTime(){return now*1000000L;}
}
class Build {static class VERSION {static int SDK_INT=35;}}
class InputDevice {static final int SOURCE_TOUCHSCREEN=1;}
class MotionEvent {
    static final int ACTION_DOWN=0,ACTION_UP=1,ACTION_MOVE=2,ACTION_CANCEL=3;
    long at;int action;
    MotionEvent(int action,long at){this.action=action;this.at=at;}
    long getEventTime(){return at;}
    int getActionMasked(){return action;}
    boolean isFromSource(int source){return true;}
}
class FrameMetrics {
    static final int INTENDED_VSYNC_TIMESTAMP=0,TOTAL_DURATION=1,DEADLINE=2,
        UNKNOWN_DELAY_DURATION=3,INPUT_HANDLING_DURATION=4,LAYOUT_MEASURE_DURATION=5,DRAW_DURATION=6,GPU_DURATION=7;
    final long[] ns;
    FrameMetrics(long start,long span){ns=new long[]{start*1000000L,span*1000000L,16666666,0,500000,1000000,2000000,4000000};}
    long getMetric(int index){return ns[index];}
}
class Display {float getRefreshRate(){return 120;}}
class Window {
    interface Callback {
        boolean dispatchTouchEvent(MotionEvent e);
        int untouched(int value);
    }
    interface OnFrameMetricsAvailableListener {
        void onFrameMetricsAvailable(Window w,FrameMetrics metrics,int dropped);
    }
    OnFrameMetricsAvailableListener listener;
    Callback callback;
    void addOnFrameMetricsAvailableListener(OnFrameMetricsAvailableListener l,Handler h){assert listener==null;listener=l;}
    void removeOnFrameMetricsAvailableListener(OnFrameMetricsAvailableListener l){assert listener==l;listener=null;}
    Callback getCallback(){return callback;}
    void setCallback(Callback cb){callback=cb;}
    void frame(long start,long span,int dropped){
        SystemClock.now=start+span+1;
        listener.onFrameMetricsAvailable(this,new FrameMetrics(start,span),dropped);
    }
}
class Activity implements Window.Callback {
    final Window w=new Window();
    int orientation=2,delivered=0;
    Activity(){w.callback=this;}
    Window getWindow(){return w;}
    Activity getWindowManager(){return this;}
    @Deprecated Display getDefaultDisplay(){return new Display();}
    Activity getResources(){return this;}
    Activity getConfiguration(){return this;}
    public boolean dispatchTouchEvent(MotionEvent e){delivered++;return e.action!=2;}
    public int untouched(int value){return value;}
}
class Looper {static Looper getMainLooper(){return new Looper();}}
class HandlerThread {
    HandlerThread(String name){}
    Looper getLooper(){return Looper.getMainLooper();}
    void start(){} void quitSafely(){}
}
class Message {static Message obtain(){return new Message();}}
class Handler {
    static Runnable next;
    interface Callback {boolean handle(Message msg);}
    Callback callback;
    Handler(Looper l){}
    Handler(Looper l,Callback cb){callback=cb;}
    void postDelayed(Runnable r,int interval){next=r;}
    void removeCallbacks(Runnable r){if(r==next)next=null;}
    void post(Runnable r){r.run();}
}
class RemoteException extends Exception {private static final long serialVersionUID=1;}
class IBinder {
    interface DeathRecipient {void binderDied();}
    void linkToDeath(DeathRecipient d,int flags)throws RemoteException{}
    void unlinkToDeath(DeathRecipient d,int flags){}
    Handler handler;
}
class Messenger {
    IBinder b;
    Messenger(IBinder b){this.b=b;}
    Messenger(Handler h){b=new IBinder();b.handler=h;}
    IBinder getBinder(){return b;}
    void send(Message msg){b.handler.callback.handle(msg);}
}
class Bundle extends HashMap<String,Integer> {
    private static final long serialVersionUID=1;
    IBinder life=new IBinder(),off;
    IBinder getBinder(String key){return key.equals("life")?life:off;}
    void putInt(String key,int value){put(key,value);}
}
class ResultReceiver {
    final List<Bundle> sent=new ArrayList<>();
    ResultReceiver(){}
    ResultReceiver(Handler h){}
    protected void onReceiveResult(int code,Bundle b){}
    void send(int code,Bundle b){assert code==3;sent.add(b);onReceiveResult(code,b);}
}
""" + performance[performance.index('final class CarPerformance'):].replace(
    'android.os.Process.getStartUptimeMillis()', 'SystemClock.getStartUptimeMillis()').replace(
    'System.nanoTime()', 'SystemClock.nanoTime()') + r"""
class CarSession {
    static final int SHOWN=1,HIDDEN=2;
    Consumer<String> events=s->{};
    boolean present;
    Receipt pending;
    void finishWindow(String state){pending.cancel();pending=null;present=false;}
""" + session[session.index('    private BooleanSupplier enabled;'):session.index('    private CarStage.Output display;')] + session[
    session.index('    private static final class Receipt extends'):session.index('    private Receipt pending;')] + r"""
    static void cancelTest(){
        CarSession car=new CarSession();
        boolean[] allow={false};
        List<Bundle> rows=new ArrayList<>();
        car.performance(()->allow[0],rows::add);
        Handler ui=new Handler(Looper.getMainLooper());
        Receipt disabled=car.pending=new Receipt(car,ui);
        assert disabled.launchedAt==0;
        allow[0]=true;
        disabled.onReceiveResult(3,new Bundle());
        assert rows.isEmpty(); // enabling later cannot collect a disabled launch
        Receipt first=car.pending=new Receipt(car,ui);
        assert first.launchedAt==SystemClock.now;
        CarPerformance perf=new CarPerformance(first,first.launchedAt);
        Activity home=new Activity();
        perf.resume(home,3);
        Bundle hook=new Bundle();
        hook.off=perf.cancelHandle();
        first.onReceiveResult(SHOWN,hook);
        assert home.w.listener!=null;
        home.w.frame(SystemClock.now+1,14,0);
        assert rows.size()==1 && rows.get(0).get("start")==15;
        allow[0]=false;
        car.performanceOff();
        assert home.w.listener==null && home.w.callback==home;
        first.onReceiveResult(3,new Bundle());
        assert rows.size()==1;
        car.finishWindow("returned");
        allow[0]=true;
        Receipt stale=car.pending=new Receipt(car,ui);
        CarPerformance late=new CarPerformance(stale,stale.launchedAt);
        late.resume(home,3);
        stale.run();
        assert rows.size()==2 && rows.get(1).get("failure")==2;
        hook.off=late.cancelHandle();
        stale.onReceiveResult(SHOWN,hook);
        assert home.w.listener==null;
        Receipt death=car.pending=new Receipt(car,ui);
        death.onReceiveResult(SHOWN,new Bundle());
        death.binderDied();
        assert rows.get(2).get("failure")==3;
    }
}
class Test {
    static final long MS=1000000;
    static void testWindow(){
        SystemClock.started=1010;
        ResultReceiver out=new ResultReceiver();
        CarPerformance p=new CarPerformance(out,1000);
        Activity load=new Activity(),player=new Activity();
        SystemClock.now=1100;
        p.resume(load,1);
        assert load.w.callback==load;
        load.w.frame(1101,34,0);
        Bundle b=out.sent.get(0);
        assert b.get("loader")==135 && b.get("cold")==1 && !b.containsKey("start");
        p.pause(load);
        assert load.w.listener==null;
        SystemClock.now=1180;
        p.resume(player,3);
        player.w.frame(1200,12,0);
        b=out.sent.get(2);
        assert b.get("start")==212 && b.get("screen")==3 && b.get("orient")==2;
        assert player.w.callback.untouched(97)==97;
        SystemClock.now=1250;
        assert player.w.callback.dispatchTouchEvent(new MotionEvent(0,1230));
        player.w.frame(1240,21,2); // late callback for a frame started before touch
        player.w.frame(1270,15,0);
        SystemClock.now=1310;
        assert !player.w.callback.dispatchTouchEvent(new MotionEvent(2,1305));
        SystemClock.now=1320;
        assert !player.w.callback.dispatchTouchEvent(new MotionEvent(2,1315));
        SystemClock.now=1324;
        assert player.w.callback.dispatchTouchEvent(new MotionEvent(1,1321));
        assert player.delivered==4;
        player.w.frame(1330,12,0);
        player.w.frame(1344,730,1);
        SystemClock.now=2180;
        Handler.next.run();
        b=out.sent.get(3);
        assert b.get("frames")==5 && b.get("fps10")==50 && b.get("hz10")==1200;
        assert b.get("activeMs")==574 && b.get("activeFrames")==3;
        assert b.get("touches")==1 && b.get("samples")==3;
        assert b.get("queue95")==0 && b.get("ui95")==3 && b.get("gpu95")==4;
        assert b.get("touch50")==37 && b.get("touch95")==55 && b.get("touchMax")==55;
        assert b.get("frame95")==730 && b.get("frameMax")==730;
        assert b.get("drops")==3 && b.get("slow")==2 && b.get("frozen")==1;
        SystemClock.now=17180;
        Handler.next.run();
        assert out.sent.size()==4; // idle interval was not converted to zero or refresh rate
        p.pause(player);
        assert player.w.callback==player && player.w.listener==null && Handler.next==null;
        p.resume(player,3);
        player.w.frame(17200,14,0);
        assert out.sent.size()==4; // first frame is emitted just once
        p.stop();
        assert player.w.callback==player && player.w.listener==null && Handler.next==null;
    }
    static void testTimeout(){
        ResultReceiver out=new ResultReceiver();
        CarPerformance p=new CarPerformance(out,SystemClock.now);
        p.resume(new Activity(),1);
        for(int i=0;i<4;i++){SystemClock.now+=15000;Handler.next.run();}
        assert out.sent.size()==1 && out.sent.get(0).get("failure")==4;
        assert out.sent.get(0).get("cold")==0;
        p.stop();
    }
    static void boundary(){
        CarPerformance.Stats s=new CarPerformance.Stats(1000*MS);
        s.touch(0,1470*MS,1490*MS);
        Bundle first=new Bundle();
        s.frame(1491*MS,1486*MS,5*MS,0,1200,0);
        assert s.finish(first,1500*MS);
        assert !first.containsKey("samples") && !first.containsKey("active10");
        s.frame(1520*MS,1510*MS,10*MS,0,1200,0);
        Bundle next=new Bundle();
        assert s.finish(next,2000*MS);
        assert next.get("touch95")==50 && next.get("samples")==1;
        assert next.get("activeMs")==490 && next.get("activeFrames")==1;
        assert next.get("slow")==1;
        s.touch(0,2100*MS,2100*MS);
        s.frame(5000*MS,4990*MS,10*MS,16*MS,600,0);
        Bundle delayed=new Bundle();
        assert s.finish(delayed,5100*MS);
        assert !delayed.containsKey("samples") && !delayed.containsKey("touch50");
    }
    public static void main(String[] args){
        testWindow();testTimeout();boundary();CarSession.cancelTest();
        System.out.println("PASS player frame timing, start vs loader, idle vs touch, " +
            "delayed callbacks, forwarding, pause, opt-out, stale responses and death");
    }
}
"""
with TemporaryDirectory() as tmp:
    path = Path(tmp) / "Test.java"
    path.write_text(source)
    run(['java', '-Xmx160m', '-jar', ecj, '-source', '8', '-target', '8', '-proc:none',
         '-d', tmp, path], check=True, cwd=tmp)
    run(['java', '-ea', '-cp', tmp, 'Test'], check=True)
