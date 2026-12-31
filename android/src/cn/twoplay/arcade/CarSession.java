package cn.twoplay.arcade;

import android.app.Activity;
import android.app.Application;
import android.content.pm.ComponentInfo;
import android.content.*;
import android.content.pm.PackageManager;
import android.media.MediaMetadata;
import android.media.browse.MediaBrowser;
import android.media.session.MediaController;
import android.media.session.PlaybackState;
import android.os.*;
import java.lang.ref.WeakReference;
import java.util.HashSet;
import java.util.function.Consumer;
import java.util.function.BooleanSupplier;
import org.json.JSONObject;

/**
 * Public Android media interfaces only. A consented, foreground listen-together
 * view can sample its local candidate. It must select that exact catalogue ID
 * before publishing anything or following a peer's matching, confirmed sample.
 * Bonded music windows carry a numeric catalogue ID for local authorized
 * playback. No media URL, session secret or audio samples cross the wire.
 */
public final class CarSession {
    private static final String HOME="com.netease.cloudmusic.home.MainActivity";
    private static final String RN="com.netease.cloudmusic.activity.CloudMusicRNActivity";
    private static final String AUDIO="com.netease.cloudmusic.iot.app.LoadingAudioActivity";
    private static final String BROWSER="com.netease.cloudmusic.service.AutomotiveService";
    private static final String MAIN="com.netease.cloudmusic.iot.app.LoadingActivity";
    private static final long TOLERANCE_MS=1500;
    private final Activity host;
    private final String pkg;
    private volatile boolean privatePlayer;
    private MediaBrowser browser;
    private MediaController player;
    private boolean shared,controlled;
    private String selected;
    private long duration,lastSeek=-1,generation;
    CarSession(Activity a,String p){host=a;pkg=p;}

    private boolean own(ComponentInfo info){
        return info!=null&&info.enabled&&!info.exported&&pkg.equals(info.packageName)&&
                (pkg+".music").equals(info.processName);
    }
    boolean available(){
        if(Build.VERSION.SDK_INT<30||!host.getPackageName().equals(pkg))return false;
        // The two activities are in our installed APK. Replacing that APK
        // restarts us. Avoid repeating synchronous package queries on the
        // UI thread after the WebView bridge already validated both entries.
        if(privatePlayer)return true;
        try{
            PackageManager pm=host.getPackageManager();
            if(!own(pm.getActivityInfo(new ComponentName(pkg,MAIN),0))||
                    !own(pm.getActivityInfo(new ComponentName(pkg,RN),0)))return false;
            privatePlayer=true;
            return true;
        }catch(PackageManager.NameNotFoundException|RuntimeException missing){return false;}
    }
    private boolean allowed(){
        if(!available())return false;
        try{return own(host.getPackageManager().getServiceInfo(new ComponentName(pkg,BROWSER),0));}
        catch(PackageManager.NameNotFoundException|RuntimeException missing){return false;}
    }

    // Per-launch lifecycle acknowledgements. The player never receives
    // the web capability, WebView, identity, credentials or a URL. The
    // telemetry switch can only revoke an existing launch, not turn it on.
    private BooleanSupplier enabled;
    private Consumer<Bundle> sink;
    void performance(BooleanSupplier enabled,Consumer<Bundle> sink){
        this.enabled=enabled;this.sink=sink;
    }
    void performanceOff(){
        if(pending!=null)pending.mute();
    }
    private boolean measuring(){
        try{return sink!=null&&enabled!=null&&enabled.getAsBoolean();}
        catch(RuntimeException ignored){return false;}
    }
    private CarStage.Output display;
    private CarStage stage;
    void display(CarStage.Output output){display=output;}
    void video(boolean enabled){if(stage!=null)stage.call(enabled);}
    void refreshMotion(){if(stage!=null)stage.sendConfig();}
    void scope(String session){if(stage!=null)stage.follow(session);}

    // Acknowledged by our private music process. Keep only its liveness
    // handle across activity recreation, never a controller or song metadata.
    private static volatile IBinder openedProcess;
    private final CarMini mini=new CarMini();
    String miniStatus(){
        IBinder life=openedProcess;
        if(present||life==null||!life.isBinderAlive()){miniClose();return "null";}
        return mini.status(host,new ComponentName(pkg,BROWSER),life,this::allowed);
    }
    boolean miniControl(String op,String track,long pos,Runnable rejected){
        IBinder life=openedProcess;
        return !present&&life!=null&&life.isBinderAlive()&&mini.control(op,track,pos,rejected);
    }
    void miniClose(){mini.close();}

    private static final String EXTRA="cn.twoplay.arcade.MUSIC_VISIBILITY";
    private static final int SHOWN=1,HIDDEN=2;
    private static boolean installed;
    public static synchronized void install(Application app){
        if(installed||Build.VERSION.SDK_INT<30||
                !(app.getPackageName()+".music").equals(Application.getProcessName()))return;
        app.registerActivityLifecycleCallbacks(new MusicWindows());
        installed=true;
    }
    private static final class MusicWindows implements Application.ActivityLifecycleCallbacks {
        private final HashSet<Activity> started=new HashSet<>();
        private final Handler ui=new Handler(Looper.getMainLooper());
        private final IBinder process=new Binder();
        private ResultReceiver out;
        private CarPerformance performance;
        private CarWindow overlay;
        private boolean visible;
        private final Runnable hidden=()->{
            if(out!=null&&started.isEmpty()){
                if(performance!=null){performance.stop();performance=null;}
                if(overlay!=null){overlay.close();overlay=null;}
                out.send(HIDDEN,null);out=null;visible=false;
            }
        };
        private String component(Activity a){
            // Also accept the internal AppComponentFactory subclass on
            // devices that report it instead of the declared RN component.
            return "cn.twoplay.arcade.CarHome".equals(a.getClass().getName())?
                    RN:a.getComponentName().getClassName();
        }
        private boolean screen(Activity a){
            String name=component(a);
            return MAIN.equals(name)||AUDIO.equals(name)||HOME.equals(name)||RN.equals(name);
        }
        @SuppressWarnings("deprecation")
        @Override public void onActivityPreCreated(Activity a,Bundle state){
            if(!MAIN.equals(a.getComponentName().getClassName()))return;
            Intent i=a.getIntent();
            if(i==null||!i.hasExtra(EXTRA))return;
            Object callback=i.getParcelableExtra(EXTRA);
            long start=i.getLongExtra(EXTRA+".uptime",0);
            ResultReceiver panel=i.getParcelableExtra(CarWindow.KEY);
            i.removeExtra(CarWindow.KEY);
            i.removeExtra(EXTRA);
            i.removeExtra(EXTRA+".uptime");
            if(callback instanceof ResultReceiver){
                ui.removeCallbacks(hidden);
                out=(ResultReceiver)callback;visible=false;
                if(overlay!=null)overlay.close();
                overlay=panel==null?null:new CarWindow(panel);
                if(performance!=null)performance.stop();
                performance=start>0?new CarPerformance(out,start):null;
            }
        }
        @Override public void onActivityStarted(Activity a){
            if(!screen(a))return;
            ui.removeCallbacks(hidden);
            started.add(a);
            if(!visible&&out!=null){
                Bundle b=new Bundle();
                b.putBinder("life",process);
                if(performance!=null)b.putBinder("off",performance.cancelHandle());
                out.send(SHOWN,b);visible=true;
            }
        }
        @Override public void onActivityStopped(Activity a){
            if(started.remove(a)&&started.isEmpty()&&out!=null){
                // A routed screen or rotation can replace the loading window.
                ui.removeCallbacks(hidden);ui.postDelayed(hidden,300);
            }
        }
        @Override public void onActivityDestroyed(Activity a){onActivityStopped(a);}
        @Override public void onActivityCreated(Activity a,Bundle state){}
        @Override public void onActivityResumed(Activity a){
            if(overlay!=null&&RN.equals(component(a)))overlay.show(a);
            if(performance!=null&&screen(a)){
                String name=component(a);
                performance.resume(a,RN.equals(name)?3:HOME.equals(name)?2:1);
            }
        }
        @Override public void onActivityPaused(Activity a){
            if(overlay!=null)overlay.hide(a);
            if(performance!=null)performance.pause(a);
        }
        @Override public void onActivitySaveInstanceState(Activity a,Bundle state){}
    }
    private static final class Receipt extends ResultReceiver implements IBinder.DeathRecipient,Runnable {
        final Handler ui;
        final WeakReference<CarSession> session;
        IBinder process,off;
        private final long launchedAt;
        private boolean muted,firstFrame,dead,shown;
        Receipt(CarSession c,Handler ui){
            super(ui);this.ui=ui;session=new WeakReference<>(c);
            launchedAt=c.measuring()?SystemClock.uptimeMillis():0;
        }
        void mute(){
            muted=true;
            CarPerformance.cancel(off);off=null;
        }
        void report(CarSession c,Bundle b){
            if(muted||launchedAt==0||b==null)return;
            if(!c.measuring()){mute();return;}
            if(b.containsKey("start"))firstFrame=true;
            try{c.sink.accept(b);}catch(RuntimeException ignored){}
        }
        void failure(CarSession c,int reason){
            if(muted||launchedAt==0||firstFrame)return;
            Bundle b=new Bundle();
            b.putInt("failure",reason);
            b.putInt("span",(int)Math.min(600000,SystemClock.uptimeMillis()-launchedAt));
            report(c,b);
        }
        @Override protected void onReceiveResult(int code,Bundle data){
            CarSession c=session.get();
            if(dead||c==null||c.pending!=this){
                // A delayed process can answer after the host was disposed
                // or the existing launch timeout retired this receipt.
                if(code==SHOWN&&data!=null)CarPerformance.cancel(data.getBinder("off"));
                return;
            }
            if(code==HIDDEN){run();return;}
            if(code==CarPerformance.REPORT){report(c,data);return;}
            if(code!=SHOWN||data==null||process!=null)return;
            IBinder life=data.getBinder("life");
            if(life==null)return;
            off=data.getBinder("off");
            if(muted||launchedAt==0||!c.measuring())mute();
            try{life.linkToDeath(this,0);}
            catch(RemoteException ignored){lostProcess();return;}
            process=life;ui.removeCallbacks(this);
            shown=true;c.present=true;c.events.accept("shown");
        }
        @Override public void binderDied(){ui.post(this::lostProcess);}
        private void lostProcess(){
            CarSession c=session.get();
            if(dead||c==null||c.pending!=this)return;
            dead=true;
            failure(c,3);
            // The player's binder can die before Android resumes the lobby.
            // Drop its surface and controller immediately. Keep only the
            // handoff receipt so a same-task return doesn't hang up the call.
            c.present=false;
            c.releaseStage();
            c.close();
            ui.removeCallbacks(this);
            ui.postDelayed(this,500);
        }
        @Override public void run(){
            CarSession c=session.get();
            if(c!=null&&c.pending==this){
                if(!dead&&!c.present)failure(c,2);
                c.finishWindow(shown?"background":"failed");
            }
        }
        void cancel(){
            mute();
            ui.removeCallbacks(this);
            if(process!=null)try{process.unlinkToDeath(this,0);}catch(RuntimeException ignored){}
            process=null;session.clear();
        }
    }
    private Receipt pending;
    private Consumer<String> events;
    private volatile boolean present;
    boolean visible(){return present;}
    boolean switching(){return pending!=null;}
    // A real local launcher gesture opens the standard activity, never an
    // untrusted URI. Keep the room alive across this specific transition.
    boolean launch(Consumer<String> observer){
        if(!available()||pending!=null)return false;
        Handler ui=new Handler(Looper.getMainLooper());
        miniClose();
        pending=new Receipt(this,ui);
        events=state->{
            if("shown".equals(state))openedProcess=pending.process;
            observer.accept(state);
        };
        try{
            Intent i=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .setClassName(pkg,MAIN).putExtra(EXTRA,CarStage.endpoint(pending));
            if(pending.launchedAt>0)i.putExtra(EXTRA+".uptime",pending.launchedAt);
            ui.postDelayed(pending,12000);
            if(display!=null){
                stage=new CarStage(display);
                i.putExtra(CarWindow.KEY,CarStage.endpoint(stage));
            }
            host.startActivity(i);
            return true;
        }catch(RuntimeException unavailable){
            privatePlayer=false;
            if(pending!=null)pending.failure(this,1);
            finishWindow(null);return false;
        }
    }
    void home(){if(pending!=null)finishWindow(pending.shown?"returned":"failed");}
    void dispose(){miniClose();finishWindow(null);close();}
    private void releaseStage(){
        if(stage!=null){stage.close();stage=null;}
    }
    private void finishWindow(String state){
        Receipt old=pending;Consumer<String> observer=events;
        pending=null;events=null;present=false;
        releaseStage();
        if(old!=null)old.cancel();
        if(state!=null&&observer!=null)observer.accept(state);
    }

    private String lease="";
    private String requested="";
    private long deadline,requestTime,attempt;
    // No launch, browse, player URI or playback of an arbitrary intent.
    // The local embedded player remains responsible for catalogue rights.
    synchronized boolean renew(String sid,boolean follower){
        if(!sid.matches("[a-f0-9]{32}"))return false;
        long now=SystemClock.elapsedRealtime();
        if(!shared||controlled!=follower||!sid.equals(lease)||now>=deadline){
            if(!connect(follower))return false;
            lease=sid;attempt=now;
        }else if(player==null&&now-attempt>5000){
            if(!connect(follower))return false;
            lease=sid;attempt=now;
        }
        deadline=now+4800;
        return true;
    }
    synchronized boolean load(String sid,String id){
        long now=SystemClock.elapsedRealtime();
        if(!controlled||!shared||player==null||!lease.equals(sid)||deadline<=now||
           !id.matches("[1-9][0-9]{0,18}"))return false;
        try{
            Long.parseLong(id);
            Snapshot s=sample();
            if(s!=null&&s.key.equals(id)&&s.ready())return select(id);
            if(id.equals(requested)&&now-requestTime<12000||requestTime>0&&now-requestTime<1200)return false;
            requested=id;requestTime=now;selected=null;
            Bundle b=new Bundle();
            b.putString("songs",new org.json.JSONArray().put(new JSONObject().put("id",id)).toString());
            player.getTransportControls().sendCustomAction("play_by_id_action",b);
            return true;
        }catch(Exception ignored){return false;}
    }
    synchronized boolean same(String sid,String id){
        return controlled&&shared&&lease.equals(sid)&&deadline>SystemClock.elapsedRealtime()&&select(id);
    }

    // MediaBrowser belongs on the main thread. A late callback from an old
    // browser must not attach its controller to a new room or a changed role.
    synchronized boolean connect(boolean follower){
        close();
        try{
            if(!allowed())return false;
            controlled=follower;
            shared=true;
            final long token=generation;
            host.runOnUiThread(()->bind(token));
            return shared;
        }catch(RuntimeException ex){close();return false;}
    }
    private synchronized void bind(final long token){
        if(token!=generation||!shared)return;
        try{
            browser=new MediaBrowser(host,new ComponentName(pkg,BROWSER),new MediaBrowser.ConnectionCallback(){
                @Override public void onConnected(){attach(token);}
                @Override public void onConnectionFailed(){detach(token);}
                @Override public void onConnectionSuspended(){detach(token);}
            },null);
            browser.connect();
        }catch(RuntimeException ex){close();}
    }
    private synchronized void attach(long token){
        if(token!=generation||!shared||browser==null)return;
        try{
            if(browser.isConnected()&&"nm_root".equals(browser.getRoot())){
                MediaController c=new MediaController(host,browser.getSessionToken());
                if(pkg.equals(c.getPackageName())){player=c;return;}
            }
        }catch(RuntimeException ignored){}
        detach(token);
    }
    private synchronized void detach(long token){
        if(token==generation)close();
    }

    // Accept only positive canonical decimal catalogue IDs, never paths, URLs,
    // local references, composite podcast IDs or numbers rounded by JS.
    private static String id(MediaMetadata data){
        String s=data==null?null:data.getString(MediaMetadata.METADATA_KEY_MEDIA_ID);
        return s!=null&&s.matches("[1-9][0-9]{0,18}")&&
            (s.length()<19||s.compareTo("9223372036854775807")<=0)?s:null;
    }
    private static final class Snapshot {
        final String key;
        final PlaybackState state;
        final long duration,pos;
        final boolean playing,paused,ended;
        Snapshot(String key,PlaybackState state,long duration,long position){
            this.key=key;this.state=state;this.duration=duration;
            playing=state.getState()==PlaybackState.STATE_PLAYING;
            paused=state.getState()==PlaybackState.STATE_PAUSED;
            ended=state.getState()==PlaybackState.STATE_STOPPED;
            long updated=state.getLastPositionUpdateTime();
            float speed=state.getPlaybackSpeed();
            if(playing&&updated>0&&speed>0)
                position+=Math.round(Math.max(0,SystemClock.elapsedRealtime()-updated)*speed);
            pos=Math.min(position,duration);
        }
        boolean ready(){return (playing||paused)&&pos<duration;}
    }
    private Snapshot sample(){
        if(!shared||player==null||(!lease.isEmpty()&&deadline<=SystemClock.elapsedRealtime()))return null;
        MediaMetadata m=player.getMetadata();
        String key=id(m);
        PlaybackState p=player.getPlaybackState();
        if(key==null||p==null||p.getPosition()<0)return null;
        long dur=m.getLong(MediaMetadata.METADATA_KEY_DURATION);
        if(dur<=0||dur>86400000)return null;
        return new Snapshot(key,p,dur,p.getPosition());
    }
    private boolean matches(Snapshot s){
        return s!=null&&s.key.equals(selected)&&s.duration==duration;
    }

    // Called only for the local user's own opt-in. Never pass a remote request
    // through as selection, even if the local player happens to be on that ID.
    synchronized boolean select(String key){
        try{
            Snapshot s=sample();
            if(s==null||!s.ready()||!s.key.equals(key)){selected=null;return false;}
            if(!matches(s))lastSeek=-1;
            selected=s.key;duration=s.duration;
            return true;
        }catch(RuntimeException ex){selected=null;return false;}
    }
    // No queue, title, token, account data or URL. Before selection this return
    // value is a local preview only. CarWire filters it before publishing.
    synchronized String status(){
        try{
            Snapshot s=sample();
            if(s==null)return "";
            if(selected!=null&&(!matches(s)||s.ended))selected=null;
            if(!s.playing&&!s.paused&&!s.ended&&s.state.getState()!=PlaybackState.STATE_BUFFERING&&
                s.state.getState()!=PlaybackState.STATE_CONNECTING)return "";
            return new JSONObject().put("id",s.key).put("duration",s.duration).put("playing",s.playing)
                .put("pos",s.pos).put("buffering",!s.playing&&!s.paused&&!s.ended)
                .put("ended",s.ended).toString();
        }catch(Exception e){return "";}
    }
    synchronized boolean control(String type,String key,long pos){
        if(!controlled||selected==null||!selected.equals(key)||
           (!lease.isEmpty()&&deadline<=SystemClock.elapsedRealtime()))return false;
        try{
            Snapshot s=sample();
            if(!matches(s)||s.ended){selected=null;return false;}
            if(!s.ready())return false;
            // 6.2.81 implements the callbacks but may omit the advertised mask.
            // When present, respect it. Check actual state again on the next poll.
            long actions=s.state.getActions();
            if("play".equals(type)&&s.paused&&(actions==0||(actions&PlaybackState.ACTION_PLAY)!=0)){
                player.getTransportControls().play();return true;
            }
            if("pause".equals(type)&&s.playing&&(actions==0||(actions&PlaybackState.ACTION_PAUSE)!=0)){
                player.getTransportControls().pause();return true;
            }
            if("seek".equals(type)&&pos>=0&&pos<s.duration&&Math.abs(pos-s.pos)>TOLERANCE_MS&&
                    (actions==0||(actions&PlaybackState.ACTION_SEEK_TO)!=0)){
                long now=SystemClock.elapsedRealtime();
                if(lastSeek>=0&&now-lastSeek<TOLERANCE_MS)return false;
                // Its callback truncates milliseconds to whole seconds.
                player.getTransportControls().seekTo(pos);lastSeek=now;return true;
            }
        }catch(RuntimeException e){return false;}
        return false;
    }
    // Revoke immediately. Leaving a room never pauses the user's own music.
    synchronized void close(){
        generation++;lease=requested="";deadline=requestTime=attempt=0;
        selected=null;controlled=false;shared=false;player=null;
        final MediaBrowser old=browser;browser=null;
        if(old!=null)host.runOnUiThread(()->{
            try{old.disconnect();}catch(RuntimeException ignored){}
        });
    }
}
