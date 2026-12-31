package cn.twoplay.arcade;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Picture;
import android.os.Bundle;
import android.os.Handler;
import android.os.ResultReceiver;
import android.os.SystemClock;
import android.view.Choreographer;
import android.view.PixelCopy;
import android.view.View;
import android.view.ViewTreeObserver;
import java.util.function.BooleanSupplier;

/** Only the resumed player's own window, excluding the call popup. No display
 * projection. Reuse the BT hardware surface and pressure controls, never
 * software-encode 60 JPEGs/sec. PixelCopy covers RN hardware layers too. */
final class CarMotion implements BtEncoder.Listener, Choreographer.FrameCallback, ViewTreeObserver.OnDrawListener {
    private final Activity activity;
    private final View root;
    private final ResultReceiver out;
    private final String sid;
    private final BooleanSupplier allowed;
    private final Handler main=new Handler(android.os.Looper.getMainLooper());
    private final Handler worker;
    private final Choreographer clock=Choreographer.getInstance();
    private final BtEncoder.Cadence cadence=new BtEncoder.Cadence();
    private BtEncoder encoder;
    private Bitmap bitmap;
    private boolean reading,closed,force=true,dirty=true,active;
    private int target,repair,width,height,stamp;
    private long last,reopen,pressed;
    private int failures,bound=1440;
    CarMotion(Activity activity,Handler worker,ResultReceiver out,String sid,BooleanSupplier allowed){
        this.activity=activity;root=activity.getWindow().getDecorView();
        this.worker=worker;this.out=out;this.sid=sid;this.allowed=allowed;
        root.getViewTreeObserver().addOnDrawListener(this);
        clock.postFrameCallback(this);
    }
    void configure(int fps,int generation){
        target=Math.min(60,Math.max(24,fps));
        if(target<60){
            long now=SystemClock.uptimeMillis();
            if(pressed==0)pressed=now;
            if(now-pressed>1800&&bound>960){
                bound=bound>1152?1152:960;
                drop();reopen=now+100;pressed=now;
            }
        }else pressed=0;
        if(repair!=generation){repair=generation;force=true;}
        if(encoder!=null)encoder.bandwidth(target>=60&&bound==1440?2:3);
    }
    boolean sending(){return active&&SystemClock.uptimeMillis()-last<1400;}
    @Override public void onDraw(){dirty=true;}
    private void drop(){
        stamp++;active=false;force=true;cadence.reset();
        if(encoder!=null){encoder.close();encoder=null;}
        bitmap=null;
    }
    void close(){
        if(closed)return;
        closed=true;drop();
        clock.removeFrameCallback(this);
        ViewTreeObserver tree=root.getViewTreeObserver();
        if(tree.isAlive())tree.removeOnDrawListener(this);
    }
    @Override public void failed(){
        drop();
        reopen=SystemClock.uptimeMillis()+(++failures==1?3200:20000);
    }
    @Override public void ready(){force=true;}
    @Override public void redraw(long started){dirty=true;}
    @Override public void doFrame(long ns){
        if(closed)return;
        clock.postFrameCallback(this);
        long now=SystemClock.uptimeMillis();
        if(now<reopen||reading)return;
        if(!allowed.getAsBoolean()||!root.isShown()){
            if(encoder!=null)drop();
            return;
        }
        int w=root.getWidth(),h=root.getHeight();
        if(w<96||h<96)return;
        if(encoder==null||width!=w||height!=h){
            drop();width=w;height=h;
            // Preserve both aspect ratios. Cap the second encoder separately
            // so it cannot displace the high-resolution camera for a music UI.
            float k=Math.min(1f,Math.min((float)bound/Math.max(w,h),960f/Math.min(w,h)));
            BtEncoder.setCallActive(true);BtEncoder.setCameraBudget(60);
            try{
                encoder=new BtEncoder(Math.round(w*k),Math.round(h*k),target,60,this);
                encoder.direct();encoder.bandwidth(target>=60&&bound==1440?2:3);
            }catch(RuntimeException|LinkageError|OutOfMemoryError failure){failed();}
            return;
        }
        if(!encoder.available()||!cadence.ready(ns)||(!force&&!dirty&&now-last<800))return;
        int hz=encoder.rate(target);
        cadence.advance(ns,hz);
        try{
            if(bitmap==null)bitmap=Bitmap.createBitmap(encoder.width,encoder.height,Bitmap.Config.ARGB_8888);
            final int ticket=stamp;
            reading=true;dirty=false;
            PixelCopy.request(activity.getWindow(),bitmap,status->
                main.post(()->copied(ticket,now,hz,status)),worker);
        }catch(RuntimeException|OutOfMemoryError e){reading=false;failed();}
    }
    private void copied(int ticket,long start,int hz,int status){
        reading=false;
        if(closed||ticket!=stamp||encoder==null)return;
        if(status!=PixelCopy.SUCCESS||!allowed.getAsBoolean()||root.getWidth()!=width||
                root.getHeight()!=height||SystemClock.uptimeMillis()-start>75){
            dirty=true;
            if(status!=PixelCopy.SUCCESS&&status!=PixelCopy.ERROR_SOURCE_NO_DATA)failed();
            return;
        }
        try{
            // available() gates the next copy until the surface has consumed
            // the drawing commands. Never queue copies behind an AVC worker.
            Picture p=new Picture();
            p.beginRecording(bitmap.getWidth(),bitmap.getHeight()).drawBitmap(bitmap,0,0,null);
            p.endRecording();
            encoder.submit(p,start,hz,force);
            last=start;force=false;
        }catch(RuntimeException|OutOfMemoryError e){failed();}
    }
    @Override public void frame(String ignored,byte[] bytes,boolean key,int w,int h,int fps,int age){
        if(closed||!allowed.getAsBoolean()||root.getWidth()!=width||root.getHeight()!=height){
            force=true;return;
        }
        if(bytes==null||bytes.length>96*1024-31){
            force=true;
            if(bound>960){
                bound=bound>1152?1152:960;
                drop();reopen=SystemClock.uptimeMillis()+110;
            }else if(++failures>=3)failed();
            return;
        }
        active=true;failures=0;
        Bundle b=new Bundle();
        b.putString("sid",sid);b.putByteArray("avc",bytes);b.putBoolean("idr",key);
        b.putInt("w",w);b.putInt("h",h);b.putInt("hz",fps);
        b.putLong("at",SystemClock.elapsedRealtime()-age);
        out.send(CarWindow.MOTION,b);
    }
}
