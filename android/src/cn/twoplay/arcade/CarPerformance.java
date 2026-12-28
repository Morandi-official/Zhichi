package cn.twoplay.arcade;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;
import android.os.ResultReceiver;
import android.os.SystemClock;
import android.view.Display;
import android.view.FrameMetrics;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.Window;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.Arrays;

/**
 * One opt-in launch of the embedded music player. This class runs in the player
 * process, has no network access of its own and never inspects the view tree,
 * touches' positions, text, track metadata, credentials or media.
 *
 * TOTAL_DURATION is measured from intended VSYNC to frame completion. This
 * is an estimate of rendering latency, not a panel presentation timestamp.
 * A static screen does not generate observations at the panel refresh rate.
 */
final class CarPerformance {
    static final int REPORT=3;
    private static final long NS=1_000_000L;
    private static final int PERIOD=15000, OVERDUE=30000;
    private final ResultReceiver out;
    private final long start;
    private final int cold;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private HandlerThread thread;
    // Lifecycle and the timer run on the main thread. The metrics worker
    // never needs an Activity lock, and no Android call is made under the
    // statistics monitor during listener registration/removal.
    private volatile Probe current;
    private volatile boolean stopped,gotPlayer;
    private boolean gotLoader,overdue;
    private long resumedSince;

    CarPerformance(ResultReceiver out,long start){
        this.out=out;
        this.start=start;
        cold=android.os.Process.getStartUptimeMillis()>=start?1:0;
    }
    // The only action the host can take after launch is revocation.
    IBinder cancelHandle(){
        return new Messenger(new Handler(Looper.getMainLooper(),msg->{stop();return true;})).getBinder();
    }
    static void cancel(IBinder remote){
        if(remote!=null)try{new Messenger(remote).send(Message.obtain());}
        catch(Exception ignored){}
    }

    private final Runnable tick=new Runnable(){
        @Override public void run(){
            if(current==null||stopped)return;
            long now=SystemClock.uptimeMillis();
            flush(current,now);
            // This can include a user reading the first-run consent screen.
            // It does not mean a crash, and must not interrupt playback.
            if(!gotPlayer&&!overdue&&now-resumedSince>=OVERDUE){
                overdue=true;
                Bundle b=base(current);
                b.putInt("failure",4);
                b.putInt("span",(int)Math.min(600000,now-start));
                send(b);
            }
            ui.postDelayed(this,PERIOD);
        }
    };

    void resume(Activity activity,int screen){
        if(stopped)return;
        try{
            if(current!=null)detach(true);
            if(thread==null){
                thread=new HandlerThread("MusicWindowFrames");
                thread.start();
                resumedSince=SystemClock.uptimeMillis();
            }
            current=new Probe(activity,screen);
            current.attach(new Handler(thread.getLooper()));
            ui.postDelayed(tick,PERIOD);
        }catch(RuntimeException|LinkageError unavailable){stop();}
    }
    void pause(Activity activity){
        if(current==null||current.activity!=activity)return;
        detach(true);
        // Navigation between activities should not reset the launch deadline.
        // A background gap longer than the window handoff ends this receipt.
    }
    void stop(){
        if(stopped)return;
        stopped=true;
        detach(false);
        if(thread!=null){thread.quitSafely();thread=null;}
    }
    private void detach(boolean publish){
        ui.removeCallbacks(tick);
        Probe p=current;
        current=null;
        if(p==null)return;
        p.detach();
        if(publish)flush(p,SystemClock.uptimeMillis());
    }
    private Bundle base(Probe p){
        Bundle b=new Bundle();
        b.putInt("screen",p.screen);
        b.putInt("cold",cold);
        if(p.orient==1||p.orient==2)b.putInt("orient",p.orient);
        if(p.hz10>0&&p.hz10<=4800)b.putInt("hz10",p.hz10);
        return b;
    }
    private void send(Bundle b){
        try{out.send(REPORT,b);}catch(RuntimeException ignored){}
    }
    private void flush(Probe p,long now){
        Bundle b=base(p);
        if(p.stats.finish(b,now*NS))send(b);
    }

    private final class Probe implements Window.OnFrameMetricsAvailableListener, InvocationHandler {
        final Activity activity;
        final int screen,orient,hz10;
        final Window window;
        final Stats stats=new Stats(SystemClock.uptimeMillis()*NS);
        private Window.Callback original,wrapper;

        Probe(Activity a,int screen){
            activity=a;
            this.screen=screen;
            window=a.getWindow();
            orient=a.getResources().getConfiguration().orientation;
            @SuppressWarnings("deprecation")
            Display display=a.getWindowManager().getDefaultDisplay();
            hz10=display==null?0:Math.round(10*display.getRefreshRate());
        }
        void attach(Handler worker){
            window.addOnFrameMetricsAvailableListener(this,worker);
            // Never intercept interactions with the loader/consent UI.
            if(screen==1)return;
            original=window.getCallback();
            if(original==null)return;
            try{
                wrapper=(Window.Callback)Proxy.newProxyInstance(getClass().getClassLoader(),
                        new Class<?>[]{Window.Callback.class},this);
                window.setCallback(wrapper);
            }catch(RuntimeException|LinkageError unsupported){wrapper=null;}
        }
        void detach(){
            try{window.removeOnFrameMetricsAvailableListener(this);}catch(RuntimeException ignored){}
            try{
                if(wrapper!=null&&window.getCallback()==wrapper)window.setCallback(original);
            }catch(RuntimeException ignored){}
        }
        @Override public Object invoke(Object proxy,Method m,Object[] args)throws Throwable{
            if(m.getDeclaringClass()==Object.class){
                if("equals".equals(m.getName()))return proxy==args[0];
                if("hashCode".equals(m.getName()))return System.identityHashCode(proxy);
                if("toString".equals(m.getName()))return "MusicWindow";
            }
            if("dispatchTouchEvent".equals(m.getName())){
                MotionEvent e=(MotionEvent)args[0];
                // Read only timestamp and event class. Neither keep the event
                // object nor change, synthesize, consume or replay any input.
                if(current==this&&e.isFromSource(InputDevice.SOURCE_TOUCHSCREEN)){
                    int action=e.getActionMasked();
                    if(action==MotionEvent.ACTION_DOWN||action==MotionEvent.ACTION_UP||
                            action==MotionEvent.ACTION_MOVE){
                        stats.touch(action,e.getEventTime()*NS,System.nanoTime());
                    }
                }
                return original.dispatchTouchEvent(e);
            }
            try{return m.invoke(original,args);}
            catch(InvocationTargetException wrapped){throw wrapped.getCause();}
        }
        @Override public void onFrameMetricsAvailable(Window w,FrameMetrics m,int dropped){
            if(w!=window||m==null)return;
            long vsync=m.getMetric(FrameMetrics.INTENDED_VSYNC_TIMESTAMP);
            long duration=m.getMetric(FrameMetrics.TOTAL_DURATION);
            if(vsync<=0||duration<=0||duration>120000*NS)return;
            long deadline=Build.VERSION.SDK_INT>=31?m.getMetric(FrameMetrics.DEADLINE):-1;
            long delay=m.getMetric(FrameMetrics.UNKNOWN_DELAY_DURATION);
            long input=m.getMetric(FrameMetrics.INPUT_HANDLING_DURATION);
            long inputEnd=delay>=0&&input>=0?vsync+delay+input:vsync;
            if(stopped||current!=this)return;
            long finish=vsync+duration;
            long layout=m.getMetric(FrameMetrics.LAYOUT_MEASURE_DURATION);
            long draw=m.getMetric(FrameMetrics.DRAW_DURATION);
            long gpu=Build.VERSION.SDK_INT>=31?m.getMetric(FrameMetrics.GPU_DURATION):-1;
            if(!stats.frame(finish,inputEnd,duration,deadline,hz10,dropped))return;
            stats.phases(delay,layout,draw,gpu);
            // The loading window and transitional HOME activity do not
            // establish that the real player (CloudMusicRNActivity) drew.
            if((screen==1&&!gotLoader)||(screen==3&&!gotPlayer)){
                long ms=(finish+NS-1)/NS-start;
                if(ms<0||ms>120000||stopped||current!=this)return;
                if(screen==1)gotLoader=true;else gotPlayer=true;
                Bundle b=base(this);
                b.putInt(screen==1?"loader":"start",(int)ms);
                b.putInt("span",(int)ms);
                send(b);
            }
        }
    }

    // Fixed storage. No per-frame allocations or retained FrameMetrics objects.
    // Report nearest-rank percentiles to 1 ms through 2 s, then 100 ms.
    private static final class Histogram {
        final int[] bins=new int[3181];
        int size,max;
        void add(long ns){
            int ms=(int)Math.min(120000,(ns+NS-1)/NS);
            int slot=ms<=2000?ms:2000+(ms-2000+99)/100;
            bins[slot]++;size++;max=Math.max(max,ms);
        }
        int at(int pct){
            int n=(size*pct+99)/100;
            for(int i=0;i<bins.length;i++)
                if((n-=bins[i])<=0)return Math.min(max,i<=2000?i:2000+(i-2000)*100);
            return max;
        }
        void clear(){Arrays.fill(bins,0);size=max=0;}
    }

    static final class Stats {
        private static final long ACTIVE=500*NS, MATCH=1500*NS;
        private final Histogram frame=new Histogram(),touch=new Histogram();
        private final Histogram queue=new Histogram(),ui=new Histogram(),gpu=new Histogram();
        synchronized void phases(long delay,long layout,long draw,long gpuTime){
            if(delay>=0)queue.add(delay);
            if(layout>=0&&draw>=0)ui.add(layout+draw);
            if(gpuTime>=0)gpu.add(gpuTime);
        }
        private final long[] events=new long[32],delivered=new long[32];
        private long since,first,last,activeNs,lastMove;
        private int head,count,activeFrames,touches,slow,frozen,drops;
        Stats(long now){since=now;}

        // Interaction window = union of half-second windows starting at
        // touch deliveries. A fling following a drag is included initially.
        synchronized void touch(int action,long event,long dispatch){
            if(event<0||event>dispatch||dispatch<since)return;
            if(dispatch>last){
                activeNs+=Math.max(0,last-first);
                first=dispatch;
            }
            last=dispatch+ACTIVE;
            if(action==MotionEvent.ACTION_DOWN)touches++;
            if(action==MotionEvent.ACTION_MOVE){
                if(lastMove>0&&dispatch-lastMove<80*NS)return;
                lastMove=dispatch;
            }
            if(count==events.length){head=(head+1)%events.length;count--;}
            int next=(head+count++)%events.length;
            events[next]=event;
            delivered[next]=dispatch;
        }
        synchronized boolean frame(long finish,long inputEnd,long duration,long deadline,int hz10,int missed){
            if(finish<since)return false;
            frame.add(duration);
            if(deadline<=0&&hz10>0)deadline=10_000_000_000L/hz10;
            if(deadline>0&&duration>deadline)slow++;
            if(duration>=700*NS)frozen++;
            drops+=Math.max(0,missed);
            if(finish>=first&&finish<=last)activeFrames++;
            // A frame which had already processed input at dispatch time
            // cannot be used, even if its completion callback arrives later.
            while(count>0&&delivered[head]<=Math.min(inputEnd,finish)){
                if(finish-delivered[head]<=MATCH&&finish-events[head]<=120000*NS)
                    touch.add(finish-events[head]);
                head=(head+1)%events.length;count--;
            }
            return true;
        }
        private static int rate(int n,long ns){
            return (int)Math.min(4800,Math.round(n*1e10/ns));
        }
        synchronized boolean finish(Bundle b,long now){
            long span=now-since;
            boolean valid=span>0&&span<=600000*NS&&frame.size>0;
            if(valid){
                b.putInt("span",(int)(span/NS));
                b.putInt("frames",frame.size);
                if(span>=500*NS)b.putInt("fps10",rate(frame.size,span));
                long active=activeNs+Math.max(0,Math.min(now,last)-first);
                if(active>=250*NS&&activeFrames>0){
                    b.putInt("activeMs",(int)(active/NS));
                    b.putInt("activeFrames",activeFrames);
                    b.putInt("active10",rate(activeFrames,active));
                }
                b.putInt("slow",slow);
                b.putInt("frozen",frozen);
                b.putInt("drops",Math.min(200000,drops));
                b.putInt("touches",touches);
                b.putInt("frame95",frame.at(95));
                b.putInt("frameMax",frame.max);
                if(queue.size>0)b.putInt("queue95",queue.at(95));
                if(ui.size>0)b.putInt("ui95",ui.at(95));
                if(gpu.size>0)b.putInt("gpu95",gpu.at(95));
                if(touch.size>0){
                    b.putInt("samples",touch.size);
                    b.putInt("touch50",touch.at(50));
                    b.putInt("touch95",touch.at(95));
                    b.putInt("touchMax",touch.max);
                }
            }
            if(frame.size>0)frame.clear();
            if(queue.size>0)queue.clear();
            if(ui.size>0)ui.clear();
            if(gpu.size>0)gpu.clear();
            if(touch.size>0)touch.clear();
            since=first=now;activeNs=activeFrames=touches=slow=frozen=drops=0;
            return valid;
        }
    }
}
