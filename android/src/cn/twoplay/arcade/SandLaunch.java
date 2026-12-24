package cn.twoplay.arcade;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.util.function.IntConsumer;

/** One local recovery marker plus fixed milestones. No game data or network operations.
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
    // Only the local preview uses these enums. Discard the previous run at
    // the next launch. A user-requested direct test lasts for one open only.
    private static boolean directOnce;
    static void requestDirect(){directOnce=true;}
    static boolean consumeDirect(){boolean v=directOnce;directOnce=false;return v;}
    void detail(int bits,int state){
        if(stage==0||bits<0||bits>0x7fffff||state<0||state>139||(state&7)>6||(state>70&&(state&7)!=3))return;
        prefs().edit().putInt("local",(bits<<8)|state).apply();
    }
    static int local(Context ctx){
        if(recent(ctx)==0)return 0;
        SharedPreferences p=ctx.getSharedPreferences("sand_boot",Context.MODE_PRIVATE);
        return p.getInt("code",0)==0?0:p.getInt("local",0);
    }
    static String describe(int detail){
        if(detail<=0||detail>0x7fffff8b)return "";
        int flags=detail>>>8,step=detail&7,thread=(detail&255)>>>3;
        String[] render={"尚未调用","已进入，未返回","返回失败","已返回成功","运行条件未就绪","窗口未就绪","引擎结束中"};
        String[] where={"无采样","原生渲染","重建画面","恢复引擎","更新焦点","更新尺寸","等待消息","权限回调","其他",
            "等待首次场景查询","本地接口不可用","等待游戏程序集","等待界面管理器","等待场景状态",
            "场景转场中","等待主页或关卡","等待可操作控件","等待存档确认"};
        if(step>=render.length||thread>=where.length)return "";
        String path=(flags&256)==0?"直接输出":(flags&1024)!=0?"原窗已移交":(flags&512)!=0?"原窗已就绪":"等待原窗";
        return "本机明细  W"+flags+" R"+step+" T"+thread+"\n"+path+" · 渲染"+render[step]+(thread<9?"\n最近线程采样  ":"\n本机场景进度  ")+where[thread];
    }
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
        prefs().edit().putLong("at",System.currentTimeMillis()).putInt("code",stage).putInt("local",0).apply();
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
