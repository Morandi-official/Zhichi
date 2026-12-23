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
    private boolean ready,playing,dead,monitor,settled;
    private boolean appFocus,windowFocus,waitingGL;
    private int hz=60,gain=100;
    private long deadline;

    @Override public IBinder onBind(Intent intent){return endpoint.getBinder();}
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
            player=new LocalPlayer(window,this);
            deadline=SystemClock.uptimeMillis()+5000;
            main.post(this::waitForPlayer);
        }catch(RuntimeException|LinkageError error){fail(21);}
    }
    void windowResumed(SandActivity activity,boolean resumed){
        if(activity!=window||dead)return;
        windowFocus=resumed;
        if(playing)player.windowFocusChanged(appFocus||windowFocus);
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
    private void attach(Surface next,int width,int height){
        if(next==null||!next.isValid()||width<2||height<2){
            if(next!=null)next.release();
            fail(23);return;
        }
        Surface prev=surface;
        surface=next;
        try{
            if(!player.displayChanged(0,next)){fail(23);return;}
            window.mount(player,width,height);
            player.game.surfaceChanged();
        }finally{
            // displayChanged queues nativeRecreateGfxState asynchronously.
            // Its Runnable owns the old handle until UnityMain passes this fence.
            if(prev!=null&&!player.duoAfterDisplay(prev::release)){
                // UnityMain stopped accepting messages. Keep the reference
                // until teardown has finished, even if release() throws.
                pendingRelease=prev;
                fail(23);
            }
        }
    }
    private void detach(){
        pause();
        if(surface==null)return;
        try{window.unmount(player);player.displayChanged(0,null);}
        finally{surface.release();surface=null;}
    }
    private void play(boolean focused){
        if(surface==null||!surface.isValid())return;
        if(!playing){
            player.resumePlay();playing=true;
            if(settled)player.game.qualityChanged(hz,gain);
            if(monitor)measure(true);
        }
        appFocus=focused;
        player.windowFocusChanged(appFocus||windowFocus);
        if(queueRan)observeFirstRender();
        if(!waitingGL){
            waitingGL=true;
            player.game.queueReady(()->{
                if(dead)return;
                queueRan=true;post(GL_READY,0,0,null);
                observeFirstRender();
            });
        }
    }
    // Queue callbacks run before nativeRender. Distinguish the first
    // successful return from both that callback and a visible frame.
    private int renderPolls;
    private boolean queueRan,renderReported;
    private final Runnable checkRender=this::observeFirstRender;
    private void observeFirstRender(){
        if(dead||player==null||renderReported||!playing||renderPolls>160)return;
        main.removeCallbacks(checkRender);
        if(player.duoRenderCount()>0){
            renderReported=true;
            post(RENDERED_ONCE,0,0,null);
        }else if(renderPolls++<160)main.postDelayed(checkRender,100);
    }
    private void pause(){
        if(!playing)return;
        playing=false;
        main.removeCallbacks(checkRender);
        main.removeCallbacks(report);
        player.windowFocusChanged(false);
        player.pausePlay();
    }
    private void wallet(int n,int mode,int[] args){
        Consumer<int[]> complete=row->{
            if(dead)return;
            if(!settled&&playing&&row!=null&&row.length==6&&row[5]>0){
                settled=true;
                player.game.qualityChanged(hz,gain);
            }
            Bundle b=new Bundle();b.putIntArray("row",row);post(RESULT,n,0,b);
        };
        if(!playing){complete.accept(null);return;}
        if(mode==0)player.game.sync(-1,-1,-1,-1,-1,complete);
        else if(mode==1&&settled)player.game.sync(520,3,3,3,0,complete);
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
            if(m.what==OPEN){open(m.replyTo);return true;}
            if(!ready)return true;
            switch(m.what){
                case ATTACH:attach((Surface)m.obj,m.arg1,m.arg2);break;
                case DETACH:detach();break;
                case PLAY:play(m.arg1==1);break;
                case PAUSE:pause();break;
                case FOCUS:
                    appFocus=m.arg1==1;
                    if(playing)player.windowFocusChanged(appFocus||windowFocus);
                    break;
                case QUALITY:
                    hz=m.arg1;gain=m.arg2;
                    if(playing&&settled)player.game.qualityChanged(hz,gain);
                    break;
                case INPUT:
                    MotionEvent event=(MotionEvent)m.obj;
                    try{if(playing&&settled)player.injectEvent(event);}
                    finally{event.recycle();}
                    break;
                case CONFIG:player.configurationChanged((Configuration)m.obj);break;
                case TRIM:if(playing)player.lowMemory();break;
                case MEASURE:measure(m.arg1==1);break;
                case WALLET:wallet(m.arg1,m.arg2,m.getData().getIntArray("args"));break;
                case ANSWER:if(playing)player.game.answer(m.arg1,m.arg2);break;
            }
        }catch(RuntimeException|LinkageError failed){fail(m.what==OPEN?21:25);}
        return true;
    }
    @Override public void onDestroy(){
        dead=true;
        main.removeCallbacksAndMessages(null);
        if(waiting==this)waiting=null;
        if(window!=null&&!window.isFinishing()&&!window.isDestroyed())window.finish();
        try{
            if(ready)detach();
        }catch(RuntimeException|LinkageError ignored){}
        boolean loaded=player!=null;
        try{
            if(loaded)player.release(window);
        }catch(RuntimeException|LinkageError ignored){}
        finally{
            if(pendingRelease!=null){pendingRelease.release();pendingRelease=null;}
            player=null;window=null;client=null;super.onDestroy();
        }
        // Let ActivityThread acknowledge service destruction before exit.
        if(loaded)main.post(()->{
            if(waiting==null&&launch==sequence)LocalPlayer.endSession();
        });
    }
}
