package cn.twoplay.arcade;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.os.*;
import android.view.*;
import java.util.HashMap;
import java.util.function.Consumer;

/**
 * Binder carries the buffer queue handle once, never the displayed pixels.
 * Keep Android controls, the camera session and the owning WebView here.
 * Only a private same-UID service may handle the local game and its wallet.
 */
final class SandProcess implements SandHost.Engine,ServiceConnection,SurfaceHolder.Callback {
    static final String SERVICE="cn.twoplay.arcade.SandPlayerService";
    static final int OPEN=1,ATTACH=2,DETACH=3,PLAY=4,PAUSE=5,FOCUS=6,QUALITY=7,
        TRIM=8,MEASURE=9,INPUT=10,WALLET=11,ANSWER=12,CONFIG=13,RETRY=14,BACK_TARGET=15,ABORT_SCENE=16,ALBUM=17,RANK=18,HUD_READY=19;
    static final int READY=21,FAILED=22,RESULT=23,OFFER=24,NOTE=25,BUZZ=26,FPS=27,WINDOW=28,GL_READY=29,RENDERED_ONCE=30,BOOT=31,BOOT_BACK=32,KEY_FOCUS=33,MENU=34,HUD=35;
    private static final int GAME_WINDOW=5815;
    private final MainActivity owner;
    private final SandHost host;
    private final SurfaceView target;
    private final Messenger reply=new Messenger(new Handler(Looper.getMainLooper(),this::reply));
    private Messenger channel;
    private boolean bound,closed,fault,ready,draw,run,focus,measure,attached;
    private int launch;
    private int bufferWidth,bufferHeight;
    private boolean reduced,restoring;
    static final int BOOTSTRAP_EDGE=448;
    private static final int LOADING_EDGE=2048;
    // This queue presents the actual Unity logo and game loading art. Keep
    // their source detail on phones and bound temporary 3K tablet buffers.
    // Only the hidden bootstrap is capped at 448. Preserve the actual
    // View and its matching touch / overlay coordinate system here.
    @Override public void bootSize(int w,int h){
        if(draw||closed||fault||attached||restoring||firstFrame||w<2||h<2)return;
        int longest=Math.max(w,h);
        if(longest<=LOADING_EDGE){
            if(reduced)target.getHolder().setSizeFromLayout();
            reduced=false;
            return;
        }
        float scale=(float)LOADING_EDGE/longest;
        target.getHolder().setFixedSize(Math.max(2,Math.round(w*scale)),
                                         Math.max(2,Math.round(h*scale)));
        reduced=true;
    }
    private void restoreSize(){
        if(!reduced)return;
        reduced=false;
        restoring=true;
        target.getHolder().setSizeFromLayout();
    }
    private volatile boolean opening;
    private boolean waitingFocus;
    private int ticket,hz=60,gain=100;
    private volatile int fps=-1;
    private volatile long sampled;
    private int offerTicket;
    private final HashMap<Integer,Consumer<int[]>> pending=new HashMap<>();

    static boolean installed(Context home){
        if(!android.os.Process.is64Bit())return false;
        try{
            ServiceInfo s=home.getPackageManager().getServiceInfo(new ComponentName(home,SERVICE),0);
            return s.enabled&&!s.exported&&(home.getPackageName()+":sand").equals(s.processName);
        }catch(Exception unavailable){return false;}
    }
    SandProcess(MainActivity home,SandHost listener) {
        owner=home;host=listener;
        target=new SurfaceView(home);
        // Match the alpha-capable buffer requested by Unity's translucent
        // Activity, while keeping the game underneath the WebView controls.
        target.getHolder().setFormat(android.graphics.PixelFormat.RGBA_8888);
        target.setContentDescription("沙画消消消");
        target.getHolder().addCallback(this);
        target.setOnTouchListener((v,e)->{
            // Messenger marshals MotionEvent synchronously before returning.
            // Preserve multi-touch history, pointer IDs and event timestamps.
            if(run&&attached&&!reduced&&!restoring)send(INPUT,0,0,e);
            return true;
        });
    }
    private void fail(int code){
        if(closed||fault)return;
        fault=true;
        // Keep the callback out of SurfaceHolder and ServiceConnection dispatch.
        owner.getWindow().getDecorView().post(()->{
            if(!closed)host.engineFailed(this,code);
        });
    }
    private void bind(){
        if(bound||fault||closed)return;
        try{
            bound=owner.bindService(new Intent().setClassName(owner,SERVICE),this,Context.BIND_AUTO_CREATE);
        }catch(RuntimeException error){bound=false;}
        if(!bound)fail(11);
    }
    @Override public void onServiceConnected(ComponentName name,IBinder binder) {
        if(closed||fault)return;
        channel=new Messenger(binder);
        send(OPEN,host.takeDirect()?1:0,0,null);
    }
    @Override public void onServiceDisconnected(ComponentName name){fail(ready?16:12);}
    @Override public void onBindingDied(ComponentName name){fail(13);}
    @Override public void onNullBinding(ComponentName name){fail(14);}
    private void send(int op,int a,int b,Object value){
        if(closed||fault||channel==null)return;
        Message m=Message.obtain(null,op,a,b);
        if(value instanceof Bundle)m.setData((Bundle)value);
        else m.obj=value;
        if(op==OPEN)m.replyTo=reply;
        try{channel.send(m);}catch(RemoteException|RuntimeException error){fail(15);}
        finally{m.recycle();}
    }
    private boolean focusedGame;
    @Override public boolean keyFocus(){return focusedGame&&run&&attached&&windowActive();}
    @Override public boolean windowActive(){return opening&&!closed&&!fault;}
    private void openWindow(){
        if(launch==0||opening||closed||fault||!run||!draw||!owner.atHome())return;
        // Rotation can temporarily move focus after the tap. Keep bounds
        // and lifecycle messages until the foreground window is usable.
        if(!owner.hasWindowFocus()){
            if(!waitingFocus){
                waitingFocus=true;
                target.postDelayed(()->{waitingFocus=false;openWindow();},100);
            }
            return;
        }
        opening=true;
        host.progress(this,35);
        try{
            owner.startActivityForResult(new Intent().setClassName(owner,"cn.twoplay.arcade.SandActivity")
                .addFlags(Intent.FLAG_ACTIVITY_NO_ANIMATION).putExtra("launch",launch),GAME_WINDOW);
            target.postDelayed(()->{if(!ready&&!closed)fail(26);},15000);
        }catch(RuntimeException denied){fail(26);}
    }
    // A translucent top Activity may prevent the lower (paused) WebView
    // Activity from becoming Android's key target even though it remains
    // visible. Give normal handoff priority. Recheck the actual host window
    // rather than treating a stale FOCUS message as proof of ownership.
    private boolean firstFrame;
    private int focusCheck;
    private void ensureBackTarget(){
        if(!firstFrame||!run||!attached||closed||fault)return;
        int epoch=++focusCheck;
        target.postDelayed(()->{
            if(epoch!=focusCheck||!run||!opening||!ready||!attached||closed||fault||
                    owner.isFinishing()||owner.isDestroyed()||owner.hasWindowFocus())return;
            send(BACK_TARGET,1,0,null);
        },500);
    }
    private int ackLevel,ackPopup;
    // A resumed engine may retain its last plain level header. Always
    // report the first fresh result, including a rejection of that hint.
    private boolean confirmHud;
    private void acknowledge(int level,int popup){
        if(!confirmHud&&level==ackLevel&&popup==ackPopup)return;
        confirmHud=false;
        send(HUD_READY,level,popup,null);
        ackLevel=level;ackPopup=popup;
    }
    private boolean reply(Message m){
        if(closed||fault||m.sendingUid!=android.os.Process.myUid())return true;
        switch(m.what){
            case HUD:{
                if(!run||!ready||!attached)break;
                int level=m.arg1&4095, percent=(m.arg1>>>12)&255, flags=m.arg1>>>20;
                Bundle b=m.getData();
                int popup=b.getInt("panel"),fine=b.getInt("fine");
                if(level>2500||percent>100||(fine>>>25)!=0||(fine&65535)>10000||flags>15){acknowledge(0,0);break;}
                boolean drawn=host.hud(this,level,percent,m.arg2,b.getInt("combo"),flags,fine,
                        popup,b.getInt("reward"),b.getInt("until"),b.getInt("clear")==1);
                acknowledge(drawn?level:0,drawn?popup:0);
                break;
            }
            case MENU:
                if(run&&ready&&attached&&(m.arg1&~0x1f03)==0&&m.arg2>=0&&m.arg2<=2500)
                    {host.menu(this,m.arg1&3,m.arg2,m.arg1>>>8);
                     // An in-level settings sheet pauses the board, it does
                     // not replace it. Keep the rendered layer acknowledged.
                     if(m.arg1!=0&&((m.arg1&3)!=0||(m.arg1>>>8)<24||ackLevel==0))acknowledge(0,0);}
                break;
            case WINDOW:
                if(!opening&&!ready){launch=m.arg1;openWindow();}
                break;
            case KEY_FOCUS:
                focusedGame=m.arg1==1&&run&&opening&&ready&&attached;
                if(focusedGame)owner.sandFocused();
                break;
            case BOOT_BACK:
                if(run&&opening&&ready&&attached&&!host.cancelLoading())owner.onBackPressed();
                break;
            case BOOT:host.detail(this,m.arg1,m.arg2);break;
            case GL_READY:host.progress(this,37);break;
            case RENDERED_ONCE:
                firstFrame=true;host.progress(this,39);ensureBackTarget();break;
            case READY:
                if(!ready){ready=true;sync();}
                break;
            case FAILED:fail(m.arg1);break;
            case RESULT:
                Consumer<int[]> cb=pending.remove(m.arg1);
                if(cb!=null){
                    int[] row=m.getData().getIntArray("row");
                    if(reduced&&row!=null&&row.length==6&&row[5]>0){
                        // The first scene read only triggers a resize. Require
                        // another real Unity thread reply at the final size.
                        restoreSize();
                        cb.accept(null);
                    }else cb.accept(restoring?null:row);
                }
                break;
            case FPS:fps=m.arg1;sampled=SystemClock.uptimeMillis();break;
            case BUZZ:if(run&&(owner.hasWindowFocus()||keyFocus()))target.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);break;
            case NOTE:if(run)host.purchaseNote(this,m.getData().getString("text"));break;
            case OFFER:
                confirm(m.arg1,m.arg2,m.getData());break;
        }
        return true;
    }
    private void confirm(int id,int price,Bundle data){
        if(id<=0||id==offerTicket)return;
        if(!run||!attached||offerTicket!=0||owner.isFinishing()||owner.isDestroyed()){
            send(ANSWER,id,0,null);return;
        }
        offerTicket=id;
        boolean shown=host.confirmOffer(this,data.getString("title"),data.getString("text"),price,amount->{
            if(offerTicket!=id)return;
            offerTicket=0;
            send(ANSWER,id,run&&attached&&amount==price?amount:0,null);
        });
        if(!shown){offerTicket=0;send(ANSWER,id,0,null);}
    }
    private void hideDialog(){
        // Never replay a purchase after switching apps or resizing a Surface.
        if(offerTicket!=0){
            int id=offerTicket;offerTicket=0;
            host.dismissOffer(this);
            if(!closed)send(ANSWER,id,0,null);
        }
    }
    @Override public void surfaceCreated(SurfaceHolder holder){}
    @Override public void surfaceChanged(SurfaceHolder holder,int format,int w,int h){
        draw=w>1&&h>1&&holder.getSurface().isValid();
        if(draw){
            bufferWidth=w;bufferHeight=h;
            if(restoring&&w==target.getWidth()&&h==target.getHeight())restoring=false;
            // A resize may reuse a Surface object with another buffer queue.
            if(attached)send(ATTACH,w,h,holder.getSurface());
            else sync();
        }
    }
    @Override public void surfaceDestroyed(SurfaceHolder holder){
        confirmHud=true;ackLevel=ackPopup=0;
        draw=false;focusedGame=false;
        if(attached){send(DETACH,0,0,null);attached=false;}
        hideDialog();
    }
    private void sync(){
        if(!run||!draw||closed||fault)return;
        if(!bound){bind();return;}
        if(!ready){openWindow();return;}
        if(attached)return;
        Surface s=target.getHolder().getSurface();
        if(!s.isValid())return;
        attached=true;
        host.progress(this,36);
        send(ATTACH,bufferWidth,bufferHeight,s);
        send(PLAY,focus?1:0,0,null);
        send(QUALITY,hz,gain,null);
        if(measure)send(MEASURE,1,0,null);
        ensureBackTarget();
    }
    @Override public void retrySurface(){
        if(!ready||!attached||!draw||!run||closed||fault)return;
        Surface s=target.getHolder().getSurface();
        if(!s.isValid())return;
        // A failed first PLAY cannot be recovered by a focus message alone.
        send(RETRY,bufferWidth,bufferHeight,s);
        send(PLAY,owner.hasWindowFocus()?1:0,0,null);
    }
    @Override public View view(){return target;}
    @Override public void focus(boolean on){focus=on;if(run&&attached)send(FOCUS,on?1:0,0,null);}
    @Override public void changed(Configuration config){if(ready)send(CONFIG,0,0,new Configuration(config));}
    @Override public void resumePlay(){
        run=true;
        if(attached){send(PLAY,focus?1:0,0,null);ensureBackTarget();}
        else sync();
    }
    @Override public void abortSceneWait(){
        if(ready&&opening&&launch!=0)send(ABORT_SCENE,launch,0,null);
    }
    @Override public void pausePlay(){
        confirmHud=true;ackLevel=ackPopup=0;
        ++focusCheck;focusedGame=false;run=false;hideDialog();
        if(attached)send(PAUSE,0,0,null);
        pending.clear();
    }
    @Override public void dispose(){
        if(closed)return;
        if(run)pausePlay();
        closed=true;hideDialog();pending.clear();
        // Finish the launched window even if the Unity process cannot
        // service onDestroy. The owning WebView must remain interactive.
        if(opening)try{owner.finishActivity(GAME_WINDOW);}catch(RuntimeException ignored){}
        target.getHolder().removeCallback(this);
        if(bound){
            try{owner.unbindService(this);}catch(IllegalArgumentException gone){}
            bound=false;
        }
        channel=null;
    }
    @Override public void measure(boolean on){
        if(measure==on)return;
        measure=on;fps=-1;
        if(ready)send(MEASURE,on?1:0,0,null);
    }
    @Override public int measured(){return SystemClock.uptimeMillis()-sampled<2300?fps:-1;}
    @Override public void quality(int targetHz,int volume){
        if(targetHz>0)hz=targetHz;
        gain=volume;
        if(ready&&(run||attached))send(QUALITY,hz,gain,null);
    }
    void rank(boolean close){
        if(run&&ready&&attached&&!reduced&&!restoring&&offerTicket==0)
            send(RANK,close?1:0,0,null);
    }
    void album(int chapter){
        if(run&&ready&&attached&&chapter>=0&&chapter<5)send(ALBUM,chapter,0,null);
    }
    @Override public void lowMemory(){if(ready)send(TRIM,0,0,null);}
    private void wallet(int op,int[] args,Consumer<int[]> cb){
        if(!run||!ready||!attached||pending.size()>8){cb.accept(null);return;}
        int n=++ticket;
        pending.put(n,cb);
        Bundle b=new Bundle();b.putIntArray("args",args);
        send(WALLET,n,op,b);
        target.postDelayed(()->{
            Consumer<int[]> lost=pending.remove(n);
            if(op==4&&lost!=null)lost.accept(null);
        },2500);
    }
    void mail(String op,int gold,int erase,int shuffle,int magnet,Consumer<int[]> cb){
        if("brief".equals(op)){wallet(5,null,cb);return;}
        int[] args={gold,erase,shuffle,magnet,0,0,0,0};
        for(int i=0;i<4;i++)args[i+4]=(int)Long.parseLong(op.substring(5+8*i,13+8*i),16);
        wallet(5,args,cb);
    }
    void voucher(int level,int cleared,int serial,Consumer<int[]> cb){
        wallet(4,new int[]{level,cleared,serial},cb);
    }
    @Override public void sync(boolean first,Consumer<int[]> cb){wallet(first?1:0,null,cb);}
    @Override public void commit(int a,int b,int c,int d,Consumer<int[]> cb){wallet(2,new int[]{a,b,c,d},cb);}
}
