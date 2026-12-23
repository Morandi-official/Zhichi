package cn.twoplay.arcade;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.util.function.IntConsumer;

/** One local recovery marker. No history, game data, samples or network operations.
 * The clock belongs to the Android host, not Unity or the WebView timer queue. */
final class SandLaunch {
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final Context home;
    private final IntConsumer timeout;
    private final Runnable retry;
    private int stage,probe;
    private long left,started,untilRetry;
    private boolean running;
    SandLaunch(Context owner,IntConsumer failure,Runnable refresh){
        home=owner;timeout=failure;retry=refresh;
    }
    private SharedPreferences prefs(){
        return home.getSharedPreferences("sand_boot",Context.MODE_PRIVATE);
    }
    static long recent(Context ctx){
        SharedPreferences p=ctx.getSharedPreferences("sand_boot",Context.MODE_PRIVATE);
        long at=p.getLong("at",0),age=System.currentTimeMillis()-at;
        return age>=0&&age<7*86400000L?at:0;
    }
    int latest(){return recent(home)==0?0:prefs().getInt("code",0);}
    private void save(int code){prefs().edit().putInt("code",code).apply();}
    private final Runnable expire=()->{
        if(running&&stage!=0){
            int cause=phase();
            finish(cause);
            expired(cause);
        }
    };
    private void expired(int cause){timeout.accept(cause);}
    private final Runnable refresh=()->{
        untilRetry=0;
        if(running&&stage>=35&&stage<=39)refreshSurface();
    };
    private void refreshSurface(){retry.run();}
    void begin(){
        finish(0);
        probe=0;stage=33;
        prefs().edit().putLong("at",System.currentTimeMillis()).putInt("code",stage).apply();
        left=16000;untilRetry=0;
        foreground(true);
    }
    void mark(int value){
        if(stage<33||value<=stage||value>39)return;
        // Begin the one surface retry only when a real surface is available.
        // Preserve time used by window startup in the total foreground budget.
        if(stage<36&&value>=36){
            boolean active=running;
            foreground(false);
            untilRetry=Math.min(5600,Math.max(1,left/2));
            foreground(active);
        }
        stage=value;save(phase());
    }
    // Before nativeRender returns, an empty producer queue is expected.
    // Keep the last read result but don't mask the engine's boot stage.
    void probe(int value){
        if(stage<33||value==probe||!(value==38||value>=40&&value<=46))return;
        probe=value;
        if(stage==39)save(phase());
    }
    void picture(){
        if(stage<33)return;
        boolean active=running;
        foreground(false);
        stage=32;save(stage);
        left=12000;untilRetry=0;
        foreground(active);
    }
    void foreground(boolean active){
        if(stage==0||running==active)return;
        long now=SystemClock.uptimeMillis();
        running=active;
        if(active){
            started=now;
            ui.postDelayed(expire,left);
            if(untilRetry>0)ui.postDelayed(refresh,untilRetry);
        }else{
            long elapsed=Math.max(0,now-started);
            left=Math.max(1,left-elapsed);
            if(untilRetry>0)untilRetry=Math.max(1,untilRetry-elapsed);
            ui.removeCallbacks(expire);ui.removeCallbacks(refresh);
        }
    }
    boolean pending(){return stage!=0;}
    int phase(){return stage==39&&probe!=0?probe:stage;}
    void finish(int code){
        foreground(false);
        if(stage!=0||code!=0)save(code);
        stage=0;
    }
}
