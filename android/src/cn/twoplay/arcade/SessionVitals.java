package cn.twoplay.arcade;

import android.app.Activity;
import android.app.Application;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.PowerManager;
import java.io.BufferedReader;
import java.io.FileReader;

/** A foreground-only, 30 minute window kept in process memory.
 * Include BT's activities while the main activity is paused. No special permissions. */
final class SessionVitals implements Application.ActivityLifecycleCallbacks {
    private final Application app;
    private final HandlerThread thread = new HandlerThread("Session-vitals",
        android.os.Process.THREAD_PRIORITY_BACKGROUND);
    private Handler worker;
    private Window samples = new Window();
    private volatile boolean paired;
    synchronized void paired(int mode) {
        paired = mode == 2;
        if (mode == 0) { samples = new Window(); report = ""; }
    }
    private int active;
    private volatile boolean running, closed, hot;
    private volatile String report = "";
    SessionVitals(Application app) {
        this.app = app;
        thread.start();
        worker = new Handler(thread.getLooper());
        app.registerActivityLifecycleCallbacks(this);
    }
    String report() { return report; }
    boolean constrained() { return hot; }
    void close() {
        closed = true;
        app.unregisterActivityLifecycleCallbacks(this);
        worker.removeCallbacksAndMessages(null);
        thread.quitSafely();
    }
    static final class Window {
        private static final int LIMIT = 180;
        // per-sample RSS MiB, battery deci-degrees, device mW, OS thermal status
        private final int[][] data = new int[LIMIT][4];
        int count, cursor;
        String add(int resident, int temp, int power, int thermal) {
            data[cursor] = new int[]{resident,temp,power,thermal};
            cursor = (cursor+1)%LIMIT;
            count = Math.min(count+1,LIMIT);
            int peak = -1, maximum = -1, sum = 0, n = 0, worst = -1;
            for(int i=0;i<count;i++) {
                int[] sample=data[i];
                peak = Math.max(peak,sample[0]);
                maximum = Math.max(maximum,sample[1]);
                if(sample[2]>=0){sum+=sample[2];n++;}
                worst = Math.max(worst,sample[3]);
            }
            return "["+count+","+resident+","+peak+","+temp+","+maximum+","+
                (n>0?sum/n:-1)+","+thermal+","+worst+"]";
        }
        static int milliWatts(int microAmps, int mv, boolean discharging) {
            // Android specifies negative current while discharging. Skip vendor
            // sentinel values and impossible quantities instead of showing zero.
            if(!discharging || microAmps > -10000 || microAmps < -15000000 ||
                mv<2000 || mv>10000) return -1;
            return (int)(-(long)microAmps*mv / 1000000);
        }
    }
    private int rss() {
        try (BufferedReader r = new BufferedReader(new FileReader("/proc/self/status"))) {
            String line;
            while ((line=r.readLine())!=null) {
                if(line.startsWith("VmRSS:"))return Integer.parseInt(line.trim().split("\\s+")[1])/1024;
            }
        } catch(Exception ignored) {}
        return -1;
    }
    private final Runnable sample = new Runnable() {
        @Override public void run() {
            if (!running || closed) return;
            int temp=-1, power=-1, thermal=-1;
            boolean saver=false;
            try {
                PowerManager pm=app.getSystemService(PowerManager.class);
                saver=pm.isPowerSaveMode();
                if(Build.VERSION.SDK_INT>=29)thermal=pm.getCurrentThermalStatus();
            } catch(RuntimeException ignored) {}
            hot=saver||thermal>=3;
            // Thermal protection stays live, without retaining any history.
            if (!paired) {
                if(running&&!closed)worker.postDelayed(this,10000);
                return;
            }
            try {
                Intent b=app.registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if(b!=null) {
                    temp=b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE,-1);
                    int mv=b.getIntExtra(BatteryManager.EXTRA_VOLTAGE,-1);
                    int ua=app.getSystemService(BatteryManager.class)
                              .getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW);
                    power=Window.milliWatts(ua,mv,b.getIntExtra(BatteryManager.EXTRA_PLUGGED,-1)==0);
                }
            } catch(RuntimeException ignored) {}
            int resident=rss();
            synchronized (SessionVitals.this) {
                if(paired)report=samples.add(resident,temp,power,thermal);
            }
            if(running&&!closed)worker.postDelayed(this,10000);
        }
    };
    private final Runnable stop = () -> {
        if(active==0) {
            running=false;
            worker.removeCallbacks(sample);
        }
    };
    @Override public void onActivityResumed(Activity a) {
        active++;
        worker.removeCallbacks(stop);
        if(!running){running=true;worker.post(sample);}
    }
    @Override public void onActivityPaused(Activity a) {
        active=Math.max(0,active-1);
        if(active==0)worker.postDelayed(stop,1200);
    }
    @Override public void onActivityCreated(Activity a,Bundle b){}
    @Override public void onActivitySaveInstanceState(Activity a,Bundle b){}
    @Override public void onActivityDestroyed(Activity a){}
    @Override public void onActivityStarted(Activity a){}
    @Override public void onActivityStopped(Activity a){}
}
