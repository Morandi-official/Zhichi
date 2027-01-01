// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.mobileqa;
import android.app.*;
import android.os.*;
import android.content.*;
import android.view.*;
import android.widget.*;
import java.lang.reflect.*;
import java.util.*;

public class MobileAcceptance extends Instrumentation {
    private Activity activity;
    private ClassLoader classes;
    private String mode;
    private View root;
    private Object player, engine;
    private int stage = 0, generation, before;
    private long pausedAt, duration, countdownAt, landscapeAt, stableSince, lastPauseSample;
    private int pauseFrames;
    private long last, started, maxPosition;
    private int maxFrames;
    private boolean completed;
    private final Handler loop=new Handler(Looper.getMainLooper());

    public void onCreate(Bundle args) {
        super.onCreate(args);
        mode = args==null ? "normal" : args.getString("mode","normal");
        start();
    }
    private void adCases() throws Exception {
        Class<?> series=classes.loadClass("@Series@");
        Class<?> policy=classes.loadClass("@PhoneRepositoryKt@");
        Constructor<?> row=series.getDeclaredConstructor(String.class,String.class,String.class,String.class,String.class,String.class);
        row.setAccessible(true);
        Method check=policy.getDeclaredMethod("@PhoneRepositoryKt.isPromotion()@",series);
        check.setAccessible(true);
        String[][] tests={
            {"全 35 集｜推广","","","BLOCK"},
            {"","剧情 · Sponsored","","BLOCK"},
            {"","","https://cdn.example.org/ads/picture.jpg","BLOCK"},
            {"","","https://adserver.example.org/asset.png","BLOCK"},
            {"","","https://cdn.example.org/normal?Is_Ad=0&is_ad=1","BLOCK"},
            {"","","https://cdn.example.org/a%2fpreroll/image","BLOCK"},
            {"全 35 集","广告行业","https://cdn.example.org/episode.jpg","ALLOW"},
            {"","家庭","https://cdn.example.org/art?caption=ad&signature=/ads/","ALLOW"},
            {"无广告","","https://cdn.example.org/ad.episode.01.mp4","ALLOW"}
        };
        int i=0;
        for(String[] r: tests) {
            Object card=row.newInstance("100","广告人的日常",r[2],"剧情与广告有关",r[0],r[1]);
            boolean block=(Boolean)check.invoke(null,card);
            require(block=="BLOCK".equals(r[3]),"filter mismatch "+i);
            note("AD_CASE "+(++i)+" "+r[3]);
        }
    }
    private void note(String line){
        String data = (SystemClock.elapsedRealtime()-started)+"ms "+line;
        android.util.Log.i("PhoneAcceptance",data);
        Bundle b = new Bundle();
        b.putString("event", data);
        sendStatus(1, b);
    }
    public void onStart() {
        started=SystemClock.elapsedRealtime();
        try {
            classes=getTargetContext().getClassLoader();
            if ("ads".equals(mode)) {
                adCases();
                end(true,"promotion filter, 6 blocked and 3 controls allowed");
                return;
            }
            Intent intent=new Intent(Intent.ACTION_MAIN);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TASK);
            intent.setClassName(getTargetContext().getPackageName(),"com.hongguotv.senior.PhoneActivity");
            note("START "+mode);
            activity=startActivitySync(intent);
            loop.post(this::tick);
        }catch(Throwable t){end(false,t.toString());}
    }
    private void end(boolean pass,String reason) {
        if(completed)return;
        completed=true;
        Bundle b=new Bundle();
        b.putString("result",(pass?"PASS ":"FAIL ")+reason);
        android.util.Log.i("PhoneAcceptance",b.getString("result"));
        finish(pass ? Activity.RESULT_OK : Activity.RESULT_CANCELED, b);
    }
    private Object field(Object instance,String name) throws Exception {
        String[] path=name.split("#");
        Class<?> c=classes.loadClass(path[0]);
        if(!c.isInstance(instance))return null;
        Field f=c.getDeclaredField(path[1]); f.setAccessible(true);
        return f.get(instance);
    }
    private long readLong(String m)throws Exception{
        Method f=engine.getClass().getDeclaredMethod(m); f.setAccessible(true);
        return (Long)f.invoke(engine);
    }
    private int count(int track)throws Exception{
        Object[] renderers=(Object[])field(player,"@ExoPlayerImpl.renderers@");
        for(Object renderer:renderers){
            Integer t=(Integer)field(renderer,"@BaseRenderer.trackType@");
            if(t!=null && t==track){
                Object counter=field(renderer,"@MediaCodecRenderer.decoderCounters@");
                if(counter!=null)return (Integer)field(counter,"@DecoderCounters.renderedOutputBufferCount@");
            }
        }
        return 0;
    }
    private final List<View> shown=new ArrayList<>();
    private void visit(View v){
        if(v.getVisibility()!=View.VISIBLE)return;
        shown.add(v);
        if(v instanceof ViewGroup)for(int i=0;i<((ViewGroup)v).getChildCount();i++)visit(((ViewGroup)v).getChildAt(i));
    }
    private String text(View v){
        CharSequence s=v instanceof TextView ? ((TextView)v).getText():v.getContentDescription();
        return s==null?"":s.toString().trim();
    }
    private View find(String value){
        for(View v:shown)if(text(v).equals(value))return v;
        return null;
    }
    private boolean click(String value){
        View v=find(value);
        if(v!=null&&v.isEnabled()&&v.isClickable()){
            note("TAP "+value);
            return v.performClick();
        }
        return false;
    }
    private boolean hasVideoSurface(){
        for(View v:shown)if(v instanceof TextureView && v.isShown() &&
            v.getWidth()>0 && v.getHeight()>0 && ((TextureView)v).isAvailable())return true;
        return false;
    }
    private void require(boolean value,String desc){
        if(!value)throw new AssertionError(desc);
    }
    private void next(){stage++;last=0;}
    private void tick(){
        try{
            if(completed)return;
            long now=SystemClock.elapsedRealtime();
            if(now-started>900000L){end(false,"timeout stage "+stage);return;}
            root=activity.findViewById(android.R.id.content);
            shown.clear();visit(root);
            if(stage<5){
                if(now-last>=9000){note("BROWSE step="+stage+" area="+root.getWidth()+"x"+root.getHeight());last=now;}
                switch(stage){
                    case 0:
                        if(find("查看剧集")!=null && click("找剧看"))next();
                        break;
                    case 1:
                        int cards=0;for(View v:shown)if(v.isClickable()&&text(v).contains("查看介绍"))cards++;
                        if(cards>0){
                            note("CATALOG cards="+cards);
                            if(click("返回"))next();
                        }
                        break;
                    case 2:
                        if(click("选集"))next();
                        else click("查看剧集");
                        break;
                    case 3:
                        for(View v:shown)if(v.isClickable()&&text(v).startsWith("第 1 集")){
                            v.performClick();note("PICK 1");next();break;
                        }
                        break;
                    case 4:
                        if(click("播放第 1 集")){
                            engine=field(activity,"@PhoneActivity.engine@");
                            player=field(engine,"@WatchEngine.player@");
                            generation=(Integer)field(engine,"@WatchEngine.generation@");
                            next();
                        }
                        break;
                }
                if(find("再试一次")!=null)throw new AssertionError("catalog/detail error");
            } else {
                require(find("仅本次用流量")==null,"connect to unmetered Wi-Fi and run again");
                if(find("暂时看不了")!=null)throw new AssertionError("player error: "+field(engine,"@WatchEngine.message@"));
                require(field(engine,"@WatchEngine.player@")==player,"player changed");
                int index=(Integer)field(engine,"@WatchEngine.index@");
                int currentGeneration=(Integer)field(engine,"@WatchEngine.generation@");
                boolean playing=(Boolean)field(engine,"@WatchEngine.playing@");
                boolean ready=(Boolean)field(engine,"@WatchEngine.reachedReady@");
                long pos=readLong("@WatchEngine.getPosition()@");
                long dur=readLong("@WatchEngine.getDuration()@");
                int video=count(2),audio=count(1);
                boolean wide=root.getWidth()>root.getHeight();
                boolean surface=hasVideoSurface();
                String reading="stage="+stage+" ep="+(index+1)+" ms="+pos+"/"+dur+" v="+video+" a="+audio+" playing="+playing+" ready="+ready+" gen="+currentGeneration+" wide="+wide+" texture="+surface;
                if(now-last>=6500){note(reading);last=now;}
                if(stage<10)require(index==0&&generation==currentGeneration,"unexpected change, "+reading);
                switch(stage){
                    case 5:
                        if(surface&&ready&&playing&&pos>=1100&&video>=2&&audio>=2&&dur>0){
                            note("PLAYING "+reading);
                            duration=dur;
                            if("end".equals(mode)){before=wide?1:0;stage=9;break;}
                            if(click("暂停")){pausedAt=readLong("@WatchEngine.getPosition()@");next();}
                        }
                        break;
                    case 6:
                        if(playing||!surface||find("继续播放")==null){
                            stableSince=0;break;
                        }
                        require(Math.abs(pos-pausedAt)<1000,"position drifted on pause");
                        if(stableSince==0||video!=pauseFrames||pos!=lastPauseSample){
                            pauseFrames=video;
                            lastPauseSample=pos;
                            stableSince=now;break;
                        }
                        if(now-stableSince<5000L)break;
                        note("PAUSE_STABLE "+reading);
                        if(click(wide?"竖屏看":"横屏看")){
                            before=wide?1:0; next();
                        }
                        break;
                    case 7:
                        if(surface&&(wide?1:0)!=before && find(wide?"竖屏看":"横屏看")!=null && !playing){
                            require(Math.abs(pos-pausedAt)<1000,"paused position changed "+pausedAt+" to "+pos);
                            // The first layout callback can precede the system compositor's
                            // surface resize. Verify pause remains stable during that interval.
                            if(landscapeAt==0){
                                landscapeAt=now;
                                note("LAYOUT_CHANGED "+reading);
                                break;
                            }
                            if(now-landscapeAt<7500L)break;
                            note("ROTATED_PAUSED "+reading);
                            maxFrames=video;
                            if(click("继续播放"))next();
                        }
                        break;
                    case 8:
                        if(playing&&pos>=pausedAt+900&&video>maxFrames){
                            if(click(wide?"竖屏看":"横屏看")){
                                maxPosition=pos; maxFrames=video; next();
                            }
                        }
                        break;
                    case 9:
                        if(surface&&(wide?1:0)==before&&playing&&video>maxFrames&&pos>maxPosition&&find(wide?"竖屏看":"横屏看")!=null){
                            if(!"end".equals(mode))note("ROTATED_PLAYING "+reading);
                            if("rotate".equals(mode)){
                                require(click("暂停"),"pause unavailable");
                                end(true,"catalog, rendered audio/video, both rotations");return;
                            }
                            if(!"full".equals(mode)&&duration-pos>11000){
                                String method="@ExoPlayerImpl.seekTo()@";
                                note("SEEK ms="+(duration-8000));
                                // Some R8 builds eliminate the unused Player command argument.
                                try {
                                    Method seek=player.getClass().getDeclaredMethod(method,int.class,long.class,int.class,boolean.class);
                                    seek.setAccessible(true);
                                    seek.invoke(player,0,duration-8000,5,false);
                                } catch (NoSuchMethodException reduced) {
                                    Method seek=player.getClass().getDeclaredMethod(method,int.class,long.class,boolean.class);
                                    seek.setAccessible(true);
                                    seek.invoke(player,0,duration-8000,false);
                                }
                            }
                            next();
                        }
                        break;
                    case 10:
                        if(find("停止连播")!=null){
                            require(dur>0&&pos<=dur,"invalid clock at countdown "+reading);
                            note("COUNTDOWN "+reading);
                            countdownAt=now;next();
                        }
                        break;
                    case 11:
                        if(surface&&index==1&&playing&&ready&&pos>=950&&video>=2&&audio>=2){
                            note("AUTO_NEXT "+reading+" elapsedSinceCountdown="+(now-countdownAt));
                            if(!click("暂停"))throw new AssertionError("pause unavailable");
                            end(true,"end".equals(mode)
                                ? "catalog, rendered audio/video, countdown, autoplay"
                                : "catalog, rendered audio/video, rotations, countdown, autoplay");return;
                        }
                        break;
                }
            }
            loop.postDelayed(this::tick,600);
        }catch(Throwable e){end(false,"stage "+stage+" "+e);}
    }
}
