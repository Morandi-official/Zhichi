package cn.twoplay.arcade;

import android.app.Activity;
import android.app.Application;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.Window;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.webkit.WebView;
import android.widget.FrameLayout;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.HashSet;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * A local co-viewing session. The original signed app's WebView remains the
 * sole network endpoint. No intents or component names come from the wire.
 */
@SuppressWarnings("deprecation")
final class BtSession implements Application.ActivityLifecycleCallbacks {
    private static final String BT = "com.chinasoul.bt.";
    private final MainActivity home;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final HashSet<Activity> screens = new HashSet<>();
    // Paused can still mean visible behind an Android volume warning.
    // Unlike screens, this set excludes activities on the back stack.
    private final HashSet<Activity> started = new HashSet<>();
    private final BtBrowse browse;
    private final BtPlayer.Volume volume = new BtPlayer.Volume();
    private int mediaLevel = 100;
    private int streamFps, outstanding, bridgeRev;
    private boolean needKey, panelRequested;
    void resumePanel() {
        if (active() && panelRequested && !host && !privateVisit && home.atHome()) rate(home);
    }
    void pausePanel() {
        if (fastWindow==home) rate(null);
    }
    private Activity fastWindow;
    private float previousRate;

    // Only modes at the current physical size. Android retains the final say
    // on battery, panel and thermal limits. Never change the system setting.
    static int refreshLimit(Activity a) {
        try {
            android.os.PowerManager pm=a.getSystemService(android.os.PowerManager.class);
            if (pm==null || pm.isPowerSaveMode()) return 60;
            android.view.Display d=a.getWindowManager().getDefaultDisplay();
            android.view.Display.Mode active=d.getMode();
            float top=active.getRefreshRate();
            for (android.view.Display.Mode m:d.getSupportedModes()) {
                if (m.getPhysicalWidth()==active.getPhysicalWidth() &&
                        m.getPhysicalHeight()==active.getPhysicalHeight())
                    top=Math.max(top,m.getRefreshRate());
            }
            return top>=119?120:top>=89?90:60;
        } catch (RuntimeException e) { return 60; }
    }

    private void rate(Activity target) {
        if (fastWindow==target) return;
        try {
            if (fastWindow!=null) {
                Window w=fastWindow.getWindow();
                android.view.WindowManager.LayoutParams p=w.getAttributes();
                p.preferredRefreshRate=previousRate;
                w.setAttributes(p);
            }
        } catch (RuntimeException ignored) {}
        fastWindow=null;
        if (target==null) return;
        try {
            int hz=refreshLimit(target);
            if (hz<=60) return;
            Window w=target.getWindow();
            android.view.WindowManager.LayoutParams p=w.getAttributes();
            previousRate=p.preferredRefreshRate;
            if (previousRate>=hz) return;
            p.preferredRefreshRate=hz;
            w.setAttributes(p);
            fastWindow=target;
        } catch (RuntimeException ignored) {}
    }

    private void stopVideo() {
        bridgeRev++;outstanding=0;needKey=panelRequested=false;streamFps=0;
        binary=false;browse.binary(false);home.clearBrowse();
        rate(null);browse.stream(0);
    }

    // Only a small number of compressed access units may wait for the
    // WebView. If a reference is lost, restart from an independent frame.
    private boolean binary;
    private void videoFrame(String data,byte[] raw,boolean key,int width,int height,int hz,int age) {
        if (!sharing() || streamFps==0 || !LocalSite.isStart(web.getUrl())) return;
        if ((raw==null?data.length()>368640:raw.length>270*1024) || outstanding>=3 || age>160) {
            if (!needKey || key) {
                needKey=true;browse.keyFrame();event("lag","true");
            }
            return;
        }
        if (needKey && !key) return;
        needKey=false;
        long stamp=System.currentTimeMillis();
        // No URL or credentials enter the media packet. A one-use handle
        // is only issued to this WebView for this live room and Activity.
        String kind="avc";
        if(raw!=null){
            String token=null;
            if(binary)try{token=home.offerBrowse(web,sid,raw);}catch(RuntimeException unavailable){}
            if(token!=null && token.matches("[a-f0-9]{32}")){
                data=token;
                kind="avcBytes";
            }else{
                // A full/disabled bridge is not a reason to lose a reference.
                // Keep queued frames in order. Future conversions run on BT-AVC.
                binary=false;browse.binary(false);
                data=android.util.Base64.encodeToString(raw,android.util.Base64.NO_WRAP);
            }
        }
        int rev=bridgeRev;
        outstanding++;
        String arg="['"+data+"',"+key+","+width+","+height+","+hz+","+age+","+stamp+"]";
        web.evaluateJavascript("window.duoBT&&window.duoBT("+JSONObject.quote(sid)+",'"+kind+"',"+arg+")",
            result->{if (bridgeRev==rev && outstanding>0) outstanding--;});
    }
    private VolumeWindow keys;
    interface MediaGain {
        boolean handles(Activity a);
        boolean apply(Activity a,int percent);
        int audioSession();
        void restore(Activity a);
    }
    private MediaGain moduleGain;
    private final BtLoudness lift=new BtLoudness();
    private final XtPlayer.Volume xtVolume = new XtPlayer.Volume();
    // Published on the UI thread. The WebView bridge only reads this immutable
    // snapshot, never an Activity, an audio session ID or an AudioManager.
    private volatile String levels="";
    private int systemLevel=-1;
    private long nextSystemRead;
    String audioLevels(){return levels;}
    private boolean pairedVideo(){
        return active()&&!xt&&!privateVisit&&!covered&&inPlayer&&front!=null&&home.separateAudio();
    }
    private void clearLevels(){levels="";systemLevel=-1;nextSystemRead=0;}
    private void publishLevels(){
        if(!pairedVideo()){clearLevels();return;}
        long now=SystemClock.elapsedRealtime();
        if(now>=nextSystemRead){
            nextSystemRead=now+1500;
            systemLevel=-1;
            try{
                AudioManager a=front.getSystemService(AudioManager.class);
                if(a!=null&&!a.isVolumeFixed()){
                    int max=a.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                    int current=a.getStreamVolume(AudioManager.STREAM_MUSIC);
                    if(max>0&&current>=0&&current<=max)systemLevel=Math.round(100f*current/max);
                }
            }catch(RuntimeException unavailable){}
        }
        int source=moduleGain!=null&&moduleGain.handles(front)?moduleGain.audioSession():volume.audioSession();
        int status=mediaLevel>80&&source<=0?-1:lift.status();
        levels=mediaLevel+","+systemLevel+","+status;
    }
    // Only a fresh hardware key-down at the app ceiling can reach this path.
    // Let Android handle the media step, safe-listening limits and system UI.
    // Never try the default stream (which can be the ongoing conversation).
    boolean raiseVideo(KeyEvent key){
        if(key.getKeyCode()!=KeyEvent.KEYCODE_VOLUME_UP||mediaLevel!=100||
                !active()||privateVisit||!inPlayer||front==null||!home.separateAudio())return false;
        if(key.getAction()!=KeyEvent.ACTION_DOWN||key.getRepeatCount()!=0||
                covered||!visible()||front.isDestroyed())return true;
        try{
            AudioManager a=front.getSystemService(AudioManager.class);
            if(a!=null&&!a.isVolumeFixed()){
                a.adjustStreamVolume(AudioManager.STREAM_MUSIC,AudioManager.ADJUST_RAISE,AudioManager.FLAG_SHOW_UI);
                nextSystemRead=0;
            }
        }catch(RuntimeException restricted){}
        return true;
    }
    private boolean mixVolume() {
        if(moduleGain!=null&&moduleGain.handles(front)){
            boolean applied=moduleGain.apply(front,mediaLevel);
            lift.set(applied?moduleGain.audioSession():0,mediaLevel);
            return applied;
        }
        boolean applied=xt?xtVolume.apply(front,mediaLevel):volume.apply(front,mediaLevel);
        int session=xt?xtVolume.audioSession():volume.audioSession();
        lift.set(applied?session:0,mediaLevel);
        return applied;
    }

    void setMediaLevel(int percent) {
        if (percent < 0 || percent > 100) return;
        mediaLevel = percent;
        if (home.separateAudio() && front!=null && (inPlayer || moduleGain!=null&&moduleGain.handles(front))) {
            mixVolume();
            publishLevels();
        }
    }

    // Independent from the network sampler. BT can create or replace
    // its player asynchronously, including when the screen is private.
    private final Runnable applyVolume = new Runnable() {
        @Override public void run() {
            if (active() && inPlayer && front != null && home.separateAudio()) {
                boolean applied = mixVolume();
                publishLevels();
                // SurfaceView playback need not schedule a view redraw.
                handler.postDelayed(this, !applied ? 24 : mediaLevel==0 ? 40 : 160);
            }
        }
    };

    void updateAudioMode() {
        refreshKeys();
        handler.removeCallbacks(applyVolume);
        if (!pairedVideo()) clearLevels();
        if (front==null || !inPlayer || !home.separateAudio()) lift.clear();
        if (front==null) return;
        if (!inPlayer) {
            if(moduleGain!=null&&moduleGain.handles(front)){
                if(home.separateAudio())moduleGain.apply(front,mediaLevel);
                else moduleGain.restore(front);
            }
            return;
        }
        if (home.separateAudio()) applyVolume.run();
        else if (moduleGain!=null&&moduleGain.handles(front)) moduleGain.restore(front);
        else if (xt) xtVolume.restore(front);
        else volume.restore(front);
    }
    void refreshKeys() {
        if (keys != null) { keys.close(); keys = null; }
        if (front != null && active() && home.separateAudio())
            keys = VolumeWindow.install(home, front);
    }
    private WebView web;
    private Activity front;
    private Glass glass;
    private boolean xt, hg, host, privateVisit, covered, inPlayer, reported, preview;
    private boolean hgPrepared, hgFirst, hgLaunching;
    private long hgMissingSince=-1, noteMissingSince=-1;
    // Native guest starts are asynchronous. An older Intent can arrive after
    // the owner changed episodes, left playback, or reopened this module.
    private static final String LAUNCH="cn.twoplay.arcade.cinema.launch";
    private long guestTicket=System.nanoTime();
    private boolean guestLaunching;
    private final Runnable initialTimeout=()->{
        if(active() && front==null && screens.isEmpty())failed();
    };
    private int hgLaunchToken;
    private Runnable hgStart, hgMonitor;
    private long openedAt;
    private boolean trackPlayer;
    private boolean xtOpened;
    private String opening;
    private Object pendingOpen;
    private String sid;
    private int tick;
    private Runnable unlisten;
    private long lastPoll;
    private final BtPlayback playback = new BtPlayback();
    private final Runnable changed=new Runnable(){
        @Override public void run(){
            // Coalesce the callbacks generated by a single Media3 transaction.
            // Never seek from inside the player's listener iteration.
            handler.removeCallbacks(samplePlayer);
            handler.postDelayed(samplePlayer,Math.max(0,40-(SystemClock.uptimeMillis()-lastPoll)));
        }
    };
    private void clearListener(){
        playback.clear();
        Runnable unsubscribe=unlisten;unlisten=null;
        if(unsubscribe!=null)unsubscribe.run();
        handler.removeCallbacks(samplePlayer);
    }
    private String hitboxes = "[]";

    BtSession(MainActivity main) {
        home=main;
        moduleGain=new HgPlayer();
        hgStart=this::prepareHg;
        hgMonitor=this::checkHg;
        browse=new BtBrowse(new BtBrowse.Sink(){
            @Override public void video(String base64,byte[] raw,boolean key,int w,int h,int fps,int ageMs){
                videoFrame(base64,raw,key,w,h,fps,ageMs);
            }
            @Override public void fallback(){
                if(active() && host && streamFps!=0) {
                    streamFps=0;rate(null);event("fallback","true");
                }
            }
            @Override public void frame(String jpeg) {
                if (sharing() && jpeg.length() <= 394000)
                    event("jpeg",JSONObject.quote(jpeg));
            }
            @Override public void stall(boolean on) {
                if (sharing()) event("stall",Boolean.toString(on));
            }
            @Override public void privacy(boolean blocked) {
                if (sharing()) event("shield",Boolean.toString(blocked));
            }
        });
    }

    private boolean sharing() {
        return active() && host && !covered && !privateVisit && front!=null && !inPlayer;
    }
    // Both seats must visit BT privately first. Its own first-run notice
    // lives on NativeMainActivity, which the guest player would not visit.
    // Only the original BT UI handles the user's choice.
    boolean setupDone() {
        try {
            return home.getSharedPreferences("app_prefs", Activity.MODE_PRIVATE)
                    .getBoolean("startup_agreement_accepted_v1", false);
        } catch (RuntimeException badPreferences) { return false; }
    }
    boolean xtReady() {
        try {
            return home.getSharedPreferences("xhs_prefs", Activity.MODE_PRIVATE)
                    .getBoolean("startup_agreement_accepted", false);
        } catch (RuntimeException badPreferences) { return false; }
    }
    // The arcade-only build has no embedded TV runtimes.
    private boolean warmGuest(){
        try {
            Class.forName("cn.twoplay.arcade.XtRuntime").getDeclaredMethod("warm").invoke(null);
            return true;
        } catch(Exception | LinkageError unavailable) { return false; }
    }
    boolean hgReady(){
        if(android.os.Build.VERSION.SDK_INT<30)return false;
        try{
            return home.getPackageManager().resolveActivity(
                    new Intent().setClassName(home,HgPlayer.ACTIVITY),0)!=null;
        }catch(RuntimeException unsupported){return false;}
    }
    private boolean agreed() { return hg ? hgReady() : xt ? xtReady() : setupDone(); }
    boolean active() { return web!=null; }
    boolean visible() {
        return active() && front!=null && !front.isFinishing() && front.hasWindowFocus();
    }
    private void event(String what,String data) {
        if (web!=null && LocalSite.isStart(web.getUrl())) {
            web.evaluateJavascript("window.duoBT&&window.duoBT("+JSONObject.quote(sid)+","
                +JSONObject.quote(what)+","+data+")",null);
        }
    }
    private void failed() {
        event("fail","null");
        close();
    }
    private boolean isBt(Activity a) {
        return a!=null && (hg ? HgPlayer.activity(a) : xt ? XtPlayer.activity(a) : a.getClass().getName().startsWith(BT)) && a.getPackageName().equals(home.getPackageName());
    }

    // Loading the nested DEX, verifying the signed archive and setting up
    // its resource provider can be expensive. Never do it on a call frame.
    private long hgGeneration;
    private void prepareHg(){
        if(!hgReady()){failed();return;}
        long generation=++hgGeneration;
        new Thread(()->{
            boolean loaded;
            try{HgFactory.prepare(home.getApplication());loaded=true;}
            catch(Exception | LinkageError error){loaded=false;}
            final boolean success=loaded;
            handler.post(()->{
                if(!active()||!hg||generation!=hgGeneration)return;
                if(!success){failed();return;}
                hgPrepared=true;
                if(host||privateVisit)launchHg();
            });
        },"drama-loader").start();
    }
    private void launchHg(){
        if(hgLaunching)return;
        if(!home.visibleApp(web)||home.isFinishing()||home.isDestroyed()){hgLaunchFailed();return;}
        hgLaunching=true;
        int token=++hgLaunchToken;
        try{
            home.startActivity(new Intent().setClassName(home,HgPlayer.ACTIVITY));
            handler.postDelayed(()->{
                if(!active()||!hg||!hgLaunching||hgLaunchToken!=token)return;
                hgLaunching=false;
                if(front==null&&screens.isEmpty()&&(host||privateVisit||opening!=null))hgLaunchFailed();
            },10000);
        }catch(RuntimeException | LinkageError error){hgLaunchFailed();}
    }
    private void hgLaunchFailed(){
        hgLaunching=false;
        if(host||privateVisit){failed();return;}
        // A guest can still receive the shared window and stay on the call.
        // A failed episode is not a failed cinema invitation.
        pendingOpen=null;opening=null;xtOpened=false;
        event("unavailable","null");
    }
    // Hongguo has a single Activity for browsing, loading and playback.
    // Re-use it across episode changes instead of replacing the window.
    private void checkHg(){
        handler.removeCallbacks(hgMonitor);
        if(!hg||!active()||front==null||front.isFinishing()||front.isDestroyed())return;
        // A focus transition (a system sheet, rotate, or a newly attached
        // decoder surface) is not a navigation back to the catalogue.
        if(!front.hasWindowFocus()){
            hgMissingSince=-1;
            handler.postDelayed(hgMonitor,100);
            return;
        }
        if(pendingOpen instanceof HgPlayer.Request){
            HgPlayer.Request request=(HgPlayer.Request)pendingOpen;
            try{
                if(request.open(front))pendingOpen=null;
                else if(SystemClock.elapsedRealtime()-openedAt>12000L)throw new IllegalStateException();
            }catch(Exception | LinkageError error){
                pendingOpen=null;opening=null;
                event("unavailable","null");front.finish();return;
            }
        }
        boolean video=HgPlayer.player(front);
        if(!video && (inPlayer || (!host&&xtOpened&&opening!=null))){
            // duoId can be absent for a few frames while changing episodes
            // or recovering playback. Do not publish a spurious 'browse'
            // packet, which would finish the guest Activity and lose sync.
            long now=SystemClock.elapsedRealtime();
            if(hgMissingSince<0)hgMissingSince=now;
            long settle=HgPlayer.publicPage(front)?280L:1600L;
            if(now-hgMissingSince<settle){
                handler.postDelayed(hgMonitor,70);
                return;
            }
        }
        hgMissingSince=-1;
        if(hgFirst||video!=inPlayer){
            hgFirst=false;
            clearListener();browse.stop();
            if(video)stopVideo();
            inPlayer=video;
            reported=preview=false;tick=0;
            updateAudioMode();
            syncSource();
        }
        // Going back inside the guest module should return to the shared
        // screen instead of leaving an independent guest catalogue visible.
        if(!host&&!privateVisit&&opening!=null){
            if(xtOpened&&!video){front.finish();return;}
            if(!xtOpened&&SystemClock.elapsedRealtime()-openedAt>20000L){
                opening=null;event("unavailable","null");front.finish();return;
            }
        }
        handler.postDelayed(hgMonitor,video?90:70);
    }

    void begin(WebView owner,String id,String role) {
        if (web!=null || !id.matches("[a-f0-9]{32}")) return;
        xt = role.startsWith("xt:");
        hg = role.startsWith("hg:");
        hgPrepared=xtOpened=hgLaunching=false;
        hgMissingSince=noteMissingSince=-1;
        cancelGuestLaunch();
        if (xt||hg) role = role.substring(3);
        if (!("host".equals(role)||"guest".equals(role)||"local".equals(role))) return;
        web=owner;sid=id;host="host".equals(role);privateVisit="local".equals(role);
        covered=inPlayer=reported=trackPlayer=false;tick=0;opening=null;openedAt=0;
        // Registration happens after the owner's onStart.
        started.add(home);
        home.getApplication().registerActivityLifecycleCallbacks(this);
        // XT also initializes in the Activity constructor. Catch a missing
        // runtime on this side of startActivity, for both seats.
        if ((!privateVisit && !agreed()) || (xt && !warmGuest())) { failed();return; }
        if(hg){hgStart.run();return;}
        if (host||privateVisit) {
            try {
                home.startActivity(new Intent().setClassName(home,(xt ? "com.chinasoul.xt." : BT)+"NativeMainActivity"));
                handler.postDelayed(initialTimeout,10000);
            } catch(RuntimeException | LinkageError e) { failed();return; }
        }
    }

    private void cancelGuestLaunch(){
        guestLaunching=false;
        guestTicket++;
    }
    private void launchGuest(Intent intent){
        long token=++guestTicket;
        guestLaunching=true;
        try {
            home.startActivity(intent.putExtra(LAUNCH,token));
            for(Activity a:new ArrayList<>(screens))if(!a.isFinishing()&&!a.isDestroyed())a.finish();
            handler.postDelayed(()->{
                if(!guestLaunching||guestTicket!=token||!active())return;
                cancelGuestLaunch();
                if(pendingOpen==null && opening!=null){
                    opening=null;
                    event("unavailable","null");
                }
            },10000);
        } catch(RuntimeException | LinkageError unavailable) {
            cancelGuestLaunch();
            event("unavailable","null");opening=null;
        }
    }

    // Runs on the UI thread. All playhead input is bounded before reaching the
    // separate adapter. A room cannot choose an activity name or open the
    // other app. Late lookups must still match the current pending request.
    private boolean resolve(JSONObject data,java.util.function.Consumer<Intent> ready) {
        return xt ? XtPlayer.resolve(home,data,ready) : BtPlayer.resolve(home,data,ready);
    }
    private JSONObject sample() {
        return hg ? HgPlayer.sample(front) : xt ? XtPlayer.sample(front) : BtPlayer.sample(front);
    }
    void command(String id,String op,String value) {
        if (!active() || !sid.equals(id)) return;
        try {
            switch(op) {
            case "end": close();break;
            case "rects":
                hitboxes=value;
                if(glass!=null)glass.update(value);
                break;
            case "playerStats":
                trackPlayer="1".equals(value) && !privateVisit && !covered && !xt && !hg && inPlayer && front!=null;
                playback.clear();
                break;
            case "binary":
                if(!host || privateVisit)break;
                binary="1".equals(value) && !covered && !inPlayer && streamFps>0;
                browse.binary(binary);
                if(!binary)home.clearBrowse();
                break;
            case "bandwidth":
                if (sharing() && streamFps>0) browse.bandwidth(Integer.parseInt(value));
                break;
            case "pressure": browse.pressure("1".equals(value));break;
            case "detail":
                if (!"1".equals(value)) stopVideo();
                browse.detail("1".equals(value));break;
            case "stream":
                if (!host || privateVisit) break;
                int hz=Integer.parseInt(value);
                if (hz==0) {stopVideo();break;}
                if (covered || inPlayer || (hz!=24 && hz!=30 && hz!=45 && hz!=60 && hz!=90 && hz!=120))break;
                streamFps=hz;
                rate(front);
                browse.stream(hz);
                break;
            case "keyFrame":
                if (sharing() && streamFps!=0) browse.keyFrame();
                break;
            case "panel":
                if (!host && !privateVisit) {
                    panelRequested="1".equals(value);
                    if (panelRequested) resumePanel(); else pausePanel();
                }
                break;
            case "shield":
                if(!host)break;
                covered="1".equals(value);
                if(covered){clearLevels();stopVideo();browse.stop();clearListener();}
                else if(sharing())browse.bind(front);
                else if(inPlayer&&front!=null)changed.run();
                break;
            case "back":
                if ((host||privateVisit) && visible())front.onBackPressed();
                break;
            case "share":
                // The local owner invited the peer, who has now accepted.
                // Attach only now so the preceding private session is never sampled.
                if (!privateVisit)break;
                host=true;
                beginSharing(10);
                break;
            case "open":
                if(host||privateVisit)return;
                JSONObject args=new JSONObject(value);
                String target=args.optString("id");
                long now=SystemClock.elapsedRealtime();
                // A matching ready frame confirms the previous navigation.
                // Keep the original guard on cold opens and repeated retries.
                int guard=(xt||hg) && xtOpened && !target.equals(opening) ? 300 : 1200;
                if(hg&&hgLaunching&&front==null&&pendingOpen instanceof HgPlayer.Request){
                    // Coalesce a newer episode into the launch already in flight.
                    HgPlayer.Request latest=HgPlayer.Request.read(args);
                    if(latest!=null){
                        if(!target.equals(opening))openedAt=now;
                        pendingOpen=latest;opening=target;
                    }
                    return;
                }
                if((hg&&(!hgPrepared||front==null&&!screens.isEmpty())) || (!visible()&&!home.visibleApp(web)) || (opening!=null && now-openedAt<guard)){
                    event("defer",JSONObject.quote(target));return;
                }
                opening=target;openedAt=now;xtOpened=false;
                if(hg){
                    HgPlayer.Request episode=HgPlayer.Request.read(args);
                    if(episode==null){opening=null;event("unavailable","null");return;}
                    pendingOpen=episode;
                    if(front!=null)checkHg();
                    else if(screens.isEmpty())launchHg();
                    return;
                }
                Object request=new Object();
                pendingOpen=request;
                if(!resolve(args,intent->{
                    // Disk lookup may finish after a room or surface change.
                    if(request!=pendingOpen)return;
                    pendingOpen=null;
                    if(!active()||!sid.equals(id)||host||privateVisit||!agreed()||
                            home.isFinishing()||home.isDestroyed()) {
                        opening=null;return;
                    }
                    if(!visible()&&!home.visibleApp(web)){
                        opening=null;event("defer",JSONObject.quote(target));return;
                    }
                    launchGuest(intent);
                })) {
                    pendingOpen=null;event("unavailable","null");opening=null;
                }
                break;
            case "adjust":
                if(host||privateVisit||!inPlayer||front==null)return;
                JSONObject adjustment=new JSONObject(value);
                JSONObject here=sample();
                if(here==null || !here.getString("id").equals(adjustment.getString("id")))return;
                long pos=adjustment.getLong("ms");
                double speed=adjustment.getDouble("speed");
                if(pos>=-1 && pos<=2678400000L && speed>=0.125 && speed<=5) {
                    boolean play=adjustment.getBoolean("play");
                    if(hg)HgPlayer.adjust(front,pos,play,speed);
                    else if(xt)XtPlayer.adjust(front,pos,play,speed);
                    else BtPlayer.adjust(front,pos,play,speed);
                }
                break;
            case "browse":
                if(host||privateVisit)return;
                pendingOpen=null;opening=null;cancelGuestLaunch();
                if(hg){hgMissingSince=-1;xtOpened=false;}
                for(Activity a:new ArrayList<>(screens))if(!a.isFinishing()&&!a.isDestroyed())a.finish();
                break;
            }
        }catch(Exception | LinkageError ignored) {
            if("open".equals(op))event("unavailable","null");
        }
    }

    // Acceptance can land between two local activities. Keep capture
    // off until a resumed, focused screen exists; never reuse a stale view.
    private void beginSharing(int retries) {
        if (!active() || !host || !privateVisit) return;
        if (!visible() && retries>0 && !screens.isEmpty()) {
            handler.postDelayed(()->beginSharing(retries-1),80);
            return;
        }
        if (!visible() || !agreed()) { failed();return; }
        privateVisit=false;
        syncSource();
    }

    private final Runnable samplePlayer=new Runnable(){
        @Override public void run(){
            if(!active())return;
            if(!privateVisit && inPlayer && front!=null && !covered){
                try{
                    lastPoll=SystemClock.uptimeMillis();
                    if(unlisten!=null && !(xt ? XtPlayer.observing(front,unlisten) : BtPlayer.observing(front,unlisten)))
                        clearListener();
                    if(!hg&&unlisten==null)unlisten=xt ? XtPlayer.observe(front,changed) : BtPlayer.observe(front,changed);
                    JSONObject state=sample();
                    if(hg&&!host&&state!=null&&!state.optString("id").equals(opening))state=null;
                    if(state==null && trackPlayer)playback.clear();
                    if(state!=null) {
                        if((xt||hg) && !host && opening!=null && opening.equals(state.optString("id")) && state.optBoolean("ready"))
                            xtOpened=true;
                        state.put("stamp",System.currentTimeMillis());
                        // Keep diagnostics entirely separate from synchronized
                        // playback state. Private visits never enter this loop.
                        String stats=trackPlayer && !xt
                            ? playback.read(front,lastPoll,state.optBoolean("running") && state.optBoolean("ready"))
                            : null;
                        event("sample",stats==null?state.toString():state.toString()+","+stats);
                        reported=true;
                    }else if(!reported){
                        if(!hg && !preview && host && tick<12){
                            JSONObject hint=xt ? XtPlayer.preview(front) : BtPlayer.preview(front);
                            if(hint!=null){
                                hint.put("stamp",System.currentTimeMillis());
                                event("sample",hint.toString());preview=true;
                            }
                        }
                        if(tick++==90)event("unavailable","null");
                    }
                }catch(Exception | LinkageError ignored){}
            }
            if(inPlayer&&front!=null&&!privateVisit&&!covered)
                handler.postDelayed(this,115);
        }
    };

    // XT first inflates a note page and attaches its video asynchronously.
    // Re-check only while that detail is visible, also in private mode so
    // that a call can mix a newly attached player. Never sample it privately.
    private final Runnable noteMode = new Runnable() {
        @Override public void run() {
            if(!active() || !xt || !XtPlayer.detail(front) || front.isDestroyed() || front.isFinishing())return;
            boolean video=XtPlayer.player(front);
            // XT replaces the Media3 instance inside the same note. A brief
            // null slot is not navigation back to the shared catalogue.
            if(!video && inPlayer){
                long now=SystemClock.elapsedRealtime();
                if(noteMissingSince<0)noteMissingSince=now;
                if(now-noteMissingSince<700){
                    handler.postDelayed(this,80);return;
                }
            }
            noteMissingSince=-1;
            if(video!=inPlayer){
                clearListener();
                browse.stop();
                if(video)stopVideo();
                inPlayer=video;
                reported=preview=false;tick=0;
                updateAudioMode();
                syncSource();
            } else if(!video && !host && !privateVisit && !reported &&
                    (++tick>=126 || tick>=24 && tick%8==0 && XtPlayer.noteComplete(front))){
                reported=true;event("unavailable","null");
            }
            handler.postDelayed(this,video?160:80);
        }
    };

    private void detach() {
        if(web!=null && web.getParent() instanceof ViewGroup)
            ((ViewGroup)web.getParent()).removeView(web);
        if(glass!=null && glass.getParent() instanceof ViewGroup)
            ((ViewGroup)glass.getParent()).removeView(glass);
        glass=null;
    }
    private void restore(){
        if(web==null)return;
        if(glass!=null || web.getParent()==null){
            detach();home.restoreWeb(web);
        }
    }
    void close(){
        clearLevels();lift.clear();
        if(web==null)return;
        // A remote end can arrive after the last onStop but before the
        // delayed lostForeground callback. Closing cancels that callback.
        // Apply its privacy cutoff only when every app window has stopped.
        boolean stopped=started.isEmpty() && !home.atHome();
        pendingOpen=null;cancelGuestLaunch();
        clearListener();
        handler.removeCallbacksAndMessages(null);
        home.getApplication().unregisterActivityLifecycleCallbacks(this);
        stopVideo();browse.stop();
        browse.detail(false);
        restore();
        web=null;front=null;sid=null;hitboxes="[]";
        refreshKeys();
        for(Activity a:new ArrayList<>(screens))if(!a.isFinishing()&&!a.isDestroyed())a.finish();
        screens.clear();started.clear();
        if(stopped)home.cinemaBackground();
    }
    void dispose(){close();browse.dispose();}

    private final Runnable lostForeground=new Runnable(){ @Override public void run(){
        if(!active() || front!=null || home.atHome() || !started.isEmpty())return;
        // A full-screen system UI can even stop the private player. Keep
        // its activity stack, but still suspend WebView and end any call.
        if (privateVisit && !screens.isEmpty()) {
            home.cinemaBackground();
            return;
        }
        event("background","null");
        close();
    }};
    private void markStarted(Activity a){
        started.add(a);
        handler.removeCallbacks(lostForeground);
    }
    private void markStopped(Activity a){
        if(started.remove(a) && started.isEmpty() && active()){
            handler.removeCallbacks(lostForeground);
            handler.postDelayed(lostForeground,1100);
        }
    }
    @Override public void onActivityCreated(Activity a,Bundle b){
        if(active() && isBt(a))screens.add(a);
    }
    @Override public void onActivityStarted(Activity a){
        if(active() && (a==home||isBt(a)))markStarted(a);
    }
    private void syncSource() {
        if (privateVisit || front==null)return;
        if (xt && !host && inPlayer) XtPlayer.fitGuestNote(front);
        // A guest note is a pending video while XT resolves it locally.
        // Do not close that page on the host's next loading heartbeat.
        if(host || inPlayer || (!xt&&!hg))event("mode",JSONObject.quote(inPlayer?"player":"browse"));
        if(sharing()){if(streamFps>0)rate(front);browse.bind(front);}
        if(inPlayer&&!covered)changed.run();
    }
    @Override public void onActivityResumed(Activity a){
        if(!active() || (a!=home && !isBt(a)))return;
        markStarted(a);
        if(a!=home){
            if(a.isFinishing()||a.isDestroyed())return;
            if(!hg){
                if(!host&&!privateVisit){
                    long token;
                    try { token=a.getIntent()==null?0:a.getIntent().getLongExtra(LAUNCH,0L); }
                    catch(RuntimeException | LinkageError invalid){a.finish();return;}
                    if(opening==null || (token!=0 && token!=guestTicket)){
                        a.finish();return;
                    }
                }
                guestLaunching=false;
                // The first window succeeded. Never let its 10s watchdog
                // tear down the call during a later window replacement.
                handler.removeCallbacks(initialTimeout);
            }
        }
        clearLevels();
        handler.removeCallbacks(applyVolume);
        if(a==home){
            lift.clear();
            front=null;inPlayer=false;browse.stop();refreshKeys();
            event("surface","false");restore();
            if(host||privateVisit){event("returned","null");close();}
            else if(opening!=null && (hg || (!guestLaunching && pendingOpen==null))){
                cancelGuestLaunch();pendingOpen=null;opening=null;event("returned","null");
            }
            return;
        }
        screens.add(a);front=a;
        boolean sameNote=xt && inPlayer && glass!=null &&
                glass.getParent()==a.getWindow().getDecorView() && XtPlayer.detail(a);
        noteMissingSince=-1;
        if(hg){
            hgLaunching=false;hgMissingSince=-1;
            // A late guest launch after the host returned to browsing must
            // not cover the live screen with an unrelated local catalogue.
            if(!host&&!privateVisit&&opening==null){front=null;a.finish();return;}
        }else inPlayer=xt ? sameNote || XtPlayer.player(a) : BtPlayer.player(a);
        reported=preview=false;tick=0;
        if(!hg&&!host&&!privateVisit&&!inPlayer&&!(xt&&XtPlayer.detail(a))){a.finish();return;}
        try {
            ViewGroup decor=(ViewGroup)a.getWindow().getDecorView();
            // Keep the existing WebView attached on same-window resumes.
            if(glass==null || glass.getParent()!=decor || web.getParent()!=glass){
                detach();
                glass=new Glass(a);glass.update(hitboxes);
                web.setBackgroundColor(Color.TRANSPARENT);
                glass.addView(web,new FrameLayout.LayoutParams(-1,-1));
                decor.addView(glass,new FrameLayout.LayoutParams(-1,-1));
            }
            web.onResume();
            home.cinemaForeground();
            a.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            updateAudioMode();
            home.resumeCallAudio();
            event("surface","true");
            if(hg){
                // The module sets foreground *after* super.onResume. Wait
                // until that stack has returned before inspecting its screen.
                hgFirst=true;
                handler.removeCallbacks(hgMonitor);
                handler.postDelayed(hgMonitor,0);
                return;
            }
            syncSource();
            handler.removeCallbacks(noteMode);
            if(xt && XtPlayer.detail(a)) handler.postDelayed(noteMode,60);
        }catch(RuntimeException | LinkageError e){failed();}
    }
    @Override public void onActivityPaused(Activity a){
        if(front==a){
            clearLevels();lift.clear();
            if (fastWindow==a) rate(null);
            front=null;
            if(hg)handler.removeCallbacks(hgMonitor);
            handler.removeCallbacks(noteMode);
            handler.removeCallbacks(applyVolume);
            refreshKeys();
            clearListener();browse.stop();
        }
    }
    @Override public void onActivityStopped(Activity a){markStopped(a);}
    @Override public void onActivitySaveInstanceState(Activity a,Bundle b){}
    @Override public void onActivityDestroyed(Activity a){screens.remove(a);markStopped(a);}

    // Window.Callback receives physical keys before the BT activity, even
    // when the WebView has no focus. Do not move keyboard focus off BT.
    private static final class VolumeWindow implements InvocationHandler {
        final MainActivity home;
        final Activity screen;
        final Window window;
        final Window.Callback delegate;
        final Window.Callback wrapper;
        private Field manager, gesture;
        private int volumeAction, dragged;
        private boolean tracking, attached;
        private float startY;

        static VolumeWindow install(MainActivity home, Activity screen) {
            try {
                return new VolumeWindow(home, screen);
            } catch (RuntimeException | LinkageError unsupported) {
                // Preserve the system key path on nonstandard OEM windows.
                return null;
            }
        }

        private VolumeWindow(MainActivity owner, Activity target) {
            home=owner;screen=target;
            window=target.getWindow();
            delegate=window.getCallback();
            if (delegate==null) throw new IllegalStateException();
            wrapper=(Window.Callback) Proxy.newProxyInstance(getClass().getClassLoader(),
                    new Class<?>[]{Window.Callback.class},this);
            if (BtPlayer.player(screen)) {
                // These nullable BT fields are dedicated to the native
                // volume swipe. Its recognizer preserves custom mappings.
                boolean live=target.getClass().getName().equals(BT+"LivePlayerActivity");
                try {
                    gesture=target.getClass().getField(live ? "A" : "V1");
                    manager=target.getClass().getField(live ? "z" : "S1");
                    volumeAction=live ? 1 : 2;
                } catch (ReflectiveOperationException ignored) { manager=null; }
            }
            window.setCallback(wrapper);
            attached=true;
        }

        void close() {
            attached=false;
            if (window.getCallback()==wrapper) window.setCallback(delegate);
        }

        @Override public Object invoke(Object proxy, Method method, Object[] args) throws Throwable {
            if (method.getDeclaringClass()==Object.class) {
                switch (method.getName()) {
                    case "equals":return proxy==args[0];
                    case "hashCode":return System.identityHashCode(proxy);
                    case "toString":return "VolumeWindow";
                }
            }
            if (attached) {
                if ("dispatchKeyEvent".equals(method.getName())) {
                    KeyEvent event=(KeyEvent)args[0];
                    return home.mediaKey(event)||delegate.dispatchKeyEvent(event);
                }
                if (manager!=null && "dispatchTouchEvent".equals(method.getName()))
                    return touch((MotionEvent)args[0]);
            }
            try { return method.invoke(delegate,args); }
            catch (InvocationTargetException failure) { throw failure.getCause(); }
        }

        private boolean touch(MotionEvent event) {
            int action=event.getActionMasked();
            if (action==MotionEvent.ACTION_DOWN) {
                tracking=true;startY=event.getY();dragged=0;
                return delegate.dispatchTouchEvent(event);
            }
            if (event.getPointerCount()!=1) tracking=false;
            // While BT classifies this touch, suppress only its direct
            // writes to STREAM_MUSIC (including its cancel/restore path).
            Object audio;
            try {
                audio=manager.get(screen);
                manager.set(screen,null);
            } catch (IllegalAccessException unavailable) {
                return delegate.dispatchTouchEvent(event);
            }
            boolean result;
            try { result=delegate.dispatchTouchEvent(event); }
            finally {
                try { manager.set(screen,audio); } catch (IllegalAccessException ignored) {}
            }
            try {
                if (attached && tracking && action==MotionEvent.ACTION_MOVE &&
                        gesture.getInt(screen)==volumeAction) {
                    int h=Math.max(1,window.getDecorView().getHeight());
                    // As in BT, cap upward changes to 20% per swipe.
                    int ticks=Math.max(-20,Math.min(4,Math.round((startY-event.getY())*20/h)));
                    int delta=Math.max(-20,Math.min(20,ticks-dragged));
                    if (delta!=0) home.mediaStep(5*delta);
                    dragged=ticks;
                }
            } catch (IllegalAccessException ignored) {}
            if (action==MotionEvent.ACTION_CANCEL || action==MotionEvent.ACTION_UP) tracking=false;
            return result;
        }
    }

    // Only the call tile and the controls intercept touches. All remaining
    // events go to the underlying BT activity via normal Android hit testing.
    private final class Glass extends FrameLayout implements ViewTreeObserver.OnPreDrawListener {
        private CinemaRail rail;
        float[][] regions=new float[0][];
        @Override protected void onAttachedToWindow() {
            super.onAttachedToWindow();
            rail=CinemaRail.attach(screen);
            if (inPlayer) getViewTreeObserver().addOnPreDrawListener(this);
        }
        @Override protected void onDetachedFromWindow() {
            if(rail!=null){rail.detach();rail=null;}
            ViewTreeObserver observer=getViewTreeObserver();
            if (observer.isAlive()) observer.removeOnPreDrawListener(this);
            super.onDetachedFromWindow();
        }
        @Override public boolean onPreDraw() {
            // BT can replace a player or lift its startup mute between
            // two samples. Reinstate the user's gain before the next draw.
            if (glass==this && inPlayer && front!=null && home.separateAudio()) mixVolume();
            return true;
        }
        @Override public void onWindowFocusChanged(boolean focused) {
            super.onWindowFocusChanged(focused);
            if (focused && glass==this && front==screen) {
                BtWindow.orient(screen);
                BtWindow.immersive(screen);
                requestApplyInsets();
                if (sharing()) browse.focusReady();
                home.resumeCallAudio();
            }
        }
        @Override protected void onSizeChanged(int w,int h,int oldw,int oldh) {
            super.onSizeChanged(w,h,oldw,oldh);
            if (glass!=this || front!=screen
                    || w<=0 || h<=0 || oldw<=0 || oldh<=0) return;
            // Reuse the attached WebView and player. Its ordinary resize
            // event recomputes the JS dock, camera and normalized hit regions.
            BtWindow.orient(screen);
            BtWindow.immersive(screen);
            requestApplyInsets();
            if (sharing()) {
                bridgeRev++;
                outstanding=0;
                needKey=streamFps>0;
                browse.viewportChanged();
            }
        }
        private final Activity screen;
        Glass(Activity a){
            super(a);
            screen=a;
            setFocusable(false);
            // The TV and lobby own different windows.
            BtWindow.immersive(a);
            // Leave video full bleed. Keep the call controls away from
            // the camera cutout and system gestures, just as in the lobby.
            setOnApplyWindowInsetsListener((v,insets)->{
                if(glass==this)home.fitScreen(v,insets);
                return insets;
            });
        }
        void update(String raw){
            try{
                JSONArray list=new JSONArray(raw);
                float[][] next=new float[Math.min(8,list.length())][4];
                for(int i=0;i<next.length;i++){
                    JSONArray r=list.getJSONArray(i);
                    for(int j=0;j<4;j++)next[i][j]=(float)r.getDouble(j);
                }
                regions=next;
            }catch(Exception ignored){}
        }
        @Override public boolean dispatchTouchEvent(MotionEvent ev) {
            if (sharing()) browse.motion();
            if(ev.getActionMasked()==MotionEvent.ACTION_DOWN){
                boolean hit=false;
                // The bridge reports its own viewport, not the decor bounds.
                // A tablet's cutout, title bar or IME can move that viewport.
                if (web==null || web.getParent()!=this || web.getWidth()<=0 || web.getHeight()<=0)
                    return false;
                float x=(ev.getX()-web.getLeft())/web.getWidth();
                float y=(ev.getY()-web.getTop())/web.getHeight();
                for(float[] b:regions)if(x>=b[0]&&y>=b[1]&&x<=b[2]&&y<=b[3]){hit=true;break;}
                if(!hit)return false;
                home.cinemaInteraction();
            }
            return super.dispatchTouchEvent(ev);
        }
    }
}
