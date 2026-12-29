package cn.twoplay.arcade;

import android.app.Activity;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.Collections;
import java.util.Map;

/** Offline AVD only. Never copy this helper into a distributed app.
 * Pinned Hongguo 0.37.8 / c6259485. Use the actual episode controller and the
 * app's own prepared-video cache with our synthetic, silent, colour bars MP4.
 * No network, media URLs, vendor content or customer data needed.
 */
final class HgPlayerFixture {
    static final String TAG="ZhichiHg";
    static void run(Activity a) {
        if (!"1".equals(android.provider.Settings.Global.getString(a.getContentResolver(),"zhichi_hg_fixture"))) return;
        View decor=a.getWindow().getDecorView();
        decor.postDelayed(()->ready(a,0),1600);
    }
    // Exercise a real framework inflater after the video component packaged
    // with the host has been used. Never access any other app or its account.
    private static void warm(Activity a) throws Exception {
        android.content.Context host=a.getApplicationContext();
        String widget="androidx.media3.ui.AspectRatioFrameLayout";
        View view=android.view.LayoutInflater.from(host).cloneInContext(host)
            .createView(widget,null,null);
        if(view.getClass()==a.getClassLoader().loadClass(widget))
            throw new IllegalStateException("shared widget");
        Log.i(TAG,"HG_WARM");
    }
    private static void ready(Activity a,int n) {
        if(a.isFinishing()||a.isDestroyed())return;
        ViewGroup decor=(ViewGroup)a.getWindow().getDecorView();
        if ((!a.hasWindowFocus()||!HgPlayer.publicPage(a))&&n<28) {
            decor.postDelayed(()->ready(a,n+1),200);
            return;
        }
        Button start=new Button(a);
        start.setText("QA 播放");
        start.setAllCaps(false);
        start.setOnClickListener(v->{
            Log.i(TAG,"HG_TAP");
            decor.removeView(v);
            try {
                warm(a);
                play(a);
                check(a,SystemClock.uptimeMillis());
            } catch(Throwable err) {
                while(err.getCause()!=null&&err!=err.getCause())err=err.getCause();
                Log.e(TAG,"HG_PLAYER_FAIL "+err.getClass().getName(),err);
            }
        });
        decor.addView(start,new FrameLayout.LayoutParams(-2,-2,Gravity.CENTER));
        start.post(()->announce(a,start,0));
    }
    private static void announce(Activity a,Button start,int n) {
        if(a.isFinishing()||a.isDestroyed())return;
        if(!a.hasWindowFocus()||!start.isShown()||start.getWidth()<=0||start.getHeight()<=0){
            if(n<40)start.postDelayed(()->announce(a,start,n+1),150);
            return;
        }
        int[] point=new int[2];
        start.getLocationOnScreen(point);
        Log.i(TAG,"HG_READY "+(point[0]+start.getWidth()/2)+" "+(point[1]+start.getHeight()/2));
    }
    private static Field field(Object o,String name) throws Exception {
        Field f=o.getClass().getDeclaredField(name);
        f.setAccessible(true);
        return f;
    }
    private static Object make(Activity a,String name,Object... args) throws Exception {
        Class<?> type=a.getClassLoader().loadClass(name);
        for (Constructor<?> c:type.getDeclaredConstructors()) {
            if(c.getParameterTypes().length!=args.length)continue;
            if("P0.Y1".equals(name)&&c.getParameterTypes()[0]!=int.class)continue;
            c.setAccessible(true);
            return c.newInstance(args);
        }
        throw new NoSuchMethodException(name);
    }
    @SuppressWarnings("unchecked")
    private static void play(Activity a) throws Exception {
        final String id="92837465023981";
        final String episode="92837465023982";
        byte[] b=android.util.Base64.decode(CLIP,android.util.Base64.DEFAULT);
        Object series=make(a,"P0.Y1",60,id,"QA",null,null,null);
        Object detail=make(a,"P0.X",series,Collections.singletonList(episode),Collections.emptyList(),
                Collections.emptyList(),make(a,"P0.Z1"));
        Object info=make(a,"P0.g2","",null,"96p","h264",1);
        Object remote=make(a,"P0.T1",make(a,"o1.t",make(a,"o1.s")),info);
        field(remote,"j").setLong(remote,b.length);
        field(remote,"k").set(remote,make(a,"P0.H0",b,Collections.emptyList()));
        ((Map<Object,Object>)field(remote,"m").get(remote)).put(0L,b);
        field(a,"F4").set(a,detail);
        ((Map<Object,Object>)field(a,"u").get(a)).put(episode,make(a,"S0.a",SystemClock.elapsedRealtime(),remote));
        Method play=a.getClass().getDeclaredMethod("O0",a.getClass(),int.class,long.class,
            boolean.class,boolean.class,boolean.class,int.class);
        play.setAccessible(true);
        play.invoke(null,a,0,0L,true,false,false,56);
        Log.i(TAG,"HG_PLAYER_OPEN");
    }
    private static void check(Activity a,long start) {
        if(a.isDestroyed()||a.isFinishing()){
            Log.e(TAG,"HG_PLAYER_FAIL activity left");
            return;
        }
        try {
            Bundle b=(Bundle)a.getClass().getMethod("duoPlayer").invoke(a);
            if(b!=null&&b.getBoolean("running")&&b.getBoolean("ready")&&b.getLong("pos")>=400&&
                    b.getLong("duration")>=17500&&b.getLong("duration")<=18500){
                Log.i(TAG,"HG_PLAYER_OK");
                return;
            }
        } catch(Exception e){Log.e(TAG,"HG_PLAYER_FAIL state",e);return;}
        if(SystemClock.uptimeMillis()-start>17000){Log.e(TAG,"HG_PLAYER_FAIL timeout");return;}
        a.getWindow().getDecorView().postDelayed(()->check(a,start),150);
    }
    private static final String CLIP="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";
}
