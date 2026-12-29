package cn.twoplay.arcade;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.SurfaceTexture;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ResultReceiver;
import android.os.SystemClock;
import android.util.Log;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inspector.WindowInspector;

/** Test-only pixels in a separate process. No player APK or media source.
 * The real CarWindow watches this activity by its normal class name. */
public final class CarHome extends Activity {
    static final int START=1,SEGMENT=2,END=3,ROTATIONS=38;
    static final long DURATION=30000L+15000L*ROTATIONS;
    // Diagnostic only. Compare the two policies on the same VM, in both
    // directions, without shortening the release soak.
    static final int AB_TURNS=16;
    static final long AB_INTERVAL=6000L, AB_DURATION=30000L+AB_INTERVAL*AB_TURNS;
    private boolean compare;
    private int defaultRotation;
    private void chooseNext(){
        if(!compare||done||segment>=AB_TURNS)return;
        // ABBA in two-turn blocks to balance direction and initial load.
        boolean hint=((segment+2)/4)%2==1;
        WindowManager.LayoutParams attrs=getWindow().getAttributes();
        int request=hint?WindowManager.LayoutParams.ROTATION_ANIMATION_SEAMLESS:defaultRotation;
        if(attrs.rotationAnimation!=request){
            attrs.rotationAnimation=request;
            getWindow().setAttributes(attrs);
        }
        Log.i(TAG,"MEASURE change="+(segment+1)+" hint="+(hint?1:0)+" requested="+request);
    }
    private static final String TAG="RtcProof";
    private final Handler ui=new Handler(Looper.getMainLooper());
    private ResultReceiver report;
    private CarWindow popup;
    private View root;
    private boolean resumed,done;
    private int segment=-1,presented,matching,total,maxGap,peak,first=-1,ge400;
    private long started,changed,last;
    private static long now(){return SystemClock.elapsedRealtime();}

    // Both processes run on this AVD, with the same elapsedRealtime time
    // base. Never subtract the two segment callbacks (different IPC times).
    private long requestedAt=-1,layoutAt=-1,panelAt=-1;
    private static boolean direction(int turn,int w,int h){
        return w>0&&h>0&&((turn&1)==0?h>w:w>h);
    }
    private static long interval(long from,long until){
        return from>=0&&until>=from?until-from:-1;
    }
    private final View.OnLayoutChangeListener layout=(v,l,t,r,b,ol,ot,or,ob)->{
        if(!done&&v==root&&segment>0&&requestedAt>=0&&layoutAt<0&&direction(segment,r-l,b-t))
            layoutAt=now();
    };
    // First correctly shaped JPEG accepted by CarStage in the main process.
    // No network transfer, client decode or display latency is inferred.
    static void reportPreview(int turn,Bundle b,long firstJpegAt){
        if(turn<=0)return;
        boolean same=b!=null&&b.getInt("seg",-1)==turn;
        long request=same?b.getLong("turnAt",-1):-1;
        long layout=same?b.getLong("layoutAt",-1):-1;
        long delay=interval(request,layout)>=0?interval(layout,firstJpegAt):-1;
        Log.i(TAG,"MEASURE turn="+turn+" layoutJpegMs="+delay+
                " requestJpegMs="+(delay>=0?interval(request,firstJpegAt):-1));
    }

    @Override protected void onCreate(Bundle saved){
        super.onCreate(saved);
        compare=getIntent().getBooleanExtra("rotationAB",false);
        defaultRotation=getWindow().getAttributes().rotationAnimation;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        ResultReceiver pipe=getIntent().getParcelableExtra(CarWindow.KEY);
        report=getIntent().getParcelableExtra("proof");
        if(pipe==null||report==null||saved!=null){Log.e(TAG,"FAIL player entry");finish();return;}
        popup=new CarWindow(pipe);
        setContentView(new View(this){
            final Paint brush=new Paint();
            @Override protected void onDraw(Canvas c){
                int w=getWidth(),h=getHeight();
                c.drawColor(0xff193354);
                brush.setColor(0xff87d2be);
                int x=(int)((now()/4)%(w+w/4))-w/4;
                c.drawRect(x,h*.1f,x+w*.25f,h*.9f,brush);
                brush.setColor(0xfffa9859);
                int y=(int)((now()/6)%h);
                c.drawRect(0,y,w,y+Math.max(12,h/8),brush);
                if(!done)postInvalidateDelayed(30);
            }
        });
        root=getWindow().getDecorView();
        root.addOnLayoutChangeListener(layout);
        ui.post(this::observe);
        ui.postDelayed(()->{
            if(started==0&&!done){
                Log.i(TAG,"MEASURE playerStartupTimeout=1");
                Log.e(TAG,"FAIL no native player updates");
                finish();
            }
        },25000);
    }
    @Override protected void onResume(){
        super.onResume();resumed=true;
        if(popup!=null)popup.show(this);
    }
    @Override protected void onPause(){
        resumed=false;
        if(popup!=null)popup.hide(this);
        super.onPause();
    }
    @Override protected void onDestroy(){
        done=true;ui.removeCallbacksAndMessages(null);
        if(root!=null)root.removeOnLayoutChangeListener(layout);
        if(popup!=null)popup.close();
        super.onDestroy();
    }
    // Observer installed with public APIs only on our isolated popup.
    // Counting EGL submissions would not prove that the view updated.
    private void observe(){
        if(done)return;
        if(resumed)for(View v:WindowInspector.getGlobalWindowViews())if(v!=root)observe(v);
        ui.postDelayed(this::observe,300);
    }
    private void observe(View v){
        if(v instanceof TextureView){
            TextureView tv=(TextureView)v;
            TextureView.SurfaceTextureListener owner=tv.getSurfaceTextureListener();
            if(owner!=null&&!(owner instanceof Tap))tv.setSurfaceTextureListener(new Tap(owner));
        }else if(v instanceof ViewGroup){
            ViewGroup g=(ViewGroup)v;
            for(int i=0;i<g.getChildCount();i++)observe(g.getChildAt(i));
        }
    }
    private final class Tap implements TextureView.SurfaceTextureListener {
        final TextureView.SurfaceTextureListener target;
        Tap(TextureView.SurfaceTextureListener owner){target=owner;}
        public void onSurfaceTextureAvailable(SurfaceTexture s,int w,int h){target.onSurfaceTextureAvailable(s,w,h);}
        public void onSurfaceTextureSizeChanged(SurfaceTexture s,int w,int h){target.onSurfaceTextureSizeChanged(s,w,h);}
        public boolean onSurfaceTextureDestroyed(SurfaceTexture s){return target.onSurfaceTextureDestroyed(s);}
        public void onSurfaceTextureUpdated(SurfaceTexture s){
            target.onSurfaceTextureUpdated(s);
            if(done||!resumed)return;
            long at=now();
            if(started==0){
                started=changed=last=at;
                segment=0;
                Bundle b=new Bundle();
                b.putBoolean("separate", (getPackageName()+":music").equals(android.app.Application.getProcessName()));
                report.send(START,b);
                if(compare)ui.postDelayed(CarHome.this::chooseNext,29000);
                ui.postDelayed(CarHome.this::advance,30000);
            }
            int gap=(int)(at-last);
            last=at;peak=Math.max(peak,gap);maxGap=Math.max(maxGap,gap);
            if(gap>=400)ge400++;
            total++;presented++;
            int w=root.getWidth(),h=root.getHeight();
            if(direction(segment,w,h)){
                // This proves a texture update after the root changed, not
                // a new camera capture or an end-to-end display timestamp.
                if(layoutAt>=0&&at>=layoutAt&&panelAt<0)panelAt=at;
                matching++;
                if(first<0)first=(int)(at-changed);
            }
        }
    }
    private void advance(){
        if(done)return;
        long at=now();
        boolean end=segment==(compare?AB_TURNS:ROTATIONS);
        int gap=(int)Math.max(maxGap,at-last);
        Log.i(TAG,"MEASURE seg="+segment+" panel="+presented+" match="+matching+" firstMs="+first+" maxMs="+gap);
        Bundle b=new Bundle();
        b.putInt("seg",segment);b.putInt("match",matching);
        b.putLong("ms",at-started);
        if(end)b.putInt("panelTotal",total);
        if(segment>0){
            b.putLong("turnAt",requestedAt);b.putLong("layoutAt",layoutAt);
            Log.i(TAG,"MEASURE turn="+segment+" requestLayoutMs="+interval(requestedAt,layoutAt)+
                    " layoutPanelMs="+interval(layoutAt,panelAt)+" requestPanelMs="+interval(requestedAt,panelAt));
        }
        report.send(end?END:SEGMENT,b);
        if(end){
            Log.i(TAG,"MEASURE durationMs="+(at-started)+" panel="+total+" maxMs="+Math.max(peak,gap)+" ge400="+ge400);
            done=true;finish();return;
        }
        segment++;changed=at;presented=matching=maxGap=0;first=-1;
        layoutAt=panelAt=-1;
        requestedAt=now();
        setRequestedOrientation((segment&1)==0?ActivityInfo.SCREEN_ORIENTATION_PORTRAIT:ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        // Segment zero holds portrait for 30 seconds. Alternate orientation
        // 38 times at 15s intervals, correcting accumulated scheduler drift.
        long delay=started+30000L+(compare?AB_INTERVAL:15000L)*segment-now();
        if(compare)ui.postDelayed(this::chooseNext,Math.max(1,delay-1000));
        ui.postDelayed(this::advance,Math.max(1,delay));
    }
}
