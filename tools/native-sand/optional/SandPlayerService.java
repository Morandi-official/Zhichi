package cn.twoplay.arcade;

import android.app.Service;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.*;
import android.view.MotionEvent;
import android.view.Surface;
import com.unity3d.player.LocalGame;
import java.util.function.Consumer;

import static cn.twoplay.arcade.SandProcess.*;

/** Unity renders to the original buffer queue in the foreground activity.
 * The service has no overlay window, network endpoint or WebView of its own. */
public final class SandPlayerService extends Service implements LocalGame.Host {
    private final Handler main=new Handler(Looper.getMainLooper(),this::command);
    private final Messenger endpoint=new Messenger(main);
    private Messenger client;
    // Both components live on the main thread of :sand only. A restored
    // activity without a matching service request must never start a game.
    private static SandPlayerService waiting;
    private static int sequence;
    private int launch;
    private SandActivity window;
    private LocalPlayer player;
    private Surface surface,pendingRelease;
    private boolean ready,playing,dead,monitor,settled,sceneAborted;
    private boolean appFocus,windowResumed,realFocus,ownDisplayAck,waitingGL;
    private int hz=60,gain=100;
    private long deadline;

    // A stopped :sand process may remain stuck inside the native unload
    // call. Fence cleanup against a new bind, even before its first OPEN.
    private static final Object sessionLock=new Object();
    private static Object currentSession;
    private Object session;
    @Override public IBinder onBind(Intent intent){
        synchronized(sessionLock){currentSession=session=new Object();}
        return endpoint.getBinder();
    }
    private static void guardFailedExit(Object ticket){
        if(ticket==null||!LocalPlayer.privateProcess())return;
        // Never wait for native unload on this thread. Normal teardown still
        // posts endSession; only a stranded pre-game process reaches here.
        HandlerThread cleanup=new HandlerThread("SandFailedExit");
        cleanup.start();
        new Handler(cleanup.getLooper()).postDelayed(()->{
            try{
                synchronized(sessionLock){
                    if(ticket==currentSession&&LocalPlayer.privateProcess())
                        android.os.Process.killProcess(android.os.Process.myPid());
                }
            }finally{cleanup.quitSafely();}
        },6000);
    }
    private void post(int what,int a,int b,Bundle data){
        if(dead||client==null)return;
        Message m=Message.obtain(null,what,a,b);
        if(data!=null)m.setData(data);
        try{client.send(m);}
        catch(RemoteException|RuntimeException gone){dead=true;}
        finally{m.recycle();}
    }
    private void fail(int cause){
        if(dead)return;
        post(FAILED,cause,0,null);
        dead=true;
    }
    void playerClosed(){main.post(()->fail(24));}
    @Override public void note(String text){
        Bundle b=new Bundle();b.putString("text",text);post(NOTE,0,0,b);
    }
    @Override public void haptic(){post(BUZZ,0,0,null);}
    @Override public void menu(int tab,int cleared,int nativeMask){
        if(playing&&settled)post(MENU,tab|(nativeMask<<8),cleared,null);
    }
    @Override public void hud(int level,int percent,int score,int combo,int flags,int fine,
                              int panel,int reward,int until,int clear){
        if(!playing||!settled)return;
        Bundle b=new Bundle();
        b.putInt("combo",combo);
        b.putInt("fine",fine);
        b.putInt("panel",panel);
        b.putInt("reward",reward);
        b.putInt("until",until);
        b.putInt("clear",clear);
        post(HUD,level|(percent<<12)|(flags<<20),score,b);
    }
    @Override public void request(int id,int cost,String title,String text){
        Bundle b=new Bundle();b.putString("title",title);b.putString("text",text);
        post(OFFER,id,cost,b);
    }
    private void open(Messenger observer){
        if(client!=null||observer==null)return;
        client=observer;
        launch=++sequence;
        waiting=this;
        post(WINDOW,launch,0,null);
    }
    static SandPlayerService claim(SandActivity activity,int number){
        SandPlayerService service=waiting;
        if(service==null||service.dead||number==0||service.launch!=number)return null;
        waiting=null;
        service.window=activity;
        service.main.post(service::initialize);
        return service;
    }
    private void initialize(){
        if(dead||window==null)return;
        try{
            if(!SandArchive.beginPlayer(this)){fail(21);return;}
            window.prepareStorage();
            player=new LocalPlayer(window,this);
            deadline=SystemClock.uptimeMillis()+5000;
            main.post(this::waitForPlayer);
        }catch(RuntimeException|LinkageError error){fail(21);}
    }
    private boolean windowPaused;
    void windowResumed(SandActivity activity,boolean resumed){
        if(activity!=window||dead)return;
        windowPaused=!resumed;
        windowResumed=resumed;
        updateWindow();
    }
    void bootFocusChanged(SandActivity activity,boolean focused){
        if(activity!=window||dead)return;
        if(first==null){
            if(ownsBack)post(KEY_FOCUS,focused&&windowResumed?1:0,0,null);
            return;
        }
        realFocus=focused;
        updateWindow();
    }
    private boolean ownsBack;
    private void backTarget(boolean enabled){
        if(ownsBack==enabled||first!=null||window==null)return;
        ownsBack=enabled;
        if(!enabled)post(KEY_FOCUS,0,0,null);
        window.bootFocus(enabled);
    }
    void bootBack(SandActivity activity){
        if(activity==window&&!dead&&(first!=null||ownsBack))post(BOOT_BACK,0,0,null);
    }
    private boolean effectiveFocus(){
        return first==null ? appFocus||windowResumed : windowResumed&&realFocus;
    }
    private void updateWindow(){
        try{
            if(playing)player.windowFocusChanged(effectiveFocus());
            else if(wantsPlay&&(first!=null||settled))play(appFocus);
        }catch(RuntimeException|LinkageError failed){fail(25);}
    }
    private void closeFirst(){
        if(first==null)return;
        first.close();first=null;
        realFocus=ownDisplayAck=firstReady=false;
        window.bootFocus(false);
    }
    void windowClosed(SandActivity activity){
        if(activity==window&&!dead)fail(26);
    }
    private void waitForPlayer(){
        if(dead)return;
        if(player.duoQueueReady()){
            ready=true;post(READY,0,0,null);
        }else if(SystemClock.uptimeMillis()>deadline)fail(22);
        else main.postDelayed(this::waitForPlayer,12);
    }
    // Only finite local milestones travel back to the owner's preview.
    // Never send a stack, a Surface, a thread name or a device identifier.
    private static final int MOUNT=1,DISPLAY=2,INVALID=4,RESUME=8,FOCUSED=16,
        JOB=32,RENDER=64,RETRYING=128,OWN_WINDOW=256,OWN_READY=512,HANDOFF=1024,
        REAL_FOCUS=2048,MAPS_READ=4096,IL2CPP_MAPPED=8192,METADATA_MAPPED=16384;
    private int bits,lastBits=-1,lastState=-1,spot,displayEpoch,playEpoch;
    private int renderPolls,hostWidth,hostHeight;
    private boolean wantsPlay,renderReported,renderQueued,firstReady,started,glSeen;
    private SandFirstWindow first;
    private final Runnable checkRender=()->{
        renderQueued=false;
        observeFirstRender(true);
    };

    private void mark(int flags){
        if(dead||player==null)return;
        bits|=flags;
        if(window!=null)bits|=window.storageStatus()<<15;
        int state=(renderReported?3:player.duoRenderState())|(spot<<3);
        if(bits==lastBits&&state==lastState)return;
        lastBits=bits;lastState=state;
        post(BOOT,bits,state,null);
    }
    // A slow first nativeRender can still be initializing IL2CPP. Observe
    // only two file names in our own process. No rows or paths leave here.
    static int mappedRuntime(java.io.BufferedReader input) throws java.io.IOException {
        int found=0;
        for(String row;(row=input.readLine())!=null;){
            if(row.endsWith("/libil2cpp.so"))found|=IL2CPP_MAPPED;
            if(row.endsWith("/global-metadata.dat"))found|=METADATA_MAPPED;
        }
        return MAPS_READ|found;
    }
    private void sampleRuntime(){
        final int epoch=playEpoch;
        try{
            new Thread(()->{
                final int flags;
                try(java.io.BufferedReader input=new java.io.BufferedReader(
                        new java.io.FileReader("/proc/self/maps"))){
                    flags=mappedRuntime(input);
                }catch(java.io.IOException|SecurityException unavailable){return;}
                main.post(()->{
                    if(!dead&&playing&&!renderReported&&epoch==playEpoch)mark(flags);
                });
            },"SandBootSample").start();
        }catch(SecurityException unavailable){/* optional probe */}
    }
    private int sampleThread(){
        Thread thread=player.duoMainThread();
        if(thread==null)return 0;
        // Sample only during a slow start. Return an enum, not a backtrace.
        try{
            for(StackTraceElement frame:thread.getStackTrace()){
                String method=frame.getMethodName();
                if("nativeRender".equals(method))return 1;
                if("nativeRecreateGfxState".equals(method))return 2;
                if("nativeResume".equals(method))return 3;
                if("nativeFocusChanged".equals(method))return 4;
                if("nativeSendSurfaceChangedEvent".equals(method))return 5;
                if("nativePollOnce".equals(method))return 6;
                if(frame.getClassName().startsWith("com.unity3d.player.UnityPermissions"))return 7;
            }
            return 8;
        }catch(RuntimeException unavailable){return 0;}
    }
    private void attach(Surface next,int width,int height,boolean retry){
        if(retry){
            mark(RETRYING);
            // A retry passes another Java wrapper for the exact same queue.
            // Reconnecting during handoff can tear down an output which
            // already has a producer. A real surfaceChanged uses ATTACH.
            if(surface!=null&&surface.isValid()&&
                    (first!=null||player.handoffPending()||player.duoRenderState()==1)){
                if(next!=null)next.release();
                return;
            }
        }
        if(next==null||!next.isValid()||width<2||height<2){
            if(next!=null)next.release();
            fail(23);return;
        }
        Surface prev=surface;
        surface=next;
        hostWidth=width;hostHeight=height;
        // The nearly transparent original window needs just one native
        // swap. Its pixel budget is independent of the visible host queue.
        float scale=Math.min(1f,(float)BOOTSTRAP_EDGE/Math.max(width,height));
        int bootWidth=Math.max(2,Math.round(width*scale));
        int bootHeight=Math.max(2,Math.round(height*scale));
        if(!started){
            started=true;
            first=SandFirstWindow.tryMount(window,player,bootWidth,bootHeight,this::ownSurfaceReady);
            if(first!=null){
                // A resumed non-focusable Activity is not a focused Unity window.
                // Only the internal bootstrap surface needs this transition.
                window.bootFocus(true);
                realFocus=window.hasWindowFocus();
                mark(MOUNT|OWN_WINDOW);
                return;
            }
        }
        if(first!=null){
            // Only retain the newest host handle; none has reached Unity yet.
            if(prev!=null)prev.release();
            window.mount(player,bootWidth,bootHeight);
            if(wantsPlay&&firstReady){
                if(!playing)play(appFocus);
                else observeFirstRender(false);
            }
            return;
        }
        showExternal(prev,false);
        if(playing&&!dead&&!renderReported&&!glSeen){
            ++playEpoch;waitingGL=false;
            queueJob();
        }
    }
    private void ownSurfaceReady(){
        if(dead||first==null||surface==null)return;
        try{
            firstReady=true;ownDisplayAck=false;
            mark(OWN_READY);
            // Start only after UnityMain has processed the holder's display messages.
            fence(null,false);
        }catch(RuntimeException|LinkageError failed){fail(23);}
    }
    private void showExternal(Surface prev,boolean handoff){
        try{
            if(!player.showOutput(surface,handoff)){fail(23);return;}
            // A resize of the still-attached original SurfaceView could
            // enqueue another display change during the external swap.
            if(!player.handoffPending())window.mount(player,hostWidth,hostHeight);
            player.game.surfaceChanged();
            mark(MOUNT);
        }finally{
            // Even if layout throws, release an old handle only after
            // UnityMain has consumed the preceding display update.
            // A resize may supersede the first host fence before it runs.
            fence(prev,handoff||(renderReported&&(bits&OWN_WINDOW)!=0));
        }
    }
    private void fence(Surface previous,boolean handoff){
        final int epoch=++displayEpoch;
        bits&=~DISPLAY;
        if(!player.duoAfterDisplay(()->{
            if(previous!=null)previous.release();
            main.post(()->{
                if(dead||epoch!=displayEpoch||surface==null)return;
                mark(DISPLAY|(handoff?HANDOFF:0));
                // A reused Surface can rotate without a pause/resume or a touch.
                if(first==null&&playing&&settled)player.game.homeMayChange();
                if(first!=null)ownDisplayAck=true;
                if(wantsPlay&&!playing&&(first!=null||settled))updateWindow();
            });
        })){
            pendingRelease=previous;
            fail(23);
        }
    }
    private void detach(){
        ++displayEpoch;
        pause();
        if(surface==null)return;
        boolean local=first!=null;
        if(local){
            closeFirst();
            // A replacement host Surface must run the same focus gate.
            started=false;
        }
        try{
            player.releaseBootstrap();
            window.unmount(player);
            if(!local)player.displayChanged(0,null);
        }finally{surface.release();surface=null;}
    }
    private void play(boolean focused){
        appFocus=focused;wantsPlay=true;
        if(surface==null||!surface.isValid()){mark(INVALID);return;}
        if(first!=null){
            if(!firstReady||!ownDisplayAck||!effectiveFocus()||!first.isReady())return;
            mark(REAL_FOCUS);
        }
        if(!playing){
            // ATTACH and PLAY are consecutive Binder messages. The render
            // thread can still be replacing the EGL surface when PLAY
            // reaches the service. Wait for this display epoch and any
            // paused game window, without sleeping or blocking either UI.
            // A later PAUSE or DETACH cancels the pending request.
            if(settled&&first==null&&(windowPaused||(bits&DISPLAY)==0))return;
            player.duoTakeTimeout(); // A previous pause belongs to the old play interval.
            player.resumePlay();playing=true;
            mark(RESUME);
            if(settled){
                player.game.qualityChanged(hz,gain);
                player.game.hudReady(0);
                player.game.homeMayChange();
            }
            if(monitor)measure(true);
        }
        player.windowFocusChanged(effectiveFocus());
        if(effectiveFocus())mark(FOCUSED);
        // Do not depend on the order of the engine job and the first
        // render. Either can complete before the other reaches Android.
        observeFirstRender(false);
        if(!dead)queueJob();
    }
    private void queueJob(){
        if(!waitingGL&&!glSeen&&!renderReported){
            waitingGL=true;
            final int epoch=playEpoch;
            player.game.queueReady(()->{
                if(dead||!playing||epoch!=playEpoch||renderReported||glSeen)return;
                glSeen=true;mark(JOB);post(GL_READY,0,0,null);
            });
        }
    }
    private void observeFirstRender(boolean timed){
        // Resize and PLAY callbacks can arrive at display rate. Keep the
        // pending check in place and count only completed 100 ms intervals.
        if(dead||player==null||renderReported||!playing||renderQueued||renderPolls>=160)return;
        if(timed)++renderPolls;
        if(player.duoRenderCount()>0){
            if(first!=null){
                if(surface==null||!surface.isValid()){mark(INVALID);return;}
                boolean wasFocused=effectiveFocus();
                closeFirst();
                // At least one render returned with the original Unity
                // SurfaceView. Transfer output, then require a real visible
                // host frame and wallet acknowledgement as before.
                try{
                    showExternal(null,true);
                    if(!dead&&wasFocused!=effectiveFocus())player.windowFocusChanged(effectiveFocus());
                }
                catch(RuntimeException|LinkageError failed){fail(23);}
                if(dead)return;
            }
            window.finishStorage();
            renderReported=true;
            mark(RENDER);
            post(RENDERED_ONCE,0,0,null);
        }else{
            if(timed&&(renderPolls==10||renderPolls==30||renderPolls==80))spot=sampleThread();
            if(timed&&renderPolls==30&&spot==1&&player.duoRenderState()==1)sampleRuntime();
            mark(0);
            if(renderPolls<160)renderQueued=main.postDelayed(checkRender,100);
        }
    }
    private void pause(){
        backTarget(false);
        wantsPlay=false;waitingGL=false;++playEpoch;
        main.removeCallbacks(checkRender);renderQueued=false;
        if(!playing)return;
        playing=false;
        main.removeCallbacks(report);
        player.windowFocusChanged(false);
        player.pausePlay();
    }
    // ci.116 was the first distributed 5,200-coin edition. Both previous
    // grant amounts used the same V1 key. Never infer eligibility from gold
    // remaining, stage number or quantity of any item.
    private boolean predatesRaise(){
        try{
            long first=getPackageManager().getPackageInfo(getPackageName(),0).firstInstallTime;
            return first>0&&first<1798199472000L;
        }catch(Exception missing){return false;}
    }
    private void wallet(int n,int mode,int[] args){
        Consumer<int[]> complete=row->{
            if(dead)return;
            if(!settled&&playing&&row!=null&&row.length==6&&row[5]>0){
                settled=true;
                player.game.qualityChanged(hz,gain);
                player.game.hudReady(0);
                // The first visible host frame and Unity scene are confirmed.
                // Never change the window during the bootstrap surface gate.
                if(renderReported&&first==null&&window!=null)window.exposeHostControls();
            }
            Bundle b=new Bundle();b.putIntArray("row",row);post(RESULT,n,0,b);
        };
        if(!playing){complete.accept(null);return;}
        // The host only starts wallet reads after its independent PixelCopy
        // confirms the game is visible on the replacement output.
        if(mode==0&&renderReported){
            if(player.handoffPending()){
                player.releaseBootstrap();
                window.mount(player,hostWidth,hostHeight);
            }
            if(!settled){
                int step=player.game.localReadiness();
                if(step>=9&&step<=17){spot=step;mark(0);}
            }
        }
        if(mode==0)player.game.sync(-1,-1,-1,-1,-1,complete);
        else if(mode==1&&settled)player.game.initializeWallet(predatesRaise(),complete);
        else if(mode==5&&settled&&(args==null||args.length==8))
            player.game.mail(args,complete);
        else if(mode==4&&settled&&args!=null&&args.length==3)
            player.game.voucher(args[0],args[1],args[2],complete);
        else if(mode==2&&settled&&args!=null&&args.length==4)
            player.game.commit(args[0],args[1],args[2],args[3],complete);
        else complete.accept(null);
    }
    private final Runnable report=new Runnable(){
        public void run(){
            if(!playing||!monitor||dead)return;
            post(FPS,player.game.measured(),0,null);
            main.postDelayed(this,700);
        }
    };
    private void measure(boolean on){
        monitor=on;
        player.game.measure(on&&playing);
        main.removeCallbacks(report);
        if(on&&playing)main.postDelayed(report,750);
    }
    private boolean command(Message m){
        if(dead||m.sendingUid!=android.os.Process.myUid())return true;
        try{
            if(m.what==OPEN){if(client==null)started=m.arg1==1;open(m.replyTo);return true;}
            if(!ready)return true;
            switch(m.what){
                case ATTACH:case RETRY:attach((Surface)m.obj,m.arg1,m.arg2,m.what==RETRY);break;
                case DETACH:detach();break;
                case PLAY:play(m.arg1==1);break;
                case PAUSE:pause();break;
                case ABORT_SCENE:
                    // A first valid row only starts the host surface resize.
                    // The user may still be waiting for the full-size scene.
                    // Fence this terminal notification to this exact launch.
                    if(!sceneAborted&&renderReported&&launch!=0&&launch==m.arg1){
                        sceneAborted=true;
                        guardFailedExit(session);
                    }
                    break;
                case BACK_TARGET:
                    if(playing&&windowResumed&&renderReported&&surface!=null)backTarget(true);
                    break;
                case FOCUS:
                    appFocus=m.arg1==1;
                    if(appFocus)backTarget(false);
                    if(playing)player.windowFocusChanged(effectiveFocus());
                    break;
                case QUALITY:
                    hz=m.arg1;gain=m.arg2;
                    if(playing&&settled)player.game.qualityChanged(hz,gain);
                    break;
                case INPUT:
                    MotionEvent event=(MotionEvent)m.obj;
                    try{
                        if(playing&&settled){
                            player.injectEvent(event);
                            if(event.getActionMasked()==MotionEvent.ACTION_UP)player.game.homeMayChange();
                        }
                    }finally{event.recycle();}
                    break;
                case CONFIG:player.configurationChanged((Configuration)m.obj);break;
                case TRIM:if(playing)player.lowMemory();break;
                case MEASURE:measure(m.arg1==1);break;
                case WALLET:wallet(m.arg1,m.arg2,m.getData().getIntArray("args"));break;
                case HUD_READY:
                    if(playing&&settled&&m.arg1>=0&&m.arg1<=2500)player.game.hudReady(m.arg1,m.arg2);
                    break;
                case RANK:
                    if(playing&&settled&&(m.arg1==0||m.arg1==1))player.game.rank(m.arg1==1);
                    break;
                case ALBUM:
                    if(playing&&settled&&m.arg1>=0&&m.arg1<5)player.game.album(m.arg1);
                    break;
                case ANSWER:if(playing)player.game.answer(m.arg1,m.arg2);break;
            }
        }catch(RuntimeException|LinkageError failed){fail(m.what==OPEN?21:25);}
        return true;
    }
    @Override public void onDestroy(){
        dead=true;
        main.removeCallbacksAndMessages(null);
        if(waiting==this)waiting=null;
        if(player!=null&&!settled&&!sceneAborted)guardFailedExit(session);
        if(first!=null||ownsBack)window.bootFocus(false);
        if(window!=null&&!window.isFinishing()&&!window.isDestroyed())window.finish();
        try{
            if(ready)detach();
        }catch(RuntimeException|LinkageError ignored){}
        boolean loaded=player!=null;
        // A timed-out pause or window detach leaves Unity callbacks live.
        // destroy() would still unload the library after its bounded join.
        // Before gameplay, retire only our own failed process without
        // running native destructors against these outstanding callbacks.
        final boolean unsafe=loaded&&(!settled||sceneAborted)&&session!=null&&LocalPlayer.privateProcess()
                &&player.duoTakeTimeout();
        try{
            if(loaded&&!unsafe)player.release(window);
        }catch(RuntimeException|LinkageError ignored){}
        finally{
            if(pendingRelease!=null){pendingRelease.release();pendingRelease=null;}
            player=null;window=null;client=null;super.onDestroy();
        }
        // Let ActivityThread acknowledge service destruction before exit.
        if(loaded)main.post(()->{
            synchronized(sessionLock){
                if(waiting!=null||launch!=sequence||session!=currentSession)return;
                if(unsafe&&LocalPlayer.privateProcess()){
                    currentSession=null;
                    android.os.Process.killProcess(android.os.Process.myPid());
                    return;
                }
            }
            // endSession may itself block on native shutdown. Keep the
            // independent failed-exit guard free to recheck the ticket.
            LocalPlayer.endSession();
        });
    }
}
