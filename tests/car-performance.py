"""Exercise production music frame accounting and per-launch cancellation on a virtual clock."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import os

base = Path('android/src/cn/twoplay/arcade')
performance = (base / 'CarPerformance.java').read_text()
session = (base / 'CarSession.java').read_text()
stage = (base / 'CarStage.java').read_text()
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
    static long elapsedRealtime(){return now;}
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
    int getInt(String key){return getOrDefault(key,0);}
    long stamp;
    long getLong(String key){return stamp;}
    Object parcel;
    @SuppressWarnings("unchecked") <T>T getParcelable(String key){return (T)parcel;}
    String sid;
    void putString(String key,String value){sid=value;}
    String getString(String key){return sid;}
    void putBoolean(String key,boolean value){putInt(key,value?1:0);}
    byte[] getByteArray(String key){return new byte[8];}
}
class Surface {int releases;boolean isValid(){return releases==0;}void release(){releases++;}}
class CarWindow {static final int READY=701, PICTURE=702, PANEL=703, CONFIG=704, PANEL_SIZE=706, PANEL_SAMPLE=707,MOTION=708;}
class ResultReceiver {
    final List<Bundle> sent=new ArrayList<>();
    ResultReceiver(){}
    ResultReceiver(Handler h){}
    protected void onReceiveResult(int code,Bundle b){}
    void send(int code,Bundle b){assert code==3;sent.add(b);onReceiveResult(code,b);}
}
""" + stage[stage.index('final class CarStage'):stage.index('    static ResultReceiver endpoint(')] + stage[
    stage.index('    void follow('):] + performance[performance.index('final class CarPerformance'):].replace(
    'android.os.Process.getStartUptimeMillis()', 'SystemClock.getStartUptimeMillis()').replace(
    'System.nanoTime()', 'SystemClock.nanoTime()') + r"""
class CarSession {
    static final int SHOWN=1,HIDDEN=2;
    final List<String> history=new ArrayList<>();
    Consumer<String> events=history::add;
    boolean present;
    Receipt pending;
    int closed,released;
    void close(){closed++;}
    void releaseStage(){released++;}
""" + session[session.index('    void home()'):session.index('    void dispose()')] + session[
    session.index('    private void finishWindow('):session.index('    private String lease=')] + r"""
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
        car.events=car.history::add;
        allow[0]=true;
        Receipt stale=car.pending=new Receipt(car,ui);
        CarPerformance late=new CarPerformance(stale,stale.launchedAt);
        late.resume(home,3);
        stale.run();
        assert rows.size()==2 && rows.get(1).get("failure")==2;
        hook.off=late.cancelHandle();
        stale.onReceiveResult(SHOWN,hook);
        assert home.w.listener==null;
        car.events=car.history::add;
        Receipt death=car.pending=new Receipt(car,ui);
        death.onReceiveResult(SHOWN,new Bundle());
        int before=car.released;
        death.binderDied();
        assert rows.get(2).get("failure")==3 && rows.size()==3;
        assert !car.present && car.pending==death && car.closed==1 && car.released==before+1;
        Runnable delayed=Handler.next;
        assert delayed==death;
        death.onReceiveResult(HIDDEN,null);
        death.binderDied();
        assert car.pending==death && rows.size()==3;
        car.home();
        assert car.history.get(car.history.size()-1).equals("returned") && Handler.next==null;
        // A stale death callback must not release a second launch.
        car.events=car.history::add;
        Receipt next=car.pending=new Receipt(car,ui);
        next.onReceiveResult(SHOWN,new Bundle());
        delayed.run();death.binderDied();
        assert car.present && car.pending==next && car.closed==1;
        // With no lobby resume the handoff must end once, in background.
        next.binderDied();
        assert !car.present && car.closed==2 && Handler.next==next;
        Handler.next.run();
        assert car.pending==null && Handler.next==null && rows.size()==4;
        assert car.history.get(car.history.size()-1).equals("background");
        car.events=car.history::add;
        Receipt gone=car.pending=new Receipt(car,ui);
        Bundle diedBeforeLink=new Bundle();
        diedBeforeLink.life=new IBinder(){
            @Override void linkToDeath(DeathRecipient d,int flags)throws RemoteException{throw new RemoteException();}
        };
        gone.onReceiveResult(SHOWN,diedBeforeLink);
        assert !car.present && Handler.next==gone;
        car.home();
        assert rows.size()==5 && Handler.next==null && car.history.get(car.history.size()-1).equals("failed");
    }
}
class Test {
    static void stageTest(){
        List<String> events=new ArrayList<>();
        List<Surface> targets=new ArrayList<>();
        boolean[] measuring={true};
        List<Integer> timings=new ArrayList<>();
        CarStage stage=new CarStage(new CarStage.Output(){
            public boolean measuring(){return measuring[0];}
            public void timing(Surface s,int fps,int p95,int max){
                assert s==targets.get(0)&&fps==0&&p95==-1;
                timings.add(max);
            }
            public void panel(Surface s,int w,int h){
                if(s!=null)targets.add(s);
                events.add(s==null?"detach":w==200&&h==320?"resize":"attach");
            }
            public void picture(String sid,byte[] data){events.add("picture");}
        });
        Bundle ready=new Bundle(),output=new Bundle(),image=new Bundle();
        ready.parcel=new ResultReceiver(){
            @Override void send(int code,Bundle data){assert code==CarWindow.CONFIG;events.add("config");}
        };
        stage.call(true);
        stage.onReceiveResult(CarWindow.READY,ready);
        output.putInt("w",320);output.putInt("h",200);
        output.parcel=new Surface();output.putInt("target",5);
        stage.onReceiveResult(CarWindow.PANEL,output);
        Bundle m=new Bundle();
        m.putInt("epoch",1);m.putInt("p95",-1);m.putInt("max",1000);m.stamp=SystemClock.now;
        stage.onReceiveResult(CarWindow.PANEL_SAMPLE,m);
        m.putInt("target",5);stage.onReceiveResult(CarWindow.PANEL_SAMPLE,m);
        assert timings.equals(Arrays.asList(1000));
        measuring[0]=false;stage.call(true);stage.onReceiveResult(CarWindow.PANEL_SAMPLE,m);
        measuring[0]=true;stage.call(true);stage.onReceiveResult(CarWindow.PANEL_SAMPLE,m);
        m.putInt("epoch",2);m.stamp-=2000;stage.onReceiveResult(CarWindow.PANEL_SAMPLE,m);
        m.stamp=SystemClock.now;stage.onReceiveResult(CarWindow.PANEL_SAMPLE,m);
        assert timings.equals(Arrays.asList(1000,1000));
        Bundle size=new Bundle();size.putInt("w",200);size.putInt("h",320);
        size.putInt("target",4);
        stage.onReceiveResult(CarWindow.PANEL_SIZE,size);
        assert targets.size()==1; // late resize for a previous panel
        size.putInt("target",5);
        stage.onReceiveResult(CarWindow.PANEL_SIZE,size);
        assert targets.size()==2&&targets.get(0)==targets.get(1);
        stage.call(false);
        stage.onReceiveResult(CarWindow.PANEL_SIZE,size);
        Surface late=new Surface();
        output.parcel=late;
        stage.onReceiveResult(CarWindow.PANEL,output);
        stage.onReceiveResult(CarWindow.PANEL,null);
        assert late.releases==1 && events.equals(Arrays.asList("config","attach","config","config","resize","detach","config"));
        image.sid="abc";
        stage.onReceiveResult(CarWindow.PICTURE,image);
        stage.follow("abc");
        stage.onReceiveResult(CarWindow.PICTURE,image);
        SystemClock.now+=4801;
        stage.onReceiveResult(CarWindow.PICTURE,image);
        assert Collections.frequency(events,"picture")==1;
        stage.close();
        int n=events.size();
        Surface expired=new Surface();output.parcel=expired;
        stage.onReceiveResult(CarWindow.READY,ready);
        stage.onReceiveResult(CarWindow.PANEL,output);
        stage.onReceiveResult(CarWindow.PANEL_SIZE,size);
        stage.onReceiveResult(CarWindow.PANEL_SAMPLE,m);
        assert timings.size()==2&&expired.releases==1 && events.size()==n;
    }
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
        testWindow();testTimeout();boundary();CarSession.cancelTest();stageTest();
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
