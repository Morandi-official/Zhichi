package cn.twoplay.arcade;

import android.app.Activity;
import android.os.Bundle;
import java.lang.reflect.Method;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Bridge for the Kotlin module. Cross the class-loader boundary only with
 * primitive values and framework types. No media URL, local path, account,
 * title, or cookie enters the room. Each device resolves the episode locally.
 */
final class HgPlayer implements BtSession.MediaGain {
    static final String ACTIVITY="com.hongguotv.nativeapp.MainActivity";
    private static final long MAX_MS=31L*86400000;
    private static final Pattern ID=Pattern.compile(
            "hg:([0-9]{1,24}):(1001|1004):([0-9]{1,30}|v1_[A-Za-z0-9_-]{1,60})");
    private static volatile Api api;

    private static final class Api {
        final Method id,player,open,adjust,gain,browse;
        Api(Class<?> screen) throws ReflectiveOperationException {
            id=screen.getMethod("duoId");
            player=screen.getMethod("duoPlayer");
            open=screen.getMethod("duoOpen",String.class,int.class,String.class,long.class);
            adjust=screen.getMethod("duoAdjust",long.class,boolean.class,float.class);
            gain=screen.getMethod("duoGain",float.class);
            browse=screen.getMethod("duoBrowse");
            if(id.getReturnType()!=String.class||player.getReturnType()!=Bundle.class||
                    open.getReturnType()!=boolean.class||browse.getReturnType()!=boolean.class)
                throw new NoSuchMethodException("Hongguo bridge");
        }
    }
    static void validate(Class<?> screen) throws ReflectiveOperationException {api=new Api(screen);}
    static boolean activity(Activity a){return a!=null&&ACTIVITY.equals(a.getClass().getName());}
    static boolean publicPage(Activity a){
        try{return activity(a)&&api!=null&&(boolean)api.browse.invoke(a);}
        catch(ReflectiveOperationException | RuntimeException | LinkageError e){return false;}
    }

    static final class Request {
        final String id,series,episode;
        final int kind;
        final long ms;
        private Request(String id,Matcher m,long ms){
            this.id=id;series=m.group(1);kind=Integer.parseInt(m.group(2));episode=m.group(3);this.ms=ms;
        }
        static Request read(JSONObject data){
            String id=data.optString("id","");
            Matcher m=ID.matcher(id);
            long ms=data.optLong("ms",-1L);
            if(ms<0||ms>MAX_MS||!m.matches()||data.optBoolean("live")||data.optBoolean("cached"))return null;
            return new Request(id,m,ms);
        }
        boolean open(Activity a) throws ReflectiveOperationException {
            return (boolean)api.open.invoke(a,series,kind,episode,ms);
        }
    }

    private static Bundle state(Activity a) throws ReflectiveOperationException {
        return activity(a)&&api!=null?(Bundle)api.player.invoke(a):null;
    }
    private static String identity(Activity a) throws ReflectiveOperationException {
        String id=activity(a)&&api!=null?(String)api.id.invoke(a):null;
        return id!=null&&ID.matcher(id).matches()?id:null;
    }
    static boolean player(Activity a){
        // The bridge exposes the episode before Media3 has its audio session,
        // and while it replaces its decoder. Never probe a transient AudioTrack
        // in order to decide whether to tear down the partner's video.
        try{return identity(a)!=null;}
        catch(ReflectiveOperationException | RuntimeException | LinkageError e){return false;}
    }
    static JSONObject sample(Activity a){
        try{
            String id=identity(a);
            if(id==null)return null;
            Bundle b=state(a);
            long ms=b==null?0:b.getLong("pos",0), duration=b==null?-1:b.getLong("duration",-1);
            float speed=b==null?1:b.getFloat("speed",1);
            if(ms>MAX_MS||!(speed>=.125f&&speed<=5f))return null;
            return new JSONObject().put("id",id).put("live",false).put("room",0).put("bvid","")
                    .put("aid",0).put("cid",0).put("ep",0).put("cached",false)
                    .put("ms",Math.max(0L,ms)).put("duration",duration>0&&duration<=MAX_MS?duration:0L)
                    .put("ready",b!=null&&b.getBoolean("ready")).put("running",b!=null&&b.getBoolean("running"))
                    .put("play",b!=null&&b.getBoolean("play")).put("speed",speed);
        }catch(Exception | LinkageError e){return null;}
    }
    static void adjust(Activity a,long ms,boolean play,double speed) throws ReflectiveOperationException {
        if(ms>=-1&&ms<=MAX_MS&&speed>=.125&&speed<=5&&identity(a)!=null)
            api.adjust.invoke(a,ms,play,(float)speed);
    }

    // Only override an active Media3 player for the duration of a call.
    // Ignore a native transition mute and never change system/RTC volume.
    private int session;
    // The module persists the selected gain across automatic episode changes
    // within the same Activity. Keep the original level per window, not per
    // transient AudioTrack, and prime it before the player creates its track.
    private java.lang.ref.WeakReference<Activity> owner=new java.lang.ref.WeakReference<>(null);
    private float previous=-1, last=-1;
    @Override public boolean handles(Activity a){return activity(a);}
    @Override public int audioSession(){return session;}
    @Override public boolean apply(Activity a,int percent){
        if(percent<0||percent>100)return false;
        try{
            Bundle b=state(a);
            session=b==null?0:Math.max(0,b.getInt("session",0));
            if(owner.get()!=a){
                owner=new java.lang.ref.WeakReference<>(a);
                last=previous=-1;
            }
            float desired=PlaybackLevel.gain(percent);
            float now=b==null?(last<0?1:last):b.getFloat("gain",-1);
            if(!(now>=0&&now<=1))return false;
            if(now==0&&last!=0)return false;
            if(now!=desired){
                if(previous<0)previous=now;
                api.gain.invoke(a,desired);last=desired;
            }
            return true;
        }catch(ReflectiveOperationException | RuntimeException | LinkageError e){return false;}
    }
    @Override public void restore(Activity a){
        try{
            Bundle b=state(a);
            if(previous>=0&&owner.get()==a&&(b==null||b.getFloat("gain",-1)==last))
                api.gain.invoke(a,previous);
        }catch(ReflectiveOperationException | RuntimeException | LinkageError ignored){}
        finally{owner.clear();session=0;last=previous=-1;}
    }
}
